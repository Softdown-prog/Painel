#!/usr/bin/env python3
"""Local planning CLI for a private CH Blender SQLite queue; never starts a render."""
import argparse
import json
from pathlib import Path
import sqlite3

from ch_blender_queue import Queue, CONTRACT, PRIORITIES


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--db",type=Path,required=True,help="Dedicated queue DB in an existing private operator directory")
    sub=p.add_subparsers(dest="action",required=True)
    add=sub.add_parser("enqueue")
    add.add_argument("--asset",required=True)
    add.add_argument("--ch-root",type=Path,required=True)
    add.add_argument("--kit-root",type=Path,required=True)
    add.add_argument("--priority",choices=PRIORITIES,default="normal")
    for name in ("get","cancel","history","priority"):
        cmd=sub.add_parser(name)
        cmd.add_argument("content_id")
        if name=="priority":
            cmd.add_argument("priority",choices=PRIORITIES)
        if name=="history":
            cmd.add_argument("--limit",type=int,default=20)
            cmd.add_argument("--after",type=int,default=0)
    listing=sub.add_parser("list")
    listing.add_argument("--state",choices=("all","blocked","cancelled"),default="all")
    listing.add_argument("--limit",type=int,default=20)
    listing.add_argument("--offset",type=int,default=0)
    sub.add_parser("next")
    args=p.parse_args()
    try:
        with Queue(args.db) as q:
            if args.action=="enqueue":
                result=q.enqueue(args.asset,{"ch":args.ch_root,"kit":args.kit_root},args.priority)
            elif args.action=="get":
                result={"task":q.get(args.content_id)}
            elif args.action=="cancel":
                result=q.cancel(args.content_id)
            elif args.action=="priority":
                result=q.reprioritize(args.content_id,args.priority)
            elif args.action=="history":
                result=q.history(args.content_id,args.limit,args.after)
            elif args.action=="list":
                result=q.list(args.state,args.limit,args.offset)
            else:
                result={"task":q.next()}
        output={"contract":CONTRACT,"status":"ok","executionAllowed":False,**result}
    except (OSError,ValueError,KeyError,TypeError,sqlite3.Error) as exc:
        output={"contract":CONTRACT,"status":"error","executionAllowed":False,
                "code":"CH_QUEUE_REQUEST_FAILED","message":str(exc)[:180]}
    print(json.dumps(output,separators=(",",":")))
    return 0 if output["status"]=="ok" else 1


if __name__=="__main__":
    raise SystemExit(main())
