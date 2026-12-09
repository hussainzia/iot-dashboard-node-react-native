// Tests for monitoring, auth, backups and the load test.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createServer, keyMatches } from '../src/app.js';
import { DeviceStore } from '../src/store.js';
import { saveSnapshot, loadSnapshot } from '../src/persist.js';
import { runLoad } from '../scripts/loadtest.js';

async function start(opts) {
  const srv = createServer(opts);
  await new Promise((r) => srv.server.listen(0, '127.0.0.1', r));
  srv.base = `http://127.0.0.1:${srv.server.address().port}`;
  srv.stop = () => { for (const c of srv.wss.clients) c.terminate(); srv.wss.close(); srv.server.close(); };
  return srv;
}

test('keyMatches', () => {
  assert.equal(keyMatches('anything', ''), true);
  assert.equal(keyMatches('abc', 'abc'), true);
  assert.equal(keyMatches('abd', 'abc'), false);
  assert.equal(keyMatches(undefined, 'abc'), false);
});

test('API key: X-API-Key and Bearer both work, wrong key is refused and counted', async () => {
  const srv = await start({ apiKey: 'k3y' });
  try {
    assert.equal((await fetch(`${srv.base}/api/devices`)).status, 401);
    assert.equal((await fetch(`${srv.base}/api/devices`, { headers: { 'X-API-Key': 'nope' } })).status, 401);
    assert.equal((await fetch(`${srv.base}/api/devices`, { headers: { 'X-API-Key': 'k3y' } })).status, 200);
    assert.equal((await fetch(`${srv.base}/api/devices`, { headers: { Authorization: 'Bearer k3y' } })).status, 200);
    assert.equal((await fetch(`${srv.base}/api/metrics`)).status, 401);
    const text = await (await fetch(`${srv.base}/api/metrics`, { headers: { Authorization: 'Bearer k3y' } })).text();
    assert.match(text, /iot_auth_failures_total 3/);
  } finally { srv.stop(); }
});

test('metrics endpoint reports requests, latency and devices', async () => {
  const srv = await start({ apiKey: '' });
  try {
    await fetch(`${srv.base}/api/devices/m1/telemetry`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ data: { v: 1 } }),
    });
    const res = await fetch(`${srv.base}/api/metrics`);
    assert.equal(res.status, 200);
    const text = await res.text();
    assert.match(text, /iot_http_requests_total\{method="POST",route="\/api\/devices\/:id\/telemetry",status="201"\} 1/);
    assert.match(text, /iot_http_request_duration_seconds_count\{method="POST",route="\/api\/devices\/:id\/telemetry"\} 1/);
    assert.match(text, /iot_devices 1/);
    assert.match(text, /iot_devices_online 1/);
    assert.equal(res.headers.get('x-powered-by'), null);
  } finally { srv.stop(); }
});

test('snapshot save/load round trip, with fallback to .bak when the file is damaged', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'iot-'));
  const file = path.join(dir, 'devices.json');
  const a = new DeviceStore();
  a.addTelemetry('car-1', { type: 'robot-car', name: 'Car', data: { speed: 3 } });
  saveSnapshot(a, file);
  a.addTelemetry('car-1', { data: { speed: 4 } });
  saveSnapshot(a, file);                       // first save becomes devices.json.bak

  const b = new DeviceStore();
  assert.equal(loadSnapshot(b, file).devices, 1);
  assert.equal(b.history('car-1').length, 2);
  assert.equal(b.get('car-1').type, 'robot-car');

  fs.writeFileSync(file, '{ broken');          // simulate a damaged file
  const c = new DeviceStore();
  const r = loadSnapshot(c, file);
  assert.equal(r.file, `${file}.bak`);
  assert.equal(c.history('car-1').length, 1);

  const d = new DeviceStore();
  assert.equal(loadSnapshot(d, path.join(dir, 'missing.json')).devices, 0);
});

test('a reading without a type does not change the device type', () => {
  const s = new DeviceStore();
  s.addTelemetry('car', { type: 'robot-car', data: {} });
  s.addTelemetry('car', { data: { speed: 1 } });
  assert.equal(s.get('car').type, 'robot-car');
  assert.throws(() => s.addCommand('car', 'self_destruct'), /not a robot-car command/);
});

test('load test runs and passes against a local server', async () => {
  const srv = await start({ apiKey: 'lt' });
  try {
    const r = await runLoad({ url: srv.base, key: 'lt', devices: 5, readers: 2, seconds: 1, maxP95Ms: 1000, log: () => {} });
    assert.ok(r.requests > 50, `only ${r.requests} requests`);
    assert.equal(r.errorRate, 0);
    assert.equal(r.passed, true);
  } finally { srv.stop(); }
});
