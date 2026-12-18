#!/usr/bin/env python3
"""One-time host-admin activation; never opens a shell or starts training."""
import fcntl
import hashlib
import json
import os
from pathlib import Path
import stat
import tempfile

ROOT = Path('/usr/local/lib/vps-operations')
POLICY = Path('/etc/vps-operations/policy.json')
LOCK = Path('/var/lib/vps-operations/infrastructure.lock')
SOURCE = Path(__file__).resolve().parent
BASE = '767cceb8dda347ba8ad34f629efd9360aaa69e087f74ac4feff251f498317e8b'
OWNER = '189416996'


def trusted(path):
    info = path.lstat()
    if not stat.S_ISREG(info.st_mode) or info.st_uid != 0 or info.st_mode & 0o022:
        raise SystemExit('Expected a root-owned regular file: ' + str(path))
    return path.read_bytes()


def replace(path, data, mode):
    with tempfile.NamedTemporaryFile(dir=path.parent, prefix='.a7-install-', delete=False) as f:
        temp = Path(f.name)
        try:
            f.write(data)
            os.fchmod(f.fileno(), mode)
            f.flush()
            os.fsync(f.fileno())
            os.replace(temp, path)
            fd = os.open(path.parent, os.O_DIRECTORY | os.O_NOFOLLOW)
            try:
                os.fsync(fd)
            finally:
                os.close(fd)
        finally:
            temp.unlink(missing_ok=True)


def main():
    if os.geteuid() != 0:
        raise SystemExit('Run only from trusted VPS administrator access')
    os.umask(0o077)
    receiver = trusted(SOURCE / 'receiver.py')
    handler = trusted(SOURCE / 'a7_training.py')
    compile(receiver, 'receiver.py', 'exec')
    compile(handler, 'a7_training.py', 'exec')
    fd = os.open(LOCK, os.O_NOFOLLOW | os.O_CREAT | os.O_RDWR, 0o600)
    with os.fdopen(fd, 'rb') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        old = trusted(ROOT / 'receiver.py')
        if old != receiver and hashlib.sha256(old).hexdigest() != BASE:
            raise SystemExit('Installed receiver differs from audited base; no files changed')
        op = ROOT / 'a7_training.py'
        if (op.exists() or op.is_symlink()) and trusted(op) != handler:
            raise SystemExit('Existing A7 handler differs; no files changed')
        policy = json.loads(trusted(POLICY))
        configs = [c for c in policy['repositories'].values() if c.get('name') == 'Softdown-prog/Painel']
        if (len(configs) != 1 or OWNER not in policy['actor_ids']
                or 'vps-command.yml' not in configs[0]['workflows']
                or 'infrastructure' not in configs[0]['projects']
                or 'inventory' not in configs[0]['operations']):
            raise SystemExit('Existing Painel SSH authorization not found; no files changed')
        gate = {'enabled': True, 'actor_ids': [OWNER]}
        if 'a7_training' in policy and policy['a7_training'] != gate:
            raise SystemExit('Existing A7 policy differs; no files changed')
        if 'a7_training' not in configs[0]['operations']:
            configs[0]['operations'].append('a7_training')
        policy['a7_training'] = gate
        payload = (json.dumps(policy, indent=2, sort_keys=True) + '\n').encode()
        # Install implementation first; leave access disabled until final atomic write.
        replace(op, handler, 0o644)
        replace(ROOT / 'receiver.py', receiver, 0o644)
        replace(POLICY, payload, 0o600)
    print('A7 SSH operation enabled for the registered owner. No training submitted.')


if __name__ == '__main__':
    main()
