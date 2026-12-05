"""Persistent and concurrent queue regressions; temporary SQLite only."""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import sqlite3
import tempfile
import unittest
from unittest.mock import patch

from ch_blender_queue import Queue, SOURCE_CONTRACT, BLOCKER


def verified(n=1):
    return {"contract":SOURCE_CONTRACT,"status":"verified","assetId":"coral-crab",
            "jobId":"coral-crab.test."+str(n),"contentId":f"{n:064x}","requestSha256":"a"*64,
            "sourceFiles":13,"sourceBytes":55695,"executionAllowed":False,"code":BLOCKER,
            "promotion":"candidate-not-approved"}


class QueueTests(unittest.TestCase):
    def setUp(self):
        temp=tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.path=Path(temp.name)/"queue.sqlite"
        self.q=Queue(self.path)
        self.addCleanup(self.q.close)

    def add(self,n=1,priority="normal"):
        # Only the trusted verifier boundary is mocked, never SQLite.
        with patch("ch_blender_queue.verify_sources",return_value=verified(n)) as verify:
            result=self.q.enqueue("coral-crab",{},priority)
            verify.assert_called_once()
            return result

    def test_duplicate_is_idempotent_and_does_not_change_priority(self):
        a=self.add()
        b=self.add(priority="high")
        self.assertTrue(a["created"])
        self.assertFalse(b["created"])
        self.assertEqual(a["task"],b["task"])
        self.assertEqual(len(self.q.history(a["task"]["contentId"])["events"]),1)

    def test_persistent_reopen(self):
        task=self.add()["task"]
        with Queue(self.path) as other:
            self.assertEqual(other.get(task["contentId"]),task)
            self.assertFalse(other.next()["executionAllowed"])
        self.assertEqual(self.path.stat().st_mode&0o777,0o600)

    def test_order_priority_then_arrival_and_read_only_next(self):
        a=self.add(1,"low")["task"]
        b=self.add(2,"high")["task"]
        c=self.add(3,"high")["task"]
        self.assertEqual(self.q.next(),b)
        self.assertEqual(self.q.next(),b)
        self.assertEqual(self.q.list()["tasks"],[b,c,a])
        self.assertEqual(len(self.q.history(b["contentId"])["events"]),1)

    def test_reprioritize_and_cancel_history(self):
        a=self.add(1,"low")["task"]
        b=self.add(2)["task"]
        cid=a["contentId"]
        self.assertEqual(self.q.next(),b)
        self.assertTrue(self.q.reprioritize(cid,"high")["changed"])
        self.assertFalse(self.q.reprioritize(cid,"high")["changed"])
        self.assertEqual(self.q.next()["contentId"],cid)
        self.assertTrue(self.q.cancel(cid)["changed"])
        self.assertFalse(self.q.cancel(cid)["changed"])
        self.assertEqual(self.q.next(),b)
        self.assertFalse(self.add()["created"])
        self.assertEqual(self.q.get(cid)["state"],"cancelled")
        self.assertEqual([x["event"] for x in self.q.history(cid)["events"]],
                         ["registered","priority-changed","cancelled"])
        with self.assertRaises(ValueError):
            self.q.reprioritize(cid,"low")

    def test_pagination(self):
        for n in (1,2,3):
            self.add(n)
        first=self.q.list(limit=2)
        self.assertEqual(first["nextOffset"],2)
        self.assertIsNone(self.q.list(limit=2,offset=2)["nextOffset"])
        cid=first["tasks"][0]["contentId"]
        self.q.reprioritize(cid,"high")
        self.q.cancel(cid)
        page=self.q.history(cid,limit=1)
        self.assertEqual(len(page["events"]),1)
        self.assertEqual(len(self.q.history(cid,after=page["nextAfter"])["events"]),2)
        self.assertEqual(len(self.q.list("cancelled")["tasks"]),1)

    def test_limits_fail_closed(self):
        with patch("ch_blender_queue.MAX_ACTIVE",1):
            self.add()
            with self.assertRaisesRegex(ValueError,"full"):
                self.add(2)
            self.assertFalse(self.add()["created"])
        with patch("ch_blender_queue.MAX_RECORDS",1):
            self.q.cancel(verified()["contentId"])
            with self.assertRaisesRegex(ValueError,"history"):
                self.add(2)

    def test_concurrent_same_content_only_one_registration(self):
        def worker(_):
            with Queue(self.path) as q:
                return q.enqueue("coral-crab",{})["created"]
        with patch("ch_blender_queue.verify_sources",return_value=verified()):
            with ThreadPoolExecutor(max_workers=4) as pool:
                outcomes=list(pool.map(worker,range(12)))
        self.assertEqual(sum(outcomes),1)
        self.assertEqual(len(self.q.list()["tasks"]),1)
        self.assertEqual(len(self.q.history(verified()["contentId"])["events"]),1)

    def test_atomic_history_failure(self):
        with patch.object(self.q,"record_event",side_effect=sqlite3.OperationalError("injected")):
            with self.assertRaises(sqlite3.OperationalError):
                self.add()
        self.assertEqual(self.q.list()["tasks"],[])
        self.add()
        cid=verified()["contentId"]
        with patch.object(self.q,"record_event",side_effect=sqlite3.OperationalError("injected")):
            with self.assertRaises(sqlite3.OperationalError):
                self.q.cancel(cid)
        self.assertEqual(self.q.get(cid)["state"],"blocked")

    def test_no_unverified_registration(self):
        with patch("ch_blender_queue.verify_sources",side_effect=ValueError("mismatch")):
            with self.assertRaises(ValueError):
                self.q.enqueue("coral-crab",{})
        self.assertEqual(self.q.list()["tasks"],[])

    def test_bad_input_and_unknown(self):
        for value in ("../secret","unknown",""):
            with self.assertRaises(ValueError):
                self.q.get(value)
        with self.assertRaises(ValueError):
            self.q.cancel("f"*64)
        with self.assertRaises(ValueError):
            self.q.list(limit=101)
        with self.assertRaises(ValueError):
            self.q.enqueue("coral-crab",{},"urgent")

    def test_foreign_database_not_modified(self):
        other=self.path.parent/"other.sqlite"
        with sqlite3.connect(other) as db:
            db.execute("CREATE TABLE unrelated(x)")
        other.chmod(0o600)
        with self.assertRaisesRegex(ValueError,"unrelated"):
            Queue(other)
        with sqlite3.connect(other) as db:
            self.assertEqual(db.execute("SELECT name FROM sqlite_master").fetchall(),[("unrelated",)])

    def test_symlink_and_public_permissions_refused(self):
        alias=self.path.parent/"alias.sqlite"
        alias.symlink_to(self.path)
        with self.assertRaises(ValueError):
            Queue(alias)
        self.path.chmod(0o644)
        with self.assertRaises(ValueError):
            Queue(self.path)
        self.path.chmod(0o600)


if __name__=="__main__":
    unittest.main()
