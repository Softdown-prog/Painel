"""Before/after host evidence for a single authorized CH Blender capacity probe."""
import json
import re
import time
from pathlib import Path

CONTRACT = "PANEL_CH_BLENDER_QUALIFICATION_V1"
CID = re.compile(r"[0-9a-f]{64}", re.ASCII)
MIN_AFTER_MIB = 768
MAX_CONTAINERS = 128


def memory_snapshot(text):
    fields = {}
    for key in ("MemAvailable", "SwapFree"):
        match = re.search(r"^"+key+r":\s+(\d+)\s+kB\s*$", text, re.M)
        if not match:
            raise ValueError("Required memory counter unavailable")
        fields[key+"MiB"] = int(match.group(1))//1024
    return fields


def snapshot(invoke, meminfo=None):
    """Read only running identities and selected state. Never return raw inspect output."""
    ids = invoke(["docker","ps","--no-trunc","--format","{{.ID}}"]).splitlines()
    if not 0 < len(ids) <= MAX_CONTAINERS or len(set(ids)) != len(ids) or any(not CID.fullmatch(x) for x in ids):
        raise ValueError("Unrecognized or empty running service inventory")
    services = {}
    # Inspect only state, restart count, image ID; not Config.Env or host paths.
    fmt = '{{json .Id}} {{json .Image}} {{json .RestartCount}} {{json .State.Status}} {{json .State.StartedAt}} {{json .State.OOMKilled}} {{if .State.Health}}{{json .State.Health.Status}}{{else}}null{{end}}'
    lines = invoke(["docker","inspect","--type","container","--format",fmt,*ids]).splitlines()
    decoder = json.JSONDecoder()
    for line in lines:
        values = []
        while line.strip():
            value,end = decoder.raw_decode(line.lstrip())
            values.append(value)
            line=line.lstrip()[end:]
        if len(values)!=7:
            raise ValueError("Invalid service state evidence")
        cid,image,restarts,status,started,oom,health=values
        if (cid not in ids or cid in services or not isinstance(image,str) or not re.fullmatch(r"sha256:[0-9a-f]{64}",image)
                or type(restarts) is not int or restarts<0 or not isinstance(started,str) or not started
                or type(oom) is not bool or status not in ("running","exited","restarting","paused","dead","created","removing")
                or health not in (None,"healthy","unhealthy","starting")):
            raise ValueError("Invalid service identity or state")
        services[cid]={"image":image,"restarts":restarts,"status":status,"started":started,"oom":oom,"health":health}
    if set(services)!=set(ids):
        raise ValueError("Incomplete service inventory")
    memory = memory_snapshot(Path("/proc/meminfo").read_text() if meminfo is None else meminfo)
    return {"services":services,"memory":memory}


def healthy(state):
    return state["status"]=="running" and not state["oom"] and state["health"] in (None,"healthy")


def public_snapshot(value):
    # No IDs, names, hashes, exact timestamps, configuration or environment.
    states = value["services"].values()
    return {"runningServices":len(value["services"]),
            "healthyWithCheck":sum(s["health"]=="healthy" and healthy(s) for s in states),
            "withoutHealthcheck":sum(s["health"] is None for s in states),
            "unhealthyOrNotRunning":sum(not healthy(s) for s in states),
            **value["memory"]}


def compare(before,after):
    b,a=before["services"],after["services"]
    common=set(b)&set(a)
    changed=sum(any(b[k][f]!=a[k][f] for f in ("image","restarts","started")) for k in common)
    unhealthy=sum(not healthy(s) for s in a.values())
    health_lost=sum(b[k]["health"]=="healthy" and a[k]["health"]!="healthy" for k in common)
    missing=len(set(b)-set(a))
    added=len(set(a)-set(b))
    checks={"sameRunningInventory":missing==0 and added==0,"noObservedRestartOrImageChange":changed==0,
            "allObservedServicesRunning":unhealthy==0,"noLostHealthcheck":health_lost==0,
            "postMemoryHeadroom":after["memory"]["MemAvailableMiB"]>=MIN_AFTER_MIB}
    return {"status":"pass" if all(checks.values()) else "error","checks":checks,
            "missingServices":missing,"newServices":added,"changedServices":changed,
            "before":public_snapshot(before),"after":public_snapshot(after)}


def qualify(take_snapshot,probe):
    start=time.monotonic()
    evidence={"contract":CONTRACT,"scope":"Docker state snapshots only; no HTTP health or continuous monitoring"}
    def result(overall,**extra):
        return {"status":overall,"qualification":{**evidence,**extra,
                "seconds":round(time.monotonic()-start,3)}}
    try:
        before=take_snapshot()
    except Exception:
        return result("blocked",status="blocked",code="CH_QUALIFICATION_BEFORE_UNAVAILABLE")
    if not all(healthy(s) for s in before["services"].values()):
        return result("blocked",status="blocked",code="CH_QUALIFICATION_BASELINE_UNHEALTHY",before=public_snapshot(before))
    try:
        raw=probe()
    except Exception:
        raw={"status":"error","code":"CH_PROBE_FAILED"}
    try:
        after=take_snapshot()
        report=compare(before,after)
    except Exception:
        report={"status":"error","code":"CH_QUALIFICATION_AFTER_UNAVAILABLE","before":public_snapshot(before)}
    status=raw["status"] if raw["status"]!="pass" else report["status"]
    return {**raw,"status":status,"qualification":{**evidence,**report,
            "seconds":round(time.monotonic()-start,3)}}
