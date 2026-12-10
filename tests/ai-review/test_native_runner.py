"""Offline runner-helper tests. These do NOT execute PostgreSQL or prove SQL."""
import ast
from pathlib import Path
import subprocess
import sys
import unittest
from unittest.mock import Mock

ROOT = Path(__file__).resolve().parents[2]
SOURCE = ROOT / 'tests/ai-review/run-postgres.py'


def helpers(**bindings):
    # Extract function definitions, never import/start the disposable server.
    parsed = ast.parse(SOURCE.read_text())
    module = ast.Module(body=[n for n in parsed.body if isinstance(n, ast.FunctionDef)], type_ignores=[])
    scope = {'json': __import__('json')}
    scope.update(bindings)
    exec(compile(module, str(SOURCE), 'exec'), scope)
    return scope


class NativeRunnerHelpers(unittest.TestCase):
    def test_optimized_python_refused_before_database_initialization(self):
        result = subprocess.run([sys.executable, '-O', str(SOURCE)], capture_output=True, text=True, timeout=10)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn('Refusing optimized Python', result.stderr)
        self.assertNotIn('NEW synthetic cluster', result.stdout)

    def test_python_syntax(self):
        ast.parse(SOURCE.read_text())

    def test_exact_proposal_only_inserts_explicit_fixture_approval(self):
        original = (ROOT / 'supabase/repairs/admin_ai_public_help.sql').read_text()
        result = helpers()['approved_proposal'](original)
        approval = "set local paxi.approve_admin_ai_public_help = 'reviewed-v1';\n"
        self.assertEqual(result.splitlines().count(approval.rstrip('\n')), 1)
        self.assertEqual(result.replace(approval, '', 1), original)

    def test_changed_transaction_envelope_refused(self):
        approve = helpers()['approved_proposal']
        for invalid in ('begin;\ncommit;\n', '\nbegin;\ncommit;', '\nbegin;\n\nbegin;\ncommit;\n'):
            with self.subTest(invalid=invalid), self.assertRaises(RuntimeError):
                approve(invalid)

    def test_query_uses_only_explicit_owned_socket_command_and_timeouts(self):
        runner = Mock(return_value=subprocess.CompletedProcess([], 0, '', ''))
        owned = ['psql', '-X', '-h', '/isolated-test/socket', '-U', 'postgres', '-d', 'postgres']
        scope = helpers(psql=owned)
        scope['run'] = runner
        scope['query']('select 1;', check=False)
        runner.assert_called_once_with(owned, 'set statement_timeout=15000; set lock_timeout=10000; select 1;', check=False)

    def test_denial_requires_both_failure_status_and_expected_message(self):
        for status, message in ((0, 'permission denied'), (1, 'unrelated connection failure')):
            scope = helpers()
            scope['query'] = Mock(return_value=subprocess.CompletedProcess([], status, '', message))
            with self.subTest(status=status, message=message), self.assertRaises(AssertionError):
                scope['denied']('synthetic', 'permission denied')
        scope = helpers()
        scope['query'] = Mock(return_value=subprocess.CompletedProcess([], 1, '', 'ERROR: permission denied'))
        scope['denied']('synthetic', 'permission denied')

    def test_reserve_and_finish_are_service_role_and_subject_bound(self):
        scope = helpers()
        scope['scalar'] = Mock(return_value='{"allowed":true}')
        self.assertTrue(scope['reserve'](2)['allowed'])
        scope['scalar'].assert_called_once_with("set role service_role; select public.admin_ai_public_help_reserve('00000000-0000-4000-8000-000000000002')")
        scope['scalar'].reset_mock()
        scope['finish']({'reservation_id': scope['uid'](10)}, 2)
        scope['scalar'].assert_called_once_with("set role service_role; select public.admin_ai_public_help_finish('00000000-0000-4000-8000-000000000010','00000000-0000-4000-8000-000000000002')")

    def test_reservation_transport_failure_is_not_an_allowed_result(self):
        scope = helpers()
        scope['scalar'] = Mock(return_value='not JSON')
        with self.assertRaises(ValueError):
            scope['reserve'](1)


if __name__ == '__main__':
    unittest.main()
