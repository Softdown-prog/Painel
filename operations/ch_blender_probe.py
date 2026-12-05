#!/usr/bin/env python3
"""Manual administrator-only CH Blender capacity probe; not installed or exposed by Panel."""
import argparse
import fcntl
import json
import math
import os
import platform
import re
import shutil
import subprocess
from pathlib import Path

from ch_blender_admission import assess, create_args, IMAGE, NAME
from ch_blender_qualification import qualify, snapshot

LOCK = Path("/run/lock/panel-ch-blender-probe.lock")
CID = re.compile(r"[0-9a-f]{64}")


def command(argv, timeout=15):
    p = subprocess.run(argv, capture_output=True, text=True, timeout=timeout, check=False)
    if p.returncode:
        raise RuntimeError("Docker operation failed: "+argv[1])
    return p.stdout


def host_check():
    if platform.system() != "Linux":
        raise ValueError("Linux host required")
    info = json.loads(command(["docker","info","--format","{{json .}}"]))
    if info.get("OSType")!="linux" or info.get("CgroupVersion")!="2":
        raise ValueError("Linux Docker with cgroup v2 required")
    root = Path(info["DockerRootDir"])
    if not root.is_absolute() or not root.is_dir():
        raise ValueError("Docker data root unavailable")
    names = command(["docker","ps","-a","--format","{{.Names}}"]).splitlines()
    # Stale probe names also block; no automatic takeover.
    active = command(["docker","ps","--format","{{.Names}}"]).splitlines()
    active += [n for n in names if n == NAME]
    try:
        images = json.loads(command(["docker","image","inspect",IMAGE]))
        image = images[0] if len(images)==1 else None
    except (RuntimeError,ValueError,IndexError,TypeError):
        image = None
    return assess(Path("/proc/meminfo").read_text(),Path("/proc/cpuinfo").read_text(),
                  platform.machine(),shutil.disk_usage(root).free,active,image,
                  min(os.cpu_count() or 0,int(info.get("NCPU",0))))


def verify(log,state):
    if state.get("Status")!="exited" or state.get("ExitCode")!=0 or state.get("OOMKilled") is not False:
        raise ValueError("Probe did not exit cleanly")
    records=[line.removeprefix("CH_SMOKE_RESULT ") for line in log.splitlines()
             if line.startswith("CH_SMOKE_RESULT ")]
    if len(records)!=1:
        raise ValueError("Expected exactly one smoke report")
    r=json.loads(records[0])
    expected={"contract":"CH_TERRANIA_VPS_SMOKE_V1","status":"pass","device":"CPU",
              "denoiser":"OPENIMAGEDENOISE","threads":2,"samples":8,"resolution":[480,480],
              "promotion":"candidate-not-approved"}
    if any(r.get(k)!=v for k,v in expected.items()) or not str(r.get("blender","")).startswith("5.3.0"):
        raise ValueError("Unexpected smoke report")
    for key,limit in (("seconds",615),("processPeakRSSMiB",1536)):
        n=r.get(key)
        if type(n) not in (int,float) or not math.isfinite(n) or not 0<n<=limit:
            raise ValueError("Invalid metric: "+key)
    peak=r.get("cgroupPeakBytes")
    if type(peak) is not int or not 0<peak<=1536*1024**2:
        raise ValueError("Invalid cgroup peak")
    if not CID.fullmatch(str(r.get("pngSha256",""))):
        raise ValueError("Missing PNG digest")
    return {k:r[k] for k in (*expected,"blender","seconds","processPeakRSSMiB","cgroupPeakBytes","pngSha256")}


def run_probe(check=host_check,invoke=command):
    admission=check()
    if admission["status"]!="pass":
        return {"contract":"PANEL_CH_BLENDER_PROBE_V1","status":"blocked","admission":admission}
    cid=None
    result={"contract":"PANEL_CH_BLENDER_PROBE_V1","status":"error"}
    stage="create"
    try:
        raw=invoke(create_args()).strip()
        if not CID.fullmatch(raw):
            raise ValueError("Unrecognized container ID; inspect stale name manually")
        cid=raw
        stage="start"
        invoke(["docker","start",cid])
        stage="wait"
        code=invoke(["docker","wait",cid],timeout=625).strip()
        stage="verify"
        state=json.loads(invoke(["docker","inspect","--format","{{json .State}}",cid]))
        if code!="0":
            raise ValueError("Nonzero container exit")
        log=invoke(["docker","logs","--tail","200",cid])
        result.update(status="pass",probe=verify(log,state))
    except (RuntimeError,OSError,ValueError,TypeError,KeyError,subprocess.TimeoutExpired) as exc:
        result.update(stage=stage,code="CH_PROBE_FAILED",message=str(exc)[:160])
    finally:
        if cid:
            try:
                # Only the immutable ID returned by this invocation, never a name or global prune.
                invoke(["docker","rm","-f",cid])
                result["cleanup"]="removed-own-container"
            except (RuntimeError,OSError,subprocess.TimeoutExpired):
                result.update(status="error",code="CH_PROBE_CLEANUP_FAILED",cleanup="operator-review",containerId=cid)
    return result


def locked_probe():
    fd=os.open(LOCK,os.O_CREAT|os.O_RDWR|os.O_NOFOLLOW,0o600)
    with os.fdopen(fd,"w") as lock:
        fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        return qualify(lambda: snapshot(command),run_probe)


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("action",choices=("check","probe"))
    p.add_argument("--confirm",default="")
    args=p.parse_args()
    try:
        if args.action=="check":
            result=host_check()
        else:
            if args.confirm!="RUN:ch-blender-probe" or os.geteuid()!=0:
                raise ValueError("Local administrator confirmation required")
            result=locked_probe()
    except (OSError,RuntimeError,ValueError,KeyError,TypeError,subprocess.TimeoutExpired) as exc:
        result={"contract":"PANEL_CH_BLENDER_PROBE_V1","status":"error","code":"CH_PROBE_ADMISSION","message":str(exc)[:160]}
    print(json.dumps(result,separators=(",",":")))
    return 0 if result["status"]=="pass" else 1


if __name__=="__main__":
    raise SystemExit(main())
