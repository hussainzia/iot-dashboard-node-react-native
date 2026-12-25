// Express REST API + WebSocket live updates.
import http from 'node:http';
import net from 'node:net';
import { createHash, timingSafeEqual } from 'node:crypto';
import express from 'express';
import { WebSocketServer } from 'ws';
import { DeviceStore } from './store.js';
import { Metrics } from './metrics.js';

// Compare keys in constant time so the key can't be guessed from response timing.
export function keyMatches(given, expected) {
  if (!expected) return true;
  if (typeof given !== 'string') return false;
  const a = createHash('sha256').update(given).digest();
  const b = createHash('sha256').update(expected).digest();
  return timingSafeEqual(a, b);
}

const hostOf = (text) => { try { return new URL(text).hostname; } catch { return null; } };

// Browsers send an Origin header that says which web page made the request. Only trusted pages may use
// this server, otherwise any website open on the same network could drive the robot.
// Trusted: this computer, a page on the same local host as the server (the Expo web build), and
// anything listed in ALLOWED_ORIGINS. Apps and devices that are not browsers send no Origin.
export function originAllowed(origin, host, extra = []) {
  if (origin === undefined) return true;
  if (extra.includes(origin)) return true;
  const from = hostOf(origin);
  if (!from) return false;
  if (from === 'localhost' || from === '127.0.0.1' || from === '[::1]') return true;
  // Only IP addresses and .local names: a public name could be pointed at this server (DNS rebinding).
  const local = net.isIP(from.replace(/^\[|\]$/g, '')) !== 0 || from.endsWith('.local');
  return local && from === hostOf(`http://${host}`);
}

const envOrigins = () => (process.env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);

export function createServer({ apiKey = process.env.API_KEY || '', allowedOrigins = envOrigins(), store = new DeviceStore(), metrics = new Metrics() } = {}) {
  const app = express();
  app.disable('x-powered-by');

  // Count every request and time it, labelled by route pattern (not raw URL, so ids don't explode the label set).
  app.use((req, res, next) => {
    const start = process.hrtime.bigint();
    res.on('finish', () => {
      const route = req.route ? (req.baseUrl || '') + req.route.path : 'unmatched';
      metrics.observeRequest(req.method, route, res.statusCode, Number(process.hrtime.bigint() - start) / 1e9);
    });
    next();
  });
  // Check the origin before reading the body.
  app.use((req, res, next) => {
    res.vary('Origin');
    const origin = req.get('origin');
    if (!originAllowed(origin, req.get('host'), allowedOrigins)) {
      metrics.inc('iot_origin_rejections_total', 'Requests rejected because they came from an untrusted web page.');
      return res.status(403).json({ error: 'this web page is not allowed; add its address to ALLOWED_ORIGINS' });
    }
    if (origin) res.set('Access-Control-Allow-Origin', origin);
    res.set('Access-Control-Allow-Headers', 'Content-Type, X-API-Key');
    res.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    if (req.method === 'OPTIONS') return res.sendStatus(204);
    next();
  });
  app.use(express.json({ limit: '16kb' }));

  // Optional shared key: devices and the app send it in the X-API-Key header.
  // Accepts "X-API-Key: <key>" or "Authorization: Bearer <key>" (what Prometheus sends).
  const auth = (req, res, next) => {
    const bearer = (req.get('authorization') || '').replace(/^Bearer\s+/i, '');
    if (keyMatches(req.get('x-api-key') || bearer, apiKey)) return next();
    metrics.inc('iot_auth_failures_total', 'Requests rejected for a missing or wrong API key.');
    res.status(401).json({ error: 'missing or wrong X-API-Key' });
  };

  const idOk = (id) => /^[a-zA-Z0-9_-]{1,40}$/.test(id);
  app.param('id', (req, res, next, id) => (idOk(id) ? next() : res.status(400).json({ error: 'invalid device id' })));

  app.get('/api/health', (req, res) => res.json({ ok: true, devices: store.devices.size, uptime: process.uptime() }));

  app.get('/api/metrics', auth, (req, res) => res.type('text/plain; version=0.0.4').send(metrics.render()));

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
  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 64 * 1024 });

  const online = () => store.list().filter((d) => d.online).length;
  metrics.gauge('iot_devices', 'Devices known to the server.', () => store.devices.size);
  metrics.gauge('iot_devices_online', 'Devices that reported in the last 10 s.', online);
  metrics.gauge('iot_websocket_clients', 'Connected app clients.', () => wss.clients.size);
  metrics.gauge('iot_process_uptime_seconds', 'Server uptime.', () => process.uptime());
  metrics.gauge('iot_process_resident_memory_bytes', 'Memory used by the server.', () => process.memoryUsage().rss);

  wss.on('connection', (ws, req) => {
    if (!originAllowed(req.headers.origin, req.headers.host, allowedOrigins)) return ws.close(4003, 'origin not allowed');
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

  return { app, server, wss, store, metrics };
}
