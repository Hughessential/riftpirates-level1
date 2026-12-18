import { MathUtils, Vector3 } from 'three';
import { RADIUS } from '../../../shared/Flight.js';
import { hostile, sensorRange, lockEligible } from '../../../shared/Targeting.js';
import { TrackingRenderer, brackets, label } from '../../targeting/TrackingRenderer.js';
import { stroke } from '../../targeting/ReticleRenderer.js';

const { clamp } = MathUtils;
const relative = new Vector3(),
  bearing = new Vector3();
const muted = '#B8C9D6';
const dist = (n) => (n < 1000 ? Math.round(n) + ' M' : (n / 1000).toFixed(2) + ' KM');
const percent = (n) => Math.min(99, Math.floor(100 * n + 1e-6)) + '%';

export class TargetTracking extends TrackingRenderer {
  constructor(a) {
    super();
    this.a = a;
    this.contacts = [];
    this.reset();
  }
  reset() {
    this.focus = null;
    this.radius = 0;
    this.contacts.length = 0;
  }

  scan(me) {
    const { sim, rig } = this.a;
    const radius = sensorRange(sim, me) ** 2;
    this.contacts.length = 0;
    for (const o of sim.ships) {
      if (o === me || o.dead || me.position.distanceToSquared(o.position) > radius) continue;
      if (
        hostile(sim, me, o) &&
        (sim.world.blocked(me.position, o.position) ||
          (rig.camera.position.distanceToSquared(me.position) > 1 &&
            sim.world.blocked(rig.camera.position, o.position)))
      )
        continue;
      this.contacts.push(o);
    }
    const selected = sim.find(me.target);
    return selected && this.contacts.includes(selected) && hostile(sim, me, selected) ? selected : null;
  }

  update(f, s, dt) {
    const { me, sim } = this.a,
      target = f.target;
    f.state = me.lockState || 'IDLE';
    f.lock = target ? me.lock : 0;
    if (me.target && !target && (f.state === 'ACQUIRING' || f.state === 'SELECTED')) f.state = 'OBSTRUCTED';
    f.closing = target
      ? -relative
          .subVectors(target.velocity, me.velocity)
          .dot(bearing.subVectors(target.position, me.position).normalize())
      : 0;
    f.eligible = !!target && lockEligible(sim, me, target);
    f.locked = f.eligible && f.state === 'LOCKED' && f.lock === 1;
    if (f.state === 'LOCKED' && !f.locked) {
      f.state = 'TRACK LOST';
      f.lock = 0;
    }
    f.lockCount = Number(f.locked);
    f.tracks = me.tracks || [];
    f.trackCount = Number(!!target);
    for (const track of f.tracks) {
      const ship = sim.find(track.id);
      if (track.id === me.target || !this.contacts.includes(ship)) continue;
      f.trackCount++;
      if (track.state === 'LOCKED' && track.lock === 1 && lockEligible(sim, me, ship)) f.lockCount++;
    }
    f.launcher = me.primary === 'Missile' || me.secondary === 'Missile';
    f.threat = null;
    let nearest = Infinity;
    for (const p of sim.projectiles) {
      if (p.target !== me.id || p.weapon !== 'Missile') continue;
      const d = me.position.distanceToSquared(p.position);
      if (d < nearest) {
        f.threat = p;
        nearest = d;
      }
    }
    this.resizeBracket(f, s, dt, 1.55 * RADIUS, this.a.paused);
  }

  obstacles(hud) {
    const { windows, panelOpen, game } = this.a;
    this.used.length = this.windows.length = 0;
    if (!panelOpen || windows.hidden) return;
    const k = hud.w / game.viewport.width;
    for (const id of windows.nodes.keys()) {
      const p = windows.fit(id);
      p.x = (p.x - hud.left) * k;
      p.y = (p.y - hud.top) * k;
      p.w *= k;
      p.h *= k;
      this.windows.push(p);
    }
  }

  status(f, s) {
    if (f.locked) return 'LOCKED';
    if (f.lockLost && !f.lock) return 'LOCK LOST';
    if (f.state === 'ACQUIRING') return s.percentage ? 'LOCK ' + percent(f.lock) : 'ACQUIRING';
    if (f.state === 'OUT OF RANGE') return 'RANGE';
    if (f.state === 'OBSTRUCTED' || f.state === 'TRACK LOST') return f.state;
    return f.launcher ? 'UNGUIDED' : 'SELECTED';
  }

  top(hud, f, s, status) {
    const x = f.w / 2 - 130,
      target = f.target;
    hud.plate(x, 14, 260, 52, f.locked ? s.lockedColor : s.white);
    if (s.labels) hud.text(target.name.toUpperCase().slice(0, 17), x + 12, 32, 14, s.white);
    if (s.distance) hud.text(dist(f.distance), x + 248, 32, 14, s.telemetryColor, 'right');
    hud.bar(x + 12, 40, 144, target.shield / target.maxShield, s.shieldColor);
    hud.bar(x + 12, 50, 144, target.health / target.maxHealth, s.hostileColor);
    hud.text(status, x + 248, 53, status.length > 10 ? 10 : 12, f.locked ? s.lockedColor : s.amber, 'right');
  }

  warnings(hud, f, s) {
    if (!(s.incoming && f.threat) && !(s.offscreen && f.attacker)) return;
    const c = hud.ctx, { sim } = this.a;
    c.save();
    c.globalAlpha = s.opacity;
    if (s.incoming && f.threat) {
      this.pin.project(f.threat.position, f);
      this.edge(c, f, s, this.pin, s.missileColor, 'missile', 'MISSILE');
      label(c, '⚠  MISSILE', f.w / 2, f.trackCount > 1 ? 104 : 94, 14, s.missileColor, s, 'center');
    }
    if (s.offscreen && f.attacker) {
      const attacker = sim.find(f.attacker);
      if (attacker && this.contacts.includes(attacker))
        this.edge(c, f, s, this.pin.project(attacker.position, f), f.hurtColor, 'hit', 'HIT');
    }
    c.restore();
  }

  draw(hud, f, s) {
    const c = hud.ctx,
      { me, sim } = this.a;
    const selected = f.target,
      k = f.indicator;
    this.obstacles(hud);
    c.save();
    c.globalAlpha = s.opacity;
    if (selected) {
      const status = this.status(f, s);
      if (s.telemetry) this.top(hud, f, s, status);
      this.selected(c, f, s, f.launcher ? status : '');
    } else if (f.state === 'OBSTRUCTED' || f.lost || f.state === 'OUT OF RANGE') {
      label(c, f.lost ? 'TRACK LOST' : f.state, f.w / 2, 59, 13, muted, s, 'center');
    }
    if (f.preview && f.extra && s.secondaryTargets && s.brackets) {
      for (const point of f.extra) brackets(c, point.x, point.y, 26 * k, s.lockedColor, 2.5 * k, s, 1, true);
    }
    if (!f.preview && s.secondaryTargets) {
      let extras = 0;
      for (const o of this.contacts) {
        if (o === selected) continue;
        const friend = !hostile(sim, me, o);
        const index = f.tracks.findIndex((t) => t.id === o.id);
        this.pin.project(o.position, f, 17);
        if (!this.pin.visible) {
          if (s.offscreen && !friend && (index >= 0 || extras++ < 2))
            this.edge(c, f, s, this.pin, s.edgeColor, 'detected');
          continue;
        }
        if (!s.brackets) continue;
        const { x, y } = this.pin;
        const radius = clamp((f.focal * RADIUS) / this.pin.depth, 10, 44);
        if (index >= 0 && !friend) {
          const t = f.tracks[index];
          c.save();
          c.translate(x, y);
          c.scale(k * 0.72, k * 0.72);
          const locked = t.state === 'LOCKED' && t.lock === 1 && lockEligible(sim, me, o);
          brackets(
            c,
            0,
            0,
            radius + 14,
            locked ? s.lockedColor : s.secondaryColor,
            2.5,
            s,
            locked || t.state === 'ACQUIRING' ? t.lock : 0,
            locked,
          );
          label(c, '#' + (index + 1), 0, -radius - 20, 15, s.white, s, 'center');
          c.restore();
        } else {
          const path = new Path2D();
          path.moveTo(x - 6 * k, y - radius - 8 * k);
          path.lineTo(x, y - radius - (friend ? 13 : 3) * k);
          path.lineTo(x + 6 * k, y - radius - 8 * k);
          stroke(c, path, friend ? s.shieldColor : s.secondaryColor, 2 * k, s);
        }
      }
    }
    if (f.trackCount > 1 && !f.preview && s.telemetry) {
      label(c, f.lockCount + ' LOCKED   /   ' + f.trackCount + ' TRACKED', f.w / 2, 83, 11, s.amber, s, 'center');
    }
    if (f.destroyed && !sim.world.blocked(me.position, f.destroyed)) this.destruction(c, f, s);
    c.restore();
  }
}
