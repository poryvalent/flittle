import { createLetterSolids } from './rover-letter-solids.js';

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

/** Gentle physical lettering. Coordinates and velocities match rover-driver. */
export function createWordmarkPhysics({
  stage, element, parts, onWake = () => {}, reducedMotion = false,
}) {
  const glyphs = Array.from(parts || element?.querySelectorAll('[data-wordmark-part]') || [], (node, index) => ({
    node, index, mascot: Boolean(node.querySelector('img,svg')),
    x: 0, y: 0, angle: 0, vx: 0, vy: 0, angularVelocity: 0,
    cooldown: 0, bounds: null, painted: '',
  }));
  let destroyed = false;
  let bounds = [];
  const solids = createLetterSolids(element, glyphs, resize);
  solids?.listen(onWake);
  const prefersLessMotion = () => typeof reducedMotion === 'function'
    ? reducedMotion()
    : reducedMotion && typeof reducedMotion === 'object' ? reducedMotion.matches : Boolean(reducedMotion);

  function paint(glyph) {
    const values = `${glyph.x.toFixed(3)},${glyph.y.toFixed(3)},${glyph.angle.toFixed(3)}`;
    if (glyph.painted === values) return;
    glyph.node.style.setProperty('--bump-x', `${glyph.x.toFixed(3)}px`);
    glyph.node.style.setProperty('--bump-y', `${glyph.y.toFixed(3)}px`);
    glyph.node.style.setProperty('--bump-angle', `${glyph.angle.toFixed(3)}deg`);
    glyph.painted = values;
  }

  function clear(glyph) {
    glyph.x = glyph.y = glyph.angle = glyph.vx = glyph.vy = glyph.angularVelocity = 0;
    glyph.cooldown = 0;
    paint(glyph);
  }

  function resize() {
    if (destroyed || !stage) return;
    solids?.resize();
    // Neutralise every letter together, measure once, then restore its pose.
    // Using animated rects as home positions would make the lettering drift.
    for (const glyph of glyphs) {
      glyph.node.style.setProperty('--bump-x', '0px');
      glyph.node.style.setProperty('--bump-y', '0px');
      glyph.node.style.setProperty('--bump-angle', '0deg');
    }
    const stageRect = stage.getBoundingClientRect();
    const measurements = glyphs.map(glyph => glyph.node.getBoundingClientRect());
    measurements.forEach((rect, index) => {
      const glyph = glyphs[index];
      const left = rect.left - stageRect.left + stage.scrollLeft - stage.clientLeft;
      const top = rect.top - stageRect.top + stage.scrollTop - stage.clientTop;
      const ink = glyph.inkBox || { x:0, y:0, width:1, height:1 };
      glyph.bounds = {
        left:left+rect.width*ink.x, top:top+rect.height*ink.y,
        width:rect.width*ink.width, height:rect.height*ink.height,
      };
      const limit = clamp(rect.width * .24, 12, 42);
      glyph.x = clamp(glyph.x, -limit, limit);
      glyph.y = clamp(glyph.y, -limit, limit);
      glyph.painted = '';
    });
    // Collision geometry stays anchored while the artwork recoils.
    bounds = glyphs.map(glyph => glyph.bounds);
    for (const glyph of glyphs) paint(glyph);
    onWake();
  }

  function bump(index, x, y, dx, dy) {
    const glyph = glyphs[index], length = Math.hypot(dx,dy);
    if (!glyph?.bounds || !length || glyph.cooldown || prefersLessMotion()) return;
    const box = glyph.bounds;
    const nx = dx/length, ny = dy/length;
    const impulse = glyph.mascot ? 115 : 145;
    glyph.vx += nx*impulse;
    glyph.vy += ny*impulse;
    const rx = clamp((x-box.left)/box.width*2-1, -1, 1);
    const ry = clamp((y-box.top)/box.height*2-1, -1, 1);
    glyph.angularVelocity += (rx*ny-ry*nx)*55+nx*16;
    glyph.cooldown = .25;
    onWake();
  }

  function step({ dt = 1 / 60 } = {}) {
    if (destroyed) return false;
    const reduced = prefersLessMotion();
    const turning = solids?.step(dt, reduced);
    if (reduced) {
      for (const glyph of glyphs) clear(glyph);
      return false;
    }
    const delta = clamp(Number(dt) || 1 / 60, 0, .05);
    let active = false;

    for (const glyph of glyphs) {
      const box = glyph.bounds;
      if (!box || !box.width || !box.height) continue;
      glyph.cooldown = Math.max(0, glyph.cooldown - delta);
      if (!glyph.x && !glyph.y && !glyph.angle && !glyph.vx && !glyph.vy && !glyph.angularVelocity) continue;
      const spring = glyph.mascot ? 88 : 110 + glyph.index * 3;
      const limit = clamp(box.width * .24, 12, 42);
      const steps = Math.max(1, Math.ceil(delta * 120));
      const h = delta / steps;
      for (let i = 0; i < steps; i++) {
        glyph.vx += (-spring * glyph.x - 13 * glyph.vx) * h;
        glyph.vy += (-spring * glyph.y - 13 * glyph.vy) * h;
        glyph.angularVelocity += (-95 * glyph.angle - 11 * glyph.angularVelocity) * h;
        glyph.x = clamp(glyph.x + glyph.vx * h, -limit, limit);
        glyph.y = clamp(glyph.y + glyph.vy * h, -limit, limit);
        glyph.angle = clamp(glyph.angle + glyph.angularVelocity * h, -11, 11);
      }

      const resting = Math.abs(glyph.x) < .035 && Math.abs(glyph.y) < .035
        && Math.abs(glyph.angle) < .025 && Math.hypot(glyph.vx, glyph.vy) < .2
        && Math.abs(glyph.angularVelocity) < .2;
      if (resting) glyph.x = glyph.y = glyph.angle = glyph.vx = glyph.vy = glyph.angularVelocity = 0;
      else active = true;
      paint(glyph);
    }
    return active || Boolean(turning);
  }

  function reset() {
    if (destroyed) return;
    for (const glyph of glyphs) clear(glyph);
    onWake();
  }

  function destroy() {
    if (destroyed) return;
    reset();
    destroyed = true;
    solids?.destroy();
    for (const glyph of glyphs) {
      glyph.node.style.removeProperty('--bump-x');
      glyph.node.style.removeProperty('--bump-y');
      glyph.node.style.removeProperty('--bump-angle');
    }
  }

  resize();
  return { resize, step, reset, destroy, bump, get bounds() { return bounds; } };
}
