// In-memory device registry, telemetry history and command queues.
import { EventEmitter } from 'node:events';

export const ONLINE_MS = 10_000;      // a device is "online" if it reported in the last 10 s
export const HISTORY = 500;           // telemetry points kept per device
export const MAX_QUEUE = 20;          // pending commands kept per device
export const ROBOT_COMMAND_TTL_MS = 1500;   // a robot command older than this is dropped, never delivered

const DEVICE_TYPES = new Set(['solar-tracker', 'robot-car', 'generic']);

export const COMMANDS = {
  'robot-car': ['forward', 'backward', 'left', 'right', 'stop', 'speed', 'mode'],
  'solar-tracker': ['auto', 'park'],
  generic: null, // any command name
};

export class DeviceStore extends EventEmitter {
  constructor({ now = () => Date.now() } = {}) {
    super();
    this.now = now;
    this.devices = new Map();
  }

  // A missing type never changes an existing device: otherwise a reading without "type" would turn a
  // robot-car into "generic", which accepts any command.
  #ensure(id, type, name) {
    let d = this.devices.get(id);
    if (!d) {
      d = { id, type: DEVICE_TYPES.has(type) ? type : 'generic', name: name || id, lastSeen: 0, history: [], queue: [] };
      this.devices.set(id, d);
    } else {
      if (type && DEVICE_TYPES.has(type)) d.type = type;
      if (name) d.name = name;
    }
    return d;
  }

  // An old command must not move a robot that has just reconnected. "stop" is always safe, so it never expires.
  #dropExpired(d) {
    if (d.type !== 'robot-car') return;
    d.queue = d.queue.filter((c) => {
      const age = this.now() - c.t;
      return c.command === 'stop' || (age >= 0 && age <= ROBOT_COMMAND_TTL_MS);
    });
  }

  summary(d) {
    this.#dropExpired(d);
    const latest = d.history.at(-1) ?? null;
    return {
      id: d.id,
      type: d.type,
      name: d.name,
      online: this.now() - d.lastSeen < ONLINE_MS,
      lastSeen: d.lastSeen || null,
      latest,
      pendingCommands: d.queue.length,
    };
  }

  list() {
    return [...this.devices.values()].map((d) => this.summary(d)).sort((a, b) => a.name.localeCompare(b.name));
  }

  get(id) {
    const d = this.devices.get(id);
    return d ? this.summary(d) : null;
  }

  addTelemetry(id, { type, name, data }) {
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('data must be an object');
    const clean = {};
    for (const [k, v] of Object.entries(data)) {
      if (typeof v === 'number' && Number.isFinite(v)) clean[k] = v;
      else if (typeof v === 'string' && v.length <= 64) clean[k] = v;
      else if (typeof v === 'boolean') clean[k] = v;
    }
    const d = this.#ensure(id, type, name);
    const point = { t: this.now(), ...clean };
    d.lastSeen = point.t;
    d.history.push(point);
    if (d.history.length > HISTORY) d.history.splice(0, d.history.length - HISTORY);
    this.emit('telemetry', { deviceId: id, point });
    this.emit('device', this.summary(d));
    return point;
  }

  history(id, limit = 100) {
    const d = this.devices.get(id);
    if (!d) return null;
    const n = Math.max(1, Math.min(HISTORY, Number(limit) || 100));
    return d.history.slice(-n);
  }

  addCommand(id, command, args = {}) {
    const d = this.devices.get(id);
    if (!d) throw Object.assign(new Error('unknown device'), { status: 404 });
    if (typeof command !== 'string' || !/^[a-z_]{1,32}$/.test(command)) {
      throw Object.assign(new Error('invalid command name'), { status: 400 });
    }
    const allowed = COMMANDS[d.type];
    if (allowed && !allowed.includes(command)) {
      throw Object.assign(new Error(`"${command}" is not a ${d.type} command`), { status: 400 });
    }
    const cmd = { id: `${this.now()}-${Math.random().toString(36).slice(2, 7)}`, command, args, t: this.now() };
    // Movement commands replace each other: only the newest one matters.
    if (d.type === 'robot-car' && ['forward', 'backward', 'left', 'right', 'stop'].includes(command)) {
      d.queue = d.queue.filter((c) => !['forward', 'backward', 'left', 'right', 'stop'].includes(c.command));
    }
    d.queue.push(cmd);
    if (d.queue.length > MAX_QUEUE) d.queue.shift();
    this.emit('command', { deviceId: id, command: cmd });
    return cmd;
  }

  takeCommands(id) {
    const d = this.devices.get(id);
    if (!d) return [];
    d.lastSeen = this.now();
    this.#dropExpired(d);
    const out = d.queue;
    d.queue = [];
    return out;
  }
}
