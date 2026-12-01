import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { createServer } from '../src/app.js';
import { DeviceStore, HISTORY } from '../src/store.js';
import { parseTrackerLine } from '../src/parse.js';
import { solarReading, RobotSim } from '../src/simulator.js';

let srv, base;
before(async () => {
  srv = createServer({ apiKey: '' });
  await new Promise((r) => srv.server.listen(0, r));
  base = `http://127.0.0.1:${srv.server.address().port}`;
});
after(() => { for (const c of srv.wss.clients) c.terminate(); srv.wss.close(); srv.server.close(); });

const post = (path, body) => fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

test('health and empty device list', async () => {
  assert.equal((await (await fetch(`${base}/api/health`)).json()).ok, true);
  assert.deepEqual(await (await fetch(`${base}/api/devices`)).json(), []);
});

test('telemetry is stored, listed and cleaned', async () => {
  const r = await post('/api/devices/solar-tracker/telemetry', { type: 'solar-tracker', name: 'Solar', data: { voltage: 5.5, pan: 100, junk: { a: 1 }, night: false } });
  assert.equal(r.status, 201);
  const devs = await (await fetch(`${base}/api/devices`)).json();
  assert.equal(devs.length, 1);
  assert.equal(devs[0].online, true);
  assert.equal(devs[0].latest.voltage, 5.5);
  assert.equal('junk' in devs[0].latest, false);           // nested objects dropped
  const hist = await (await fetch(`${base}/api/devices/solar-tracker/telemetry?limit=5`)).json();
  assert.equal(hist.length, 1);
});

test('bad input is rejected', async () => {
  assert.equal((await post('/api/devices/x/telemetry', { data: 'nope' })).status, 400);
  assert.equal((await post('/api/devices/bad%20id/telemetry', { data: {} })).status, 400);
  assert.equal((await fetch(`${base}/api/devices/missing/telemetry`)).status, 404);
  assert.equal((await post('/api/devices/missing/commands', { command: 'stop' })).status, 404);
});

test('commands: validated per device type, queued, latest movement wins', async () => {
  await post('/api/devices/robot-car/telemetry', { type: 'robot-car', data: { state: 'stopped' } });
  assert.equal((await post('/api/devices/robot-car/commands', { command: 'fly' })).status, 400);
  assert.equal((await post('/api/devices/robot-car/commands', { command: 'forward' })).status, 201);
  assert.equal((await post('/api/devices/robot-car/commands', { command: 'speed', args: { value: 80 } })).status, 201);
  assert.equal((await post('/api/devices/robot-car/commands', { command: 'left' })).status, 201);
  const cmds = await (await fetch(`${base}/api/devices/robot-car/commands/next`)).json();
  assert.deepEqual(cmds.map((c) => c.command), ['speed', 'left']);    // "forward" replaced by "left"
  assert.deepEqual(await (await fetch(`${base}/api/devices/robot-car/commands/next`)).json(), []);
  assert.equal((await post('/api/devices/solar-tracker/commands', { command: 'park' })).status, 201);
  assert.equal((await post('/api/devices/solar-tracker/commands', { command: 'forward' })).status, 400);
});

test('websocket: snapshot then live telemetry', async () => {
  const ws = new WebSocket(`${base.replace('http', 'ws')}/ws`);
  const msgs = [];
  await new Promise((res, rej) => { ws.on('message', (m) => msgs.push(JSON.parse(m))); ws.on('open', res); ws.on('error', rej); });
  await post('/api/devices/solar-tracker/telemetry', { data: { voltage: 6.1 } });
  await new Promise((r) => setTimeout(r, 150));
  ws.close();
  assert.equal(msgs[0].type, 'snapshot');
  const t = msgs.find((m) => m.type === 'telemetry');
  assert.equal(t.deviceId, 'solar-tracker');
  assert.equal(t.point.voltage, 6.1);
});

test('api key protects REST and WebSocket', async () => {
  const s = createServer({ apiKey: 'secret' });
  await new Promise((r) => s.server.listen(0, r));
  const b = `http://127.0.0.1:${s.server.address().port}`;
  assert.equal((await fetch(`${b}/api/devices`)).status, 401);
  assert.equal((await fetch(`${b}/api/devices`, { headers: { 'X-API-Key': 'secret' } })).status, 200);
  const code = await new Promise((res) => { const ws = new WebSocket(`${b.replace('http', 'ws')}/ws?key=wrong`); ws.on('close', (c) => res(c)); });
  assert.equal(code, 4001);
  s.wss.close(); s.server.close();
});

test('store: history is capped and devices go offline', () => {
  let now = 1000;
  const st = new DeviceStore({ now: () => now });
  for (let i = 0; i < HISTORY + 50; i++) st.addTelemetry('d', { data: { i } });
  assert.equal(st.history('d', 10000).length, HISTORY);
  assert.equal(st.get('d').online, true);
  now += 11_000;
  assert.equal(st.get('d').online, false);
});

test('serial parser reads the solar tracker firmware output', () => {
  assert.deepEqual(parseTrackerLine('TL 812 TR 790 BL 640 BR 655 | pan 104 tilt 121 | panel 5.87 V'),
    { tl: 812, tr: 790, bl: 640, br: 655, pan: 104, tilt: 121, voltage: 5.87, night: false, parked: false });
  assert.equal(parseTrackerLine('TL 1 TR 1 BL 1 BR 1 | pan 90 tilt 90 | panel 4.00 V | PARKED').parked, true);
  assert.equal(parseTrackerLine('TL 12 TR 11 BL 10 BR 12 | pan 90 tilt 90 | panel 0.10 V | NIGHT').night, true);
  assert.equal(parseTrackerLine('Solar tracker ready'), null);
});

test('simulators: solar day shape and robot obeys commands', () => {
  assert.equal(solarReading(0.0, () => 0.5).night, true);
  const noon = solarReading(0.5, () => 0.5);
  assert.ok(noon.voltage > 6 && !noon.night);
  const parked = solarReading(0.5, () => 0.5, true);
  assert.ok(parked.parked && parked.pan === 90 && parked.tilt === 90 && parked.voltage < noon.voltage);
  const r = new RobotSim(() => 0.5);
  r.apply({ command: 'forward' });
  for (let i = 0; i < 20; i++) r.step(1);
  assert.equal(r.state, 'stopped');                      // safety stop near an obstacle
  assert.ok(r.distance <= 10);
  r.apply({ command: 'speed', args: { value: 150 } });
  assert.equal(r.speed, 100);
});
