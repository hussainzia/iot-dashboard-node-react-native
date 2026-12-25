// One test per robot-safety bug that was fixed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { createServer, originAllowed } from '../src/app.js';
import { DeviceStore, ROBOT_COMMAND_TTL_MS } from '../src/store.js';
import { snapshot, restoreSnapshot } from '../src/persist.js';

const names = (cmds) => cmds.map((c) => c.command);

test('an old command never reaches a robot that reconnects', () => {
  let now = 1_000_000;
  const s = new DeviceStore({ now: () => now });
  s.addTelemetry('car', { type: 'robot-car', data: {} });
  s.addCommand('car', 'speed', { value: 90 });
  s.addCommand('car', 'mode', { value: 'avoid' });
  s.addCommand('car', 'forward');
  now += ROBOT_COMMAND_TTL_MS;
  assert.equal(s.get('car').pendingCommands, 3);            // still fresh
  now += 1;
  assert.equal(s.get('car').pendingCommands, 0);
  assert.deepEqual(s.takeCommands('car'), []);

  s.addCommand('car', 'stop');
  now += 3_600_000;
  assert.deepEqual(names(s.takeCommands('car')), ['stop']);  // stop is always safe
});

test('old commands stay dropped after a restart, and other devices keep theirs', () => {
  let now = 1_000_000;
  const a = new DeviceStore({ now: () => now });
  a.addTelemetry('car', { type: 'robot-car', data: {} });
  a.addTelemetry('sun', { type: 'solar-tracker', data: {} });
  a.addCommand('car', 'forward');
  a.addCommand('sun', 'park');
  const saved = JSON.parse(JSON.stringify(snapshot(a)));
  now += 60_000;
  const b = new DeviceStore({ now: () => now });
  restoreSnapshot(b, saved);
  assert.deepEqual(b.takeCommands('car'), []);
  assert.deepEqual(names(b.takeCommands('sun')), ['park']);
});

test('originAllowed', () => {
  const host = '192.168.1.20:4000';
  assert.equal(originAllowed(undefined, host), true);                          // app on a phone, devices, curl
  assert.equal(originAllowed('http://localhost:8081', host), true);
  assert.equal(originAllowed('http://192.168.1.20:8081', host), true);         // Expo web build
  assert.equal(originAllowed('http://192.168.1.99', host), false);
  assert.equal(originAllowed('https://evil.example', host), false);
  assert.equal(originAllowed('null', host), false);
  assert.equal(originAllowed('http://evil.example:4000', 'evil.example:4000'), false);   // DNS rebinding
  assert.equal(originAllowed('http://localhost.evil.example', host), false);
  assert.equal(originAllowed('https://my.site', host, ['https://my.site']), true);
});

test('another website cannot command the robot or watch it', async () => {
  const srv = createServer({ apiKey: '', allowedOrigins: [] });
  await new Promise((r) => srv.server.listen(0, '127.0.0.1', r));
  const at = `127.0.0.1:${srv.server.address().port}`;
  const command = (origin, method = 'POST') => fetch(`http://${at}/api/devices/car/commands`, {
    method, headers: { Origin: origin, 'Content-Type': 'application/json' }, body: method === 'POST' ? '{"command":"forward"}' : undefined,
  });
  const socket = (origin) => new Promise((resolve) => {
    const ws = new WebSocket(`ws://${at}/ws`, { origin });
    ws.on('message', () => { resolve('data'); ws.terminate(); });
    ws.on('close', (code) => resolve(code));
  });
  try {
    srv.store.addTelemetry('car', { type: 'robot-car', data: {} });
    assert.equal((await command('https://evil.example', 'OPTIONS')).status, 403);
    const refused = await command('https://evil.example');
    assert.equal(refused.status, 403);
    assert.equal(refused.headers.get('access-control-allow-origin'), null);
    assert.deepEqual(srv.store.takeCommands('car'), []);
    assert.equal(await socket('https://evil.example'), 4003);

    const ok = await command('http://localhost:8081');
    assert.equal(ok.status, 201);
    assert.equal(ok.headers.get('access-control-allow-origin'), 'http://localhost:8081');
    assert.equal(await socket('http://localhost:8081'), 'data');
  } finally {
    for (const c of srv.wss.clients) c.terminate();
    srv.wss.close(); srv.server.close();
  }
});
