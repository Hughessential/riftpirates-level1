// Primary bolts are launched in campaign coordinates. The rendered bank
// belongs to the hull, never to the direction of a projectile.
export const MUZZLE_X = 1.15;
export const MUZZLE_Y = 0.05;
export const MUZZLE_Z = -1.6;
export const AIM_Z = -90;
export const BOLT_LIFE = 2.6;

export function primaryAim(player, target, cursor, fallback) {
  if (cursor) return cursor;
  if (target?.pos?.z < -2) return target.pos;
  fallback.x = player.x;
  fallback.y = player.y + MUZZLE_Y;
  fallback.z = AIM_Z;
  return fallback;
}

export function outsidePlayerRange(point) {
  return point.z < -155 || point.z > 30 || Math.abs(point.x) > 95 || Math.abs(point.y) > 70;
}
