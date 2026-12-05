"""No host Docker calls; fake Docker boundary and policy regressions."""
import json
import subprocess
import unittest
from pathlib import Path
import sys

sys.path.insert(0,str(Path(__file__).resolve().parent))
from ch_blender_admission import assess,create_args,IMAGE,IMAGE_ID
from ch_blender_probe import verify,run_probe


def allowed(**changes):
    args=dict(meminfo="MemAvailable: 3000000 kB\n",cpuinfo="flags : sse4_2 avx\n",
              machine="x86_64",free_bytes=6*1024**3,active_names=[],
              image={"Id":IMAGE_ID,"RepoDigests":[IMAGE]},online_cpus=4)
    args.update(changes)
    return assess(**args)


def smoke():
    return {"contract":"CH_TERRANIA_VPS_SMOKE_V1","status":"pass","device":"CPU",
            "denoiser":"OPENIMAGEDENOISE","threads":2,"samples":8,"resolution":[480,480],
            "promotion":"candidate-not-approved","blender":"5.3.0","seconds":2.5,
            "processPeakRSSMiB":650,"cgroupPeakBytes":365000000,"pngSha256":"b"*64}


STATE={"Status":"exited","ExitCode":0,"OOMKilled":False}
CID="a"*64


class PolicyTests(unittest.TestCase):
    def test_admit(self):
        self.assertEqual(allowed()["status"],"pass")

    def test_block_each_limit(self):
        for change in ({"meminfo":"MemAvailable: 1000000 kB\n"},{"cpuinfo":"flags : avx"},
                       {"machine":"aarch64"},{"free_bytes":0},{"online_cpus":2},
                       {"active_names":["panel-ws-abcd-1"]},{"active_names":["panel-ch-blender-probe"]},
                       {"image":{"Id":IMAGE_ID,"RepoDigests":[]}},{"image":None}):
            with self.subTest(change=change):
                self.assertEqual(allowed(**change)["status"],"blocked")

    def test_fixed_argv(self):
        a=create_args()
        self.assertEqual(a[-1],IMAGE_ID)
        for item in ("--network=none","--pull=never","--read-only","--memory=1536m",
                     "--memory-swap=1536m","--cpus=2","--cap-drop=ALL","--user=61110:61110"):
            self.assertIn(item,a)
        self.assertFalse(any(s.startswith(("--mount","--volume","--privileged","--publish","--entrypoint")) for s in a))

    def test_report_rejects_false_success(self):
        for state in ({**STATE,"OOMKilled":True},{**STATE,"ExitCode":1},{**STATE,"Status":"running"}):
            with self.assertRaises(ValueError):
                verify("CH_SMOKE_RESULT "+json.dumps(smoke()),state)
        with self.assertRaises(ValueError):
            verify("CH_SMOKE_RESULT "+json.dumps({**smoke(),"cgroupPeakBytes":0}),STATE)

    def test_duplicate_reports(self):
        line="CH_SMOKE_RESULT "+json.dumps(smoke())
        with self.assertRaises(ValueError):
            verify(line+"\n"+line,STATE)


class RunnerTests(unittest.TestCase):
    def fake(self,fail=None):
        calls=[]
        def invoke(argv,timeout=15):
            calls.append(argv)
            op=argv[1]
            if op==fail:
                raise subprocess.TimeoutExpired(argv,timeout)
            return {"create":CID,"start":CID,"wait":"0","inspect":json.dumps(STATE),
                    "logs":"CH_SMOKE_RESULT "+json.dumps(smoke()),"rm":CID}[op]
        return calls,invoke

    def test_blocked_no_docker_mutation(self):
        calls,invoke=self.fake()
        self.assertEqual(run_probe(lambda:allowed(image=None),invoke)["status"],"blocked")
        self.assertEqual(calls,[])

    def test_success_and_own_id_cleanup(self):
        calls,invoke=self.fake()
        result=run_probe(allowed,invoke)
        self.assertEqual(result["status"],"pass")
        self.assertEqual(calls[-1],["docker","rm","-f",CID])
        self.assertEqual([c[1] for c in calls],["create","start","wait","inspect","logs","rm"])

    def test_timeout_cleans_own_container(self):
        calls,invoke=self.fake("wait")
        result=run_probe(allowed,invoke)
        self.assertEqual(result["status"],"error")
        self.assertEqual(result["stage"],"wait")
        self.assertEqual(calls[-1],["docker","rm","-f",CID])

    def test_create_failure_never_deletes_existing(self):
        calls,invoke=self.fake("create")
        self.assertEqual(run_probe(allowed,invoke)["status"],"error")
        self.assertEqual(len(calls),1)

    def test_cleanup_failure_is_not_success(self):
        calls,invoke=self.fake("rm")
        self.assertEqual(run_probe(allowed,invoke)["code"],"CH_PROBE_CLEANUP_FAILED")


if __name__=="__main__":
    unittest.main()
