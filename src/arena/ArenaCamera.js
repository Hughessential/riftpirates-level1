import { PerspectiveCamera, Vector3, Quaternion, Euler } from 'three';

const rear = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI);
const point = new Vector3(),
  local = new Vector3(),
  inverse = new Quaternion();
const rotation = new Euler(0, 0, 0, 'YXZ'),
  offset = new Quaternion();
const smooth = (rate, dt) => 1 - Math.exp(-rate * dt);

export class ArenaCamera {
  constructor() {
    this.camera = new PerspectiveCamera(66, 1, 0.6, 40000);
    this.heading = new Quaternion();
    this.impact = this.pull = this.lastSpeed = 0;
    this.shake = new Vector3();
  }
  update(arena, ship, dt, controls) {
    const camera = this.camera,
      s = arena.settings;
    const { width, height } = arena.game.viewport;
    const speed = ship.velocity.length();
    const response = s.reducedMotion ? 0 : s.motion;
    const impulse = Math.min(1, Math.max(-1, (speed - this.lastSpeed) / 40));
    this.lastSpeed = speed;
    this.pull += ((ship.boosting ? 1 : 0) - this.pull) * smooth(6, dt);
    this.impact *= Math.exp(-8 * dt);
    camera.aspect = width / height;
    const free = (this.free = s.camera === 'Spectator' || arena.inspect);
    if (free) {
      camera.quaternion.multiply(
        offset.setFromEuler(
          rotation.set((controls.pitch || 0) * dt * 2, -(controls.yaw || 0) * dt * 2, -(controls.roll || 0) * dt * 2),
        ),
      );
      camera.position.addScaledVector(
        point
          .set(controls.strafe || 0, controls.lift || 0, -(controls.forward || 0))
          .applyQuaternion(camera.quaternion),
        dt * (controls.boost ? 1400 : 250),
      );
      camera.fov = s.fov;
      this.snap = true;
    } else {
      const reverse = arena.input.rear;
      const cockpit = (this.first = s.camera === 'First person' && !ship.dead);
      const snap = this.snap || this.reverse !== reverse || this.subject !== ship.id || cockpit;
      this.snap = false;
      this.reverse = reverse;
      this.subject = ship.id;
      // Lag is bounded to one short rotation. Never reconstruct up from a world axis.
      if (snap) this.heading.copy(ship.quaternion);
      else {
        this.heading.slerp(ship.quaternion, smooth(25 + 35 * s.rollFollow, dt));
        const lag = this.heading.angleTo(ship.quaternion);
        if (lag > 0.14) this.heading.slerp(ship.quaternion, 1 - 0.14 / lag);
      }
      camera.quaternion.copy(this.heading);
      if (reverse) camera.quaternion.multiply(rear);
      local.copy(ship.velocity).applyQuaternion(inverse.copy(camera.quaternion).invert());
      const distance = s.distance * (s.camera === 'Close' ? 0.73 : s.camera === 'Wide' ? 1.5 : 1);
      const pull = response * (this.pull * 0.26 + Math.min(speed / 3200, 0.13) + impulse * 0.04);
      point.set(
        Math.max(-4, Math.min(4, -local.x * 0.01)) * response,
        distance * 0.29 - local.y * 0.003 * response,
        distance * (1 + pull),
      );
      if (cockpit) point.set(0, 0, 0);
      point.applyQuaternion(camera.quaternion).add(ship.position);
      const obstruction = arena.sim.world.sweep(ship.position, point, 1.1);
      if (obstruction) point.lerpVectors(ship.position, point, Math.max(0, obstruction.t - 0.04));
      this.hideHull = point.distanceToSquared(ship.position) < 15 * 15;
      camera.position.copy(point);
      if (this.impact > 0.01 && response)
        camera.position.addScaledVector(this.shake.randomDirection(), this.impact * s.shake * response * 1.8);
      const fov = s.fov + this.pull * 10 * response;
      camera.fov += (fov - camera.fov) * (snap ? 1 : smooth(12, dt));
    }
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }
}
