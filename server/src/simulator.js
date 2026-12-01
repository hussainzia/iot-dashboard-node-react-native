// Simulated devices so the app can be tried without hardware:
//   - a solar tracker following the sun (a "day" lasts 4 minutes)
//   - a robot car that obeys commands sent from the app
//
//   npm run simulate           (server must be running: npm start)
// Env: SERVER (default http://localhost:4000), API_KEY
import { pathToFileURL } from 'node:url';

const SERVER = process.env.SERVER || 'http://localhost:4000';
const headers = { 'Content-Type': 'application/json', ...(process.env.API_KEY ? { 'X-API-Key': process.env.API_KEY } : {}) };
const DAY_MS = 4 * 60 * 1000;

async function post(id, body) {
  const r = await fetch(`${SERVER}/api/devices/${id}/telemetry`, { method: 'POST', headers, body: JSON.stringify(body) });
  if (!r.ok) throw new Error(`${r.status} ${await r.text()}`);
}

// ---------- solar tracker ----------
export function solarReading(dayFraction, rand = Math.random, parked = false) {
  const el = Math.max(0, Math.sin(Math.PI * dayFraction));            // 0..1 sun height
  const night = el < 0.05;
  const flat = night || parked;
  const light = Math.round(40 + 900 * el);
  const jitter = () => Math.round((rand() - 0.5) * 20);
  return {
    tl: light + jitter(), tr: light + jitter(), bl: light + jitter(), br: light + jitter(),
    pan: flat ? 90 : Math.round(30 + 120 * dayFraction),
    tilt: flat ? 90 : Math.round(90 + 60 * Math.cos(Math.PI * dayFraction)),
    // A flat panel collects less than one facing the sun.
    voltage: Number((night ? 0.1 : 1.5 + 4.8 * el * (parked ? 0.6 : 1) + (rand() - 0.5) * 0.2).toFixed(2)),
    night,
    parked: parked && !night,
  };
}

// ---------- robot car ----------
export class RobotSim {
  constructor(rand = Math.random) {
    this.rand = rand;
    this.state = 'stopped';
    this.speed = 60;            // %
    this.mode = 'manual';
    this.battery = 100;
    this.distance = 80;
    this.heading = 0;
  }

  apply(cmd) {
    const { command, args = {} } = cmd;
    if (['forward', 'backward', 'left', 'right'].includes(command)) this.state = command;
    else if (command === 'stop') this.state = 'stopped';
    else if (command === 'speed') this.speed = Math.max(0, Math.min(100, Number(args.value) || this.speed));
    else if (command === 'mode' && ['manual', 'follow', 'avoid'].includes(args.value)) this.mode = args.value;
  }

  step(dt) {
    const moving = this.state !== 'stopped';
    this.battery = Math.max(0, this.battery - (moving ? 0.02 * this.speed / 60 : 0.002) * dt);
    if (this.state === 'forward') this.distance = Math.max(5, this.distance - 0.3 * this.speed * dt);
    else if (this.state === 'backward') this.distance = Math.min(200, this.distance + 0.3 * this.speed * dt);
    else if (this.state === 'left') this.heading = (this.heading + 360 - 0.9 * this.speed * dt) % 360;
    else if (this.state === 'right') this.heading = (this.heading + 0.9 * this.speed * dt) % 360;
    else this.distance += (this.rand() - 0.5) * 2;
    if (this.state === 'forward' && this.distance <= 10) this.state = 'stopped';   // safety stop
    return {
      state: this.state, mode: this.mode, speed: this.speed,
      distance: Math.round(this.distance), heading: Math.round(this.heading),
      battery: Number(this.battery.toFixed(1)),
    };
  }
}

async function main() {
  const robot = new RobotSim();
  let solarParked = false;
  const start = Date.now();
  console.log(`Simulating "solar-tracker" and "robot-car" -> ${SERVER}  (Ctrl+C to stop)`);
  setInterval(async () => {
    try {
      const f = ((Date.now() - start) % DAY_MS) / DAY_MS;
      const sc = await fetch(`${SERVER}/api/devices/solar-tracker/commands/next`, { headers });
      if (sc.ok) for (const c of await sc.json()) { solarParked = c.command === 'park'; console.log('tracker command:', c.command); }
      await post('solar-tracker', { type: 'solar-tracker', name: 'Solar Tracker (simulated)', data: solarReading(f, Math.random, solarParked) });

      const r = await fetch(`${SERVER}/api/devices/robot-car/commands/next`, { headers });
      if (r.ok) for (const c of await r.json()) { robot.apply(c); console.log('robot command:', c.command, c.args || ''); }
      await post('robot-car', { type: 'robot-car', name: 'Robot Car (simulated)', data: robot.step(1) });
    } catch (e) {
      console.error('server not reachable:', e.message);
    }
  }, 1000);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
