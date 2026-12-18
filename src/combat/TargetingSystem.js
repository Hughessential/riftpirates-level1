import { PRIORITY } from './Target.js';

/**
 * Aim-assist target lock (spec §8), consulted only while the player holds the
 * aim trigger. Locks exclusively inside a narrow cone dead ahead of the ship —
 * never behind, never off to the side — so shots always go where the reticle
 * points. Re-evaluated on a short interval rather than every frame so the
 * lock doesn't jitter between equidistant targets.
 */

const RANGE = 90;
const THREAT_RANGE = 22; // an enemy this close outranks any structure
const MIN_AHEAD = 2; // a target must be at least this far in front of the nose
const CONE_TAN = 0.18; // half-angle ~10°: max lateral offset per unit of depth

export class TargetingSystem {
  constructor() {
    this.current = null;
    this.t = 0;
  }

  update(dt, playerPos, targets) {
    this.t -= dt;

    // Drop a target the moment it dies, even mid-interval.
    if (this.current && (!this.current.alive || !this.current.targetable)) {
      this.current = null;
      this.t = 0;
    }
    if (this.t > 0 && this.current) return this.current;
    this.t = 0.1;

    const best = detectTarget(playerPos, targets);
    this.current = best;
    return best;
  }

  reset() {
    this.current = null;
    this.t = 0;
  }
}

// Read-only detection uses precisely the assist cone and priority ordering.
// It cannot acquire a lock, advance its clock or affect weapon selection.
export function detectTarget(playerPos, targets) {
  let best = null;
  let bestKey = Infinity;

  for (const tg of targets) {
    if (!tg.alive || !tg.targetable) continue;
    const dx = tg.pos.x - playerPos.x;
    const dy = tg.pos.y - playerPos.y;
    const ahead = -tg.pos.z; // the ship flies down -Z from z=0
    if (ahead < MIN_AHEAD) continue; // behind or level with the ship
    const d = Math.hypot(dx, dy, tg.pos.z);
    if (d > RANGE) continue;
    // outside the aim cone around the ship's nose
    if (Math.hypot(dx, dy) > ahead * CONE_TAN) continue;

    let prio = tg.priority;
    // "Immediate dangerous enemies" beat everything else
    if (tg.kind === 'enemy' && d < THREAT_RANGE) prio = PRIORITY.THREAT;

    // rank on priority first, distance second
    const key = prio * 1000 + d;
    if (key < bestKey) {
      bestKey = key;
      best = tg;
    }
  }
  return best;
}
