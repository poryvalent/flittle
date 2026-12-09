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
  message.textContent = 'Putting the projects in orbit';
  const section = document.querySelector('.portfolio');
  section.querySelector('[data-reveal]')?.removeAttribute('data-reveal');
  section.querySelector('[data-prev]').addEventListener('click', () => location.assign('/?destination=portfolio'));
  section.querySelector('[data-next]').addEventListener('click', () => location.assign('studio.html?view=connect'));
  async function nativeViewer() {
    const { initMobilePortfolio } = await import('./portfolio-mobile.js');
    state.mobilePortfolio = initMobilePortfolio(section);
    await state.mobilePortfolio.prepare();
  }
  if (matchMedia('(pointer: coarse), (max-width: 767px)').matches) {
    await nativeViewer();
    return;
  }
  try {
    const [{ initOrbit }, { initFocus }, { PROJECTS }] = await Promise.all([
      import('./orbit.js'), import('./focus.js'), import('./projects.js'),
    ]);
    let focus;
    const orbit = initOrbit(section, { onOpen: (project, mesh) => focus?.open(project, mesh) });
    if (!orbit) throw new Error('Orbit unavailable');
    state.orbit = orbit;
    focus = initFocus(document.querySelector('[data-focus]'), { orbit, total: PROJECTS.length });
    state.focus = focus;
    await orbit.ready;
    if (orbit.cards.some(card => !card.material.map)) throw new Error('Project images did not finish loading');
    section.addEventListener('wheel', event => {
      if (root.classList.contains('has-focus')) return;
      event.preventDefault();
      orbit.kick(event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? innerHeight : 1));
    }, { passive: false });
    // The gallery remains accessible to keyboard users alongside its 3D cards.
    const list = document.createElement('details');
    list.className = 'studio-portfolio-index';
    const summary = document.createElement('summary'); summary.textContent = 'Browse projects +'; list.append(summary);
    const entries = document.createElement('div'); list.append(entries);
    PROJECTS.forEach((project, index) => {
      const button = document.createElement('button'); button.type = 'button'; button.textContent = project.title;
      button.addEventListener('click', () => { list.open = false; focus.open(project, orbit.cards[index]); });
      entries.append(button);
    });
    section.append(list);
    await paint();
  } catch (error) {
    console.warn('Using the native project viewer.', error);
    state.fallback = true;
    section.querySelector('.studio-portfolio-index')?.remove();
    await nativeViewer();
  }
}
({ 'dev-shop': devShop, portfolio, connect: contact }[view])().then(ready).catch(failed);
