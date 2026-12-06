"""Offline resource policy for the first CH Blender one-shot probe."""
import re

MIB = 1024**2
IMAGE = "ghcr.io/softdown-prog/ch_blender-terrania-probe@sha256:1070dfd8e919ba10fc05262b64bcb01a2a34d6f24df7e75bf3ba63c28f09f9dd"
IMAGE_ID = "sha256:ca898d7e5e20c180a00bd5036d3ba1b519998a956f150bcd0a0d3fdb171cdea8"
NAME = "panel-ch-blender-probe"
LABEL = "com.softload.panel.one-shot=ch-blender-probe-v1"


def assess(meminfo, cpuinfo, machine, free_bytes, active_names, image, online_cpus, *, image_ref=IMAGE, image_id=IMAGE_ID):
    match = re.search(r"^MemAvailable:\s+(\d+)\s+kB\s*$",meminfo,re.M)
    available = int(match.group(1))//1024 if match else 0
    flags = [set(line.split(":",1)[1].split()) for line in cpuinfo.splitlines()
             if line.startswith("flags") and ":" in line]
    busy = any(n.startswith(("panel-ws-", "terrania-candidate", "terrania-preflight",
                              "terrania-calibration", "ch-blender-terrania-probe", NAME))
               for n in active_names)
    checks = {"architecture":machine.lower() in ("x86_64","amd64"),
              "sse42":bool(flags) and all("sse4_2" in f for f in flags),
              "cpuHeadroom":online_cpus>=4, "memoryHeadroom":available>=2304,
              "diskHeadroom":free_bytes>=5*1024**3, "noKnownActiveBuild":not busy,
              "imagePinned":isinstance(image,dict) and image.get("Id")==image_id
                  and image_ref in (image.get("RepoDigests") or [])}
    return {"contract":"PANEL_CH_BLENDER_ADMISSION_V1","status":"pass" if all(checks.values()) else "blocked",
            "checks":checks,"availableMiB":available,"freeDiskMiB":free_bytes//MIB,
            "onlineCPUs":online_cpus,"scope":"snapshot only; no cross-executor reservation"}


def create_args():
    """No arguments from callers enter this argv."""
    return ["docker","create","--name",NAME,"--label",LABEL,"--pull=never",
            "--init","--read-only","--network=none","--cap-drop=ALL",
            "--security-opt=no-new-privileges:true","--user=61110:61110",
            "--cpus=2","--memory=1536m","--memory-swap=1536m","--pids-limit=128",
            "--tmpfs=/tmp:rw,nosuid,nodev,size=128m","--restart=no",
            "--log-driver=local","--log-opt=max-size=1m","--log-opt=max-file=1",
            IMAGE_ID]
