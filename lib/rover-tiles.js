// Transient tiles share the room's projection, but never participate in hit testing.
export function createTiles({ stage, canvas, reduced }) {
  const ctx = canvas?.getContext('2d');
  if (!ctx) return { layout() {}, step() {}, reset() {} };

  const pulses = new Map();
  const ink = '#293953';
  let grid, width, raf = 0, hover = '', tread = '';
  let dirty = [];
  const quiet = () => Boolean(reduced?.matches ?? reduced);
  const wake = () => { if (!raf) raf = requestAnimationFrame(paint); };

  function clear() {
    for (const box of dirty) ctx.clearRect(...box);
    dirty = [];
  }

  function reset() {
    cancelAnimationFrame(raf);
    raf = 0;
    pulses.clear();
    hover = tread = '';
    clear();
  }

  function layout(projection) {
    reset();
    grid = projection;
    width = stage.clientWidth;
    const height = stage.clientHeight;
    if (!width || !height) return;
    // Bound the transparent backing store even on high-density tablets.
    const ratio = Math.min(devicePixelRatio || 1, 2, Math.sqrt(6000000 / (width * height)), 8192 / height);
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    ctx.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
    ctx.lineJoin = 'round';
  }

  function cell(x, y) {
    const u = (x - width / 2) / grid.dx, v = (y - grid.origin) / grid.dy;
    return [Math.floor((v + u) / 2), Math.floor((v - u) / 2)];
  }

  function pulse(i, j, kind) {
    const now = performance.now();
    const range = kind === 'tap' ? 3 : 1;
    for (let a = -range; a <= range; a++) {
      for (let b = -range; b <= range; b++) {
        const distance = Math.hypot(a, b);
        const key = (i+a) + ',' + (j+b);
        if (distance > range || grid.blocked.has(key)) continue;
        const strength = (kind === 'tap' ? 1 : kind === 'hover' ? .75 : .46) / (1 + distance * 1.25);
        const start = now + distance * (kind === 'tap' ? 68 : 34);
        const prior = pulses.get(key);
        // Let a travelling ring finish instead of constantly restarting it under the rover.
        if (prior && prior.start + 180 > now && prior.strength >= strength) continue;
        const {dx,dy,origin,rise,reserved}=grid;
        const x=width/2+(i+a-j-b)*dx, y=origin+(i+a+j+b+1)*dy;
        const lift=rise*.45;
        const flat=reserved?.(x-dx,y-dy-lift,x+dx+lift*.48,y+dy+lift*.32);
        pulses.set(key, { i:i+a, j:j+b, start, strength, kind, center:!distance, flat });
      }
    }
    if (pulses.size) wake();
  }

  function pointer(event) {
    if (!grid || quiet() || !event.isPrimary || event.target.closest('a:not(.floor-direction),button,.dpad,.hero-nav')) return;
    const tap = event.type === 'pointerdown';
    if (!tap && event.pointerType === 'touch') return;
    const rect = stage.getBoundingClientRect();
    const [i,j] = cell(event.clientX - rect.left, event.clientY - rect.top);
    const key = i + ',' + j;
    if (!tap && key === hover) return;
    hover = key;
    pulse(i, j, tap ? 'tap' : 'hover');
  }
  stage.addEventListener('pointermove', pointer, { passive:true });
  stage.addEventListener('pointerdown', pointer, { passive:true });
  stage.addEventListener('pointerleave', () => { hover = ''; });
  reduced?.addEventListener?.('change', reset);

  function step({ x, y, vx, vy, radius }) {
    if (!grid || quiet() || Math.hypot(vx, vy) < 8) return;
    // Driver coordinates are at the sprite centre. Sample the tread contact point.
    const [i,j] = cell(x, y + radius * 1.8);
    const key = i + ',' + j;
    if (key === tread) return;
    tread = key;
    pulse(i, j, 'drive');
  }

  function face(points, fill, stroke = ink) {
    ctx.beginPath();
    for (const [x,y] of points) ctx.lineTo(x,y);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }

  function draw({ i,j,kind,center,strength,flat }, t) {
    const { dx,dy,origin,rise } = grid;
    const x = width / 2 + (i-j)*dx, y = origin + (i+j+1)*dy;
    const lift = Math.min(1,t/.19);
    const settle = Math.max(0,1-(t-.19)/.81);
    const z = flat ? 0 : rise*.45*strength*(1-(1-lift)**3)*Math.min(1,settle**2);
    const top = y-z;
    dirty.push([Math.floor(x-dx-3), Math.floor(top-dy-3), Math.ceil(dx*2+z+8), Math.ceil(dy*2+z*2+8)]);
    ctx.globalAlpha = Math.min(1,t*18,(1-t)*2.1) * Math.min(1,.22+strength*1.5);
    if (flat) {
      // Preserve wave timing under the text. Light the stone without adding
      // a dark outline, a moving edge or a symbol behind the letters.
      const glow=ctx.createRadialGradient(x,y,0,x,y,dx);
      glow.addColorStop(0,'#fffde5');
      glow.addColorStop(.48,center?'#ffda87':'#9ce9f5');
      glow.addColorStop(1,'#78ceff50');
      face([[x,y-dy],[x+dx,y],[x,y+dy],[x-dx,y]],glow,null);
      return;
    }
    const accent = kind === 'tap' && center;
    const warm = (i*7+j*13)%11 === 0;
    const lid = accent ? '#ff9993' : warm ? '#ffe096' : kind === 'drive' ? '#a8d6ff' : '#fffaf1';
    if (z > .5) {
      face([[x-dx,y],[x+dx,y],[x+dx+z*.48,y+z*.32],[x+z*.48,y+dy+z*.32],[x,y+dy]],'#263a6033',null);
      face([[x-dx,top],[x,top+dy],[x,y+dy],[x-dx,y]],'#acc4ff');
      face([[x+dx,top],[x,top+dy],[x,y+dy],[x+dx,y]],'#788edd');
    }
    face([[x,top-dy],[x+dx,top],[x,top+dy],[x-dx,top]],lid);
    if (center && kind !== 'drive') {
      const r = dx*.14;
      face([[x,top-r],[x+r*.32,top-r*.32],[x+r,top],[x+r*.32,top+r*.32],
        [x,top+r],[x-r*.32,top+r*.32],[x-r,top],[x-r*.32,top-r*.32]],ink,null);
    }
  }

  function paint(now) {
    raf = 0;
    clear();
    // Paint back to front where neighbouring raised faces overlap.
    const active = [...pulses].sort(([,a],[,b]) => (a.i+a.j)-(b.i+b.j));
    for (const [key,p] of active) {
      const t = (now-p.start) / (p.kind === 'drive' ? 830 : 640);
      if (t >= 1) pulses.delete(key);
      else if (t > 0) draw(p,t);
    }
    ctx.globalAlpha = 1;
    if (pulses.size) wake();
  }

  return { layout, step, reset };
}
