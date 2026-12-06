"""Exercise the dedicated-container lifecycle without Docker, network or host files."""
import copy
import fcntl
import json
import os
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import Mock, patch

import ch_blender_existing as smoke
from test_ch_blender_probe import smoke as probe_report

CID = "a" * 64
IMAGE_ID = "sha256:" + "b" * 64
IMAGE_REF = "ghcr.io/softdown-prog/ch_blender@sha256:" + "c" * 64
START = "2026-12-06T00:00:01.000000001Z"
END = "2026-12-06T00:00:02.000000002Z"
START_NS = smoke.timestamp_ns(START)
END_NS = smoke.timestamp_ns(END)


class DedicatedSmokeTests(unittest.TestCase):
    def setUp(self):
        self.container = {
            "Id": CID, "Name": "/" + smoke.NAME, "Image": IMAGE_ID,
            "Path": "/reviewed-smoke", "Args": [], "Config": {"User": "61110:61110"},
            "Mounts": [], "NetworkSettings": {"Networks": {"none": {}}},
            "HostConfig": {
                "NetworkMode": "none", "Privileged": False, "ReadonlyRootfs": True,
                "AutoRemove": False, "RestartPolicy": {"Name": "no"},
                "PidMode": "", "IpcMode": "private", "CapAdd": None, "CapDrop": ["ALL"],
                "SecurityOpt": ["no-new-privileges:true"], "Binds": None,
                "Devices": [], "DeviceRequests": None, "Memory": 1536 * smoke.MIB,
                "MemorySwap": 1536 * smoke.MIB, "NanoCpus": 2_000_000_000, "PidsLimit": 128,
            },
            "State": {"Status": "exited", "Running": False, "StartedAt": "2026-12-05T00:00:00Z"},
        }
        self.profile = smoke.Profile(CID, IMAGE_REF, IMAGE_ID, smoke.config_hash(self.container))
        self.after = copy.deepcopy(self.container)
        self.after["State"] = {"Status": "exited", "Running": False, "StartedAt": START,
                               "FinishedAt": END, "ExitCode": 0, "OOMKilled": False}
        self.image = {"Id": IMAGE_ID, "RepoDigests": [IMAGE_REF]}
        self.logs = START + " CH_SMOKE_RESULT " + json.dumps(probe_report())
        self.capacity = Mock(return_value={"status": "pass"})
        self.inspect_count = 0
        self.operations = []
        self.wait_fails = False

    def docker(self, argv, timeout=15):
        self.assertEqual(argv[0], "docker")
        operation = argv[1]
        self.operations.append(operation)
        if operation == "inspect":
            self.assertEqual(argv[-1], smoke.NAME if not self.inspect_count else CID)
            self.inspect_count += 1
            return json.dumps(self.container if self.inspect_count <= 2 else self.after)
        if operation == "image":
            self.assertEqual(argv[2:], ["inspect", "--format", "{{json .}}", IMAGE_ID])
            return json.dumps(self.image)
        self.assertEqual(argv[-1], CID)
        if operation == "start":
            self.assertEqual(argv, ["docker", "start", CID])
            return CID
        if operation == "wait":
            self.assertEqual(timeout, smoke.MAX_SECONDS)
            if self.wait_fails:
                self.after["State"].update(Status="running", Running=True)
                raise subprocess.TimeoutExpired(argv, timeout)
            return "0"
        if operation == "logs":
            self.assertEqual(argv[2:-1], ["--timestamps", "--since", START, "--until", END, "--tail", "200"])
            return self.logs
        if operation == "stop":
            self.assertEqual(argv[2:-1], ["--time", "5"])
            self.after["State"].update(Status="exited", Running=False)
            return CID
        self.fail(f"Unexpected Docker call {argv!r}")

    def execute(self):
        with patch.object(smoke.time, "time_ns", side_effect=[START_NS - 1, END_NS + 1]):
            return smoke.execute(self.profile, self.docker, self.capacity)

    def test_only_dedicated_container_started_and_receipt_validated(self):
        receipt = self.execute()
        self.assertEqual(self.operations, ["inspect", "image", "inspect", "start", "wait", "inspect", "logs"])
        self.assertEqual(receipt["status"], "pass")
        self.assertEqual(receipt["pngSha256"], probe_report()["pngSha256"])
        gh = {"GITHUB_RUN_ID": "123", "GITHUB_SHA": "d" * 40, "GITHUB_REF": "refs/heads/main",
              "GITHUB_ACTOR_ID": "42"}
        result = {"id": "123-ch_blender-infrastructure", "runId": "123", "commit": gh["GITHUB_SHA"],
                  "actorId": "42", "operation": "ch_blender", "project": "infrastructure", "exitCode": 0,
                  "chBlender": {**receipt, "action": smoke.ACTION, "ref": gh["GITHUB_REF"]}}
        with patch.object(smoke, "APPROVED_PROFILE", self.profile), patch.object(smoke.time, "time_ns", return_value=END_NS + 1):
            self.assertTrue(smoke.valid_receipt(result, gh, START_NS - 1))
            self.assertFalse(smoke.valid_receipt(result, gh, START_NS + 1))
            self.assertFalse(smoke.valid_receipt({**result, "runId": "124"}, gh, START_NS - 1))
            self.assertFalse(smoke.valid_receipt({**result, "chBlender": {}}, gh, START_NS - 1))
            self.assertFalse(smoke.valid_receipt(
                {**result, "chBlender": {**result["chBlender"], "contract": "old"}}, gh, START_NS - 1))
        with patch.object(smoke, "APPROVED_PROFILE", self.profile), patch.object(smoke.time, "time_ns", return_value=END_NS + 3600 * 10**9):
            self.assertFalse(smoke.valid_receipt(result, gh, START_NS - 1))

    def test_busy_container(self):
        self.container["State"].update(Status="running", Running=True)
        self.assertEqual(self.execute()["code"], "CH_EXISTING_BUSY")
        self.assertEqual(self.operations, ["inspect"])

    def test_configuration_drift_and_image_digest_mismatch(self):
        self.container["Path"] = "/different"
        self.assertEqual(self.execute()["code"], "CH_EXISTING_REFUSED")
        self.inspect_count = 0
        self.container["Path"] = "/reviewed-smoke"
        self.image["RepoDigests"] = []
        self.assertEqual(self.execute()["code"], "CH_EXISTING_IMAGE_MISMATCH")
        self.assertNotIn("start", self.operations)

    def test_capacity_refusal(self):
        self.capacity.return_value = {"status": "blocked"}
        self.assertEqual(self.execute()["code"], "CH_EXISTING_CAPACITY")
        self.assertNotIn("start", self.operations)

    def test_missing_stale_and_incompatible_smoke_reports(self):
        for record in ("", "2026-12-05T00:00:00Z CH_SMOKE_RESULT " + json.dumps(probe_report()),
                       START + ' CH_SMOKE_RESULT {"status":"pass"}'):
            with self.subTest(record=record):
                self.inspect_count = 0
                self.logs = record
                self.assertEqual(self.execute()["code"], "CH_EXISTING_RECEIPT_INVALID")

    def test_timeout_stops_only_the_started_container(self):
        self.wait_fails = True
        self.assertEqual(self.execute()["code"], "CH_EXISTING_WAIT_FAILED")
        self.assertEqual(self.operations[-3:], ["inspect", "stop", "inspect"])

    def test_timeout_does_not_stop_unattributed_run(self):
        self.wait_fails = True
        self.after["State"]["StartedAt"] = "2026-12-05T00:00:00Z"
        self.assertEqual(self.execute()["code"], "CH_EXISTING_STATE_UNCONFIRMED")
        self.assertNotIn("stop", self.operations)

    def test_daemon_unavailable_blocks_admission(self):
        invoke = Mock(side_effect=RuntimeError("private daemon error"))
        result = smoke.execute(self.profile, invoke, self.capacity)
        self.assertEqual(result["code"], "CH_EXISTING_REFUSED")
        self.assertNotIn("private", str(result))
        invoke.assert_called_once()

    def test_ambiguous_start_never_attempts_stop(self):
        def invoke(argv, timeout=15):
            if argv[1] == "start":
                raise subprocess.TimeoutExpired(argv, timeout)
            return self.docker(argv, timeout)

        result = smoke.execute(self.profile, invoke, self.capacity)
        self.assertEqual(result["code"], "CH_EXISTING_STATE_UNCONFIRMED")
        self.assertEqual(self.operations, ["inspect", "image", "inspect"])

    def test_no_profile_no_calls(self):
        with patch.object(smoke, "command") as command:
            self.assertEqual(smoke.locked_smoke()["code"], "CH_EXISTING_PROFILE_UNAVAILABLE")
            command.assert_not_called()

    def test_missing_lock_and_contention_never_call_docker(self):
        with tempfile.TemporaryDirectory() as directory:
            lock = Path(directory) / "shared.lock"
            with patch.object(smoke, "LOCK", lock), patch.object(smoke, "APPROVED_PROFILE", self.profile), \
                    patch.object(smoke, "command") as command:
                self.assertEqual(smoke.locked_smoke()["code"], "CH_EXISTING_LOCK_UNAVAILABLE")
                self.assertFalse(lock.exists())
                with lock.open("wb") as held:
                    fcntl.flock(held, fcntl.LOCK_EX | fcntl.LOCK_NB)
                    original = os.fstat(held.fileno())
                    root_owned = os.stat_result((*original[:4], 0, *original[5:]))
                    with patch.object(smoke.os, "fstat", return_value=root_owned):
                        self.assertEqual(smoke.locked_smoke()["code"], "CH_EXISTING_LOCK_BUSY")
                command.assert_not_called()
