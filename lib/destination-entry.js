import { entryArt } from './entry-art.js';

const root = document.documentElement;
const view = root.dataset.entryView;
const scenes = {
  'dev-shop': ['01', 'Dev Shop', 'A few ideas. All the right pieces.'],
  quantitative: ['02', 'Quantitative Analysis', 'Finding the signal in the noise.'],
  synthetic: ['03', 'Synthetic Customers', 'One idea. A world of perspectives.'],
  portfolio: ['04', 'Portfolio', 'Putting our work into orbit.'],
  connect: ['05', 'Connect with us', 'Making a little room for hello.'],
};
const [number, name, caption] = scenes[view] || scenes['dev-shop'];
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const started = performance.now();
const overlay = document.createElement('section');
overlay.className = 'destination-entry';
overlay.dataset.entryView = view;
overlay.setAttribute('role', 'status');
overlay.setAttribute('aria-live', 'polite');
overlay.setAttribute('aria-label', `Opening ${name}`);
overlay.innerHTML = `
  <header class="destination-entry__header">
    <span class="destination-entry__brand"><span class="flittle-wordmark" role="img" aria-label="Flittle"><span class="flittle-wordmark__letters" aria-hidden="true">fli</span><img class="flittle-wordmark__mascot" src="/assets/mascot.svg" width="354" height="361" alt="" draggable="false"><span class="flittle-wordmark__letters" aria-hidden="true">le</span></span></span>
    <a class="destination-entry__back" href="/?destination=${view}"><span aria-hidden="true">↖</span> Catalogue</a>
  </header>
  <div class="destination-entry__scene" aria-hidden="true">${entryArt(view)}</div>
  <footer class="destination-entry__footer">
    <p class="destination-entry__eyebrow">Opening / ${number}</p>
    <h1 class="destination-entry__title">${name}</h1>
    <p class="destination-entry__caption">${caption}</p>
    <div class="destination-entry__track" aria-hidden="true"><span></span></div>
    <p class="destination-entry__help" hidden>Still preparing your scene. <button type="button" data-entry-retry>Try again ↻</button></p>
  </footer>`;

const inertStates = new Map();
function coverContent() {
  for (const child of document.body.children) {
    if (child === overlay || /^(SCRIPT|STYLE|LINK|TEMPLATE|NOSCRIPT)$/.test(child.tagName) || inertStates.has(child)) continue;
    inertStates.set(child, child.inert);
    child.inert = true;
  }
}
coverContent();
document.body.append(overlay);
root.classList.add('entry-mounted', 'entry-enhanced', 'entry-pending');
clearTimeout(window.flittleEntryBootstrapTimer);
const state = window.__flittleEntry = { view, phase: 'loading', ready: false };
let revealTimer, finishTimer;
const delayedTimer = setTimeout(() => {
  if (state.phase !== 'loading') return;
  overlay.classList.add('is-delayed');
  overlay.querySelector('.destination-entry__help').hidden = false;
}, 9000);
overlay.querySelector('[data-entry-retry]').addEventListener('click', () => location.reload());

function finish() {
  if (state.phase === 'complete') return;
  clearTimeout(revealTimer); clearTimeout(finishTimer); clearTimeout(delayedTimer);
  observer.disconnect(); addedContent.disconnect();
  const restoreFocus = overlay.contains(document.activeElement);
  for (const [element, wasInert] of inertStates) element.inert = wasInert;
  root.classList.remove('entry-pending', 'entry-mounted');
  state.phase = 'complete';
  overlay.remove();
  // Scrollbar restoration changes available scene width on some browsers.
  dispatchEvent(new Event('resize'));
  dispatchEvent(new CustomEvent('flittle:entry-complete', { detail: { view } }));
  if (restoreFocus || document.activeElement === document.body) {
    const main = document.querySelector('main');
    if (main) { if (!main.hasAttribute('tabindex')) main.tabIndex = -1; main.focus({ preventScroll: true }); }
  }
}
function reveal() {
  if (state.phase !== 'loading') return;
  state.phase = 'revealing';
  clearTimeout(delayedTimer);
  overlay.querySelector('.destination-entry__help').hidden = true;
  overlay.querySelector('.destination-entry__eyebrow').textContent = `Ready / ${number}`;
  overlay.classList.add('is-revealing');
  dispatchEvent(new CustomEvent('flittle:entry-reveal', { detail: { view } }));
  finishTimer = setTimeout(finish, reduced.matches ? 120 : 340);
}
function checkReady() {
  if (root.dataset.pageReady !== 'true' || state.ready) return;
  state.ready = true;
  // Keep the reveal brief once content is usable.
  revealTimer = setTimeout(reveal, Math.max(0, (reduced.matches ? 0 : 250) - (performance.now() - started)));
}
const observer = new MutationObserver(checkReady);
observer.observe(root, { attributes: true, attributeFilter: ['data-page-ready'] });
const addedContent = new MutationObserver(coverContent);
addedContent.observe(document.body, { childList: true });
checkReady();
addEventListener('pageshow', event => {
  // A restored, ready page must not replay or leave a half-finished curtain.
  if (event.persisted && root.dataset.pageReady === 'true') finish();
});
