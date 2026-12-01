// Serial bridge: reads the solar tracker's Arduino over USB and forwards each
// reading to the server, so the phone app can show it live. It also passes the
// app's "park" / "auto" commands back to the Arduino over the same USB cable.
//
//   npm run bridge -- /dev/ttyUSB0          (Linux / Raspberry Pi)
//   npm run bridge -- COM5                  (Windows)
//
// Env: SERVER (default http://localhost:4000), DEVICE_ID (default solar-tracker), API_KEY
import { parseTrackerLine } from './parse.js';

const portPath = process.argv[2];
const SERVER = process.env.SERVER || 'http://localhost:4000';
const DEVICE_ID = process.env.DEVICE_ID || 'solar-tracker';
const headers = { 'Content-Type': 'application/json', ...(process.env.API_KEY ? { 'X-API-Key': process.env.API_KEY } : {}) };

if (!portPath) {
  console.error('Usage: npm run bridge -- <serial port>   e.g. /dev/ttyUSB0 or COM5');
  process.exit(1);
}

const { SerialPort } = await import('serialport');
const { ReadlineParser } = await import('@serialport/parser-readline');

const port = new SerialPort({ path: portPath, baudRate: 115200 });
const lines = port.pipe(new ReadlineParser({ delimiter: '\n' }));
console.log(`Reading ${portPath} at 115200 baud -> ${SERVER} as "${DEVICE_ID}"`);

lines.on('data', async (line) => {
  const data = parseTrackerLine(line);
  if (!data) return;
  try {
    const res = await fetch(`${SERVER}/api/devices/${DEVICE_ID}/telemetry`, {
      method: 'POST', headers,
      body: JSON.stringify({ type: 'solar-tracker', name: 'Solar Tracker', data }),
    });
    if (!res.ok) console.error('server said', res.status, await res.text());
  } catch (e) {
    console.error('server not reachable:', e.message);
  }
});
// Every second: collect commands from the app and send them to the Arduino.
setInterval(async () => {
  try {
    const res = await fetch(`${SERVER}/api/devices/${DEVICE_ID}/commands/next`, { headers });
    if (!res.ok) return;
    for (const c of await res.json()) {
      if (c.command === 'park' || c.command === 'auto') {
        port.write(`${c.command}\n`);
        console.log('sent to tracker:', c.command);
      }
    }
  } catch { /* server not reachable; reported by the telemetry loop */ }
}, 1000);

port.on('error', (e) => { console.error(e.message); process.exit(1); });
