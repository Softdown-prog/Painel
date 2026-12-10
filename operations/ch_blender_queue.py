"""Persistent planning queue. No claiming, execution, Docker or remote entry point."""
from contextlib import contextmanager
from datetime import datetime, timezone
import os
import re
import sqlite3
import stat
from pathlib import Path

from ch_blender_source_plan import CONTRACT as SOURCE_CONTRACT, ID, MAX_TOTAL, load_plan, verify_sources

CONTRACT = "PANEL_CH_BLENDER_QUEUE_V1"
APPLICATION_ID = 0x43484251  # CHBQ; dedicated database, not broker audit.sqlite.
SCHEMA_VERSION = 1
MAX_ACTIVE = 128
MAX_RECORDS = 10000
PRIORITIES = {"low":0,"normal":1,"high":2}
SHA = re.compile(r"[0-9a-f]{64}", re.ASCII)
BLOCKER = "CH_VPS_QUALIFICATION_REQUIRED"


def require(condition,message):
    if not condition:
        raise ValueError(message)


def timestamp():
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds")


def private_db(path):
    path=Path(path).absolute()
    parent=path.parent
    info=parent.lstat()
    require(stat.S_ISDIR(info.st_mode) and info.st_uid==os.geteuid()
            and not info.st_mode&0o077,"Queue directory must be private and owned by operator")
    try:
        fd=os.open(path,os.O_WRONLY|os.O_CREAT|os.O_EXCL|os.O_NOFOLLOW,0o600)
    except FileExistsError:
        pass
    else:
        os.close(fd)
    info=path.lstat()
    require(stat.S_ISREG(info.st_mode) and info.st_uid==os.geteuid() and info.st_nlink==1
            and not info.st_mode&0o077,"Queue database must be private regular file")
    return path


class Queue:
    def __init__(self,path):
        self.db=sqlite3.connect(private_db(path),timeout=5,isolation_level=None)
        self.db.row_factory=sqlite3.Row
        try:
            self.db.execute("PRAGMA foreign_keys=ON")
            self.db.execute("PRAGMA synchronous=FULL")
            with self.transaction():
                app=self.db.execute("PRAGMA application_id").fetchone()[0]
                version=self.db.execute("PRAGMA user_version").fetchone()[0]
                if app==0 and version==0:
                    require(not self.db.execute("SELECT name FROM sqlite_master LIMIT 1").fetchone(),
                            "Refusing unrelated database")
                    self.db.execute("""CREATE TABLE tasks (
                        sequence INTEGER PRIMARY KEY,
                        content_id TEXT NOT NULL UNIQUE,
                        asset_id TEXT NOT NULL,
                        job_id TEXT NOT NULL,
                        request_sha TEXT NOT NULL,
                        priority INTEGER NOT NULL CHECK(priority BETWEEN 0 AND 2),
                        state TEXT NOT NULL CHECK(state IN ('blocked','cancelled')),
                        created TEXT NOT NULL,
                        updated TEXT NOT NULL)""")
                    self.db.execute("""CREATE TABLE events (
                        sequence INTEGER PRIMARY KEY,
                        task_sequence INTEGER NOT NULL REFERENCES tasks(sequence),
                        event TEXT NOT NULL CHECK(event IN ('registered','priority-changed','cancelled')),
                        priority INTEGER NOT NULL CHECK(priority BETWEEN 0 AND 2),
                        state TEXT NOT NULL CHECK(state IN ('blocked','cancelled')),
                        recorded TEXT NOT NULL)""")
                    self.db.execute("CREATE INDEX task_order ON tasks(state,priority DESC,sequence)")
                    self.db.execute("CREATE INDEX event_order ON events(task_sequence,sequence)")
                    self.db.execute(f"PRAGMA application_id={APPLICATION_ID}")
                    self.db.execute(f"PRAGMA user_version={SCHEMA_VERSION}")
                else:
                    require(app==APPLICATION_ID and version==SCHEMA_VERSION,"Unknown queue database version")
        except BaseException:
            self.db.close()
            raise

    def close(self):
        self.db.close()

    def __enter__(self):
        return self

    def __exit__(self,*args):
        self.close()

    @contextmanager
    def transaction(self):
        self.db.execute("BEGIN IMMEDIATE")
        try:
            yield
            self.db.execute("COMMIT")
        except BaseException:
            if self.db.in_transaction:
                self.db.execute("ROLLBACK")
            raise

    @staticmethod
    def public(row):
        if row is None:
            return None
        d=dict(row)
        return {"contentId":d["content_id"],"assetId":d["asset_id"],"jobId":d["job_id"],
                "requestSha256":d["request_sha"],"priority":next(k for k,v in PRIORITIES.items() if v==d["priority"]),
                "state":d["state"],"createdAt":d["created"],"updatedAt":d["updated"],
                "executionAllowed":False,"blocker":BLOCKER if d["state"]=="blocked" else "CH_CANCELLED",
                "promotion":"candidate-not-approved"}

    def lookup(self,content_id):
        require(isinstance(content_id,str) and SHA.fullmatch(content_id),"Invalid content ID")
        return self.db.execute("SELECT * FROM tasks WHERE content_id=?",(content_id,)).fetchone()

    def get(self,content_id):
        row=self.lookup(content_id)
        require(row is not None,"Unknown task")
        return self.public(row)

    def record_event(self,row,event):
        self.db.execute("INSERT INTO events(task_sequence,event,priority,state,recorded) VALUES(?,?,?,?,?)",
                        (row["sequence"],event,row["priority"],row["state"],row["updated"]))

    def enqueue(self,asset,roots,priority="normal"):
        require(isinstance(priority,str) and priority in PRIORITIES,"Invalid priority")
        # Recompute verification from the trusted catalog. No caller-supplied receipt.
        verified=verify_sources(load_plan(asset),roots)
        return self._register_verified(verified,priority)

    def _register_verified(self,report,priority):
        # Internal only; public enqueue always runs the source verifier.
        require(report["contract"]==SOURCE_CONTRACT and report["status"]=="verified"
                and report["executionAllowed"] is False and report["code"]==BLOCKER
                and report["promotion"]=="candidate-not-approved","Unverified source plan")
        for key in ("contentId","requestSha256"):
            require(isinstance(report[key],str) and SHA.fullmatch(report[key]),"Invalid source digest")
        for key in ("assetId","jobId"):
            require(isinstance(report[key],str) and len(report[key])<=100 and ID.fullmatch(report[key]),"Invalid source ID")
        require(type(report["sourceFiles"]) is int and report["sourceFiles"]==13 and
                type(report["sourceBytes"]) is int and 0<report["sourceBytes"]<=MAX_TOTAL,"Invalid source inventory")
        with self.transaction():
            row=self.lookup(report["contentId"])
            if row is not None:
                require(row["asset_id"]==report["assetId"],"Content identity conflict")
                return {"created":False,"task":self.public(row)}
            require(self.db.execute("SELECT count(*) FROM tasks WHERE state='blocked'").fetchone()[0]<MAX_ACTIVE,
                    "Planning queue is full")
            require(self.db.execute("SELECT count(*) FROM tasks").fetchone()[0]<MAX_RECORDS,
                    "Queue history limit reached; operator review required")
            now=timestamp()
            self.db.execute("""INSERT INTO tasks(content_id,asset_id,job_id,request_sha,priority,state,created,updated)
                               VALUES(?,?,?,?,?,'blocked',?,?)""",
                            (report["contentId"],report["assetId"],report["jobId"],report["requestSha256"],
                             PRIORITIES[priority],now,now))
            row=self.lookup(report["contentId"])
            self.record_event(row,"registered")
            return {"created":True,"task":self.public(row)}

    def reprioritize(self,content_id,priority):
        require(isinstance(priority,str) and priority in PRIORITIES,"Invalid priority")
        with self.transaction():
            row=self.lookup(content_id)
            require(row is not None and row["state"]=="blocked","Task is not pending")
            changed=row["priority"]!=PRIORITIES[priority]
            if changed:
                self.db.execute("UPDATE tasks SET priority=?,updated=? WHERE content_id=?",
                                (PRIORITIES[priority],timestamp(),content_id))
                row=self.lookup(content_id)
                self.record_event(row,"priority-changed")
            return {"changed":changed,"task":self.public(row)}

    def cancel(self,content_id):
        with self.transaction():
            row=self.lookup(content_id)
            require(row is not None,"Unknown task")
            changed=row["state"]!="cancelled"
            if changed:
                self.db.execute("UPDATE tasks SET state='cancelled',updated=? WHERE content_id=?",
                                (timestamp(),content_id))
                row=self.lookup(content_id)
                self.record_event(row,"cancelled")
            return {"changed":changed,"task":self.public(row)}

    def list(self,state="all",limit=20,offset=0):
        require(state in ("all","blocked","cancelled"),"Invalid task state")
        require(type(limit) is int and 1<=limit<=100 and type(offset) is int and 0<=offset<=MAX_RECORDS,
                "Invalid pagination")
        where="" if state=="all" else " WHERE state=?"
        args=() if state=="all" else (state,)
        rows=self.db.execute("SELECT * FROM tasks"+where+
            " ORDER BY CASE state WHEN 'blocked' THEN 0 ELSE 1 END,priority DESC,sequence LIMIT ? OFFSET ?",
            (*args,limit+1,offset)).fetchall()
        return {"tasks":[self.public(r) for r in rows[:limit]],
                "nextOffset":offset+limit if len(rows)>limit else None}

    def next(self):
        row=self.db.execute("SELECT * FROM tasks WHERE state='blocked' ORDER BY priority DESC,sequence LIMIT 1").fetchone()
        return self.public(row)

    def history(self,content_id,limit=20,after=0):
        require(type(limit) is int and 1<=limit<=100 and type(after) is int and after>=0,"Invalid history pagination")
        row=self.lookup(content_id)
        require(row is not None,"Unknown task")
        rows=self.db.execute("SELECT sequence,event,priority,state,recorded FROM events WHERE task_sequence=? AND sequence>? ORDER BY sequence LIMIT ?",
                             (row["sequence"],after,limit+1)).fetchall()
        return {"events":[{"sequence":r["sequence"],"event":r["event"],"state":r["state"],
                           "priority":next(k for k,v in PRIORITIES.items() if v==r["priority"]),
                           "recordedAt":r["recorded"]} for r in rows[:limit]],
                "nextAfter":rows[limit-1]["sequence"] if len(rows)>limit else None}
