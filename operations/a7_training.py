"""Restricted, idempotent SSH bridge for the installed A7 training supervisor."""
import json
import os
from pathlib import Path
import re
import stat
import subprocess
import tempfile

CONFIG = Path('/etc/a7-training/bridge-jobs.json')
INBOX = Path('/etc/a7-training/jobs')
STATE = Path('/var/lib/a7-training')
FORGE = Path('/opt/a7-training/forge')
PYTHON = Path('/opt/a7-training/venv/bin/python')
NAME = re.compile(r'[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}')
STATUSES = {'queued', 'running', 'candidate', 'rejected', 'failed'}


def action_for(args):
    if type(args) is not dict or set(args) != {'action'} or args['action'] not in ('status', 'submit'):
        raise ValueError('Only fixed status and submit operations are supported')
    return args['action']


def read_json(path, *, trusted=False):
    with os.fdopen(os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK), 'rb') as f:
        info = os.fstat(f.fileno())
        if not stat.S_ISREG(info.st_mode) or info.st_size > 65536:
            raise ValueError('Expected a bounded regular file')
        if trusted and (info.st_uid != 0 or info.st_mode & 0o022):
            raise ValueError('Expected root-owned, non-writable configuration')
        return json.load(f)


def supervisor():
    result = subprocess.run(
        ['/usr/bin/systemctl', 'show', 'a7-training.service',
         '--property=LoadState,ActiveState,MainPID,NRestarts,MemoryCurrent,MemoryPeak,CPUUsageNSec'],
        check=True, text=True, capture_output=True, timeout=5)
    values = dict(line.split('=', 1) for line in result.stdout.splitlines() if '=' in line)
    public = {'loaded': values.get('LoadState') == 'loaded',
              'active': values.get('ActiveState') == 'active'}
    for key in ('MainPID', 'NRestarts', 'MemoryCurrent', 'MemoryPeak', 'CPUUsageNSec'):
        raw = values.get(key, '')
        public[key] = int(raw) if raw.isdecimal() else None
    return public


def profiles():
    specs = read_json(CONFIG, trusted=True)
    if type(specs) is not list or not 1 <= len(specs) <= 4:
        raise ValueError('Register one to four experimental jobs on the host')
    ids = []
    for spec in specs:
        if (type(spec) is not dict or type(spec.get('id')) is not str or not NAME.fullmatch(spec['id'])
                or type(spec.get('steps')) is not int or not 25 <= spec['steps'] <= 250):
            raise ValueError('Invalid registered pilot')
        ids.append(spec['id'])
    if len(ids) != len(set(ids)):
        raise ValueError('Repeated job ID')
    return specs


def validate_on_host(specs):
    revision = subprocess.check_output(['/usr/bin/git', 'rev-parse', 'HEAD'], cwd=FORGE,
                                      text=True, timeout=5).strip()
    if not re.fullmatch(r'[0-9a-f]{40}', revision) or any(s.get('revision') != revision for s in specs):
        raise ValueError('Installed Forge revision does not match the registered queue')
    # The existing trainer owns spec validation. Never import it into the root broker.
    code = ('import json,sys,numpy; '
            'from tools.a7_code_learning.automation.worker import validate; '
            '[validate(s) for s in json.load(sys.stdin)]')
    subprocess.run(['/usr/sbin/runuser', '-u', 'a7train', '--', str(PYTHON),
                    '-B', '-c', code], cwd=FORGE, text=True, input=json.dumps(specs),
                   check=True, capture_output=True, timeout=12,
                   env={'PATH':'/usr/bin:/bin','OPENBLAS_NUM_THREADS':'1','OMP_NUM_THREADS':'1'})


def durable_enqueue(specs):
    info = INBOX.lstat()
    if not stat.S_ISDIR(info.st_mode) or info.st_uid != 0 or info.st_mode & 0o022:
        raise ValueError('Unsafe training inbox')
    pending = []
    for spec in specs:
        target = INBOX / (spec['id'] + '.json')
        try:
            current = read_json(target, trusted=True)
        except FileNotFoundError:
            pending.append((target, spec))
        else:
            if current != spec:
                raise ValueError('Job ID already in use with a different definition')
    # The broker holds the infrastructure lock. Hard-link publication additionally
    # refuses an overwrite even if a local administrator submits at the same time.
    for target, spec in pending:
        fd, draft = tempfile.mkstemp(prefix='.a7-', dir=INBOX)
        try:
            with os.fdopen(fd, 'w') as f:
                os.fchmod(f.fileno(), 0o644)
                json.dump(spec, f, sort_keys=True, allow_nan=False)
                f.write('\n')
                f.flush()
                os.fsync(f.fileno())
            os.link(draft, target, follow_symlinks=False)
            dfd = os.open(INBOX, os.O_DIRECTORY | os.O_NOFOLLOW)
            try:
                os.fsync(dfd)
            finally:
                os.close(dfd)
        finally:
            os.unlink(draft)
    return len(pending)


def job_status(spec):
    jid = spec['id']
    data = {'id': jid, 'requestedSteps': spec['steps'], 'status': 'not_submitted',
            'completedSteps': 0, 'checkpointPresent': False, 'attemptLogPresent': False}
    job = STATE / jid
    try:
        current = read_json(job / 'state.json')
    except FileNotFoundError:
        if (INBOX / (jid + '.json')).is_file():
            data['status'] = 'queued'
        return data
    step, attempt = current.get('step'), current.get('attempt')
    phase = current.get('status')
    if (current.get('id') != jid or phase not in STATUSES or type(step) is not int
            or not 0 <= step <= spec['steps'] or step % 25
            or type(attempt) is not int or not 0 <= attempt <= spec['steps'] // 25 * 3):
        raise ValueError('Unexpected worker state')
    data.update(status=phase, completedSteps=step, attempt=attempt)
    if attempt:
        data['attemptLogPresent'] = (job / f'attempt-{attempt:06d}' / 'worker.log').is_file()
    checkpoint = current.get('checkpoint')
    if step and type(checkpoint) is list and len(checkpoint) == 2 and type(checkpoint[0]) is str:
        f = Path(checkpoint[0])
        if (f.name == f'step-{step:012d}.json' and f.parent.name == 'output'
                and re.fullmatch(r'attempt-[0-9]{6}', f.parent.parent.name)
                and f.parent.parent.parent == job):
            data['checkpointPresent'] = f.is_file() and not f.is_symlink()
    return data


def run_a7_training(policy, args):
    action = action_for(args)
    gate = policy.get('a7_training') or {}
    if gate.get('enabled') is not True:
        raise PermissionError('A7 bridge must be enabled by the host administrator')
    service = supervisor()
    if not CONFIG.exists() and action == 'status':
        return {'a7Training': {'service': service, 'campaignRegistered': False, 'jobs': []}}
    specs = profiles()
    submitted = 0
    if action == 'submit':
        if not service['active'] or not service['MainPID']:
            raise ValueError('Installed supervisor is not running')
        validate_on_host(specs)
        submitted = durable_enqueue(specs)
    return {'a7Training': {'service': service, 'campaignRegistered': True,
                           'newlyEnqueued': submitted,
                           'jobs': [job_status(spec) for spec in specs]}}
