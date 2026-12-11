"""Private, read-only evidence lookup. No training, shell, or caller-selected paths."""
import http.client
import json
import math
from pathlib import Path
import re

TOKEN = Path('/etc/vps-operations/a7-dataset-evidence-token')
LIST = 'a7_dataset_list_checkpoints'
REPORT = 'a7_dataset_get_training_report'
ID = re.compile(r'[A-Za-z0-9][A-Za-z0-9_-]{0,79}\Z')
SHA = re.compile(r'[0-9a-f]{64}\Z')
REV = re.compile(r'[0-9a-f]{40}\Z')
DATE = re.compile(r'\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,6})?(?:Z|\+00:00)\Z')
MAX_BYTES = 65536


def checked(value, pattern):
    if type(value) is not str or not pattern.fullmatch(value):
        raise ValueError('Invalid evidence field')
    return value


def count(value):
    if type(value) is not int or not 0 <= value <= 10**12:
        raise ValueError('Invalid evidence count')
    return value


def validate_args(policy, args):
    gate = policy.get('a7_evidence_query') or {}
    if gate.get('enabled') is not True or gate.get('output') != 'private-summary-only':
        raise PermissionError('Private evidence disabled')
    if type(args) is not dict:
        raise ValueError('Invalid query')
    tool = args.get('tool')
    if tool == LIST and set(args) <= {'tool', 'limit'}:
        limit = args.get('limit', 5)
        if type(limit) is int and 1 <= limit <= 10:
            return tool, {'limit': limit}
    if tool == REPORT and set(args) <= {'tool', 'checkpoint'}:
        if 'checkpoint' in args:
            return tool, {'checkpoint': checked(args['checkpoint'], ID)}
        return tool, {}
    raise ValueError('Unsupported private evidence query')


def query(tool, arguments):
    # Fixed loopback; no proxies, redirects, code token, or caller URL.
    if TOKEN.is_symlink() or not TOKEN.is_file():
        raise ValueError('Evidence credential unavailable')
    with TOKEN.open('r', encoding='utf-8') as handle:
        token = handle.read(513).strip()
    if not re.fullmatch(r'[!-~]{32,512}', token):
        raise ValueError('Evidence credential unavailable')
    conn = http.client.HTTPConnection('127.0.0.1', 8789, timeout=12)
    try:
        conn.request('POST', '/mcp', json.dumps({
            'jsonrpc': '2.0', 'id': 1, 'method': 'tools/call',
            'params': {'name': tool, 'arguments': arguments}
        }), {'Authorization': 'Bearer ' + token, 'Content-Type': 'application/json',
            'Accept': 'application/json, text/event-stream',
            'MCP-Protocol-Version': '2025-11-25'})
        response = conn.getresponse()
        if response.status != 200:
            raise ValueError('Evidence MCP unavailable')
        raw = response.read(MAX_BYTES + 1)
    finally:
        conn.close()
    if len(raw) > MAX_BYTES:
        raise ValueError('Evidence response too large')
    rpc = json.loads(raw)
    if type(rpc) is not dict or rpc.get('jsonrpc') != '2.0' or type(rpc.get('id')) is not int or rpc['id'] != 1 or 'error' in rpc:
        raise ValueError('Invalid evidence response')
    result = rpc.get('result')
    if type(result) is not dict or result.get('isError') is not False:
        raise ValueError('Evidence query failed')
    parts = result.get('content')
    if type(parts) is not list or len(parts) != 1 or type(parts[0]) is not dict or parts[0].get('type') != 'text' or type(parts[0].get('text')) is not str:
        raise ValueError('Expected one text result')
    return json.loads(parts[0]['text'])


def numeric(value, depth=0):
    if value is None or type(value) is bool:
        return value
    if type(value) in (int, float) and abs(value) <= 1e15 and math.isfinite(value):
        return value
    if depth < 5 and type(value) is list and len(value) <= 1000:
        return [numeric(v, depth+1) for v in value]
    if depth < 5 and type(value) is dict and len(value) <= 100:
        return {k: numeric(v, depth+1) for k, v in value.items()
                if re.fullmatch(r'[a-zA-Z][a-zA-Z0-9_]{0,63}', k)
                and not re.search(r'secret|token|credential|password|environment', k, re.I)}
    raise ValueError('Invalid or oversized evidence metric')


def project(tool, raw, arguments):
    if type(raw) is not dict or raw.get('readOnly') is not True:
        raise ValueError('Invalid read-only evidence')
    if tool == LIST:
        items = raw.get('checkpoints')
        if type(items) is not list or len(items) > arguments['limit']:
            raise ValueError('Invalid checkpoint list')
        latest = raw.get('latest')
        out = []
        for item in items:
            out.append({'checkpoint': checked(item['checkpoint'], ID),
                        'completedAt': checked(item['completedAt'], DATE),
                        'snapshotSha256': checked(item['snapshotSha256'], SHA),
                        'previewCount': count(item['previewCount'])})
        return {'latest': None if latest is None else checked(latest, ID), 'checkpoints': out}
    model = raw['model']
    checkpoint = checked(model['checkpoint'], ID)
    if 'checkpoint' in arguments and checkpoint != arguments['checkpoint']:
        raise ValueError('Checkpoint mismatch')
    kind = model['kind']
    if kind not in ('primitive', 'object', 'anatomy', 'appearance'):
        raise ValueError('Unsupported model kind')
    result = {'checkpoint': checkpoint, 'kind': kind,
              'datasetId': checked(model['datasetId'], ID),
              'completedAt': checked(model['completedAt'], DATE),
              'weightsSha256': checked(model['weightsSha256'], SHA),
              'weightsBytes': count(model['weightsBytes']),
              'reportSha256': checked(model['reportSha256'], SHA),
              'datasetSha256': checked(model['datasetSha256'], SHA),
              'splitSha256': {k: checked(model['splitSha256'][k], SHA) for k in ('train', 'validation')},
              'codeRevision': None if model.get('codeRevision') is None else checked(model['codeRevision'], REV)}
    metrics = raw['metrics']
    if type(metrics) is not dict:
        raise ValueError('Invalid metrics')
    allowed = ('training_loss', 'training_seconds', 'process_metrics', 'neural',
               'retrieval_baseline', 'nearest_baseline', 'mean_nearest_baseline',
               'style_mean_baseline', 'train_samples', 'validation_samples')
    previews = raw['previews']
    if type(previews) is not list or len(previews) > 6:
        raise ValueError('Invalid previews')
    preview_metadata = [{'index': count(p['index']), 'sha256': checked(p['sha256'], SHA)} for p in previews]
    if any(p['index'] > 5 for p in preview_metadata) or len({p['index'] for p in preview_metadata}) != len(preview_metadata):
        raise ValueError('Invalid preview index')
    return {'model': result, 'metrics': {k: numeric(metrics[k]) for k in allowed if k in metrics},
            'previews': preview_metadata, 'backupStatus': 'unverified'}


def run_a7_evidence_query(policy, args):
    tool, arguments = validate_args(policy, args)
    result = project(tool, query(tool, arguments), arguments)
    if len(json.dumps(result, allow_nan=False)) > 48000:
        raise ValueError('Private summary too large')
    return {'a7Evidence': result, 'tool': tool, 'readOnly': True, 'liveStatus': False}
