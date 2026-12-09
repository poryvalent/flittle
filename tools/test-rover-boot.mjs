import assert from 'node:assert/strict';
import { createRoverBoot } from '../lib/rover-boot.js';
import { paintRobot } from '../lib/rover-driver.js';

// Step a deterministic clock so a cached image or a slow frame can't conceal
// an omitted assembly step. No browser, network, or real timers are required.
function element() {
  const classes = new Set();
  return {
    children: [], dataset: {},
    style: { setProperty(key, value) { this[key] = value; } },
    classList: {
      add: name => classes.add(name), remove: name => classes.delete(name),
      contains: name => classes.has(name),
      toggle(name, on) { if (on) classes.add(name); else classes.delete(name); },
    },
    append(child) { this.children.push(child); },
    setAttribute(key, value) { this[key] = value; },
    cloneNode: element,
  };
}

function start(reduced) {
  let now = 0, frame, timer, completions = 0;
  const root = element(), overlay = element(), robot = element(), assembly = element();
  const bar = Object.assign(element(), { firstElementChild: element() });
  overlay.querySelector = selector => ({
    '.boot-assembly': assembly, '[role="progressbar"]': bar,
  })[selector] || element();
  robot.querySelector = () => element();
  robot.getBoundingClientRect = () => ({ left: 500, top: 400, width: 100, height: 120 });
  assembly.getBoundingClientRect = () => ({ left: 200, top: 100, width: 200, height: 240 });
  Object.assign(globalThis, {
    document: { documentElement: root, createElement: element },
    innerHeight: 800, innerWidth: 1200,
    requestAnimationFrame(fn) { frame = fn; return 1; },
    cancelAnimationFrame() { frame = null; },
    setTimeout(fn, delay) { timer = { fn, at: now + delay }; return 2; },
    clearTimeout() { timer = null; },
  });
  const boot = createRoverBoot({
    overlay, robot, paintRobot, sheetUrl: '/missing.webp',
    reducedMotion: { matches: reduced }, onComplete() { completions++; },
  });
  const seen = new Set();
  function run(ms) {
    for (let end = now + ms; now < end;) {
      now += 20;
      const next = frame;
      frame = null;
      next?.(now);
      if (timer && now >= timer.at) {
        const { fn } = timer;
        timer = null;
        fn();
      }
      seen.add(assembly.children.filter(p => p.classList.contains('is-fitted')).length);
    }
  }
  assert.equal(overlay.hidden, false);
  assert.equal(assembly.children.length, 5);
  assert(assembly.children.every(p => p.children.length === 1), 'each piece has inline fallback art');
  return { boot, run, seen, bar, overlay, assembly, finished() {
    assert.equal(completions, 1);
    assert.equal(overlay.hidden, true);
    assert(!root.classList.contains('playground-booting'));
  } };
}

for (const reduced of [false, true]) {
  const intro = start(reduced);
  intro.boot.complete();
  intro.run(2200);
  assert.deepEqual([...intro.seen], [0, 1, 2, 3, 4, 5]);
  assert.equal(intro.bar['aria-valuenow'], '100');
  assert.equal(intro.overlay.hidden, false, 'hold the finished robot before revealing the page');
  intro.run(300);
  assert.equal(intro.overlay.classList.contains('is-opening'), !reduced);
  if (!reduced) {
    assert.equal(intro.assembly.style['--landing-x'], '250px');
    assert.equal(intro.assembly.style['--landing-y'], '240px');
    assert.equal(intro.assembly.style['--landing-scale'], '0.5');
  }
  intro.run(1000);
  intro.finished();
}

const slow = start(false);
slow.run(5000);
assert(slow.seen.has(5));
assert.equal(slow.overlay.hidden, false);
slow.boot.setProgress(75);
slow.run(500);
assert(Number(slow.bar['aria-valuenow']) < 100);
slow.boot.complete();
slow.run(1500);
slow.finished();

const skipped = start(false);
skipped.boot.skip();
skipped.finished();
skipped.boot.complete();
skipped.run(5000);
skipped.finished();
console.log('Rover assembly, reduced motion, fallback, landing and skip passed.');
