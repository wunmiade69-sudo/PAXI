#!/usr/bin/env node
// Offline, non-production verification for PAXI Phase A.
// Uses installed tooling only, synthetic public env, bounded workers and the
// opt-in network guard. No secrets, live backend, deployment or DB access.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const guard = path.join(root, 'scripts', 'offline-network-guard.cjs');
const options = Object.fromEntries(process.argv.slice(2).map((argument) => {
  const [key, ...value] = argument.replace(/^--/, '').split('=');
  return [key, value.join('=')];
}));
for (const key of Object.keys(options)) {
  if (!['only', 'prefix', 'logs-dir', 'test-file', 'resume', 'owners-settled'].includes(key)) throw new Error(`Unknown option: ${key}`);
}
const prefix = options.prefix || 'round2';
if (!/^[a-zA-Z0-9_-]+$/.test(prefix)) throw new Error('Unsafe log prefix');
const logs = path.resolve(options['logs-dir'] || path.join(root, '..', 'verify-logs'));
mkdirSync(logs, { recursive: true });
const save = (name, value) => {
  const destination = path.join(logs, `${prefix}-${name}`);
  writeFileSync(destination, typeof value === 'string' ? value : `${JSON.stringify(value, null, 2)}\n`);
  return destination;
};
const hash = (file) => createHash('sha256').update(readFileSync(file)).digest('hex');
const git = (args) => {
  const result = spawnSync('git', args, { cwd: root, encoding: 'utf8' });
  if (result.status !== 0) throw new Error('Unable to capture Git state');
  return result.stdout;
};
const snapshot = () => {
  const files = [...new Set(git(['ls-files', '--cached', '--others', '--exclude-standard', '-z']).split('\0').filter(Boolean))].sort();
  return {
    atUtc: new Date().toISOString(),
    head: git(['rev-parse', 'HEAD']).trim(),
    status: git(['status', '--short', '--branch']),
    files: Object.fromEntries(files.map((file) => [file, existsSync(path.join(root, file)) ? hash(path.join(root, file)) : null])),
  };
};
const walk = (directory) => existsSync(directory) ? readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
  const file = path.join(directory, entry.name);
  return entry.isDirectory() ? walk(file) : [file];
}).sort() : [];
const relative = (file) => path.relative(root, file).split(path.sep).join('/');
const changed = (before, after) => [...new Set([...Object.keys(before), ...Object.keys(after)])].sort().filter(file => before[file] !== after[file]);
// Preserve complete worktree provenance while distinguishing documentation
// concurrency from actual command inputs. A Node suite inspects this QA report.
const isRelevant = (name, file) => {
  if (name === 'node' || name === 'ai-vitest' || name === 'ai-edge') return !file.endsWith('.md') || file === 'qa/PAXI_Launch_Readiness_Review.md';
  return /^(?:client|server|shared|patches)\//.test(file)
    || /^(?:package\.json|pnpm-lock\.yaml|package-lock\.json|tsconfig[^/]*\.json|vite\.config\.ts|vitest\.config\.[cm]?[jt]s|postcss\.config\.[cm]?[jt]s|\.npmrc)$/.test(file)
    || ['scripts/verify-phase-a.mjs', 'scripts/offline-network-guard.cjs'].includes(file);
};
const inputs = (name, state) => Object.fromEntries(Object.entries(state.files).filter(([file]) => isRelevant(name, file)));
const digest = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const secretValues = Object.entries(process.env)
  .filter(([key, value]) => /(?:SECRET|TOKEN|PASSWORD|PRIVATE_KEY|SERVICE_ROLE|ANON_KEY|API_KEY)/i.test(key) && value?.length >= 8)
  .map(([, value]) => value);
const sanitize = (value) => {
  let text = value || '';
  for (const secret of secretValues) text = text.split(secret).join('[REDACTED]');
  return text.replace(/\u001b\[[0-9;]*m/g, '')
    .replace(/\b\d{8,12}:[A-Za-z0-9_-]{35}\b/g, '[REDACTED_TELEGRAM_TOKEN]')
    .replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g, '[REDACTED_JWT]')
    .replace(/\bsb_(?:secret|publishable)_[A-Za-z0-9_-]+\b/g, '[REDACTED_SUPABASE_KEY]');
};

// Do not inherit credentials, preload hooks or production-target variables.
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) =>
  ['PATH', 'HOME', 'TMPDIR', 'TMP', 'TEMP', 'SYSTEMROOT', 'SystemRoot', 'LANG', 'LC_ALL'].includes(key)));
Object.assign(env, {
  VITE_APP_ENV: 'development',
  VITE_SUPABASE_URL: 'https://paxi-screenreview.invalid',
  VITE_SUPABASE_ANON_KEY: 'sb_publishable_LOCAL_NONPRODUCTION_SYNTHETIC_NOT_A_SECRET',
  VITE_API_BASE_URL: 'https://paxi-screenreview.invalid/functions/v1',
  VITE_TELEGRAM_BOT_USERNAME: 'test_bot',
  NODE_OPTIONS: `--max-old-space-size=1536 --require=${guard}`,
  RAYON_NUM_THREADS: '2', UV_THREADPOOL_SIZE: '2', CI: 'true', NO_COLOR: '1',
  npm_config_offline: 'true', npm_config_update_notifier: 'false',
  npm_config_audit: 'false', npm_config_fund: 'false',
});

const definitions = {
  build: () => ['npm', ['run', 'build']],
  check: () => ['npm', ['run', 'check']],
  vitest: () => ['npm', ['run', 'test', '--', '--pool=forks', '--maxWorkers=1', '--minWorkers=1', '--no-file-parallelism', ...(options['test-file'] ? [options['test-file']] : [])]],
  'ai-vitest': () => [process.execPath, ['node_modules/vitest/vitest.mjs', 'run', '--config', 'tests/ai-review/vitest.config.ts', '--pool=forks', '--maxWorkers=1', '--minWorkers=1', '--no-file-parallelism']],
  'ai-edge': () => [process.execPath, ['node_modules/typescript/bin/tsc', '-p', 'tests/ai-review/tsconfig.edge.json']],
  node: () => {
    // TypeScript/TSX AI suites belong to their explicit Vitest config, not the
    // native Node runner. Recursion retains nested guild backend source tests.
    const files = walk(path.join(root, 'tests')).filter((file) => /\.(?:test|spec)\.(?:mjs|cjs|js)$/.test(file)).map(relative);
    if (!files.length) throw new Error('No Node suites discovered');
    save('node-inventory.json', files);
    return [process.execPath, ['--experimental-strip-types', '--experimental-vm-modules', '--test', '--test-concurrency=1', ...files]];
  },
};
const selected = options.only ? options.only.split(',') : Object.keys(definitions);
for (const name of selected) if (!Object.hasOwn(definitions, name)) throw new Error(`Unknown verification step: ${name}`);
if (options['test-file'] && (selected.length !== 1 || selected[0] !== 'vitest')) throw new Error('--test-file requires --only=vitest');
const results = [];
for (const name of selected) {
  const before = snapshot();
  const inputFiles = inputs(name, before);
  const resultPath = path.join(logs, `${prefix}-${name}-result.json`);
  if (existsSync(resultPath)) {
    if (!Object.hasOwn(options, 'resume')) throw new Error(`Existing evidence preserved: ${resultPath}; inspect it and use --resume, or choose a NEW prefix for changed inputs`);
    const prior = JSON.parse(readFileSync(resultPath, 'utf8'));
    if (prior.exitCode !== 0 || prior.error) throw new Error(`Prior ${name} was not a completed success; preserve it and use a new prefix`);
    if (!prior.inputFiles || prior.inputSha256 !== digest(inputFiles) || prior.testFile !== (options['test-file'] || null) || prior.relevantChangedFiles?.length) throw new Error(`Changed or previously drifting ${name} inputs; preserve completed evidence and choose a new prefix`);
    if (name === 'build' && (!prior.artifacts?.length || prior.artifacts.some(item => !existsSync(path.join(root, item.path)) || hash(path.join(root, item.path)) !== item.sha256))) throw new Error('Build artifacts differ; completed evidence preserved');
    const recovery = { ...prior, name, recoveredAtUtc: before.atUtc, recoveredWithoutRerun: true, recoveryChangedFiles: changed(prior.endFiles, before.files) };
    results.push(recovery);
    console.log(`[verify] Recovered completed ${name} exit 0 without rerunning; ${recovery.recoveryChangedFiles.length} worktree deltas`);
    continue;
  }
  if (existsSync(path.join(logs, `${prefix}-${name}-start.json`))) throw new Error(`Unfinished ${name} evidence exists: inspect its processes/results before resuming with a new prefix`);
  save(`${name}-start.json`, before);
  if (name === 'vitest') save('vitest-inventory.json', walk(path.join(root, 'client')).filter((file) => /\.(?:test|spec)\.[cm]?[jt]sx?$/.test(file)).map(relative));
  if (name === 'ai-vitest') save('ai-vitest-inventory.json', walk(path.join(root, 'tests/ai-review')).filter((file) => /\.(?:test|spec)\.tsx?$/.test(file)).map(relative));
  const [command, args] = definitions[name]();
  console.log(`[verify] Starting ${command} ${args.join(' ')}`);
  const started = Date.now();
  const result = spawnSync(command, args, { cwd: root, env, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024, timeout: 15 * 60 * 1000 });
  const after = snapshot();
  save(`${name}-end.json`, after);
  const changedFiles = changed(before.files, after.files);
  const relevantChangedFiles = changedFiles.filter(file => isRelevant(name, file));
  const summary = {
    command: [command, ...args], exitCode: result.status, signal: result.signal,
    error: result.error ? { code: result.error.code, message: sanitize(result.error.message) } : null,
    startedAtUtc: before.atUtc, endedAtUtc: after.atUtc, durationMs: Date.now() - started,
    changedFiles, relevantChangedFiles, documentationOnlyDrift: changedFiles.length > 0 && changedFiles.every(file => file.endsWith('.md')),
    inputSha256: digest(inputFiles), inputFiles, endFiles: after.files,
    testFile: options['test-file'] || null,
    environment: 'Explicit synthetic .invalid public target; Node TCP/UDP/DNS/HTTP/fetch blocked; no inherited credentials',
    ownersSettled: Object.hasOwn(options, 'owners-settled'),
    provisional: relevantChangedFiles.length > 0 || !Object.hasOwn(options, 'owners-settled'),
  };
  const output = sanitize(`${result.stdout || ''}\n${result.stderr || ''}`);
  summary.logPath = save(`${name}.log`, `${output}\n[verify-result] ${JSON.stringify(summary)}\n`);
  if (name === 'build' && result.status === 0) {
    summary.artifacts = walk(path.join(root, 'dist')).map((file) => ({ path: relative(file), sha256: hash(file) }));
    save('build-artifacts.json', { builtAtUtc: after.atUtc, provisional: summary.provisional, changedFiles, artifacts: summary.artifacts });
  }
  save(`${name}-result.json`, summary);
  results.push({ name, ...summary });
  console.log(output.trim().split('\n').slice(-30).join('\n'));
  console.log(`[verify] ${name}: exit ${result.status}, signal ${result.signal || 'none'}; changed files ${changedFiles.length}; ${summary.logPath}`);
  // Do not spend a competing build after a known failed prerequisite. Keep the
  // exact result for diagnosis and resume only genuinely unfinished/changed work.
  if (result.status !== 0 || result.error) break;
}
save(Object.hasOwn(options, 'resume') ? 'recovered-results.json' : 'results.json', results);
const failures = results.filter((result) => result.exitCode !== 0 || result.error).length;
console.log(`[verify] ${failures === 0 ? 'PASS' : 'FAIL'} — ${failures}/${results.length} commands failed`);
process.exitCode = failures === 0 ? 0 : 1;
