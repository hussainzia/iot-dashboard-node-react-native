// Save and restore the device store so a restart or crash doesn't lose device history.
// Enable with DATA_FILE=./data/devices.json (see README, "Backups and recovery").
import fs from 'node:fs';
import path from 'node:path';
import { HISTORY, MAX_QUEUE } from './store.js';

export const SNAPSHOT_VERSION = 1;

export function snapshot(store) {
  return {
    version: SNAPSHOT_VERSION,
    savedAt: Date.now(),
    devices: [...store.devices.values()].map((d) => ({
      id: d.id, type: d.type, name: d.name, lastSeen: d.lastSeen, history: d.history, queue: d.queue,
    })),
  };
}

// Write to a temp file, flush it, then rename: a crash mid-write never leaves a half-written file.
// The previous good file is kept as <file>.bak.
export function saveSnapshot(store, file) {
  const dir = path.dirname(file);
  fs.mkdirSync(dir, { recursive: true });
  const tmp = `${file}.tmp-${process.pid}`;
  const fd = fs.openSync(tmp, 'w', 0o600);
  try {
    fs.writeSync(fd, JSON.stringify(snapshot(store)));
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  if (fs.existsSync(file)) fs.copyFileSync(file, `${file}.bak`);
  fs.renameSync(tmp, file);
}

const ID_OK = /^[a-zA-Z0-9_-]{1,40}$/;

export function restoreSnapshot(store, data) {
  if (!data || data.version !== SNAPSHOT_VERSION || !Array.isArray(data.devices)) {
    throw new Error('not a valid device snapshot');
  }
  let n = 0;
  for (const d of data.devices) {
    if (!d || !ID_OK.test(d.id)) continue;
    store.devices.set(d.id, {
      id: d.id,
      type: ['solar-tracker', 'robot-car', 'generic'].includes(d.type) ? d.type : 'generic',
      name: typeof d.name === 'string' ? d.name.slice(0, 64) : d.id,
      lastSeen: Number(d.lastSeen) || 0,
      history: Array.isArray(d.history) ? d.history.slice(-HISTORY) : [],
      queue: Array.isArray(d.queue) ? d.queue.slice(-MAX_QUEUE) : [],
    });
    n += 1;
  }
  return n;
}

// Load the main file; if it is damaged, fall back to the .bak copy.
export function loadSnapshot(store, file) {
  for (const f of [file, `${file}.bak`]) {
    if (!fs.existsSync(f)) continue;
    try {
      return { file: f, devices: restoreSnapshot(store, JSON.parse(fs.readFileSync(f, 'utf8'))) };
    } catch (e) {
      console.warn(`  could not read ${f}: ${e.message}`);
    }
  }
  return { file: null, devices: 0 };
}
