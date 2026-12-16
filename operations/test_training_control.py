import tempfile
import threading
import time
import unittest
from pathlib import Path

from training_control import Control


class ControlTests(unittest.TestCase):
    def test_persistent_id_cas_and_read_only_recovery(self):
        with tempfile.TemporaryDirectory() as root:
            db = Path(root) / "receipts.sqlite3"
            gate = threading.Event()
            calls = []
            def launch():
                calls.append(True)
                gate.wait(5)
                return 0
            c = Control(db, launch, lambda: "ready")
            one, two = "worker-" + "a"*32, "worker-" + "b"*32
            try:
                self.assertIsNone(c.dispatch({"op":"status"})["latest"])
                request = {"op":"start","id":one,"expected":None,"confirm":True}
                self.assertEqual(c.dispatch(request)["receipt"]["id"], one)
                self.assertEqual(c.dispatch(request)["receipt"]["id"], one)
                self.assertEqual(c.dispatch({"op":"start","id":two,"expected":None,"confirm":True}), {"error":"not_started"})
                self.assertEqual(c.dispatch({"op":"receipt","id":one})["receipt"]["id"], one)
                with self.assertRaises(ValueError):
                    c.dispatch({**request,"command":"anything"})
            finally:
                gate.set()
            deadline = time.monotonic()+5
            while c.status()["latest"]["status"] != "finished" and time.monotonic()<deadline:
                time.sleep(.01)
            self.assertEqual(c.status()["latest"]["status"], "finished")
            self.assertEqual(len(calls), 1)
            reopened = Control(db, launch, lambda: "ready")
            self.assertEqual(reopened.dispatch(request)["receipt"]["status"], "finished")
            self.assertEqual(reopened.dispatch({"op":"start","id":two,"expected":None,"confirm":True}), {"error":"not_started"})
            self.assertEqual(len(calls), 1)

    def test_restart_does_not_replay_and_blocks_uncertainty(self):
        with tempfile.TemporaryDirectory() as root:
            db = Path(root) / "receipts.sqlite3"
            def forbidden():
                self.fail("unexpected launch")
            c = Control(db, forbidden, lambda: "ready")
            one = "worker-"+"c"*32
            with c.connect() as conn:
                conn.execute("INSERT INTO attempts(id,status,updated) VALUES(?,?,?)",(one,"accepted","2026-12-10T20:00:00Z"))
            resumed = Control(db, forbidden, lambda: "ready")
            self.assertEqual(resumed.status(one)["receipt"]["status"], "uncertain")
            self.assertEqual(resumed.dispatch({"op":"start","id":"worker-"+"d"*32,"expected":one,"confirm":True}), {"error":"not_started"})

    def test_preflight_empty_then_resource_change_never_records_or_launches(self):
        with tempfile.TemporaryDirectory() as root:
            db = Path(root) / "receipts.sqlite3"
            state = ["queue_empty"]
            def launch():
                self.fail("preflight or rejected start may not launch")
            c = Control(db, launch, lambda: state[0])
            self.assertEqual(c.dispatch({"op": "preflight"}), {"readiness": "queue_empty"})
            self.assertIsNone(c.status()["latest"])
            state[0] = "ready"
            self.assertEqual(c.dispatch({"op": "preflight"}), {"readiness": "ready"})
            state[0] = "memory_low"
            request = {"op": "start", "id": "worker-" + "e" * 32, "expected": None, "confirm": True}
            self.assertEqual(c.dispatch(request), {"error": "not_started", "readiness": "memory_low"})
            self.assertIsNone(c.status()["latest"])
            with self.assertRaises(ValueError):
                c.dispatch({"op": "preflight", "path": "/etc"})
