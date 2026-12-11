// Run with node tools/test-entry-swarm.mjs. No browser or packages required.
// This checks the engine's state and cleanup with a small DOM/WAAPI fixture.
// It does not claim browser paint, layout or GPU validation.
import assert from "node:assert/strict";
import {
  buildSwarmPlan,
  assignSwarmJobs,
  createSwarmAssembly,
  selectSwarmTargets,
  measureSwarmText,
  SWARM_CURSOR_COUNT,
  SWARM_DURATION,
} from "../lib/entry-swarm.js";

class Events {
  listeners = new Map();
  addEventListener(name, fn) {
    if (!this.listeners.has(name)) this.listeners.set(name, new Set());
    this.listeners.get(name).add(fn);
  }
  removeEventListener(name, fn) {
    this.listeners.get(name)?.delete(fn);
  }
  emit(name) {
    for (const fn of [...(this.listeners.get(name) || [])]) fn({ type: name });
  }
  get listenerCount() {
    return [...this.listeners.values()].reduce((n, set) => n + set.size, 0);
  }
}

class Element extends Events {
  constructor(tag, doc) {
    super();
    this.tagName = tag.toUpperCase();
    this.ownerDocument = doc;
    this.children = [];
    this.parentElement = null;
    this.className = "";
    this.id = "";
    this.dataset = {};
    this.attributes = new Map();
    this.selectors = new Set();
    this.computed = {};
    this.text = "";
    this.style = {
      setProperty(name, value) {
        this[name] = String(value);
      },
    };
    this.rect = { x: 40, y: 100, width: 240, height: 70 };
    this.classList = {
      contains: (name) => this.className.split(/\s+/).includes(name),
      add: (name) => {
        this.className = [...new Set([...this.className.split(/\s+/), name])]
          .filter(Boolean)
          .join(" ");
      },
      remove: (name) => {
        this.className = this.className
          .split(/\s+/)
          .filter((item) => item !== name)
          .join(" ");
      },
    };
  }
  append(...nodes) {
    for (const node of nodes) {
      node.parentElement = this;
      this.children.push(node);
    }
  }
  replaceChildren(...nodes) {
    this.children = [];
    this.append(...nodes);
  }
  remove() {
    if (this.parentElement)
      this.parentElement.children.splice(
        this.parentElement.children.indexOf(this),
        1,
      );
    this.parentElement = null;
  }
  contains(node) {
    for (let current = node; current; current = current.parentElement)
      if (current === this) return true;
    return false;
  }
  setAttribute(name, value) {
    this.attributes.set(name, String(value));
  }
  getAttribute(name) {
    return this.attributes.get(name) ?? null;
  }
  hasAttribute(name) {
    return this.attributes.has(name);
  }
  matches(selector) {
    return selector.split(",").some((part) => {
      const s = part.trim();
      return (
        this.selectors.has(s) ||
        s.toUpperCase() === this.tagName ||
        (s.startsWith(".") &&
          this.className.split(/\s+/).includes(s.slice(1))) ||
        (s.startsWith("#") && this.id === s.slice(1)) ||
        (s === "[hidden]" && this.hasAttribute("hidden"))
      );
    });
  }
  closest(selector) {
    for (let current = this; current; current = current.parentElement)
      if (current.matches(selector)) return current;
    return null;
  }
  querySelectorAll(selector) {
    const result = [];
    const visit = (node) => {
      for (const child of node.children) {
        if (child.matches(selector)) result.push(child);
        visit(child);
      }
    };
    visit(this);
    return result;
  }
  querySelector(selector) {
    return this.querySelectorAll(selector)[0] || null;
  }
  set textContent(value) {
    this.text = String(value);
  }
  get textContent() {
    return this.text + this.children.map((child) => child.textContent).join("");
  }
  set innerHTML(value) {
    this.children = [];
    if (value.includes("entry-swarm__cursor-label")) {
      const svg = this.ownerDocument.createElement("svg");
      const label = this.ownerDocument.createElement("span");
      label.className = "entry-swarm__cursor-label";
      label.textContent = "Align";
      this.append(svg, label);
    }
  }
  get offsetWidth() {
    return this.rect.width;
  }
  get offsetHeight() {
    return this.rect.height;
  }
  getBoundingClientRect() {
    this.ownerDocument.operations.push("read");
    return { ...this.rect };
  }
  animate(keyframes, options) {
    const doc = this.ownerDocument;
    const animation = {
      element: this,
      keyframes,
      options,
      pauses: 0,
      cancellations: 0,
      set currentTime(value) {
        this.time = value;
        doc.operations.push("seek");
      },
      get currentTime() {
        return this.time;
      },
      pause() {
        this.pauses++;
      },
      cancel() {
        this.cancellations++;
      },
      finished: Promise.resolve(),
    };
    doc.animations.push(animation);
    return animation;
  }
}

function fixture({ scene = false, reduced = false } = {}) {
  const win = new Events(),
    doc = new Events(),
    media = new Events();
  Object.assign(win, { innerWidth: 1440, innerHeight: 900 });
  Object.assign(doc, {
    hidden: false,
    defaultView: win,
    operations: [],
    animations: [],
  });
  doc.createElement = (tag) => new Element(tag, doc);
  doc.createElementNS = (ns, tag) => doc.createElement(tag);
  doc.documentElement = doc.createElement("html");
  doc.body = doc.createElement("body");
  doc.documentElement.append(doc.body);
  doc.createTreeWalker = (element) => {
    const nodes = [];
    const visit = (el) => {
      if (el.text) nodes.push({ data: el.text, parentElement: el });
      for (const child of el.children) visit(child);
    };
    visit(element);
    let index = 0;
    return { nextNode: () => nodes[index++] || null };
  };
  doc.createRange = () => ({
    setStart(node, offset) {
      this.node = node;
      this.offset = offset;
    },
    setEnd() {},
    getClientRects() {
      const r = this.node.parentElement.rect,
        i = this.offset,
        char = this.node.data[i];
      return [
        {
          x: r.x + (i % 10) * 8,
          y: r.y + Math.floor(i / 10) * 20,
          width: (/[il.]/.test(char) ? 2 : 8) * (doc.fontScale || 1),
          height: 18,
        },
      ];
    },
    detach() {},
  });
  doc.querySelectorAll = (selector) => doc.body.querySelectorAll(selector);
  doc.querySelector = (selector) => doc.body.querySelector(selector);
  media.matches = reduced;
  win.matchMedia = () => media;
  win.getComputedStyle = (el) => ({
    display: "block",
    visibility: "visible",
    opacity: "1",
    transform: "none",
    clipPath: "none",
    boxShadow: "none",
    ...el.computed,
    ...el.style,
  });
  let now = 0,
    serial = 0;
  const queue = new Map();
  win.requestAnimationFrame = (fn) => {
    queue.set(++serial, fn);
    return serial;
  };
  win.cancelAnimationFrame = (id) => queue.delete(id);
  const main = doc.createElement("main");
  main.setAttribute("inert", "");
  doc.body.append(main);
  const make = (tag, className, selector, parent = main) => {
    const el = doc.createElement(tag);
    el.className = className;
    if (selector) el.selectors.add(selector);
    el.textContent = `Original ${className}`;
    parent.append(el);
    return el;
  };
  const nav = make("nav", "studio-nav");
  make("a", "site-back", ".studio-nav > .site-back", nav);
  make("nav", "nav-links", ".studio-nav > nav", nav);
  const meta = make("div", "hero__meta");
  make("span", "hero__lead", null, meta); // An already selected parent's child.
  const lead = make("h1", "hero__lead");
  lead.textContent = "i.labcdefghijmnopqrstuvwx";
  Object.assign(lead.style, {
    transform: "rotate(4deg)",
    opacity: ".8",
    clipPath: "inset(2px)",
  });
  make("a", "dev-scroll");
  make("canvas", "scene-canvas", "[data-stage] canvas");
  const offscreen = make("p", "hero__lead");
  offscreen.rect.x = 2000;
  const hidden = make("div", "hidden-wrapper");
  hidden.setAttribute("hidden", "");
  make("p", "hero__lead", null, hidden);
  const transparent = make("div", "transparent-wrapper");
  transparent.computed.opacity = "0";
  make("p", "hero__lead", null, transparent);
  const none = make("div", "display-none-wrapper");
  none.computed.display = "none";
  make("p", "hero__lead", null, none);
  const overlay = doc.createElement("section");
  overlay.className = "destination-entry";
  const overlayNav = make("nav", "studio-nav", null, overlay);
  make("a", "site-back", ".studio-nav > .site-back", overlayNav);
  doc.body.append(overlay);
  const api = {
    begins: 0,
    updates: [],
    finishes: 0,
    samples: 0,
    applications: [],
    begin() {
      this.begins++;
    },
    update(p) {
      this.updates.push(p);
    },
    finish() {
      this.finishes++;
    },
    targets() {
      return Array.from({ length: 7 }, (_, index) => ({
        x: 450 + index * 55,
        y: 260,
        width: 48,
        height: 160,
        label: `Book ${index}`,
        id: `book-${index}`,
        dependsOn: index ? ["book-0"] : [],
        apply: (progress) => {
          this.applications.push({ index, progress });
        },
        from: { x: 250 + index * 55, y: 450, width: 55, height: 190 },
        progressStart: 0.05 + index * 0.075,
        progressEnd: 0.48 + index * 0.075,
        sample: () => {
          this.samples++;
          return { x: 450 + index * 55, y: 260, width: 48, height: 160 };
        },
      }));
    },
  };
  if (scene) {
    const atlas = make("section", "atlas");
    atlas.__flittleEntryScene = api;
    const canvas = make("canvas", "", ".atlas #room", atlas);
    canvas.id = "room";
    make("nav", "menu", ".atlas .menu", atlas);
    make("div", "views", ".atlas .views", atlas);
    make("a", "atlas-mark", null, atlas);
    make("p", "hint", ".atlas #hint", atlas);
  }
  const originals = main
    .querySelectorAll("h1,p,a,div,nav,canvas,span,section")
    .map((el) => ({
      el,
      text: el.textContent,
      styles: JSON.stringify(el.style),
      classes: el.className,
      attributes: [...el.attributes],
    }));
  let completed = 0;
  const progress = [];
  const engine = createSwarmAssembly({
    overlay,
    view: scene ? "portfolio" : "dev-shop",
    reduced,
    onComplete: () => completed++,
    onProgress: (p) => progress.push(p),
  });
  const step = (ms = 1000 / 60) => {
    now += ms;
    const pending = [...queue];
    queue.clear();
    for (const [, fn] of pending) fn(now);
  };
  return {
    doc,
    win,
    media,
    main,
    overlay,
    lead,
    engine,
    api,
    progress,
    queue,
    step,
    get completed() {
      return completed;
    },
    frames(n) {
      for (let i = 0; i < n; i++) step();
    },
    jump(ms) {
      now += ms;
    },
    hide() {
      doc.hidden = true;
      doc.emit("visibilitychange");
    },
    show() {
      doc.hidden = false;
      doc.emit("visibilitychange");
    },
    assertRestored() {
      for (const item of originals) {
        assert.equal(item.el.textContent, item.text);
        assert.equal(JSON.stringify(item.el.style), item.styles);
        assert.equal(item.el.className, item.classes);
        assert.deepEqual([...item.el.attributes], item.attributes);
      }
      assert(
        doc.animations.every((animation) => animation.cancellations === 1),
      );
      assert.equal(queue.size, 0);
      assert(!doc.documentElement.classList.contains("entry-constructing"));
    },
    destroy() {
      engine.destroy();
      assert.equal(
        doc.listenerCount + win.listenerCount + media.listenerCount,
        0,
      );
      assert.equal(overlay.querySelectorAll(".entry-swarm__cursor").length, 0);
      assert.equal(overlay.querySelectorAll(".entry-swarm__guide").length, 0);
    },
  };
}
{
  const f = fixture();
  const targets = selectSwarmTargets({
    view: "dev-shop",
    overlay: f.overlay,
    root: f.doc,
  });
  assert.equal(targets.length, 6);
  for (const a of targets)
    for (const b of targets)
      if (a !== b) assert(!a.element.contains(b.element));
  assert(
    targets.every((t) => !f.overlay.contains(t.element) && t.rect.x < 1440),
  );
  const layout = measureSwarmText(f.lead);
  assert.equal(
    layout.glyphs.length,
    f.lead.text.length,
    "every measured glyph, including narrow i/l/punctuation, remains",
  );
  assert.equal(
    layout.lines.length,
    3,
    "Range rectangles preserve measured line wrapping",
  );
  assert(layout.glyphs.some((g) => g.width === 2));
  for (const target of targets)
    if (target.kind === "text")
      target.textLayout = measureSwarmText(target.element);
  const plan = buildSwarmPlan(targets),
    textJob = plan.find((t) => t.element === f.lead);
  assert.equal(SWARM_CURSOR_COUNT, 10);
  assert.equal(SWARM_DURATION, 3200);
  for (let id = 0; id < SWARM_CURSOR_COUNT; id++) {
    const jobs = plan.filter((t) => t.cursorId === id);
    for (let i = 1; i < jobs.length; i++)
      assert(
        jobs[i].start >= jobs[i - 1].releaseEnd - 1e-9,
        "one nonoverlapping job per cursor",
      );
  }
  assert.equal(new Set(plan.map((t) => t.id)).size, targets.length);
  const cursors = f.overlay.querySelectorAll(".entry-swarm__cursor");
  assert.equal(cursors.length, 10);
  assert(cursors.every((c) => c.style.opacity === "0"));
  assert.equal(f.queue.size, 0, "there is no waiting animation loop");
  assert(cursors.every((c) => !c.style["--wait-x"]));
  f.engine.start();
  assert(f.doc.documentElement.classList.contains("entry-constructing"));
  assert(
    targets.every((t) => t.element.classList.contains("entry-swarm-target")),
  );
  assert(
    f.doc.animations.every((a) => a.keyframes[0].opacity === 0),
    "actual components start blank",
  );
  assert.equal(f.doc.animations.length, 6);
  const textAnimation = f.doc.animations.find((a) => a.element === f.lead),
    clipId = textAnimation.keyframes[0].clipPath.match(/#([^)]*)/)[1];
  const clip = f.overlay.querySelector("#" + clipId),
    rects = clip.querySelectorAll("rect");
  assert.equal(rects.length, 3);
  assert(rects.every((r) => Number(r.getAttribute("width")) === 0));
  const advanceTo = (p) => {
    while ((f.progress.at(-1) || 0) < p) f.frames(1);
  };
  advanceTo(textJob.workStart + (textJob.end - textJob.workStart) * 0.24);
  assert(Number(rects[0].getAttribute("width")) > 0);
  assert.equal(
    Number(rects[1].getAttribute("width")),
    0,
    "later line remains completely unwritten",
  );
  const caret = cursors[textJob.cursorId];
  assert.equal(caret.dataset.action, "write");
  assert.equal(caret.style["--caret-height"], "18px");
  const firstCaretY = Number(caret.style.transform.match(/,([\d.-]+)px,0/)[1]);
  advanceTo(textJob.workStart + (textJob.end - textJob.workStart) * 0.62);
  assert(Number(rects[1].getAttribute("width")) > 0);
  assert.equal(Number(rects[2].getAttribute("width")), 0);
  const secondCaretY = Number(caret.style.transform.match(/,([\d.-]+)px,0/)[1]);
  assert(
    secondCaretY > firstCaretY,
    "caret follows the actual next line baseline",
  );
  advanceTo(textJob.end + (textJob.releaseEnd - textJob.end) * 0.5);
  assert.equal(caret.dataset.action, "release");
  assert(Number(caret.style["--cursor-click"]) > 0.8);
  f.doc.operations.length = 0;
  f.step();
  const read = f.doc.operations.indexOf("read");
  assert(
    read >= 6 && !f.doc.operations.slice(read).includes("seek"),
    "all WAAPI seeks precede batched measured bounds",
  );
  advanceTo(0.99);
  assert.equal(f.completed, 0, "visible sequence lasts through 5.1 seconds");
  f.frames(5);
  assert.equal(f.completed, 1);
  assert.equal(f.progress.at(-1), 1);
  f.assertRestored();
  assert.equal(f.overlay.querySelectorAll("clipPath").length, 0);
  f.engine.finish();
  assert.equal(f.completed, 1);
  f.destroy();
}
{
  const f = fixture();
  f.engine.start();
  f.frames(50);
  const before = f.progress.at(-1);
  f.engine.pause();
  f.jump(30000);
  f.engine.resume();
  f.step();
  assert.equal(f.progress.at(-1), before);
  f.frames(10);
  const hidden = f.progress.at(-1);
  f.hide();
  assert.equal(f.queue.size, 0);
  f.jump(60000);
  f.show();
  f.step();
  assert.equal(f.progress.at(-1), hidden);
  f.frames(330);
  assert.equal(f.completed, 1);
  f.assertRestored();
  f.destroy();
}
for (const action of ["resize", "reduce", "finish", "destroy"]) {
  const f = fixture();
  f.engine.start();
  f.frames(20);
  if (action === "resize") f.win.emit("resize");
  if (action === "reduce") {
    f.media.matches = true;
    f.media.emit("change");
  }
  if (action === "finish") f.engine.finish();
  if (action === "destroy") f.engine.destroy();
  assert.equal(f.completed, action === "destroy" ? 0 : 1);
  f.assertRestored();
  f.destroy();
}
{
  const f = fixture({ reduced: true });
  f.engine.start();
  assert.equal(f.completed, 1);
  assert.equal(f.doc.animations.length, 0);
  f.assertRestored();
  f.destroy();
}
{
  const f = fixture();
  f.engine.finish();
  f.engine.start();
  assert.equal(f.completed, 1);
  assert.equal(f.doc.animations.length, 0);
  f.assertRestored();
  f.destroy();
}
{
  const f = fixture({ scene: true });
  f.engine.start();
  assert.equal(f.api.begins, 1);
  assert.equal(f.doc.animations.length, 4);
  assert(f.doc.animations.every((a) => a.element.id !== "room"));
  assert(f.doc.querySelector("#room").classList.contains("entry-swarm-target"));
  assert.equal(f.overlay.querySelectorAll(".entry-swarm__guide").length, 11);
  const scenePlan = buildSwarmPlan(
    f.api.targets().map((t) => ({
      ...t,
      kind: "scene",
      rect: { x: t.x, y: t.y, width: t.width, height: t.height },
    })),
  );
  const first = scenePlan.find((t) => t.id === "book-0");
  for (const task of scenePlan.slice(1))
    assert(
      task.start >= first.releaseEnd - 1e-9,
      "scene dependencies finish before dependent cursor jobs",
    );
  f.frames(320);
  assert.equal(f.api.finishes, 1);
  assert.equal(
    f.api.updates.length,
    0,
    "independent scene tasks never invoke global progress",
  );
  assert(
    f.api.applications.some((x) => x.progress === 0) &&
      f.api.applications.some((x) => x.progress === 1),
  );
  assert(f.api.samples > 100);
  f.assertRestored();
  f.destroy();
  assert.equal(f.api.finishes, 1);
}

{
  const f = fixture(),
    surface = f.doc.createElement("div");
  surface.className = "hero__note";
  f.main.append(surface);
  f.lead.remove();
  surface.append(f.lead);
  const targets = selectSwarmTargets({
      view: "dev-shop",
      overlay: f.overlay,
      root: f.doc,
    }),
    surfaceTarget = targets.find((t) => t.kind === "surface"),
    leaf = targets.find((t) => t.element === f.lead);
  assert(surfaceTarget && leaf.dependsOn.includes(surfaceTarget.id));
  const plan = buildSwarmPlan(targets),
    surfaceJob = plan.find((t) => t.id === surfaceTarget.id),
    leafJob = plan.find((t) => t.id === leaf.id);
  assert(leafJob.start >= surfaceJob.releaseEnd);
  f.engine.start();
  assert(surface.classList.contains("entry-swarm-surface"));
  const effect = f.doc.animations.find((a) => a.element === surface);
  assert(
    effect.keyframes.every((k) => k.transform === undefined),
    "surface opacity never moves measured child text",
  );
  f.engine.finish();
  assert.equal(surface.className, "hero__note");
  f.assertRestored();
  f.destroy();
}
{
  const f = fixture();
  f.lead.classList.add("entry-swarm-target");
  f.doc.documentElement.classList.add("entry-constructing");
  const style = JSON.stringify(f.lead.style),
    text = f.lead.textContent;
  f.engine.start();
  f.engine.finish();
  assert(f.lead.classList.contains("entry-swarm-target"));
  assert(f.doc.documentElement.classList.contains("entry-constructing"));
  assert.equal(JSON.stringify(f.lead.style), style);
  assert.equal(f.lead.textContent, text);
  f.destroy();
}
{
  const f = fixture();
  f.main.replaceChildren();
  f.engine.start();
  assert.equal(f.completed, 1, "an empty fallback never remains blank");
  f.assertRestored();
  f.destroy();
}
{
  const f = fixture();
  for (const el of f.main.querySelectorAll(
    "h1,p,a,div,nav,canvas,span,section",
  ))
    el.animate = undefined;
  f.engine.start();
  assert.equal(
    f.completed,
    1,
    "unavailable WAAPI reveals the actual page immediately",
  );
  f.assertRestored();
  f.destroy();
}

{
  const targets = Array.from({ length: 24 }, (_, index) => ({
    id: "item-" + index,
    kind: "component",
    rect: {
      x: 40 + (index % 6) * 200,
      y: 80 + Math.floor(index / 6) * 120,
      width: 150,
      height: 80,
    },
    dependsOn: index > 5 ? ["item-" + (index % 6)] : [],
  }));
  const plan = buildSwarmPlan(targets, { width: 1440, height: 900 });
  assert.equal(
    new Set(plan.map((t) => t.cursorId)).size,
    10,
    "enough targets give all ten cursors a primary job",
  );
  for (const task of plan) {
    assert(task.cursorId >= 0 && task.cursorId < 10);
    assert(
      [
        task.fromPoint.x,
        task.fromPoint.y,
        task.destination.x,
        task.destination.y,
        task.start,
        task.workStart,
        task.end,
        task.releaseEnd,
      ].every(Number.isFinite),
    );
  }
  for (const jobs of assignSwarmJobs(plan)) {
    assert(jobs.length);
    assert(jobs.every((t) => !t.assistant));
    for (let i = 1; i < jobs.length; i++)
      assert(jobs[i].start >= jobs[i - 1].releaseEnd - 1e-9);
  }
}
{
  const f = fixture(),
    targets = selectSwarmTargets({
      view: "dev-shop",
      overlay: f.overlay,
      root: f.doc,
    });
  for (const target of targets)
    if (target.kind === "text")
      target.textLayout = measureSwarmText(target.element);
  const plan = buildSwarmPlan(targets),
    jobs = assignSwarmJobs(plan);
  assert.equal(jobs.length, 10);
  assert(jobs.every((track) => track.length));
  assert.equal(
    jobs.flat().filter((t) => t.assistant).length,
    4,
    "small pages use real placement assistants",
  );
  assert(
    jobs
      .flat()
      .filter((t) => t.assistant)
      .every((t) => !t.textLayout),
  );
  const cursors = f.overlay.querySelectorAll(".entry-swarm__cursor");
  assert(cursors.every((c) => c.style["--cursor-color"] === "#ffffff"));
  f.engine.start();
  const worked = new Set();
  let checkedOpposite = false;
  for (let frame = 0; frame < 320; frame++) {
    f.frames(1);
    const progress = f.progress.at(-1) || 0;
    for (let id = 0; id < cursors.length; id++) {
      const cursor = cursors[id];
      if (Number(cursor.style.opacity) > 0) {
        const numbers = cursor.style.transform.match(
          /^translate3d\(([-\d.]+)px,([-\d.]+)px,0\)$/,
        );
        assert(
          numbers &&
            Number.isFinite(Number(numbers[1])) &&
            Number.isFinite(Number(numbers[2])),
          "every active white pointer has finite coordinates",
        );
        if (
          cursor.dataset.action === "drag" ||
          cursor.dataset.action === "write"
        )
          worked.add(id);
      }
      const assist = jobs[id].find(
        (t) =>
          t.assistant &&
          progress > t.workStart + 0.01 &&
          progress < t.end - 0.01,
      );
      if (assist) {
        const primary = plan.find((t) => t.id === assist.id);
        assert.notEqual(
          cursor.style.transform,
          cursors[primary.cursorId].style.transform,
          "assistant grips the opposing corner",
        );
        checkedOpposite = true;
      }
    }
  }
  assert.equal(worked.size, 10, "all ten cursors perform actual work");
  assert(checkedOpposite);
  assert(
    f.overlay
      .querySelectorAll(".entry-swarm__guide")
      .every((g) => g.style["--guide-color"] === "#ffffff"),
  );
  f.assertRestored();
  f.destroy();
}
{
  const f = fixture();
  assert.equal(f.engine.hasLayoutChanged(), false);
  f.engine.start();
  assert.equal(
    f.engine.hasLayoutChanged(),
    false,
    "unrelated font completion leaves stable metrics alone",
  );
  f.frames(80);
  assert.equal(
    f.engine.hasLayoutChanged(),
    false,
    "active clipping does not report a layout change",
  );
  f.doc.fontScale = 1.01;
  assert.equal(f.engine.hasLayoutChanged(), false, "subpixel metric tolerance");
  f.doc.fontScale = 1.2;
  assert.equal(
    f.engine.hasLayoutChanged(),
    true,
    "genuine glyph metric changes are detected",
  );
  f.doc.fontScale = 1;
  assert.equal(f.engine.hasLayoutChanged(), false);
  f.lead.rect.width += 3;
  assert.equal(
    f.engine.hasLayoutChanged(),
    true,
    "untransformed dimensions are checked",
  );
  f.engine.finish();
  assert.equal(f.engine.hasLayoutChanged(), false);
  f.assertRestored();
  f.destroy();
}
console.log(
  "PASS ten white cursors, measured multiline writing, blank gating, exact cleanup, visible-time scheduling and independent scene tasks",
);
