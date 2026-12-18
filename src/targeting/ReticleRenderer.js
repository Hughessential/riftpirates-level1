// All geometry in reference pixels at 1672 × 940. Projected points stay in
// logical HUD pixels. The canvas owns device pixel ratio and UI scaling.
const rad = Math.PI / 180;
const axes = [-1, 1];
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const segment = (path, x, y, u, v) => {
  path.moveTo(x, y);
  path.lineTo(u, v);
};
const geometryKeys = [
  'width',
  'height',
  'cornerLength',
  'chamfer',
  'cornerGap',
  'accentOffset',
  'accentLength',
  'wingLength',
  'wingGap',
  'tickGap',
  'tickLength',
  'arcRadius',
  'arcAngle',
  'arcCount',
  'arcGap',
  'arcIndex',
  'diamondSize',
  'diamondMin',
  'diamondMax',
  'diamondAspect',
  'diamondGap',
  'plusSize',
];

export function stroke(c, path, color, weight, s, contrast = s.outline) {
  if (weight <= 0) return;
  if (contrast || s.highContrast) {
    c.lineWidth = weight + 2 * (contrast + (s.highContrast ? 1.5 : 0));
    c.strokeStyle = s.outlineColor;
    c.stroke(path);
  }
  c.strokeStyle = color;
  c.lineWidth = weight;
  c.stroke(path);
}

function paths(s) {
  const p = {};
  for (const name of [
    'corners',
    'insets',
    'wings',
    'ticks',
    'arc',
    'gauge',
    'index',
    'diamond',
    'plus',
    'precision',
    'energy',
    'missile',
    'notches',
  ])
    p[name] = new Path2D();
  const x = s.width / 2,
    y = s.height / 2;
  const bevel = Math.min(s.chamfer, x - 1, y - 1);
  const lenX = clamp(s.cornerLength - s.cornerGap, bevel, x - 2);
  const lenY = clamp(s.cornerLength - s.cornerGap, bevel, y - 2);
  const r = (p.radius = clamp(s.diamondSize, Math.min(s.diamondMin, s.diamondMax), s.diamondMax) * 0.5);
  const ry = r * s.diamondAspect;
  const gap = Math.min(0.38, s.diamondGap / (2 * Math.min(r, ry)));
  for (const i of axes) {
    for (const j of axes) {
      p.corners.moveTo(i * (x - lenX), j * y);
      p.corners.lineTo(i * (x - bevel), j * y);
      p.corners.lineTo(i * x, j * (y - bevel));
      p.corners.lineTo(i * x, j * (y - lenY));
      const d = bevel / 2 + s.accentOffset * Math.SQRT1_2,
        l = Math.min((s.accentLength * Math.SQRT1_2) / 2, d);
      segment(p.insets, i * (x - d - l), j * (y - d + l), i * (x - d + l), j * (y - d - l));
      // Small splits at each cardinal vertex keep both centers legible when nested.
      const lip = Math.min(2.5, r * gap, ry * gap);
      p.diamond.moveTo(i * (gap * r - 0.25 * lip), j * (ry - 1.8 * lip));
      p.diamond.lineTo(i * gap * r, j * (1 - gap * 0.45) * ry);
      p.diamond.lineTo(i * (1 - gap * 0.45) * r, j * gap * ry);
      p.diamond.lineTo(i * (r - 1.8 * lip), j * (gap * ry - 0.25 * lip));
      segment(p.precision, i * (x + 5), j * 12, i * (x + 12), j * 12);
      segment(p.notches, i * (x - 5), j * (y - lenY + 3), i * (x - 5), j * (y - lenY + 10));
      segment(p.energy, i * (x + 5), j * (y - bevel - 5), i * (x + 5), j * (y - bevel - 15));
    }
    const wing = x + s.wingGap;
    if (s.wingLength) {
      segment(p.wings, i * wing, -3, i * (wing + s.wingLength), -3);
      segment(p.wings, i * wing, 2, i * (wing + s.wingLength * 0.8), 2);
    }
    p.wings.moveTo(i * (x - 1), -2.6);
    p.wings.lineTo(i * (x + 1.6), 0);
    p.wings.lineTo(i * (x - 1), 2.6);
    p.wings.lineTo(i * (x - 3.6), 0);
    p.wings.closePath();
    segment(p.ticks, i * s.tickGap, 0, i * (s.tickGap + s.tickLength), 0);
    segment(p.ticks, 0, i * s.tickGap, 0, i * (s.tickGap + s.tickLength));
    segment(p.precision, i * 4, 0, i * 7, 0);
    segment(p.missile, i * (x + 9), -12, i * (x + 15), 0);
    segment(p.missile, i * (x + 15), 0, i * (x + 9), 12);
  }
  segment(p.plus, 0, -s.plusSize / 2, 0, s.plusSize / 2);
  segment(p.plus, -s.plusSize / 2, 0, s.plusSize / 2, 0);
  const angle = rad * s.arcAngle,
    slice = angle / s.arcCount;
  const gapAngle = Math.min(slice * 0.91, s.arcGap / s.arcRadius);
  for (let k = 0; k < s.arcCount; k++) {
    const from = Math.PI / 2 - angle / 2 + k * slice + gapAngle / 2;
    if (Math.abs(k + 0.5 - s.arcCount / 2) * slice < angle * 0.19) continue;
    p.arc.moveTo(Math.cos(from) * s.arcRadius, Math.sin(from) * s.arcRadius);
    p.arc.arc(0, 0, s.arcRadius, from, from + slice - gapAngle);
  }
  // Four longer green segments separated by a vertical index on the centerline.
  for (let k = -2; k < 2; k++) {
    const a = Math.PI / 2 + angle * 0.098 * k + gapAngle * 0.65;
    p.gauge.moveTo(Math.cos(a) * s.arcRadius, Math.sin(a) * s.arcRadius);
    p.gauge.arc(0, 0, s.arcRadius, a, a + angle * 0.098 - gapAngle * 1.3);
  }
  segment(p.index, 0, s.arcRadius - s.arcIndex / 2, 0, s.arcRadius + s.arcIndex / 2);
  return p;
}

export class ReticleRenderer {
  constructor() {
    this.cache = {};
  }

  draw(c, f, s) {
    let dirty = !this.paths;
    for (const key of geometryKeys)
      if (this.cache[key] !== s[key]) {
        this.cache[key] = s[key];
        dirty = true;
      }
    if (dirty) this.paths = paths(s);
    const p = this.paths;
    c.save();
    c.lineCap = 'butt';
    c.lineJoin = 'miter';
    c.miterLimit = 2;
    c.globalAlpha = s.opacity;
    if (s.primary && s.secondary && f.showFar && !f.aligned && s.dots) this.dots(c, f, s, p);
    if (s.secondary && f.showFar) this.diamond(c, f, s, p);
    if (s.primary) this.primary(c, f, s, p);
    if (s.hits && f.hit) this.hits(c, f, s);
    c.restore();
  }

  at(c, point, f, s) {
    const px = f.deviceScale;
    c.translate(s.snap ? Math.round(point.x * px) / px : point.x, s.snap ? Math.round(point.y * px) / px : point.y);
    c.scale(f.scale, f.scale);
  }

  primary(c, f, s, p) {
    c.save();
    this.at(c, f.near, f, s);
    c.globalAlpha *= s.primaryOpacity;
    const strength = f.confirm;
    const lime = strength > 0.02 ? s.alignedColor : s.lime;
    const t = s.thickness;
    c.save();
    // Only the frame can bank, expand and recoil. Ticks and aiming point
    // remain centered on the current projected ray.
    c.rotate(s.rotation * rad + f.bank);
    c.scale(f.expansion, f.expansion);
    if (s.glow) {
      c.shadowColor = lime;
      c.shadowBlur = 5 * s.glowIntensity * f.deviceScale * f.scale;
    }
    stroke(c, p.corners, s.white, t * s.cornerThickness, s);
    stroke(c, p.insets, lime, t * s.accentWidth * (1 + strength * 0.27), s);
    stroke(c, p.wings, s.white, t * s.stroke, s);
    if (f.special || f.profile === 'Plasma') stroke(c, p.energy, s.specialColor, t * 3, s);
    if (f.profile === 'Railgun' || f.profile === 'Beam') stroke(c, p.precision, s.white, t * 1.6, s);
    if (f.profile === 'Scatter') stroke(c, p.notches, s.lime, t * 3, s);
    if (f.profile === 'Missile') stroke(c, p.missile, f.locked ? s.lockedColor : s.amber, t * 2, s);
    c.translate(0, strength * 2);
    stroke(c, p.arc, s.white, t * s.arcWidth * 0.82, s);
    stroke(c, p.gauge, lime, t * s.arcWidth * (1.72 + strength * 0.48), s);
    stroke(c, p.index, lime, t * (4 + strength), s);
    if (
      s.chargeIntensity &&
      f.cooldown > 0 &&
      (f.profile === 'Missile' || f.profile === 'Railgun' || f.profile === 'Plasma')
    ) {
      const path = new Path2D();
      const start = Math.PI / 2 - s.arcAngle * rad * 0.5;
      path.arc(0, 0, s.arcRadius - 7, start, start + s.arcAngle * rad * (1 - f.cooldown));
      stroke(c, path, f.profile === 'Plasma' ? s.specialColor : s.white, t * 1.6 * s.chargeIntensity, s);
    }
    c.restore();
    if (!f.nested || !s.secondary) stroke(c, p.ticks, s.white, s.stroke * t, s);
    if (s.centerDot) {
      c.globalAlpha *= s.dotOpacity;
      c.beginPath();
      c.arc(0, 0, s.dotRadius * (f.profile === 'Railgun' ? 1.26 : 1) * (1 + strength * 0.45), 0, Math.PI * 2);
      c.lineWidth = 2 * s.outline + (s.highContrast ? 3 : 0);
      if (s.outline || s.highContrast) {
        c.strokeStyle = s.outlineColor;
        c.stroke();
      }
      c.fillStyle = strength ? s.alignedColor : s.centerColor;
      c.fill();
    }
    c.restore();
  }

  diamond(c, f, s, p) {
    c.save();
    this.at(c, f.far, f, s);
    c.globalAlpha *= s.diamondOpacity;
    c.rotate(s.diamondRotation * rad);
    if (s.glow) {
      c.shadowColor = s.green;
      c.shadowBlur = 5 * s.diamondGlow * f.deviceScale * f.scale;
    }
    const color = f.aligned && f.confirm ? s.alignedColor : s.green;
    const border = s.diamondOutline * s.diamondContrast;
    stroke(c, p.diamond, color, s.diamondStroke * s.thickness, s, border);
    if (!f.nested || !s.primary || !s.centerDot) stroke(c, p.plus, color, s.plusStroke * s.thickness, s, border);
    else {
      const path = new Path2D();
      const inner = s.dotRadius + 3;
      for (const i of axes) {
        segment(path, i * inner, 0, i * (inner + s.plusSize * 0.32), 0);
        segment(path, 0, i * inner, 0, i * (inner + s.plusSize * 0.32));
      }
      stroke(c, path, color, s.plusStroke * s.thickness, s, border);
    }
    c.restore();
  }

  dots(c, f, s, p) {
    const { near, far, scale, separation } = f;
    if (separation < 0.01) return;
    const dx = (far.x - near.x) / separation,
      dy = (far.y - near.y) / separation;
    const bound = Math.min((s.width * 0.5) / Math.abs(dx), (s.height * 0.5) / Math.abs(dy));
    // Include the wings and the lower gauge for near-horizontal and
    // downward separations, where marks could otherwise touch the frame.
    const wing = Math.abs(dy) < 0.12 ? s.width * 0.5 + s.wingGap + s.wingLength : 0;
    const gauge = dy > Math.cos((rad * s.arcAngle) / 2) ? s.arcRadius + s.arcIndex / 2 : 0;
    const start = Math.max(bound * f.expansion + s.nearPadding, (Math.max(wing, gauge) + s.dotStart + 3) * f.expansion);
    const end = separation / scale - p.radius / (Math.abs(dx) + Math.abs(dy) / s.diamondAspect) - s.farPadding;
    const room = end - start;
    if (room <= 0) return;
    const count = s.autoDots
      ? clamp(1 + Math.floor(room / s.dotSpacing), Math.min(s.minDots, s.maxDots), s.maxDots)
      : s.dotCount;
    c.save();
    c.translate(near.x, near.y);
    c.scale(scale, scale);
    c.globalAlpha *= s.dotsOpacity * clamp(room / Math.max(1, s.dotFade), 0, 1);
    const travel = s.dotTravel && !f.reduced ? Math.sin(f.time * s.dotSpeed * 2 * Math.PI) * 0.18 : 0;
    c.beginPath();
    for (let i = 0; i < count; i++) {
      const t = count === 1 ? 0.5 : i / (count - 1);
      const d = start + room * clamp(t * (1.32 - 0.32 * t) + (travel * s.dotSpacing) / room, 0, 1);
      const radius = Math.min(s.dotStart + (s.dotEnd - s.dotStart) * Math.pow(t, s.dotTaper), room / (count * 1.55));
      c.moveTo(dx * d + radius, dy * d);
      c.arc(dx * d, dy * d, radius, 0, 2 * Math.PI);
    }
    c.strokeStyle = s.outlineColor;
    c.lineWidth = 2 * s.outline + (s.highContrast ? 2 : 0);
    if (s.outline || s.highContrast) c.stroke();
    c.fillStyle = s.dotsColor;
    c.fill();
    c.restore();
  }

  hits(c, f, s) {
    const h = f.hit;
    const k = clamp(h.age / s.hitDuration, 0, 1),
      t = Math.min(1, k * s.hitSpeed);
    const shield = h.type === 'shield' || h.type === 'break';
    const impact =
      h.type === 'break'
        ? s.breakIntensity
        : shield
          ? s.shieldIntensity
          : h.type === 'kill'
            ? s.killIntensity
            : h.type === 'critical'
              ? s.criticalIntensity
              : 1;
    const col = shield
      ? s.shieldColor
      : h.type === 'critical'
        ? s.criticalColor
        : h.type === 'weakpoint'
          ? s.alignedColor
          : h.type === 'hit'
            ? s.white
            : s.hullColor;
    c.save();
    this.at(c, f.near, f, s);
    c.globalAlpha *= Math.min(1, impact * (1 - k * k));
    const radius = s.hitSize * (1 + (f.reduced ? 0 : h.type === 'break' ? t * 0.7 : (1 - t) * 0.35));
    const path = new Path2D();
    for (const i of axes)
      for (const j of axes) {
        segment(path, i * radius, j * radius, i * (radius + 7), j * (radius + 7));
        if (h.type === 'critical' || h.type === 'kill' || h.missile)
          segment(path, i * (radius + 6), j * radius, i * (radius + 12), j * (radius + 6));
        if (shield) segment(path, i * radius, j * (radius + 6), i * radius, j * (radius + 11));
      }
    stroke(c, path, col, (h.type === 'hit' ? 2 : 3) * s.thickness, s);
    c.restore();
  }
}
