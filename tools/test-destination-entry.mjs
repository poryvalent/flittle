// Run with node tools/test-destination-entry.mjs. No browser or packages required.
// The shared lifecycle runs in a small DOM harness with a deterministic clock.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const read = (file) =>
  readFileSync(new URL("../" + file, import.meta.url), "utf8");
const bootstrap = () => read("lib/entry-bootstrap.js");
const lifecycle = () =>
  read("lib/destination-entry.js")
    .replace(/^import\s[\s\S]*?;\r?\n/gm, "")
    .replace(/\bexport\s+(?=function|const|let|class)/g, "");

function harness(
  path,
  {
    reduced = false,
    ready = false,
    loading = false,
    engineError = null,
    fonts = null,
  } = {},
) {
  const observers = [],
    timers = new Map(),
    engines = [],
    events = [],
    warnings = [];
  let clock = 0,
    nextId = 0,
    reloads = 0;
  const schedule = (fn, delay = 0) => {
    const id = ++nextId;
    timers.set(id, { at: clock + delay, fn });
    return id;
  };
  const notify = (target, type, attributeName) => {
    for (const observer of [...observers])
      for (const item of observer.targets) {
        if (item.target !== target) continue;
        if (
          type === "attributes" &&
          (!item.options.attributes ||
            (item.options.attributeFilter &&
              !item.options.attributeFilter.includes(attributeName)))
        )
          continue;
        if (type === "childList" && !item.options.childList) continue;
        observer.callback([{ target, type, attributeName }]);
      }
  };
  let document;
  class Element extends EventTarget {
    constructor(tag) {
      super();
      this.tagName = tag.toUpperCase();
      this.children = [];
      this.parentNode = null;
      this.attributes = new Map();
      this.style = {
        setProperty(k, v) {
          this[k] = String(v);
        },
        removeProperty(k) {
          delete this[k];
        },
        getPropertyValue(k) {
          return this[k] || "";
        },
      };
      this.inert = false;
      this.hidden = false;
      this.text = "";
      this.classes = new Set();
      this.classList = {
        add: (...names) => names.forEach((n) => this.classes.add(n)),
        remove: (...names) => names.forEach((n) => this.classes.delete(n)),
        contains: (n) => this.classes.has(n),
        toggle: (n, on) => {
          const value = on ?? !this.classes.has(n);
          value ? this.classes.add(n) : this.classes.delete(n);
          return value;
        },
      };
      this.dataset = new Proxy(
        {},
        {
          set: (object, key, value) => {
            object[key] = String(value);
            notify(
              this,
              "attributes",
              "data-" + key.replace(/[A-Z]/g, (c) => "-" + c.toLowerCase()),
            );
            return true;
          },
        },
      );
    }
    set className(value) {
      this.classes = new Set(String(value).split(/\s+/).filter(Boolean));
    }
    get className() {
      return [...this.classes].join(" ");
    }
    set textContent(value) {
      this.text = String(value);
      this.replaceChildren();
    }
    get textContent() {
      return (
        this.text + this.children.map((child) => child.textContent).join("")
      );
    }
    set innerHTML(value) {
      this.replaceChildren();
      const stack = [this];
      for (const match of String(value).matchAll(/<\/?[^>]+>|[^<]+/g)) {
        const token = match[0];
        if (token.startsWith("</")) {
          if (stack.length > 1) stack.pop();
          continue;
        }
        if (!token.startsWith("<")) {
          stack.at(-1).text += token;
          continue;
        }
        const tag = token.match(/^<([\w-]+)/)?.[1];
        if (!tag) continue;
        const node = new Element(tag);
        for (const attribute of token
          .slice(tag.length + 1)
          .matchAll(/([\w-]+)(?:="([^"]*)"|='([^']*)')?/g))
          node.setAttribute(attribute[1], attribute[2] ?? attribute[3] ?? "");
        stack.at(-1).append(node);
        if (
          !token.endsWith("/>") &&
          !["br", "img", "input", "hr", "meta", "link"].includes(tag)
        )
          stack.push(node);
      }
    }
    setAttribute(name, value) {
      this.attributes.set(name, String(value));
      if (name === "class") this.className = value;
      if (name === "id") this.id = String(value);
      if (name === "hidden") this.hidden = true;
      if (name === "tabindex") this.tabIndex = Number(value);
    }
    getAttribute(name) {
      return name === "class"
        ? this.className
        : (this.attributes.get(name) ?? null);
    }
    hasAttribute(name) {
      return this.attributes.has(name);
    }
    removeAttribute(name) {
      this.attributes.delete(name);
      if (name === "hidden") this.hidden = false;
    }
    append(...nodes) {
      for (const node of nodes) {
        node.remove();
        node.parentNode = this;
        this.children.push(node);
      }
      notify(this, "childList");
    }
    appendChild(node) {
      this.append(node);
      return node;
    }
    replaceChildren(...nodes) {
      for (const node of this.children) node.parentNode = null;
      this.children = [];
      this.append(...nodes);
    }
    remove() {
      if (!this.parentNode) return;
      const parent = this.parentNode;
      parent.children = parent.children.filter((node) => node !== this);
      this.parentNode = null;
      notify(parent, "childList");
    }
    contains(node) {
      return (
        node === this || this.children.some((child) => child.contains(node))
      );
    }
    matches(selector) {
      if (selector.startsWith("."))
        return this.classList.contains(selector.slice(1));
      if (selector.startsWith("#")) return this.id === selector.slice(1);
      if (selector === "[hidden]") return this.hidden;
      if (selector.startsWith("[")) {
        const [, name, value] =
          selector.match(/^\[([^=\]]+)(?:=["']?([^"'\]]+)["']?)?\]$/) || [];
        return value === undefined
          ? this.hasAttribute(name)
          : this.getAttribute(name) === value;
      }
      return this.tagName.toLowerCase() === selector.toLowerCase();
    }
    closest(selector) {
      return this.matches(selector)
        ? this
        : this.parentNode?.closest(selector) || null;
    }
    querySelectorAll(selector) {
      const selectors = selector.split(",").map((s) => s.trim()),
        found = [];
      const visit = (node) => {
        for (const child of node.children) {
          if (selectors.some((s) => child.matches(s))) found.push(child);
          visit(child);
        }
      };
      visit(this);
      return found;
    }
    querySelector(selector) {
      return this.querySelectorAll(selector)[0] || null;
    }
    focus() {
      document.activeElement = this;
    }
    click() {
      this.dispatchEvent(new Event("click", { cancelable: true }));
    }
    get isConnected() {
      return document.documentElement.contains(this);
    }
  }
  document = new EventTarget();
  document.documentElement = new Element("html");
  document.body = new Element("body");
  document.documentElement.append(document.body);
  Object.assign(document, {
    readyState: loading ? "loading" : "complete",
    hidden: false,
    activeElement: document.body,
    createElement: (tag) => new Element(tag),
    querySelector: (selector) =>
      document.documentElement.querySelector(selector),
    querySelectorAll: (selector) =>
      document.documentElement.querySelectorAll(selector),
  });
  let resolveFonts, rejectFonts;
  if (fonts) {
    document.fonts = Object.assign(new EventTarget(), {
      status: fonts,
      ready: new Promise((resolve, reject) => {
        resolveFonts = () => {
          document.fonts.status = "loaded";
          resolve();
        };
        rejectFonts = reject;
      }),
    });
  }
  const main = new Element("main"),
    priorInert = new Element("nav");
  priorInert.inert = true;
  document.body.append(main, priorInert);
  const media = Object.assign(new EventTarget(), { matches: reduced });
  const window = new EventTarget();
  const dispatch = window.dispatchEvent.bind(window);
  const location = new URL(path, "https://flittle.test");
  location.reload = () => reloads++;
  const env = {
    document,
    window,
    location,
    URL,
    URLSearchParams,
    console: { ...console, warn: (...args) => warnings.push(args) },
    Event,
    CustomEvent,
    AbortController,
    Promise,
    Map,
    Set,
    scrollX: 0,
    scrollY: 0,
    performance: { now: () => clock },
    matchMedia: () => media,
    setTimeout: schedule,
    clearTimeout: (id) => timers.delete(id),
    requestAnimationFrame: (fn) => schedule(() => fn(clock), 16),
    cancelAnimationFrame: (id) => timers.delete(id),
    addEventListener: window.addEventListener.bind(window),
    removeEventListener: window.removeEventListener.bind(window),
    dispatchEvent: (event) => {
      events.push(event.type);
      return dispatch(event);
    },
    MutationObserver: class {
      constructor(callback) {
        this.callback = callback;
        this.targets = [];
        observers.push(this);
      }
      observe(target, options) {
        this.targets.push({ target, options });
      }
      disconnect() {
        this.targets = [];
      }
    },
    createSwarmAssembly(options) {
      if (engineError === "constructor")
        throw new Error("Simulated unsupported animation");
      const engine = {
        options,
        starts: 0,
        finishes: 0,
        pauses: 0,
        resumes: 0,
        destroys: 0,
        layoutChanged: false,
        hasLayoutChanged() {
          return this.layoutChanged;
        },
        start() {
          this.starts++;
          assert.equal(window.__flittleEntry.phase, "assembling");
          assert(events.includes("flittle:entry-reveal"));
          // The real engine owns these temporary target markers. The shared
          // lifecycle also clears the root visibility gate defensively.
          document.documentElement.classList.add("entry-constructing");
          main.classList.add("entry-swarm-target");
          priorInert.classList.add("entry-swarm-surface");
          if (engineError === "start")
            throw new Error("Simulated scene setup failure");
        },
        finish() {
          this.finishes++;
          options.onComplete();
        },
        pause() {
          this.pauses++;
        },
        resume() {
          this.resumes++;
        },
        destroy() {
          this.destroys++;
          if (engineError === "destroy")
            throw new Error("Simulated animation cleanup failure");
          main.classList.remove("entry-swarm-target");
          priorInert.classList.remove("entry-swarm-surface");
        },
      };
      engines.push(engine);
      return engine;
    },
  };
  Object.assign(window, env);
  const context = vm.createContext(env);
  const advance = (ms) => {
    const until = clock + ms;
    let guard = 0;
    while (true) {
      const next = [...timers]
        .filter(([, timer]) => timer.at <= until)
        .sort((a, b) => a[1].at - b[1].at)[0];
      if (!next) break;
      assert(++guard < 1000, "timer loop settles");
      timers.delete(next[0]);
      clock = next[1].at;
      next[1].fn();
    }
    clock = until;
  };
  vm.runInContext(bootstrap(), context);
  if (ready) document.documentElement.dataset.pageReady = "true";
  const mount = () => vm.runInContext(lifecycle(), context);
  return {
    env,
    context,
    window,
    document,
    main,
    priorInert,
    media,
    engines,
    events,
    timers,
    observers,
    warnings,
    mount,
    advance,
    resolveFonts,
    rejectFonts,
    get reloads() {
      return reloads;
    },
  };
}

function assertReleased(test, { markers = true } = {}) {
  for (const name of [
    "entry-pending",
    "entry-mounted",
    "entry-building",
    "entry-constructing",
  ])
    assert(
      !test.document.documentElement.classList.contains(name),
      `${name} must not hide or lock a completed page`,
    );
  if (markers) {
    assert(!test.document.querySelector(".entry-swarm-target"));
    assert(!test.document.querySelector(".entry-swarm-surface"));
  }
  assert(!test.document.querySelector(".destination-entry"));
  assert(!test.main.inert);
  assert(test.priorInert.inert);
}

function pressKey(test, key, shiftKey = false) {
  const event = Object.assign(new Event("keydown", { cancelable: true }), {
    key,
    shiftKey,
  });
  test.document.dispatchEvent(event);
  return event;
}

const routes = [
  ["/studio.html?view=dev-shop", "dev-shop"],
  ["/studio.html?view=portfolio", "portfolio"],
  ["/studio.html?view=connect", "connect"],
  ["/quantitative/", "quantitative"],
  ["/synthetic/", "synthetic"],
  ["/rival/", "rival"],
  ["/dashboard/", "dashboard"],
  ["/panels/", "panels"],
];
for (const [path, view] of routes) {
  const test = harness(path, { ready: true });
  assert.equal(test.document.documentElement.dataset.entryView, view);
  assert(test.document.documentElement.classList.contains("entry-pending"));
  test.mount();
  assert(!test.document.querySelector("[data-entry-skip]"));
  assert(!test.document.querySelector(".destination-entry__back"));
  assert.equal(
    test.document
      .querySelector(".destination-entry")
      .querySelectorAll("a,button")
      .filter((element) => !element.closest("[hidden]")).length,
    0,
    "the opening assembly has no visible controls",
  );
  assert(
    !test.document
      .querySelector(".destination-entry")
      .textContent.includes("Skip animation"),
  );
  test.advance(32);
  assert.equal(test.window.__flittleEntry.view, view);
  assert.equal(test.engines.length, 1);
  assert.equal(test.engines[0].starts, 1);
  assert.equal(
    vm.runInContext("initDestinationEntry()", test.context),
    test.window.__flittleEntry,
  );
  assert.equal(
    test.engines.length,
    1,
    "duplicate initialization reuses the existing lifecycle",
  );
  assert(test.main.inert);
  assert(test.priorInert.inert);
  assert(test.document.documentElement.classList.contains("entry-building"));
  assert(
    test.document.documentElement.classList.contains("entry-constructing"),
  );
  assert(test.main.classList.contains("entry-swarm-target"));
  assert(test.priorInert.classList.contains("entry-swarm-surface"));
  test.engines[0].options.onComplete();
  test.advance(1000);
  assert.equal(test.window.__flittleEntry.phase, "complete");
  assert(!test.main.inert);
  assert(test.priorInert.inert);
  assert(!test.document.documentElement.classList.contains("entry-pending"));
  assert(!test.document.querySelector(".destination-entry"));
  assert.equal(
    test.events.filter((event) => event === "flittle:entry-reveal").length,
    1,
  );
  assert.equal(
    test.events.filter((event) => event === "flittle:entry-complete").length,
    1,
  );
  assert(test.observers.every((observer) => observer.targets.length === 0));
  assertReleased(test);
}

{
  const test = harness("/synthetic/");
  test.mount();
  assert.equal(test.window.__flittleEntry.phase, "loading");
  const added = test.document.createElement("aside");
  test.document.body.append(added);
  assert(added.inert, "new content remains inert while loading");
  test.document.documentElement.dataset.pageReady = "true";
  test.advance(32);
  assert.equal(test.window.__flittleEntry.phase, "assembling");
  const engine = test.engines[0];
  assert.equal(engine.starts, 1);
  test.document.hidden = true;
  test.document.dispatchEvent(new Event("visibilitychange"));
  assert.equal(engine.pauses, 1);
  test.document.hidden = false;
  test.document.dispatchEvent(new Event("visibilitychange"));
  assert.equal(engine.resumes, 1);
  engine.options.onComplete();
  test.advance(1000);
  assert(!added.inert, "dynamically added content recovers its original state");
  const pauseCount = engine.pauses,
    resumeCount = engine.resumes;
  test.document.hidden = true;
  test.document.dispatchEvent(new Event("visibilitychange"));
  test.document.hidden = false;
  test.document.dispatchEvent(new Event("visibilitychange"));
  assert.equal(engine.pauses, pauseCount);
  assert.equal(engine.resumes, resumeCount);
  assert.equal(
    test.timers.size,
    0,
    "completion clears every lifecycle timer and frame",
  );
}

for (const phase of ["loading", "assembling"]) {
  const test = harness("/studio.html?view=connect", {
    ready: phase === "assembling",
  });
  test.mount();
  test.advance(32);
  assert(pressKey(test, "Escape").defaultPrevented);
  test.advance(32);
  assert.equal(
    test.window.__flittleEntry.phase,
    "complete",
    `Escape exits ${phase} immediately`,
  );
  assert.equal(test.window.__flittleEntry.skipped, true);
  assertReleased(test);
  assert(!test.main.inert);
  assert(test.priorInert.inert);
  assert.equal(
    test.document.activeElement,
    test.main,
    "Escape restores useful page focus",
  );
  test.document.documentElement.dataset.pageReady = "true";
  test.advance(25000);
  assert.equal(
    test.events.filter((event) => event === "flittle:entry-complete").length,
    1,
    "late readiness never replays a skipped entrance",
  );
}

for (const engineError of ["constructor", "start"]) {
  const test = harness("/synthetic/", { ready: true, engineError });
  test.mount();
  test.advance(32);
  assert.equal(
    test.window.__flittleEntry.phase,
    "complete",
    `${engineError} failure immediately reveals usable content`,
  );
  assert(!test.main.inert);
  assert(test.priorInert.inert);
  assert.equal(test.timers.size, 0);
  assert.equal(test.warnings.length, 1);
  assertReleased(test);
  assert.equal(
    test.events.filter((event) => event === "flittle:entry-reveal").length,
    1,
  );
  assert.equal(
    test.events.filter((event) => event === "flittle:entry-complete").length,
    1,
  );
}

{
  const test = harness("/synthetic/", { ready: true, engineError: "destroy" });
  test.mount();
  test.advance(32);
  pressKey(test, "Escape");
  assert.equal(test.window.__flittleEntry.phase, "complete");
  // Even if the engine fails before restoring its markers, the root visibility
  // gate and inert lock must be removed and every destination remain usable.
  assertReleased(test, { markers: false });
  assert.equal(test.timers.size, 0);
  assert.equal(test.warnings.length, 1);
  assert.equal(test.engines[0].destroys, 1);
}

for (const event of ["resize", "scroll", "pagehide"]) {
  const test = harness("/synthetic/", { ready: true });
  test.mount();
  test.advance(32);
  if (event === "scroll") test.window.scrollY = test.env.scrollY = 120;
  test.window.dispatchEvent(new Event(event));
  test.advance(32);
  assert.equal(
    test.window.__flittleEntry.phase,
    "complete",
    `${event} safely ends assembly`,
  );
  assert(!test.main.inert);
  assert.equal(test.engines[0].destroys, 1);
  assertReleased(test);
}

// Keep text measurement stable, but never make a stalled font host block Escape
// or extend the entrance indefinitely. No FontFaceSet is required by baseline.
for (const outcome of ["resolve", "reject", "timeout"]) {
  const test = harness("/synthetic/", { ready: true, fonts: "loading" });
  test.mount();
  test.advance(500);
  assert.equal(test.window.__flittleEntry.phase, "assembling");
  assert.equal(
    test.engines[0].starts,
    0,
    "pending font metrics delay measurement",
  );
  assert(!test.document.documentElement.classList.contains("entry-building"));
  test.window.scrollY = test.env.scrollY = 120;
  test.window.dispatchEvent(new Event("scroll"));
  assert.equal(
    test.window.__flittleEntry.phase,
    "assembling",
    "restored scroll before measurement does not skip the entrance",
  );
  test.document.fonts.dispatchEvent(new Event("loadingdone"));
  assert.equal(
    test.window.__flittleEntry.phase,
    "assembling",
    "font events before measurement do not cancel entry",
  );
  if (outcome === "resolve") test.resolveFonts();
  if (outcome === "reject") test.rejectFonts(new Error("Font request failed"));
  await Promise.resolve();
  if (outcome === "timeout") {
    test.advance(149);
    assert.equal(test.engines[0].starts, 0);
    test.advance(17);
  } else test.advance(16);
  assert.equal(test.engines[0].starts, 1, `${outcome} starts exactly once`);
  if (outcome === "timeout") {
    test.resolveFonts();
    await Promise.resolve();
    test.advance(32);
    assert.equal(
      test.engines[0].starts,
      1,
      "late font readiness cannot schedule a second build",
    );
  }
  test.document.fonts.dispatchEvent(new Event("loadingdone"));
  assert.equal(
    test.window.__flittleEntry.phase,
    "assembling",
    "unrelated font events preserve an unchanged measured layout",
  );
  test.engines[0].layoutChanged = true;
  test.document.fonts.dispatchEvent(new Event("loadingdone"));
  assert.equal(
    test.window.__flittleEntry.phase,
    "complete",
    "font metric changes end measured animation safely",
  );
  assertReleased(test);
  assert.equal(test.timers.size, 0);
  const completeCount = test.events.filter(
    (event) => event === "flittle:entry-complete",
  ).length;
  test.document.fonts.dispatchEvent(new Event("loadingdone"));
  assert.equal(
    test.events.filter((event) => event === "flittle:entry-complete").length,
    completeCount,
  );
}

// Use the actual Synthetic runtime and shared lifecycle together. Native
// startup/restoration events must not look like the visitor scrolling away.
for (const readyState of [0, 2]) {
  for (const initialScroll of [0, 2000]) {
    const test = harness("/synthetic/", { fonts: "loaded" });
    const { document, main } = test;
    Object.assign(test.env, {
      innerHeight: 1000,
      innerWidth: 1200,
      scrollY: initialScroll,
    });
    test.window.scrollY = initialScroll;
    main.className = "scroll-video";
    Object.assign(main, { offsetTop: 0, offsetHeight: 5000 });
    const video = document.createElement("video");
    video.id = "scrollVideo";
    Object.assign(video, {
      readyState,
      duration: 7.58,
      currentTime: 0,
      paused: true,
      pause() {
        this.paused = true;
      },
      load() {},
    });
    main.append(video);
    const content = document.createElement("div");
    content.className = "content-overlay";
    document.body.append(content);
    for (let i = 0; i < 3; i++) {
      const section = document.createElement("section");
      section.setAttribute("data-section", String(i));
      content.append(section);
    }
    for (const className of ["media-status", "hamburger", "mobile-menu"]) {
      const node = document.createElement("div");
      node.className = className;
      document.body.append(node);
    }
    for (const attribute of [
      "data-media-message",
      "data-retry",
      "data-chapter-count",
      "data-scroll-label",
    ]) {
      const node = document.createElement("span");
      node.setAttribute(attribute, "");
      document.body.append(node);
    }
    test.mount();
    vm.runInContext(read("synthetic/main.js"), test.context);
    test.window.dispatchEvent(new Event("scroll"));
    assert.equal(test.window.__flittleEntry.phase, "assembling");
    test.advance(32);
    assert.equal(test.engines[0].starts, 1);
    assert.equal(test.window.__flittleEntry.phase, "assembling");
    assert.equal(
      test.window.__flittleSynthetic.state().sectionIndex,
      initialScroll ? 1 : 0,
    );
    assert.equal(
      test.window.__flittleSynthetic.state().mediaReady,
      readyState >= 2,
    );
    assert.equal(
      video.currentTime,
      readyState >= 2 && initialScroll ? 3.75 : 0,
    );
    for (let i = 0; i < 3; i++) {
      test.window.dispatchEvent(new Event("scroll"));
      test.document.fonts.dispatchEvent(new Event("loadingdone"));
    }
    test.window.scrollY = test.env.scrollY = initialScroll + 0.5;
    test.window.dispatchEvent(new Event("scroll"));
    assert.equal(
      test.window.__flittleEntry.phase,
      "assembling",
      "no-op scroll, subpixel settling and font events do not swallow the Synthetic entrance",
    );
    test.engines[0].options.onComplete();
    test.advance(240);
    assert.equal(test.window.__flittleEntry.phase, "complete");
    assertReleased(test);
  }
}

{
  const test = harness("/synthetic/", { ready: true, fonts: "loading" });
  test.mount();
  test.advance(100);
  pressKey(test, "Escape");
  assert.equal(test.window.__flittleEntry.phase, "complete");
  assert.equal(test.engines[0].starts, 0);
  assertReleased(test);
  assert.equal(test.timers.size, 0, "Escape cancels the bounded font wait");
  test.resolveFonts();
  await Promise.resolve();
  test.advance(25000);
  assert.equal(
    test.engines[0].starts,
    0,
    "settled fonts never restart a skipped build",
  );
  assert.equal(test.timers.size, 0);
  assertReleased(test);
}

{
  const test = harness("/synthetic/");
  test.mount();
  const overlay = test.document.querySelector(".destination-entry");
  const key = (key, shiftKey = false) => pressKey(test, key, shiftKey);
  assert(key("Tab", true).defaultPrevented);
  assert.equal(
    test.document.activeElement,
    test.document.body,
    "an empty focus list remains safe before Retry appears",
  );
  assert(key("Tab").defaultPrevented);
  assert.equal(test.document.activeElement, test.document.body);
  test.advance(8001);
  const retry = overlay.querySelector("[data-entry-retry]");
  assert(key("Tab", true).defaultPrevented);
  assert.equal(test.document.activeElement, retry);
  assert(key("Tab").defaultPrevented);
  assert.equal(
    test.document.activeElement,
    retry,
    "Retry becomes the only focus stop",
  );
  retry.click();
  assert.equal(test.reloads, 1);
  assert(key("Escape").defaultPrevented);
  assert.equal(test.window.__flittleEntry.phase, "complete");
  assert(test.window.__flittleEntry.skipped);
  assert.equal(test.document.activeElement, test.main);
}

{
  const test = harness("/synthetic/", { ready: true });
  test.mount();
  test.advance(32);
  test.media.matches = true;
  test.media.dispatchEvent(new Event("change"));
  assert.equal(
    test.window.__flittleEntry.phase,
    "complete",
    "enabling reduced motion cancels assembly",
  );
  assert(!test.main.inert);
}

{
  const test = harness("/quantitative/");
  test.mount();
  test.advance(8001);
  assert(
    !test.document.querySelector(".destination-entry__help").hidden,
    "delayed preparation offers an escape",
  );
  test.advance(12001);
  assert.equal(
    test.window.__flittleEntry.phase,
    "complete",
    "unresolved readiness cannot lock the page past twenty seconds",
  );
  assert(!test.main.inert);
  assert.equal(test.timers.size, 0);
}

for (const ready of [false, true]) {
  const test = harness("/studio.html?view=portfolio", { ready });
  test.mount();
  test.advance(32);
  test.window.dispatchEvent(
    Object.assign(new Event("pageshow"), { persisted: true }),
  );
  test.advance(32);
  assert.equal(
    test.window.__flittleEntry.phase,
    "complete",
    "BFCache restore clears pending entrance",
  );
  assert(!test.main.inert);
  assert.equal(
    test.events.filter((event) => event === "flittle:entry-complete").length,
    1,
  );
}

{
  const test = harness("/synthetic/", { ready: true, reduced: true });
  test.mount();
  test.advance(32);
  if (test.window.__flittleEntry.phase !== "complete")
    test.engines[0].options.onComplete();
  test.advance(160);
  assert.equal(
    test.window.__flittleEntry.phase,
    "complete",
    "reduced motion uses a brief handoff",
  );
  assert(!test.main.inert);
}

for (const view of ["rival", "dashboard", "panels"]) {
  const test = harness(`/${view}/`, { loading: true });
  test.mount();
  assert.equal(test.window.__flittleEntry.phase, "loading");
  test.document.readyState = "interactive";
  test.document.dispatchEvent(new Event("DOMContentLoaded"));
  test.advance(32);
  assert.equal(
    test.window.__flittleEntry.phase,
    "assembling",
    `${view} uses DOM readiness without a network dependency`,
  );
  test.engines[0].options.onComplete();
  test.advance(1000);
}

{
  const test = harness("/synthetic/");
  test.advance(12001);
  assert(
    !test.document.documentElement.classList.contains("entry-pending"),
    "missing entry module fails open",
  );
  assert(!test.main.inert);
}

for (const path of [
  "rival/index.html",
  "dashboard/index.html",
  "panels/index.html",
]) {
  const html = read(path);
  for (const src of [
    "/lib/entry-bootstrap.js",
    "/destination-entry.css",
    "/lib/destination-entry.js",
  ])
    assert.equal(
      html.split(src).length - 1,
      1,
      `${path} has exactly one ${src}`,
    );
  assert(
    html.includes(
      path.startsWith("panels/")
        ? 'href="/synthetic/"'
        : 'href="/quantitative/"',
    ),
    "child Back target remains intact",
  );
}
assert(
  !read("index.html").includes("entry-bootstrap.js"),
  "homepage keeps its robot assembly",
);
assert(read("lib/rover-hub.js").includes("createRoverBoot"));

// The actual Quantitative handoff must expose stable live text before target
// selection, even though its normal intro writes opacity on every frame.
for (const phase of ["loading", "complete"]) {
  const test = harness("/quantitative/"),
    { document, main } = test;
  test.window.__flittleEntry = { phase };
  for (const className of [
    "loading",
    "menu",
    "menu-toggle",
    "scroll-cue",
    "magnifier",
    "sound",
    "fallback-note",
  ]) {
    const node = document.createElement("div");
    node.className = className;
    main.append(node);
  }
  for (const attribute of ["data-route", "data-route-percent"]) {
    const node = document.createElement("span");
    node.setAttribute(attribute, "");
    main.append(node);
  }
  const chapter = document.createElement("section");
  chapter.className = "chapter";
  chapter.dataset.scene = "0";
  main.append(chapter);
  const hero = document.createElement("div");
  hero.className = "copy copy--hero";
  hero.dataset.start = "0";
  hero.dataset.end = ".43";
  hero.closest = () => chapter;
  chapter.append(hero);
  const later = document.createElement("div");
  later.className = "copy copy--statement";
  later.dataset.start = ".47";
  later.dataset.end = "1";
  later.closest = () => chapter;
  chapter.append(later);
  Object.assign(test.env, {
    innerWidth: 1280,
    innerHeight: 800,
    devicePixelRatio: 1,
    scrollY: 0,
    THREE: {
      MathUtils: {
        clamp: (value, low, high) => Math.max(low, Math.min(high, value)),
      },
    },
  });
  const source = read("quantitative/quantitative.js")
    .replace(/^import\s[^\n]+\r?\n/gm, "")
    .replace(/\bboot\(\);\s*$/, "");
  vm.runInContext(
    source +
      "\n globalThis.quantTest={prepare(){ready=true;starts=[0];lengths=[2400];currentY=0;currentScene=0;},revealed:()=>sharedEntryRevealed,intro:()=>introStart};",
    test.context,
  );
  assert.equal(
    test.env.quantTest.revealed(),
    phase === "complete",
    "late Quantitative modules honor an already skipped entry",
  );
  test.env.quantTest.prepare();
  test.window.dispatchEvent(new CustomEvent("flittle:entry-reveal"));
  assert(test.env.quantTest.revealed());
  assert.equal(test.env.quantTest.intro(), -3000);
  assert.equal(hero.style.opacity, "1.000");
  assert.equal(hero.style.visibility, "visible");
  assert(!hero.inert);
  assert(hero.classList.contains("is-current"));
  assert.equal(hero.style.transform, "translateY(0px) scale(1)");
  assert.equal(document.querySelector(".scroll-cue").style.opacity, "1");
  assert.equal(later.style.visibility, "hidden");
  assert(later.inert);
}
console.log(
  "PASS eight destination routes, live readiness, lifecycle cleanup, inert restoration and child-page includes",
);
