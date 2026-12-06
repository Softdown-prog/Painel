"""Fixed CH Blender probe operation for the existing authenticated broker."""
import json
import re
import sqlite3

from ch_blender_existing import ACTION, CONFIRM as EXISTING_CONFIRM, locked_smoke
from ch_blender_probe import host_check, locked_probe

CONTRACT = "PANEL_CH_BLENDER_REMOTE_V1"
RUN = re.compile(r"[1-9][0-9]{0,19}", re.ASCII)
CONFIRM = "RUN:ch-blender-probe"


def request_id(run_id):
    value = str(run_id)
    if not RUN.fullmatch(value):
        raise ValueError("Invalid GitHub run ID")
    return value + "-ch_blender-infrastructure"


def validate_args(args):
    if not isinstance(args, dict) or set(args) != {"action","confirm","runId"}:
        raise ValueError("Invalid CH Blender request fields")
    action, confirm, target = args["action"], args["confirm"], args["runId"]
    if action == "check" and confirm == "" and target == "":
        return action
    if action == "probe" and confirm == CONFIRM and target == "":
        return action
    if action == ACTION and confirm == EXISTING_CONFIRM and target == "":
        return action
    if action == "status" and confirm == "" and isinstance(target,str) and RUN.fullmatch(target):
        return action
    raise ValueError("Unsupported CH Blender action or confirmation")


def receipt_status(db, claims, target):
    key = str(claims["repository_id"]) + ":" + request_id(target)
    row = db.execute("select result from jobs where id=?", (key,)).fetchone()
    if not row:
        return {"status":"unknown","targetRunId":target}
    if row[0] is None:
        return {"status":"unresolved","targetRunId":target}
    previous = json.loads(row[0])
    if (previous.get("operation") != "ch_blender" or previous.get("actorId") != claims["actor_id"]
            or str(previous.get("runId")) != target or previous.get("id") != request_id(target)):
        raise ValueError("Receipt identity mismatch")
    # No arbitrary receipt payload or host log returned by status.
    ch = previous.get("chBlender",{})
    return {"status":"recorded","targetRunId":target,"operationStatus":ch.get("status","error"),
            "operationAction":ch.get("action"),"operationExitCode":previous["exitCode"],
            "durationSeconds":previous.get("durationSeconds")}


def run_operation(args, claims, db):
    action = validate_args(args)
    if action == ACTION:
        return {**locked_smoke(), "action": action, "ref": claims["ref"]}
    if action == "status":
        result = receipt_status(db,claims,args["runId"])
    else:
        raw = host_check() if action == "check" else locked_probe()
        # Explicit allowlist: no exception text, container IDs, raw logs or paths.
        result = {k:raw[k] for k in ("status","checks","availableMiB","freeDiskMiB",
                    "onlineCPUs","scope","admission","probe","stage","code","cleanup","qualification") if k in raw}
    return {"contract":CONTRACT,"action":action,**result}
