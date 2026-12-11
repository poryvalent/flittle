// Each destination prepares its own scene behind a matching catalogue entrance.
const root = document.documentElement;
const views = ['dev-shop', 'portfolio', 'connect'];
const requested = new URLSearchParams(location.search).get('view');
const view = views.includes(requested) ? requested : 'dev-shop';
root.dataset.studioView = view;
root.classList.add('js');
const names = { 'dev-shop': 'Dev shop', portfolio: 'Portfolio', connect: 'Connect with us' };
document.title = `${names[view]} — Flittle`;
document.querySelector('[data-catalogue]').href = `/?destination=${view}`;
document.querySelector(`[data-view-link="${view}"]`)?.setAttribute('aria-current', 'page');
document.querySelector('#studio-main').append(document.querySelector(`#view-${view}`).content.cloneNode(true));
const status = document.querySelector('[data-studio-status]');
const message = document.querySelector('[data-studio-message]');
const retry = document.querySelector('[data-studio-retry]');
retry.addEventListener('click', () => location.reload());
const state = window.__flittleStudio = { view, ready: false, fallback: false };
const paint = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
function ready() {
  state.ready = true;
  root.dataset.pageReady = 'true';
  status.hidden = true;
  document.dispatchEvent(new CustomEvent('flittle:loaded'));
  window.dispatchEvent(new CustomEvent('flittle:destination-ready', { detail: { view } }));
}
function failed(error) {
  console.warn('The optional destination animation could not load.', error);
  state.fallback = true;
  root.dataset.pageReady = 'true';
  root.classList.add('studio-fallback');
  status.classList.add('is-error');
  message.textContent = 'Animation unavailable. You can still explore below.';
  retry.hidden = false;
}
async function contact() {
  message.textContent = 'Making room for a hello';
  const { initContact } = await import('./contact.js');
  state.contact = initContact(document.querySelector('.contact'));
  await paint();
}
async function devShop() {
  message.textContent = 'Preparing the studio';
  const [{ initSquircles }, { initReveal }] = await Promise.all([import('./squircle.js'), import('./reveal.js')]);
  initSquircles(); initReveal();
  const [{ createCloud, MODEL_URL }, { createScroll }, { initFrame }, { initCursor }] = await Promise.all([
    import('./cloud.js'), import('./scroll.js'), import('./frame.js'), import('./cursor.js'),
  ]);
  const cloud = createCloud(document.querySelector('[data-stage]'));
  const scroll = createScroll();
  // The original cover put the phone's head below the fold. Keep it in view
  // while this standalone first screen is up, then rejoin the original route.
  const at = scroll.at;
  scroll.at = (y, heroY) => {
    const lift = innerWidth < 768 ? .56 * (1 - Math.min(1, Math.max(0, (y - scroll.tops.os) / (innerHeight * .8)))) : 0;
    return at(y, heroY + lift);
  };
  state.cloud = cloud; state.scroll = scroll;
  initFrame(cloud, { scroll });
  await cloud.load(MODEL_URL);
  initCursor(cloud, scroll, { allowAtTop: true });
  await cloud.warmup();
  cloud.render();
  await paint();
}
async function portfolio() {
  message.textContent = 'Lighting the project shelf';
  const { initAtlasPortfolio } = await import('./atlas-portfolio.js');
  state.portfolio = await initAtlasPortfolio(document.querySelector('.atlas'));
  state.fallback = state.portfolio.fallback || false;
}
({ 'dev-shop': devShop, portfolio, connect: contact }[view])().then(ready).catch(failed);
