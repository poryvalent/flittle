// Entry point. The page opens on the flittle ink cover and scrolls into the story: the bust on its
// plain dark ground, the pinned zoom-out, the services and approach screens, then the portfolio
// orbit and the invitation. This wires it all together: the cover's reveal, smooth corners, the
// header clock, the onboarding reveals, the bottom veil, the page tone, the bust with its scroll
// and pointer choreography, the orbit with its hold, and the contact section. The story header
// stays hidden under the cover.
import { invite } from './lib/boot.js';
import { initSquircles } from './lib/squircle.js';
import { initClock } from './lib/header.js';
import { initReveal } from './lib/reveal.js';
import { initCatalogueMotion } from './lib/catalogue-motion.js';
import { initVeil } from './lib/veil.js';
import { initTone } from './lib/tone.js';
import { createCloud, MODEL_URL } from './lib/cloud.js';
import { createScroll } from './lib/scroll.js';
import { initCursor } from './lib/cursor.js';
import { initFrame } from './lib/frame.js';
import { initOrbit } from './lib/orbit.js';
import { initMobilePortfolio } from './lib/portfolio-mobile.js';
import { initHold } from './lib/hold.js';
import { initFocus } from './lib/focus.js';
import { PROJECTS } from './lib/projects.js';
import { siteAssetsReady } from './lib/preload.js';
import { siteReadiness, completeSiteTask, failSiteTask, trackSiteTask } from './lib/site-readiness.js';

const root = document.documentElement;

try {
initSquircles();
initClock();
initReveal();
initCatalogueMotion();
initVeil();
const tone = initTone();

// ---- the cover state ----
tone.cover(root.classList.contains('is-cover'));
document.addEventListener('flittle:cover', event => tone.cover(event.detail.up));

// ---- the bust ----
const stage = document.querySelector('[data-stage]');
const cloud = createCloud(stage);
const scroll = createScroll();
initFrame(cloud, { scroll, onGround: (g) => tone.set(g) });

const sceneReady = trackSiteTask('model', () => cloud.load(MODEL_URL))
  .then(async () => {
    await trackSiteTask('effects', async () => {
      initCursor(cloud, scroll);
      await cloud.warmup();
    });
  });
sceneReady.catch(() => {});

// ---- the portfolio orbit, the hold that gives it the wheel, and the closing invitation ----
// The portfolio sits last, after the product catalogue: its up arrow goes back to the catalogue,
// its down arrow on to the sign-off.
const work = document.querySelector('.portfolio');
const contact = document.querySelector('.contact');
const beforeWork = document.querySelector('#products');
const approach = document.querySelector('#approach .screen__col') || document.querySelector('#approach');
let focus = null, orbit = null, hold = null, mobilePortfolio = null, orbitReady;
// Keep the initial interaction mode through phone rotation. Only the native
// viewer receives mobile CSS; an existing desktop orbit is never restyled.
const mobileWork = matchMedia('(pointer: coarse), (max-width: 767px)').matches;
if (mobileWork) {
  mobilePortfolio = initMobilePortfolio(work, {
    next: contact,
    prev: () => beforeWork ? beforeWork.getBoundingClientRect().top + window.scrollY : approach.getBoundingClientRect().top + window.scrollY - 0.14 * window.innerHeight,
  });
  orbitReady = trackSiteTask('orbit', () => mobilePortfolio.prepare());
} else {
orbit = initOrbit(work, { cloud, onOpen: (project, mesh) => focus?.open(project, mesh) });
orbitReady = trackSiteTask('orbit', async () => {
  if (!orbit) throw new Error('The project galaxy could not initialize. Please retry loading the website.');
  await orbit.ready;
  // TextureLoader's error callback settles orbit.ready. A decoded source must
  // also reach every actual card material before the galaxy is ready to show.
  if (orbit.cards.some(card => !card.material.map)) throw new Error('The project images could not finish preparing. Please retry loading the website.');
});
focus = initFocus(document.querySelector('[data-focus]'), { orbit, total: PROJECTS.length });
hold = initHold(work, {
  onWheel: (dy) => orbit?.kick(dy),
  next: contact,
  prev: () => beforeWork ? beforeWork.getBoundingClientRect().top + window.scrollY : approach.getBoundingClientRect().top + window.scrollY - 0.14 * window.innerHeight,
  nextButton: work.querySelector('[data-next]'),
  prevButton: work.querySelector('[data-prev]'),
});
}
orbitReady.catch(() => {});

// Exposed for debugging and automated checks only.
window.__kin = { cloud, scroll, orbit, hold, invite, focus, mobilePortfolio };
completeSiteTask('modules');

// Start loading and compiling immediately, behind the arcade entrance.
Promise.all([sceneReady, orbitReady, siteAssetsReady]).then(() => {
  if (siteReadiness.getState().ready) window.__flittleLoader?.markSiteReady();
}).catch(error => { console.error('The website is not ready yet.', error); });
} catch (error) {
  failSiteTask('modules', error);
  console.error('The website could not initialize.', error);
}
