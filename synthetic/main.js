const video = document.querySelector('#scrollVideo');
const scroller = document.querySelector('.scroll-video');
const panels = [...document.querySelectorAll('[data-section]')];
const status = document.querySelector('.media-status');
const message = document.querySelector('[data-media-message]');
const retry = document.querySelector('[data-retry]');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const MAX_TIME = 7.5, FPS = 24;
const chapters = [0, .38, .75];
let duration = MAX_TIME, start = 0, span = 1, progress = 0, target = 0;
let shown = 0, lastTick = null;
let raf = 0, sectionIndex = -1, mediaReady = false, loadTimeout;
const clamp = (n, a = 0, b = 1) => Math.min(b, Math.max(a, n));

// The poster, chapters and links are usable before the first video byte arrives.
document.documentElement.dataset.pageReady = 'true';
dispatchEvent(new CustomEvent('flittle:destination-ready', { detail: { destination: 'synthetic' } }));

function showFailure() {
  if (mediaReady && !video.error) return;
  message.textContent = 'The animation couldn’t load. You can still explore the chapters.';
  status.hidden = false;
  retry.hidden = false;
}

loadTimeout = setTimeout(showFailure, 14000);
function firstFrame() {
  if (video.readyState < 2) return;
  mediaReady = true;
  clearTimeout(loadTimeout);
  status.hidden = true;
  video.pause();
  requestTick();
}

function metadata() {
  duration = Number.isFinite(video.duration) ? Math.min(video.duration, MAX_TIME) : MAX_TIME;
  video.pause();
  measure();
}
video.addEventListener('loadedmetadata', metadata);
video.addEventListener('loadeddata', firstFrame);
video.addEventListener('canplay', firstFrame);
video.addEventListener('error', showFailure);
video.addEventListener('seeked', requestTick);
if (video.readyState >= 1) metadata();
if (video.readyState >= 2) firstFrame();

retry.addEventListener('click', () => {
  mediaReady = false;
  message.textContent = 'Loading the animation…';
  retry.hidden = true;
  video.load();
  clearTimeout(loadTimeout);
  loadTimeout = setTimeout(showFailure, 14000);
});

function measure() {
  start = scroller.offsetTop;
  span = Math.max(1, scroller.offsetHeight - innerHeight);
  onScroll();
}
function onScroll() {
  progress = clamp((scrollY - start) / span);
  // Deep links, restored positions and the poster fallback work immediately.
  if (sectionIndex < 0 || !mediaReady || reduced.matches) present(progress);
  requestTick();
}
function present(position) {
  shown = position;
  const time = reduced.matches ? chapters[Math.min(2, Math.floor(shown * 3))] : shown;
  target = Math.round(time * duration * FPS) / FPS;
  document.documentElement.style.setProperty('--progress', shown.toFixed(4));
  updateSections(shown);
}
function updateSections(p) {
  const index = Math.min(2, Math.floor(p * 3));
  if (index === sectionIndex) return;
  sectionIndex = index;
  panels.forEach((panel, i) => {
    const active = i === index;
    panel.classList.toggle('active', active);
    panel.inert = !active;
    panel.setAttribute('aria-hidden', String(!active));
  });
  document.querySelectorAll('[data-chapter]').forEach(link => {
    if (+link.dataset.chapter === index) link.setAttribute('aria-current', 'location');
    else link.removeAttribute('aria-current');
  });
  document.querySelector('[data-chapter-count]').textContent = `0${index + 1} — 03`;
  document.querySelector('[data-scroll-label]').textContent = index === 2 ? 'Imagine what’s next' : 'Scroll to explore';
}

function requestTick() {
  if (raf || document.hidden || !mediaReady) return;
  raf = requestAnimationFrame(tick);
}
function tick(now) {
  raf = 0;
  const dt = lastTick === null ? 1/60 : clamp((now-lastTick)/1000, 0, .06);
  lastTick = now;
  if (shown !== progress) {
    // Ease ordinary wheel steps and limit large flicks so the middle chapter
    // stays visible. Reversing scroll immediately changes the direction.
    const gap = progress-shown;
    const step = clamp(gap * (1-Math.exp(-dt/.12)), -dt*.76, dt*.76);
    present(reduced.matches || Math.abs(gap)<.001 ? progress : shown+step);
  }
  // Never interrupt an outstanding seek. Its completion schedules the latest frame.
  if (!video.seeking && Math.abs(video.currentTime-target) > .5/FPS) {
    video.currentTime = Math.min(target,duration);
  }
  if (shown !== progress) requestTick();
  else lastTick = null;
}

const hamburger = document.querySelector('.hamburger');
const menu = document.querySelector('.mobile-menu');
let menuOpen = false;
function setMenu(open, returnFocus = true) {
  menuOpen = open;
  menu.classList.toggle('open', open);
  menu.inert = !open;
  hamburger.classList.toggle('active', open);
  hamburger.setAttribute('aria-expanded', String(open));
  hamburger.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
  document.body.style.overflow = open ? 'hidden' : '';
  if (open) menu.querySelector('a').focus();
  else if (returnFocus) hamburger.focus();
}
hamburger.addEventListener('click', () => setMenu(!menuOpen));
menu.addEventListener('click', event => { if (event.target.closest('a')) setMenu(false, false); });
document.addEventListener('keydown', event => {
  if (!menuOpen) return;
  if (event.key === 'Escape') { event.preventDefault(); setMenu(false); }
  if (event.key === 'Tab') {
    const focusables = [...menu.querySelectorAll('a'), hamburger];
    const index = focusables.indexOf(document.activeElement);
    event.preventDefault();
    focusables[(index + (event.shiftKey ? -1 : 1) + focusables.length) % focusables.length].focus();
  }
});
document.querySelectorAll('[data-chapter]').forEach(link => link.addEventListener('click', event => {
  event.preventDefault();
  const fraction = chapters[+link.dataset.chapter];
  history.replaceState(null, '', link.getAttribute('href'));
  scrollTo({ top: start + span * fraction, behavior: reduced.matches ? 'instant' : 'smooth' });
}));

addEventListener('scroll', onScroll, { passive: true });
let resizeTimeout;
addEventListener('resize', () => { clearTimeout(resizeTimeout); resizeTimeout = setTimeout(() => { measure(); if (innerWidth > 768 && menuOpen) setMenu(false, false); }, 100); });
addEventListener('orientationchange', () => setTimeout(measure, 100));
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { cancelAnimationFrame(raf); raf = 0; lastTick = null; video.pause(); }
  else requestTick();
});
reduced.addEventListener('change', onScroll);
addEventListener('pagehide', () => {
  cancelAnimationFrame(raf);
  raf = 0;
  lastTick = null;
  video.pause();
});
addEventListener('pageshow', measure);
measure();

window.__flittleSynthetic = { state: () => ({
  pageReady:true, mediaReady, progress, shown, current:video.currentTime, target, sectionIndex,
  paused:video.paused, duration, seeking:video.seeking, reducedMotion:reduced.matches, running:Boolean(raf)
}) };
