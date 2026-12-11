import { ATLAS_VOLUMES } from "./atlas-data.js";
import { createAtlasArt } from "./atlas-book-art.js";
import { createAtlasPreviews } from "./atlas-preview.js";
import { createProjectReader } from "./atlas-project-reader.js";
import { createAtlasStage, clamp, mix, out3, ex } from "./atlas-stage.js";

export async function initAtlasPortfolio(root) {
  const $ = (s) => root.querySelector(s),
    body = document.body;
  const volumes = ATLAS_VOLUMES,
    params = new URLSearchParams(location.search);
  const reduced =
    matchMedia("(prefers-reduced-motion: reduce)").matches ||
    params.has("calm");
  const lite =
    matchMedia("(pointer: coarse)").matches ||
    innerWidth < 760 ||
    params.has("lite");
  const hoverDevice =
    matchMedia("(hover: hover)").matches &&
    !matchMedia("(pointer: coarse)").matches;
  document.documentElement.classList.toggle("lite", lite);
  document.documentElement.classList.toggle("calm", reduced);
  // The shared destination entrance owns the only loading overlay.
  $(".curtain")?.remove();
  const canvas = $("#room"),
    host = $("#tiles"),
    label = $("#label"),
    tag = $("#cursorTag"),
    long = $("#long"),
    link = $("#atlasProjectLink");
  root.tabIndex = -1;
  const st = {
    ready: false,
    lamp: false,
    hover: -1,
    active: -1,
    phase: "shelf",
    fullAim: 0,
    list: false,
    away: null,
    overBook: false,
    reader: false,
    readerVisible: true,
  };
  const abort = new AbortController(),
    listen = (el, event, fn, options = {}) =>
      el.addEventListener(event, fn, { ...options, signal: abort.signal });
  let stage,
    previews,
    art,
    disposed = false,
    entryFinished = false,
    entryCanvasMarked = false,
    fallback = false,
    keyboard = false,
    inside = false;
  let mouseX = innerWidth / 2,
    mouseY = innerHeight / 2,
    hoverAt = 0,
    card = 0,
    cardIndex = -1,
    cardQuad = null;
  let labelX = 0,
    labelY = 0,
    labelVisible = false,
    labelTimer = 0,
    labelFrames = 0,
    labelWidth = 0,
    wordsHeight = 110,
    measureLabel = true,
    lockUntil = 0;
  let pendingOpen = -1,
    down = null,
    dragged = false,
    introDelay = 0,
    introMoving = false;
  let lastPicked = 0,
    longIndex = -1,
    focusReturn = null,
    accessibilityState = "";
  const tick = () => new Promise((resolve) => requestAnimationFrame(resolve));
  function ui() {
    if (st.ready && entryFinished) body.classList.add("ui-in");
  }
  function interactive() {
    return (
      st.ready &&
      entryFinished &&
      performance.now() > lockUntil &&
      !disposed &&
      !fallback
    );
  }
  function completeEntrance() {
    if (!st.ready || entryFinished || disposed) return;
    entryFinished = true;
    entranceObserver.disconnect();
    finishSceneEntrance();
    if (!fallback) {
      if (reduced) stage?.setMn(1, 0);
      else introDelay = 1;
    }
    lockUntil = performance.now() + 150;
    ui();
  }
  function checkEntrance() {
    const entry = window.__flittleEntry;
    if (entry?.view === "portfolio" && entry.phase !== "complete") return;
    if (document.documentElement.classList.contains("entry-pending")) return;
    completeEntrance();
  }
  function finishSceneEntrance() {
    stage?.finishEntrance();
    if (entryCanvasMarked) canvas.classList.remove("entry-swarm-target");
    entryCanvasMarked = false;
  }
  const entranceObserver = new MutationObserver(checkEntrance);
  entranceObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["class"],
  });
  listen(window, "flittle:entry-complete", (event) => {
    if (event.detail?.view === "portfolio") completeEntrance();
  });
  function cancelIntroMove() {
    introDelay = 0;
    if (introMoving) stage.setMn(stage.zoom, 0);
    introMoving = false;
  }
  function hideLabel() {
    clearTimeout(labelTimer);
    label.classList.remove("is-on");
    labelVisible = false;
  }
  function hover(i) {
    if (i === st.hover) return;
    st.hover = i;
    hoverAt = performance.now();
    clearTimeout(labelTimer);
    if (i < 0 || st.list || st.active >= 0) {
      labelTimer = setTimeout(hideLabel, 180);
      return;
    }
    const vol = volumes[i];
    if (labelVisible) {
      for (const node of label.querySelectorAll(".words h2,.words p"))
        node.animate?.(
          [
            { opacity: 0, transform: "translateY(6px)" },
            { opacity: 1, transform: "none" },
          ],
          { duration: 260, easing: "cubic-bezier(.33,1,.68,1)" },
        );
    }
    label.querySelector("h2").textContent = vol.title;
    label.querySelector("p").textContent = vol.sum;
    measureLabel = true;
    labelFrames = 2;
  }
  const reader = createProjectReader(long, {
    onClose: putBack,
    onNavigate: navigateProject,
  });
  function clearLong() {
    if (longIndex < 0) return;
    longIndex = -1;
    st.reader = false;
    st.readerVisible = true;
    reader.close();
    body.classList.remove("is-long");
  }
  function fillLong(options) {
    if (longIndex === st.active || st.active < 0) return;
    longIndex = st.active;
    st.reader = true;
    st.readerVisible = false;
    previews.hide();
    tag.classList.remove("is-on");
    link.hidden = true;
    body.classList.add("is-long");
    reader.open(volumes[st.active], volumes.length, options);
  }
  function navigateProject(direction) {
    if (longIndex < 0 || !st.reader || st.phase !== "open") return;
    if (direction !== -1 && direction !== 1) return;
    const index = (st.active + direction + volumes.length) % volumes.length;
    if (!stage.switchOpenBook(index)) return;
    longIndex = -1;
    fillLong({ direction });
  }
  function opened() {
    body.classList.add("is-reading");
    fillLong();
  }
  function closed() {
    clearLong();
    previews.hide();
    for (const selector of [".menu", ".views", ".atlas-mark", "#plain"])
      $(selector).inert = false;
    body.classList.remove("is-leaving-shelf", "is-reading", "is-in", "is-long");
    link.hidden = true;
    card = 0;
    cardIndex = -1;
    if (focusReturn?.isConnected) {
      focusReturn.focus({ preventScroll: true });
      focusReturn = null;
    }
    if (inside && hoverDevice && !keyboard)
      hover(
        typeof stage.pick(mouseX, mouseY) === "number"
          ? stage.pick(mouseX, mouseY)
          : -1,
      );
  }
  function openBook(i) {
    if (!interactive() || st.active >= 0 || st.away || i < 0) return;
    cancelIntroMove();
    ui();
    if (st.list) {
      pendingOpen = i;
      setList(false);
      return;
    }
    focusReturn = document.activeElement;
    if (!stage.openBook(i)) return;
    root.focus({ preventScroll: true });
    body.classList.add("is-leaving-shelf");
    hideLabel();
    tag.classList.remove("is-on");
    link.hidden = true;
    previews.hide();
    st.hover = -1;
  }
  function putBack() {
    if (st.active < 0) return;
    clearLong();
    body.classList.remove("is-in", "is-reading");
    link.hidden = true;
    tag.classList.remove("is-on");
    stage.putBack();
  }
  function setList(to) {
    if (!interactive() || st.active >= 0 || st.away) return;
    cancelIntroMove();
    st.list = !!to;
    stage?.setList(to);
    body.classList.toggle("is-listed", !!to);
    $("#viewShelf").setAttribute("aria-pressed", String(!to));
    $("#viewList").setAttribute("aria-pressed", String(!!to));
    hover(-1);
    hideLabel();
    card = 0;
    cardIndex = -1;
    previews?.hide();
    ui();
  }
  function goAway(kind) {
    if (fallback) {
      location.assign(
        kind === "about"
          ? "studio.html?view=dev-shop"
          : "https://www.linkedin.com/company/flittle/",
      );
      return;
    }
    if (!interactive() || st.active >= 0) return;
    cancelIntroMove();
    if (st.away === kind) {
      back();
      return;
    }
    if (st.list) setList(false);
    st.away = kind;
    stage.goAway(kind);
    body.classList.add("is-away");
    hover(-1);
    hideLabel();
    previews.hide();
    $("#atlasContactLink").hidden = kind !== "contact";
    focusReturn = document.activeElement;
    $("#close").focus({ preventScroll: true });
    ui();
  }
  function back() {
    if (st.active >= 0) {
      putBack();
      return;
    }
    if (st.away) {
      st.away = null;
      stage?.backAway();
      body.classList.remove("is-away");
      $("#atlasContactLink").hidden = true;
      focusReturn?.focus({ preventScroll: true });
      focusReturn = null;
      return;
    }
    if (st.list) setList(false);
  }
  function cardPoints(f, i) {
    const k0 = clamp(0.2 * f.width, 190, 330) / f.width;
    const top = Math.min(...f.anchors.map((a) => a.top.y)),
      bottom = top - 12,
      k = clamp((bottom - 12) / f.height, 0.07, k0);
    const w = f.width * k,
      h = f.height * k,
      anchor = f.anchors[i].top;
    const x = clamp(anchor.x - w / 2, 14, f.width - w - 14),
      y = bottom - h,
      e = 0.9 + 0.1 * out3(card),
      cx = x + w / 2,
      cy = y + h;
    return [
      { x: cx - (w / 2) * e, y: cy - h * e },
      { x: cx + (w / 2) * e, y: cy - h * e },
      { x: cx + (w / 2) * e, y: cy },
      { x: cx - (w / 2) * e, y: cy },
    ];
  }
  function frame(f) {
    const { dt, time, width: W, height: H } = f;
    // Keep the assembled full room visible for a second before moving closer.
    // Scene time pauses with the renderer when the tab is hidden.
    if (introDelay > 0 && st.ready) {
      introDelay = Math.max(0, introDelay - dt);
      if (introDelay === 0) {
        introMoving = true;
        stage.setMn(1, 1.6);
      }
    }
    if (introMoving && stage.zoom >= 1) introMoving = false;
    const accessKey = [st.active, st.away, st.list, st.phase, longIndex].join(
      "/",
    );
    if (accessKey !== accessibilityState) {
      accessibilityState = accessKey;
      $(".menu").inert = st.active >= 0;
      $(".views").inert = st.active >= 0 || !!st.away;
      $(".atlas-mark").inert = st.active >= 0 || !!st.away || st.list;
      $("#plain").inert = st.active >= 0 || !!st.away;
      $("#close").tabIndex = !!st.away ? 0 : -1;
    }
    $(".vignette").style.opacity = String(1 - (f.dim || 0));
    $(".grain").style.opacity = String(0.07 * (1 - (f.dim || 0)));
    if (pendingOpen >= 0 && f.list < 0.001) {
      const i = pendingOpen;
      pendingOpen = -1;
      openBook(i);
    }
    if (
      inside &&
      hoverDevice &&
      !keyboard &&
      interactive() &&
      st.active < 0 &&
      !st.away &&
      performance.now() - lastPicked > 40
    ) {
      const hit = stage.pick(mouseX, mouseY);
      hover(typeof hit === "number" ? hit : -1);
      canvas.classList.toggle("is-over", hit !== null);
      lastPicked = performance.now();
    }
    if (st.active >= 0) {
      $("#tether").style.transform = "scaleY(0)";
      previews.hide();
      tag.classList.remove("is-on");
      return;
    }
    if (st.away || st.list || f.list > 0.001) {
      previews.hide();
      $("#tether").style.transform = "scaleY(0)";
      return;
    }
    const desired =
      st.hover >= 0 && hoverDevice && performance.now() - hoverAt > 300
        ? st.hover
        : -1;
    if (cardIndex !== desired) {
      card = Math.max(0, card - dt / 0.2);
      if (card === 0) cardIndex = desired;
    } else card = clamp(card + dt / 0.42);
    if (cardIndex >= 0 && card > 0) {
      cardQuad = cardPoints(f, cardIndex);
      previews.show(cardIndex);
      previews.update(dt, time, {
        quad: cardQuad,
        opacity: clamp(2.5 * card),
        radius: 10,
        shadow: 1,
      });
      const a = f.anchors[cardIndex].pulled,
        bottom = cardQuad[3].y;
      $("#tether").style.cssText =
        `left:${a.x}px;top:${bottom}px;height:${Math.max(0, a.y - 4 - bottom)}px;transform:scaleY(${out3(clamp(card * 2.1))})`;
    } else {
      previews.hide();
      $("#tether").style.transform = "scaleY(0)";
    }
    if (st.hover >= 0 && !st.list) {
      if (measureLabel) {
        labelWidth = label.offsetWidth || Math.min(400, 0.7 * W);
        wordsHeight = label.querySelector(".words").offsetHeight || 110;
        measureLabel = false;
      }
      const anchor = f.anchors[st.hover].bottom,
        lw = labelWidth;
      const tx = clamp(anchor.x - 8, 16, W - lw - 16),
        ty = Math.min(anchor.y, H - wordsHeight - 90);
      labelX = labelVisible ? mix(labelX, tx, ex(dt, 0.1)) : tx;
      labelY = labelVisible ? mix(labelY, ty, ex(dt, 0.1)) : ty;
      label.style.transform = `translate(${labelX}px,${labelY}px)`;
      label.querySelector(".line").style.marginLeft = `${anchor.x - labelX}px`;
      label.querySelector(".line").style.height =
        `${Math.max(16, H - wordsHeight - 58 - labelY)}px`;
      if (labelFrames > 0 && !--labelFrames) {
        label.classList.add("is-on");
        labelVisible = true;
      }
    }
  }
  function showFallback(error) {
    if (fallback) return;
    fallback = true;
    console.warn(
      "The 3D shelf is unavailable. Project links are available in the list.",
      error,
    );
    stage?.stop();
    previews?.hide();
    clearLong();
    body.classList.add("atlas-fallback", "is-ready");
    body.classList.remove("is-leaving-shelf", "is-in", "is-long", "is-away");
    st.ready = true;
    checkEntrance();
    ui();
    $("#plain").querySelector("p").textContent =
      "Explore Flittle’s projects below. The 3D room could not start on this device.";
    $("#plainList")
      .querySelectorAll("button")
      .forEach((b) => (b.hidden = true));
    $("#plainList")
      .querySelectorAll(".atlas-plain-description")
      .forEach((el) => (el.hidden = false));
    $("#plain").inert = false;
    $(".menu").inert = false;
  }
  for (let i = 0; i < volumes.length; i++) {
    const vol = volumes[i],
      li = document.createElement("li"),
      button = document.createElement("button");
    button.type = "button";
    button.textContent = `${vol.number} ${vol.title}. ${vol.sum}`;
    listen(button, "click", () => openBook(i));
    li.append(button);
    for (const destination of vol.project.links) {
      const a = document.createElement("a");
      a.href = destination.url;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      a.textContent = destination.label;
      li.append(a);
    }
    const info = document.createElement("span");
    info.className = "atlas-plain-description";
    info.textContent = `${vol.project.title} — ${vol.project.kicker}. ${vol.sum}`;
    info.hidden = true;
    li.append(info);
    $("#plainList").append(li);
  }
  try {
    await Promise.race([
      Promise.all(
        [300, 500, 600, 700].map((w) => document.fonts.load(`${w} 20px Inter`)),
      ),
      new Promise((r) => setTimeout(r, 2500)),
    ]);
    art = createAtlasArt(volumes);
    await art.ready;
    stage = createAtlasStage(canvas, {
      volumes,
      art,
      st,
      lite,
      reduced,
      hoverDevice,
      onFrame: frame,
      onOpened: opened,
      onClosed: closed,
      onError: showFallback,
    });
    previews = createAtlasPreviews({ volumes, host });
    root.__flittleEntryScene = {
      begin() {
        body.classList.add("ui-in");
        if (!canvas.classList.contains("entry-swarm-target"))
          entryCanvasMarked = true;
        canvas.classList.add("entry-swarm-target");
        stage.beginEntrance();
      },
      update: (progress) => stage.updateEntrance(progress),
      finish: finishSceneEntrance,
      targets: () => stage.entranceTargets(),
    };
    stage.start();
    await tick();
    await tick();
    await tick();
    // Project previews reuse loaded screenshots and require no animation canvas.
    st.ready = true;
    st.lamp = true;
    body.classList.add("is-ready");
    checkEntrance();
  } catch (error) {
    showFallback(error);
  }
  if (fallback) {
    $("#plainList")
      .querySelectorAll(".atlas-plain-description")
      .forEach((el) => (el.hidden = false));
  }
  function pointerMove(event) {
    const dx = event.clientX - mouseX,
      dy = event.clientY - mouseY;
    mouseX = event.clientX;
    mouseY = event.clientY;
    inside = event.target === canvas;
    stage?.aim(mouseX, mouseY);
    if (Math.hypot(dx, dy) > 2) keyboard = false;
    if (down && st.list && Math.abs(mouseX - down.x) > 8) {
      dragged = true;
      stage?.scrollBy(-dx);
    }
  }
  listen(root, "pointermove", pointerMove);
  listen(canvas, "pointerleave", () => {
    inside = false;
    stage?.leavePointer();
    if (st.active < 0 && !keyboard) hover(-1);
    tag.classList.remove("is-on");
  });
  listen(canvas, "pointerdown", (e) => {
    if (!interactive()) return;
    ui();
    down = { x: e.clientX, y: e.clientY };
    dragged = false;
    canvas.setPointerCapture?.(e.pointerId);
  });
  listen(canvas, "pointerup", (e) => {
    if (!interactive() || !down) return;
    const moved =
      dragged || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 8;
    down = null;
    if (moved) return;
    if (st.away) {
      back();
      return;
    }
    const hit = stage.pick(e.clientX, e.clientY);
    if (st.active >= 0) {
      if (st.phase === "open") fillLong();
      return;
    }
    if (hit === "lamp") {
      stage.toggleLamp();
      return;
    }
    if (typeof hit === "number") {
      openBook(hit);
    }
  });
  listen(canvas, "pointercancel", () => {
    down = null;
    dragged = false;
  });
  listen(root, "pointerdown", (e) => {
    ui();
    if (
      st.phase === "open" &&
      longIndex < 0 &&
      e.target !== canvas &&
      !e.target.closest("button,a,#long,#tiles")
    )
      putBack();
  });
  listen(
    root,
    "wheel",
    (e) => {
      ui();
      if (
        longIndex >= 0 ||
        !interactive() ||
        st.active >= 0 ||
        st.away ||
        !st.list ||
        e.ctrlKey
      )
        return;
      e.preventDefault();
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? innerWidth : 1;
      stage.scrollBy((e.deltaY + e.deltaX) * unit);
    },
    { passive: false },
  );
  listen(document, "keydown", (e) => {
    if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
    ui();
    if (e.key === "Escape") {
      back();
      return;
    }
    if (longIndex >= 0) {
      reader.keydown(e);
      return;
    }
    if (!interactive()) return;
    if (e.key.toLowerCase() === "l") {
      stage.toggleLamp();
      return;
    }
    if (e.target.closest("a,button") && ["Enter", " "].includes(e.key)) return;
    if (st.active >= 0 || st.away) return;
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      e.preventDefault();
      keyboard = true;
      root.focus({ preventScroll: true });
      const direction = e.key === "ArrowRight" ? 1 : -1;
      const i =
        st.hover < 0
          ? direction === 1
            ? 0
            : volumes.length - 1
          : (st.hover + direction + volumes.length) % volumes.length;
      hover(i);
      if (st.list) stage.focusSlot(i);
      return;
    }
    if (e.key === "Enter" && st.hover >= 0) {
      e.preventDefault();
      openBook(st.hover);
    }
  });
  listen($("#viewShelf"), "click", () => setList(false));
  listen($("#viewList"), "click", () => setList(true));
  listen($("#aboutBtn"), "click", () => goAway("about"));
  listen($("#contactBtn"), "click", () => goAway("contact"));
  listen($("#close"), "click", back);
  listen($(".atlas-mark"), "click", (e) => {
    e.preventDefault();
    back();
  });
  listen(window, "resize", () => {
    measureLabel = true;
  });
  listen(canvas, "webglcontextlost", (e) => {
    e.preventDefault();
    showFallback(new Error("WebGL context lost"));
    $("#plainList")
      .querySelectorAll(".atlas-plain-description")
      .forEach((el) => (el.hidden = false));
  });
  const api = {
    st,
    books: stage?.books || [],
    stage,
    previews,
    art,
    volumes,
    get fallback() {
      return fallback;
    },
    get zoom() {
      return stage?.zoom ?? 0;
    },
    get zoomTarget() {
      return stage?.zoomTarget ?? 0;
    },
    openBook,
    putBack,
    toggleLamp: () => stage?.toggleLamp(),
    setList,
    goAway,
    back,
    plate: (i) => art?.source(i),
    dispose() {
      disposed = true;
      finishSceneEntrance();
      entranceObserver.disconnect();
      delete root.__flittleEntryScene;
      reader.dispose();
      abort.abort();
      clearTimeout(labelTimer);
      stage?.dispose();
      previews?.dispose();
      art?.dispose();
    },
  };
  window.room = api;
  listen(window, "pagehide", (e) => {
    if (!e.persisted) api.dispose();
  });
  return api;
}
