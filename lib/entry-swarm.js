// Ten cursors construct the existing page without replacing its content.
export const SWARM_DURATION = 3200;
export const SWARM_CURSOR_COUNT = 10;
const header = [
  ".hd__bar > .site-back",
  ".hd__prod",
  ".hd__nav",
  ".hd__bar > .btn",
  ".hd__rule",
];
export const SWARM_SELECTORS = Object.freeze({
  "dev-shop": [
    ".studio-nav > .site-back",
    ".studio-nav > nav",
    ".hero__meta",
    ".hero__lead",
    ".dev-scroll",
    "[data-stage] canvas",
  ],
  portfolio: [
    ".atlas #room",
    ".atlas .menu",
    ".atlas .views",
    ".atlas-mark",
    ".atlas #hint",
    "body.atlas-fallback .atlas #plain > h1",
    "body.atlas-fallback .atlas #plain > p",
    "body.atlas-fallback .atlas #plainList > li",
  ],
  connect: [
    ".studio-nav > .site-back",
    ".studio-nav > nav",
    ".connect__message > h2",
    ".connect__message > p",
    ".connect__mail",
    ".connect__copyright",
    ".connect__fallback",
    ".connect-scene .connect-letter-enter",
    ".connect-scene .connect-character",
    ".connect-scene .connect-ground",
    ".connect-scene .connect-ground-details",
    ".connect-scene .connect-doodle",
  ],
  synthetic: [
    ".navbar__inner > .site-back",
    ".navbar__links",
    ".navbar__actions",
    "#scrollVideo",
    ".section-content.active .content > .eyebrow",
    ".section-content.active .content > h1",
    ".section-content.active .content > h2",
    ".section-content.active .content > p",
    ".section-content.active .content > a",
    ".journey-meta",
    ".font-credit",
  ],
  quantitative: [
    "#world",
    ".frame > .site-back",
    ".hairline",
    ".chapters > a",
    ".frame__actions > a",
    ".frame__actions > button",
    ".frame > .sound",
    ".frame > .route",
    ".copy.is-current > .eyebrow",
    ".copy.is-current > h1",
    ".copy.is-current > h2",
    ".copy.is-current > p:not(.eyebrow)",
    ".copy.is-current > a",
    ".scroll-cue",
    "body.simple .copy > .eyebrow",
    "body.simple .copy > h1",
    "body.simple .copy > h2",
    "body.simple .copy > p:not(.eyebrow)",
    "body.simple .copy > a",
  ],
  rival: [
    ...header,
    "#rw-title",
    ".rw-form__label",
    ".rw-form__row",
    ".rw-form__help",
    "#how .sec__head",
    ".rw-facts",
    ".rw-status",
    "[data-result]",
  ],
  dashboard: [
    ...header,
    ".hero__title",
    ".hero__side > p",
    ".hero__ctas",
    ".hero__terms",
    ".hero__hint",
    ".app__tag",
    ".app__top",
    ".app__side",
    "[data-panel='overview'] .kpi",
    "[data-panel='overview'] .chart-panel",
    "[data-panel='overview'] .feed",
    "[data-panel='overview'] .health",
  ],
  panels: [
    ...header,
    ".hero__title",
    ".hero__side > p",
    ".hero__ctas",
    ".app__tag",
    ".app__top",
    ".app__setup > .step",
    ".res__chart",
    ".res__meters > .meter",
    ".res__segs",
    ".quotes",
    ".hero__hint",
  ],
});
export const SWARM_SURFACES = Object.freeze({
  "dev-shop": [".hero__note"],
  portfolio: ["body.atlas-fallback .atlas #plain"],
  rival: [".hd__bar"],
  dashboard: [".hd__bar", ".app", ".app__main"],
  panels: [".hd__bar", ".app", ".app__setup", ".app__main"],
});
const CURSOR_COLOR = "#ffffff";
const NS = "http://www.w3.org/2000/svg";
const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
const mix = (a, b, p) => a + (b - a) * p;
const ease = (p) => 1 - (1 - clamp(p)) ** 3;
const rectOf = (r) => ({
  x: r.x ?? r.left,
  y: r.y ?? r.top,
  width: r.width,
  height: r.height,
});
const validRect = (r) =>
  r &&
  [r.x, r.y, r.width, r.height].every(Number.isFinite) &&
  r.width > 0 &&
  r.height > 0;
const inView = (r, w, h) =>
  validRect(r) &&
  r.x < w - 2 &&
  r.y < h - 2 &&
  r.x + r.width > 2 &&
  r.y + r.height > 2;
const textNode = (el) =>
  el.matches(
    "h1,h2,h3,h4,p,label,.eyebrow,.hero__lead,.hero__meta,.hero__title,.connect__copyright,.font-credit",
  );
let instance = 0;

export function selectSwarmTargets({ view, overlay, root = document } = {}) {
  const doc = root.ownerDocument || root,
    win = doc.defaultView || window,
    selected = [];
  const surfaces = new Set(SWARM_SURFACES[view] || []);
  for (const selector of [
    ...surfaces,
    ...(SWARM_SELECTORS[view] || SWARM_SELECTORS["dev-shop"]),
  ]) {
    for (const el of root.querySelectorAll(selector)) {
      if (overlay?.contains(el) || el.closest("[hidden],template")) continue;
      const style = win.getComputedStyle(el);
      if (
        style.display === "none" ||
        style.visibility === "hidden" ||
        style.visibility === "collapse"
      )
        continue;
      let obscured = false;
      for (
        let parent = el.parentElement;
        parent;
        parent = parent.parentElement
      ) {
        const s = win.getComputedStyle(parent);
        if (
          s.display === "none" ||
          s.visibility === "hidden" ||
          s.visibility === "collapse" ||
          Number.parseFloat(s.opacity) === 0
        ) {
          obscured = true;
          break;
        }
      }
      const rect = rectOf(el.getBoundingClientRect());
      if (obscured || !inView(rect, win.innerWidth, win.innerHeight)) continue;
      const surface = surfaces.has(selector);
      if (
        selected.some(
          (t) =>
            t.element === el ||
            (!surface &&
              t.kind !== "surface" &&
              (t.element.contains(el) || el.contains(t.element))),
        )
      )
        continue;
      selected.push({
        id: `dom-${selected.length}`,
        element: el,
        rect,
        kind: surface ? "surface" : textNode(el) ? "text" : "component",
      });
    }
  }
  return selected.map((target) => ({
    ...target,
    dependsOn: selected
      .filter(
        (t) =>
          t !== target &&
          t.kind === "surface" &&
          t.element.contains(target.element),
      )
      .map((t) => t.id),
  }));
}

// Range measurements preserve line wrapping, inline markup and the original text nodes.
export function measureSwarmText(element) {
  const doc = element.ownerDocument,
    win = doc.defaultView || window;
  if (!doc.createRange || !doc.createTreeWalker) return null;
  const box = rectOf(element.getBoundingClientRect());
  if (!validRect(box)) return null;
  const width = element.offsetWidth || box.width,
    height = element.offsetHeight || box.height;
  const sx = width / box.width,
    sy = height / box.height;
  const walker = doc.createTreeWalker(element, 4),
    range = doc.createRange();
  const segmenter =
    typeof Intl.Segmenter === "function"
      ? new Intl.Segmenter(undefined, { granularity: "grapheme" })
      : null;
  const glyphs = [],
    lines = [];
  let node,
    weight = 0,
    previousLine = -1;
  while ((node = walker.nextNode())) {
    if (node.parentElement?.closest('script,style,[aria-hidden="true"]'))
      continue;
    const text = node.data ?? node.textContent ?? "";
    const segments = segmenter
      ? [...segmenter.segment(text)].map((s) => ({
          text: s.segment,
          offset: s.index,
        }))
      : (() => {
          let offset = 0;
          return [...text].map((text) => {
            const item = { text, offset };
            offset += text.length;
            return item;
          });
        })();
    for (const part of segments) {
      range.setStart(node, part.offset);
      range.setEnd(node, part.offset + part.text.length);
      const measured = [...range.getClientRects()].map(rectOf).find(validRect);
      if (!measured) continue;
      const r = {
        x: (measured.x - box.x) * sx,
        y: (measured.y - box.y) * sy,
        width: measured.width * sx,
        height: measured.height * sy,
      };
      let line = lines.findIndex(
        (l) =>
          Math.abs(l.y + l.height / 2 - (r.y + r.height / 2)) <
          Math.max(3, Math.min(l.height, r.height) * 0.45),
      );
      if (line < 0) {
        line = lines.length;
        lines.push({ x: r.x, y: r.y, width: r.width, height: r.height });
      } else {
        const l = lines[line],
          right = Math.max(l.x + l.width, r.x + r.width),
          bottom = Math.max(l.y + l.height, r.y + r.height);
        l.x = Math.min(l.x, r.x);
        l.y = Math.min(l.y, r.y);
        l.width = right - l.x;
        l.height = bottom - l.y;
      }
      if (previousLine >= 0 && previousLine !== line) weight += 4;
      weight += /\s/u.test(part.text)
        ? 0.35
        : /[,.!?;:]/u.test(part.text)
          ? 2.4
          : 1;
      glyphs.push({ ...r, line, weight });
      previousLine = line;
    }
  }
  range.detach?.();
  return glyphs.length
    ? {
        width,
        height,
        lines,
        glyphs,
        weight,
        rtl: win.getComputedStyle(element).direction === "rtl",
      }
    : null;
}

function edgePoint(index, width, height) {
  const side = index % 4;
  const lanes = Math.ceil((SWARM_CURSOR_COUNT - side) / 4);
  const lane = (Math.floor(index / 4) + 1) / (lanes + 1);
  if (side === 0) return { x: -32, y: height * lane };
  if (side === 1) return { x: width + 32, y: height * lane };
  if (side === 2) return { x: width * lane, y: -32 };
  return { x: width * lane, y: height + 32 };
}
function curve(a, b, p) {
  const t = ease(p),
    u = 1 - t,
    bend = Math.min(60, Math.hypot(b.x - a.x, b.y - a.y) * 0.12);
  return {
    x:
      u ** 3 * a.x +
      3 * u * u * t * (mix(a.x, b.x, 0.3) + bend) +
      3 * u * t * t * mix(a.x, b.x, 0.75) +
      t ** 3 * b.x,
    y:
      u ** 3 * a.y +
      3 * u * u * t * mix(a.y, b.y, 0.2) +
      3 * u * t * t * (mix(a.y, b.y, 0.8) - bend) +
      t ** 3 * b.y,
  };
}

// A single cursor owns each job. Its travel, work and release never overlap another job on that cursor.
export function buildSwarmPlan(targets, { width = 1440, height = 900 } = {}) {
  const tracks = Array.from({ length: SWARM_CURSOR_COUNT }, (_, index) => ({
    available: 0,
    assigned: 0,
    point: edgePoint(index, width, height),
  }));
  const pending = targets.map((target, index) => ({
    ...target,
    id: target.id || `task-${index}`,
    index,
  }));
  const ids = new Set(pending.map((t) => t.id)),
    done = new Map(),
    tasks = [];
  while (pending.length) {
    let at = pending.findIndex((t) =>
      (t.dependsOn || []).every((id) => !ids.has(id) || done.has(id)),
    );
    if (at < 0) at = 0;
    const target = pending.splice(at, 1)[0];
    const ready = Math.max(
      0,
      ...(target.dependsOn || []).map((id) => done.get(id)?.releaseEnd || 0),
    );
    const firstGlyph = target.textLayout?.glyphs[0],
      lastGlyph = target.textLayout?.glyphs.at(-1);
    const linePoint = (glyph) => ({
      x:
        target.rect.x +
        ((glyph.x + (glyph === lastGlyph ? glyph.width : 0)) *
          target.rect.width) /
          target.textLayout.width,
      y:
        target.rect.y +
        ((target.textLayout.lines[glyph.line].y +
          target.textLayout.lines[glyph.line].height) *
          target.rect.height) /
          target.textLayout.height,
    });
    const destination = firstGlyph
      ? linePoint(firstGlyph)
      : {
          x: target.rect.x + Math.min(18, target.rect.width * 0.15),
          y: target.rect.y + Math.min(18, target.rect.height * 0.2),
        };
    const finalPoint = lastGlyph
      ? linePoint(lastGlyph)
      : target.id === "room-base"
        ? {
            x: target.rect.x + target.rect.width,
            y: target.rect.y + target.rect.height * 0.45,
          }
        : destination;
    let choice;
    const unused = tracks.some((track) => track.assigned === 0);
    for (let id = 0; id < tracks.length; id++) {
      const track = tracks[id],
        travel =
          0.12 +
          Math.min(
            0.18,
            Math.hypot(
              destination.x - track.point.x,
              destination.y - track.point.y,
            ) / 2200,
          );
      if (unused && track.assigned > 0) continue;
      const start = Math.max(track.available, ready),
        score = start + travel;
      if (!choice || score < choice.score)
        choice = { id, track, start, travel, score };
    }
    const typing = target.textLayout?.weight || target.typingWeight || 0;
    const work =
      target.kind === "text" && typing
        ? Math.max(0.42, Math.min(2.8, 0.18 + typing / 42))
        : (target.kind === "surface" ? 0.32 : 0.54) *
          (target.durationWeight || 1);
    const task = {
      ...target,
      cursorId: choice.id,
      start: choice.start,
      workStart: choice.start + choice.travel,
      end: choice.start + choice.travel + work,
      fromPoint: { ...choice.track.point },
      destination,
    };
    task.releaseEnd = task.end + 0.1;
    choice.track.available = task.releaseEnd;
    choice.track.assigned++;
    choice.track.point = finalPoint;
    done.set(task.id, task);
    tasks.push(task);
  }
  const maximum = Math.max(0.1, ...tasks.map((t) => t.releaseEnd));
  const first = 0.12 / (SWARM_DURATION / 1000),
    finish = (SWARM_DURATION - 380) / SWARM_DURATION;
  const factor = (finish - first) / maximum;
  return tasks.map((task) => ({
    ...task,
    start: first + task.start * factor,
    workStart: first + task.workStart * factor,
    end: first + task.end * factor,
    releaseEnd: first + task.releaseEnd * factor,
  }));
}

// Smaller pages use spare cursors to help place an actual component. Assistants
// share its existing time interval and geometry, without applying its task twice.
export function assignSwarmJobs(plan) {
  const jobs = Array.from({ length: SWARM_CURSOR_COUNT }, (_, cursorId) =>
    plan.filter((task) => task.cursorId === cursorId),
  );
  const placements = plan.filter(
    (task) => !task.textLayout && task.kind !== "text",
  );
  const helpers = new Map();
  for (let cursorId = 0; cursorId < jobs.length; cursorId++) {
    if (jobs[cursorId].length || !placements.length) continue;
    const task = [...placements].sort(
      (a, b) =>
        (helpers.get(a.id) || 0) - (helpers.get(b.id) || 0) ||
        b.end - b.workStart - (a.end - a.workStart),
    )[0];
    helpers.set(task.id, (helpers.get(task.id) || 0) + 1);
    jobs[cursorId].push({ ...task, cursorId, assistant: true });
  }
  return jobs;
}

export function createSwarmAssembly({
  overlay,
  view,
  reduced = false,
  onComplete,
  onProgress,
} = {}) {
  if (!overlay?.ownerDocument)
    throw new TypeError("A destination overlay is required.");
  const doc = overlay.ownerDocument,
    win = doc.defaultView || window,
    root = doc.documentElement;
  const cursorHost = doc.createElement("div"),
    guideHost = doc.createElement("div");
  cursorHost.className = "entry-swarm__cursors";
  guideHost.className = "entry-swarm__guides";
  cursorHost.setAttribute("aria-hidden", "true");
  guideHost.setAttribute("aria-hidden", "true");
  const clipHost = doc.createElementNS(NS, "svg"),
    defs = doc.createElementNS(NS, "defs");
  clipHost.classList.add("entry-swarm__clips");
  clipHost.setAttribute("width", "0");
  clipHost.setAttribute("height", "0");
  clipHost.setAttribute("aria-hidden", "true");
  clipHost.append(defs);
  overlay.append(clipHost, guideHost, cursorHost);
  const prefix = `entry-write-${++instance}`;
  const cursors = Array.from({ length: SWARM_CURSOR_COUNT }, (_, index) => {
    const el = doc.createElement("div");
    el.className = "entry-swarm__cursor";
    el.style.setProperty("--cursor-color", CURSOR_COLOR);
    el.style.opacity = "0";
    el.innerHTML =
      '<svg viewBox="0 0 24 28" width="24" height="28" aria-hidden="true"><path d="M4 2v21l5-5 4 8 4-2-4-8h8Z" fill="currentColor" stroke="#101827" stroke-width="1.2" stroke-linejoin="round"/></svg><span class="entry-swarm__cursor-label">Place</span>';
    cursorHost.append(el);
    return { el, label: el.querySelector("span"), jobs: [] };
  });
  const media = win.matchMedia?.("(prefers-reduced-motion: reduce)");
  const reducedNow = () =>
    (reduced && typeof reduced === "object" ? reduced.matches : reduced) ||
    media?.matches;
  let started = false,
    completed = false,
    destroyed = false,
    paused = false,
    elapsed = 0,
    last = null,
    raf = 0;
  let scene = null,
    sceneEnded = false,
    independentScene = false,
    plan = [],
    animations = [],
    guides = [],
    width = win.innerWidth,
    height = win.innerHeight;
  const animated = new Set(),
    addedClasses = [],
    clipRects = new Map(),
    layoutMetrics = new Map();
  const request = (fn) => win.requestAnimationFrame(fn),
    cancel = (id) => win.cancelAnimationFrame(id);
  const mark = (element, name) => {
    if (element && !element.classList.contains(name)) {
      element.classList.add(name);
      addedClasses.push([element, name]);
    }
  };
  const svg = (tag) => doc.createElementNS(NS, tag);

  function makeClip(task) {
    const clip = svg("clipPath"),
      id = `${prefix}-${task.index}`;
    clip.id = id;
    clip.setAttribute("clipPathUnits", "userSpaceOnUse");
    const rectangles = task.textLayout.lines.map((line) => {
      const rect = svg("rect");
      rect.setAttribute("x", line.x - 0.5);
      rect.setAttribute("y", line.y - 0.5);
      rect.setAttribute("width", "0");
      rect.setAttribute("height", line.height + 1);
      clip.append(rect);
      return rect;
    });
    defs.append(clip);
    clipRects.set(task.id, rectangles);
    return `url(#${id})`;
  }
  function makeAnimation(task) {
    if (!task.element?.animate) return;
    const style = win.getComputedStyle(task.element),
      base = style.transform === "none" ? "" : style.transform;
    const opacity = Number.parseFloat(style.opacity) || 1;
    let frames;
    if (task.textLayout) {
      const clipPath = makeClip(task);
      frames = [
        { opacity: 0, clipPath, offset: 0 },
        { opacity: 0, clipPath, offset: task.workStart },
        { opacity, clipPath, offset: task.workStart + 0.00001 },
        { opacity, clipPath, offset: 1 },
      ];
    } else {
      const dx = clamp(task.fromPoint.x - task.rect.x, -100, 100),
        dy = clamp(task.fromPoint.y - task.rect.y, -75, 75);
      const hidden = { opacity: 0 },
        shown = { opacity };
      if (task.kind !== "surface") {
        hidden.transform =
          `perspective(1000px) translate3d(${dx}px,${dy}px,-90px) rotateY(${dx > 0 ? -5 : 5}deg) ${base}`.trim();
        shown.transform = base || "none";
      }
      frames = [
        { ...hidden, offset: 0 },
        {
          ...hidden,
          offset: task.workStart,
          easing: "cubic-bezier(.22,.75,.25,1)",
        },
        { ...shown, offset: task.end },
        { ...shown, offset: 1 },
      ];
    }
    try {
      const animation = task.element.animate(frames, {
        duration: SWARM_DURATION,
        fill: "both",
      });
      animation.id = "flittle-entry-swarm";
      animation.pause();
      animation.currentTime = 0;
      animation.finished?.catch(() => {});
      animations.push(animation);
      animated.add(task.element);
    } catch {
      /* The underlying component remains intact if WAAPI is unavailable. */
    }
  }
  function makeGuide(task) {
    const el = doc.createElement("div");
    el.className = "entry-swarm__guide";
    el.style.setProperty("--guide-color", CURSOR_COLOR);
    for (const corner of ["nw", "ne", "se", "sw"]) {
      const handle = doc.createElement("i");
      handle.className = "entry-swarm__handle";
      handle.dataset.corner = corner;
      el.append(handle);
    }
    guideHost.append(el);
    return el;
  }
  function textState(task, local, rect) {
    const layout = task.textLayout,
      budget = clamp(local) * layout.weight,
      visible = [];
    let current = null;
    for (const glyph of layout.glyphs) {
      if (glyph.weight > budget + 1e-8) break;
      visible.push(glyph);
      current = glyph;
    }
    const widths = layout.lines.map(() => null);
    for (const glyph of visible) {
      const old = widths[glyph.line];
      widths[glyph.line] = old
        ? {
            left: Math.min(old.left, glyph.x),
            right: Math.max(old.right, glyph.x + glyph.width),
          }
        : { left: glyph.x, right: glyph.x + glyph.width };
    }
    for (let i = 0; i < layout.lines.length; i++) {
      const el = clipRects.get(task.id)?.[i],
        part = widths[i];
      if (el) {
        el.setAttribute("x", part ? part.left - 0.5 : layout.lines[i].x);
        el.setAttribute("width", part ? part.right - part.left + 1 : 0);
      }
    }
    const first = layout.glyphs[0],
      glyph = current || first,
      line = layout.lines[glyph.line];
    const x = current
      ? layout.rtl
        ? glyph.x
        : glyph.x + glyph.width
      : layout.rtl
        ? glyph.x + glyph.width
        : glyph.x;
    return {
      x: rect.x + (x * rect.width) / layout.width,
      y: rect.y + ((line.y + line.height) * rect.height) / layout.height,
      height: (line.height * rect.height) / layout.height,
    };
  }
  function attachment(task, rect, local, writing) {
    if (task.id === "room-base")
      return {
        x: rect.x + rect.width,
        y: rect.y + rect.height * (task.assistant ? 0.72 : 0.45),
        height: 18,
      };
    if (task.assistant)
      return {
        x: rect.x + rect.width - Math.min(18, rect.width * 0.15),
        y: rect.y + rect.height - Math.min(18, rect.height * 0.2),
        height: 18,
      };
    return (
      writing || {
        x: rect.x + Math.min(18, rect.width * 0.15),
        y: rect.y + Math.min(18, rect.height * 0.2),
        height: 18,
      }
    );
  }
  function paint(progress) {
    if (scene && !independentScene) scene.update?.(progress);
    for (const task of plan)
      if (task.kind === "scene" && task.apply)
        task.apply(
          clamp((progress - task.workStart) / (task.end - task.workStart)),
        );
    for (const animation of animations)
      animation.currentTime = progress * SWARM_DURATION;
    // Seek first, then batch live geometry reads before overlay writes.
    const rectangles = plan.map((task) => {
      const local = clamp(
        (progress - task.workStart) / (task.end - task.workStart),
      );
      if (animated.has(task.element)) {
        const measured = rectOf(task.element.getBoundingClientRect());
        if (validRect(measured)) return measured;
      }
      const sampled = task.sample?.(independentScene ? local : progress);
      return sampled &&
        [sampled.x, sampled.y, sampled.width, sampled.height].every(
          Number.isFinite,
        ) &&
        sampled.width >= 0 &&
        sampled.height >= 0
        ? sampled
        : task.rect;
    });
    const writing = plan.map((task, index) =>
      task.textLayout
        ? textState(
            task,
            (progress - task.workStart) / (task.end - task.workStart),
            rectangles[index],
          )
        : null,
    );
    for (let i = 0; i < plan.length; i++) {
      const task = plan[i],
        el = guides[i],
        r = rectangles[i],
        active = progress >= task.workStart && progress < task.releaseEnd;
      el.style.left = `${r.x}px`;
      el.style.top = `${r.y}px`;
      el.style.width = `${r.width}px`;
      el.style.height = `${r.height}px`;
      el.style.opacity = active && !task.textLayout ? ".55" : "0";
      el.style.setProperty(
        "--guide-progress",
        String(
          clamp((progress - task.workStart) / (task.end - task.workStart)),
        ),
      );
    }
    for (let id = 0; id < cursors.length; id++) {
      const cursor = cursors[id],
        job = cursor.jobs.find(
          (t) => progress >= t.start && progress < t.releaseEnd,
        );
      let point,
        action = "travel",
        opacity = 0,
        click = 0,
        caret = 18;
      if (job) {
        const r = rectangles[job.planIndex],
          local = clamp((progress - job.workStart) / (job.end - job.workStart));
        const goal = attachment(job, r, local, writing[job.planIndex]);
        const prior = cursor.jobs[cursor.jobs.indexOf(job) - 1];
        const from = prior
          ? attachment(
              prior,
              rectangles[prior.planIndex],
              1,
              writing[prior.planIndex],
            )
          : edgePoint(id, width, height);
        point =
          progress < job.workStart
            ? curve(
                from,
                goal,
                (progress - job.start) / (job.workStart - job.start),
              )
            : goal;
        action =
          progress < job.workStart
            ? "travel"
            : progress < job.end
              ? job.textLayout
                ? "write"
                : "drag"
              : "release";
        opacity = clamp((progress - job.start) / 0.015);
        caret = goal.height || 18;
        if (action === "release")
          click = Math.sin(
            Math.PI * clamp((progress - job.end) / (job.releaseEnd - job.end)),
          );
        cursor.label.textContent = job.textLayout
          ? "Write"
          : job.kind === "surface"
            ? "Place"
            : "Place";
      } else {
        const lastJob = cursor.jobs.at(-1);
        if (
          lastJob &&
          progress >= lastJob.releaseEnd &&
          progress < lastJob.releaseEnd + 0.065
        ) {
          const from = attachment(
            lastJob,
            lastJob.rect,
            1,
            writing[lastJob.planIndex],
          );
          const exit = clamp((progress - lastJob.releaseEnd) / 0.065);
          point = curve(from, edgePoint(id, width, height), exit);
          opacity = 1 - exit;
        }
      }
      cursor.el.style.opacity = String(opacity);
      cursor.el.dataset.action = action;
      cursor.el.style.setProperty("--cursor-click", String(click));
      cursor.el.style.setProperty("--caret-height", `${caret}px`);
      if (point)
        cursor.el.style.transform = `translate3d(${point.x.toFixed(2)}px,${point.y.toFixed(2)}px,0)`;
    }
    onProgress?.(progress);
  }
  function restore() {
    cancel(raf);
    raf = 0;
    for (const animation of animations) animation.cancel();
    animations = [];
    animated.clear();
    if (scene && !sceneEnded) {
      sceneEnded = true;
      scene.finish();
    }
    for (const [element, name] of addedClasses.reverse())
      element.classList.remove(name);
    addedClasses.length = 0;
    for (const cursor of cursors) cursor.el.style.opacity = "0";
    for (const guide of guides) guide.style.opacity = "0";
    defs.replaceChildren();
    clipRects.clear();
    layoutMetrics.clear();
  }
  function finish() {
    if (destroyed || completed) return;
    completed = true;
    elapsed = SWARM_DURATION;
    restore();
    onProgress?.(1);
    onComplete?.();
  }
  function frame(now) {
    raf = 0;
    if (destroyed || completed || paused || doc.hidden) return;
    if (last !== null) elapsed += Math.max(0, Math.min(64, now - last));
    last = now;
    const progress = clamp(elapsed / SWARM_DURATION);
    paint(progress);
    if (progress === 1) finish();
    else raf = request(frame);
  }
  function start() {
    if (started || destroyed || completed) return;
    started = true;
    if (reducedNow()) return finish();
    width = win.innerWidth;
    height = win.innerHeight;
    // All authored visibility and Range measurements precede construction gating.
    let targets = selectSwarmTargets({ view, overlay, root: doc });
    for (const target of targets)
      if (target.kind === "text") {
        target.textLayout = measureSwarmText(target.element);
        if (!target.textLayout) target.kind = "component";
      }
    for (const target of targets)
      layoutMetrics.set(target.element, {
        width: target.element.offsetWidth,
        height: target.element.offsetHeight,
        text: target.textLayout,
      });
    scene = doc.querySelector(".atlas")?.__flittleEntryScene || null;
    if (
      scene &&
      !["begin", "finish", "targets"].every(
        (key) => typeof scene[key] === "function",
      )
    )
      scene = null;
    if (scene) {
      scene.begin();
      const items = scene.targets() || [];
      independentScene = items.some((item) => typeof item.apply === "function");
      targets = targets.filter((target) => target.element.id !== "room");
      for (const item of items) {
        const rect = rectOf(item);
        if (validRect(rect)) targets.push({ ...item, kind: "scene", rect });
      }
      mark(doc.querySelector(".atlas #room"), "entry-swarm-target");
    }
    plan = buildSwarmPlan(targets, { width, height }).map(
      (task, planIndex) => ({ ...task, planIndex }),
    );
    if (!plan.length) return finish();
    for (const task of plan)
      if (task.element)
        mark(
          task.element,
          task.kind === "surface"
            ? "entry-swarm-surface"
            : "entry-swarm-target",
        );
    mark(root, "entry-constructing");
    guides = plan.map(makeGuide);
    for (const task of plan) makeAnimation(task);
    if (!animations.length && !plan.some((task) => task.kind === "scene"))
      return finish();
    const jobs = assignSwarmJobs(plan);
    for (let index = 0; index < cursors.length; index++)
      cursors[index].jobs = jobs[index];
    paint(0);
    if (!paused && !doc.hidden) raf = request(frame);
  }
  function pause() {
    paused = true;
    last = null;
    cancel(raf);
    raf = 0;
    for (const animation of animations) animation.pause();
  }
  function resume() {
    if (destroyed || completed) return;
    paused = false;
    last = null;
    if (started && !doc.hidden && !raf) raf = request(frame);
  }
  function hasLayoutChanged() {
    if (!started || completed || destroyed) return false;
    const differs = (a, b) =>
      Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) > 0.5;
    const rectanglesDiffer = (a, b) =>
      a.length !== b.length ||
      a.some((rect, index) =>
        ["x", "y", "width", "height"].some((key) =>
          differs(rect[key], b[index]?.[key]),
        ),
      );
    for (const [element, original] of layoutMetrics) {
      if (
        differs(element.offsetWidth, original.width) ||
        differs(element.offsetHeight, original.height)
      )
        return true;
      if (original.text) {
        const current = measureSwarmText(element);
        if (
          !current ||
          rectanglesDiffer(original.text.lines, current.lines) ||
          rectanglesDiffer(original.text.glyphs, current.glyphs)
        )
          return true;
      }
    }
    return false;
  }
  const visibility = () => (doc.hidden ? pause() : resume());
  const resized = () => {
      if (started) finish();
    },
    motionChanged = () => {
      if (started && reducedNow()) finish();
    };
  doc.addEventListener("visibilitychange", visibility);
  win.addEventListener("resize", resized);
  media?.addEventListener?.("change", motionChanged);
  function destroy() {
    if (destroyed) return;
    destroyed = true;
    restore();
    doc.removeEventListener("visibilitychange", visibility);
    win.removeEventListener("resize", resized);
    media?.removeEventListener?.("change", motionChanged);
    cursorHost.remove();
    guideHost.remove();
    clipHost.remove();
    plan = [];
    guides = [];
    scene = null;
  }
  return { start, finish, pause, resume, destroy, hasLayoutChanged };
}
