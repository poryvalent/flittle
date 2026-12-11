// Paint the entrance before any scene or remote renderer can arrive.
(() => {
  const studioViews = ['dev-shop', 'portfolio', 'connect'];
  const requested = new URLSearchParams(location.search).get('view');
  const view = location.pathname.startsWith('/quantitative') ? 'quantitative'
    : location.pathname.startsWith('/synthetic') ? 'synthetic'
    : studioViews.includes(requested) ? requested : 'dev-shop';
  document.documentElement.dataset.entryView = view;
  if (view === 'portfolio') {
    document.documentElement.dataset.studioView = view;
    return;
  }
  document.documentElement.classList.add('entry-pending');
  // A missing enhancement must never prevent the original page from working.
  window.flittleEntryBootstrapTimer = setTimeout(() => {
    if (!window.__flittleEntry) document.documentElement.classList.remove('entry-pending');
  }, 12000);
})();
