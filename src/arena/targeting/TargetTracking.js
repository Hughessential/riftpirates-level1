import { MathUtils, Vector3 } from 'three';
import { RADIUS } from '../../../shared/Flight.js';
import { hostile, sensorRange, lockEligible } from '../../../shared/Targeting.js';
import { Projection } from './ReticleMotion.js';
import { stroke } from './ReticleRenderer.js';

const { clamp } = MathUtils;
const marks = [-1, 1];
const relative = new Vector3(),
  bearing = new Vector3();
const muted = '#B8C9D6';
const dist = (n) => (n < 1000 ? Math.round(n) + ' M' : (n / 1000).toFixed(2) + ' KM');
const percent = (n) => Math.min(99, Math.floor(100 * n + 1e-6)) + '%';
const hudFont = 'ui-monospace,Menlo,monospace';

function label(c, t, x, y, size, col, s, align = 'left') {
  c.textAlign = align;
  c.font = 'bold ' + size + 'px ' + hudFont;
  c.lineJoin = 'round';
  c.strokeStyle = s.outlineColor;
  c.lineWidth = (s.highContrast ? 0.4 : 0.29) * size;
  x = Math.round(x);
  y = Math.round(y);
  c.strokeText(t, x, y);
  c.fillStyle = col;
  c.fillText(t, x, y);
}

function brackets(c, x, y, r, color, weight, s, arc = 0, closed = false) {
  const path = new Path2D(),
    h = r * 0.92,
    ch = r * 0.32;
  for (const i of marks)
    for (const j of marks) {
      path.moveTo(x + i * r * 0.44, y + j * h);
      path.lineTo(x + i * (r - ch), y + j * h);
      path.lineTo(x + i * r, y + j * (h - ch));
      path.lineTo(x + i * r, y + j * h * 0.38);
    }
  stroke(c, path, color, weight, s);
  if (!s.arc || arc <= 0) return;
  const a = new Path2D(),
    radius = r + s.lockRadius,
    steps = s.lockSegments;
  for (let i = 0; i < steps; i++) {
    const visible = clamp(arc * steps - i, 0, 1);
    if (!visible) break;
    // Paired segments grow toward the horizontal center of the right rail.
    const side = i % 2 ? 1 : -1;
    const start = side * (1.02 - (Math.floor(i / 2) * 2.04) / steps);
    const end = start - (side * visible * 1.52) / steps;
    a.moveTo(x + Math.cos(start) * radius, y + Math.sin(start) * radius);
    a.arc(x, y, radius, start, end, side === 1);
  }
  stroke(c, a, closed ? s.lockedColor : s.amber, s.lockWidth * s.thickness, s);
  if (closed) {
    const check = new Path2D();
    check.moveTo(x - 5, y - h - 7);
    check.lineTo(x, y - h - 3);
    check.lineTo(x + 5, y - h - 7);
    stroke(c, check, s.lockedColor, weight, s);
  }
}

export class TargetTracking {
  constructor(a) {
    this.a = a;
    this.contacts = [];
    this.windows = [];
    this.used = [];
    this.pin = new Projection();
    this.rows = [];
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
    const size = (1.55 * f.focal * RADIUS) / Math.max(1, f.enemy.depth || 1) / f.indicator;
    const next = clamp(2 * (size + s.bracketPadding), Math.min(s.bracketMin, s.bracketMax), s.bracketMax) * 0.5;
    const instant = this.a.paused || !s.bracketSmoothing || this.focus !== f.targetId;
    this.radius += (next - this.radius) * (instant ? 1 : -Math.expm1(-dt / s.bracketSmoothing));
    f.radius = this.radius;
    this.focus = f.targetId;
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

  fits(f, x, y, w, h) {
    if (x < 7 || x + w > f.w - 7 || y < 7 || y + h > f.h - 7) return false;
    if (y < 112 && (x < 287 || x + w > f.w - 262 || (x < f.w / 2 + 142 && x + w > f.w / 2 - 142))) return false;
    if (y + h > f.h - 180 && (x < 300 || x + w > f.w - 204)) return false;
    if (y + h > f.h - 102 && x < f.w / 2 + 188 && x + w > f.w / 2 - 188) return false;
    for (const p of this.windows) if (x < p.x + p.w && x + w > p.x && y < p.y + p.h && y + h > p.y) return false;
    for (const p of this.used) if (x < p.x + p.w && x + w > p.x && y < p.y + p.h && y + h > p.y) return false;
    return true;
  }

  edge(c, f, s, p, col, type, text = '') {
    const behind = !p.front;
    let a = Math.atan2(p.dy, p.dx);
    if (Math.hypot(p.dx, p.dy) < 0.001) a = Math.PI / 2;
    const dx = Math.cos(a),
      dy = Math.sin(a);
    const k = clamp(f.indicator, 0.75, 1.6);
    let x = 0,
      y = 0;
    const lineWidth = text ? 92 * k : 34 * k;
    // Search the perimeter around the true bearing. Occluded corners can
    // shift the badge, never its pointing angle.
    for (let i = 0; i < 46; i++) {
      const angle = a + (i % 2 ? -1 : 1) * Math.ceil(i / 2) * 0.053;
      const u = Math.cos(angle),
        v = Math.sin(angle);
      const d = Math.min((f.w / 2 - lineWidth / 2 - 11) / Math.abs(u), (f.h / 2 - 43 * k) / Math.abs(v));
      x = f.w / 2 + d * u;
      y = f.h / 2 + d * v;
      if (this.fits(f, x - lineWidth / 2, y - 17 * k, lineWidth, 49 * k)) break;
      if (i === 45) return;
    }
    this.used.push({ x: x - lineWidth / 2, y: y - 17 * k, w: lineWidth, h: 49 * k });
    c.save();
    c.translate(x, y);
    c.scale(k, k);
    c.rotate(a);
    const marker = new Path2D();
    marker.moveTo(-6, -8);
    marker.lineTo(8, 0);
    marker.lineTo(-6, 8);
    if (behind || type === 'missile') {
      marker.moveTo(-13, -8);
      marker.lineTo(1, 0);
      marker.lineTo(-13, 8);
    }
    if (type === 'missile') {
      marker.moveTo(-16, 0);
      marker.lineTo(-7, 0);
    }
    stroke(c, marker, col, type === 'detected' ? 2 : 3, s);
    c.restore();
    if (text) label(c, text, x, y + 25 * k, 12 * k, col, s, 'center');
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

  telemetry(c, f, s, status) {
    const rows = this.rows,
      target = f.target,
      k = clamp(f.indicator, 0.78, 2.5);
    rows.length = 0;
    if (s.labels) rows.push(target.name.toUpperCase().slice(0, 18));
    if (s.distance) rows.push(dist(f.distance));
    if (f.launcher) rows.push(status);
    if (f.reason && !['NO TARGET', 'MANUAL', 'TURN', 'UNGUIDED'].includes(f.reason) && s.invalidBehavior === 'Warning')
      rows.push(f.reason === 'OUT OF RANGE' ? 'GUN RANGE' : f.reason);
    if (s.interceptInfo && f.valid && f.solution.mode === 'ballistic') rows.push(f.solution.time.toFixed(2) + ' S');
    if (s.targetClass) rows.push(target.classId.toUpperCase());
    if (s.closingSpeed) rows.push('CLOSING ' + Math.round(f.closing) + ' M/S');
    if (s.velocity) rows.push(Math.round(target.velocity.length()) + ' M/S');
    if (s.targetVitals) rows.push('S ' + Math.ceil(target.shield) + '  H ' + Math.ceil(target.health));
    if (s.effectiveRange) rows.push('MAX ' + dist(f.stats.range));
    if (s.lockQuality) rows.push(f.eligible ? 'IN CONE' : 'NO GUIDANCE');
    if (!rows.length) return;
    let max = 0;
    for (const text of rows) max = Math.max(max, text.length);
    const width = 10 * k * max,
      height = 19 * k * rows.length;
    const dx = (f.radius + s.lockRadius + 18) * f.indicator,
      dy = (f.radius + 8) * f.indicator;
    // As the ship enters the frame, move the label beyond the wings
    // without moving the bracket or drawing through the firing point.
    const flank = (s.width * 0.5 + s.wingGap + s.wingLength + 14) * f.scale * f.expansion;
    for (let i = 0; i < 6; i++) {
      const left = i === 1 || i === 5;
      let x = f.enemy.x + (left ? -dx : dx),
        y = f.enemy.y - height / 2 - 6 * k;
      if (i === 2 || i === 3) {
        x = f.enemy.x - width / 2;
        y = f.enemy.y + (i === 2 ? -dy - height : dy);
      }
      if (i >= 4) {
        if (Math.abs(f.near.x - f.enemy.x) > flank + dx) continue;
        x = left ? Math.min(f.near.x - flank, f.enemy.x - dx) : Math.max(f.near.x + flank, f.enemy.x + dx);
      }
      y = clamp(y, 8, f.h - height - 8);
      const start = left ? x - width : x;
      const pad = Math.min(flank - 2, 110 * f.scale * f.expansion);
      if (
        !this.fits(f, start, y, width, height) ||
        (Math.abs(y + height / 2 - f.near.y) < height / 2 + pad &&
          Math.abs(start + width / 2 - f.near.x) < width / 2 + pad) ||
        (f.showFar &&
          Math.abs(y + height / 2 - f.far.y) < height / 2 + 34 * f.scale &&
          Math.abs(start + width / 2 - f.far.x) < width / 2 + 34 * f.scale)
      )
        continue;
      for (let j = 0; j < rows.length; j++)
        label(
          c,
          rows[j],
          x,
          y + (12 + 19 * j) * k,
          15 * k,
          rows[j] === 'LOCKED' ? s.lockedColor : s.telemetryColor,
          s,
          left ? 'right' : 'left',
        );
      break;
    }
  }

  connector(c, f, s) {
    const dx = f.enemy.x - f.far.x,
      dy = f.enemy.y - f.far.y;
    const len = Math.hypot(dx, dy);
    const start = (f.scale * s.diamondSize * 0.5) / (Math.abs(dx / len) + Math.abs(dy / len) / s.diamondAspect) + 3;
    const end = len - f.indicator * f.radius;
    if (!(end > start + 10)) return;
    c.save();
    const path = new Path2D();
    path.moveTo(f.far.x + (dx * start) / len, f.far.y + (dy * start) / len);
    // When the lead and the pilot's steering dots lie on the same
    // bearing, route the white connector clear of the green marks.
    const ux = dx / len,
      uy = dy / len;
    const nx = f.near.x - f.far.x,
      ny = f.near.y - f.far.y;
    const cross = nx * uy - ny * ux,
      along = nx * ux + ny * uy;
    const x = f.far.x + ux * end,
      y = f.far.y + uy * end;
    if (s.primary && s.dots && along > start && Math.abs(cross) < 22 * f.scale) {
      const bend = (cross < 0 ? -1 : 1) * Math.min(42 * f.scale, (end - start) * 0.6);
      path.quadraticCurveTo(
        f.far.x + ux * (start + end) * 0.5 - uy * bend,
        f.far.y + uy * (start + end) * 0.5 + ux * bend,
        x,
        y,
      );
    } else path.lineTo(x, y);
    c.setLineDash([0.85 * f.baseScale, 4.8 * f.baseScale]);
    c.lineCap = 'round';
    stroke(c, path, s.connectorColor, 2.25 * f.baseScale * s.thickness, s);
    c.restore();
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
      if (f.enemy.visible) {
        if (s.connector && s.secondary && f.showFar && f.valid && f.solution.mode === 'ballistic')
          this.connector(c, f, s);
        if (s.brackets) {
          c.save();
          c.translate(f.enemy.x, f.enemy.y);
          c.scale(k, k);
          brackets(
            c,
            0,
            0,
            f.radius + f.lockFlash * 4,
            f.locked ? s.lockedColor : s.hostileColor,
            3 * s.thickness,
            s,
            f.state === 'ACQUIRING' || f.locked ? f.lock : 0,
            f.locked,
          );
          c.restore();
        }
        if (s.telemetry) this.telemetry(c, f, s, status);
        if (f.reason === 'TURN' && s.offscreen && s.invalidBehavior === 'Warning')
          this.edge(c, f, s, f.raw, s.green, 'lead', 'LEAD');
      } else if (s.offscreen) this.edge(c, f, s, f.enemy, s.edgeColor, 'selected', s.distance ? dist(f.distance) : '');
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
    if (
      f.destroyed &&
      s.brackets &&
      !sim.world.blocked(me.position, f.destroyed) &&
      this.pin.project(f.destroyed, f).visible
    ) {
      c.globalAlpha *= 1 - f.killProgress;
      brackets(c, this.pin.x, this.pin.y, 38 * k * (1 - 0.58 * f.killProgress), s.hullColor, 3 * s.killIntensity, s);
    }
    c.restore();
  }
}
