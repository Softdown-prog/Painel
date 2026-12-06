"""Test new operation against actual receiver policy and existing durable reserve."""
import copy
import json
from pathlib import Path
import sqlite3
import time
import unittest
from unittest.mock import patch
import receiver
from ch_blender_existing import ACTION, CONFIRM
from ch_blender_remote import request_id, validate_args, run_operation, receipt_status

POLICY=json.loads(Path(__file__).with_name("policy.example.json").read_text())
CHECK={"action":"check","confirm":"","runId":""}
EXISTING={"action":ACTION,"confirm":CONFIRM,"runId":""}
PROBE={"action":"probe","confirm":"RUN:ch-blender-probe","runId":""}


def claims():
    now=time.time()
    return {"iss":receiver.ISSUER,"aud":receiver.AUDIENCE,"iat":now-1,"nbf":now-1,"exp":now+300,
            "actor_id":"189416996","repository_id":"1433232532","repository":"Softdown-prog/Painel",
            "ref":"refs/heads/main","event_name":"workflow_dispatch","environment":"vps-ch-blender",
            "workflow_ref":"Softdown-prog/Painel/.github/workflows/vps-ch-blender.yml@refs/heads/main",
            "sha":"a"*40,"run_id":"12345"}


class AuthTests(unittest.TestCase):
    def test_default_disabled(self):
        with self.assertRaises(ValueError):
            receiver.validate_claims(claims(),POLICY,"infrastructure","ch_blender")

    def test_exact_authorization(self):
        p=copy.deepcopy(POLICY)
        p["ch_blender"]["enabled"]=True
        self.assertTrue(receiver.validate_claims(claims(),p,"infrastructure","ch_blender"))
        for field,value in (("ref","refs/heads/feature"),("event_name","issues"),("event_name","pull_request"),("actor_id","1"),
                            ("environment","vps-maintenance"),("workflow_ref","Softdown-prog/Painel/.github/workflows/vps-command.yml@refs/heads/main"),
                            ("repository_id","1438758092")):
            with self.subTest(field=field),self.assertRaises(ValueError):
                receiver.validate_claims(dict(claims(),**{field:value}),p,"infrastructure","ch_blender")
        with self.assertRaises(ValueError):
            receiver.validate_claims(claims(),p,"panel","ch_blender")

    def test_exact_args(self):
        for args in (CHECK,PROBE,EXISTING,{"action":"status","confirm":"","runId":"12345"}):
            self.assertEqual(validate_args(args),args["action"])
        for args in ({**EXISTING,"path":"/tmp"}, {**EXISTING,"containerId":"other"},
                     {**EXISTING,"command":"blender"}, {**EXISTING,"image":"other"},
                     {**EXISTING,"confirm":PROBE["confirm"]}, {**EXISTING,"runId":"12345"},
                     {**PROBE,"confirm":""},{**PROBE,"command":"anything"},{**CHECK,"image":"other"},
                     {**CHECK,"runId":"12345"},{"action":"shell","confirm":"","runId":""},
                     {"action":"status","confirm":"","runId":"../bad"},None):
            with self.subTest(args=args),self.assertRaises(ValueError):
                validate_args(args)

    def test_request_id(self):
        self.assertEqual(request_id("12345"),"12345-ch_blender-infrastructure")
        with self.assertRaises(ValueError):
            request_id("12345-2")


class RemoteTests(unittest.TestCase):
    def setUp(self):
        self.db=sqlite3.connect(":memory:")
        self.addCleanup(self.db.close)
        self.db.execute("create table jobs (id text primary key,digest text,result text)")
        self.key="1433232532:"+request_id("12345")

    def test_durable_receipt_and_status(self):
        self.assertEqual(receipt_status(self.db,claims(),"12345")["status"],"unknown")
        self.assertIsNone(receiver.reserve(self.db,self.key,"digest"))
        self.assertEqual(receipt_status(self.db,claims(),"12345")["status"],"unresolved")
        with self.assertRaises(ValueError):
            receiver.reserve(self.db,self.key,"digest")
        result={"id":request_id("12345"),"operation":"ch_blender","actorId":"189416996",
                "runId":"12345","exitCode":0,"chBlender":{"status":"pass","action":"probe","secret":"not returned"}}
        self.db.execute("update jobs set result=? where id=?",(json.dumps(result),self.key))
        self.db.commit()
        self.assertEqual(receiver.reserve(self.db,self.key,"digest"),result)
        with self.assertRaises(ValueError):
            receiver.reserve(self.db,self.key,"different")
        state=receipt_status(self.db,claims(),"12345")
        self.assertEqual(state["operationStatus"],"pass")
        self.assertNotIn("secret",str(state))
        with self.assertRaises(ValueError):
            receipt_status(self.db,dict(claims(),actor_id="2"),"12345")

    def test_check_never_runs_probe(self):
        with patch("ch_blender_remote.host_check",return_value={"status":"pass","secret":"private"}), \
             patch("ch_blender_remote.locked_probe") as run:
            self.assertEqual(run_operation(CHECK,claims(),self.db)["status"],"pass")
            self.assertNotIn("secret",run_operation(CHECK,claims(),self.db))
            run.assert_not_called()

    def test_probe_blocked_and_error_preserved(self):
        for status in ("pass","blocked","error"):
            with patch("ch_blender_remote.locked_probe",return_value={"status":status,"message":"private","containerId":"private"}):
                result=run_operation(PROBE,claims(),self.db)
                self.assertEqual(result["status"],status)
                self.assertNotIn("message",result)
                self.assertNotIn("containerId",result)

    def test_qualification_forwarded(self):
        evidence={"status":"error","checks":{"sameRunningInventory":False}}
        with patch("ch_blender_remote.locked_probe",return_value={"status":"error","qualification":evidence}):
            self.assertEqual(run_operation(PROBE,claims(),self.db)["qualification"],evidence)

    def test_existing_is_separate_from_probe(self):
        with patch("ch_blender_remote.locked_smoke", return_value={"status":"blocked"}) as dedicated, \
             patch("ch_blender_remote.locked_probe") as probe:
            result = run_operation(EXISTING,claims(),self.db)
            self.assertEqual(result, {"status":"blocked","action":ACTION,"ref":"refs/heads/main"})
            dedicated.assert_called_once_with()
            probe.assert_not_called()

    def test_status_never_runs_probe(self):
        with patch("ch_blender_remote.locked_probe") as run:
            self.assertEqual(run_operation({"action":"status","confirm":"","runId":"12345"},claims(),self.db)["status"],"unknown")
            run.assert_not_called()


if __name__=="__main__":
    unittest.main()
