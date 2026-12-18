import { Mesh, MeshBasicMaterial, Vector3, Quaternion } from 'three';
import { weaponStats, leadPoint, hostile } from '../../shared/Weapons.js';
import { activeRadius } from '../../shared/Flight.js';

const aqua = '#63ffeb',
  blue = '#61cfff',
  gold = '#ffd079',
  danger = '#ff765c',
  ink = '#060b1bd9',
  white = '#edfaff';
const pos = new Vector3(),
  point = new Vector3(),
  inverse = new Quaternion(),
  origin = new Vector3();
const distance = (d) => (d >= 1000 ? (d / 1000).toFixed(2) + ' KM' : Math.round(d) + ' M');
const cap = (x) => Math.max(0, Math.min(1, x));
const clock = (s) => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
const tau = Math.PI * 2;

export class ArenaHUD {
  constructor(a) {
    this.a = a;
    const canvas = (this.canvas = document.createElement('canvas'));
    canvas.id = 'crHud';
    canvas.setAttribute('aria-label', 'Crucible tactical display');
    this.ctx = canvas.getContext('2d');
    document.body.append(canvas);
    this.reset();
  }
  reset() {
    this.feed = [];
    this.hurt = this.hit = this.until = 0;
  }
  message(text) {
    this.notice = text;
    this.until = performance.now() + 1750;
  }
  event(e) {
    const { id, sim } = this.a;
    const name = (id) => sim.find(id)?.name || 'Rift';
    if (e.type === 'kill') {
      this.feed.unshift({ text: name(e.source) + '  ▸  ' + name(e.target), time: performance.now() });
      this.feed.length = Math.min(4, this.feed.length);
      if (e.source === id) this.message('DESTROYED   /   ' + name(e.target));
    }
    if (e.target === id && e.type === 'spawn') this.message('BACK IN FLIGHT');
    if (e.target === id && e.type === 'dodge') this.message('PERFECT DODGE');
    if (['hull', 'shield', 'break'].includes(e.type)) {
      if (e.target === id) {
        this.hurt = performance.now() + 470;
        this.attacker = e.source;
        this.hurtColor = e.type === 'hull' ? danger : blue;
      }
      if (e.source === id) {
        this.hit = performance.now() + 160;
        this.critical = e.critical;
      }
    }
  }
  text(t, x, y, size = 11, color = white, align = 'left', pixel = false) {
    const c = this.ctx;
    c.textAlign = align;
    c.font = pixel ? size + 'px "Rift Pixel",monospace' : 'bold ' + size + 'px ui-monospace,Menlo,monospace';
    c.fillStyle = color;
    c.fillText(t, Math.round(x), Math.round(y));
  }
  line(points, col, width = 1, fill = false) {
    const c = this.ctx;
    c.beginPath();
    c.moveTo(points[0], points[1]);
    for (let i = 2; i < points.length; i += 2) c.lineTo(points[i], points[i + 1]);
    if (fill) {
      c.fillStyle = col;
      c.fill();
    } else {
      c.lineWidth = width;
      c.strokeStyle = col;
      c.stroke();
    }
  }
  arc(x, y, r, col, width = 1, from = 0, to = tau, ellipse = 1) {
    const c = this.ctx;
    c.beginPath();
    c.ellipse(x, y, r, r * ellipse, 0, from, to);
    c.strokeStyle = col;
    c.lineWidth = width;
    c.stroke();
  }
  plate(x, y, w, h, color = aqua) {
    const coords = [x, y, x + w, y, x + w, y + h - 11, x + w - 11, y + h, x, y + h, x, y];
    this.line(coords, ink, 0, true);
    this.line(coords, '#9ad5ed55');
    this.line([x, y, x + w * 0.31, y], color, 2);
  }
  bar(x, y, w, f, color, h = 5) {
    const c = this.ctx;
    c.fillStyle = '#49627d88';
    c.fillRect(x, y, w, h);
    c.fillStyle = color;
    c.fillRect(x, y, Math.round(w * cap(f || 0)), h);
  }
  // Camera projection drives both the static sight and displaced lead marker.
  project(p) {
    point.copy(p).project(this.a.rig.camera);
    this.x = ((1 + point.x) * this.w) / 2;
    this.y = ((1 - point.y) * this.h) / 2;
    return point.z < 1 && point.z > -1 && this.x > 22 && this.x < this.w - 22 && this.y > 24 && this.y < this.h - 24;
  }
  marker(p, color, label, selected = false, friend = false) {
    const on = this.project(p),
      x = this.x,
      y = this.y;
    if (!on) {
      const angle = Math.atan2(y - this.h / 2, x - this.w / 2) + (point.z > 1 ? Math.PI : 0);
      const dx = Math.cos(angle),
        dy = Math.sin(angle);
      const len = Math.min((this.w * 0.5 - 38) / Math.abs(dx), (this.h * 0.5 - 53) / Math.abs(dy));
      const cx = this.w / 2 + dx * len,
        cy = this.h / 2 + dy * len;
      this.line(
        [cx - 6 * dy, cy + 6 * dx, cx + 11 * dx, cy + 11 * dy, cx + 6 * dy, cy - 6 * dx],
        color,
        selected ? 3 : 2,
      );
      if (selected) this.text(label, cx - 30 * dx, cy - 20 * dy + 4, 11, color, 'center');
      return;
    }
    if (friend) this.line([x - 7, y - 8, x - 7, y - 16, x + 7, y - 16, x + 7, y - 8], color, 2);
    else this.line([x - 8, y - 18, x, y - 11, x + 8, y - 18], color, 2);
    if (selected) {
      this.arc(x, y, 21, color, 1, 0.34, 2.8);
      this.arc(x, y, 21, color, 1, 3.48, 5.95);
    }
    if (label) this.text(label, x, y + 35, 11, color, 'center');
  }
  radar(me, contacts) {
    const { sim, settings: v } = this.a;
    const x = this.w - 108,
      y = this.h - 101,
      r = 77;
    const c = this.ctx;
    c.fillStyle = ink;
    c.beginPath();
    c.ellipse(x, y, r + 7, (r + 7) * 0.72, 0, 0, tau);
    c.fill();
    this.arc(x, y, r, '#8ddce999', 1, 0, tau, 0.63);
    this.arc(x, y, r * 0.55, '#8ddce955', 1, 0, tau, 0.63);
    this.line([x - r, y, x + r, y], '#7bbdff44');
    this.line([x, y - r * 0.63, x, y + r * 0.63], '#7bbdff44');
    inverse.copy(me.quaternion).invert();
    const range = v.radarScale;
    const plot = (o, ship) => {
      pos.subVectors(o.position, me.position).applyQuaternion(inverse);
      const bearing = pos.length();
      pos.multiplyScalar(r / Math.max(range, bearing));
      const px = x + pos.x,
        base = y + pos.z * 0.63,
        py = base - pos.y * 0.56;
      const col = ship ? (hostile(sim, me, o) ? danger : aqua) : '#bfa7ff';
      this.line([px, base, px, py], col + 'b0');
      const sign = pos.y > 0 ? -1 : 1,
        m = ship ? 4 : 2;
      this.line([px - m, py, px, py + sign * m * 1.8, px + m, py, px - m, py], col, 1, ship);
      if (me.target === o.id) this.arc(px, py, 8, gold, 1.5);
    };
    for (const m of sim.world.landmarks) plot(m, false);
    for (const o of contacts) plot(o, true);
    this.line([x - 5, y + 4, x, y - 7, x + 5, y + 4, x, y + 2], white, 1, true);
    const edge = activeRadius(sim.config) - me.position.length();
    if (edge < range) {
      pos.copy(me.position).applyQuaternion(inverse);
      const angle = Math.atan2(pos.z, pos.x);
      this.arc(x, y, r, danger, 3, angle - 0.39, angle + 0.39, 0.63);
    }
    this.text(distance(range) + '  /  RDR', x, y + 73, 10, blue, 'center');
  }
  navigation(me) {
    const { sim, settings: v } = this.a,
      w = this.w;
    if (v.labels)
      for (const m of sim.world.landmarks)
        if (this.project(m.position))
          this.text(
            m.name.toUpperCase() + ' · ' + distance(me.position.distanceTo(m.position)),
            this.x,
            this.y - 30,
            11,
            '#e3ceff',
            'center',
          );
    if (me.position.length() > activeRadius(sim.config) * 0.9) {
      this.text('RIFT INTERFERENCE   /   RETURN', w / 2, 109, 12, danger, 'center', true);
      this.marker(origin, aqua, 'RETURN', true);
    }
  }
  // Only sight graphics are on the canvas at this point. Rasterize the same
  // fleet mesh (never the exhaust or power effects) with the live camera.
  occludeTargeting() {
    const a = this.a;
    if (!a.targeting.settings.shipOcclusion) return;
    const model = a.effects.ships.get(a.id);
    const hull = model?.children[0];
    if (!model?.visible || !hull?.visible || !hull.material.visible) return;

    if (!this.mask) {
      this.mask = new Mesh(hull.geometry, new MeshBasicMaterial({ depthTest: false, depthWrite: false }));
      this.mask.matrixAutoUpdate = false;
    }
    hull.updateWorldMatrix(true, false);
    this.mask.geometry = hull.geometry;
    this.mask.matrix.copy(hull.matrixWorld);
    this.mask.matrixWorldNeedsUpdate = true;

    const renderer = a.game.renderer, c = this.ctx;
    const alpha = renderer.getClearAlpha();
    c.save();
    try {
      renderer.setClearAlpha(0);
      renderer.render(this.mask, a.rig.camera);
      // Match the scaled game buffer to the HUD's independent pixel density.
      c.resetTransform();
      c.globalCompositeOperation = 'destination-out';
      c.drawImage(renderer.domElement, 0, 0, this.canvas.width, this.canvas.height);
    } finally {
      renderer.setClearAlpha(alpha);
      c.restore();
    }
  }
  legacySight(me, contacts) {
    const a = this.a,
      { sim, settings: v } = a,
      w = this.w,
      h = this.h,
      now = performance.now();
    const target = contacts.find((o) => o.id === me.target),
      weapon = weaponStats(me, sim.config);
    if (target) {
      const x = w / 2 - 124,
        d = me.position.distanceTo(target.position);
      this.plate(x, 16, 248, 57, danger);
      this.text(target.name.slice(0, 17), x + 12, 34, 13, white);
      this.text(distance(d), x + 235, 34, 12, gold, 'right');
      this.bar(x + 12, 41, 140, target.shield / target.maxShield, blue);
      this.bar(x + 12, 50, 140, target.health / target.maxHealth, danger);
      this.text(
        me.lock >= 1 ? 'LOCKED' : 'LOCK ' + Math.floor(me.lock * 100) + '%',
        x + 235,
        53,
        11,
        me.lock >= 1 ? aqua : gold,
        'right',
      );
      this.bar(x + 12, 61, 218, me.lock, aqua, 2);
      if (
        v.prediction &&
        weapon.speed &&
        d < weapon.range &&
        !sim.world.blocked(me.position, target.position) &&
        this.project(leadPoint(me, target, weapon.speed, pos))
      )
        this.arc(this.x, this.y, 5, gold, 1.5);
    }
    for (const o of contacts) {
      const chosen = o === target,
        friend = !hostile(sim, me, o);
      this.marker(
        o.position,
        friend ? aqua : chosen ? gold : danger,
        chosen ? distance(me.position.distanceTo(o.position)) : '',
        chosen,
        friend,
      );
    }
    if (!a.rig.free && !a.input.rear) {
      const range = target ? Math.min(weapon.range, me.position.distanceTo(target.position)) : weapon.range;
      pos.set(0, 0, -range).applyQuaternion(me.quaternion).add(me.position);
      const wall = sim.world.sweep(me.position, pos);
      this.project(wall?.point || pos);
      const x = this.x,
        y = this.y;
      for (let i = 0; i < 4; i++) {
        const dx = Math.cos((i * tau) / 4),
          dy = Math.sin((i * tau) / 4);
        const seg = [x + dx * 6, y + dy * 6, x + dx * 14, y + dy * 14];
        this.line(seg, '#010517', 4);
        this.line(seg, white, 2);
        if (this.hit > now)
          this.line(
            [x + 9 * (dx - dy), y + 9 * (dy + dx), x + 15 * (dx - dy), y + 15 * (dy + dx)],
            this.critical ? gold : danger,
            2,
          );
      }
      this.ctx.fillStyle = white;
      this.ctx.fillRect(x - 1, y - 1, 2, 2);
    }
    this.occludeTargeting();
    if (v.radar) this.radar(me, contacts);
    if (this.hurt > now) {
      const attacker = sim.find(this.attacker);
      pos.subVectors(attacker?.position || origin, me.position).applyQuaternion(inverse.copy(me.quaternion).invert());
      const dir = Math.atan2(-pos.y, pos.x);
      this.arc(w / 2, h / 2, 85, this.hurtColor, 4, dir - 0.42, dir + 0.42);
    }
    const threat = sim.projectiles.find((p) => p.target === me.id);
    if (threat) {
      this.plate(w / 2 - 107, h * 0.31 - 19, 214, 30, danger);
      this.text('!  MISSILE INBOUND  !', w / 2, h * 0.31 + 1, 12, danger, 'center', true);
      this.marker(threat.position, danger, '');
    }
  }
  draw(dt) {
    const a = this.a,
      { sim, settings: v, net: n, me } = a,
      { width, height, x, y } = a.game.viewport,
      canvas = this.canvas,
      c = this.ctx;
    const dpr = Math.min(2, devicePixelRatio);
    const scale = Math.max(
      0.46,
      Math.min(width / 970, height / 575, (+document.documentElement.dataset.uiScale || 1.1) / 1.1),
    );
    this.deviceScale = scale * dpr;
    const w = (this.w = width / scale),
      h = (this.h = height / scale);
    if (
      canvas.width !== Math.round(width * dpr) ||
      canvas.height !== Math.round(height * dpr) ||
      width !== this.cssWidth ||
      height !== this.cssHeight ||
      x !== this.left ||
      y !== this.top
    ) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      Object.assign(canvas.style, { left: x + 'px', top: y + 'px', width: width + 'px', height: height + 'px' });
      this.cssWidth = width;
      this.cssHeight = height;
      this.left = x;
      this.top = y;
    }
    c.setTransform(scale * dpr, 0, 0, scale * dpr, 0, 0);
    c.clearRect(0, 0, w, h);
    if (a.clean) return;
    const now = performance.now(),
      config = sim.config;
    if (!a.running) {
      if (a.targeting.sample) a.targeting.draw(this, dt);
      const winner = sim.find(sim.winner)?.name || sim.winner;
      const status =
        n?.status === 'countdown'
          ? 'LAUNCH IN ' + Math.ceil(n.countdown)
          : winner
            ? winner === 'Draw'
              ? 'DRAW'
              : winner + ' WINS'
            : 'THE CRUCIBLE';
      if (n?.status === 'countdown' || winner) {
        this.plate(w / 2 - 175, 18, 350, 46, gold);
        this.text(status, w / 2, 47, 14, gold, 'center');
      }
      const size = Math.min(38, Math.floor((width - 440) / scale / Math.max(12, status.length)));
      if (size > 13) {
        const fade = c.createLinearGradient(0, h - 208, 0, h);
        fade.addColorStop(0, '#02041800');
        fade.addColorStop(1, '#020418ed');
        c.fillStyle = fade;
        c.fillRect(0, h - 208, w, 208);
        c.shadowColor = '#01020c';
        c.shadowBlur = 12;
        this.text(
          n?.room
            ? 'PRIVATE ROOM    /    ' + n.room
            : 'R I F T   P I R A T E S     /     T E S T I N G   G R O U N D S',
          42,
          h - 134,
          13,
          aqua,
        );
        this.text(status, 40, h - 76, Math.max(15, size), white, 'left', true);
        this.text(
          winner
            ? 'MATCH COMPLETE    /    ' + config.mode.toUpperCase()
            : 'OPEN SPACE COMBAT ARENA    +    KESTREL REACH',
          43,
          h - 42,
          15,
          gold,
        );
        c.shadowBlur = 0;
      }
      return;
    }
    // Composite sights before any flight instruments, navigation or match UI.
    if (!me.dead) a.targeting.draw(this, dt);
    else if (a.targeting.frame.ready) a.targeting.reset();
    const timed = config.timeLimit && ['Duel', 'Free-for-all', 'Team Deathmatch'].includes(config.mode);
    const team = config.mode === 'Team Deathmatch';
    this.plate(22, 17, 252, 66);
    this.text(config.mode.toUpperCase(), 35, 39, 11, aqua, 'left', true);
    this.text(clock(timed ? Math.max(0, config.timeLimit - sim.time) : sim.time), 259, 39, 14, white, 'right');
    const leader = sim.ships.reduce((p, q) => (q.kills > p.kills ? q : p), me);
    const score = team
      ? 'T1  ' + sim.teamScores[1] + '    /    ' + sim.teamScores[2] + '  T2'
      : me.kills + ' K   ' + me.deaths + ' D';
    this.text(score, 35, 63, 13);
    this.text(
      n ? n.ping + ' MS' : v.fps ? Math.round(a.fps) + ' FPS' : config.assist.toUpperCase(),
      258,
      63,
      11,
      gold,
      'right',
    );
    if (config.mode === 'Training')
      this.text(
        Math.round(me.dps) + ' DPS   ' + Math.round((me.hits * 100) / Math.max(1, me.shots)) + '% ACC',
        32,
        104,
        13,
        aqua,
      );
    else if (team) this.text('YOUR TEAM  ' + me.team + '   /   FIRST TO ' + config.scoreLimit, 32, 104, 12, aqua);
    else if (sim.ships.length > 1)
      this.text('LEAD  ' + leader.name + '  ' + leader.kills + ' / ' + config.scoreLimit, 32, 104, 12, white);
    if (!me.dead) {
      this.navigation(me);
      const cooldown = (n) => (n ? Math.ceil(n) + 's' : 'READY');
      const armor = me.armorTime ? me.armorTime.toFixed(1) + 's' : cooldown(me.armorCooldown);
      this.plate(22, h - 170, 266, 29);
      this.text('1 ARMOR ' + armor, 34, h - 151, 11, me.armorTime ? '#dd9cff' : white);
      if (a.powers.authorized && !a.net)
        this.text(
          '2 ULTRA ' + (me.ultraActive ? 'ON' : cooldown(me.ultraCooldown)),
          138,
          h - 151,
          11,
          me.ultraActive ? aqua : white,
        );
      if (config.godMode && !a.net) this.text('GOD', 274, h - 151, 11, gold, 'right', true);
    }
    this.plate(22, h - 137, 266, 109);
    this.text(me.classId.toUpperCase(), 36, h - 114, 11, white, 'left', true);
    this.text(Math.round(me.velocity.length()) + ' M/S', 272, h - 113, 14, me.boosting ? gold : white, 'right');
    const meter = (i, name, current, max, color) => {
      const y = h - 91 + i * 22;
      this.text(name, 36, y, 11, color);
      this.bar(86, y - 8, 137, current / max, color, 7);
      this.text(Math.ceil(current), 272, y, 12, white, 'right');
    };
    meter(0, 'SHIELD', me.shield, me.maxShield, blue);
    meter(1, 'HULL', me.health, me.maxHealth, aqua);
    meter(2, 'BOOST', me.boost * 100, 100, gold);
    for (let i = 0; i < 2; i++) {
      const x = w / 2 - 176 + i * 181,
        name = i ? me.secondary : me.primary;
      this.plate(x, h - 90, 168, 48, i ? gold : blue);
      this.text((i ? '02   ' : '01   ') + name.toUpperCase(), x + 12, h - 68, 13);
      this.bar(
        x + 12,
        h - 58,
        139,
        1 - (i ? me.secondaryCooldown : me.cooldown) / weaponStats(me, config, name).interval,
        i ? gold : blue,
        4,
      );
    }
    const keys = a.input.map,
      code = (k) => keys[k].replace('Key', '').replace('Left', '').toUpperCase();
    if (v.hints && !a.windows.state.pins.length)
      this.text(
        a.input.device === 'pad'
          ? 'LT BOOST   RT FIRE   B ALT   X LOCK   Y CYCLE   START MENU'
          : [
              code('forward') + ' THRUST',
              code('rollLeft') + '/' + code('rollRight') + ' ROLL',
              code('boost') + ' BOOST',
              code('cycle') + ' TARGET',
              'ESC MENU',
            ].join('   '),
        w / 2,
        h - 17,
        11,
        '#b2cdda',
        'center',
      );
    if (v.feed)
      this.feed.forEach((f, i) => {
        if (now - f.time < 5000) this.text(f.text, w - 24, 100 + 18 * i, 13, gold, 'right');
      });
    if (me.dead) {
      this.plate(w / 2 - 207, h * 0.41, 414, 101, danger);
      this.text(
        'DESTROYED BY ' + (sim.find(me.lastAttacker)?.name || 'RIFT'),
        w / 2,
        h * 0.41 + 28,
        14,
        danger,
        'center',
      );
      this.text(
        Object.entries(me.breakdown)
          .map(([k, d]) => k + ' ' + Math.round(d))
          .join('  ')
          .slice(0, 52),
        w / 2,
        h * 0.41 + 52,
        12,
        white,
        'center',
      );
      this.text('RESPAWN   ' + Math.ceil(me.respawn), w / 2, h * 0.41 + 80, 13, aqua, 'center', true);
    }
    if (n && v.fps) this.text(Math.round(a.fps) + ' FPS', w - 28, 77, 11, aqua, 'right');
    const alert = a.menu
      ? n
        ? 'MENU   /   MATCH LIVE'
        : 'PAUSED'
      : a.paused
        ? 'PAUSED'
        : a.rig.free
          ? 'SPECTATOR'
          : a.input.rear
            ? 'REAR VIEW'
            : this.until > now
              ? this.notice
              : me.protection > 0
                ? 'SPAWN SHIELD  ' + me.protection.toFixed(1)
                : '';
    if (alert && !a.targeting.scenarios.reference) this.text(alert, w / 2, h * 0.23, 13, gold, 'center');
    if (me.boosting && !v.reducedMotion && v.motion > 0) {
      for (let i = 0; i < 32; i++) {
        const t = i * 2.399,
          u = 0.57 + ((i * 0.313 + a.animationTime * 1.7) % 0.35);
        const dx = w * 0.6 * Math.cos(t),
          dy = h * 0.63 * Math.sin(t);
        this.line(
          [w / 2 + u * dx, h / 2 + u * dy, w / 2 + (u + 0.11) * dx, h / 2 + (u + 0.11) * dy],
          '#fff5cc66',
          v.motion,
        );
      }
    }
  }
  dispose() {
    this.mask?.material.dispose();
    this.canvas.remove();
  }
}
