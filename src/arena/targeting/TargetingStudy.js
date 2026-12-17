import { Vector3, MathUtils } from 'three';
import { RADIUS } from '../../../shared/Flight.js';
import { sensorRange } from '../../../shared/Targeting.js';
import { Projection } from './ReticleMotion.js';

const { degToRad, radToDeg } = MathUtils;
const v = new Vector3();
const unit = (x, d = 1) => (Number.isFinite(x) ? x.toFixed(d) : '—');
const vector = (p, d = 1) => [p.x, p.y, p.z].map((n) => unit(n, d)).join(' ');

// Formatted only on demand by the throttled tools panel. Do not look up
// a hidden opponent even if the server still remembers the selection.
export function diagnostics(a, f) {
  if (!f.ready) return 'Launch a flight or a drill to measure targeting.';
  const { me, sim } = a,
    { target: t, solution: q, stats: w } = f;
  const metrics = [
    t ? t.name + ' · ' + t.id + ' · ' + t.classId : 'No visible target',
    'Player m/s  ' + vector(me.velocity),
    'Forward  ' + vector(f.forward, 3),
    'Sensor  ' + unit(sensorRange(sim, me), 0) + ' m · ' + (t ? 'in range · clear LOS' : f.state),
  ];
  if (t)
    metrics.push(
      'Distance  ' + unit(f.distance) + ' m',
      'Target m/s  ' + vector(t.velocity),
      'Relative m/s  ' + vector(v.subVectors(t.velocity, me.velocity)),
      'Closing  ' + unit(f.closing) + ' m/s',
      'Direction  ' + vector(v.subVectors(t.position, me.position).normalize(), 3),
    );
  metrics.push(
    f.weapon + ' · ' + (w.speed ? unit(w.speed, 0) + ' m/s · ' + unit(w.lifetime, 2) + ' s' : 'instant'),
    'Inheritance  ' + unit(w.inheritance * 100, 0) + '%',
    'Prediction  ' + (f.valid ? q.mode + ' · ' + unit(q.confidence * 100, 0) + '% confidence' : f.reason || '—'),
  );
  if (f.valid)
    metrics.push(
      q.mode === 'guided'
        ? 'Approx. ETA  ' + unit(q.time, 3) + ' s'
        : 'Intercept  ' + unit(q.time, 3) + ' s · ' + vector(q.impact),
      'Aim  ' + vector(q.direction, 3),
      'Error  ' + unit(radToDeg(f.angularError), 2) + '° · ' + unit(f.error) + ' px',
    );
  metrics.push(
    'Separation  ' + unit(f.separation) + ' px · ' + (f.aligned ? 'aligned' : 'open'),
    f.state + ' · ' + unit(100 * f.lock) + '% · ' + (f.eligible ? 'eligible' : 'ineligible'),
    'Tracked  ' + f.trackCount + ' · locked  ' + f.lockCount,
    'Tick  ' + sim.tick + ' · ' + unit(a.fps, 0) + ' FPS · ' + (a.net ? unit(a.net.ping, 0) + ' ms RTT' : 'solo'),
    'Update  ' + unit(f.updateMs, 3) + ' ms · draw  ' + unit(f.renderMs, 3) + ' ms',
  );
  return metrics.join('\n');
}

const pin = new Projection(),
  tail = new Projection();
export function debugDraw(hud, f, s, a) {
  const c = hud.ctx,
    { me, sim } = a,
    { target, near, solution: q } = f;
  c.save();
  c.lineWidth = 1.5;
  c.globalAlpha = 0.92;
  function line(p, b, col) {
    if (p.front === false || b.front === false) return;
    c.beginPath();
    c.moveTo(p.x, p.y);
    c.lineTo(b.x, b.y);
    c.strokeStyle = col;
    c.stroke();
  }
  function ring(p, r, col) {
    if (p.front === false || !Number.isFinite(r)) return;
    c.beginPath();
    c.arc(p.x, p.y, r, 0, Math.PI * 2);
    c.strokeStyle = col;
    c.stroke();
  }
  // Cockpit origin lies behind the near plane. Start its debug ray on-axis.
  tail.project(me.position, f);
  if (!tail.front) {
    tail.set(f.w / 2, f.h / 2);
    tail.front = true;
  }
  if (s.debugCamera) ring({ x: f.w / 2, y: f.h / 2 }, 8, s.white);
  if (s.debugForward) line(tail, pin.project(v.copy(me.position).addScaledVector(f.forward, 5000), f), s.specialColor);
  if (s.debugRay) line(tail, near, s.green);
  if (s.debugTolerance) ring(near, f.scale * f.tolerance, s.amber);
  if (s.debugSensor) {
    const range = sensorRange(sim, me);
    const p = pin.project(v.copy(me.position).addScaledVector(f.forward, range), f);
    if (p.front) {
      ring(p, 10, s.shieldColor);
      hud.text('SENSOR  ' + Math.round(range) + ' M', p.x, p.y + 34, 12, s.shieldColor, 'center');
    }
  }
  if (s.debugCone) {
    const r = Math.tan(degToRad(sim.targeting.lockCone)) * 500;
    c.beginPath();
    for (let i = 0; i <= 64; i++) {
      const angle = (i * Math.PI) / 32;
      pin.project(
        v
          .set(Math.cos(angle) * r, Math.sin(angle) * r, -500)
          .applyQuaternion(me.quaternion)
          .add(me.position),
        f,
      );
      if (pin.front && tail.front && i) c.lineTo(pin.x, pin.y);
      else c.moveTo(pin.x, pin.y);
      tail.front = pin.front;
    }
    c.strokeStyle = s.amber;
    c.stroke();
    tail.front = true;
  }
  if (target) {
    if (s.debugLOS) line(tail, f.enemy, s.amber);
    if (s.debugBounds) ring(f.enemy, (f.focal * RADIUS) / Math.max(1, f.enemy.depth), s.hostileColor);
    if (s.debugVelocity) line(f.enemy, pin.project(v.copy(target.position).add(target.velocity), f), s.shieldColor);
    if (q.valid && q.mode !== 'guided') {
      const p = pin.project(q.impact, f);
      if (s.debugTrajectory) line(tail, p, s.lime);
      if (s.debugIntercept) ring(p, 13, s.white);
      if (s.debugImpact) ring(p, 4, s.hostileColor);
      if (s.debugError) line(f.raw, f.far, s.hostileColor);
    }
  }
  if (s.debugRaw && f.showFar) ring(f.raw, 6, s.amber);
  if (s.debugSmooth && f.showFar) ring(f.far, 8, s.shieldColor);
  c.restore();
}

const hits = new Set(['hit', 'shield', 'break', 'critical', 'kill']);
// A preview owns its own projections and borrows read-only weapon geometry.
// Its fabricated cues never enter acquisition, feedback, audio or telemetry.
export function preview(f, { key }, age, s, a) {
  const k = f.scale,
    locked = key === 'lock100' || key === 'multi';
  const track = key.startsWith('lock') || ['tracking', 'range', 'multi', 'edge'].includes(key);
  const phase = f.reduced ? 0 : age * Math.PI * 2;
  const target = {
    name: 'PREVIEW',
    classId: 'Cruiser',
    velocity: new Vector3(140, 0, 0),
    health: 100,
    maxHealth: 100,
    shield: 75,
    maxShield: 100,
  };
  const p = Object.assign(Object.create(f), {
    preview: true,
    time: age,
    hit: null,
    attacker: null,
    threat: null,
    destroyed: null,
    near: new Projection(),
    far: new Projection(),
    enemy: new Projection(),
    tracks: [],
    lock: locked ? 1 : key.startsWith('lock') ? Number(key.slice(4)) * 0.01 : 0,
    locked,
    lockFlash: 0,
    launcher: true,
    eligible: true,
    closing: 0,
    target: track ? target : null,
    distance: key === 'range' ? 4800 : 759,
    reason: '',
    showFar: true,
    valid: track && key !== 'range',
    special: key === 'special',
    lost: key === 'lost',
    bank: 0,
    expansion: f.size,
    confirm: 0,
    solution: { mode: 'ballistic', time: 0.48 },
  });
  p.state = locked
    ? 'LOCKED'
    : key === 'blocked'
      ? 'OBSTRUCTED'
      : key === 'range'
        ? 'OUT OF RANGE'
        : p.lock
          ? 'ACQUIRING'
          : 'SELECTED';
  const base = p.near.set(f.w * 0.46, f.h * 0.53);
  p.far.copy(base);
  if (track || key === 'turn') p.far.set(base.x + (180 + Math.sin(phase) * 24) * k, base.y - 95 * k);
  if (key === 'max') p.far.x += Math.min(f.w - base.x - 40 * k, s.maxSeparation * k);
  if (key === 'edge' || key === 'range') p.showFar = false;
  p.separation = p.far.distanceTo(base);
  p.aligned = p.nested = !p.separation;
  if (key === 'aligned' && !s.reducedFlashing) p.confirm = s.flashIntensity * (0.5 + 0.5 * Math.cos(phase));
  p.enemy.set(base.x + 310 * k, base.y - 118 * k);
  Object.assign(p.enemy, { visible: key !== 'edge', dx: 1, dy: -0.18, front: true });
  p.radius = 38;
  if (key === 'multi')
    p.extra = [
      { x: base.x - 192 * k, y: base.y - 125 * k },
      { x: base.x + 245 * k, y: base.y + 110 * k },
    ];
  if (key === 'fire') p.expansion += 0.1 * s.recoil * (0.5 + 0.5 * Math.sin(phase * 5));
  if (key === 'spread') p.expansion += (2 * s.maxSpread) / s.width;
  if (hits.has(key)) p.hit = { type: key, age: f.reduced ? 0 : ((age * 2) % 1) * s.hitDuration };
  if (key === 'incoming')
    p.threat = {
      position: new Vector3(-120, 35, -50).applyQuaternion(a.rig.camera.quaternion).add(a.rig.camera.position),
    };
  return p;
}
