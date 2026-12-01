// Pure data logic (no React Native imports) so it can be unit-tested with `npm test`.

export const HISTORY_POINTS = 120;   // points kept per device for charts

export function normalizeServerUrl(input) {
  let url = String(input || '').trim();
  if (!url) return '';
  if (!/^https?:\/\//i.test(url)) url = `http://${url}`;
  url = url.replace(/\/+$/, '');
  // Add the default server port when only an IP or host name was typed.
  if (!/:\d+$/.test(url.replace(/^https?:\/\//i, ''))) url += ':4000';
  return url;
}

export function wsUrlFor(serverUrl, apiKey = '') {
  const base = serverUrl.replace(/^http/i, 'ws');
  return `${base}/ws${apiKey ? `?key=${encodeURIComponent(apiKey)}` : ''}`;
}

export const emptyState = { devices: {}, history: {} };

function withDevices(state, list) {
  const devices = {};
  for (const d of list) devices[d.id] = d;
  return { ...state, devices };
}

/** Apply one WebSocket message from the server to the dashboard state. */
export function applyMessage(state, msg) {
  switch (msg && msg.type) {
    case 'snapshot':
    case 'devices':
      return withDevices(state, msg.devices || []);
    case 'device':
      return { ...state, devices: { ...state.devices, [msg.device.id]: msg.device } };
    case 'telemetry': {
      const { deviceId, point } = msg;
      const prev = state.history[deviceId] || [];
      if (prev.length && prev[prev.length - 1].t === point.t) return state;   // duplicate
      const next = [...prev, point].slice(-HISTORY_POINTS);
      const dev = state.devices[deviceId];
      const devices = dev ? { ...state.devices, [deviceId]: { ...dev, latest: point, online: true, lastSeen: point.t } } : state.devices;
      return { ...state, devices, history: { ...state.history, [deviceId]: next } };
    }
    default:
      return state;
  }
}

export function setHistory(state, deviceId, points) {
  return { ...state, history: { ...state.history, [deviceId]: points.slice(-HISTORY_POINTS) } };
}

export function firstOfType(state, type) {
  return Object.values(state.devices).find((d) => d.type === type) || null;
}

export function timeAgo(ms, now = Date.now()) {
  if (!ms) return 'never';
  const s = Math.max(0, Math.round((now - ms) / 1000));
  if (s < 5) return 'just now';
  if (s < 60) return `${s} s ago`;
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  return `${Math.round(s / 3600)} h ago`;
}

/** Turn a series into SVG polyline points scaled to width x height. */
export function chartPoints(values, width, height, pad = 4) {
  const v = values.filter((x) => typeof x === 'number' && Number.isFinite(x));
  if (v.length < 2) return { points: '', min: v[0] ?? 0, max: v[0] ?? 0 };
  let min = Math.min(...v), max = Math.max(...v);
  if (max - min < 1e-9) { min -= 1; max += 1; }
  const step = (width - 2 * pad) / (v.length - 1);
  const points = v.map((y, i) => {
    const px = pad + i * step;
    const py = pad + (height - 2 * pad) * (1 - (y - min) / (max - min));
    return `${px.toFixed(1)},${py.toFixed(1)}`;
  }).join(' ');
  return { points, min, max };
}

/** Which way the sun is, from the four LDR readings (for the sensor display). */
export function sunOffset({ tl = 0, tr = 0, bl = 0, br = 0 } = {}) {
  const avg = (tl + tr + bl + br) / 4 || 1;
  return {
    vertical: Math.round(((tl + tr) - (bl + br)) * 50 / avg),     // + = toward the top sensors
    horizontal: Math.round(((tl + bl) - (tr + br)) * 50 / avg),   // + = toward the left sensors
  };
}
