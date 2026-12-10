"""Offline verification of a reviewed Terrania source plan, never an executor."""
import argparse
import hashlib
import json
import re
import stat
from pathlib import Path, PurePosixPath

from ch_blender_admission import IMAGE, IMAGE_ID

CATALOG = Path(__file__).resolve().parent / "ch_blender_catalog"
CONTRACT = "PANEL_CH_BLENDER_SOURCE_PLAN_V1"
MAX_FILE = 1024 * 1024
MAX_TOTAL = 4 * MAX_FILE
ID = re.compile(r"[a-z][a-z0-9]*(?:[.-][a-z0-9]+)*", re.ASCII)
SHA = re.compile(r"[0-9a-f]{40}", re.ASCII)
SOURCES = {"ch":"Softdown-prog/Ch_blender","kit":"Softdown-prog/Terrania"}
MODULES = ("bake_request","frame_cache","geometry_contract","geometry_preflight",
           "render_sheet","runtime_contract","visual_audit")


def require(value,message):
    if not value:
        raise ValueError(message)


def git_blob(data):
    return hashlib.sha1(b"blob "+str(len(data)).encode()+b"\0"+data).hexdigest()


def canonical(value):
    return json.dumps(value,sort_keys=True,separators=(",",":"),allow_nan=False).encode()


def read_bounded(root, relative, limit=MAX_FILE):
    path=PurePosixPath(relative)
    require(not path.is_absolute() and path.as_posix()==relative and
            all(p not in ("",".","..") and re.fullmatch(r"[A-Za-z0-9_.-]+",p) for p in path.parts),
            "Invalid source path")
    # Refuse links at every component, including root; never import source code.
    require(root.is_dir() and not root.is_symlink(),"Invalid source root")
    current=root
    for part in path.parts:
        current=current/part
        info=current.lstat()
        require(not stat.S_ISLNK(info.st_mode),"Symlink input forbidden")
    require(stat.S_ISREG(info.st_mode) and info.st_nlink==1 and info.st_size<=limit,
            "Invalid or oversized source file")
    with current.open("rb") as f:
        data=f.read(limit+1)
    require(len(data)<=limit,"Oversized source file")
    return data


def expected_files(asset,job):
    folder="tools/terrania/handoffs/"+asset+"/"
    model=asset.replace("-","_")+".py"
    recipe=asset+".recipe.json"
    expected={("ch",f"tools/terrania/bake_jobs/{job}.job.json"):"request.json",
              ("ch",folder+model):"src/"+model,
              ("ch",folder+recipe):"src/recipes/"+recipe,
              ("kit","scripts/sprites3d/kit.py"):"src/kit.py",
              ("kit","scripts/sprites3d/build_atlas.py"):"src/build_atlas.py",
              ("kit","scripts/sprites3d/studio/terrania_creature_studio_v1.json"):
                  "src/studio/terrania_creature_studio_v1.json"}
    expected.update({("ch","tools/terrania/"+m+".py"):"src/"+m+".py" for m in MODULES})
    return expected


def validate_plan(plan):
    require(isinstance(plan,dict) and set(plan)=={"contract","profile","assetId","jobId","sources","files","promotion"}
            and plan["contract"]==CONTRACT and plan["profile"]=="terrania"
            and plan["promotion"]=="candidate-not-approved","Invalid source plan")
    asset,job=plan["assetId"],plan["jobId"]
    require(all(isinstance(v,str) and len(v)<=100 and ID.fullmatch(v) for v in (asset,job))
            and "." not in asset,"Invalid asset or job ID")
    require(set(plan["sources"])==set(SOURCES),"Unexpected source repositories")
    for key,repo in SOURCES.items():
        source=plan["sources"][key]
        require(set(source)=={"repository","commit"} and source["repository"]==repo and
                isinstance(source["commit"],str) and SHA.fullmatch(source["commit"]),"Unpinned source")
    expected=expected_files(asset,job)
    actual={}
    total=0
    require(isinstance(plan["files"],list) and len(plan["files"])==len(expected),"Wrong source file count")
    for item in plan["files"]:
        require(set(item)=={"source","path","target","blob","bytes"},"Invalid source entry")
        key=(item["source"],item["path"])
        require(key in expected and key not in actual and item["target"]==expected[key],"Unexpected or duplicate source entry")
        require(isinstance(item["blob"],str) and SHA.fullmatch(item["blob"]) and
                type(item["bytes"]) is int and 0<item["bytes"]<=MAX_FILE,"Invalid source blob")
        actual[key]=item["target"]
        total+=item["bytes"]
    require(actual==expected and total<=MAX_TOTAL,"Incomplete or oversized source plan")
    return plan


def load_plan(asset):
    require(isinstance(asset,str) and len(asset)<=100 and ID.fullmatch(asset) and "." not in asset,"Invalid asset ID")
    plan=validate_plan(json.loads(read_bounded(CATALOG,asset+".json")))
    require(plan["assetId"]==asset,"Catalog identity mismatch")
    return plan


def verify_sources(plan, roots):
    plan=validate_plan(plan)
    require(set(roots)==set(SOURCES),"Two explicit local source roots required")
    verified={}
    for item in plan["files"]:
        data=read_bounded(roots[item["source"]],item["path"],item["bytes"])
        require(len(data)==item["bytes"] and git_blob(data)==item["blob"],"Source blob mismatch: "+item["target"])
        verified[item["target"]]=hashlib.sha256(data).hexdigest()
        if item["target"]=="request.json":
            req=json.loads(data)
            require(req=={"contract":"CH_TERRANIA_BAKE_REQUEST_V1","profile":"terrania",
                          "jobId":plan["jobId"],"assetId":plan["assetId"],
                          "kitCommit":plan["sources"]["kit"]["commit"]},"Request does not match pinned plan")
    # Stable content identity, independent of transport run ID or file order.
    identity={"profile":"terrania","assetId":plan["assetId"],"image":IMAGE,"imageId":IMAGE_ID,
              "sources":plan["sources"],"sha256":{k:v for k,v in verified.items() if k!="request.json"}}
    return {"contract":CONTRACT,"status":"verified","assetId":plan["assetId"],"jobId":plan["jobId"],
            "contentId":hashlib.sha256(canonical(identity)).hexdigest(),
            "requestSha256":verified["request.json"],"sourceFiles":len(verified),
            "sourceBytes":sum(x["bytes"] for x in plan["files"]),
            "executionAllowed":False,"code":"CH_VPS_QUALIFICATION_REQUIRED",
            "promotion":"candidate-not-approved"}


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--asset",required=True)
    parser.add_argument("--ch-root",type=Path,required=True)
    parser.add_argument("--kit-root",type=Path,required=True)
    args=parser.parse_args()
    try:
        result=verify_sources(load_plan(args.asset),{"ch":args.ch_root,"kit":args.kit_root})
    except (OSError,ValueError,KeyError,TypeError,AttributeError) as exc:
        result={"contract":CONTRACT,"status":"error","executionAllowed":False,
                "code":"CH_SOURCE_PLAN_INVALID","message":str(exc)[:180]}
    print(json.dumps(result,separators=(",",":")))
    return 0 if result["status"]=="verified" else 1


if __name__=="__main__":
    raise SystemExit(main())
