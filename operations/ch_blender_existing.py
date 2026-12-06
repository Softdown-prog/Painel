"""One bounded smoke using the reviewed, stopped CH Blender container."""
import calendar
from dataclasses import dataclass
from datetime import datetime, timezone
import fcntl
import hashlib
import json
import os
from pathlib import Path
import platform
import re
import shutil
import stat
import subprocess
import time

from ch_blender_admission import assess, MIB
from ch_blender_probe import CID, LOCK, command, verify

ACTION = "smoke-existing"
CONFIRM = "RUN:ch-blender-smoke-existing"
CONTRACT = "PANEL_CH_BLENDER_EXISTING_SMOKE_V1"
NAME = "ch-blender-render"
MAX_SECONDS = 625
DIGEST = re.compile(r"sha256:[0-9a-f]{64}")
IMAGE = re.compile(r"ghcr\.io/softdown-prog/[a-z0-9_./-]+@sha256:[0-9a-f]{64}")
STAMP = re.compile(r"(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)(?:\.([0-9]{1,9}))?Z")
FAILURES = (OSError, RuntimeError, ValueError, KeyError, TypeError, AttributeError, subprocess.TimeoutExpired)


@dataclass(frozen=True)
class Profile:
    container_id: str
    image_ref: str
    image_id: str
    config_sha256: str


# Set only after separate review of the exact container, self-bounded smoke
# entrypoint and updater participation in LOCK. Never learn pins from Docker.
APPROVED_PROFILE = None


def timestamp_ns(value):
    match = STAMP.fullmatch(value)
    if not match:
        raise ValueError("Invalid Docker timestamp")
    date = datetime.fromisoformat(match[1])
    return calendar.timegm(date.timetuple()) * 10**9 + int((match[2] or "").ljust(9, "0"))


def config_hash(container):
    config = [container[key] for key in ("Path", "Args", "Config", "HostConfig", "Mounts")]
    return hashlib.sha256(json.dumps(config, sort_keys=True, separators=(",", ":")).encode()).hexdigest()


def inspect(invoke, target):
    return json.loads(invoke(["docker", "inspect", "--type", "container", "--format", "{{json .}}", target]))


def check_container(container, profile):
    host = container["HostConfig"]
    memory = host["Memory"]
    if (container["Id"] != profile.container_id or container["Name"] != "/" + NAME
            or container["Image"] != profile.image_id or config_hash(container) != profile.config_sha256
            or host["NetworkMode"] != "none" or set(container["NetworkSettings"]["Networks"]) - {"none"}
            or host["Privileged"] is not False or host["ReadonlyRootfs"] is not True
            or host["AutoRemove"] is not False or host["RestartPolicy"]["Name"] not in ("no", "")
            or host["PidMode"] or host["IpcMode"] not in ("none", "private")
            or host["CapAdd"] or "ALL" not in (host["CapDrop"] or [])
            or not set(host["SecurityOpt"] or []) & {"no-new-privileges:true", "no-new-privileges"}
            or not re.fullmatch(r"[1-9][0-9]*:[1-9][0-9]*", container["Config"]["User"])
            or container["Mounts"] or host["Binds"] or host["Devices"] or host["DeviceRequests"]
            or not 0 < memory <= 1536 * MIB or host["MemorySwap"] != memory
            or not 0 < host["NanoCpus"] <= 2_000_000_000 or not 0 < host["PidsLimit"] <= 128):
        raise ValueError("Container differs from reviewed smoke profile")
    return container["State"]


def check_host(invoke, image, profile):
    info = json.loads(invoke(["docker", "info", "--format", "{{json .}}"]))
    root = Path(info["DockerRootDir"])
    if info["OSType"] != "linux" or info["CgroupVersion"] != "2" or not root.is_absolute():
        raise ValueError("Host capacity unavailable")
    active = invoke(["docker", "ps", "--format", "{{.Names}}"]).splitlines()
    if NAME in active:
        raise ValueError("Dedicated container already active")
    return assess(Path("/proc/meminfo").read_text(), Path("/proc/cpuinfo").read_text(),
                  platform.machine(), shutil.disk_usage(root).free, active, image,
                  min(os.cpu_count() or 0, info["NCPU"]),
                  image_ref=profile.image_ref, image_id=profile.image_id)


def check_report(log, state, started_ns, finished_ns):
    records = []
    for line in log.splitlines():
        stamp, _, content = line.partition(" ")
        if content.startswith("CH_SMOKE_RESULT "):
            if not started_ns <= timestamp_ns(stamp) <= finished_ns:
                raise ValueError("Stale smoke report")
            records.append(content)
    report = verify("\n".join(records), state)
    if not re.fullmatch(r"5\.3\.0(?: [A-Za-z0-9 .()+-]{1,64})?", report["blender"]):
        raise ValueError("Unexpected Blender version")
    return report


def execute(profile, invoke, capacity):
    phase = "admission"
    result = {"contract": CONTRACT, "container": NAME, "status": "blocked"}
    cid = profile.container_id
    try:
        before = check_container(inspect(invoke, NAME), profile)
        if before["Status"] not in ("created", "exited") or before["Running"] is not False:
            return dict(result, code="CH_EXISTING_BUSY")
        image = json.loads(invoke(["docker", "image", "inspect", "--format", "{{json .}}", profile.image_id]))
        digests = image["RepoDigests"]
        if image["Id"] != profile.image_id or not isinstance(digests, list) or profile.image_ref not in digests:
            return dict(result, code="CH_EXISTING_IMAGE_MISMATCH")
        admission = capacity(invoke, image, profile)
        if admission["status"] != "pass":
            return dict(result, code="CH_EXISTING_CAPACITY", admission=admission)
        if check_container(inspect(invoke, cid), profile) != before:
            return dict(result, code="CH_EXISTING_BUSY")
        result.update(imageRef=profile.image_ref, imageId=profile.image_id, initialStatus=before["Status"])
        phase = "start"
        requested_ns = time.time_ns()
        if invoke(["docker", "start", cid]).strip() != cid:
            raise ValueError("Unconfirmed start")
        phase = "wait"
        try:
            code = invoke(["docker", "wait", cid], timeout=MAX_SECONDS).strip()
        except FAILURES:
            current = check_container(inspect(invoke, cid), profile)
            if (current["Status"] == "running" and current["Running"] is True
                    and requested_ns <= timestamp_ns(current["StartedAt"]) <= time.time_ns()):
                phase = "stop"
                invoke(["docker", "stop", "--time", "5", cid])
                stopped = check_container(inspect(invoke, cid), profile)
                if stopped["Status"] == "exited" and stopped["StartedAt"] == current["StartedAt"]:
                    return dict(result, status="error", code="CH_EXISTING_WAIT_FAILED", finalStatus="exited")
            raise
        phase = "receipt"
        after = check_container(inspect(invoke, cid), profile)
        start, finish = after["StartedAt"], after["FinishedAt"]
        a, b = timestamp_ns(start), timestamp_ns(finish)
        if (code != "0" or after["Running"] is not False or not requested_ns <= a < b <= time.time_ns()
                or b - a > MAX_SECONDS * 10**9):
            raise ValueError("Invalid smoke lifetime or exit")
        logs = invoke(["docker", "logs", "--timestamps", "--since", start, "--until", finish, "--tail", "200", cid])
        report = check_report(logs, after, a, b)
        return dict(result, status="pass", startedAt=start, finishedAt=finish, finalStatus="exited",
                    containerExitCode=0, pngSha256=report["pngSha256"])
    except FAILURES:
        code = {"admission": "CH_EXISTING_REFUSED", "receipt": "CH_EXISTING_RECEIPT_INVALID"}.get(
            phase, "CH_EXISTING_STATE_UNCONFIRMED")
        return dict(result, status="blocked" if phase == "admission" else "error", code=code)


def locked_smoke():
    profile = APPROVED_PROFILE
    blocked = {"contract": CONTRACT, "container": NAME, "status": "blocked"}
    if (profile is None or not CID.fullmatch(profile.container_id) or not IMAGE.fullmatch(profile.image_ref)
            or not DIGEST.fullmatch(profile.image_id) or not CID.fullmatch(profile.config_sha256)):
        return dict(blocked, code="CH_EXISTING_PROFILE_UNAVAILABLE")
    try:
        fd = os.open(LOCK, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
        with os.fdopen(fd, "rb") as lock:
            meta = os.fstat(lock.fileno())
            if not stat.S_ISREG(meta.st_mode) or meta.st_uid != 0 or meta.st_mode & 0o022 or meta.st_nlink != 1:
                return dict(blocked, code="CH_EXISTING_LOCK_UNAVAILABLE")
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
            if not os.path.samestat(meta, LOCK.lstat()):
                return dict(blocked, code="CH_EXISTING_LOCK_UNAVAILABLE")
            return execute(profile, command, check_host)
    except BlockingIOError:
        return dict(blocked, code="CH_EXISTING_LOCK_BUSY")
    except OSError:
        return dict(blocked, code="CH_EXISTING_LOCK_UNAVAILABLE")


def valid_receipt(result, github, sent_at_ns):
    """Require a fresh successful host receipt bound to this Actions run."""
    profile = APPROVED_PROFILE
    if profile is None:
        return False
    try:
        smoke = result["chBlender"]
        start = timestamp_ns(smoke["startedAt"])
        end = timestamp_ns(smoke["finishedAt"])
        now = time.time_ns()
        run = github["GITHUB_RUN_ID"]
        return (
            result["id"] == run + "-ch_blender-infrastructure"
            and str(result["runId"]) == run and result["commit"] == github["GITHUB_SHA"]
            and result["operation"] == "ch_blender" and result["project"] == "infrastructure"
            and type(result["exitCode"]) is int and result["exitCode"] == 0
            and str(result["actorId"]) == github["GITHUB_ACTOR_ID"]
            and smoke["action"] == ACTION and smoke["contract"] == CONTRACT
            and smoke["ref"] == github["GITHUB_REF"] == "refs/heads/main"
            and smoke["status"] == "pass" and smoke["container"] == NAME
            and smoke["imageRef"] == profile.image_ref and smoke["imageId"] == profile.image_id
            and smoke["initialStatus"] in ("created", "exited") and smoke["finalStatus"] == "exited"
            and type(smoke["containerExitCode"]) is int and smoke["containerExitCode"] == 0
            and CID.fullmatch(smoke["pngSha256"]) is not None
            and max(sent_at_ns, now - 1800 * 10**9) <= start < end <= now
            and end - start <= MAX_SECONDS * 10**9
        )
    except (KeyError, TypeError, ValueError, OverflowError):
        return False
