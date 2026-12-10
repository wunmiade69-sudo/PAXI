"""Run exact VIP SQL against a new, socket-only, disposable PostgreSQL cluster.

No PGHOST/PGPORT/service configuration or existing database is ever used.
Requires existing PostgreSQL server/client binaries; installs nothing.
"""

import os
from pathlib import Path
import pwd
import shutil
import subprocess
import tempfile


ROOT = Path(__file__).resolve().parents[2]
BIN = Path(os.environ.get("PAXI_PG_BIN", "/usr/lib/postgresql/17/bin"))
for executable in ("initdb", "pg_ctl", "psql"):
    if not os.access(BIN / executable, os.X_OK):
        raise SystemExit(f"Missing PostgreSQL binary: {BIN / executable}")

base = Path("/tmp/opencode") if Path("/tmp/opencode").is_dir() else Path(tempfile.gettempdir())
directory = Path(tempfile.mkdtemp(prefix="paxi-vip-regression-", dir=base))
cluster = directory / "cluster"
socket = directory / "socket"
socket.mkdir(mode=0o700)
prefix = []
if os.geteuid() == 0:
    # initdb cannot run as root; use an existing unprivileged OS account only.
    try:
        account = pwd.getpwnam("postgres")
    except KeyError:
        account = pwd.getpwnam("nobody")
    for path in (directory, socket):
        os.chown(path, account.pw_uid, account.pw_gid)
    prefix = ["runuser", "-u", account.pw_name, "--"]

environment = {key: value for key, value in os.environ.items() if not key.startswith("PG")}
environment["LC_ALL"] = "C"


def run(arguments, *, sql=None):
    return subprocess.run(
        arguments,
        input=sql,
        text=True,
        capture_output=True,
        check=True,
        timeout=90,
        env=environment,
        cwd=directory,
    )


started = False
try:
    # The cluster is throwaway and never holds real data, so durable fsync on
    # initialization adds no safety and can be very slow on emulated filesystems.
    run(prefix + [str(BIN / "initdb"), "-D", str(cluster), "-U", "postgres", "-A", "trust", "--no-locale", "--no-sync"])
    # Empty listen_addresses means no TCP listener; private Unix socket only.
    options = f"-c listen_addresses= -c unix_socket_directories={socket} -c unix_socket_permissions=0700"
    run(prefix + [str(BIN / "pg_ctl"), "-D", str(cluster), "-l", str(directory / "postgres.log"), "-o", options, "-w", "start"])
    started = True
    psql = [str(BIN / "psql"), "-X", "-h", str(socket), "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "--quiet"]
    fixture = (ROOT / "tests/database-repairs/vip-status-fixture.sql").read_text()
    original = (ROOT / "supabase/migrations/20261004000000_fix_vip_expiry_status_read.sql").read_text()
    reproduce = """
do $$
begin
  begin
    perform public.get_my_vip_status();
  exception when ambiguous_column then
    return;
  end;
  raise exception 'Original function did not reproduce SQLSTATE 42702';
end;
$$;
"""
    repair = (ROOT / "supabase/repairs/fix_vip_status_column_ambiguity.sql").read_text()
    assertions = (ROOT / "tests/database-repairs/vip-status-assertions.sql").read_text()
    run(psql, sql=fixture + original + reproduce + repair + assertions)
    print("PASS: original SQLSTATE 42702 reproduced on PostgreSQL")
    print("PASS: repaired active/expired/no-membership/null-expiry/identity/ownership/ACL cases")
    # CREATE OR REPLACE and ACL statements must also be safe to reapply.
    run(psql, sql=repair)
    print("PASS: repair reapplies without changing the function signature")
except subprocess.CalledProcessError as error:
    # Inputs are synthetic and contain no credentials or user data.
    print(error.stdout or "")
    print(error.stderr or "")
    raise SystemExit(error.returncode)
finally:
    if started:
        subprocess.run(prefix + [str(BIN / "pg_ctl"), "-D", str(cluster), "-m", "fast", "-w", "stop"],
                       env=environment, capture_output=True, text=True, timeout=45, check=True)
    # This is only the exact directory created by mkdtemp above, never a supplied path.
    shutil.rmtree(directory)
