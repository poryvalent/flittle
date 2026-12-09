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

/** One robot moves through the hero and catalogue in stage-local coordinates. */
export function createRoverDriver({
  stage, robot, folders, onEnter = () => {}, onMove = () => {},
  onTick = () => false, reducedMotion = false,
}) {
  const entries = folders.map(folder => ({ ...folder, progress: 0, bounds: null }));
  const held = new Set();
  const pointers = new Map();
  const removers = [];
  let enabled = false, windowFocused = true, destroyed = false, initialized = false;
  let moved = false, locked = false, raf = 0, previousTime = 0, walkTime = 0;
  let navigationTimer = 0, autopilot = null;
  let x = 0, y = 0, width = 1, height = 1, heroHeight = 1, stageTop = 0;
  let home = { x: .5, y: .7 };
  let robotHeight = 120, facing = 'S', lastFrame = -1, lastFacing = '';
  let sprintToggle=false;
  const shifts=new Set();
  const sprintButton=stage.querySelector('[data-sprint]');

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

  function constrainedPoint(point) {
    const horizontal = Math.min(width / 2, Math.max(18, robotHeight * 120 / 290 + 4));
    const vertical = Math.min(height / 2, robotHeight / 2 + 10);
    return {
      x: clamp(point.x, horizontal, Math.max(horizontal, width - horizontal)),
      y: clamp(point.y, vertical, Math.max(vertical, height - vertical)),
    };
  }

  function renderProgress(entry) {
    if (entry.fill) entry.fill.style.clipPath = `inset(${100 - entry.progress}% 0 0 0)`;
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

  function clearInputs(keepSprint=false) {
    if (!keepSprint) {
      shifts.clear();
      sprintToggle=false;
      sprintButton?.setAttribute('aria-pressed','false');
    }
    robot.classList.remove('is-sprinting');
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
    autopilot = null;
    locked = false;
    robot.classList.remove('is-entering', 'is-autopilot', 'is-walking');
    for (const entry of entries) {
      entry.element.classList.remove('is-selected', 'is-entering');
      if (entry.progress) {
        entry.progress = 0;
        renderProgress(entry);
      }
    }
  }

  function enter(entry) {
    if (locked) return;
    locked = true;
    autopilot = null;
    clearInputs();
    facing = 'N';
    renderPose(0);
    robot.classList.remove('is-walking', 'is-autopilot');
    robot.style.setProperty('--enter-scale', '.08');
    robot.style.setProperty('--enter-offset-y', `${-robotHeight * .28}px`);
    entry.element.classList.add('is-entering');
    robot.classList.add('is-entering');
    onMove({ x, y, vx: 0, vy: 0, walking: false, autopilot: false });
    cancelFrame();
    navigationTimer = setTimeout(() => {
      navigationTimer = 0;
      if (enabled && windowFocused && !destroyed && !document.hidden) onEnter(entry.id);
    }, prefersLessMotion() ? 50 : 260);
  }

  function activeKeys() {
    const keys = new Set(held);
    for (const pointer of pointers.values()) keys.add(pointer.key);
    return keys;
  }

  // No camera work happens while idle: native scrolling stays completely free.
  function followCamera(dt, vertical, immediate = false) {
    const viewportHeight = window.innerHeight;
    const screenY = stageTop + y - window.scrollY;
    const margin = Math.min(robotHeight / 2 + 8, viewportHeight / 2);
    const visible = screenY >= margin && screenY <= viewportHeight - margin;
    // A sideways drive should not reframe the page. Keep a fitting opening
    // scene anchored until the rover actually approaches its lower edge.
    if (visible && (!vertical || (heroHeight <= viewportHeight + 1 && window.scrollY <= stageTop + 1 && y < heroHeight))) return false;
    const low = Math.max(margin, viewportHeight * .18), high = viewportHeight - low;
    if (screenY >= low && screenY <= high) return false;
    const wanted = stageTop + y - (screenY < low ? low : high);
    const maxScroll = Math.max(0, stageTop + height - viewportHeight);
    const target = clamp(wanted, 0, maxScroll);
    const current = window.scrollY;
    const eased = immediate ? target : current + (target - current) * (1 - Math.exp(-12 * dt));
    const next = clamp(eased, stageTop + y - viewportHeight + margin, stageTop + y - margin);
    if (Math.abs(next - current) < .5) return false;
    window.scrollTo({ top: next, left: window.scrollX, behavior: 'instant' });
    return Math.abs(target - next) > 1;
  }

  // Section links share one clock for the projected route and the camera.
  // A manually scrolled page may need a pan even if the rover is already home.
  function guide(trip, dt, instant) {
    trip.pan ??= {x,y,length:Math.hypot(trip.x-x,trip.y-y),from:window.scrollY,elapsed:0};
    const pan = trip.pan;
    pan.elapsed += dt;
    const t = instant ? 1 : Math.min(1, pan.elapsed / Math.max(.42, pan.length/trip.speed));
    const progress = t*t*(3-2*t);
    const sectionTop = stageTop + (trip.section === 'catalogue' ? heroHeight : 0);
    const destination = clamp(sectionTop, 0, Math.max(0, stageTop + height - window.innerHeight));
    window.scrollTo({top:pan.from+(destination-pan.from)*progress,left:window.scrollX,behavior:'instant'});
    return {x:pan.x+(trip.x-pan.x)*progress,y:pan.y+(trip.y-pan.y)*progress,done:t===1};
  }

  function targetForFolder(entry) {
    const bounds = entry.bounds;
    return constrainedPoint({ x: bounds.centerX, y: bounds.top + bounds.height * .74 - robotHeight * .32 });
  }

  function tick(time) {
    raf = 0;
    if (!enabled || !windowFocused || destroyed || document.hidden || locked) return;
    const dt = Math.min(.04, previousTime ? Math.max(1, time - previousTime) / 1000 : 1 / 60);
    previousTime = time;
    const oldX = x, oldY = y;
    const keys = activeKeys();
    let dx = Number(keys.has('ArrowRight') || keys.has('d')) - Number(keys.has('ArrowLeft') || keys.has('a'));
    let dy = Number(keys.has('ArrowDown') || keys.has('s')) - Number(keys.has('ArrowUp') || keys.has('w'));
    let needsFrame = false;
    let arrival = null;
    const sprinting=shifts.size>0 || sprintToggle;
    const pace=sprinting ? 1.8 : 1;
    const instant=autopilot?.phase==='moving' && prefersLessMotion();
    const manual = dx !== 0 || dy !== 0;
    const guided = !manual && Boolean(autopilot?.section);

    if (manual) {
      const magnitude = Math.hypot(dx, dy);
      const speed = (width < 600 ? 340 : 470) * pace;
      ({x,y} = constrainedPoint({ x: x + dx / magnitude * speed * dt, y: y + dy / magnitude * speed * dt }));
      needsFrame = x !== oldX || y !== oldY;
    } else if (autopilot?.phase === 'moving') {
      const target = guided ? guide(autopilot,dt*pace,instant)
        : autopilot.entry ? targetForFolder(autopilot.entry) : constrainedPoint(autopilot);
      dx = target.x - x; dy = target.y - y;
      const distance = Math.hypot(dx, dy), step = autopilot.speed * pace * dt;
      if (guided || distance <= step || instant) {
        x = target.x; y = target.y;
        if (autopilot.entry) autopilot.phase = 'charging';
        else if (!guided || target.done) {
          arrival = autopilot.onArrive;
          autopilot = null;
          robot.classList.remove('is-autopilot');
        }
      } else {
        x += dx / distance * step;
        y += dy / distance * step;
      }
      needsFrame = Boolean(autopilot);
    }

    const vx = (x - oldX) / dt, vy = (y - oldY) / dt;
    const walking = Math.abs(vx) + Math.abs(vy) > .1;
    robot.classList.toggle('is-sprinting',sprinting && walking);
    if (walking) {
      facing = dy < 0 ? (dx < 0 ? 'NW' : dx > 0 ? 'NE' : 'N')
        : dy > 0 ? (dx < 0 ? 'SW' : dx > 0 ? 'SE' : 'S')
          : dx < 0 ? 'W' : 'E';
      walkTime += dt * 1000 * pace;
      renderPosition();
      renderPose(prefersLessMotion() ? 0 : Math.floor(walkTime / 90) % 6);
      if (!guided) needsFrame = followCamera(dt, vy !== 0, prefersLessMotion()) || needsFrame;
    } else {
      walkTime = 0;
      renderPose(0);
    }
    robot.classList.toggle('is-walking', walking);

    const footY = y + robotHeight * .42;
    for (const entry of entries) {
      if (locked || !entry.bounds) break;
      const box = entry.bounds;
      const inside = moved && x >= box.left && x <= box.right && footY >= box.top && footY <= box.bottom;
      const charging = autopilot?.phase === 'charging' && autopilot.entry === entry;
      // Passing across a folder never opens it. Parking is a deliberate pause.
      const parked = !autopilot && !walking && inside;
      const before = entry.progress;
      const duration = prefersLessMotion() ? .08 : charging ? .19 : .75;
      entry.progress = clamp(entry.progress + (charging || parked ? 100 / duration : -260) * dt, 0, 100);
      if (entry.progress !== before) renderProgress(entry);
      if (entry.progress >= 100) enter(entry);
      if (charging || parked || entry.progress > 0) needsFrame = true;
    }

    onMove({ x, y, vx, vy, walking, autopilot: Boolean(autopilot) });
    needsFrame = Boolean(onTick({ x, y, previousX:oldX, previousY:oldY, instant, vx, vy, dt, radius: robotHeight * .22 })) || needsFrame;
    if (arrival) arrival();
    // Send one stationary sample after arrival so anticipatory lettering
    // releases its look-ahead and the walking pose returns to idle.
    if ((needsFrame || walking) && !locked) requestFrame();
    else previousTime = 0;
  }

  function movementKey(event) {
    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
    return ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'w', 'a', 's', 'd'].includes(key) ? key : null;
  }

  function isEditing(target) {
    return target instanceof Element && Boolean(target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="textbox"]'));
  }

  // Give the page back to the user as soon as they scroll during a guided pan.
  function interruptPan() {
    if (!autopilot?.section) return;
    cancelNavigation();
    requestFrame();
  }
  listen(window, 'wheel', interruptPan, { passive:true });
  listen(window, 'touchmove', interruptPan, { passive:true });

  listen(window, 'keydown', event => {
    if (!enabled || !windowFocused || document.hidden || event.altKey || event.ctrlKey || event.metaKey || isEditing(event.target)) return;
    if (event.key==='Shift') {
      shifts.add(event.code || 'Shift');
      requestFrame();
      return;
    }
    const key = movementKey(event);
    if (!key) return;
    const composite = event.target instanceof Element
      ? event.target.closest('[role="slider"], [role="spinbutton"], [role="tablist"], [role="listbox"], [role="tree"], [role="grid"], [role="menu"], [role="menubar"]') : null;
    if (composite && key.startsWith('Arrow')) return;
    if (key.startsWith('Arrow')) event.preventDefault();
    if (autopilot || locked) cancelNavigation();
    held.add(key);
    moved = true;
    requestFrame();
  });
  listen(window, 'keyup', event => {
    if (event.key==='Shift') {
      shifts.delete(event.code || 'Shift');
      requestFrame();
      return;
    }
    const key = movementKey(event);
    if (!key) return;
    held.delete(key);
    requestFrame();
  });

  if (sprintButton) listen(sprintButton,'click',()=>{
    sprintToggle=!sprintToggle;
    sprintButton.setAttribute('aria-pressed',String(sprintToggle));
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
      if (!enabled || document.hidden || (event.button !== undefined && event.button !== 0)) return;
      event.preventDefault();
      if (autopilot || locked) cancelNavigation();
      pointers.set(event.pointerId, { key: button.dataset.drive, button });
      try { button.setPointerCapture(event.pointerId); } catch { /* Global pointerup releases a lost capture. */ }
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
    clearInputs(); cancelNavigation(); cancelFrame();
  });
  listen(window, 'focus', () => {
    windowFocused = true;
    requestFrame();
  });
  listen(document, 'visibilitychange', () => {
    if (document.hidden) {
      clearInputs(); cancelNavigation(); cancelFrame();
    } else requestFrame();
  });
  listen(window, 'resize', resize, { passive: true });
  const resizeObserver = typeof ResizeObserver === 'function' ? new ResizeObserver(resize) : null;
  resizeObserver?.observe(stage);

  function resize() {
    if (destroyed) return;
    const oldWidth = width, oldHeight = height, oldHeroHeight = heroHeight;
    const stageBox = stage.getBoundingClientRect();
    const hero = stage.querySelector('#hero');
    width = Math.max(1, stage.clientWidth);
    height = Math.max(1, stage.clientHeight);
    heroHeight = hero?.offsetHeight || height;
    stageTop = stageBox.top + window.scrollY;
    robotHeight = painted.get(robot)?.height || robot.getBoundingClientRect().height || 120;
    const homeMarker = stage.querySelector('[data-rover-home]');
    const homeBox = homeMarker?.getClientRects().length ? homeMarker.getBoundingClientRect() : null;
    home = constrainedPoint(homeBox ? {
      x: homeBox.left + homeBox.width / 2 - stageBox.left + stage.scrollLeft - stage.clientLeft,
      y: homeBox.top + homeBox.height / 2 - stageBox.top + stage.scrollTop - stage.clientTop,
    } : { x: width * .5, y: heroHeight * .7 });
    // Read every folder once after layout; the animation loop performs no layout reads.
    for (const entry of entries) {
      const box = entry.art.getBoundingClientRect();
      const left = box.left - stageBox.left + stage.scrollLeft - stage.clientLeft;
      const top = box.top - stageBox.top + stage.scrollTop - stage.clientTop;
      entry.bounds = { left: left + box.width * .06, right: left + box.width * .94,
        top: top + box.height * .08, bottom: top + box.height * .96,
        centerX: left + box.width / 2, height: box.height };
    }
    if (!initialized || !moved) {
      x = home.x;
      y = home.y;
      initialized = true;
    } else if (oldWidth !== width || oldHeight !== height || oldHeroHeight !== heroHeight) {
      x = x / oldWidth * width;
      if (y < oldHeroHeight) y = y / oldHeroHeight * heroHeight;
      else y = heroHeight + (y - oldHeroHeight) / Math.max(1, oldHeight - oldHeroHeight) * (height - heroHeight);
      if (autopilot && !autopilot.entry) {
        autopilot.pan = null;
        autopilot.x = autopilot.x / oldWidth * width;
        if (autopilot.y < oldHeroHeight) autopilot.y = autopilot.y / oldHeroHeight * heroHeight;
        else autopilot.y = heroHeight + (autopilot.y - oldHeroHeight) / Math.max(1, oldHeight - oldHeroHeight) * (height - heroHeight);
      }
    }
    ({x,y}=constrainedPoint({x,y}));
    renderPosition();
    lastFrame = -1;
    renderPose(0);
    requestFrame();
  }

  function moveTo({ x: targetX, y: targetY, onArrive, speed, section } = {}) {
    if (destroyed || !Number.isFinite(targetX) || !Number.isFinite(targetY)) return false;
    clearInputs(true); cancelNavigation();
    autopilot = { ...constrainedPoint({ x: targetX, y: targetY }), onArrive, section,
      speed: Math.max(40, Number(speed) || 570), phase: 'moving' };
    moved = true;
    robot.classList.add('is-autopilot');
    requestFrame();
    return true;
  }

  function moveToFolder(id) {
    const entry = entries.find(item => item.id === id);
    if (!entry || destroyed) return false;
    if (!entry.bounds) resize();
    const target=targetForFolder(entry);
    // A deliberate folder click should not cost more time on a wider screen.
    moveTo({ ...target, speed:Math.max(600, Math.hypot(target.x-x,target.y-y)/.55) });
    autopilot.entry = entry;
    entry.element.classList.add('is-selected');
    return true;
  }

  function teleport(point) {
    if (destroyed || !Number.isFinite(point?.x) || !Number.isFinite(point?.y)) return;
    clearInputs(); cancelNavigation();
    moved = true;
    ({ x, y } = constrainedPoint(point));
    renderPosition();
    onMove({ x, y, vx: 0, vy: 0, walking: false, autopilot: false });
    requestFrame();
  }

  function getHomePosition() {
    if (!initialized && !destroyed) resize();
    return { ...home };
  }

  function start() {
    if (destroyed) return;
    enabled = true;
    resize();
  }

  function stop() {
    enabled = false;
    clearInputs(); cancelNavigation(); cancelFrame();
  }

  function reset() {
    clearInputs(); cancelNavigation(); cancelFrame();
    moved = false;
    facing = 'S';
    initialized = false;
    resize();
  }

  function destroy() {
    stop();
    destroyed = true;
    resizeObserver?.disconnect();
    for (const remove of removers) remove();
  }

  return { start, stop, resize, destroy, reset, moveTo, moveToFolder, teleport,
    requestFrame, getHomePosition, getPosition: () => ({ x, y, radius: robotHeight * .22, height: robotHeight }) };
}
