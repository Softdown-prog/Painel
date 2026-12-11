#!/usr/bin/env python3
"""Explicit local root upgrade of the existing broker. No Docker or SSH operations."""
import argparse
import base64
import copy
import fcntl
import hashlib
import json
import os
import stat
import tempfile
from pathlib import Path

BASE = "6e006aab188f8444b5d390c39ce5d1eec4145f3b"
PAYLOAD = {
    "ch_blender_admission.py": "42cab480e70dfc95f9cbe64e2b6cca4baa6ba7bc",
    "ch_blender_qualification.py": "908f9d80deda3ff869fdc06b203f2b465f33c179",
    "ch_blender_probe.py": "500e4b2f09c619e9ea293af40e061da6134a2f37",
    "ch_blender_remote.py": "2dc22b6273c6a59d112e6d9ebf327abb17b3d988",
    "receiver.py": "a2c7f6816dcb8a205329ed1db2ad856883033be6",
}
REPO = "1433232532"
ACTOR = "189416996"
WORKFLOW = "vps-ch-blender.yml"
OP = "ch_blender"
CONTRACT = "PANEL_CH_BLENDER_UPGRADE_V1"


def require(condition, message):
    if not condition:
        raise ValueError(message)


def blob(data):
    return hashlib.sha1(b"blob "+str(len(data)).encode()+b"\0"+data).hexdigest()


def protected(path, uid, directory=False, private=False):
    st=path.lstat()
    require((stat.S_ISDIR(st.st_mode) if directory else stat.S_ISREG(st.st_mode))
            and st.st_uid==uid and not st.st_mode & (0o077 if private else 0o022),
            "Unexpected ownership, type or permissions: "+path.name)
    if not directory:
        require(st.st_nlink==1,"Unexpected hardlink: "+path.name)
    return path


def read(path,uid,private=False):
    protected(path,uid,private=private)
    require(path.stat().st_size<=1024*1024,"Oversized file: "+path.name)
    return path.read_bytes()


def sync_dir(path):
    fd=os.open(path,os.O_RDONLY|os.O_DIRECTORY)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)


def atomic(path,data,mode):
    fd,name=tempfile.mkstemp(prefix=".ch-blender-",dir=path.parent)
    try:
        with os.fdopen(fd,"wb") as f:
            os.fchmod(f.fileno(),mode)
            f.write(data)
            f.flush()
            os.fsync(f.fileno())
        os.replace(name,path)
        sync_dir(path.parent)
    finally:
        if os.path.exists(name):
            os.unlink(name)


def policy_with_gate(raw):
    p=json.loads(raw)
    repo=p["repositories"][REPO]
    require(repo["name"]=="Softdown-prog/Painel" and "infrastructure" in repo["projects"]
            and ACTOR in p["actor_ids"],"Existing repository/actor policy not recognized")
    require(OP not in p and OP not in repo["operations"] and WORKFLOW not in repo["workflows"],
            "CH Blender policy already exists; review rather than overwrite")
    p=copy.deepcopy(p)
    p["repositories"][REPO]["operations"].append(OP)
    p["repositories"][REPO]["workflows"].append(WORKFLOW)
    p[OP]={"enabled":False,"actor_ids":[ACTOR]}
    return p


def json_bytes(value):
    return (json.dumps(value,indent=2)+"\n").encode()


class Upgrade:
    # Paths are injectable only by offline unit tests; CLI always uses host constants.
    def __init__(self,installed,policy,state,source,uid):
        self.installed,self.policy,self.state,self.source,self.uid=installed,policy,state,source,uid
        self.backup=state/"ch-blender-upgrade-v1.json"

    def validate_dirs(self):
        protected(self.installed,self.uid,directory=True)
        protected(self.policy.parent,self.uid,directory=True,private=True)
        protected(self.state,self.uid,directory=True,private=True)
        protected(self.policy,self.uid,private=True)
        for name in ("driver.py","admission.py","admission_probe.py"):
            read(self.installed/name,self.uid)
        require(b"admission = admit(project, sha, images)" in read(self.installed/"driver.py",self.uid),
                "Existing admission gate missing")

    def payload(self):
        result={}
        for name,expected in PAYLOAD.items():
            # This installer must retain its reviewed historical receiver, even as main evolves.
            source = self.source / "fixtures/ch_blender/receiver-payload.txt" if name == "receiver.py" else self.source / name
            data=source.read_bytes()
            require(blob(data)==expected,"Unreviewed source payload: "+name)
            compile(data,name,"exec")
            result[name]=data
        return result

    def initial(self):
        self.validate_dirs()
        require(not os.path.lexists(self.backup),"Upgrade receipt already exists; inspect or rollback")
        payload=self.payload()
        old=read(self.installed/"receiver.py",self.uid)
        require(blob(old)==BASE,"Installed receiver differs from reviewed baseline")
        for name in PAYLOAD:
            if name!="receiver.py":
                require(not os.path.lexists(self.installed/name),"Existing CH module: "+name)
        policy=read(self.policy,self.uid,private=True)
        target=policy_with_gate(policy)
        return payload,old,policy,target

    def saved(self):
        self.validate_dirs()
        journal=json.loads(read(self.backup,self.uid,private=True))
        require(journal.get("contract")==CONTRACT and journal.get("payload")==PAYLOAD,
                "Unrecognized upgrade receipt")
        old=base64.b64decode(journal["receiver"],validate=True)
        policy=base64.b64decode(journal["policy"],validate=True)
        require(blob(old)==BASE,"Invalid saved receiver")
        return old,policy,policy_with_gate(policy)

    def verify_installed(self,target,enabled=None):
        for name,expected in PAYLOAD.items():
            require(blob(read(self.installed/name,self.uid))==expected,"Installed payload drift: "+name)
        current=json.loads(read(self.policy,self.uid,private=True))
        desired=copy.deepcopy(target)
        flag=current.get(OP,{}).get("enabled")
        require(type(flag) is bool,"Invalid gate flag")
        desired[OP]["enabled"]=flag
        require(current==desired and (enabled is None or flag==enabled),"Policy drift or wrong activation state")
        return flag

    def install(self):
        payload,old,policy,target=self.initial()
        journal={"contract":CONTRACT,"payload":PAYLOAD,
                 "receiver":base64.b64encode(old).decode(),"policy":base64.b64encode(policy).decode()}
        # Durable private receipt precedes every change. Never replace existing receipt.
        atomic(self.backup,json_bytes(journal),0o600)
        try:
            for name,data in payload.items():
                atomic(self.installed/name,data,0o644)
            atomic(self.policy,json_bytes(target),0o600)
            self.verify_installed(target,False)
        except BaseException:
            self.rollback()
            raise
        return {"installed":True,"enabled":False,"backup":True}

    def set_enabled(self,flag):
        _,_,target=self.saved()
        previous=self.verify_installed(target)
        target[OP]["enabled"]=flag
        if previous!=flag:
            atomic(self.policy,json_bytes(target),0o600)
        self.verify_installed(target,flag)
        return {"installed":True,"enabled":flag,"changed":previous!=flag}

    def rollback(self):
        old,policy,target=self.saved()
        # Accept partial installation after a crash, but refuse unexpected files or policy edits.
        current=read(self.policy,self.uid,private=True)
        require(current==policy or json.loads(current)==target,
                "Disable CH Blender first; unexpected policy change requires manual review")
        for name,expected in PAYLOAD.items():
            path=self.installed/name
            if name!="receiver.py" and not os.path.lexists(path):
                continue
            digest=blob(read(path,self.uid))
            require(digest==expected or (name=="receiver.py" and digest==BASE),
                    "Unexpected file drift: "+name)
        # Remove permission before restoring receiver; unrelated policy bytes are preserved.
        atomic(self.policy,policy,0o600)
        atomic(self.installed/"receiver.py",old,0o644)
        for name in PAYLOAD:
            if name!="receiver.py":
                (self.installed/name).unlink(missing_ok=True)
        sync_dir(self.installed)
        require(read(self.policy,self.uid,private=True)==policy
                and blob(read(self.installed/"receiver.py",self.uid))==BASE,"Rollback verification failed")
        self.backup.unlink()
        sync_dir(self.state)
        return {"installed":False,"enabled":False,"restored":True}

    def check(self):
        if os.path.lexists(self.backup):
            _,_,target=self.saved()
            return {"installed":True,"enabled":self.verify_installed(target),"backup":True}
        self.initial()
        return {"installed":False,"enabled":False,"ready":True}

    def execute(self,action):
        if action=="check":
            return self.check()
        # Same infrastructure lock used by the broker. No global service restarts.
        self.validate_dirs()
        path=self.state/"infrastructure.lock"
        fd=os.open(path,os.O_CREAT|os.O_RDWR|os.O_NOFOLLOW,0o600)
        with os.fdopen(fd,"w") as lock:
            protected(path,self.uid,private=True)
            fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
            if action=="install":
                return self.install()
            if action=="enable":
                return self.set_enabled(True)
            if action=="disable":
                return self.set_enabled(False)
            if action=="rollback":
                return self.rollback()
            raise ValueError("Unknown action")


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action",choices=("check","install","enable","disable","rollback"))
    parser.add_argument("--confirm",default="")
    args=parser.parse_args()
    try:
        require(os.geteuid()==0,"Local root operator required")
        if args.action!="check":
            require(args.confirm==args.action.upper()+":ch-blender","Explicit confirmation required")
        else:
            require(not args.confirm,"Check requires no confirmation")
        wrapper=read(Path("/usr/local/libexec/vps-operations"),0)
        require(wrapper==b"#!/bin/sh\nexec /usr/bin/python3 -I /usr/local/lib/vps-operations/receiver.py\n",
                "Existing forced-command wrapper differs")
        sudoers=read(Path("/etc/sudoers.d/vps-operations"),0)
        require(sudoers==b'vpsops ALL=(root) NOPASSWD: /usr/local/libexec/vps-operations ""\n',
                "Existing sudoers differs")
        upgrade=Upgrade(Path("/usr/local/lib/vps-operations"),Path("/etc/vps-operations/policy.json"),
                        Path("/var/lib/vps-operations"),Path(__file__).resolve().parent,0)
        result={"contract":CONTRACT,"status":"pass","action":args.action,**upgrade.execute(args.action)}
    except (OSError,ValueError,KeyError,TypeError,RuntimeError,SyntaxError) as exc:
        result={"contract":CONTRACT,"status":"error","action":args.action,"message":str(exc)[:200]}
    print(json.dumps(result,separators=(",",":")))
    return 0 if result["status"]=="pass" else 1


if __name__=="__main__":
    raise SystemExit(main())
