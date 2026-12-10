'use strict';

// Opt-in guard for local Node verification, loaded with NODE_OPTIONS=--require=….
// It blocks Node network APIs (including loopback), not arbitrary native programs
// or deliberately bypassing code. Unix-domain IPC stays available to build tools.
const { syncBuiltinESMExports } = require('node:module');

function denyNetwork() {
  const error = new Error('Network access is disabled during offline verification');
  error.code = 'OFFLINE_NETWORK_BLOCKED';
  throw error;
}

globalThis.fetch = denyNetwork;
if ('WebSocket' in globalThis) globalThis.WebSocket = denyNetwork;

for (const name of ['node:http', 'node:https']) {
  const module = require(name);
  module.request = denyNetwork;
  module.get = denyNetwork;
}
require('node:http2').connect = denyNetwork;
require('node:tls').connect = denyNetwork;

const net = require('node:net');
const socketConnect = net.Socket.prototype.connect;
net.Socket.prototype.connect = function (...args) {
  const options = Array.isArray(args[0]) ? args[0][0] : args[0];
  const isLocalPipe = typeof options === 'string' && !/^\d+$/.test(options);
  const isPathOption = options !== null && typeof options === 'object'
    && typeof options.path === 'string' && options.port === undefined;
  if (isLocalPipe || isPathOption) return socketConnect.apply(this, args);
  return denyNetwork();
};

const datagram = require('node:dgram').Socket.prototype;
datagram.connect = denyNetwork;
datagram.send = denyNetwork;

const dns = require('node:dns');
for (const target of [dns, dns.promises, dns.Resolver.prototype, dns.promises.Resolver.prototype]) {
  for (const name of Object.getOwnPropertyNames(target)) {
    if (/^(lookup|resolve|reverse)/.test(name) && typeof target[name] === 'function') {
      target[name] = denyNetwork;
    }
  }
}

syncBuiltinESMExports();
Object.defineProperty(globalThis, Symbol.for('paxi.offline-network-guard'), { value: true });
