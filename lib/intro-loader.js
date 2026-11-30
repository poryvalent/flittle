// The loading screen: the first thing a visitor sees. While the website prepares (the cover's
// scenes and mascot, fonts, images, the sculpture, the project galaxy), the flittle mascot
// assembles out of pixels exactly where the cover's own mascot stands in the wordmark: cells
// streak in from around it with comet tails and land feet first, with a halo of ice-blue dust
// gathering around them, as the count runs from 000 to 100 in the bottom-right corner and a thin
// bar fills along the bottom edge. The count follows real readiness: it never runs ahead of what
// has actually loaded, and never faster than MIN_DURATION from start to finish, so the assembly
// always reads. At 100 the mascot charges: the dust collapses into it and it glows white-hot;
// then it bursts. A first shockwave rings out across the wordmark, blowing the pixels away as
// sparks and leaving the whole finished word, letters and mascot in the cover's current material,
// inside it. A second, bigger shockwave follows and opens the dark to let the world in, and the
// screen is gone. The cover underneath stays paused, videos included, until that second wave, so
// the loading screen never competes with it. A failed load stops the count where it is and
// offers a retry, or the way in regardless.
import { siteReadiness } from './site-readiness.js';
import { loadingState } from './boot.js';

// The count takes at least this long from 000 to 100 (ms).
const MIN_DURATION = 2700;
// After 100: the beat before the charge, the charge, the word's shockwave, the world's shockwave
// and how long after the first it starts, and the plain fade used under reduced motion (ms).
const HOLD_MS = 240;
const CHARGE_MS = 480;
const WORD_RING_MS = 560;
const WORLD_RING_MS = 1000;
const WORLD_DELAY_MS = 180;
const FADE_MS = 600;
// The pixel mascot: columns across the artwork (fewer on small screens, where the mascot is small),
// one pixel's flight to its slot (ms), its landing flash (ms), how far out it starts (share of the
// mascot's width), the comet tail behind a flying pixel (ghosts), a blown pixel's flight out of the
// word (ms, and cells of distance), and how far the canvas extends beyond the mascot so nothing is
// clipped (share of its width; matches the CSS).
const GRID = Math.min(window.innerWidth, window.innerHeight) < 700 ? 24 : 40;
const PIXEL_MS = 520;
const FLASH_MS = 220;
const RING_MIN = 0.8;
const RING_MAX = 1.15;
const TAIL = 3;
const BLOW_MS = 460;
const BLOW_CELLS = 5;
const PAD = 0.7;
// The dust: how many motes, how far out they orbit (share of the mascot's width from its centre).
const DUST = 110;
const DUST_MIN = 0.55;
const DUST_MAX = 1.05;
// The cover's readiness is this share of the count; the website's tasks are the rest.
const COVER_SHARE = 0.15;
// If something stalls after everything is ready, the screen leaves anyway after this long (ms).
const STALL_MS = 6000;
const ART_URL = 'assets/mascot.svg';
const ICE = [143, 216, 255];

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const cubicOut = (t) => 1 - Math.pow(1 - t, 3);
const cubicIn = (t) => t * t * t;
const inOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const smooth = (t) => { const p = clamp01(t); return p * p * (3 - 2 * p); };
const mix = (a, b, p) => a + (b - a) * p;
const rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a.toFixed(3)})`;

const root = document.documentElement;
const controller = window.__flittleLoader;
const screen = document.querySelector('[data-loading-screen]');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');

const state = { target: 0, shown: 0, failed: false, label: '', finishing: false, finished: false, phase: 'count', placed: false, charge: 0, word: 0, reveal: 0, hd: false, cells: 0, landed: 0, blown: 0 };

if (screen && controller && !controller.screenDone) {
  controller.screenOwned = true;
  clearTimeout(controller.screenWatchdog);

  const veil = screen.querySelector('[data-loading-veil]');
  const box = screen.querySelector('[data-loading-mascot]');
  const pixelCanvas = screen.querySelector('[data-loading-pixels]');
  const wordCanvas = screen.querySelector('[data-loading-word]');
  const ringWord = screen.querySelector('[data-loading-ring-word]');
  const ringWorld = screen.querySelector('[data-loading-ring-world]');
  const count = screen.querySelector('[data-loading-count]');
  const bar = screen.querySelector('[data-loading-bar]');
  const message = screen.querySelector('[data-loading-message]');
  const actions = screen.querySelector('[data-loading-actions]');
  const retry = screen.querySelector('[data-loading-retry]');
  const skip = screen.querySelector('[data-loading-skip]');

  let lastT = 0, raf = 0, stallTimer = 0, shownInt = -1;

  // ---- where the mascot stands: the cover's own mascot, measured live ----
  let placedRect = null;
  function targetRect() {
    const cat = document.getElementById('catBase');
    if (!cat || root.classList.contains('is-hero-fallback')) return null;
    const r = cat.getBoundingClientRect();
    if (!(r.width > 8 && r.height > 8)) return null;
    const vw = window.innerWidth, vh = window.innerHeight;
    const visibleW = Math.max(0, Math.min(r.right, vw) - Math.max(r.left, 0));
    const visibleH = Math.max(0, Math.min(r.bottom, vh) - Math.max(r.top, 0));
    if (visibleW * visibleH < r.width * r.height * 0.75) return null;
    return { x: r.left, y: r.top, width: r.width, height: r.height };
  }
  // The pixel box follows the cover's mascot as the wordmark lays out (fonts, metrics, resizes).
  function place() {
    const r = targetRect();
    if (!r) { if (placedRect) { placedRect = null; box.classList.remove('is-placed'); box.style.cssText = ''; state.placed = false; } return; }
    if (placedRect && Math.abs(placedRect.x - r.x) < 0.5 && Math.abs(placedRect.y - r.y) < 0.5 && Math.abs(placedRect.width - r.width) < 0.5 && Math.abs(placedRect.height - r.height) < 0.5) return;
    placedRect = r;
    box.classList.add('is-placed');
    box.style.left = `${r.x.toFixed(2)}px`; box.style.top = `${r.y.toFixed(2)}px`;
    box.style.width = `${r.width.toFixed(2)}px`; box.style.height = `${r.height.toFixed(2)}px`;
    state.placed = true;
    sizePixels();
  }

  // ---- the pixel mascot and its dust ----
  let cells = [];   // { x, y, color, arrive, sx, sy, landed, blown, dx, dy }
  let rows = GRID;
  let pctx = null, pw = 0, ph = 0, dpr = 1;
  const dust = Array.from({ length: DUST }, (_, i) => ({
    a: Math.random() * Math.PI * 2, r: DUST_MIN + Math.random() * (DUST_MAX - DUST_MIN),
    v: (0.12 + Math.random() * 0.3) * (Math.random() < 0.5 ? -1 : 1), s: 0.14 + Math.random() * 0.26,
    phase: Math.random() * Math.PI * 2, tone: i % 9 === 0 ? [255, 61, 90] : i % 3 === 0 ? [255, 255, 255] : ICE, blown: 0,
  }));
  // the charge and the burst, as seen by the drawing
  let charge = 0, burstAt = 0, wordRadius = 0;

  function sample(img) {
    rows = Math.round((GRID * img.naturalHeight) / img.naturalWidth) || GRID;
    const off = document.createElement('canvas');
    off.width = GRID; off.height = rows;
    const g = off.getContext('2d', { willReadFrequently: true });
    g.imageSmoothingEnabled = true;
    g.drawImage(img, 0, 0, GRID, rows);
    const data = g.getImageData(0, 0, GRID, rows).data;
    const found = [];
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < GRID; x++) {
        const i = (y * GRID + x) * 4;
        if (data[i + 3] < 110) continue;
        found.push({ x, y, color: `rgb(${data[i]},${data[i + 1]},${data[i + 2]})`, landed: 0, blown: 0, dx: 0, dy: 0 });
      }
    }
    // feet first, with a little jitter so the build-up is not a flat scan line
    for (const c of found) c.key = rows - c.y + Math.random() * 7;
    found.sort((a, b) => a.key - b.key);
    const n = found.length || 1;
    found.forEach((c, i) => {
      c.arrive = i / n;
      const a = Math.random() * Math.PI * 2;
      const r = GRID * (RING_MIN + Math.random() * (RING_MAX - RING_MIN));
      c.sx = GRID / 2 + Math.cos(a) * r;
      c.sy = rows / 2 + Math.sin(a) * r;
    });
    cells = found;
    state.cells = cells.length;
  }

  function sizePixels() {
    if (!pixelCanvas) return;
    const r = pixelCanvas.getBoundingClientRect();
    dpr = Math.min(1.5, window.devicePixelRatio || 1);
    pw = Math.max(1, Math.round(r.width * dpr));
    ph = Math.max(1, Math.round(r.height * dpr));
    if (pixelCanvas.width !== pw || pixelCanvas.height !== ph) { pixelCanvas.width = pw; pixelCanvas.height = ph; }
    pctx = pixelCanvas.getContext('2d');
  }

  function draw(now) {
    if (!pctx || !cells.length) return false;
    pctx.clearRect(0, 0, pw, ph);
    const cell = pw / (GRID * (1 + 2 * PAD));
    const ox = PAD * GRID * cell;
    const oy = (ph - rows * cell) / 2;
    const mw = GRID * cell;                 // the mascot's width on the canvas
    const cx = pw / 2, cy = ph / 2;         // its centre
    const still = reduced.matches;
    const bursting = burstAt > 0;
    const ringR = bursting ? wordRadius * dpr : 0;
    let moving = false, landed = 0, blown = 0;

    // the halo: ice-blue light gathering behind the mascot, flaring in the charge
    const haloA = still ? 0.12 : 0.05 + 0.2 * state.shown + 0.55 * charge;
    if (haloA > 0.01 && !bursting) {
      const halo = pctx.createRadialGradient(cx, cy, 0, cx, cy, mw * (0.75 + 0.35 * charge));
      halo.addColorStop(0, rgba(ICE, haloA));
      halo.addColorStop(0.55, rgba(ICE, haloA * 0.35));
      halo.addColorStop(1, rgba(ICE, 0));
      pctx.fillStyle = halo;
      pctx.fillRect(0, 0, pw, ph);
    }

    // the dust: motes orbiting the mascot, drawn in as it charges, flung out when it bursts
    const dustA = still ? 0 : 0.12 + 0.5 * state.shown;
    if (dustA > 0) {
      for (const d of dust) {
        const t = now / 1000;
        const ang = d.a + d.v * t;
        let rad = d.r * mw * 0.5 * (1 - 0.92 * cubicIn(charge));
        let alpha = dustA * (0.45 + 0.55 * Math.sin(t * 2.2 + d.phase)) * (1 + charge);
        if (bursting) {
          const dist = rad;
          if (!d.blown && dist < ringR) d.blown = now;
          if (d.blown) { const q = clamp01((now - d.blown) / BLOW_MS); rad += cubicOut(q) * mw * 0.6; alpha *= 1 - q; }
        }
        if (alpha <= 0.01) continue;
        const px = cx + Math.cos(ang) * rad, py = cy + Math.sin(ang) * rad;
        const sz = cell * d.s * (1 + 0.6 * charge);
        pctx.globalAlpha = Math.min(1, alpha);
        pctx.fillStyle = rgba(d.tone, 1);
        pctx.fillRect(px - sz / 2, py - sz / 2, sz, sz);
      }
    }

    // the pixels
    const flash = 0.75 * smooth(charge);
    for (const c of cells) {
      if (c.arrive > state.shown) continue;
      if (!c.landed) c.landed = now;
      landed++;
      const age = now - c.landed;
      const t = still ? 1 : clamp01(age / PIXEL_MS);
      const e = cubicOut(t);
      const hx = ox + (c.x + 0.5) * cell, hy = oy + (c.y + 0.5) * cell;   // the cell's home, centre
      // the burst: a pixel the ring has passed flies out of the word as a spark and is gone
      if (bursting) {
        const ddx = hx - cx, ddy = hy - cy, dist = Math.hypot(ddx, ddy);
        if (!c.blown && dist < ringR) { c.blown = now; c.dx = ddx / (dist || 1); c.dy = ddy / (dist || 1); }
        if (c.blown) {
          blown++;
          const q = clamp01((now - c.blown) / BLOW_MS);
          if (q >= 1) continue;
          moving = true;
          const fly = cubicOut(q) * cell * BLOW_CELLS;
          const sz = cell * (1.1 - 0.7 * q);
          const px = hx + c.dx * fly, py = hy + c.dy * fly;
          pctx.globalAlpha = 1 - q;
          pctx.fillStyle = c.color;
          pctx.fillRect(px - sz / 2, py - sz / 2, sz, sz);
          pctx.globalAlpha = 0.8 * (1 - q);
          pctx.fillStyle = '#ffffff';
          pctx.fillRect(px - sz / 2, py - sz / 2, sz, sz);
          continue;
        }
      }
      const x = ox + (c.sx + (c.x - c.sx) * e) * cell;
      const y = oy + (c.sy + (c.y - c.sy) * e) * cell;
      const s = cell * (1.6 - 0.6 * e);
      // the comet tail behind a pixel still on its way
      if (!still && t < 1) {
        moving = true;
        for (let k = 1; k <= TAIL; k++) {
          const tk = clamp01(t - k * 0.07);
          const ek = cubicOut(tk);
          const gx = ox + (c.sx + (c.x - c.sx) * ek) * cell;
          const gy = oy + (c.sy + (c.y - c.sy) * ek) * cell;
          const gs = s * (1 - k * 0.18);
          pctx.globalAlpha = (0.32 - k * 0.08) * (1 - t * 0.5);
          pctx.fillStyle = rgba(ICE, 1);
          pctx.fillRect(gx - (gs - cell) / 2, gy - (gs - cell) / 2, gs, gs);
        }
      }
      // the pixel itself, with a slow shimmer once it has landed
      const shimmer = t >= 1 && !still ? 0.9 + 0.1 * Math.sin(now / 480 + c.x * 0.35 + c.y * 0.22) : 1;
      pctx.globalAlpha = (0.15 + 0.85 * e) * shimmer;
      pctx.fillStyle = c.color;
      pctx.fillRect(x - (s - cell) / 2, y - (s - cell) / 2, s, s);
      if (!still && age < PIXEL_MS + FLASH_MS) {
        moving = true;
        if (t >= 1) {
          pctx.globalAlpha = 0.55 * (1 - (age - PIXEL_MS) / FLASH_MS);
          pctx.fillStyle = '#fff';
          pctx.fillRect(x, y, cell, cell);
        }
      }
      // white-hot in the charge
      if (flash > 0 && t >= 1) { pctx.globalAlpha = flash; pctx.fillStyle = '#ffffff'; pctx.fillRect(x, y, cell, cell); }
    }
    pctx.globalAlpha = 1;
    state.landed = landed; state.blown = blown;
    return moving;
  }

  // ---- the count and the bar ----
  function caption() { return !state.failed && state.target >= 1 && state.shown < 1 ? 'Finishing up' : state.label; }
  function present() {
    const value = Math.round(state.shown * 100);
    const text = caption();
    if (message && message.textContent !== text) message.textContent = text;
    if (value === shownInt) return;
    shownInt = value;
    if (count) count.textContent = String(value).padStart(3, '0');
    screen.style.setProperty('--lo-progress', state.shown.toFixed(4));
    if (bar) {
      bar.setAttribute('aria-valuenow', String(value));
      bar.setAttribute('aria-valuetext', `${value} percent. ${text}`);
    }
  }

  function frame(now) {
    raf = 0;
    if (state.finished || state.finishing) return;
    const dt = Math.min(100, lastT ? now - lastT : 16);
    lastT = now;
    if (!state.failed) {
      if (reduced.matches) state.shown = state.target;
      else {
        // at most the floor speed, with a soft landing as the real progress is caught up with
        const linear = state.shown + dt / MIN_DURATION;
        const eased = state.shown + (state.target - state.shown) * (1 - Math.exp(-dt / 140));
        state.shown = Math.min(state.target, linear, Math.max(eased, state.shown));
        if (state.target >= 1 && 1 - state.shown < 0.002) state.shown = 1;
      }
    }
    present();
    place();
    draw(now);
    if (state.shown >= 1 && state.target >= 1 && !state.failed) { finish(); return; }
    // the dust keeps turning while the screen is up
    if (!document.hidden) raf = requestAnimationFrame(frame);
    else lastT = 0;
  }
  function wake() { if (!raf && !state.finished && !state.finishing && !document.hidden) { lastT = 0; raf = requestAnimationFrame(frame); } }

  // ---- readiness: the cover's own state, plus the website's tasks ----
  function update() {
    if (state.finished) return;
    const site = siteReadiness.getState();
    const cover = loadingState().ready ? 1 : 0;
    const progress = site.ready && cover ? 1 : site.progress * (1 - COVER_SHARE) + cover * COVER_SHARE;
    state.target = Math.max(state.target, clamp01(progress));
    state.failed = site.failed;
    state.label = site.failed ? 'Something couldn’t finish loading.' : site.ready && !cover ? 'Finishing the colour cover' : site.label;
    if (actions) actions.hidden = !site.failed;
    screen.classList.toggle('has-load-error', site.failed);
    if (state.target >= 1 && !stallTimer) stallTimer = setTimeout(() => { if (!state.finished && !state.finishing) { state.shown = 1; present(); finish(); } }, MIN_DURATION + STALL_MS);
    present();
    place();
    wake();
  }

  // ---- the end: the charge, the word's shockwave, the world's shockwave ----
  function captureLogo() {
    try { return window.__flittle?.captureLogo?.() || null; } catch (error) { console.warn('The wordmark could not be captured for the burst.', error); return null; }
  }
  function paintWord(logo) {
    if (!wordCanvas || !logo) return false;
    const d = Math.min(2, window.devicePixelRatio || 1);
    wordCanvas.style.left = `${logo.left.toFixed(2)}px`; wordCanvas.style.top = `${logo.top.toFixed(2)}px`;
    wordCanvas.style.width = `${logo.width.toFixed(2)}px`; wordCanvas.style.height = `${logo.height.toFixed(2)}px`;
    wordCanvas.width = Math.max(1, Math.round(logo.width * d));
    wordCanvas.height = Math.max(1, Math.round(logo.height * d));
    const g = wordCanvas.getContext('2d');
    g.imageSmoothingEnabled = true;
    g.drawImage(logo.canvas, 0, 0, wordCanvas.width, wordCanvas.height);
    return true;
  }
  function openCover() {
    if (root.classList.contains('is-loader-open')) return;
    root.classList.add('is-loader-open');
    document.dispatchEvent(new Event('flittle:loader-open'));
  }
  function dismiss() {
    state.finished = true; state.phase = 'done';
    clearTimeout(stallTimer);
    cancelAnimationFrame(raf); raf = 0;
    openCover();
    controller.dismissScreen();
  }
  function ringAt(el, cx, cy, radius) {
    el.style.left = `${cx.toFixed(1)}px`; el.style.top = `${cy.toFixed(1)}px`;
    el.style.width = `${(radius * 2).toFixed(1)}px`; el.style.height = `${(radius * 2).toFixed(1)}px`;
    el.style.transform = 'translate(-50%, -50%) scale(0)';
    el.style.opacity = '1';
    el.hidden = false;
  }
  function charging() {
    state.phase = 'charge';
    let t0 = 0;
    const step = (now) => {
      if (!t0) t0 = now;
      const p = clamp01((now - t0) / CHARGE_MS);
      state.charge = charge = p;
      draw(now);
      if (p < 1) { raf = requestAnimationFrame(step); return; }
      burst();
    };
    raf = requestAnimationFrame(step);
  }
  function burst() {
    state.phase = 'burst';
    screen.classList.add('is-revealing');
    const logo = captureLogo();
    const cat = placedRect || targetRect();
    state.hd = !!(logo && cat && paintWord(logo));
    const cx = cat ? cat.x + cat.width / 2 : window.innerWidth / 2;
    const cy = cat ? cat.y + cat.height / 2 : window.innerHeight / 2;
    // the first ring reaches past the whole word; the second past the farthest corner of the screen
    const wordR = logo ? Math.hypot(Math.max(cx - logo.left, logo.left + logo.width - cx), Math.max(cy - logo.top, logo.top + logo.height - cy)) + 40 : (cat ? cat.width * 1.6 : 300);
    const worldR = Math.hypot(Math.max(cx, window.innerWidth - cx), Math.max(cy, window.innerHeight - cy));
    const feather = Math.max(24, worldR * 0.06);
    if (state.hd) { wordCanvas.style.clipPath = `circle(0px at ${(cx - logo.left).toFixed(1)}px ${(cy - logo.top).toFixed(1)}px)`; wordCanvas.style.opacity = '1'; }
    ringAt(ringWord, cx, cy, wordR);
    ringAt(ringWorld, cx, cy, worldR + feather);
    burstAt = 0; charge = 1;
    let t0 = 0, opened = false;
    const step = (now) => {
      if (!t0) { t0 = now; burstAt = now; }
      const p1 = clamp01((now - t0) / WORD_RING_MS);
      const p2 = clamp01((now - t0 - WORLD_DELAY_MS) / WORLD_RING_MS);
      state.word = p1; state.reveal = p2;
      // the word's shockwave
      wordRadius = wordR * cubicOut(p1);
      ringWord.style.transform = `translate(-50%, -50%) scale(${(wordRadius / wordR).toFixed(4)})`;
      ringWord.style.opacity = (1 - smooth((p1 - 0.6) / 0.4)).toFixed(3);
      if (state.hd) wordCanvas.style.clipPath = `circle(${wordRadius.toFixed(1)}px at ${(cx - logo.left).toFixed(1)}px ${(cy - logo.top).toFixed(1)}px)`;
      // the world's shockwave, once it starts: the live cover wakes beneath, and the dark opens
      if (p2 > 0) {
        if (!opened) { opened = true; openCover(); }
        const r = (worldR + feather) * inOut(p2);
        veil.style.setProperty('--lo-mask', `radial-gradient(circle at ${cx.toFixed(1)}px ${cy.toFixed(1)}px, transparent ${Math.max(0, r - feather).toFixed(1)}px, #000 ${r.toFixed(1)}px)`);
        ringWorld.style.transform = `translate(-50%, -50%) scale(${(r / (worldR + feather)).toFixed(4)})`;
        ringWorld.style.opacity = (1 - smooth((p2 - 0.7) / 0.3)).toFixed(3);
        if (state.hd) wordCanvas.style.opacity = (1 - smooth((p2 - 0.2) / 0.5)).toFixed(3);
      }
      draw(now);
      if (p2 < 1) { raf = requestAnimationFrame(step); return; }
      dismiss();
    };
    raf = requestAnimationFrame(step);
  }
  function fade() {
    state.phase = 'fade';
    screen.classList.add('is-done');
    openCover();
    setTimeout(dismiss, reduced.matches ? 0 : FADE_MS);
  }
  function finish() {
    if (state.finishing || state.finished) return;
    state.finishing = true;
    clearTimeout(stallTimer);
    cancelAnimationFrame(raf); raf = 0;
    place();
    draw(performance.now());
    if (reduced.matches) { fade(); return; }
    // the pixels have connected: a beat, then the charge, then the burst
    setTimeout(() => { if (!state.finished) charging(); }, HOLD_MS);
  }

  // ---- set-up ----
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = ART_URL;
    img.decode().then(() => { sample(img); place(); sizePixels(); wake(); })
      .catch((error) => { console.warn('The loading mascot could not be sampled; the count still runs.', error); });
  } catch (error) { console.warn('The loading mascot is unavailable; the count still runs.', error); }
  if (pixelCanvas) new ResizeObserver(() => { if (!state.finishing) { sizePixels(); draw(performance.now()); } }).observe(pixelCanvas);
  window.addEventListener('resize', () => { if (!state.finishing) place(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) wake(); });
  siteReadiness.subscribe(update);
  document.addEventListener('flittle:cover-ready', update);
  document.addEventListener('flittle:enter', place);
  retry?.addEventListener('click', () => { if (!siteReadiness.retry()) window.location.reload(); });
  skip?.addEventListener('click', () => { state.failed = false; state.target = 1; state.shown = 1; present(); finish(); });
  update();
}

// Read-only state for automated checks.
window.__flittleLoading = { state: () => ({ ...state }) };
