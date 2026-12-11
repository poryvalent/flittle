import * as THREE from 'three';
import { loadAssets, createWorlds } from './scenes.js';
import { createPost } from './post.js';

const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const coarse = matchMedia('(pointer: coarse)').matches;
const root = document.documentElement;
const body = document.body;
const loading = document.querySelector('.loading');
const menu = document.querySelector('.menu');
const toggle = document.querySelector('.menu-toggle');
const chapters = [...document.querySelectorAll('.chapter')];
const blocks = [...document.querySelectorAll('.copy')];
const nav = [...document.querySelectorAll('.chapters a')];
const cue = document.querySelector('.scroll-cue');
const lens = document.querySelector('.magnifier');
const route = document.querySelector('[data-route]');
const routePercent = document.querySelector('[data-route-percent]');
const routeBar = document.querySelector('.route b');
const routeNames = ['Observation', 'Tracking', 'Understanding', 'Action'];
const clamp = THREE.MathUtils.clamp;
const ease = (a, b, p) => { const t = clamp((p - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const events = new AbortController();
const on = (el, name, fn, options = {}) => el.addEventListener(name, fn, { ...options, signal: events.signal });
let renderer, system, post, raf = 0, disposed = false, ready = false;
let width = innerWidth, height = innerHeight, dpr = Math.min(devicePixelRatio, coarse ? 1.25 : 1.5);
let starts = [], lengths = [], maxScroll = 1;
let elapsed = 0, lastTime = 0, introStart = 0, currentY = 0, currentScene = -1;
let sharedEntryRevealed = ['assembling', 'revealing', 'complete'].includes(window.__flittleEntry?.phase);
let pointer = { x: 0, y: 0, roll: 0, drag: 0 }, aim = { x: 0, y: 0 }, lagX = 0, pointerDown = false;
let soundContext, soundGain, soundOn = false, soundSource, soundLfo;
// The cursor assembly needs the live opening copy in its final position.
// Keep that position after handoff instead of replaying the camera entrance.
on(window, 'flittle:entry-reveal', () => {
  sharedEntryRevealed = true;
  introStart = performance.now() - 3000;
  if (!ready || body.classList.contains('simple')) return;
  const index = Math.max(0, currentScene);
  setCopy(index, sceneProgress(index, currentY), 1);
  cue.style.opacity = currentY < height * .45 ? '1' : '0';
});

function setMenu(open) {
  menu.hidden = !open; toggle.setAttribute('aria-expanded', String(open));
  toggle.setAttribute('aria-label', open ? 'Close navigation' : 'Open navigation');
  if (open) { menu.querySelector('a').focus(); }
  else if (document.activeElement?.closest('.menu')) toggle.focus();
}
on(toggle, 'click', () => setMenu(menu.hidden));
on(document, 'keydown', event => {
  if (event.key === 'Escape' && !menu.hidden) { setMenu(false); toggle.focus(); }
  if (event.key === 'Tab' && !menu.hidden) {
    const items = [...menu.querySelectorAll('a'), toggle];
    const index = items.indexOf(document.activeElement);
    event.preventDefault(); items[(index + (event.shiftKey ? -1 : 1) + items.length) % items.length].focus();
  }
});
function jump(index, tools = false) {
  if (body.classList.contains('simple')) {
    (tools ? document.querySelector('#tools') : chapters[index]).scrollIntoView({ behavior: reduced ? 'instant' : 'smooth', block: 'start' });
  } else {
    const target = tools ? starts[3] + (lengths[3] - height) * .88 : starts[index] + (index ? height * .9 : 0);
    scrollTo({ top: target, behavior: reduced ? 'instant' : 'smooth' });
  }
  setMenu(false);
}
on(document, 'click', event => {
  const link = event.target.closest('[data-jump]');
  if (link) { event.preventDefault(); jump(Number(link.dataset.jump)); }
  if (event.target.closest('a[href="#tools"]')) { event.preventDefault(); jump(3, true); }
});

async function sound() {
  if (!soundContext) {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return;
    soundContext = new AudioContext();
    const buffer = soundContext.createBuffer(1, soundContext.sampleRate * 3, soundContext.sampleRate), data = buffer.getChannelData(0);
    let previous = 0;
    for (let i = 0; i < data.length; i++) { previous = (previous + (Math.random() * 2 - 1) * .02) / 1.02; data[i] = previous * 3.5; }
    soundSource = soundContext.createBufferSource(); soundSource.buffer = buffer; soundSource.loop = true;
    const filter = soundContext.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 600;
    soundGain = soundContext.createGain(); soundGain.gain.value = 0;
    soundLfo = soundContext.createOscillator(); soundLfo.frequency.value = .07;
    const wobble = soundContext.createGain(); wobble.gain.value = 260; soundLfo.connect(wobble); wobble.connect(filter.frequency);
    soundSource.connect(filter); filter.connect(soundGain); soundGain.connect(soundContext.destination); soundSource.start(); soundLfo.start();
  }
  await soundContext.resume(); soundOn = !soundOn;
  soundGain.gain.cancelScheduledValues(soundContext.currentTime); soundGain.gain.setTargetAtTime(soundOn ? .3 : 0, soundContext.currentTime, .25);
  const button = document.querySelector('.sound'); button.setAttribute('aria-pressed', String(soundOn)); button.setAttribute('aria-label', soundOn ? 'Mute wind sound' : 'Enable wind sound'); document.querySelector('[data-sound-label]').textContent = soundOn ? 'Sound on' : 'Sound off';
}
on(document.querySelector('.sound'), 'click', () => sound().catch(() => { document.querySelector('[data-sound-label]').textContent = 'Sound unavailable'; }));

function simpleMode(message = false) {
  if (disposed) return;
  body.classList.add('simple'); root.style.overflow = ''; loading.hidden = true;
  blocks.forEach(block => { block.inert = false; block.removeAttribute('aria-hidden'); });
  document.querySelector('.fallback-note').hidden = !message;
  root.dataset.pageReady = 'true';
  if (raf) cancelAnimationFrame(raf); raf = 0;
  system?.destroy(); post?.destroy(); renderer?.dispose();
  system = post = renderer = null;
  ready = false;
}
// The inline loader owns the single button listener, even before this module arrives.
window.flittleQuantRuntimeFallback = simpleMode;

function measure() {
  width = innerWidth; height = innerHeight; dpr = Math.min(devicePixelRatio, coarse ? 1.25 : 1.5);
  starts = chapters.map(s => s.offsetTop); lengths = chapters.map(s => s.offsetHeight); maxScroll = document.documentElement.scrollHeight - height;
  if (renderer) { renderer.setPixelRatio(dpr); renderer.setSize(width, height, false); system?.resize(width, height); post?.resize(width, height, dpr); }
}
on(window, 'resize', measure, { passive: true });
on(window, 'pointerdown', event => { if (!event.target.closest('a,button')) pointerDown = true; }, { passive: true });
on(window, 'pointerup', () => { pointerDown = false; }, { passive: true });
on(window, 'pointercancel', () => { pointerDown = false; }, { passive: true });
on(window, 'pointermove', event => {
  if (coarse) return;
  const x = event.clientX / width, y = 1 - event.clientY / height;
  aim.x = x * 2 - 1; aim.y = y * 2 - 1;
  if (event.movementX || event.movementY) post?.splat(x, y, event.movementX / width, -event.movementY / height);
  if (pointerDown && currentScene === 1) pointer.drag += event.movementX * .0004;
}, { passive: true });

function sceneProgress(index, y) { return clamp((y - starts[index]) / (lengths[index] - (index === 3 ? height : 0)), 0, 1); }
function setCopy(index, p, intro) {
  blocks.forEach(block => {
    const sceneIndex = Number(block.closest('.chapter').dataset.scene);
    let opacity = 0;
    if (sceneIndex === index) {
      const a = Number(block.dataset.start), b = Number(block.dataset.end);
      const into = a === 0 ? 1 : ease(a, a + .055, p), out = b > 1 ? 1 : 1 - ease(b - .06, b, p);
      opacity = into * out;
      if (index === 0 && a === 0) opacity *= ease(0, .7, intro);
    }
    const visible = opacity > .02;
    block.style.opacity = opacity.toFixed(3); block.style.visibility = visible ? 'visible' : 'hidden'; block.style.transform = `translateY(${(1 - opacity) * 22}px)`;
    if (block.classList.contains('copy--hero')) block.style.transform += ` scale(${.94 + Math.min(1, intro) * .06 + p * .1})`;
    block.classList.toggle('is-current', opacity > .55);
    block.inert = opacity <= .55;
    block.setAttribute('aria-hidden', String(!visible));
  });
  if (currentScene !== index) { nav.forEach((a, i) => { if (i === index) a.setAttribute('aria-current', 'location'); else a.removeAttribute('aria-current'); }); route.textContent = routeNames[index]; currentScene = index; }
}

function frame(now) {
  raf = 0;
  if (!ready || disposed || body.classList.contains('simple') || document.hidden) return;
  const dt = Math.min((now - (lastTime || now)) / 1000, .05); lastTime = now; elapsed += dt;
  const targetY = clamp(scrollY, 0, maxScroll);
  currentY += (targetY - currentY) * (1 - Math.exp(-dt * 5.5));
  if (Math.abs(targetY - currentY) < .15) currentY = targetY;
  pointer.x += (aim.x - pointer.x) * (1 - Math.exp(-dt * 2)); pointer.y += (aim.y - pointer.y) * (1 - Math.exp(-dt * 2)); lagX += (aim.x - lagX) * (1 - Math.exp(-dt * 1.56)); pointer.roll = pointer.x - lagX; pointer.drag *= Math.pow(.92, dt / .016);
  const intro = Math.min(1, (now - introStart) / 3000), push = 1 - Math.pow(1 - intro, 4);
  let a = 0, b = null, transition = -1, blend = 0;
  for (let i = 1; i < 4; i++) {
    const radius = height * (i === 3 ? 1.05 : .75), start = starts[i] - radius, end = starts[i] + radius;
    if (currentY >= end) { a = i; continue; }
    if (currentY > start) { a = i - 1; b = i; transition = i - 1; blend = (currentY - start) / (end - start); }
    break;
  }
  const pa = sceneProgress(a, currentY), pb = b === null ? 0 : sceneProgress(b, currentY);
  system.worlds[a].update(pa, elapsed, dt, pointer, push);
  if (b !== null) system.worlds[b].update(pb, elapsed, dt, pointer, push);
  system.updateParticles(elapsed, height, dpr);
  post.render(system.worlds[a], b === null ? null : system.worlds[b], transition, blend, elapsed, dt);
  const active = b !== null && blend > .52 ? b : a;
  setCopy(active, active === a ? pa : pb, push);
  const overall = clamp(currentY / Math.max(1, maxScroll), 0, 1); routeBar.style.transform = `scaleX(${overall})`; routePercent.textContent = `${Math.round(overall * 100).toString().padStart(2, '0')}%`;
  cue.style.opacity = currentY < height * .45 && intro > .55 ? '1' : '0';
  if (transition === 2) {
    const lensAlpha = ease(0, .1, blend) * (1 - ease(.5, .65, blend));
    lens.style.opacity = String(lensAlpha); lens.style.transform = `translate(-50%,-50%) scale(${1 + ease(.5, .65, blend)})`;
    lens.querySelector('.magnifier__ring1').style.transform = `rotate(${33 * (1 - ease(0, .35, blend))}deg) scale(${ease(0, .35, blend)})`;
    lens.querySelector('.magnifier__ring2').style.transform = `rotate(${-33 * (1 - ease(.05, .4, blend))}deg) scale(${ease(.05, .4, blend)})`;
  } else lens.style.opacity = '0';
  raf = requestAnimationFrame(frame);
}

on(document, 'visibilitychange', () => {
  if (document.hidden) { if (raf) cancelAnimationFrame(raf); raf = 0; soundContext?.suspend(); }
  else { lastTime = 0; if (soundOn) soundContext?.resume(); if (ready && !raf) raf = requestAnimationFrame(frame); }
});
on(window, 'pagehide', event => {
  if (event.persisted) { if (raf) cancelAnimationFrame(raf); raf = 0; return; }
  disposed = true; cancelAnimationFrame(raf); system?.destroy(); post?.destroy(); renderer?.dispose(); soundSource?.stop(); soundLfo?.stop(); soundContext?.close(); events.abort();
});
on(window, 'pageshow', event => { if (event.persisted && ready && !raf) { lastTime = 0; raf = requestAnimationFrame(frame); } });

async function boot() {
  measure();
  if (reduced || body.classList.contains('simple')) { simpleMode(); return; }
  root.style.overflow = 'hidden';
  try {
    renderer = new THREE.WebGLRenderer({ canvas: document.querySelector('#world'), antialias: false, powerPreference: 'high-performance', alpha: false });
    renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.NoToneMapping; renderer.setClearColor('#000000', 1);
    on(renderer.domElement, 'webglcontextlost', event => { event.preventDefault(); simpleMode(true); });
    const assets = await loadAssets(progress => { document.querySelector('[data-load-number]').textContent = `${Math.round(progress * 100)}%`; document.querySelector('.loading__arc').style.strokeDashoffset = String(301.6 * (1 - progress)); });
    if (disposed || body.classList.contains('simple')) { Object.values(assets).forEach(a => { a.dispose?.(); a.geometry?.dispose(); a.map?.dispose(); }); return; }
    system = createWorlds(assets, { phone: width < 744, coarse }); post = createPost(renderer, { coarse }); measure();
    // Compile every destination behind the loader so a first scroll does not
    // pay for a new bird, ice or sky shader in the middle of the transition.
    for (const world of system.worlds) {
      world.update(.86, 0, .016, pointer, 0);
      renderer.compile(world.scene, world.camera);
    }
    system.worlds[0].update(0, 0, .016, pointer, 0);
    post.render(system.worlds[0], null, -1, 0, 0, .016);
    ready = true; introStart = performance.now() - (sharedEntryRevealed ? 3000 : 0); currentY = scrollY; loading.classList.add('is-ready');
    root.dataset.pageReady = 'true'; raf = requestAnimationFrame(frame);
    const unlock = () => { root.style.overflow = ''; if (location.hash === '#tools') jump(3, true); else if (location.hash) { const i = chapters.findIndex(s => `#${s.id}` === location.hash); if (i >= 0) jump(i); } };
    if (root.classList.contains('entry-enhanced')) {
      loading.hidden = true;
      root.style.overflow = '';
      if (window.__flittleEntry?.phase === 'complete') unlock();
      else on(window, 'flittle:entry-complete', unlock, { once: true });
    } else {
      setTimeout(() => { loading.hidden = true; }, 850);
      setTimeout(unlock, 1600);
    }
    window.__flittleQuant = { state: () => ({ ready, scene: currentScene, progress: sceneProgress(currentScene < 0 ? 0 : currentScene, currentY), scroll: currentY, maxScroll, frames: renderer?.info.render.frame, draws: renderer?.info.render.calls, assets: 8, reduced, width, height }), jump, simple: simpleMode };
  } catch (error) { console.error('Quantitative scene could not start:', error); simpleMode(true); }
}
boot();
