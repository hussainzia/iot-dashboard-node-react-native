import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyMessage, chartPoints, emptyState, firstOfType, HISTORY_POINTS, normalizeServerUrl, sunOffset, timeAgo, wsUrlFor } from '../src/logic.js';

test('server URL is normalised', () => {
  assert.equal(normalizeServerUrl('192.168.1.20'), 'http://192.168.1.20:4000');
  assert.equal(normalizeServerUrl(' 192.168.1.20:5000/ '), 'http://192.168.1.20:5000');
  assert.equal(normalizeServerUrl('https://iot.example.com:443'), 'https://iot.example.com:443');
  assert.equal(normalizeServerUrl(''), '');
  assert.equal(wsUrlFor('http://10.0.0.5:4000'), 'ws://10.0.0.5:4000/ws');
  assert.equal(wsUrlFor('https://x.io:443', 'a b'), 'wss://x.io:443/ws?key=a%20b');
});

test('websocket messages update devices and history', () => {
  let s = applyMessage(emptyState, { type: 'snapshot', devices: [{ id: 'r', type: 'robot-car', name: 'Robot', online: false }] });
  assert.equal(firstOfType(s, 'robot-car').id, 'r');
  s = applyMessage(s, { type: 'telemetry', deviceId: 'r', point: { t: 1, battery: 90 } });
  assert.equal(s.devices.r.latest.battery, 90);
  assert.equal(s.devices.r.online, true);
  assert.equal(applyMessage(s, { type: 'telemetry', deviceId: 'r', point: { t: 1, battery: 90 } }), s);   // duplicate ignored
  for (let i = 2; i < HISTORY_POINTS + 50; i++) s = applyMessage(s, { type: 'telemetry', deviceId: 'r', point: { t: i } });
  assert.equal(s.history.r.length, HISTORY_POINTS);
  assert.equal(applyMessage(s, { type: 'unknown' }), s);
  assert.equal(firstOfType(s, 'solar-tracker'), null);
});

test('chart points scale into the box', () => {
  const { points, min, max } = chartPoints([0, 5, 10], 100, 50, 0);
  assert.equal(points, '0.0,50.0 50.0,25.0 100.0,0.0');
  assert.deepEqual([min, max], [0, 10]);
  assert.equal(chartPoints([3], 100, 50).points, '');
  assert.ok(chartPoints([2, 2, 2], 100, 50).points.length > 0);   // flat line does not divide by zero
});

test('helpers', () => {
  assert.equal(timeAgo(0), 'never');
  assert.equal(timeAgo(1000, 3000), 'just now');
  assert.equal(timeAgo(0 + 1, 1 + 90_000), '2 min ago');
  assert.deepEqual(sunOffset({ tl: 600, tr: 600, bl: 400, br: 400 }), { vertical: 40, horizontal: 0 });
});
