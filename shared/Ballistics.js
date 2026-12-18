import { Vector3 } from 'three';

export const finite = (v) => Number.isFinite(v?.x) && Number.isFinite(v.y) && Number.isFinite(v.z);

// r and v are relative position (metres) and velocity (m/s) in the frame of
// the inherited launch velocity. Solve a*t² + 2*b*t + c = 0 in seconds.
// q avoids subtracting nearly equal roots. Faster approaching targets can
// produce two positive roots, of which only the first is wanted.
export function interceptTime(r, v, speed) {
  if (!finite(r) || !finite(v) || !Number.isFinite(speed) || speed <= 0) return null;
  const c = r.x * r.x + r.y * r.y + r.z * r.z;
  if (c === 0) return 0;
  const a = v.x * v.x + v.y * v.y + v.z * v.z - speed * speed;
  const b = r.x * v.x + r.y * v.y + r.z * v.z;
  if (a === 0) {
    const t = -c / (2 * b);
    return b < 0 && Number.isFinite(t) ? t : null;
  }
  const d = b * b - a * c;
  if (d < 0 || !Number.isFinite(d)) return null;
  const q = -b - (b < 0 ? -1 : 1) * Math.sqrt(d);
  if (!q) return null;
  const first = q / a,
    second = c / q;
  const t = Math.min(first > 0 ? first : Infinity, second > 0 ? second : Infinity);
  return Number.isFinite(t) ? t : null;
}

export function createSolution() {
  return {
    valid: false,
    reason: 'NO TARGET',
    mode: 'ballistic',
    time: 0,
    confidence: 0,
    spreadRadius: 0,
    tolerance: 0,
    origin: new Vector3(),
    direction: new Vector3(),
    impact: new Vector3(),
    aim: new Vector3(),
  };
}
