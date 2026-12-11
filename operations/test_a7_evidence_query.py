import copy
import json
from pathlib import Path
import unittest
from unittest.mock import patch

import a7_evidence_query as evidence
import receiver
from test_operations import claims, POLICY


class PrivateEvidence(unittest.TestCase):
    def setUp(self):
        self.policy = copy.deepcopy(POLICY)
        self.policy['a7_evidence_query']['enabled'] = True
        self.claims = dict(claims(), repository_id='1491496283',
                           repository='Softdown-prog/A7-training-evidence',
                           repository_visibility='private', event_name='issues',
                           workflow_ref='Softdown-prog/A7-training-evidence/.github/workflows/a7-evidence-query.yml@refs/heads/main')

    def test_private_identity_only(self):
        self.assertTrue(receiver.validate_claims(self.claims, self.policy, 'infrastructure', 'a7_evidence_query'))
        for field, value in [('repository_visibility', 'public'), ('repository_visibility', None),
                             ('actor_id', '1'), ('repository_id', '1433232532'),
                             ('workflow_ref', 'other'), ('event_name', 'push'), ('ref', 'refs/heads/other')]:
            with self.subTest(field=field), self.assertRaises(ValueError):
                receiver.validate_claims(dict(self.claims, **{field: value}), self.policy, 'infrastructure', 'a7_evidence_query')
        with self.assertRaises(ValueError):
            receiver.validate_claims(claims(), self.policy, 'infrastructure', 'a7_evidence_query')
        with self.assertRaises(ValueError):
            receiver.validate_claims(self.claims, self.policy, 'infrastructure', 'inventory')
        with self.assertRaises(ValueError):
            receiver.validate_claims(self.claims, POLICY, 'infrastructure', 'a7_evidence_query')

    def test_no_preview_execution_or_paths(self):
        for args in ({'tool': 'a7_dataset_get_render_preview'}, {'tool': 'train'},
                     {'tool': evidence.REPORT, 'checkpoint': '../weights'},
                     {'tool': evidence.REPORT, 'url': 'http://other'},
                     {'tool': evidence.LIST, 'limit': True}, {'tool': evidence.LIST, 'limit': 11}):
            with self.subTest(args=args), self.assertRaises(ValueError):
                evidence.validate_args(self.policy, args)

    def test_list_and_projection(self):
        raw = {'readOnly': True, 'latest': 'pilot-01', 'checkpoints': [
            {'checkpoint': 'pilot-01', 'completedAt': '2026-12-10T15:00:00Z',
             'snapshotSha256': 'a'*64, 'previewCount': 1, 'rawLog': 'secret'}]}
        with patch.object(evidence, 'query', return_value=raw) as query:
            result = evidence.run_a7_evidence_query(self.policy, {'tool': evidence.LIST})
            query.assert_called_once_with(evidence.LIST, {'limit': 5})
        self.assertNotIn('rawLog', json.dumps(result))
        self.assertFalse(result['liveStatus'])

    def test_report_and_wrong_checkpoint(self):
        raw = {'readOnly': True, 'model': {
            'checkpoint': 'pilot-01', 'kind': 'primitive', 'datasetId': 'ds',
            'completedAt': '2026-12-10T15:00:00Z', 'weightsSha256': 'a'*64,
            'weightsBytes': 25, 'reportSha256': 'b'*64, 'datasetSha256': 'c'*64,
            'splitSha256': {'train': 'd'*64, 'validation': 'e'*64}},
            'metrics': {'training_loss': [0.3, 0.2], 'secret': 'private'},
            'previews': [{'index': 0, 'sha256': 'f'*64}], 'backupStatus': 'verified'}
        with patch.object(evidence, 'query', return_value=raw):
            result = evidence.run_a7_evidence_query(self.policy, {'tool': evidence.REPORT})
            self.assertEqual(result['a7Evidence']['metrics']['training_loss'], [0.3, 0.2])
            self.assertEqual(result['a7Evidence']['backupStatus'], 'unverified')
            self.assertNotIn('secret', json.dumps(result))
            with self.assertRaises(ValueError):
                evidence.run_a7_evidence_query(self.policy, {'tool': evidence.REPORT, 'checkpoint': 'other'})
            raw['metrics']['training_loss'] = ['not numeric']
            with self.assertRaises(ValueError):
                evidence.run_a7_evidence_query(self.policy, {'tool': evidence.REPORT})
