import os from 'node:os';
import { createServer } from './app.js';

const PORT = Number(process.env.PORT) || 4000;
// 0.0.0.0 lets phones on your WiFi reach the server. Set HOST=127.0.0.1 to keep it on this computer only.
const HOST = process.env.HOST || '0.0.0.0';
const { server } = createServer();

server.listen(PORT, HOST, () => {
  const ips = Object.values(os.networkInterfaces()).flat()
    .filter((i) => i && i.family === 'IPv4' && !i.internal).map((i) => i.address);
  console.log(`IoT dashboard server on port ${PORT}`);
  for (const ip of ips) console.log(`  app server URL:  http://${ip}:${PORT}`);
  if (process.env.API_KEY) console.log('  API key required (X-API-Key header)');
  else console.warn('  WARNING: no API_KEY set. Anyone on your network can read devices and send them commands.\n'
    + '  Start with API_KEY=<long random string> before using this outside a test bench.');
});
