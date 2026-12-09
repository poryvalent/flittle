// The reference sheet has hand-measured cells, rather than an even sprite grid.
const FRAMES = [
  [[79, 59, 220, 266], [450, 59, 220, 266], [822, 59, 219, 266], [1196, 59, 218, 266], [1567, 59, 219, 266], [1939, 59, 218, 266]],
  [[83, 416, 213, 275], [456, 416, 212, 275], [828, 416, 213, 275], [1202, 417, 212, 275], [1573, 416, 212, 275], [1945, 417, 213, 275]],
  [[86, 769, 213, 275], [459, 769, 212, 275], [832, 769, 212, 275], [1206, 769, 210, 275], [1576, 769, 212, 275], [1949, 769, 210, 275]],
  [[84, 1120, 212, 266], [457, 1120, 211, 266], [830, 1120, 210, 266], [1204, 1120, 207, 266], [1575, 1120, 206, 266], [1946, 1120, 206, 266]],
  [[86, 1465, 198, 260], [459, 1465, 198, 260], [831, 1465, 198, 260], [1205, 1465, 197, 260], [1576, 1465, 198, 260], [1948, 1465, 197, 260]],
];

const DIRECTIONS = {
  S: [0, false], N: [1, false], W: [2, false], E: [2, true],
  NE: [3, false], NW: [3, true], SE: [4, false], SW: [4, true],
};

const DEFAULT_SHEET = 'https://images.higgs.ai/?default=1&output=webp&url=https%3A%2F%2Fd8j0ntlcm91z4.cloudfront.net%2Fuser_38xzZboKViGWJOttwIXH07lWA1P%2Fhf_20261119_114219_da7f3bc1-706d-4ffb-b8e0-c0a2f6b40c76.png&w=2240&q=85';
const painted = new WeakMap();
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

/** Paint one pose. Center positioned sprites with `translate: -50% -50%`. */
export function paintRobot(element, { direction = 'S', frame = 0, height = 120, sheetUrl } = {}) {
  const [row, mirror] = DIRECTIONS[direction] || DIRECTIONS.S;
  const cell = FRAMES[row][((Math.floor(frame) % 6) + 6) % 6];
  const [x, y, width, cellHeight] = cell;
  const safeHeight = Math.max(1, Number(height) || 120);
  const scale = safeHeight / 290;
  const fx = x + width / 2 - 120;
  const fy = y + cellHeight - 290 + 6;
  const previous = painted.get(element);
  const url = sheetUrl || previous?.sheetUrl || DEFAULT_SHEET;

  if (url !== previous?.sheetUrl) element.style.backgroundImage = `url("${url.replace(/"/g, '%22')}")`;
  element.style.width = `${240 * scale}px`;
  element.style.height = `${safeHeight}px`;
  element.style.backgroundSize = `${2240 * scale}px ${1792 * scale}px`;
  element.style.backgroundPosition = `${-fx * scale}px ${-fy * scale}px`;
  element.style.backgroundRepeat = 'no-repeat';
  element.style.imageRendering = 'pixelated';
  // Individual translate is applied before this mirror, keeping its centre fixed.
  element.style.scale = mirror ? '-1 1' : '1 1';
  element.dataset.direction = direction;
  element.dataset.frame = String(((Math.floor(frame) % 6) + 6) % 6);
  painted.set(element, { direction, frame, height: safeHeight, sheetUrl: url });
}

/** Keyboard and touch movement for the folder hub. Native folder links remain intact. */
export function createRoverDriver({ stage, robot, folders, onEnter = () => {}, reducedMotion = false }) {
  const entries = folders.map(folder => ({ ...folder, progress: 0 }));
  const held = new Set();
  const pointers = new Map();
  const removers = [];
  let enabled = false;
  let windowFocused = true;
  let destroyed = false;
  let initialized = false;
  let moved = false;
  let locked = false;
  let raf = 0;
  let previousTime = 0;
  let walkTime = 0;
  let navigationTimer = 0;
  let x = 0;
  let y = 0;
  let width = 1;
  let height = 1;
  let robotHeight = 120;
  let facing = 'S';
  let lastFrame = -1;
  let lastFacing = '';

  const listen = (target, type, listener, options) => {
    target.addEventListener(type, listener, options);
    removers.push(() => target.removeEventListener(type, listener, options));
  };

  const prefersLessMotion = () => typeof reducedMotion === 'function'
    ? reducedMotion()
    : reducedMotion && typeof reducedMotion === 'object' ? reducedMotion.matches : Boolean(reducedMotion);

  function renderPose(frame = 0) {
    if (frame === lastFrame && facing === lastFacing) return;
    paintRobot(robot, { direction: facing, frame, height: robotHeight });
    lastFrame = frame;
    lastFacing = facing;
  }

  function renderPosition() {
    robot.style.left = `${x}px`;
    robot.style.top = `${y}px`;
  }

  function constrainPosition() {
    const pad = Math.max(40, width * 0.04);
    const horizontal = Math.min(width / 2, Math.max(pad, robotHeight * 120 / 290 + 4));
    const vertical = Math.min(height / 2, Math.max(pad, robotHeight / 2 + 4));
    x = clamp(x, horizontal, Math.max(horizontal, width - horizontal));
    y = clamp(y, vertical, Math.max(vertical, height - vertical));
  }

  function renderProgress(entry) {
    entry.fill.style.clipPath = `inset(${100 - entry.progress}% 0 0 0)`;
    entry.element.classList.toggle('is-charging', entry.progress > 0);
    entry.element.classList.toggle('is-complete', entry.progress >= 100);
    entry.element.dataset.charging = entry.progress > 0 ? 'true' : 'false';
    entry.element.style.setProperty('--charge', String(entry.progress / 100));
  }

  function requestFrame() {
    if (!raf && enabled && windowFocused && !destroyed && !document.hidden && !locked) raf = requestAnimationFrame(tick);
  }

  function cancelFrame() {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    previousTime = 0;
  }

  function buttonState(button) {
    const isHeld = Array.from(pointers.values()).some(pointer => pointer.button === button);
    button.classList.toggle('is-held', isHeld);
    button.dataset.held = String(isHeld);
    button.setAttribute('aria-pressed', String(isHeld));
  }

  function clearInputs() {
    held.clear();
    const buttons = new Set(Array.from(pointers.values(), pointer => pointer.button));
    pointers.clear();
    for (const button of buttons) buttonState(button);
    walkTime = 0;
    renderPose(0);
  }

  function cancelNavigation() {
    clearTimeout(navigationTimer);
    navigationTimer = 0;
    if (locked) {
      for (const entry of entries) {
        if (entry.progress >= 100) {
          entry.progress = 99;
          renderProgress(entry);
        }
      }
    }
    locked = false;
  }

  function enter(entry) {
    if (locked) return;
    locked = true;
    clearInputs();
    cancelFrame();
    navigationTimer = setTimeout(() => {
      navigationTimer = 0;
      if (enabled && windowFocused && !destroyed && !document.hidden) onEnter(entry.id);
    }, 300);
  }

  function activeKeys() {
    const keys = new Set(held);
    for (const pointer of pointers.values()) keys.add(pointer.key);
    return keys;
  }

  function tick(time) {
    raf = 0;
    if (!enabled || !windowFocused || destroyed || document.hidden || locked) return;
    const elapsed = previousTime ? Math.max(0, time - previousTime) : 1000 / 60;
    previousTime = time;
    const frameRatio = Math.min(3, elapsed / (1000 / 60));
    const keys = activeKeys();
    let dx = Number(keys.has('ArrowRight') || keys.has('d')) - Number(keys.has('ArrowLeft') || keys.has('a'));
    let dy = Number(keys.has('ArrowDown') || keys.has('s')) - Number(keys.has('ArrowUp') || keys.has('w'));
    const walking = dx !== 0 || dy !== 0;

    // Read all bounds before any rendering writes to avoid repeated layout flushes.
    const stageBox = stage.getBoundingClientRect();
    const bounds = entries.map(entry => {
      const box = entry.art.getBoundingClientRect();
      const left = box.left - stageBox.left + stage.scrollLeft - stage.clientLeft;
      const top = box.top - stageBox.top + stage.scrollTop - stage.clientTop;
      return {
        left: left + box.width * 0.06,
        right: left + box.width * 0.94,
        top: top + box.height * 0.08,
        bottom: top + box.height * 0.96,
      };
    });

    if (walking) {
      facing = dy < 0 ? (dx < 0 ? 'NW' : dx > 0 ? 'NE' : 'N')
        : dy > 0 ? (dx < 0 ? 'SW' : dx > 0 ? 'SE' : 'S')
          : dx < 0 ? 'W' : 'E';
      const magnitude = Math.hypot(dx, dy);
      dx /= magnitude;
      dy /= magnitude;
      x += dx * 8 * frameRatio;
      y += dy * 8 * frameRatio;
      constrainPosition();
      walkTime += elapsed;
      renderPosition();
      renderPose(prefersLessMotion() ? 0 : Math.floor(walkTime / 100) % 6);
    } else {
      walkTime = 0;
      renderPose(0);
    }

    const footY = y + robotHeight * 0.42;
    let needsFrame = walking;
    entries.forEach((entry, index) => {
      if (locked) return;
      const box = bounds[index];
      const inside = moved && x >= box.left && x <= box.right && footY >= box.top && footY <= box.bottom;
      const before = entry.progress;
      entry.progress = clamp(entry.progress + (inside ? (entry.progress > 90 ? 2 : 1.5) : -0.5) * frameRatio, 0, 100);
      if (entry.progress !== before) renderProgress(entry);
      if (entry.progress >= 100) enter(entry);
      if (inside || entry.progress > 0) needsFrame = true;
    });

    if (needsFrame && !locked) requestFrame();
    else previousTime = 0;
  }

  function movementKey(event) {
    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
    return ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'w', 'a', 's', 'd'].includes(key) ? key : null;
  }

  function isEditing(target) {
    return target instanceof Element && Boolean(target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="textbox"]'));
  }

  listen(window, 'keydown', event => {
    if (!enabled || !windowFocused || locked || document.hidden || event.altKey || event.ctrlKey || event.metaKey || isEditing(event.target)) return;
    const key = movementKey(event);
    if (!key) return;
    // Links/buttons still use native Enter/Space; arrows can drive after returning
    // to a focused folder. Composite widgets retain their own arrow navigation.
    const composite = event.target instanceof Element
      ? event.target.closest('[role="slider"], [role="spinbutton"], [role="tablist"], [role="listbox"], [role="tree"], [role="grid"], [role="menu"], [role="menubar"]')
      : null;
    if (composite && key.startsWith('Arrow')) return;
    if (key.startsWith('Arrow')) event.preventDefault();
    held.add(key);
    moved = true;
    requestFrame();
  });

  listen(window, 'keyup', event => {
    const key = movementKey(event);
    if (!key) return;
    held.delete(key);
    requestFrame();
  });

  const releasePointer = event => {
    const pointer = pointers.get(event.pointerId);
    if (!pointer) return;
    pointers.delete(event.pointerId);
    buttonState(pointer.button);
    requestFrame();
  };

  for (const button of document.querySelectorAll('[data-drive]')) {
    listen(button, 'pointerdown', event => {
      if (!enabled || locked || document.hidden || (event.button !== undefined && event.button !== 0)) return;
      event.preventDefault();
      pointers.set(event.pointerId, { key: button.dataset.drive, button });
      try { button.setPointerCapture(event.pointerId); } catch { /* A global pointerup also releases a lost capture. */ }
      buttonState(button);
      moved = true;
      requestFrame();
    });
    listen(button, 'pointerup', releasePointer);
    listen(button, 'pointercancel', releasePointer);
    listen(button, 'lostpointercapture', releasePointer);
  }
  listen(window, 'pointerup', releasePointer);
  listen(window, 'pointercancel', releasePointer);
  listen(window, 'blur', () => {
    windowFocused = false;
    clearInputs();
    // Blurring while parked must not navigate away from a background tab/window.
    cancelNavigation();
    cancelFrame();
  });
  listen(window, 'focus', () => {
    windowFocused = true;
    requestFrame();
  });
  listen(document, 'visibilitychange', () => {
    if (document.hidden) {
      clearInputs();
      cancelNavigation();
      cancelFrame();
    } else requestFrame();
  });
  listen(window, 'resize', resize, { passive: true });
  const resizeObserver = typeof ResizeObserver === 'function' ? new ResizeObserver(resize) : null;
  resizeObserver?.observe(stage);

  function resize() {
    if (destroyed) return;
    width = Math.max(1, stage.clientWidth);
    height = Math.max(1, stage.clientHeight);
    robotHeight = robot.getBoundingClientRect().height || painted.get(robot)?.height || 120;
    if (!initialized) {
      x = width * 0.2;
      y = height * 0.26;
      initialized = true;
    }
    constrainPosition();
    renderPosition();
    lastFrame = -1;
    renderPose(0);
    requestFrame();
  }

  function start() {
    if (destroyed) return;
    enabled = true;
    resize();
  }

  function stop() {
    enabled = false;
    clearInputs();
    cancelNavigation();
    cancelFrame();
  }

  function reset() {
    cancelNavigation();
    clearInputs();
    cancelFrame();
    moved = false;
    facing = 'S';
    initialized = false;
    for (const entry of entries) {
      entry.progress = 0;
      renderProgress(entry);
    }
    resize();
  }

  function destroy() {
    stop();
    destroyed = true;
    resizeObserver?.disconnect();
    for (const remove of removers) remove();
  }

  return { start, stop, resize, destroy, reset };
}
