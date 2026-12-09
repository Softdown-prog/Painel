#!/usr/bin/env python3
"""Host-owned terminal jobs. Only invoked through an explicitly installed helper.

Commands and output are transient root-readable files (0600); no command is put
in process arguments or journald. A systemd transient unit owns each job, not
the Panel API process, so restarting the API does not terminate SSH jobs.
"""
from __future__ import annotations
import fcntl
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import time
from datetime import datetime, timezone

ROOT = Path('/var/lib/vps-panel-terminal-jobs')
SELF = '/usr/local/libexec/vps-panel-terminal-jobs'
ID = re.compile(r'^[0-9a-f]{32}$')
FP = re.compile(r'^[0-9a-f]{16}$')
MAX_COMMAND = 4 * 1024 * 1024
MAX_OUTPUT = 64_000  # retain the newest 64k bytes, bounded host disk and API payload
MAX_AGE = 3600
MAX_RUNTIME = 1800
MAX_JOBS = 12
MAX_RETIRED_IDS = 256

def now():
    return datetime.now(timezone.utc).isoformat(timespec='milliseconds').replace('+00:00', 'Z')

def host_boot_id():
    """Stable within a Linux boot. Never exposed to browser or GitHub."""
    try:
        value=Path('/proc/sys/kernel/random/boot_id').read_text().strip()
    except OSError:
        return None
    return value if re.fullmatch(r'[0-9a-fA-F-]{36}',value) else None

def encode(obj):
    return json.dumps(obj, ensure_ascii=False, separators=(',', ':'))

def check_id(value):
    if not ID.fullmatch(value):
        raise ValueError('Invalid job ID')
    return value

def ensure_root():
    if os.geteuid() != 0:
        raise PermissionError('Only host root may manage terminal jobs')
    ROOT.mkdir(mode=0o700, parents=True, exist_ok=True)
    if ROOT.is_symlink() or ROOT.stat().st_uid != 0 or ROOT.stat().st_mode & 0o077:
        raise PermissionError('Unsafe terminal jobs directory')

def atomic(path: Path, data: bytes):
    with tempfile.NamedTemporaryFile(prefix='.staging-', dir=ROOT, delete=False) as file:
        stage=Path(file.name)
        os.fchmod(file.fileno(), 0o600)
        file.write(data)
        file.flush()
        os.fsync(file.fileno())
    try:
        os.replace(stage, path)
    finally:
        stage.unlink(missing_ok=True)

def meta_path(job_id):
    return ROOT / ('job-'+check_id(job_id)+'.json')

def read_meta(job_id):
    path=meta_path(job_id)
    if not path.is_file() or path.is_symlink():
        return None
    data=json.loads(path.read_text())
    if not isinstance(data,dict) or data.get('id')!=job_id:
        raise ValueError('Job identity mismatch')
    if data.get('state') not in ('running','completed','failed','cancelled','timed_out'):
        raise ValueError('Invalid persisted job state')
    if not isinstance(data.get('startedAt'),str) or not FP.fullmatch(str(data.get('fingerprint',''))):
        raise ValueError('Invalid persisted job metadata')
    return data

# Fail closed: arbitrary shell output can contain secrets without any recognizable
# token format. Only fixed, non-secret status literals survive in the receipt.
# Live administrative output retains its existing private, short-lived handling.
RECEIPT_LINES = frozenset(('OK','PASS','FAIL','SUCCESS','ERROR','DONE','recibo-ok',
                           'TOOLBOX_SUCCESS','tarefa-original','hello-from-host'))
RECEIPT_MAX_LINES = 200

def filtered_receipt_output(job_id):
    path=ROOT/('output-'+check_id(job_id)+'.txt')
    if not path.is_file() or path.is_symlink():
        return '',False
    with path.open('rb') as stream:
        raw=stream.read(MAX_OUTPUT+1)
    lines=raw.decode('utf-8','replace').split('\n')
    kept=[]
    omitted=False
    for line in lines:
        line=line.removesuffix('\r')
        if not line:
            continue
        if line in RECEIPT_LINES and len(kept)<RECEIPT_MAX_LINES:
            kept.append(line)
        else:
            omitted=True
    if len(raw)>MAX_OUTPUT:
        omitted=True
    return '\n'.join(kept),omitted

def save(data):
    output,omitted=filtered_receipt_output(data['id'])
    data['receipt']={
        'id':data['id'],'state':data['state'],'confirmedAt':now(),
        'startedAt':data['startedAt'],'finishedAt':data.get('finishedAt'),
        'exitCode':data.get('exitCode'),'output':output,'outputOmitted':omitted,
        'truncated':bool(data.get('truncated',False)),
        'retentionSeconds':MAX_AGE,'retentionMaxJobs':MAX_JOBS,
    }
    # The receipt and execution metadata are committed together, not in two files.
    atomic(meta_path(data['id']), encode(data).encode('utf-8'))

def unit(job_id):
    return 'vps-panel-terminal-'+check_id(job_id)+'.service'

def systemd_state(job_id):
    result=subprocess.run(['systemctl','show',unit(job_id),
                          '--property=LoadState,ActiveState,Result', '--no-pager'],
                         capture_output=True, text=True, timeout=5)
    props=dict(line.split('=',1) for line in result.stdout.splitlines() if '=' in line)
    if result.returncode:
        return ('unavailable','unknown')
    if props.get('LoadState') == 'not-found':
        return ('not-found','unknown')
    return props.get('ActiveState','unavailable'),props.get('Result','unknown')

def reconcile(data):
    if data['state'] != 'running':
        return data
    # A new Linux boot proves the old transient unit cannot still run.
    # Preserve uncertainty during an ordinary systemctl outage instead.
    recorded_boot=data.get('bootId')
    current_boot=host_boot_id()
    rebooted=bool(recorded_boot and current_boot and recorded_boot!=current_boot)
    if rebooted:
        data['state']='failed'
        data['finishedAt']=now()
        data['exitCode']=None
        data['error']='O host reiniciou durante a tarefa. Confira a VPS antes de repetir.'
        save(data)
        (ROOT/('script-'+data['id']+'.sh')).unlink(missing_ok=True)
        return data
    active, result=systemd_state(data['id'])
    if active == 'unavailable':
        # A failed observation is not a new confirmation of running state.
        return {**data,'stateConfirmed':False}
    if active in ('active','activating','deactivating'):
        return data
    started=data.get('startedAt')
    seconds=0
    try:
        seconds=time.time()-datetime.fromisoformat(started.replace('Z','+00:00')).timestamp()
    except (TypeError,ValueError,AttributeError):
        seconds=MAX_RUNTIME+1
    # Race immediately after start: systemd-run may have queued the unit.
    if active == 'inactive' and seconds < 5:
        return data
    if active in ('inactive','failed','not-found') and seconds>=5:
        data['state']='cancelled' if data.get('cancelRequested') else ('timed_out' if result=='timeout' or seconds>MAX_RUNTIME+5 else 'failed')
        data['finishedAt']=now()
        data['error']=None if data['state'] in ('timed_out','cancelled') else 'SSH job ended without confirmed completion. Verify the VPS.'
        data['exitCode']=None
        save(data)
        # A killed transient unit may have skipped Python's cleanup.
        (ROOT/('script-'+data['id']+'.sh')).unlink(missing_ok=True)
    return data

def expired_ids():
    path=ROOT/'expired-ids.json'
    if not path.exists():
        return {}
    if path.is_symlink():
        raise ValueError('Unsafe expiry index')
    data=json.loads(path.read_text())
    if not isinstance(data,dict) or any(not ID.fullmatch(k) or not isinstance(v,(int,float)) for k,v in data.items()):
        raise ValueError('Invalid expiry index')
    return {k:v for k,v in data.items() if time.time()-v<=MAX_AGE}

def prune(strict=False):
    """Prune finished jobs and expired orphaned private files.

    In start mode, fail closed if metadata cannot be read: an unknown active
    unit must never be mistaken for an available execution slot.
    """
    entries=[]
    now=time.time()
    expired=expired_ids()
    for path in ROOT.glob('job-*.json'):
        match=re.fullmatch(r'job-([0-9a-f]{32})\.json',path.name)
        if not match or path.is_symlink():
            continue
        try:
            data=read_meta(match.group(1))
            data=reconcile(data)
            entries.append(data)
        except (OSError,ValueError,KeyError,TypeError,json.JSONDecodeError):
            if strict:
                raise ValueError('Private job metadata is invalid; manual inspection required')
            continue
    entries.sort(key=lambda d:d['startedAt'],reverse=True)
    for i, entry in enumerate(entries):
        if entry['state']=='running':
            continue
        try:
            age=time.time()-datetime.fromisoformat(entry['finishedAt'].replace('Z','+00:00')).timestamp()
        except (TypeError,ValueError,AttributeError):
            age=MAX_AGE+1
        if age>MAX_AGE or i>=MAX_JOBS:
            expired[entry['id']]=now
            for name in ('job-'+entry['id']+'.json','output-'+entry['id']+'.txt',
                         'script-'+entry['id']+'.sh'):
                (ROOT/name).unlink(missing_ok=True)
    # Clean up only files lacking metadata, after the maximum runtime plus
    # retention and a safety margin. Do not remove symlinks or unknown files.
    # Corrupt metadata is intentionally retained for administrator inspection.
    for kind,extension in (('script','sh'),('output','txt')):
        for path in ROOT.glob(kind+'-*.'+extension):
            match=re.fullmatch(kind+r'-([0-9a-f]{32})\.'+extension,path.name)
            if not match or path.is_symlink() or not path.is_file():
                continue
            if meta_path(match.group(1)).exists():
                continue
            try:
                if now - path.stat().st_mtime > MAX_RUNTIME + MAX_AGE + 300:
                    path.unlink()
            except OSError:
                pass
    bounded=dict(sorted(expired.items(),key=lambda item:item[1],reverse=True)[:MAX_JOBS])
    if bounded or (ROOT/'expired-ids.json').exists():
        atomic(ROOT/'expired-ids.json',encode(bounded).encode('utf-8'))
    return [entry for entry in entries if meta_path(entry['id']).exists()]

def public(data):
    if data is None:
        return None
    output=ROOT/('output-'+data['id']+'.txt')
    content=output.read_bytes()[:MAX_OUTPUT].decode('utf-8','replace') if output.is_file() and not output.is_symlink() else ''
    finished=data.get('finishedAt')
    end=datetime.fromisoformat(finished.replace('Z','+00:00')).timestamp() if finished else time.time()
    start=datetime.fromisoformat(data['startedAt'].replace('Z','+00:00')).timestamp()
    return {'id':data['id'],'state':data['state'],'startedAt':data['startedAt'],
            'finishedAt':finished,'exitCode':data.get('exitCode'),
            'output':content,'truncated':data.get('truncated',False),
            'durationMs':max(0,round((end-start)*1000)),
            'error':data.get('error'),'fingerprint':data['fingerprint'],
            'stateConfirmed':data.get('stateConfirmed',True),
            'receipt':data.get('receipt')}

def retired_ids():
    """Short-lived admission vetoes, independent of the output history."""
    path=ROOT/'retired-ids.json'
    if path.is_symlink():
        raise ValueError('Unsafe retirement index')
    if not path.exists():
        return {}
    data=json.loads(path.read_text())
    if not isinstance(data,dict) or any(not ID.fullmatch(k) or type(v) is not int for k,v in data.items()):
        raise ValueError('Invalid retirement index')
    return {k:v for k,v in data.items() if time.time()-v<=MAX_AGE}

def no_loaded_unit(job_id):
    # Unlike show on a missing unit, a successful list can positively return
    # zero matches. A timeout, error, or any listed unit keeps the guard.
    result=subprocess.run(['systemctl','list-units','--all','--plain','--no-legend',
                           '--no-pager',unit(job_id)],
                          capture_output=True,text=True,timeout=5)
    return result.returncode==0 and not result.stdout.strip()

def retire_missing(job_id):
    """Called under the same lock as start; never launches or cancels anything."""
    check_id(job_id)
    entries=prune(strict=True)
    if any(entry['state']=='running' for entry in entries):
        return {'retired':False}
    if any(entry['id']==job_id for entry in entries) or job_id in expired_ids():
        return {'retired':False}
    # Do not infer absence from a deleted/corrupt receipt or a systemd outage.
    if (ROOT/('script-'+job_id+'.sh')).exists() or (ROOT/('output-'+job_id+'.txt')).exists():
        return {'retired':False}
    if not no_loaded_unit(job_id):
        return {'retired':False}
    retired=retired_ids()
    if job_id not in retired and len(retired)>=MAX_RETIRED_IDS:
        return {'retired':False}
    retired[job_id]=int(time.time())
    atomic(ROOT/'retired-ids.json',encode(retired).encode('utf-8'))
    return {'retired':True}

def start(job_id, fingerprint):
    check_id(job_id)
    if not FP.fullmatch(fingerprint):
        raise ValueError('Invalid command fingerprint')
    # Shared across API replicas and restarts; do not accept two simultaneous jobs.
    existing=prune(strict=True)
    if job_id in expired_ids() or job_id in retired_ids():
        raise ValueError('Job identity expired or retired')
    previous=read_meta(job_id)
    if previous:
        if previous['fingerprint']!=fingerprint:
            raise ValueError('Job identity already used')
        return {'job':public(reconcile(previous))}
    if any(entry['state']=='running' for entry in existing):
        return {'busy':True}
    script=sys.stdin.buffer.read(MAX_COMMAND+1)
    if not 0<len(script)<=MAX_COMMAND or not script.strip() or b'\x00' in script:
        raise ValueError('Invalid script length or content')
    if hashlib.sha256(script).hexdigest()[:16]!=fingerprint:
        raise ValueError('Fingerprint does not match script')
    # A persistent, periodic timer is installed separately on the host.
    # Fail closed if it is not running: avoid orphaned sensitive artifacts.
    gc=subprocess.run(['systemctl','is-active','--quiet','vps-panel-terminal-gc.timer'],
                      stdin=subprocess.DEVNULL,capture_output=True,timeout=5)
    if gc.returncode != 0:
        raise RuntimeError('Host cleanup timer is not active')
    script_path=ROOT/('script-'+job_id+'.sh')
    # Never log the command or put it in systemd unit arguments.
    fd=os.open(script_path,os.O_WRONLY|os.O_CREAT|os.O_EXCL|os.O_NOFOLLOW,0o600)
    with os.fdopen(fd,'wb') as file:
        file.write(script)
        file.write(b'\n')
    data={'id':job_id,'fingerprint':fingerprint,'state':'running','startedAt':now(),
          'finishedAt':None,'exitCode':None,'error':None,'truncated':False,
          'cancelRequested':False,'bootId':host_boot_id()}
    save(data)
    cmd=['systemd-run','--quiet','--collect','--unit='+unit(job_id),
         '--property=RuntimeMaxSec=1800','--property=MemoryMax=2147483648',
         '/usr/bin/python3', SELF, 'run',job_id]
    try:
        subprocess.run(cmd,stdin=subprocess.DEVNULL,check=True,timeout=10,
                       capture_output=True)
    except (subprocess.SubprocessError,OSError):
        data['state']='failed'
        data['finishedAt']=now()
        data['error']='Could not start host job supervisor'
        save(data)
        script_path.unlink(missing_ok=True)
        raise RuntimeError('Could not start host job supervisor')
    return {'job':public(data)}

def run(job_id):
    data=read_meta(job_id)
    if data is None or data['state']!='running':
        raise ValueError('Job not running')
    script=ROOT/('script-'+job_id+'.sh')
    output=ROOT/('output-'+job_id+'.txt')
    fd=os.open(output,os.O_RDWR|os.O_CREAT|os.O_EXCL|os.O_NOFOLLOW,0o600)
    code=None
    try:
        # systemd owns this process group; API/SSH disconnect cannot kill it.
        # sh reads the script by pathname, never via argv.
        with os.fdopen(fd,'w+b',buffering=0) as file:
            process=subprocess.Popen(['/bin/sh',str(script)],stdin=subprocess.DEVNULL,
                                     stdout=subprocess.PIPE,stderr=subprocess.STDOUT,
                                     close_fds=True)
            assert process.stdout is not None
            total=0
            with process.stdout:
                while True:
                    block=os.read(process.stdout.fileno(),8192)
                    if not block:
                        break
                    total+=len(block)
                    # Preserve the tail of verbose builds. Do not grow disk or
                    # expose unbounded output via SSH/HTTP. Each rewrite uses at
                    # most MAX_OUTPUT bytes and the file stays root-only (0600).
                    file.seek(0,os.SEEK_END)
                    size=file.tell()
                    if size+len(block)<=MAX_OUTPUT:
                        file.write(block)
                    else:
                        if len(block)>=MAX_OUTPUT:
                            tail=block[-MAX_OUTPUT:]
                        else:
                            keep=MAX_OUTPUT-len(block)
                            file.seek(max(0,size-keep))
                            tail=file.read(keep)+block
                        file.seek(0)
                        file.write(tail)
                        file.truncate(len(tail))
                    if total>MAX_OUTPUT and not data['truncated']:
                        data['truncated']=True
                        with open(ROOT/'operations.lock','a+') as lock:
                            fcntl.flock(lock,fcntl.LOCK_EX)
                            latest=read_meta(job_id)
                            if latest is not None and latest['state']=='running':
                                latest['truncated']=True
                                save(latest)
            code=process.wait()
    finally:
        script.unlink(missing_ok=True)
        with open(ROOT/'operations.lock','a+') as lock:
            fcntl.flock(lock,fcntl.LOCK_EX)
            latest=read_meta(job_id)
            if latest is not None and latest['state']=='running':
                latest['state']='cancelled' if latest.get('cancelRequested') else ('completed' if code==0 else 'failed')
                latest['exitCode']=code
                latest['finishedAt']=now()
                latest['truncated']=data['truncated']
                save(latest)
    return code if code is not None else 1

def cancel(job_id):
    data=read_meta(job_id)
    if data is None:
        return {'notFound':True}
    data=reconcile(data)
    if data.get('stateConfirmed') is False:
        return {'job':public(data)}
    if data['state']=='running':
        data['cancelRequested']=True
        save(data)
        subprocess.run(['systemctl','stop','--no-block',unit(job_id)],
                       capture_output=True,timeout=8,check=False)
    return {'job':public(data)}

def main():
    os.umask(0o077)
    ensure_root()
    action=sys.argv[1] if len(sys.argv)>1 else ''
    with open(ROOT/'operations.lock','a+') as lock:
        if action != 'run':
            fcntl.flock(lock,fcntl.LOCK_EX)
        if action=='start' and len(sys.argv)==4:
            answer=start(sys.argv[2],sys.argv[3])
        elif action=='current' and len(sys.argv)==2:
            entries=prune()
            answer={'job':public(entries[0]) if entries else None}
        elif action=='status' and len(sys.argv)==3:
            job_id=check_id(sys.argv[2])
            entries=prune()
            entry=next((item for item in entries if item['id']==job_id),None)
            answer={'job':public(entry),'expired':entry is None and job_id in expired_ids()}
        elif action=='retire' and len(sys.argv)==3:
            answer=retire_missing(sys.argv[2])
        elif action=='cancel' and len(sys.argv)==3:
            answer=cancel(check_id(sys.argv[2]))
        elif action=='prune' and len(sys.argv)==2:
            prune()
            if (ROOT/'retired-ids.json').exists():
                atomic(ROOT/'retired-ids.json',encode(retired_ids()).encode('utf-8'))
            answer={'ok':True}
        elif action=='run' and len(sys.argv)==3:
            sys.exit(run(check_id(sys.argv[2])))
        else:
            raise ValueError('Unsupported action')
    print(encode(answer))

if __name__=='__main__':
    try:
        main()
    except (ValueError,PermissionError) as error:
        print(encode({'error':str(error)}))
        sys.exit(2)
    except Exception:
        print(encode({'error':'Host terminal job operation failed'}))
        sys.exit(1)
