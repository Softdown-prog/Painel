import copy
import json
from pathlib import Path
import tempfile
import unittest
from ch_blender_source_plan import load_plan, verify_sources, validate_plan, git_blob


class SourcePlanTests(unittest.TestCase):
    def setUp(self):
        temp=tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        base=Path(temp.name)
        self.roots={k:base/k for k in ("ch","kit")}
        self.plan=copy.deepcopy(load_plan("coral-crab"))
        for item in self.plan["files"]:
            path=self.roots[item["source"]]/item["path"]
            path.parent.mkdir(parents=True,exist_ok=True)
            data=("fixture "+item["target"]).encode()
            if item["target"]=="request.json":
                data=json.dumps({"contract":"CH_TERRANIA_BAKE_REQUEST_V1","profile":"terrania",
                    "jobId":self.plan["jobId"],"assetId":self.plan["assetId"],
                    "kitCommit":self.plan["sources"]["kit"]["commit"]}).encode()
            path.write_bytes(data)
            item.update(blob=git_blob(data),bytes=len(data))

    def verify(self):
        return verify_sources(self.plan,self.roots)

    def test_catalog(self):
        p=load_plan("coral-crab")
        self.assertEqual(len(p["files"]),13)
        self.assertEqual(p["promotion"],"candidate-not-approved")

    def test_stable_content_identity_never_execution(self):
        a=self.verify()
        self.plan["files"].reverse()
        self.assertEqual(a,self.verify())
        self.assertEqual(a["status"],"verified")
        self.assertFalse(a["executionAllowed"])
        self.assertEqual(len(a["contentId"]),64)

    def test_mutation_rejected(self):
        item=self.plan["files"][0]
        path=self.roots[item["source"]]/item["path"]
        path.write_bytes(b"x"*item["bytes"])
        with self.assertRaisesRegex(ValueError,"blob mismatch"):
            self.verify()

    def test_missing_file(self):
        item=self.plan["files"][0]
        (self.roots[item["source"]]/item["path"]).unlink()
        with self.assertRaises(OSError):
            self.verify()

    def test_request_mismatch_even_if_hash_matches(self):
        item=next(x for x in self.plan["files"] if x["target"]=="request.json")
        path=self.roots[item["source"]]/item["path"]
        data=json.loads(path.read_bytes())
        data["kitCommit"]="0"*40
        raw=json.dumps(data).encode()
        path.write_bytes(raw)
        item.update(blob=git_blob(raw),bytes=len(raw))
        with self.assertRaisesRegex(ValueError,"Request does not match"):
            self.verify()

    def test_symlink_rejected(self):
        item=self.plan["files"][0]
        path=self.roots[item["source"]]/item["path"]
        other=path.with_name("other.txt")
        path.rename(other)
        path.symlink_to(other)
        with self.assertRaisesRegex(ValueError,"Symlink"):
            self.verify()

    def test_extra_duplicate_paths_and_unpinned_source(self):
        for change in ("extra","duplicate","traversal","target","unpinned","oversized"):
            p=copy.deepcopy(self.plan)
            if change=="extra": p["files"].append(p["files"][0])
            elif change=="duplicate": p["files"][1]=p["files"][0]
            elif change=="traversal": p["files"][0]["path"]="../secret"
            elif change=="target": p["files"][0]["target"]="/etc/passwd"
            elif change=="unpinned": p["sources"]["ch"]["commit"]="main"
            else: p["files"][0]["bytes"]=10**9
            with self.subTest(change=change),self.assertRaises(ValueError):
                validate_plan(p)

    def test_unknown_or_unsafe_asset(self):
        for asset in ("../secret","unknown","/etc/passwd"):
            with self.subTest(asset=asset),self.assertRaises((ValueError,OSError)):
                load_plan(asset)


if __name__=="__main__":
    unittest.main()
