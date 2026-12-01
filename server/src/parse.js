// Parses one Serial Monitor line from the dual-axis solar tracker firmware:
//   "TL 812 TR 790 BL 640 BR 655 | pan 104 tilt 121 | panel 5.87 V"
//   "TL 12 TR 11 BL 10 BR 12 | pan 90 tilt 90 | panel 0.10 V | NIGHT"   (or "| PARKED")
export function parseTrackerLine(line) {
  const m = /TL\s+(\d+)\s+TR\s+(\d+)\s+BL\s+(\d+)\s+BR\s+(\d+)\s*\|\s*pan\s+(\d+)\s+tilt\s+(\d+)\s*\|\s*panel\s+([\d.]+)\s*V(?:\s*\|\s*(NIGHT|PARKED))?/.exec(line);
  if (!m) return null;
  const [tl, tr, bl, br, pan, tilt] = m.slice(1, 7).map(Number);
  return { tl, tr, bl, br, pan, tilt, voltage: Number(m[7]), night: m[8] === 'NIGHT', parked: m[8] === 'PARKED' };
}
