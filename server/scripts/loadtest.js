#!/usr/bin/env node
// Load test: many simulated devices sending telemetry while apps read the device list.
//
//   npm run loadtest                                   # against http://localhost:4000
//   node scripts/loadtest.js --url http://192.168.1.10:4000 --devices 50 --seconds 30 --key $API_KEY
//
// Exits with code 1 if the error rate or p95 latency is over the limit, so it can run in CI.

export async function runLoad({
  url = 'http://localhost:4000', key = '', devices = 20, readers = 5, seconds = 10,
  maxErrorRate = 0.01, maxP95Ms = 200, log = console.log,
} = {}) {
  const headers = { 'Content-Type': 'application/json', ...(key ? { 'X-API-Key': key } : {}) };
  const lat = [];
  let ok = 0, errors = 0;
  const stopAt = Date.now() + seconds * 1000;

  const timed = async (fn) => {
    const t0 = performance.now();
    try {
      const r = await fn();
      await r.arrayBuffer();
      if (r.ok) ok += 1; else errors += 1;
    } catch {
      errors += 1;
    }
    lat.push(performance.now() - t0);
  };

  const device = async (i) => {
    const id = `load-${i}`;
    while (Date.now() < stopAt) {
      await timed(() => fetch(`${url}/api/devices/${id}/telemetry`, {
        method: 'POST', headers,
        body: JSON.stringify({ type: 'generic', data: { v: Math.random() * 5, t: i } }),
      }));
      await timed(() => fetch(`${url}/api/devices/${id}/commands/next`, { headers }));
    }
  };
  const reader = async () => {
    while (Date.now() < stopAt) await timed(() => fetch(`${url}/api/devices`, { headers }));
  };

  const t0 = Date.now();
  await Promise.all([
    ...Array.from({ length: devices }, (_, i) => device(i)),
    ...Array.from({ length: readers }, reader),
  ]);
  const elapsed = (Date.now() - t0) / 1000;

  lat.sort((a, b) => a - b);
  const pct = (p) => (lat.length ? lat[Math.min(lat.length - 1, Math.floor((p / 100) * lat.length))] : 0);
  const total = ok + errors;
  const result = {
    requests: total,
    rps: Math.round(total / elapsed),
    errorRate: total ? errors / total : 1,
    p50: pct(50), p95: pct(95), p99: pct(99),
  };
  result.passed = total > 0 && result.errorRate <= maxErrorRate && result.p95 <= maxP95Ms;

  log(`requests ${result.requests} · ${result.rps} req/s · errors ${(result.errorRate * 100).toFixed(2)}%`);
  log(`latency  p50 ${result.p50.toFixed(1)} ms · p95 ${result.p95.toFixed(1)} ms · p99 ${result.p99.toFixed(1)} ms`);
  log(result.passed ? 'PASS' : `FAIL (limits: errors <= ${maxErrorRate * 100}%, p95 <= ${maxP95Ms} ms)`);
  return result;
}

const isMain = import.meta.url === `file://${process.argv[1]}`;
if (isMain) {
  const arg = (name, def) => {
    const i = process.argv.indexOf(`--${name}`);
    return i > 0 ? process.argv[i + 1] : def;
  };
  const res = await runLoad({
    url: arg('url', process.env.SERVER || 'http://localhost:4000'),
    key: arg('key', process.env.API_KEY || ''),
    devices: Number(arg('devices', 20)),
    readers: Number(arg('readers', 5)),
    seconds: Number(arg('seconds', 10)),
    maxErrorRate: Number(arg('max-error-rate', 0.01)),
    maxP95Ms: Number(arg('max-p95-ms', 200)),
  });
  process.exit(res.passed ? 0 : 1);
}
