const video = document.querySelector('#scrollVideo');
const canvas = document.querySelector('#scrollCanvas');
const context = canvas.getContext('2d', { alpha: false });
const scroller = document.querySelector('.scroll-video');
const panels = [...document.querySelectorAll('[data-section]')];
const status = document.querySelector('.media-status');
const message = document.querySelector('[data-media-message]');
const retry = document.querySelector('[data-retry]');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const small = matchMedia('(max-width: 768px)').matches;
const MAX_TIME = 7.5, LERP_TAU = 8, SNAP = .002;
const BANK_FPS = small ? 12 : 24;
const BANK_WIDTH = small ? 640 : 1280;
const LRU_MAX = small ? 4 : 8;
const MAX_BLOB_BYTES = small ? 7 * 1024 * 1024 : 18 * 1024 * 1024;
const MAX_SOURCE_BYTES = 32 * 1024 * 1024;
let duration = MAX_TIME, start = 0, span = 1, progress = 0, current = 0, target = 0;
let raf = 0, previous = 0, sectionIndex = -1, mediaReady = false, pageReady = false, disposed = false;
let bankReady = false, bankFailed = false, bankBuilding = false, bank = [], bankBytes = 0;
let decoder = null, fetchController = null, decoderFailure = null, decodeDone = false;
let lastDrawn = -1, decodeFrames = 0, pendingFrames = [], processing = false, lastKept = -Infinity;
let bankSerial = 0;
const bitmaps = new Map(), loadingBitmaps = new Map();
const clamp = (n, a = 0, b = 1) => Math.min(b, Math.max(a, n));
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

function markReady() {
  if (pageReady) return;
  pageReady = true;
  document.documentElement.dataset.pageReady = 'true';
  dispatchEvent(new CustomEvent('flittle:destination-ready', { detail: { destination: 'synthetic' } }));
}

function showFailure() {
  if (disposed || mediaReady) return;
  message.textContent = 'The animation couldn’t load. You can still explore the chapters.';
  status.hidden = false;
  retry.hidden = false;
  markReady();
}

const loadTimeout = setTimeout(showFailure, 14000);
function firstFrame() {
  if (video.readyState < 2) return;
  mediaReady = true;
  clearTimeout(loadTimeout);
  status.hidden = true;
  video.pause();
  markReady();
  requestTick();
}

function metadata() {
  duration = Number.isFinite(video.duration) ? Math.min(video.duration, MAX_TIME) : MAX_TIME;
  const ratio = (video.videoHeight || 720) / (video.videoWidth || 1280);
  canvas.width = Math.min(BANK_WIDTH, video.videoWidth || BANK_WIDTH);
  canvas.height = Math.round(canvas.width * ratio);
  video.pause();
  measure();
}
video.addEventListener('loadedmetadata', metadata);
video.addEventListener('loadeddata', firstFrame);
video.addEventListener('canplay', firstFrame);
video.addEventListener('error', showFailure);
// A failed <source> request does not bubble an error to its parent video.
video.querySelectorAll('source').forEach(source => source.addEventListener('error', showFailure));
video.addEventListener('seeked', () => { firstFrame(); requestTick(); });
if (video.readyState >= 1) metadata();
if (video.readyState >= 2) firstFrame();

retry.addEventListener('click', () => {
  mediaReady = false;
  message.textContent = 'Loading the animation…';
  retry.hidden = true;
  video.load();
  setTimeout(() => { if (!mediaReady) showFailure(); }, 14000);
});

function measure() {
  start = scroller.offsetTop;
  span = Math.max(1, scroller.offsetHeight - innerHeight);
  onScroll();
}
function onScroll() {
  progress = clamp((scrollY - start) / span);
  target = progress * duration;
  document.documentElement.style.setProperty('--progress', progress.toFixed(4));
  updateSections(progress);
  requestTick();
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
  if (!raf && !disposed && !document.hidden) raf = requestAnimationFrame(tick);
}
function tick(now) {
  raf = 0;
  const dt = Math.min(.1, (now - (previous || now - 16)) / 1000);
  previous = now;
  current = reduced.matches ? target : current + (target - current) * (1 - Math.exp(-dt * LERP_TAU));
  if (Math.abs(target - current) < SNAP) current = target;
  render(current);
  if (Math.abs(target - current) >= SNAP) requestTick();
}
function render(t) {
  if (bankReady) drawFromBank(t);
  else if (mediaReady && !video.seeking && Math.abs(video.currentTime - t) > .01) {
    try { video.currentTime = clamp(t, 0, duration); } catch { /* next loaded frame retries */ }
  }
}

function nearestIndex(t) {
  const stamp = t * 1e6;
  let lo = 0, hi = bank.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (bank[mid].ts < stamp) lo = mid + 1;
    else hi = mid;
  }
  return lo > 0 && Math.abs(bank[lo - 1].ts - stamp) < Math.abs(bank[lo].ts - stamp) ? lo - 1 : lo;
}
function closeBitmaps() {
  for (const bitmap of bitmaps.values()) bitmap.close();
  bitmaps.clear();
  loadingBitmaps.clear();
}
function warm(index) {
  if (index < 0 || index >= bank.length || bitmaps.has(index) || loadingBitmaps.has(index)) return;
  const serial = bankSerial;
  const task = createImageBitmap(bank[index].blob).then(bitmap => {
    if (disposed || serial !== bankSerial) { bitmap.close(); return; }
    bitmaps.set(index, bitmap);
    while (bitmaps.size > LRU_MAX) {
      const key = bitmaps.keys().next().value;
      bitmaps.get(key).close();
      bitmaps.delete(key);
    }
    requestTick();
  }).catch(() => {
    bankFailed = true;
    bankReady = false;
    canvas.classList.remove('is-live');
    requestTick();
  }).finally(() => loadingBitmaps.delete(index));
  loadingBitmaps.set(index, task);
}
function drawFromBank(t) {
  if (!bank.length) return;
  const index = nearestIndex(t);
  const bitmap = bitmaps.get(index);
  if (bitmap) {
    bitmaps.delete(index); bitmaps.set(index, bitmap);
    if (lastDrawn !== index) {
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      lastDrawn = index;
      canvas.classList.add('is-live');
    }
  }
  warm(index);
  warm(index - 1);
  warm(index + 1);
  if (!small) warm(index + 2);
}

function codecDescription(file, track) {
  const stsd = file.getTrackById(track.id)?.mdia?.minf?.stbl?.stsd;
  for (const entry of stsd?.entries || []) {
    const box = entry.avcC || entry.hvcC || entry.vpcC || entry.av1C;
    if (!box) continue;
    const stream = new window.DataStream(undefined, 0, window.DataStream.BIG_ENDIAN);
    box.write(stream);
    return new Uint8Array(stream.buffer, 8);
  }
  return undefined;
}

async function buildFrameBank() {
  if (bankBuilding || bankReady || bankFailed || reduced.matches || !window.VideoDecoder || !window.MP4Box || !window.DataStream || !context) return;
  if (navigator.connection?.saveData) return;
  bankBuilding = true;
  fetchController = new AbortController();
  let file = null;
  try {
    const response = await fetch(video.currentSrc || video.querySelector('source').src, { signal: fetchController.signal });
    if (!response.ok) throw new Error('Film unavailable');
    const size = +(response.headers.get('content-length') || 0);
    if (size > MAX_SOURCE_BYTES) throw new Error('Film exceeds frame budget');
    const buffer = await response.arrayBuffer();
    if (buffer.byteLength > MAX_SOURCE_BYTES) throw new Error('Film exceeds frame budget');
    const samples = [];
    let track;
    file = window.MP4Box.createFile();
    const ready = new Promise((resolve, reject) => {
      file.onError = reject;
      file.onReady = info => {
        track = info.videoTracks[0];
        if (!track) return reject(new Error('Missing video track'));
        file.setExtractionOptions(track.id, null, { nbSamples: 32 });
        file.start();
        resolve();
      };
      file.onSamples = (_id, _user, batch) => samples.push(...batch);
    });
    buffer.fileStart = 0;
    file.appendBuffer(buffer);
    file.flush();
    await ready;
    const config = {
      codec: track.codec, codedWidth: track.video.width, codedHeight: track.video.height,
      description: codecDescription(file, track), optimizeForLatency: true,
    };
    const support = await VideoDecoder.isConfigSupported(config);
    if (!support.supported) throw new Error('Codec not supported');
    const thumb = document.createElement('canvas');
    thumb.width = Math.min(BANK_WIDTH, track.video.width);
    thumb.height = Math.round(thumb.width * track.video.height / track.video.width);
    const ctx = thumb.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('Canvas unavailable');

    const drainFrames = async () => {
      if (processing) return;
      processing = true;
      try {
        while (pendingFrames.length && !disposed && !decoderFailure) {
          const frame = pendingFrames.shift();
          // Capture the timestamp while the VideoFrame is still open.
          const ts = frame.timestamp;
          if (ts < 0 || ts > MAX_TIME * 1e6 || ts - lastKept < (1e6 / BANK_FPS) * .88) { frame.close(); continue; }
          lastKept = ts;
          try { ctx.drawImage(frame, 0, 0, thumb.width, thumb.height); } finally { frame.close(); }
          const blob = await new Promise(resolve => thumb.toBlob(resolve, 'image/webp', .78));
          if (!blob) throw new Error('Frame encoding failed');
          bankBytes += blob.size;
          if (bankBytes > MAX_BLOB_BYTES || bank.length >= Math.ceil(MAX_TIME * BANK_FPS) + 2) throw new Error('Frame budget reached');
          bank.push({ ts, blob });
        }
      } catch (error) { decoderFailure = error; }
      finally { processing = false; }
    };
    decoder = new VideoDecoder({
      output(frame) {
        decodeFrames++;
        if (disposed || decoderFailure) { frame.close(); return; }
        pendingFrames.push(frame);
        drainFrames();
      },
      error(error) { decoderFailure = error; },
    });
    decoder.configure(config);
    let fed = 0;
    for (const sample of samples) {
      if (disposed || decoderFailure || reduced.matches) throw decoderFailure || new Error('Frame bank stopped');
      // Stay near the decoder output; only a handful of unclosed frames exist at once.
      while (decoder.decodeQueueSize > 4 || pendingFrames.length > 3 || fed - decodeFrames > 12 || document.hidden) {
        if (disposed || decoderFailure || reduced.matches) throw decoderFailure || new Error('Frame bank stopped');
        await wait(12);
      }
      const time = sample.cts / sample.timescale;
      if (time > MAX_TIME + .3) break;
      decoder.decode(new EncodedVideoChunk({ type: sample.is_sync ? 'key' : 'delta', timestamp: Math.round(time * 1e6), duration: Math.round(sample.duration * 1e6 / sample.timescale), data: sample.data }));
      fed++;
    }
    await decoder.flush();
    while (processing || pendingFrames.length) { if (decoderFailure || disposed) throw decoderFailure || new Error('Stopped'); await wait(12); }
    if (decoderFailure || !bank.length) throw decoderFailure || new Error('No frames decoded');
    bank.sort((a, b) => a.ts - b.ts);
    bankReady = true;
    decodeDone = true;
    requestTick();
  } catch (error) {
    bankFailed = true;
    bankReady = false;
    bank = [];
    bankBytes = 0;
    canvas.classList.remove('is-live');
    // The paused MP4 keeps scrubbing when frame-bank decoding is unsupported.
    if (!disposed) requestTick();
  } finally {
    bankBuilding = false;
    if (decoder && decoder.state !== 'closed') decoder.close();
    decoder = null;
    pendingFrames.forEach(frame => frame.close());
    pendingFrames = [];
    file?.stop();
    fetchController = null;
  }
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
  const fraction = [0, .38, .75][+link.dataset.chapter];
  history.replaceState(null, '', link.getAttribute('href'));
  scrollTo({ top: start + span * fraction, behavior: reduced.matches ? 'instant' : 'smooth' });
}));

addEventListener('scroll', onScroll, { passive: true });
let resizeTimeout;
addEventListener('resize', () => { clearTimeout(resizeTimeout); resizeTimeout = setTimeout(() => { measure(); if (innerWidth > 768 && menuOpen) setMenu(false, false); }, 100); });
addEventListener('orientationchange', () => setTimeout(measure, 100));
document.addEventListener('visibilitychange', () => {
  previous = 0;
  if (document.hidden) { cancelAnimationFrame(raf); raf = 0; video.pause(); }
  else requestTick();
});
reduced.addEventListener('change', () => { current = target; requestTick(); });
addEventListener('pagehide', () => {
  disposed = true;
  cancelAnimationFrame(raf);
  fetchController?.abort();
  bankSerial++;
  closeBitmaps();
  pendingFrames.forEach(frame => frame.close());
  pendingFrames = [];
  bank = [];
  bankReady = false;
  video.pause();
});
addEventListener('pageshow', event => { if (event.persisted) location.reload(); });
if (document.readyState === 'complete') buildFrameBank();
else addEventListener('load', buildFrameBank, { once: true });
measure();

// Small diagnostics surface for checking real readiness and bounded memory, not UI progress.
window.__flittleSynthetic = { state: () => ({ pageReady, mediaReady, progress, current, target, sectionIndex, paused: video.paused, duration, bankReady, bankFailed, bankBuilding, decodeDone, frames: bank.length, frameBytes: bankBytes, cachedBitmaps: bitmaps.size, maxBitmaps: LRU_MAX, pendingFrames: pendingFrames.length, reducedMotion: reduced.matches, running: Boolean(raf) }) };
