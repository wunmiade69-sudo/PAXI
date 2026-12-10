"""Exact AI quota proposal on a NEW disposable, socket-only PostgreSQL 17+ cluster.

No remote connection/credentials, existing data directory, or production tests.
The PRoot refusal is intentional: do not bypass it on the affected phone host.
Run on a stable native host; logs/data are retained and the owned server stopped.
This is a synthetic quota/ACL fixture, NOT provider or deployed-schema acceptance.
"""
import concurrent.futures
import itertools
import json
import os
from pathlib import Path
import pwd
import re
import signal
import subprocess
import sys
import tempfile

if sys.flags.optimize:
    raise SystemExit('Refusing optimized Python: quota assertions must remain enabled.')

ROOT = Path(__file__).resolve().parents[2]
BIN = Path(os.environ.get('PAXI_PG_BIN', '/usr/lib/postgresql/17/bin'))
for name in ('initdb', 'pg_ctl', 'psql'):
    if not os.access(BIN / name, os.X_OK):
        raise SystemExit(f'Missing PostgreSQL binary: {BIN / name}')
try:
    tracer = int(re.search(r'^TracerPid:\s*(\d+)', Path('/proc/self/status').read_text(), re.M).group(1))
    if tracer and b'proot' in Path(f'/proc/{tracer}/cmdline').read_bytes():
        raise SystemExit('BLOCKED: PRoot PostgreSQL initialization is unsafe on this host. Use stable native PostgreSQL 17+; no cluster created.')
except (OSError, AttributeError):
    pass

directory = Path(tempfile.mkdtemp(prefix='paxi-ai-quota-', dir=os.environ.get('PAXI_PG_TMPDIR', '/tmp/opencode')))
cluster, socket = directory / 'cluster', directory / 'socket'
cluster.mkdir(mode=0o700)
socket.mkdir(mode=0o700)
prefix = []
if os.geteuid() == 0:
    account = pwd.getpwnam('postgres')
    for path in (directory, cluster, socket):
        os.chown(path, account.pw_uid, account.pw_gid)
    prefix = ['runuser', '-u', account.pw_name, '--']
environment = {k: v for k, v in os.environ.items() if not k.startswith('PG')}
environment['LC_ALL'] = 'C'
commands = itertools.count(1)
print(f'NEW synthetic cluster/log directory: {directory}', flush=True)


def kill_owned_tree(pid):
    children = {}
    for path in Path('/proc').glob('[0-9]*/stat'):
        try:
            fields = path.read_text().rsplit(')', 1)[1].split()
            children.setdefault(int(fields[1]), []).append(int(path.parent.name))
        except (OSError, ValueError, IndexError):
            continue

    def stop(target):
        for child in children.get(target, []):
            stop(child)
        try:
            os.kill(target, signal.SIGKILL)
        except ProcessLookupError:
            pass
    stop(pid)


def run(arguments, sql=None, check=True, timeout=25):
    number = next(commands)
    with (directory / f'{number}.stdout.log').open('w+') as out, (directory / f'{number}.stderr.log').open('w+') as err:
        process = subprocess.Popen(arguments, stdin=subprocess.PIPE, stdout=out, stderr=err,
                                   text=True, env=environment, cwd=directory, start_new_session=True)
        try:
            process.communicate(sql, timeout=timeout)
        except subprocess.TimeoutExpired:
            kill_owned_tree(process.pid)
            process.wait(timeout=5)
            raise
        out.seek(0)
        err.seek(0)
        result = subprocess.CompletedProcess(arguments, process.returncode, out.read(), err.read())
    if check and result.returncode:
        raise RuntimeError(f'Command {number} failed; inspect retained logs in {directory}')
    return result


def query(sql, check=True):
    return run(psql, 'set statement_timeout=15000; set lock_timeout=10000; ' + sql, check=check)


def uid(n):
    return f'00000000-0000-4000-8000-{n:012d}'


def scalar(sql):
    return query(sql).stdout.strip()


def invariant(condition, label):
    # Labels are fixed test literals, not user data.
    query(f"select public.test_assert(({condition}),'{label}')")


def denied(sql, expected):
    result = query(sql, check=False)
    if result.returncode == 0 or expected not in result.stderr:
        raise AssertionError(f'Expected {expected!r}; see retained command logs')


def reserve(n, before=''):
    return json.loads(scalar(before + f"set role service_role; select public.admin_ai_public_help_reserve('{uid(n)}')"))


def finish(result, n):
    return scalar(f"set role service_role; select public.admin_ai_public_help_finish('{result['reservation_id']}','{uid(n)}')")


def approved_proposal(original):
    if original.count('\nbegin;\n') != 1 or not original.endswith('commit;\n'):
        raise RuntimeError('Unexpected proposal transaction envelope; review runner before proceeding')
    # Insert only the explicit fixture-owner approval; never rewrite function bodies.
    return original.replace('\nbegin;\n', "\nbegin;\nset local paxi.approve_admin_ai_public_help = 'reviewed-v1';\n", 1)


def reset():
    # This helper is never connected to a supplied/existing database.
    query('truncate admin_ai_private.leases, admin_ai_private.usage_buckets;')


def seed(scope, day_count=0, minute_count=0, minute_offset=0, day_offset=0):
    subject = uid(scope) if scope else '00000000-0000-0000-0000-000000000000'
    query(f"""insert into admin_ai_private.usage_buckets values
      ((clock_timestamp() at time zone 'UTC')::date + {day_offset},'{subject}',{day_count},
       date_trunc('minute',clock_timestamp(),'UTC') + interval '{minute_offset} minute',{minute_count})""")


started = False
try:
    run(prefix + [str(BIN / 'initdb'), '-D', str(cluster), '-U', 'postgres', '-A', 'trust',
                  '--no-locale', '--no-sync', '-c', 'shared_buffers=8MB', '-c', 'max_connections=16',
                  '-c', 'huge_pages=off', '-c', 'fsync=off', '-c', 'max_worker_processes=0'])
    started = True
    run(prefix + [str(BIN / 'pg_ctl'), '-D', str(cluster), '-l', str(directory / 'postgres.log'),
                  '-o', f'-c listen_addresses= -c unix_socket_directories={socket} -c unix_socket_permissions=0700',
                  '-t', '10', '-w', 'start'])
    psql = [str(BIN / 'psql'), '-X', '-h', str(socket), '-U', 'postgres', '-d', 'postgres',
            '-v', 'ON_ERROR_STOP=1', '-qAt']
    query((ROOT / 'tests/ai-review/native-fixture.sql').read_text())
    original = (ROOT / 'supabase/repairs/admin_ai_public_help.sql').read_text()
    approved = approved_proposal(original)
    denied(original, 'Separate approval required')
    denied(approved.replace('\nbegin;\n', '\nbegin;\nset local role service_role;\n', 1), 'non-client BYPASSRLS owner')
    denied(approved.removesuffix('commit;\n') + 'select 1/0;\ncommit;\n', 'division by zero')
    invariant("to_regnamespace('admin_ai_private') is null", 'installation failure is fully rolled back')
    # A contaminated role graph must fail installation, not be silently changed.
    query('grant service_role to authenticated;')
    denied(approved, 'Unexpected effective AI quota RPC privilege')
    invariant("to_regnamespace('admin_ai_private') is null", 'inherited RPC privilege rolls back installation')
    query('revoke service_role from authenticated;')
    query(approved)
    denied(approved, 'already exists')
    print('PASS: approval/installer-role guards, failed-install rollback, exact proposal installation, conflict refusal', flush=True)

    for role in ('anon', 'authenticated', 'quota_unexpected', 'quota_inheritor'):
        invariant(f"not has_function_privilege('{role}','public.admin_ai_public_help_reserve(uuid)','EXECUTE')", 'no client reserve privilege')
        invariant(f"not has_function_privilege('{role}','public.admin_ai_public_help_finish(uuid,uuid)','EXECUTE')", 'no client finish privilege')
        denied(f"set role {role}; select public.admin_ai_public_help_reserve('{uid(1)}')", 'permission denied')
        denied(f"set role {role}; select public.admin_ai_public_help_finish('{uid(1)}','{uid(1)}')", 'permission denied')
    for role in ('anon', 'authenticated', 'service_role', 'quota_unexpected', 'quota_inheritor'):
        invariant(f"not has_schema_privilege('{role}','admin_ai_private','USAGE')", 'no private schema grant')
        for table in ('usage_buckets', 'leases'):
            invariant(f"not has_table_privilege('{role}','admin_ai_private.{table}','SELECT')", 'no private table grant')
            denied(f'set role {role}; select * from admin_ai_private.{table}', 'permission denied')
    invariant("(select bool_and(relrowsecurity and relforcerowsecurity) from pg_class where oid in ('admin_ai_private.leases'::regclass,'admin_ai_private.usage_buckets'::regclass))", 'RLS enabled and forced')
    for subject in ('null', "'00000000-0000-0000-0000-000000000000'::uuid"):
        denied(f'set role service_role; select public.admin_ai_public_help_reserve({subject})', 'Invalid quota subject')
    denied(f"set role service_role; select public.admin_ai_public_help_reserve('{uid(999)}')", 'foreign key constraint')
    invariant('(select count(*)=0 from admin_ai_private.usage_buckets)', 'failed FK rolls back counters')

    first = reserve(1)
    assert first['allowed'] is True
    assert reserve(1)['allowed'] is False
    finish(first, 2)
    invariant('(select count(*)=1 from admin_ai_private.leases)', 'wrong-owner release leaves lease')
    finish(first, 1)
    finish(first, 1)
    assert reserve(1)['allowed'] is False
    invariant('(select sum(day_count)=2 from admin_ai_private.usage_buckets)', 'release does not refund attempt budget')
    # Prove no-policy RLS independently of the intentionally missing table ACLs.
    query('grant usage on schema admin_ai_private to authenticated; grant select on admin_ai_private.usage_buckets to authenticated;')
    assert scalar('set role authenticated; select count(*) from admin_ai_private.usage_buckets') == '0'
    query('revoke usage on schema admin_ai_private from authenticated; revoke select on admin_ai_private.usage_buckets from authenticated;')
    print('PASS: native effective/direct ACL denials, inherited defaults, forced RLS, subject/ownership/idempotent release/no refund', flush=True)

    for scope, day_count, minute_count in ((1, 10, 0), (0, 50, 0), (1, 0, 1), (0, 0, 5)):
        reset()
        seed(scope, day_count, minute_count)
        assert reserve(1)['allowed'] is False
        invariant('(select count(*)=0 from admin_ai_private.leases)', 'quota denial creates no lease')
    reset()
    seed(1, 9, 1, minute_offset=-1)
    seed(0, 49, 5, minute_offset=-1)
    assert reserve(1)['allowed'] is True
    invariant('(select day_count=10 and minute_count=1 from admin_ai_private.usage_buckets where scope_id=\'' + uid(1) + '\')', 'minute reset preserves day count')
    reset()
    seed(1, 10, 1, day_offset=-1)
    seed(0, 50, 5, day_offset=-1)
    seed(1, 10, 1, day_offset=-3)
    assert reserve(1, "set time zone 'Pacific/Kiritimati'; ")['allowed'] is True
    invariant("(select count(*)=2 from admin_ai_private.usage_buckets where utc_day=(clock_timestamp() at time zone 'UTC')::date)", 'UTC day independent of session timezone')
    invariant("(select count(*)=0 from admin_ai_private.usage_buckets where utc_day<(clock_timestamp() at time zone 'UTC')::date-2)", 'bounded old-bucket retention')
    reset()
    assert reserve(1)['allowed'] is True
    query("update admin_ai_private.leases set expires_at=clock_timestamp()-interval '1 second'; update admin_ai_private.usage_buckets set utc_minute=utc_minute-interval '1 minute';")
    assert reserve(1)['allowed'] is True
    invariant('(select count(*)=1 from admin_ai_private.leases)', 'expired lease replaced not accumulated')
    print('PASS: fixed admin/global daily/minute caps, prior-minute reset, seeded UTC day isolation/retention, expired lease cleanup', flush=True)

    reset()
    query("begin; set local role service_role; select public.admin_ai_public_help_reserve('" + uid(1) + "'); rollback;")
    invariant('(select count(*)=0 from admin_ai_private.usage_buckets)', 'caller transaction rollback restores counters')
    query("""create function public.test_fail_lease() returns trigger language plpgsql as $$
      begin raise exception 'synthetic lease failure'; end; $$;
      create trigger test_fail_lease before insert on admin_ai_private.leases
      for each row execute function public.test_fail_lease();""")
    denied(f"set role service_role; select public.admin_ai_public_help_reserve('{uid(1)}')", 'synthetic lease failure')
    invariant('(select count(*)=0 from admin_ai_private.usage_buckets)', 'lease insertion failure rolls back both counters')
    invariant('(select count(*)=0 from admin_ai_private.leases)', 'lease insertion failure leaves no lease')
    query('drop trigger test_fail_lease on admin_ai_private.leases; drop function public.test_fail_lease();')

    for subjects, expected in (([1] * 8, 1), (list(range(1, 9)), 2)):
        reset()
        with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
            results = list(pool.map(reserve, subjects))
        assert sum(r['allowed'] is True for r in results) == expected
        invariant(f'(select count(*)={expected} from admin_ai_private.leases)', 'concurrent lease cap')
        invariant(f'(select sum(day_count)={2 * expected} from admin_ai_private.usage_buckets)', 'concurrent counter exactness')
    print('PASS: transaction/failure rollback and 8 independent connections racing same-admin/global reservations', flush=True)
    print('NATIVE SYNTHETIC QUOTA SUITE PASSED. Provider, live-role graph/schema, real wall-clock rollover and deployment acceptance remain separate.', flush=True)
finally:
    if started:
        stopped = run(prefix + [str(BIN / 'pg_ctl'), '-D', str(cluster), '-m', 'immediate', '-t', '10', '-w', 'stop'], check=False)
        if stopped.returncode:
            raise RuntimeError(f'Owned server stop failed; inspect {directory}; do not assume cleanup completed')
