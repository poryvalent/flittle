import { createSwarmAssembly } from "./entry-swarm.js";

const DESTINATIONS = {
  "dev-shop": "Dev Shop",
  quantitative: "Quantitative Analysis",
  synthetic: "Synthetic Customers",
  portfolio: "Portfolio",
  connect: "Connect",
  rival: "Rival Watch",
  dashboard: "Dashboard",
  panels: "Panels",
};
const STATIC_VIEWS = new Set(["rival", "dashboard", "panels"]);

export function initDestinationEntry({
  root = document.documentElement,
  view = root.dataset.entryView,
} = {}) {
  if (!DESTINATIONS[view]) return null;
  if (window.__flittleEntry) return window.__flittleEntry;
  const name = DESTINATIONS[view];
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const state = (window.__flittleEntry = {
    view,
    phase: "loading",
    ready: false,
    skipped: false,
  });
  const overlay = document.createElement("section");
  overlay.className = "destination-entry is-waiting";
  overlay.dataset.entryView = view;
  overlay.setAttribute("aria-label", `Opening ${name}`);
  overlay.innerHTML = `
    <div class="destination-entry__backdrop" aria-hidden="true"></div>
    <div class="destination-entry__status" role="status" aria-live="polite" aria-atomic="true">
      <span data-entry-status>Preparing ${name}</span>
    </div>
    <p class="destination-entry__help" hidden>Taking a little longer. <button type="button" data-entry-retry>Retry</button></p>`;
  const inertStates = new Map();
  let engine,
    observer,
    addedContent,
    delayedTimer,
    escapeTimer,
    fontTimer,
    revealTimer,
    startFrame;
  let revealSent = false;
  let assemblyStarted = false;
  let assemblyScroll = { x: 0, y: 0 };
  const status = overlay.querySelector("[data-entry-status]");
  const help = overlay.querySelector(".destination-entry__help");
  function coverContent() {
    for (const child of document.body.children) {
      if (
        child === overlay ||
        /^(SCRIPT|STYLE|LINK|TEMPLATE|NOSCRIPT)$/.test(child.tagName) ||
        inertStates.has(child)
      )
        continue;
      inertStates.set(child, child.inert);
      child.inert = true;
    }
  }
  function emitReveal() {
    if (revealSent) return;
    revealSent = true;
    dispatchEvent(
      new CustomEvent("flittle:entry-reveal", { detail: { view } }),
    );
  }
  function finish() {
    if (state.phase === "complete") return;
    clearTimeout(delayedTimer);
    clearTimeout(escapeTimer);
    clearTimeout(fontTimer);
    clearTimeout(revealTimer);
    cancelAnimationFrame(startFrame);
    observer?.disconnect();
    addedContent?.disconnect();
    try {
      engine?.destroy();
    } catch (error) {
      console.warn("Cursor cleanup failed. Releasing the destination.", error);
    }
    const restoreFocus = overlay.contains(document.activeElement);
    for (const [element, inert] of inertStates) element.inert = inert;
    inertStates.clear();
    root.classList.remove(
      "entry-pending",
      "entry-mounted",
      "entry-building",
      "entry-constructing",
    );
    emitReveal();
    state.phase = "complete";
    overlay.remove();
    removeEventListener("resize", resized);
    removeEventListener("scroll", scrolled);
    removeEventListener("pageshow", restored);
    removeEventListener("pagehide", leaving);
    document.removeEventListener("visibilitychange", visibility);
    document.removeEventListener("keydown", keydown);
    document.removeEventListener("DOMContentLoaded", staticReady);
    document.fonts?.removeEventListener?.("loadingdone", fontLayoutChanged);
    reduced.removeEventListener?.("change", motionChanged);
    dispatchEvent(new Event("resize"));
    dispatchEvent(
      new CustomEvent("flittle:entry-complete", { detail: { view } }),
    );
    if (restoreFocus || document.activeElement === document.body) {
      const main = document.querySelector("main");
      if (main) {
        if (!main.hasAttribute("tabindex")) main.tabIndex = -1;
        main.focus({ preventScroll: true });
      }
    }
  }
  function skip() {
    state.skipped = true;
    finish();
  }
  function assembled() {
    if (state.phase === "complete" || state.phase === "revealing") return;
    state.phase = "revealing";
    overlay.classList.add("is-revealing");
    status.textContent = `${name} is ready`;
    revealTimer = setTimeout(finish, reduced.matches ? 0 : 220);
  }
  function beginBuild() {
    if (state.phase !== "assembling") return;
    startFrame = requestAnimationFrame(() => {
      if (state.phase !== "assembling") return;
      try {
        root.classList.add("entry-building");
        engine.start();
        if (state.phase !== "assembling") return;
        assemblyStarted = true;
        assemblyScroll = { x: window.scrollX || 0, y: window.scrollY || 0 };
        overlay.classList.remove("is-waiting");
        overlay.classList.add("is-assembling");
        status.textContent = `Assembling ${name}`;
        document.fonts?.addEventListener?.("loadingdone", fontLayoutChanged);
        if (document.hidden) engine.pause();
      } catch (error) {
        console.warn(
          "Cursor entrance unavailable. Showing the destination.",
          error,
        );
        finish();
      }
    });
  }
  function checkReady() {
    if (state.phase !== "loading" || root.dataset.pageReady !== "true") return;
    state.ready = true;
    clearTimeout(delayedTimer);
    help.hidden = true;
    state.phase = "assembling";
    emitReveal();
    if (reduced.matches) {
      finish();
      return;
    }
    // Stable font metrics keep each writing cursor attached to the actual line.
    // A slow font host must never keep the destination locked indefinitely.
    if (document.fonts?.status === "loading") {
      let queued = false;
      const ready = () => {
        if (queued) return;
        queued = true;
        clearTimeout(fontTimer);
        beginBuild();
      };
      fontTimer = setTimeout(ready, 650);
      document.fonts.ready.then(ready, ready);
    } else beginBuild();
  }
  function fontLayoutChanged() {
    if (state.phase !== "assembling" || !assemblyStarted) return;
    if (engine?.hasLayoutChanged?.()) finish();
  }
  function visibility() {
    if (document.hidden) engine?.pause();
    else engine?.resume();
  }
  function resized() {
    if (state.phase === "assembling" || state.phase === "revealing") finish();
  }
  function scrolled() {
    if (state.phase !== "assembling" || !assemblyStarted) return;
    // Browsers can emit an initial scroll notification without moving the page.
    // Only real movement invalidates the cursor positions measured at startup.
    if (
      Math.abs((window.scrollX || 0) - assemblyScroll.x) > 1 ||
      Math.abs((window.scrollY || 0) - assemblyScroll.y) > 1
    )
      finish();
  }
  function restored(event) {
    if (event.persisted) finish();
  }
  function leaving() {
    finish();
  }
  function motionChanged() {
    if (reduced.matches) finish();
  }
  function staticReady() {
    if (state.phase === "complete") return;
    root.dataset.pageReady = "true";
    checkReady();
  }
  function keydown(event) {
    if (event.key === "Escape") {
      event.preventDefault();
      skip();
    }
    if (event.key !== "Tab") return;
    const items = [...overlay.querySelectorAll("a,button")].filter(
      (el) => !el.closest("[hidden]"),
    );
    if (!items.length) {
      event.preventDefault();
      return;
    }
    const first = items[0],
      last = items[items.length - 1];
    if (
      event.shiftKey &&
      (document.activeElement === first ||
        !overlay.contains(document.activeElement))
    ) {
      event.preventDefault();
      last?.focus();
    } else if (
      !event.shiftKey &&
      (document.activeElement === last ||
        !overlay.contains(document.activeElement))
    ) {
      event.preventDefault();
      first?.focus();
    }
  }
  coverContent();
  document.body.append(overlay);
  root.classList.add("entry-mounted", "entry-enhanced", "entry-pending");
  clearTimeout(window.flittleEntryBootstrapTimer);
  overlay
    .querySelector("[data-entry-retry]")
    .addEventListener("click", () => location.reload());
  observer = new MutationObserver(checkReady);
  observer.observe(root, {
    attributes: true,
    attributeFilter: ["data-page-ready"],
  });
  addedContent = new MutationObserver(coverContent);
  addedContent.observe(document.body, { childList: true });
  addEventListener("resize", resized);
  addEventListener("scroll", scrolled, { passive: true });
  addEventListener("pageshow", restored);
  addEventListener("pagehide", leaving);
  document.addEventListener("visibilitychange", visibility);
  document.addEventListener("keydown", keydown);
  reduced.addEventListener?.("change", motionChanged);
  delayedTimer = setTimeout(() => {
    if (state.phase === "loading") help.hidden = false;
  }, 8000);
  // The enhancement must never trap usable content after a failed scene request.
  escapeTimer = setTimeout(finish, 20000);
  try {
    engine = createSwarmAssembly({
      overlay,
      view,
      reduced,
      onComplete: assembled,
    });
    if (document.hidden) engine.pause();
  } catch (error) {
    console.warn("Cursor entrance could not start.", error);
    finish();
    return state;
  }
  if (STATIC_VIEWS.has(view)) {
    if (document.readyState === "loading")
      document.addEventListener("DOMContentLoaded", staticReady, {
        once: true,
      });
    else root.dataset.pageReady = "true";
  }
  checkReady();
  return state;
}

if (typeof document !== "undefined" && document.body) initDestinationEntry();
