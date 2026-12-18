import { Group, Mesh, MeshBasicMaterial } from 'three';

// HUD pixels stay independent of adaptive resolution. Both modes use the
// same logical view, including when a docked workspace reserves screen space.
export function beginSight(hud, { width, height, x, y }) {
  const { canvas, ctx: c } = hud;
  const surface = c.canvas;
  const dpr = Math.min(2, devicePixelRatio);
  const scale = Math.max(
    0.46,
    Math.min(width / 970, height / 575, (+document.documentElement.dataset.uiScale || 1.1) / 1.1),
  );
  hud.deviceScale = scale * dpr;
  hud.w = width / scale;
  hud.h = height / scale;
  if (
    surface.width !== Math.round(width * dpr) ||
    surface.height !== Math.round(height * dpr) ||
    width !== hud.cssWidth ||
    height !== hud.cssHeight ||
    x !== hud.left ||
    y !== hud.top
  ) {
    surface.width = Math.round(width * dpr);
    surface.height = Math.round(height * dpr);
    Object.assign(canvas.style, { left: x + 'px', top: y + 'px', width: width + 'px', height: height + 'px' });
    hud.cssWidth = width;
    hud.cssHeight = height;
    hud.left = x;
    hud.top = y;
  }
  c.setTransform(scale * dpr, 0, 0, scale * dpr, 0, 0);
  return scale;
}

// The world pass overwrites this scratch render immediately. Only targeting
// has been drawn to the transparent canvas. No pixels of the ship are edited.
export class HullMask {
  constructor() {
    this.group = new Group();
    this.material = new MeshBasicMaterial({ depthTest: false, depthWrite: false });
    this.copyMesh = (hull) => {
      if (!hull.isMesh || !hull.material.visible) return;
      let mesh = this.group.children[this.count++];
      if (!mesh) {
        mesh = new Mesh(hull.geometry, this.material);
        mesh.matrixAutoUpdate = false;
        this.group.add(mesh);
      }
      mesh.visible = true;
      mesh.geometry = hull.geometry;
      mesh.matrix.copy(hull.matrixWorld);
      mesh.matrixWorldNeedsUpdate = true;
    };
  }

  apply(hud, renderer, camera, hull) {
    if (!hull?.visible || hull.parent?.visible === false) return;
    this.count = 0;
    hull.updateWorldMatrix(true, true);
    hull.traverseVisible(this.copyMesh);
    if (!this.count) return;
    for (let i = this.count; i < this.group.children.length; i++) this.group.children[i].visible = false;

    const c = hud.ctx;
    const alpha = renderer.getClearAlpha();
    c.save();
    try {
      renderer.setClearAlpha(0);
      renderer.render(this.group, camera);
      c.resetTransform();
      c.globalCompositeOperation = 'destination-out';
      c.drawImage(renderer.domElement, 0, 0, c.canvas.width, c.canvas.height);
    } finally {
      renderer.setClearAlpha(alpha);
      c.restore();
    }
  }
}
