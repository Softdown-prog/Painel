"""Offline filesystem fixtures, no root, Docker, SSH, or production paths."""
import copy
import fcntl
import json
import os
import shutil
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import ch_blender_upgrade as u

HERE=Path(__file__).resolve().parent


class UpgradeTests(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        root=Path(tmp.name)
        self.installed=root/"lib"
        self.etc=root/"etc"
        self.state=root/"state"
        for path in (self.installed,self.etc,self.state):
            path.mkdir(mode=0o700)
        self.policy=self.etc/"policy.json"
        self.old=json.loads((HERE/"policy.example.json").read_text())
        self.old.pop(u.OP)
        repo=self.old["repositories"][u.REPO]
        repo["operations"].remove(u.OP)
        repo["workflows"].remove(u.WORKFLOW)
        self.old["customSitePolicy"]={"preserve":True}
        self.raw=u.json_bytes(self.old)
        self.policy.write_bytes(self.raw)
        self.policy.chmod(0o600)
        # Exact reviewed Git blob, included even in shallow checkouts and source archives.
        self.receiver=(HERE/"fixtures/ch_blender/receiver-baseline.txt").read_bytes()
        self.assertEqual(u.blob(self.receiver),u.BASE)
        (self.installed/"receiver.py").write_bytes(self.receiver)
        for name in ("driver.py","admission.py","admission_probe.py"):
            (self.installed/name).write_bytes((HERE/name).read_bytes())
        # Keep exercising the original reviewed package, including in shallow checkouts.
        source=root/"source"
        source.mkdir()
        for name, expected in u.PAYLOAD.items():
            fixture=HERE/"fixtures/ch_blender"/(Path(name).stem+"-v1.txt")
            shutil.copyfile(fixture if fixture.exists() else HERE/name,source/name)
            self.assertEqual(u.blob((source/name).read_bytes()),expected)
        self.up=u.Upgrade(self.installed,self.policy,self.state,source,os.getuid())

    def check_original(self):
        self.assertEqual(self.policy.read_bytes(),self.raw)
        self.assertEqual((self.installed/"receiver.py").read_bytes(),self.receiver)
        self.assertFalse(self.up.backup.exists())
        self.assertFalse(any((self.installed/n).exists() for n in u.PAYLOAD if n!="receiver.py"))

    def test_check_is_read_only(self):
        self.assertTrue(self.up.execute("check")["ready"])
        self.check_original()
        self.assertEqual(list(self.state.iterdir()),[])

    def test_install_disabled_enable_disable_rollback(self):
        self.assertFalse(self.up.execute("install")["enabled"])
        self.assertEqual(self.up.backup.stat().st_mode&0o777,0o600)
        self.assertEqual(self.policy.stat().st_mode&0o777,0o600)
        policy=json.loads(self.policy.read_bytes())
        self.assertEqual(policy["customSitePolicy"],self.old["customSitePolicy"])
        self.assertEqual(policy["projects"],self.old["projects"])
        self.assertEqual(policy["repositories"]["1438758092"],self.old["repositories"]["1438758092"])
        self.assertFalse(self.up.execute("check")["enabled"])
        self.assertTrue(self.up.execute("enable")["enabled"])
        self.assertFalse(self.up.execute("enable")["changed"])
        with self.assertRaises(ValueError):
            self.up.execute("rollback")
        self.assertFalse(self.up.execute("disable")["enabled"])
        self.assertTrue(self.up.execute("rollback")["restored"])
        self.check_original()

    def test_receiver_drift_blocked(self):
        path=self.installed/"receiver.py"
        path.write_bytes(self.receiver+b"\n")
        with self.assertRaisesRegex(ValueError,"baseline"):
            self.up.execute("install")
        self.assertFalse(self.up.backup.exists())
        self.assertEqual(path.read_bytes(),self.receiver+b"\n")

    def test_existing_gate_or_module_blocked(self):
        self.policy.write_bytes(u.json_bytes(u.policy_with_gate(self.raw)))
        with self.assertRaisesRegex(ValueError,"already exists"):
            self.up.execute("install")
        self.policy.write_bytes(self.raw)
        (self.installed/"ch_blender_remote.py").touch()
        with self.assertRaisesRegex(ValueError,"Existing CH"):
            self.up.execute("install")
        self.assertFalse(self.up.backup.exists())

    def test_policy_drift_refuses_rollback(self):
        self.up.execute("install")
        changed=json.loads(self.policy.read_bytes())
        changed["customSitePolicy"]["preserve"]=False
        self.policy.write_bytes(u.json_bytes(changed))
        with self.assertRaisesRegex(ValueError,"policy change"):
            self.up.execute("rollback")
        self.assertEqual(json.loads(self.policy.read_bytes()),changed)
        self.assertTrue(self.up.backup.exists())

    def test_partial_install_recovery(self):
        original=u.atomic
        def failure(path,data,mode):
            if path==self.installed/"ch_blender_remote.py":
                raise OSError("injected failure")
            return original(path,data,mode)
        with patch.object(u,"atomic",side_effect=failure):
            with self.assertRaises(OSError):
                self.up.execute("install")
        self.check_original()

    def test_symlink_rejected(self):
        link=self.installed/"ch_blender_probe.py"
        link.symlink_to(self.policy)
        with self.assertRaises(ValueError):
            self.up.execute("install")
        self.assertTrue(link.is_symlink())
        self.assertEqual(self.policy.read_bytes(),self.raw)

    def test_infrastructure_lock_busy(self):
        path=self.state/"infrastructure.lock"
        fd=os.open(path,os.O_CREAT|os.O_RDWR,0o600)
        with os.fdopen(fd,"w") as lock:
            fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
            with self.assertRaises(BlockingIOError):
                self.up.execute("install")
        self.check_original()

    def test_unreviewed_source_blocked(self):
        with patch.dict(u.PAYLOAD,{"receiver.py":"0"*40}):
            with self.assertRaisesRegex(ValueError,"Unreviewed"):
                self.up.execute("install")
        self.check_original()


if __name__=="__main__":
    unittest.main()
