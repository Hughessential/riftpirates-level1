import { clamp, damp } from '../core/Utils.js';
import { ARENA } from '../player/Player.js';

// Deterministic position steps only. EnemySpawner still owns the clocks,
// rotation, decisions, status effects, random repositioning and attacks.
// The campaign sight can advance a private copy of a formation for a lead.
export const formations = {
  intercept(ship, p, dt) {
    // Imported recon craft fly a banking figure-eight toward the player's
    // lane, then peel out. Their noses stay forward instead of drone-spinning.
    const tx = clamp(p.x * 0.6 + Math.sin(ship.phase * 1.5) * 10, ARENA.minX + 3, ARENA.maxX - 3);
    const ty = clamp(p.y * 0.4 + 3 + Math.sin(ship.phase * 2.1) * 4, -5, 11);
    ship.x = damp(ship.x, tx, 1.2, dt);
    ship.y = damp(ship.y, ty, 1.1, dt);
    ship.z = damp(ship.z, ship.fz + Math.sin(ship.phase * 0.85) * 7, 1.4, dt);
  },
  dive(ship, p, dt) {
    // fast scout: closes toward the player, weaving
    const tx = p.x + Math.sin(ship.phase * 1.4) * 6;
    const ty = p.y + Math.cos(ship.phase * 1.1) * 4;
    ship.x = damp(ship.x, tx, 1.1, dt);
    ship.y = damp(ship.y, ty, 0.9, dt);
    ship.z = damp(ship.z, ship.fz, 1.4, dt);
  },
  hold(ship, p, dt) {
    // fly to the formation point and hover there
    ship.x = damp(ship.x, ship.fx + Math.sin(ship.phase * 0.8) * 2, 1.6, dt);
    ship.y = damp(ship.y, ship.fy + Math.cos(ship.phase * 0.6) * 1.5, 1.4, dt);
    ship.z = damp(ship.z, ship.fz, 1.8, dt);
  },
  strafe(ship, p, dt) {
    // elite: holds range and slides laterally, reversing at the arena edge
    ship.fx += ship.strafeDir * ship.type.speed * dt;
    if (ship.fx > ARENA.maxX - 3 || ship.fx < ARENA.minX + 3) ship.strafeDir *= -1;
    ship.fx = clamp(ship.fx, ARENA.minX + 3, ARENA.maxX - 3);
    ship.x = damp(ship.x, ship.fx, 2.4, dt);
    ship.y = damp(ship.y, ship.fy + Math.sin(ship.phase * 1.3) * 2.5, 1.6, dt);
    ship.z = damp(ship.z, ship.fz, 1.8, dt);
  },
};
