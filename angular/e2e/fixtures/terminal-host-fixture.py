"""Isolated host helper adapter: fake systemd launch only; execute a fixed test script once."""
import importlib.util
from pathlib import Path
from io import BytesIO, TextIOWrapper
from unittest.mock import patch, MagicMock
import hashlib
import json
import sys

source, directory, action, job_id = sys.argv[1:5]
spec = importlib.util.spec_from_file_location('host', source)
host = importlib.util.module_from_spec(spec)
spec.loader.exec_module(host)
host.ROOT = Path(directory)
host.systemd_state = lambda _id: ('active', 'success')
command = br'printf "recibo-ok\nFAKE_SECRET_DO_NOT_PERSIST\n"; printf x >> contador; while [ ! -f liberar ]; do sleep 0.1; done'
if action == 'start':
    fingerprint = hashlib.sha256(command).hexdigest()[:16]
    with patch.object(sys, 'stdin', TextIOWrapper(BytesIO(command))), patch.object(host.subprocess, 'run', return_value=MagicMock(returncode=0)):
        result = host.start(job_id, fingerprint)
elif action == 'run':
    result = {'exitCode': host.run(job_id)}
elif action == 'status':
    entries = host.prune()
    entry = next((item for item in entries if item['id'] == job_id), None)
    result = {'job': host.public(entry), 'expired': entry is None and job_id in host.expired_ids()}
elif action == 'current':
    entries = host.prune()
    result = {'job': host.public(entries[0]) if entries else None}
else:
    raise ValueError('unsupported fixture action')
print(json.dumps(result))
