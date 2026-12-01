import os from 'node:os';
import { createServer } from './app.js';

const PORT = Number(process.env.PORT) || 4000;
const { server } = createServer();

server.listen(PORT, '0.0.0.0', () => {
  const ips = Object.values(os.networkInterfaces()).flat()
    .filter((i) => i && i.family === 'IPv4' && !i.internal).map((i) => i.address);
  console.log(`IoT dashboard server on port ${PORT}`);
  for (const ip of ips) console.log(`  app server URL:  http://${ip}:${PORT}`);
  if (process.env.API_KEY) console.log('  API key required (X-API-Key header)');
});
