import { Vector3 } from 'three';
import { DT } from './Flight.js';
import { targetingDefaults } from './TargetingConfig.js';
import { weaponStats } from './WeaponStats.js';

const launcher = {};
const forward = new Vector3(),
  delta = new Vector3();
const cosine = (degrees) => Math.cos((degrees * Math.PI) / 180);
const alignment = (s, other) =>
  forward.set(0, 0, -1).applyQuaternion(s.quaternion).dot(delta.subVectors(other.position, s.position).normalize());

export function hostile(sim, s, other) {
  return !!other && s !== other && !other.dead && (sim.config.mode !== 'Team Deathmatch' || other.team !== s.team);
}
export function sensorRange(sim, s) {
  const veil = sim.world.landmarks[4].position;
  const range = sim.targeting?.sensorRange || sim.config.sensorRange;
  return range * (sim.config.interference && s.position.distanceToSquared(veil) < 1200 ** 2 ? 0.35 : 1);
}
export function visibleHostile(sim, s, other) {
  return (
    hostile(sim, s, other) &&
    s.position.distanceToSquared(other.position) <= sensorRange(sim, s) ** 2 &&
    !sim.world.blocked(s.position, other.position)
  );
}

function hasLauncher(s) {
  return (s.primary === 'Missile' || s.secondary === 'Missile') && s.stats.tracking > 0;
}
function inRange(sim, s, target) {
  const range = Math.min(sim.targeting.lockRange || Infinity, weaponStats(s, sim.config, 'Missile', launcher).range);
  return s.position.distanceToSquared(target.position) <= range * range;
}
function inCone(sim, s, target) {
  const angle = sim.targeting.lockCone;
  const threshold = angle === targetingDefaults.lockCone ? 0.9 : cosine(angle);
  return alignment(s, target) > threshold;
}
export function lockEligible(sim, s, target) {
  return (
    !s.dead &&
    sim.targeting.tracking &&
    hasLauncher(s) &&
    visibleHostile(sim, s, target) &&
    !(sim.targeting.breakOnRoll && target.rolling > 0) &&
    inRange(sim, s, target) &&
    inCone(sim, s, target)
  );
}

export function resetTracking(s, state = 'IDLE') {
  s.target = null;
  s.lock = 0;
  s.lockState = state;
  s.tracks = [];
  s.aimControl = { next: 0, manual: false, released: false, notice: 0 };
}

function lost(sim, s, state) {
  // A second acquired target keeps its progress when the primary disappears.
  // Choose a visible secondary before starting a fresh automatic search.
  if (sim.targeting.multiLock && sim.targeting.reacquire && !s.bot && s.tracks.length > 1) {
    const remaining = s.tracks.filter((track) => track.id !== s.target && visibleHostile(sim, s, sim.find(track.id)));
    if (remaining.length) {
      remaining.sort((a, b) => b.lock - a.lock);
      s.tracks = remaining;
      const next = remaining[0];
      s.target = next.id;
      s.lock = next.lock;
      s.lockState = next.state;
      s.aimControl.manual = false;
      s.aimControl.next = 0;
      return;
    }
  }
  resetTracking(s, state);
  s.aimControl.notice = sim.time + 0.24;
  s.aimControl.released = !sim.targeting.reacquire;
}

// Revoke old references during the same tick as a kill, removal or respawn.
// A new ship life must never inherit missiles or locks from a previous life.
export function forgetTarget(sim, id, state = 'TRACK LOST') {
  for (const s of sim.ships) {
    if (s.id === id) resetTracking(s);
    else if (s.target === id) lost(sim, s, state);
    else {
      const index = s.tracks?.findIndex((t) => t.id === id);
      if (index >= 0) s.tracks.splice(index, 1);
    }
  }
  for (const p of sim.projectiles) if (p.target === id) p.target = null;
}

function rank(mode, s, other, range) {
  const distance = s.position.distanceTo(other.position) / range;
  const dot = alignment(s, other);
  if (mode === 'Nearest') return 1 - distance;
  if (mode === 'Boresight') return dot;
  return dot - 0.22 * distance;
}

function record(s, id) {
  return s.tracks.find((t) => t.id === id) || { id, lock: 0, state: 'SELECTED', memory: 0, lost: 0 };
}

function select(sim, s, target, input) {
  const rules = sim.targeting,
    control = s.aimControl,
    range = sensorRange(sim, s);
  const manual = input.lock || input.cycle;
  const minDot = cosine(rules.selectionAngle);
  const candidates = [];
  for (const other of sim.ships) {
    if (!hostile(sim, s, other) || s.position.distanceToSquared(other.position) > range * range) continue;
    if (!input.cycle && alignment(s, other) < minDot) continue;
    if (sim.world.blocked(s.position, other.position)) continue;
    candidates.push(other);
  }
  // Cycle uses stable seat order. Automatic search ranks the same contacts by
  // geometry. Never re-rank a manual choice away from its pilot.
  let choice;
  if (input.cycle && candidates.length) choice = candidates[(candidates.indexOf(target) + 1) % candidates.length];
  const priority = (other) => rank(rules.priority, s, other, range);
  candidates.sort((a, b) => priority(b) - priority(a));
  if (input.lock) choice = candidates[0];
  if (manual) {
    if (choice && input.lock && target === choice && rules.manualSelection === 'Toggle') {
      resetTracking(s);
      s.aimControl.released = true;
      return;
    }
    if (choice) {
      target = choice;
      control.manual = rules.manualSelection !== 'Assist';
    }
  } else if (!control.manual && rules.autoAcquire && candidates.length) {
    if (!target || !candidates.includes(target) || priority(candidates[0]) > priority(target) + rules.switchMargin)
      target = candidates[0];
  }
  const period = 1 / rules.selectionHz;
  control.next = (manual || control.next < sim.time - period ? sim.time : control.next) + period;
  if (!target) return;
  const tracks = [record(s, target.id)];
  if (rules.multiLock && !s.bot) {
    // Keep interrupted secondary progress during explicit obstacle grace.
    for (const track of s.tracks) {
      if (tracks.length >= rules.maxTracked) break;
      const other = sim.find(track.id);
      if (
        track.id !== target.id &&
        rules.obstruction === 'Remember' &&
        track.memory > 0 &&
        hostile(sim, s, other) &&
        sim.world.blocked(s.position, other.position)
      )
        tracks.push(track);
    }
    for (const other of candidates) {
      if (tracks.length >= rules.maxTracked) break;
      if (other !== target) tracks.push(record(s, other.id));
    }
  }
  s.tracks = tracks;
  s.target = target.id;
}

function updateTrack(sim, s, track, target, canAcquire) {
  const rules = sim.targeting;
  let state = 'SELECTED';
  if (sim.world.blocked(s.position, target.position)) state = 'OBSTRUCTED';
  else if (!hasLauncher(s)) state = 'SELECTED';
  else if (!inRange(sim, s, target)) state = 'OUT OF RANGE';
  else if (rules.breakOnRoll && target.rolling > 0) state = 'TRACK LOST';
  else if (canAcquire && inCone(sim, s, target)) {
    track.lost = 0;
    track.memory = Math.min(1, track.memory + DT / (rules.lockTime || s.stats.lock));
    if (1 - track.memory < 1e-9) track.memory = 1;
    track.lock = track.memory;
    track.state = track.lock === 1 ? 'LOCKED' : 'ACQUIRING';
    return;
  }
  track.state = state;
  track.lock = 0;
  track.lost += DT;
  // An interrupted track can remember progress, never guidance authority.
  const retain = state === 'SELECTED' || (state === 'OBSTRUCTED' && rules.obstruction === 'Remember');
  if (!retain || !canAcquire || !hasLauncher(s)) track.memory = 0;
  else if (track.lost > rules.lockGrace)
    track.memory = rules.lockDecay ? Math.max(0, track.memory - DT / rules.lockDecay) : 0;
}

export function aim(sim, s, input = {}) {
  const rules = sim.targeting;
  if (s.dead || s.offline || !rules.tracking || input.release) {
    if (s.target || input.release || s.lockState !== 'IDLE') resetTracking(s);
    s.aimControl.released = !!input.release;
    return;
  }
  let target = sim.find(s.target);
  if (
    s.target &&
    (!hostile(sim, s, target) || target.position.distanceToSquared(s.position) > sensorRange(sim, s) ** 2)
  ) {
    lost(sim, s, target?.dead ? 'DESTROYED' : 'TRACK LOST');
    target = sim.find(s.target);
  }
  if (target && rules.obstruction === 'Release' && sim.world.blocked(s.position, target.position)) {
    lost(sim, s, 'OBSTRUCTED');
    target = sim.find(s.target);
  }
  const control = s.aimControl;
  if (input.lock || input.cycle) control.released = false;
  if (control.released && !s.bot) {
    if (sim.time > control.notice) s.lockState = 'IDLE';
    return;
  }
  if (s.bot) {
    // The bot pilot already chose a visible contact during its observation pass.
    if (!target && s.tracks.length) resetTracking(s, 'TRACK LOST');
    if (target && s.tracks[0]?.id !== target.id) s.tracks = [record(s, target.id)];
  } else if (
    input.lock ||
    input.cycle ||
    (sim.time + 1e-9 >= control.next && ((rules.autoAcquire && !control.manual) || (target && rules.multiLock)))
  ) {
    select(sim, s, target, input);
  }
  if (!s.target) {
    if (sim.time > control.notice) s.lockState = 'IDLE';
    return;
  }
  const limit = rules.multiLock && !s.bot ? rules.maxTracked : 1;
  if (s.tracks.length > limit) s.tracks.length = limit;
  for (let i = s.tracks.length - 1; i > 0; i--) {
    const other = sim.find(s.tracks[i].id);
    if (
      !hostile(sim, s, other) ||
      s.position.distanceToSquared(other.position) > sensorRange(sim, s) ** 2 ||
      (rules.obstruction === 'Release' && sim.world.blocked(s.position, other.position))
    )
      s.tracks.splice(i, 1);
  }
  let order = s.tracks;
  if (order.length > 1 && rules.assignment !== 'Primary first') {
    const score = (track) => rank(rules.assignment, s, sim.find(track.id), sensorRange(sim, s));
    order = order.slice().sort((a, b) => score(b) - score(a));
  }
  let slots = rules.multiLock && !s.bot ? rules.maxLocks : 1;
  for (const track of order) {
    updateTrack(sim, s, track, sim.find(track.id), slots > 0);
    if (track.lock > 0) slots--;
  }
  const primary = s.tracks[0];
  s.lock = primary.lock;
  s.lockState = primary.state;
}

export function missileTargets(sim, s, ids = []) {
  ids.length = 0;
  if (!s.tracks?.length) return ids;
  const limit = sim.targeting.multiLock && !s.bot ? Math.min(sim.targeting.maxLocks, sim.targeting.maxTracked) : 1;
  for (const track of s.tracks) {
    if (ids.length >= limit) break;
    if (track.lock !== 1 || track.state !== 'LOCKED' || ids.includes(track.id)) continue;
    if (track.id === s.target && s.lock !== 1) continue;
    if ((!sim.targeting.multiLock || s.bot) && track.id !== s.target) continue;
    if (lockEligible(sim, s, sim.find(track.id))) ids.push(track.id);
  }
  return ids;
}
