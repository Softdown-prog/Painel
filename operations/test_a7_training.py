import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import a7_training as bridge


class Bridge(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.inbox = self.root / 'inbox'
        self.state = self.root / 'state'
        self.inbox.mkdir()
        self.state.mkdir()
        self.spec = {'id': '001-pilot', 'steps': 50}

    def test_actions_reject_all_caller_parameters(self):
        for value in ({'action':'submit','path':'/tmp/x'}, {'action':'status','command':'id'},
                      {}, {'action':'shell'}, {'action':[]}):
            with self.assertRaises(ValueError):
                bridge.action_for(value)
        self.assertEqual(bridge.action_for({'action':'submit'}), 'submit')

    def test_disabled_by_default(self):
        with self.assertRaises(PermissionError):
            bridge.run_a7_training({}, {'action':'status'})

    def test_status_distinguishes_worker_from_steps(self):
        with patch.multiple(bridge, INBOX=self.inbox, STATE=self.state):
            self.assertEqual(bridge.job_status(self.spec)['status'], 'not_submitted')
            (self.inbox / '001-pilot.json').touch()
            self.assertEqual(bridge.job_status(self.spec)['status'], 'queued')
            job = self.state / '001-pilot'
            attempt = job / 'attempt-000001'
            output = attempt / 'output'
            output.mkdir(parents=True)
            ckpt = output / 'step-000000000025.json'
            ckpt.touch()
            (attempt / 'worker.log').write_text('PRIVATE LOG')
            (job / 'state.json').write_text(json.dumps({
                'id':'001-pilot', 'status':'running', 'step':25, 'attempt':1,
                'checkpoint':[str(ckpt),'PRIVATE PIN'], 'last_error':'PRIVATE ERROR'}))
            report = bridge.job_status(self.spec)
            self.assertEqual(report['completedSteps'], 25)
            self.assertTrue(report['checkpointPresent'])
            self.assertTrue(report['attemptLogPresent'])
            self.assertNotIn('PRIVATE', json.dumps(report))
            self.assertNotIn(str(self.root), json.dumps(report))
            ckpt.unlink()
            ckpt.symlink_to('/etc/passwd')
            self.assertFalse(bridge.job_status(self.spec)['checkpointPresent'])

    def test_atomic_publish_and_no_overwrite(self):
        real_json = bridge.read_json
        real_lstat = Path.lstat
        def fake_lstat(p):
            real = real_lstat(p)
            entries = list(real)
            entries[4] = 0
            return type(real)(entries)
        with patch.object(Path, 'lstat', fake_lstat), patch.object(bridge, 'INBOX', self.inbox), \
                patch.object(bridge, 'read_json', side_effect=lambda p, **kw: real_json(p)):
            self.assertEqual(bridge.durable_enqueue([self.spec]), 1)
            self.assertEqual(bridge.durable_enqueue([self.spec]), 0)
            with self.assertRaisesRegex(ValueError, 'different definition'):
                bridge.durable_enqueue([{'id':'002-pilot','steps':25}, dict(self.spec, steps=25)])
            self.assertFalse((self.inbox / '002-pilot.json').exists())
            self.assertEqual(json.loads((self.inbox / '001-pilot.json').read_text()), self.spec)


if __name__ == '__main__':
    unittest.main()
