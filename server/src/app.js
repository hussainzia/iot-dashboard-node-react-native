// Express REST API + WebSocket live updates.
import http from 'node:http';
import { createHash, timingSafeEqual } from 'node:crypto';
import express from 'express';
import { WebSocketServer } from 'ws';
import { DeviceStore } from './store.js';

// Compare keys in constant time so the key can't be guessed from response timing.
export function keyMatches(given, expected) {
  if (!expected) return true;
  if (typeof given !== 'string') return false;
  const a = createHash('sha256').update(given).digest();
  const b = createHash('sha256').update(expected).digest();
  return timingSafeEqual(a, b);
}

export function createServer({ apiKey = process.env.API_KEY || '', store = new DeviceStore() } = {}) {
  const app = express();
  app.use(express.json({ limit: '16kb' }));

  // Allow the Expo web build / other origins during development.
  app.use((req, res, next) => {
    res.set('Access-Control-Allow-Origin', '*');
    res.set('Access-Control-Allow-Headers', 'Content-Type, X-API-Key');
    res.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    if (req.method === 'OPTIONS') return res.sendStatus(204);
    next();
  });

  // Optional shared key: devices and the app send it in the X-API-Key header.
  const auth = (req, res, next) => {
    if (keyMatches(req.get('x-api-key'), apiKey)) return next();
    res.status(401).json({ error: 'missing or wrong X-API-Key' });
  };

  const idOk = (id) => /^[a-zA-Z0-9_-]{1,40}$/.test(id);
  app.param('id', (req, res, next, id) => (idOk(id) ? next() : res.status(400).json({ error: 'invalid device id' })));

  app.get('/api/health', (req, res) => res.json({ ok: true, devices: store.devices.size, uptime: process.uptime() }));

  app.get('/api/devices', auth, (req, res) => res.json(store.list()));

  app.get('/api/devices/:id', auth, (req, res) => {
    const d = store.get(req.params.id);
    return d ? res.json(d) : res.status(404).json({ error: 'unknown device' });
  });

  app.get('/api/devices/:id/telemetry', auth, (req, res) => {
    const h = store.history(req.params.id, req.query.limit);
    return h ? res.json(h) : res.status(404).json({ error: 'unknown device' });
  });

  // Devices push readings here.
  app.post('/api/devices/:id/telemetry', auth, (req, res) => {
    try {
      const point = store.addTelemetry(req.params.id, req.body || {});
      res.status(201).json(point);
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });

  // The app sends commands here; devices collect them with GET .../commands/next.
  app.post('/api/devices/:id/commands', auth, (req, res) => {
    try {
      const { command, args } = req.body || {};
      res.status(201).json(store.addCommand(req.params.id, command, args));
    } catch (e) {
      res.status(e.status || 400).json({ error: e.message });
    }
  });

  app.get('/api/devices/:id/commands/next', auth, (req, res) => res.json(store.takeCommands(req.params.id)));

  app.use((req, res) => res.status(404).json({ error: 'not found' }));

  // ---------- WebSocket: live pushes to the app ----------
  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws, req) => {
    const key = new URL(req.url, 'http://x').searchParams.get('key');
    if (!keyMatches(key, apiKey)) return ws.close(4001, 'unauthorised');
    ws.send(JSON.stringify({ type: 'snapshot', devices: store.list() }));
  });

  const broadcast = (msg) => {
    const text = JSON.stringify(msg);
    for (const c of wss.clients) if (c.readyState === 1) c.send(text);
  };
  store.on('telemetry', (e) => broadcast({ type: 'telemetry', ...e }));
  store.on('device', (device) => broadcast({ type: 'device', device }));
  store.on('command', (e) => broadcast({ type: 'command', ...e }));

  // Tell clients when devices go offline.
  const ticker = setInterval(() => broadcast({ type: 'devices', devices: store.list() }), 5000);
  ticker.unref();
  server.on('close', () => clearInterval(ticker));

  return { app, server, wss, store };
}
