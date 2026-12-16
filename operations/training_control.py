"""Opt-in local control of the single Dataset Forge worker, not a job queue."""
import argparse
from contextlib import closing
import json
import os
from pathlib import Path
import re
import socketserver
import sqlite3
import threading
from datetime import datetime, timezone

import training_worker as worker

ID = re.compile(r"worker-[a-f0-9]{32}")
MAX = 4096


def timestamp():
    return datetime.now(timezone.utc).isoformat()


class Control:
    def __init__(self, db, launch, preflight):
        self.db = db
        self.launch = launch
        self.preflight = preflight
        self.lock = threading.Lock()
        with closing(self.connect()) as c, c:
            c.execute("CREATE TABLE IF NOT EXISTS attempts(seq INTEGER PRIMARY KEY, id TEXT UNIQUE NOT NULL, status TEXT NOT NULL, updated TEXT NOT NULL)")
            # Never replay an accepted request after restart.
            c.execute("UPDATE attempts SET status='uncertain',updated=? WHERE status IN ('accepted','running')", (timestamp(),))

    def connect(self):
        c = sqlite3.connect(self.db, timeout=3)
        c.row_factory = sqlite3.Row
        return c

    @staticmethod
    def receipt(row):
        return None if row is None else dict(row)

    def status(self, request_id=None):
        with closing(self.connect()) as c:
            row = c.execute("SELECT id,status,updated FROM attempts ORDER BY seq DESC LIMIT 1").fetchone()
            latest = self.receipt(row)
            if request_id is not None:
                row = c.execute("SELECT id,status,updated FROM attempts WHERE id=?", (request_id,)).fetchone()
            return {"latest": latest, "receipt": self.receipt(row)}

    def readiness(self):
        latest = self.status()["latest"]
        if latest and latest["status"] != "finished":
            return {"readiness": "attempt_unresolved"}
        return {"readiness": self.preflight()}

    def start(self, request_id, expected):
        with self.lock, closing(self.connect()) as c:
            c.execute("BEGIN IMMEDIATE")
            existing = c.execute("SELECT id FROM attempts WHERE id=?", (request_id,)).fetchone()
            if existing:
                c.rollback()
                return self.status(request_id)
            latest = c.execute("SELECT id,status FROM attempts ORDER BY seq DESC LIMIT 1").fetchone()
            if (latest["id"] if latest else None) != expected or (latest and latest["status"] != "finished"):
                c.rollback()
                return {"error": "not_started"}
            reason = self.preflight()
            if reason != "ready":
                c.rollback()
                return {"error": "not_started", "readiness": reason}
            c.execute("INSERT INTO attempts(id,status,updated) VALUES(?,?,?)", (request_id, "accepted", timestamp()))
            c.commit()
            # Durable acceptance precedes launch. Failure or crash remains blocked.
            try:
                threading.Thread(target=self.run, args=(request_id,), daemon=True).start()
            except RuntimeError:
                self.update(request_id, "uncertain")
            return self.status(request_id)

    def update(self, request_id, state):
        with closing(self.connect()) as c, c:
            c.execute("UPDATE attempts SET status=?,updated=? WHERE id=?", (state, timestamp(), request_id))

    def run(self, request_id):
        try:
            self.update(request_id, "running")
            rc = self.launch()
            # This describes the launcher, NOT the result of a training job.
            self.update(request_id, "finished" if rc == 0 else "uncertain")
        except Exception:
            self.update(request_id, "uncertain")

    def dispatch(self, request):
        if not isinstance(request, dict):
            raise ValueError("invalid request")
        op = request.get("op")
        request_id = request.get("id")
        if request_id is not None and (not isinstance(request_id, str) or not ID.fullmatch(request_id)):
            raise ValueError("invalid ID")
        if op == "status" and set(request) == {"op"}:
            return self.status()
        if op == "preflight" and set(request) == {"op"}:
            return self.readiness()
        if op == "receipt" and set(request) == {"op", "id"} and request_id:
            return self.status(request_id)
        if op == "start" and set(request) == {"op", "id", "expected", "confirm"} and request_id and request["confirm"] is True:
            expected = request["expected"]
            if expected is not None and (not isinstance(expected, str) or not ID.fullmatch(expected)):
                raise ValueError("invalid expected ID")
            return self.start(request_id, expected)
        raise ValueError("invalid operation")


class Handler(socketserver.StreamRequestHandler):
    def handle(self):
        self.request.settimeout(3)
        try:
            raw = self.rfile.readline(MAX + 1)
            if len(raw) > MAX or not raw.endswith(b"\n"):
                raise ValueError("invalid frame")
            response = self.server.control.dispatch(json.loads(raw))
        except (ValueError, OSError, sqlite3.Error):
            response = {"error": "unavailable"}
        try:
            self.wfile.write(json.dumps(response, allow_nan=False).encode() + b"\n")
        except OSError:
            pass  # transport loss cannot replay a durable receipt


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--library", required=True)
    p.add_argument("--image", required=True)
    a = p.parse_args()
    if os.geteuid() != 0:
        p.error("host administrator required")
    path, uid, gid = worker.configuration(a.library, a.image)
    # Fixed systemd-managed directories; never supplied by API requests.
    runtime = Path("/run/panel-training")
    state = Path("/var/lib/panel-training")
    for directory in (runtime, state):
        st = directory.lstat()
        if not directory.is_dir() or directory.is_symlink() or st.st_uid != 0 or st.st_mode & 0o077:
            p.error("private root-owned directory required")
    os.umask(0o077)
    # Protect the durable receipt DB from two service instances, including manual starts.
    import fcntl
    fd = os.open(state / "control.lock", os.O_RDWR | os.O_CREAT | os.O_NOFOLLOW, 0o600)
    fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
    sock = runtime / "control.sock"
    # systemd owns the runtime directory. Never unlink an existing socket.
    with socketserver.UnixStreamServer(str(sock), Handler) as server:
        server.control = Control(state / "receipts.sqlite3", lambda: worker.execute(path, uid, gid, a.image),
                                 lambda: worker.readiness(path, a.image))
        sock.chmod(0o600)
        server.serve_forever()


if __name__ == "__main__":
    main()
