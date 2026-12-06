import os from 'node:os';
import { createServer } from './app.js';
import { loadSnapshot, saveSnapshot } from './persist.js';

const PORT = Number(process.env.PORT) || 4000;
// 0.0.0.0 lets phones on your WiFi reach the server. Set HOST=127.0.0.1 to keep it on this computer only.
const HOST = process.env.HOST || '0.0.0.0';
// Optional: keep device data across restarts. Example: DATA_FILE=./data/devices.json
const DATA_FILE = process.env.DATA_FILE || '';
const SAVE_EVERY_S = Math.max(5, Number(process.env.SAVE_EVERY_S) || 30);

const { server, store, metrics } = createServer();

if (DATA_FILE) {
  const { file, devices } = loadSnapshot(store, DATA_FILE);
  console.log(file ? `  restored ${devices} device(s) from ${file}` : `  no saved data yet; will save to ${DATA_FILE}`);
  const save = () => {
    try {
      saveSnapshot(store, DATA_FILE);
      metrics.inc('iot_snapshot_saves_total', 'Successful saves of device data.');
    } catch (e) {
      metrics.inc('iot_snapshot_failures_total', 'Failed saves of device data.');
      console.error(`  could not save ${DATA_FILE}: ${e.message}`);
    }
  };
  setInterval(save, SAVE_EVERY_S * 1000).unref();
  for (const sig of ['SIGINT', 'SIGTERM']) {
    process.once(sig, () => { save(); server.close(); process.exit(0); });
  }
}

server.listen(PORT, HOST, () => {
  const ips = Object.values(os.networkInterfaces()).flat()
    .filter((i) => i && i.family === 'IPv4' && !i.internal).map((i) => i.address);
  console.log(`IoT dashboard server on port ${PORT}`);
  for (const ip of ips) console.log(`  app server URL:  http://${ip}:${PORT}`);
  console.log(`  metrics:         http://localhost:${PORT}/api/metrics`);
  if (process.env.API_KEY) console.log('  API key required (X-API-Key header)');
  else console.warn('  WARNING: no API_KEY set. Anyone on your network can read devices and send them commands.\n'
    + '  Start with API_KEY=<long random string> before using this outside a test bench.');
});
