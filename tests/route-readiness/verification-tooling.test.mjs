import assert from 'node:assert/strict';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import test from 'node:test';

// These exercise the REAL verification wrapper in a throwaway SYNTHETIC repo.
// git/npm are inert local shims, not installs or real checks/builds. Their tiny
// command counter proves recovery does not re-execute completed commands.
function fixture(t) {
  const root = mkdtempSync('/tmp/opencode/paxi-screenreview-verifier-fixture-');
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const bin = path.join(root, 'synthetic-bin');
  const logs = path.join(root, 'synthetic-evidence');
  mkdirSync(bin);
  writeFileSync(path.join(bin, 'package.json'), '{"type":"commonjs"}\n');
  mkdirSync(path.join(root, 'scripts'));
  mkdirSync(path.join(root, 'client/src'), { recursive: true });
  for (const filename of ['verify-phase-a.mjs', 'offline-network-guard.cjs']) copyFileSync(new URL(`../../scripts/${filename}`, import.meta.url), path.join(root, 'scripts', filename));
  writeFileSync(path.join(root, 'package.json'), '{"name":"SYNTHETIC-verifier-fixture","type":"module"}\n');
  writeFileSync(path.join(root, 'client/src/fixture.ts'), 'export const fixture = "synthetic-only";\n');
  writeFileSync(path.join(root, 'README.md'), 'SYNTHETIC documentation\n');
  const shebang = `#!${process.execPath}\n`;
  writeFileSync(path.join(bin, 'git'), shebang + `
    const args = process.argv.slice(2);
    if (args[0] === 'ls-files') process.stdout.write(['package.json','scripts/verify-phase-a.mjs','scripts/offline-network-guard.cjs','client/src/fixture.ts','README.md'].join('\\0')+'\\0');
    else if (args[0] === 'rev-parse') process.stdout.write('0000000000000000000000000000000000000000\\n');
    else if (args[0] === 'status') process.stdout.write('## SYNTHETIC-verifier-fixture\\n');
    else process.exit(91);
  `, { mode: 0o700 });
  writeFileSync(path.join(bin, 'npm'), shebang + `
    const fs = require('node:fs');
    const count = '.synthetic-command-count';
    fs.writeFileSync(count, String(Number(fs.existsSync(count) ? fs.readFileSync(count, 'utf8') : 0) + 1));
    if (process.argv[3] === 'build') {
      fs.mkdirSync('dist/public', { recursive: true });
      fs.writeFileSync('dist/public/index.html', '<p>SYNTHETIC build fixture, not the PAXI application</p>');
    }
    console.log('SYNTHETIC wrapper fixture command only; not app check/build acceptance');
    process.exit(fs.existsSync('.synthetic-force-failure') ? 7 : 0);
  `, { mode: 0o700 });
  const run = (...args) => spawnSync(process.execPath, [path.join(root, 'scripts/verify-phase-a.mjs'), '--prefix=screenreview-synthetic', `--logs-dir=${logs}`, ...args], {
    cwd: root, encoding: 'utf8', timeout: 30_000,
    env: { PATH: `${bin}${path.delimiter}${process.env.PATH}`, NODE_OPTIONS: `--require=${path.join(root, 'scripts/offline-network-guard.cjs')}` },
  });
  return { root, logs, run, count: () => Number(readFileSync(path.join(root, '.synthetic-command-count'), 'utf8')) };
}

test('wrapper recovers same-input successful synthetic check without replay, preserving original result', t => {
  const f = fixture(t);
  assert.equal(f.run('--only=check', '--owners-settled').status, 0);
  const resultPath = path.join(f.logs, 'screenreview-synthetic-check-result.json');
  const original = readFileSync(resultPath, 'utf8');
  assert.equal(f.run('--only=check', '--resume', '--owners-settled').status, 0);
  assert.equal(f.count(), 1);
  assert.equal(readFileSync(resultPath, 'utf8'), original);
  const recovered = JSON.parse(readFileSync(path.join(f.logs, 'screenreview-synthetic-recovered-results.json'), 'utf8'));
  assert.equal(recovered[0].recoveredWithoutRerun, true);
});

test('wrapper refuses changed-input recovery or silent overwrite without running another synthetic command', t => {
  const f = fixture(t);
  assert.equal(f.run('--only=check').status, 0);
  assert.notEqual(f.run('--only=check').status, 0);
  writeFileSync(path.join(f.root, 'client/src/fixture.ts'), 'export const fixture = "changed-synthetic-input";\n');
  const changed = f.run('--only=check', '--resume');
  assert.notEqual(changed.status, 0);
  assert.match(changed.stderr, /Changed or previously drifting check inputs/);
  assert.equal(f.count(), 1);
});

test('wrapper distinguishes documentation-only recovery deltas from synthetic check inputs', t => {
  const f = fixture(t);
  assert.equal(f.run('--only=check', '--owners-settled').status, 0);
  writeFileSync(path.join(f.root, 'README.md'), 'Changed SYNTHETIC documentation, not source\n');
  assert.equal(f.run('--only=check', '--resume', '--owners-settled').status, 0);
  assert.equal(f.count(), 1);
  const recovered = JSON.parse(readFileSync(path.join(f.logs, 'screenreview-synthetic-recovered-results.json'), 'utf8'));
  assert.deepEqual(recovered[0].recoveryChangedFiles, ['README.md']);
});

test('wrapper retains failed synthetic command and refuses to call it recovered success', t => {
  const f = fixture(t);
  writeFileSync(path.join(f.root, '.synthetic-force-failure'), 'synthetic-only\n');
  assert.equal(f.run('--only=check,build').status, 1);
  assert.equal(f.count(), 1, 'A failed prerequisite must prevent a later build');
  const resultPath = path.join(f.logs, 'screenreview-synthetic-check-result.json');
  const original = readFileSync(resultPath, 'utf8');
  assert.equal(JSON.parse(original).exitCode, 7);
  assert.equal(existsSync(path.join(f.logs, 'screenreview-synthetic-build-start.json')), false);
  assert.notEqual(f.run('--only=check', '--resume').status, 0);
  assert.equal(f.count(), 1);
  assert.equal(readFileSync(resultPath, 'utf8'), original);
});

test('wrapper refuses recovery after synthetic build artifact tampering without rebuilding', t => {
  const f = fixture(t);
  assert.equal(f.run('--only=build', '--owners-settled').status, 0);
  writeFileSync(path.join(f.root, 'dist/public/index.html'), 'changed synthetic artifact\n');
  const changed = f.run('--only=build', '--resume');
  assert.notEqual(changed.status, 0);
  assert.match(changed.stderr, /Build artifacts differ/);
  assert.equal(f.count(), 1);
});
