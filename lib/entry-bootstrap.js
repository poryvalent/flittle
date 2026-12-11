// Cover each catalogue destination before its scene can paint.
(() => {
  const requested = new URLSearchParams(location.search).get("view");
  const studioViews = ["dev-shop", "portfolio", "connect"];
  const route = location.pathname.split("/").filter(Boolean)[0];
  const routes = ["quantitative", "synthetic", "rival", "dashboard", "panels"];
  const view = routes.includes(route)
    ? route
    : studioViews.includes(requested)
      ? requested
      : "dev-shop";
  document.documentElement.dataset.entryView = view;
  if (studioViews.includes(view))
    document.documentElement.dataset.studioView = view;
  document.documentElement.classList.add("entry-pending");
  window.flittleEntryBootstrapTimer = setTimeout(() => {
    if (!window.__flittleEntry)
      document.documentElement.classList.remove("entry-pending");
  }, 12000);
})();
