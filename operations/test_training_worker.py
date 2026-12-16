import unittest
import sqlite3
import tempfile
from pathlib import Path
from unittest.mock import patch
import training_worker as w


class WorkerTests(unittest.TestCase):
    def test_fixed_container_contract(self):
        image = "sha256:" + "a" * 64
        cmd = w.command(Path("/srv/a7/library"), 1001, 1001, image)
        for item in ("--network=none", "--read-only", "--cap-drop=ALL",
                     "--pull=never", "--memory=2g", "--cpus=2", "--pids-limit=128",
                     "1001:1001", "type=bind,source=/srv/a7/library,target=/data"):
            self.assertIn(item, cmd)
        self.assertEqual(cmd[-5:], ["-m", "a7_dataset.job_queue", "--root", "/data", "run-next"])
        self.assertNotIn("--privileged", cmd)
        self.assertNotIn("/var/run/docker.sock", " ".join(cmd))

    def test_rejects_mutable_image_before_accessing_library(self):
        with self.assertRaises(ValueError):
            w.configuration("/nonexistent", "training:latest")

    @patch.object(w, "available_memory", return_value=w.MEMORY)
    @patch.object(w, "docker_read")
    def test_low_memory_never_calls_docker(self, docker, _memory):
        with self.assertRaises(ValueError):
            w.admit(Path("/tmp"), "sha256:"+"a"*64)
        docker.assert_not_called()

    @patch.object(w, "available_memory", return_value=w.MEMORY+w.RESERVE)
    @patch.object(w.shutil, "disk_usage")
    @patch.object(w, "docker_read")
    def test_existing_container_is_not_restarted(self, docker, disk, _memory):
        disk.return_value.free = 4*1024**3
        image = "sha256:"+"a"*64
        docker.side_effect = [image, w.NAME]
        with self.assertRaises(ValueError):
            w.admit(Path("/tmp"), image)
        self.assertEqual(docker.call_count, 2)

    @patch.object(w, "admit")
    @patch.object(w.fcntl, "flock", side_effect=BlockingIOError)
    @patch.object(w.os, "open", return_value=42)
    @patch.object(w.os, "close")
    @patch.object(w.subprocess, "run")
    def test_concurrent_invocation_never_starts_container(self, run, close, _open, _lock, admit):
        with self.assertRaises(BlockingIOError):
            w.execute(Path("/tmp"), 1001, 1001, "sha256:"+"a"*64)
        admit.assert_not_called()
        run.assert_not_called()
        close.assert_called_once_with(42)

    def test_queue_preflight_is_read_only_and_refuses_running_or_empty(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            (root / "jobs").mkdir()
            db = root / "jobs" / "queue.sqlite3"
            with sqlite3.connect(db) as conn:
                conn.execute("CREATE TABLE jobs(id TEXT, status TEXT)")
                conn.execute("INSERT INTO jobs VALUES('one','running'),('two','queued')")
            original = db.read_bytes()
            with self.assertRaisesRegex(ValueError, "running"):
                w.check_queue(root)
            self.assertEqual(original, db.read_bytes())
            with sqlite3.connect(db) as conn:
                conn.execute("UPDATE jobs SET status='completed' WHERE id='one'")
            original = db.read_bytes()
            w.check_queue(root)
            self.assertEqual(original, db.read_bytes())
            with sqlite3.connect(db) as conn:
                conn.execute("UPDATE jobs SET status='completed'")
            with self.assertRaisesRegex(ValueError, "queue_empty"):
                w.check_queue(root)
