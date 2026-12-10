"""Real SQL + multi-connection races on an isolated PostgreSQL cluster.

No parent VIP jobs, external credentials, PG env, TCP, or real data are used.
Requires existing PostgreSQL 17+ binaries; no packages installed. Run once per test.
PAXI_PG_TMPDIR may select /dev/shm; always creates a NEW private directory,
never attaches an existing cluster. Failure logs are retained, not retried.
"""
import concurrent.futures
import itertools
import os
from pathlib import Path
import pwd
import re
import signal
import shutil
import subprocess
import sys
import tempfile
import time

if sys.flags.optimize:
    raise SystemExit('Refusing optimized Python: recovery assertions must remain enabled.')

ROOT = Path(__file__).resolve().parents[2]
CHECKIN_BASELINE = os.environ.get('PAXI_STREAK_CHECKIN_BASELINE', 'local')
if CHECKIN_BASELINE not in ('local', 'reviewed_live'):
    raise SystemExit('Only local or reviewed_live synthetic check-in baselines are allowed.')
BIN = Path(os.environ.get('PAXI_PG_BIN', '/usr/lib/postgresql/17/bin'))
for name in ('initdb', 'pg_ctl', 'psql'):
    if not os.access(BIN / name, os.X_OK):
        raise SystemExit(f'Missing PostgreSQL binary: {BIN / name}')
# This particular host repeatedly restarted during initdb's backend probes,
# including with 1MB shared buffers. Do not create yet another incomplete
# cluster under PRoot. The suite remains runnable on a native PostgreSQL host.
try:
    tracer = int(re.search(r'^TracerPid:\s*(\d+)', Path('/proc/self/status').read_text(), re.M).group(1))
    if tracer and b'proot' in Path(f'/proc/{tracer}/cmdline').read_bytes():
        raise SystemExit('BLOCKED: PRoot initdb repeatedly interrupted the host before SQL. Use a stable native PostgreSQL 17+ environment; no cluster created.')
except (OSError, AttributeError):
    pass
directory = Path(tempfile.mkdtemp(prefix='paxi-streak-regression-', dir=os.environ.get('PAXI_PG_TMPDIR', '/tmp/opencode')))
cluster = directory / 'cluster'
socket = directory / 'socket'
cluster.mkdir(mode=0o700)  # Fresh empty directory only; avoid initdb mkdir-p across bind mounts.
socket.mkdir(mode=0o700)
prefix = []
if os.geteuid() == 0:
    try:
        account = pwd.getpwnam('postgres')
    except KeyError:
        account = pwd.getpwnam('nobody')
    for path in (directory, cluster, socket):
        os.chown(path, account.pw_uid, account.pw_gid)
    prefix = ['runuser', '-u', account.pw_name, '--']
environment = {k: v for k, v in os.environ.items() if not k.startswith('PG')}
environment['LC_ALL'] = 'C'
log = directory / 'runner.log'
run_ids = itertools.count(1)
print(f'NEW disposable cluster: {directory}; diagnostic log: {log}', flush=True)


def kill_owned_process_tree(pid):
    # Do not use killpg: translated process groups in nested/proot environments
    # may include the harness. Signal only this exact subprocess and descendants.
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


def run(arguments, sql=None, timeout=30, check=True):
    # File-backed output preserves the last bootstrap stage across host restarts.
    # No SQL values or external credentials enter these local synthetic fixtures.
    command_id = next(run_ids)
    with (directory / f'command-{command_id}.stdout.log').open('w+') as output, (directory / f'command-{command_id}.stderr.log').open('w+') as errors, log.open('a') as diagnostic:
        diagnostic.write(f'\nSTART {time.monotonic():.3f} {arguments!r}\n')
        diagnostic.flush()
        process = subprocess.Popen(arguments, stdin=subprocess.PIPE, stdout=output,
                                   stderr=errors, text=True, start_new_session=True,
                                   env=environment, cwd=directory)
        # Named output files survive an interrupted Python/harness process.
        try:
            process.communicate(sql, timeout=timeout)
        except subprocess.TimeoutExpired:
            kill_owned_process_tree(process.pid)
            process.wait(timeout=5)
            output.seek(0); errors.seek(0)
            stdout, stderr = output.read(), errors.read()
            diagnostic.write(stdout + stderr + '\nTIMEOUT\n')
            raise subprocess.TimeoutExpired(arguments, timeout, stdout, stderr)
        output.seek(0); errors.seek(0)
        stdout, stderr = output.read(), errors.read()
        diagnostic.write(stdout + stderr + f'\nEXIT {process.returncode}\n')
    result = subprocess.CompletedProcess(arguments, process.returncode, stdout, stderr)
    if check:
        result.check_returncode()
    return result


def uid(number):
    return f'00000000-0000-4000-8000-{number:012x}'


def query(sql, check=True):
    return run(psql, 'set statement_timeout=15000; set lock_timeout=10000; ' + sql, check=check).stdout.strip()


def parallel(statements):
    with concurrent.futures.ThreadPoolExecutor(max_workers=len(statements)) as pool:
        return list(pool.map(query, statements))


def race_assert(sql):
    query(f'select public.test_assert(({sql}),\'multi-connection race invariant\')')


started = False
passed = False
try:
    print('Initializing fresh, socket-only streak SQL fixture (bounded 20 seconds, minimal memory settings).', flush=True)
    run(prefix + [str(BIN / 'initdb'), '-D', str(cluster), '-U', 'postgres', '-A', 'trust', '--no-locale', '--no-sync',
                  '--debug', '--wal-segsize=1', '-c', 'shared_buffers=1MB', '-c', 'max_connections=8',
                  '-c', 'shared_memory_type=mmap', '-c', 'huge_pages=off', '-c', 'fsync=off',
                  '-c', 'dynamic_shared_memory_type=mmap', '-c', 'max_worker_processes=0',
                  '-c', 'max_wal_senders=0', '-c', 'autovacuum=off', '-c', 'jit=off'], timeout=20)
    print('PASS: initdb; starting private server.', flush=True)
    options = f'-c listen_addresses= -c unix_socket_directories={socket} -c unix_socket_permissions=0700 -c fsync=off -c max_parallel_workers=0'
    started = True
    run(prefix + [str(BIN / 'pg_ctl'), '-D', str(cluster), '-l', str(directory / 'postgres.log'), '-o', options, '-t', '10', '-w', 'start'])
    psql = [str(BIN / 'psql'), '-X', '-h', str(socket), '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-qAt']
    fixture = (ROOT / 'tests/streak-recovery/fixture.sql').read_text()
    latest = (ROOT / 'supabase/migrations/20261104000000_admin_streak_restore.sql').read_text()
    notice = (ROOT / 'supabase/migrations/20261104001000_streak_restore_notice.sql').read_text()
    if CHECKIN_BASELINE == 'reviewed_live':
        body = (ROOT / 'tests/migration-review/live-checkin-body.sql').read_text()
        latest, replaced = re.subn(
            r'(create or replace function public\.perform_checkin\([\s\S]*?as \$\$)[\s\S]*?(\$\$;)',
            lambda m: m[1] + '\n' + body + m[2], latest, count=1)
        if replaced != 1:
            raise RuntimeError('Expected exactly one synthetic check-in body replacement.')
    normal_source = (ROOT / 'supabase/migrations/20261004010000_atomic_tasks_and_pooled_monetag.sql').read_text()
    normal = re.search(r'create or replace function public\.complete_monetag_reward_session\([\s\S]+?\n\$\$;', normal_source)
    if not normal:
        raise RuntimeError('Inspected ordinary ad function not found; do not substitute a stub.')
    repair = (ROOT / 'supabase/repairs/streak_recovery_verified_ads.sql').read_text()
    query(fixture + normal_source[normal.start():] + latest + notice)
    query('''create role recovery_unexpected nologin;
      create role recovery_inheritor nologin inherit;
      grant recovery_unexpected to recovery_inheritor;
      alter default privileges grant execute on functions to recovery_unexpected with grant option;
      alter default privileges grant select on tables to recovery_unexpected with grant option;''')
    query("""create table public.test_original_functions as
      select 'normal_ad' name,pg_get_functiondef('public.complete_monetag_reward_session(uuid,text,text,text,jsonb)'::regprocedure) definition
      union all select 'checkin',pg_get_functiondef('public.perform_checkin(uuid,text)'::regprocedure)
      union all select 'manual_restore',pg_get_functiondef('public.admin_restore_user_streak(uuid,uuid,integer,text)'::regprocedure)
      union all select 'notice',pg_get_functiondef('public.get_my_streak_restore_notice()'::regprocedure);
      insert into public.admin_users(id,is_active) values(public.test_uuid(301),true);
      insert into public.admin_streak_restores(id,user_id,restored_streak_count,effective_date,reason,created_by)
        values(public.test_uuid(300),public.test_uuid(30),12,(clock_timestamp() at time zone 'UTC')::date-1,'synthetic historical audit',public.test_uuid(301));
      insert into public.audit_logs(action,entity_id) values('checkins.streak_restore',public.test_uuid(300));""")
    refused = run(psql, repair, check=False)
    assert refused.returncode != 0 and 'Explicit coordinated recovery cutover approval required' in refused.stderr
    race_assert("select to_regclass('public.streak_recovery_attempts') is null")
    if repair.count('\nbegin;\n') != 1:
        raise RuntimeError('Unexpected recovery transaction envelope.')
    approved = repair.replace('\nbegin;\n', "\nbegin;\nset local paxi.approve_streak_recovery_cutover = 'reviewed-v1';\n", 1)
    query('grant service_role to authenticated;')
    inherited = run(psql, approved, check=False)
    assert inherited.returncode != 0 and 'Unexpected effective recovery table privilege' in inherited.stderr
    race_assert("select to_regclass('public.streak_recovery_attempts') is null")
    for name, signature in [('checkin','public.perform_checkin(uuid,text)'),
                            ('manual_restore','public.admin_restore_user_streak(uuid,uuid,integer,text)'),
                            ('notice','public.get_my_streak_restore_notice()')]:
        race_assert(f"select pg_get_functiondef('{signature}'::regprocedure)=definition from public.test_original_functions where name='{name}'")
    query('revoke service_role from authenticated;')
    query(approved)
    for role in ('recovery_unexpected','recovery_inheritor'):
        for table in ('streak_recovery_attempts','streak_recovery_ads','streak_recovery_restores'):
            race_assert(f"select not has_table_privilege('{role}','public.{table}','SELECT,INSERT,UPDATE,DELETE')")
        for signature in ('streak_recovery_action(uuid,text,uuid,uuid)',
                          'qualify_streak_recovery_ad(uuid,text,text,text,text,text)',
                          'process_monetag_postback(uuid,text,text,text,jsonb,boolean)'):
            race_assert(f"select not has_function_privilege('{role}','public.{signature}','EXECUTE')")
    print(f'PASS: synthetic schema, {CHECKIN_BASELINE} check-in baseline, explicit cutover guard and exact repair applied.', flush=True)
    query((ROOT / 'tests/streak-recovery/assertions.sql').read_text())
    print('PASS: exact forward SQL, real 0/1/2/3-ad validation, ownership/replay/cancel/failure/expiry/ACL/check-in assertions.', flush=True)

    u = uid(20)
    starts = parallel([f"set role service_role; select public.streak_recovery_action('{u}','start',null,'{uid(100)}')->>'attemptId'" for _ in range(4)])
    assert len(set(starts)) == 1, starts
    a = starts[0]
    ads = parallel([f"set role service_role; select public.streak_recovery_action('{u}','start_ad','{a}','{uid(101)}')->'ad'->>'trackingId'" for _ in range(4)])
    assert len(set(ads)) == 1, ads
    d = ads[0]
    parallel([f"set role service_role; select public.test_callback('{d}')" for _ in range(4)])
    query(f"set role service_role; select public.test_prepare('{u}','{uid(100)}')")
    parallel([f"set role service_role; select public.streak_recovery_action('{u}','complete','{a}')" for _ in range(4)])
    race_assert(f"select count(*)=1 from public.streak_recovery_restores where user_id='{u}'")
    race_assert(f"select count(*)=3 from public.streak_recovery_ads where attempt_id='{a}' and status='consumed'")
    print('PASS: 4 independent connections race start/launch/callback/complete, one restore and three consumed ads.', flush=True)

    # Seed historical COMPLETED attempts only for calendar cap testing; actual
    # new completion uses three real verifier calls. No synthetic real money.
    u = uid(21)
    query(f"""insert into public.streak_recovery_attempts(user_id,request_id,source_checkin_id,streak_count,effective_date,status,created_at,expires_at,completed_at)
      select '{u}',gen_random_uuid(),id,8,checkin_date-10-n,'cancelled',clock_timestamp(),clock_timestamp()+interval '1 minute',null
      from public.user_checkins cross join generate_series(1,4) n where user_id='{u}';
      -- Different synthetic source IDs are needed for historical uniqueness.
      insert into public.user_checkins(user_id,checkin_date,streak_count)
      select '{u}',(clock_timestamp() at time zone 'UTC')::date-20-n,8 from generate_series(1,4) n;
      with attempts as (select id,row_number() over(order by id) n from public.streak_recovery_attempts where user_id='{u}'),
      sources as (select id,row_number() over(order by checkin_date) n from public.user_checkins where user_id='{u}' and checkin_date<(clock_timestamp() at time zone 'UTC')::date-10)
      update public.streak_recovery_attempts a set source_checkin_id=s.id,status='completed',completed_at=(date_trunc('month',clock_timestamp() at time zone 'UTC') at time zone 'UTC')+interval '1 second'
      from attempts x join sources s on s.n=x.n where a.id=x.id;""")
    query(f"select public.test_reject($q$select public.streak_recovery_action('{u}','start',null,'{uid(110)}')$q$,'monthly_limit_reached')")
    # Prior UTC month does not count, regardless of session timezone.
    query(f"update public.streak_recovery_attempts set completed_at=(date_trunc('month',clock_timestamp() at time zone 'UTC') at time zone 'UTC')-interval '1 second' where user_id='{u}';")
    result = query(f"set timezone='America/Los_Angeles'; set role service_role; select public.streak_recovery_action('{u}','status')->>'monthlyUsed'")
    assert result == '0', result
    a = query(f"set role service_role; select public.test_prepare('{u}','{uid(111)}')")
    # Bring three historical successes into this UTC month, leaving one slot.
    query(f"update public.streak_recovery_attempts set completed_at=clock_timestamp() where id in(select id from public.streak_recovery_attempts where user_id='{u}' and status='completed' limit 3)")
    parallel([f"set role service_role; select public.streak_recovery_action('{u}','complete','{a}')" for _ in range(4)])
    race_assert(f"select count(*)=4 from public.streak_recovery_attempts where user_id='{u}' and status='completed' and completed_at >= (date_trunc('month',clock_timestamp() at time zone 'UTC') at time zone 'UTC')")
    print('PASS: UTC calendar-month reset/cap and concurrent fourth completion; not a rolling-month or local-time count.', flush=True)

    # Check-in and recovery use the same user lock. These two independent
    # connections may win in either order; the loser must never double-credit.
    u = uid(22)
    a = query(f"set role service_role; select public.test_prepare('{u}','{uid(120)}')")
    statements = [f"set role service_role; select public.streak_recovery_action('{u}','complete','{a}')",
                  f"set role service_role; select (public.perform_checkin('{u}','race-checkin')).id"]
    with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
        futures = [pool.submit(query, s) for s in statements]
        for index, future in enumerate(futures):
            try:
                future.result()
            except subprocess.CalledProcessError as error:
                if index != 0 or 'streak_not_eligible' not in error.stderr:
                    raise
    race_assert(f"select count(*)=1 from public.user_checkins where user_id='{u}' and checkin_date=(clock_timestamp() at time zone 'UTC')::date")
    race_assert(f"select count(*)=1 from public.test_economics where kind='wallet' and user_id='{u}'")
    print('PASS: concurrent check-in/recovery leaves exactly one check-in credit call.', flush=True)
    passed = True
except (subprocess.CalledProcessError, subprocess.TimeoutExpired) as error:
    print(error.stdout or '', flush=True)
    print(error.stderr or '', flush=True)
    raise SystemExit('FAIL or bounded environment timeout: no completed database proof for this run.')
finally:
    stopped = not started
    if started:
        stopped = run(prefix + [str(BIN / 'pg_ctl'), '-D', str(cluster), '-m', 'immediate', '-t', '10', '-w', 'stop'], check=False).returncode == 0
    if passed and stopped:
        shutil.rmtree(directory)  # Only the directory created by this process.
    else:
        print(f'Not retried. Retained private diagnostics: {directory}; server stopped={stopped}.', flush=True)
