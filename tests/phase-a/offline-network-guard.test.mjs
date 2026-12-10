import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

test('offline verification guard blocks Node network APIs before any socket or DNS lookup', () => {
  const guard = fileURLToPath(new URL('../../scripts/offline-network-guard.cjs', import.meta.url));
  const result = spawnSync(process.execPath, ['--require', guard, '--input-type=module', '-e', `
    import assert from 'node:assert/strict';
    import http, { request } from 'node:http';
    import https from 'node:https';
    import http2 from 'node:http2';
    import net from 'node:net';
    import tls from 'node:tls';
    import dns from 'node:dns';
    import dgram from 'node:dgram';
    assert.equal(globalThis[Symbol.for('paxi.offline-network-guard')], true);
    const blocked = { code: 'OFFLINE_NETWORK_BLOCKED' };
    for (const attempt of [
      () => fetch('https://offline.invalid'),
      () => request('https://offline.invalid'),
      () => http.get('http://127.0.0.1:54321'),
      () => https.get('https://offline.invalid'),
      () => http2.connect('https://offline.invalid'),
      () => net.connect(54321, '127.0.0.1'),
      () => new net.Socket().connect({ port: 54321, host: '127.0.0.1' }),
      () => tls.connect(443, 'offline.invalid'),
      () => dns.lookup('offline.invalid', () => {}),
      () => dns.promises.resolve('offline.invalid'),
      () => new dns.Resolver().resolve4('offline.invalid', () => {}),
      () => new dns.promises.Resolver().resolve4('offline.invalid'),
      () => new WebSocket('wss://offline.invalid'),
    ]) assert.throws(attempt, blocked);
    const udp = dgram.createSocket('udp4');
    assert.throws(() => udp.send('synthetic', 54321, '127.0.0.1'), blocked);
    assert.throws(() => udp.connect(54321, '127.0.0.1'), blocked);
    udp.close();
  `], { encoding: 'utf8', env: { ...process.env, NODE_OPTIONS: '' }, timeout: 15_000 });
  assert.equal(result.error, undefined);
  assert.equal(result.status, 0, result.stderr);
});
