"""Operator-only one-shot Dataset Forge worker; reuse the existing SQLite queue."""
import argparse
import fcntl
import os
from pathlib import Path
import re
import shutil
import sqlite3
import subprocess

DOCKER = "/usr/bin/docker"
NAME = "panel-a7-dataset-worker"
LOCK = "/run/lock/panel-a7-dataset-worker.lock"
MEMORY = 2 * 1024**3
RESERVE = 512 * 1024**2


def available_memory():
    for line in Path("/proc/meminfo").read_text().splitlines():
        if line.startswith("MemAvailable:"):
            return int(line.split()[1]) * 1024
    raise ValueError("MemAvailable unavailable")


def configuration(library, image):
    # Only administrator-supplied local paths, never browser input.
    if not re.fullmatch(r"sha256:[a-f0-9]{64}", image):
        raise ValueError("immutable local image ID required")
    path = Path(library)
    if not path.is_absolute() or path.resolve(strict=True) != path or not path.is_dir():
        raise ValueError("canonical existing library required")
    if not re.fullmatch(r"/[A-Za-z0-9_./-]+", str(path)) or path == Path("/"):
        raise ValueError("unsupported library path")
    for name in ("datasets", "runs", "jobs"):
        child = path / name
        if child.is_symlink():
            raise ValueError("symlink in library")
    if not (path / "jobs" / "queue.sqlite3").is_file() or (path / "jobs" / "queue.sqlite3").is_symlink():
        raise ValueError("existing SQLite queue required")
    st = path.stat()
    if st.st_uid == 0 or st.st_gid == 0:
        raise ValueError("library must have dedicated non-root ownership")
    return path, st.st_uid, st.st_gid


def command(path, uid, gid, image):
    return [DOCKER, "run", "--rm", "--pull=never", "--name", NAME,
            "--label", "com.softload.panel.training=dataset-forge",
            "--network=none", "--read-only", "--cap-drop=ALL",
            "--security-opt=no-new-privileges", "--pids-limit=128",
            "--cpus=2", "--memory=2g", "--memory-swap=2g",
            "--shm-size=64m", "--tmpfs", "/tmp:rw,nosuid,nodev,size=128m",
            "--user", f"{uid}:{gid}", "--env", "HOME=/tmp",
            "--env", "OMP_NUM_THREADS=2", "--env", "MKL_NUM_THREADS=2",
            "--mount", f"type=bind,source={path},target=/data",
            "--entrypoint", "python", image, "-m", "a7_dataset.job_queue",
            "--root", "/data", "run-next"]


def docker_read(*args, timeout=15):
    # Do not print inspect output or inherit a remote Docker context.
    env = {"PATH": "/usr/bin:/bin", "HOME": "/root", "DOCKER_HOST": "unix:///var/run/docker.sock"}
    return subprocess.run([DOCKER, *args], env=env, check=True, text=True,
                          stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, timeout=timeout).stdout.strip()


def check_queue(path):
    db = path / "jobs" / "queue.sqlite3"
    if db.is_symlink() or not db.is_file():
        raise ValueError("existing queue required")
    # No write connection, migration, claim, or recovery.
    with sqlite3.connect(db.as_uri() + "?mode=ro", uri=True, timeout=2) as conn:
        if conn.execute("SELECT 1 FROM jobs WHERE status='running' LIMIT 1").fetchone():
            raise AdmissionError("queue_running")
        if not conn.execute("SELECT 1 FROM jobs WHERE status='queued' LIMIT 1").fetchone():
            raise AdmissionError("queue_empty")
    conn.close()


class AdmissionError(ValueError):
    """Known read-only admission failure; no raw infrastructure content."""


def admit(path, image, docker_timeout=15):
    if available_memory() < MEMORY + RESERVE:
        raise AdmissionError("memory_low")
    if shutil.disk_usage(path).free < 2 * 1024**3:
        raise AdmissionError("disk_low")
    if docker_read("image", "inspect", "--format", "{{.Id}}", image, timeout=docker_timeout) != image:
        raise AdmissionError("image_unverified")
    # A running OR stopped container with this name is an unresolved attempt.
    names = docker_read("container", "ls", "-a", "--format", "{{.Names}}", timeout=docker_timeout).splitlines()
    if NAME in names:
        raise AdmissionError("worker_exists")
    check_queue(path)


def readiness(path, image):
    try:
        admit(path, image, docker_timeout=1)
        return "ready"
    except AdmissionError as exc:
        return str(exc)
    except subprocess.CalledProcessError:
        return "docker_unavailable"
    except (ValueError, OSError, sqlite3.Error, subprocess.SubprocessError):
        return "unavailable"


def execute(path, uid, gid, image):
    fd = os.open(LOCK, os.O_RDWR | os.O_CREAT | os.O_NOFOLLOW, 0o600)
    try:
        fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
        admit(path, image)
        # No retry or cleanup after transport uncertainty. Docker name also
        # prevents another invocation while the original container exists.
        env = {"PATH": "/usr/bin:/bin", "HOME": "/root", "DOCKER_HOST": "unix:///var/run/docker.sock"}
        result = subprocess.run(command(path, uid, gid, image), env=env,
                                stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        return result.returncode
    finally:
        os.close(fd)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("mode", choices=("check", "execute"))
    parser.add_argument("--library", required=True)
    parser.add_argument("--image", required=True)
    parser.add_argument("--confirm", choices=("PROCESS_NEXT",))
    args = parser.parse_args()
    if os.geteuid() != 0:
        parser.error("authorized host administrator required")
    try:
        path, uid, gid = configuration(args.library, args.image)
        if args.mode == "check":
            admit(path, args.image)
            print("Preflight OK; no container started.")
            return 0
        if args.confirm != "PROCESS_NEXT":
            parser.error("explicit PROCESS_NEXT confirmation required")
        rc = execute(path, uid, gid, args.image)
        print("Worker invocation ended; consult original queue for job outcome. Do not retry automatically.")
        return rc
    except (ValueError, OSError, sqlite3.Error, subprocess.SubprocessError):
        print("Worker unavailable or outcome uncertain; inspect original queue and container before another attempt.")
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
