"""Qualification regression tests, no real Docker or host memory reads."""
import copy
import json
import unittest
from unittest.mock import Mock
from ch_blender_qualification import snapshot, memory_snapshot, compare, qualify

A="a"*64
B="b"*64
IMG="sha256:"+"c"*64
MEM="MemAvailable: 3000000 kB\nSwapFree: 2048 kB\n"


def state(health="healthy",**extra):
    return {"image":IMG,"restarts":0,"status":"running","started":"t0",
            "oom":False,"health":health,**extra}


def baseline():
    return {"services":{A:state(),B:state(None)},
            "memory":{"MemAvailableMiB":2500,"SwapFreeMiB":2}}


class SnapshotTests(unittest.TestCase):
    def test_counters(self):
        self.assertEqual(memory_snapshot(MEM),{"MemAvailableMiB":2929,"SwapFreeMiB":2})
        with self.assertRaises(ValueError):
            memory_snapshot("MemAvailable: 3000000 kB\n")

    def test_snapshot_selected_state_only(self):
        calls=[]
        def invoke(argv):
            calls.append(argv)
            if argv[1]=="ps":
                return A+"\n"+B+"\n"
            return "\n".join(" ".join(json.dumps(x) for x in (cid,IMG,0,"running","t0",False,h))
                             for cid,h in ((A,"healthy"),(B,None)))
        result=snapshot(invoke,MEM)
        self.assertEqual(result["services"],baseline()["services"])
        self.assertEqual(len(calls),2)
        self.assertNotIn("Config",str(calls))
        self.assertNotIn("Env",str(calls))
        self.assertEqual(calls[1][-2:],[A,B])

    def test_incomplete_or_untrusted_inventory(self):
        for raw in ("", "not-an-id", A+"\n"+A):
            with self.subTest(raw=raw),self.assertRaises(ValueError):
                snapshot(lambda _:raw,MEM)
        def incomplete(argv):
            return A+"\n"+B if argv[1]=="ps" else " ".join(json.dumps(x) for x in (A,IMG,0,"running","t0",False,"healthy"))
        with self.assertRaisesRegex(ValueError,"Incomplete"):
            snapshot(incomplete,MEM)


class QualificationTests(unittest.TestCase):
    def test_clean_pass_no_identifiers(self):
        take=Mock(side_effect=[baseline(),baseline()])
        probe=Mock(return_value={"status":"pass","probe":{"seconds":2.0}})
        result=qualify(take,probe)
        self.assertEqual(result["status"],"pass")
        self.assertEqual(result["qualification"]["before"]["withoutHealthcheck"],1)
        self.assertNotIn(A,json.dumps(result))
        self.assertNotIn(IMG,json.dumps(result))
        probe.assert_called_once()
        self.assertEqual(take.call_count,2)

    def test_preexisting_unhealthy_blocks(self):
        b=baseline()
        b["services"][A]["health"]="unhealthy"
        probe=Mock()
        result=qualify(lambda:b,probe)
        self.assertEqual(result["status"],"blocked")
        probe.assert_not_called()

    def test_before_unavailable_blocks(self):
        probe=Mock()
        result=qualify(Mock(side_effect=RuntimeError("private")),probe)
        self.assertEqual(result["qualification"]["code"],"CH_QUALIFICATION_BEFORE_UNAVAILABLE")
        self.assertNotIn("private",json.dumps(result))
        probe.assert_not_called()

    def test_detects_service_loss_restart_health_or_memory(self):
        for change in ("missing","added","restart","image","started","oom","health","memory","status","healthcheck"):
            b=baseline()
            a=copy.deepcopy(b)
            if change=="missing": del a["services"][A]
            elif change=="added": a["services"]["d"*64]=state()
            elif change=="restart": a["services"][A]["restarts"]=1
            elif change=="image": a["services"][A]["image"]="sha256:"+"e"*64
            elif change=="started": a["services"][A]["started"]="t1"
            elif change=="oom": a["services"][A]["oom"]=True
            elif change=="health": a["services"][A]["health"]="unhealthy"
            elif change=="memory": a["memory"]["MemAvailableMiB"]=767
            elif change=="status": a["services"][A]["status"]="exited"
            else: a["services"][A]["health"]=None
            with self.subTest(change=change):
                self.assertEqual(compare(b,a)["status"],"error")
                result=qualify(Mock(side_effect=[b,a]),lambda:{"status":"pass"})
                self.assertEqual(result["status"],"error")

    def test_probe_failure_still_checks_after(self):
        take=Mock(side_effect=[baseline(),baseline()])
        result=qualify(take,Mock(side_effect=RuntimeError("private")))
        self.assertEqual(result["status"],"error")
        self.assertEqual(take.call_count,2)
        self.assertEqual(result["qualification"]["status"],"pass")
        self.assertNotIn("private",json.dumps(result))

    def test_after_unavailable_cannot_pass(self):
        result=qualify(Mock(side_effect=[baseline(),RuntimeError("private")]),lambda:{"status":"pass"})
        self.assertEqual(result["status"],"error")
        self.assertEqual(result["qualification"]["code"],"CH_QUALIFICATION_AFTER_UNAVAILABLE")

    def test_blocked_probe_not_promoted(self):
        result=qualify(Mock(side_effect=[baseline(),baseline()]),lambda:{"status":"blocked"})
        self.assertEqual(result["status"],"blocked")


if __name__=="__main__":
    unittest.main()
