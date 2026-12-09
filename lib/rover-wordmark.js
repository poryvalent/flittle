import { createLetterSolids } from './rover-letter-solids.js';

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

/** Gentle physical lettering. Coordinates and velocities match rover-driver. */
export function createWordmarkPhysics({
  stage, element, parts, onWake = () => {}, reducedMotion = false,
}) {
  const glyphs = Array.from(parts || element?.querySelectorAll('[data-wordmark-part]') || [], node => ({
    node,
    x: 0, y: 0, angle: 0, vx: 0, vy: 0, angularVelocity: 0,
    side: 0, axis: null, tx: 0, ty: 0, bounds: null, painted: '',
  }));
  let destroyed = false;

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
    glyph.side = glyph.tx = glyph.ty = 0; glyph.axis = null;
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
      glyph.painted = '';
    });
    for (const glyph of glyphs) paint(glyph);
    onWake();
  }

  // Measure against the resting artwork. Measuring the moving letters would
  // make them repeatedly close and reopen around a stationary rover.
  function makeRoom(glyph, x, y, vx, vy, radius) {
    const box = glyph.bounds;
    glyph.tx = glyph.ty = 0;
    if (!box || !box.width || !box.height || !Number.isFinite(x+y)) {
      glyph.axis = null;
      return;
    }
    const cx = box.left + box.width/2, cy = box.top + box.height/2;
    // The driver's contact radius describes the treads; allow for the body
    // and antenna as well. Look ahead just enough to open a path at sprint speed.
    const rx = radius*2 + 5, ry = radius*2.35 + 5;
    const reachX = box.width/2 + rx, reachY = box.height/2 + ry;
    const lead = Math.min(.14, radius*5/Math.max(1,Math.hypot(vx,vy)));
    const dx = cx-clamp(cx,Math.min(x,x+vx*lead),Math.max(x,x+vx*lead));
    const dy = cy-clamp(cy,Math.min(y,y+vy*lead),Math.max(y,y+vy*lead));
    const gap = Math.hypot(Math.max(0,Math.abs(dx)-reachX),Math.max(0,Math.abs(dy)-reachY));
    const t = clamp(1-gap/(radius*1.6+8),0,1);
    if (!t) {
      glyph.axis = null;
      return;
    }
    // Step across the direction of travel. Latch the side until the rover
    // leaves, including when it parks exactly on the centre of a letter.
    if (!glyph.axis) {
      const sideways = Math.hypot(vx,vy)>1
        ? Math.abs(vy)>=Math.abs(vx)
        : reachX-Math.abs(cx-x) < reachY-Math.abs(cy-y);
      glyph.axis = sideways ? 'x' : 'y';
      glyph.side = (sideways ? cx-x : cy-y) < 0 ? -1 : 1;
    }
    const horizontal = glyph.axis==='x';
    const offset = horizontal ? cx-x : cy-y;
    const reach = horizontal ? reachX : reachY;
    const amount = Math.max(0,reach-glyph.side*offset);
    if (!amount) glyph.axis=null;
    glyph[horizontal?'tx':'ty'] = glyph.side*amount*t*t*(3-2*t);
  }

  // Let adjacent letters share a sideways displacement so their faces stay
  // legible. Preserve their original spacing where the extrusions overlap.
  function spread(direction) {
    for(let i=direction>0?1:glyphs.length-2; i>=0 && i<glyphs.length; i+=direction) {
      const next=glyphs[i], prev=glyphs[i-direction];
      if (!next.bounds || !prev.bounds || prev.tx*direction<=0 || next.tx*direction<0) continue;
      const left=direction>0?prev.bounds:next.bounds, right=direction>0?next.bounds:prev.bounds;
      const gap=Math.max(0,right.left-left.left-left.width-4);
      next.tx=direction*Math.max(direction*next.tx,direction*prev.tx-gap);
    }
  }

  function step({x,y,vx=0,vy=0,radius=24,dt=1/60,instant=false}={}) {
    if (destroyed) return false;
    const reduced=prefersLessMotion();
    const delta=clamp(Number(dt)||1/60,0,.05);
    let active=Boolean(solids?.step(delta,reduced));
    for(const glyph of glyphs) makeRoom(glyph,x,y,instant?0:vx,instant?0:vy,radius);
    spread(-1);
    spread(1);
    for(const glyph of glyphs) {
      const {tx,ty}=glyph;
      const opening=Boolean(tx || ty);
      if (!opening && !glyph.x && !glyph.y && !glyph.angle && !glyph.vx && !glyph.vy && !glyph.angularVelocity) continue;
      const angle=reduced ? 0 : clamp((tx+ty*.45)/Math.max(1,radius)*1.4,-5,5);
      if (!reduced && !instant) {
        // Fast, nearly critical damping opens the gap. The slower return
        // gives the lettering a slight spring once the rover has passed.
        const frequency=opening?35:15, damping=opening?62:21;
        const steps=Math.ceil(delta*120), h=delta/steps;
        for(let i=0;i<steps;i++) {
          glyph.vx+=((tx-glyph.x)*frequency**2-damping*glyph.vx)*h;
          glyph.vy+=((ty-glyph.y)*frequency**2-damping*glyph.vy)*h;
          glyph.angularVelocity+=((angle-glyph.angle)*190-21*glyph.angularVelocity)*h;
          glyph.x+=glyph.vx*h;
          glyph.y+=glyph.vy*h;
          glyph.angle+=glyph.angularVelocity*h;
        }
      }
      const settled=Math.hypot(glyph.x-tx,glyph.y-ty,glyph.angle-angle)<.035
        && Math.hypot(glyph.vx,glyph.vy,glyph.angularVelocity)<.2;
      if (reduced || instant || settled) {
        glyph.x=tx; glyph.y=ty; glyph.angle=angle;
        glyph.vx=glyph.vy=glyph.angularVelocity=0;
      } else active=true;
      paint(glyph);
    }
    return active;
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
  return { resize, step, reset, destroy };
}
