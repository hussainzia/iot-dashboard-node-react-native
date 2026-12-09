// Minimal Prometheus metrics, no extra dependencies.
// Scrape GET /api/metrics (send the API key as "Authorization: Bearer <key>" or "X-API-Key").

const BUCKETS = [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5];

const esc = (v) => String(v).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n');
const labels = (obj) => {
  const parts = Object.entries(obj).map(([k, v]) => `${k}="${esc(v)}"`);
  return parts.length ? `{${parts.join(',')}}` : '';
};

export class Metrics {
  constructor() {
    this.requests = new Map();   // "method|route|status" -> count
    this.durations = new Map();  // "method|route" -> { buckets: number[], sum, count }
    this.gauges = new Map();     // name -> { help, fn }
    this.counters = new Map();   // name -> { help, value }
  }

  observeRequest(method, route, status, seconds) {
    const k = `${method}|${route}|${status}`;
    this.requests.set(k, (this.requests.get(k) || 0) + 1);
    const dk = `${method}|${route}`;
    let h = this.durations.get(dk);
    if (!h) { h = { buckets: BUCKETS.map(() => 0), sum: 0, count: 0 }; this.durations.set(dk, h); }
    BUCKETS.forEach((b, i) => { if (seconds <= b) h.buckets[i] += 1; });
    h.sum += seconds;
    h.count += 1;
  }

  gauge(name, help, fn) { this.gauges.set(name, { help, fn }); }

  inc(name, help, by = 1) {
    const c = this.counters.get(name) || { help, value: 0 };
    c.value += by;
    this.counters.set(name, c);
  }

  render() {
    const out = [];
    out.push('# HELP iot_http_requests_total HTTP requests by method, route and status.');
    out.push('# TYPE iot_http_requests_total counter');
    for (const [k, v] of this.requests) {
      const [method, route, status] = k.split('|');
      out.push(`iot_http_requests_total${labels({ method, route, status })} ${v}`);
    }
    out.push('# HELP iot_http_request_duration_seconds HTTP request latency.');
    out.push('# TYPE iot_http_request_duration_seconds histogram');
    for (const [k, h] of this.durations) {
      const [method, route] = k.split('|');
      BUCKETS.forEach((b, i) => out.push(`iot_http_request_duration_seconds_bucket${labels({ method, route, le: b })} ${h.buckets[i]}`));
      out.push(`iot_http_request_duration_seconds_bucket${labels({ method, route, le: '+Inf' })} ${h.count}`);
      out.push(`iot_http_request_duration_seconds_sum${labels({ method, route })} ${h.sum}`);
      out.push(`iot_http_request_duration_seconds_count${labels({ method, route })} ${h.count}`);
    }
    for (const [name, c] of this.counters) {
      out.push(`# HELP ${name} ${c.help}`, `# TYPE ${name} counter`, `${name} ${c.value}`);
    }
    for (const [name, g] of this.gauges) {
      out.push(`# HELP ${name} ${g.help}`, `# TYPE ${name} gauge`, `${name} ${Number(g.fn()) || 0}`);
    }
    return out.join('\n') + '\n';
  }
}
