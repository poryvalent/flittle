const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const finite = (value, fallback) => Number.isFinite(Number(value)) ? Number(value) : fallback;

const REWARDS = [
  { type: 'turbo', title: 'Turbo treads', text: 'Turbo treads. Seven seconds of extra zoom.', symbol: '↯' },
  { type: 'party', title: 'Disco delivery', text: 'Disco delivery. Take a little colour for a spin.', symbol: '✦' },
  { type: 'egg', title: 'Just an egg', text: 'Just an egg. Probably. Drive over and find out.', symbol: '◒' },
  { type: 'boss', title: 'A wild bug appeared', text: 'A wild bug appeared. Bump it three times to debug.', symbol: '!' },
];

function shuffledRewards() {
  const bag = REWARDS.slice();
  for (let index = bag.length - 1; index > 0; index--) {
    const next = Math.floor(Math.random() * (index + 1));
    [bag[index], bag[next]] = [bag[next], bag[index]];
  }
  return bag;
}

/** Small, kickable objects sharing the rover's stage coordinates and animation clock. */
export function createRoverProps({ stage, hero, elements = [], onDiscover = () => {}, reducedMotion = false }) {
  const defaultPositions = [[.16, .63], [.30, .83], [.72, .77], [.86, .57], [.60, .86]];
  const crates = elements.map((element, index) => ({
    element,
    homeX: finite(element.dataset.x, defaultPositions[index % defaultPositions.length][0]),
    homeY: finite(element.dataset.y, defaultPositions[index % defaultPositions.length][1]),
    x: 0, y: 0, vx: 0, vy: 0, angle: 0, spin: 0,
    halfW: 30, halfH: 30, hits: 0, impact: 0, touching: false, separated: 1, cooldown: 0,
  }));
  const sparks = new Map();
  let bounds = { left: 0, top: 0, width: 1, height: 1 };
  let heroOrigin = { left: 0, top: 0 };
  let initialized = false;
  let destroyed = false;
  let openedCount = 0;
  let rewardBag = shuffledRewards();

  const lessMotion = () => typeof reducedMotion === 'function' ? reducedMotion()
    : reducedMotion && typeof reducedMotion === 'object' ? reducedMotion.matches : Boolean(reducedMotion);

  function limits(crate) {
    const padding = Math.max(14, Math.min(32, bounds.width * .03));
    const left = bounds.left + padding + crate.halfW;
    const right = Math.max(left, bounds.left + bounds.width - padding - crate.halfW);
    if (bounds.playfield) {
      const top = bounds.top + padding + crate.halfH;
      const bottom = Math.max(top, bounds.top + bounds.height - padding - crate.halfH);
      return { left, right, top, bottom };
    }
    const defaultTop = bounds.top + bounds.height * .48 + crate.halfH;
    const bottom = Math.max(defaultTop, bounds.top + bounds.height * .90 - crate.halfH);
    // Keep launched boxes below the introduction. Measure this once in resize,
    // rather than reading layout during collisions or animation frames.
    const top = Math.min(bottom, Math.max(defaultTop, (bounds.copyBottom || 0) + crate.halfH + 12));
    return { left, right, top, bottom };
  }

  function render(crate) {
    // Physics and rewards use stage coordinates; each crate remains a child of
    // the hero, so only its CSS position needs the hero's origin removed.
    crate.element.style.left = `${(crate.x - heroOrigin.left).toFixed(2)}px`;
    crate.element.style.top = `${(crate.y - heroOrigin.top).toFixed(2)}px`;
    crate.element.style.rotate = `${crate.angle.toFixed(2)}deg`;
    crate.element.style.setProperty('--impact', crate.impact.toFixed(3));
  }

  function contain(crate, bounce = true) {
    const edge = limits(crate);
    if (crate.x < edge.left || crate.x > edge.right) {
      crate.x = clamp(crate.x, edge.left, edge.right);
      if (bounce) crate.vx *= -.42;
    }
    if (crate.y < edge.top || crate.y > edge.bottom) {
      crate.y = clamp(crate.y, edge.top, edge.bottom);
      if (bounce) crate.vy *= -.42;
    }
  }

  function removeSpark(spark) {
    const timer = sparks.get(spark);
    if (timer !== undefined) window.clearTimeout(timer);
    sparks.delete(spark);
    spark.remove();
  }

  function burst(crate, opened) {
    if (lessMotion()) return;
    const count = opened ? 9 : 4;
    for (let index = 0; index < count; index++) {
      const spark = document.createElement('span');
      const angle = index / count * Math.PI * 2 + Math.random() * .3;
      const distance = opened ? 45 + Math.random() * 40 : 24 + Math.random() * 25;
      spark.className = `crate-spark${opened ? ' is-discovery' : ''}`;
      spark.setAttribute('aria-hidden', 'true');
      spark.style.left = `${crate.x}px`;
      spark.style.top = `${crate.y}px`;
      spark.style.setProperty('--dx', `${Math.cos(angle) * distance}px`);
      spark.style.setProperty('--dy', `${Math.sin(angle) * distance}px`);
      spark.style.setProperty('--spark-delay', `${index * 12}ms`);
      stage.append(spark);
      spark.addEventListener('animationend', () => removeSpark(spark), { once: true });
      sparks.set(spark, window.setTimeout(() => removeSpark(spark), 1100));
    }
  }

  function bump(crate, strength) {
    crate.cooldown = .32;
    crate.hits += 1;
    crate.impact = clamp(strength / 180, .4, 1);
    crate.element.dataset.hits = String(crate.hits);
    const opened = crate.hits === 3;
    if (opened) {
      crate.element.classList.add('is-opened');
      if (!rewardBag.length) rewardBag = shuffledRewards();
      const reward = { ...rewardBag.pop(), x: crate.x, y: crate.y };
      crate.element.dataset.reward = reward.type;
      const prize = crate.element.querySelector('.crate-prize');
      if (prize) prize.textContent = reward.symbol;
      openedCount += 1;
      // Third argument extends the original text/count callback without breaking it.
      onDiscover(reward.text, openedCount, reward);
    }
    burst(crate, opened);
  }

  function resize() {
    if (destroyed) return;
    const stageRect = stage.getBoundingClientRect();
    const heroRect = hero.getBoundingClientRect();
    const playfieldRect = hero.querySelector('[data-playfield]')?.getBoundingClientRect();
    const explicitPlayfield = Boolean(playfieldRect?.width && playfieldRect?.height);
    const region = explicitPlayfield ? playfieldRect : heroRect;
    const copyRect = !explicitPlayfield && hero.querySelector('.hero-copy')?.getBoundingClientRect();
    const previous = bounds;
    heroOrigin = { left: heroRect.left - stageRect.left, top: heroRect.top - stageRect.top };
    bounds = {
      left: region.left - stageRect.left,
      top: region.top - stageRect.top,
      width: region.width || stage.clientWidth || 1,
      height: region.height || hero.clientHeight || 1,
      playfield: explicitPlayfield,
      copyBottom: copyRect ? copyRect.bottom - stageRect.top : 0,
    };
    for (const crate of crates) {
      crate.halfW = (crate.element.offsetWidth || 60) / 2;
      crate.halfH = (crate.element.offsetHeight || 60) / 2;
      const normalizedX = initialized ? (crate.x - previous.left) / previous.width : crate.homeX;
      const normalizedY = initialized ? (crate.y - previous.top) / previous.height : crate.homeY;
      crate.x = bounds.left + normalizedX * bounds.width;
      crate.y = bounds.top + normalizedY * bounds.height;
      contain(crate, false);
      render(crate);
    }
    initialized = true;
  }

  /** Return true while a crate is moving, so the caller can keep its RAF alive. */
  function step({ x, y, vx = 0, vy = 0, dt = 1 / 60, radius = 26 }) {
    if (destroyed || !Number.isFinite(x) || !Number.isFinite(y)) return false;
    const delta = clamp(finite(dt, 1 / 60), 0, .04);
    const robotRadius = clamp(finite(radius, 26), 8, 80);
    const robotY = y + robotRadius * .45;
    const robotSpeed = Math.hypot(vx, vy);
    let active = false;

    for (const crate of crates) {
      crate.cooldown = Math.max(0, crate.cooldown - delta);
      crate.impact = Math.max(0, crate.impact - delta * 3.5);
      crate.x += crate.vx * delta;
      crate.y += crate.vy * delta;
      crate.angle += crate.spin * delta;

      // Collide with the box footprint, rather than its larger visual shadow.
      const closestX = clamp(x, crate.x - crate.halfW * .88, crate.x + crate.halfW * .88);
      const closestY = clamp(robotY, crate.y - crate.halfH * .70, crate.y + crate.halfH * .70);
      let dx = closestX - x;
      let dy = closestY - robotY;
      let distance = Math.hypot(dx, dy);
      const touching = distance < robotRadius;
      if (touching) {
        if (distance < .001) {
          dx = crate.x - x || vx || 1;
          dy = crate.y - robotY || vy || 0;
          distance = Math.hypot(dx, dy);
        }
        const nx = dx / distance;
        const ny = dy / distance;
        const approach = (vx - crate.vx) * nx + (vy - crate.vy) * ny;
        const actualBump = (!crate.touching && crate.separated > .075 && crate.cooldown === 0 && approach > 25);
        // A resting rover never launches an overlapping crate on first render.
        if (robotSpeed > 4 || Math.hypot(crate.vx, crate.vy) > 4) {
          const penetration = Math.max(0, robotRadius - Math.hypot(closestX - x, closestY - robotY));
          crate.x += nx * Math.min(penetration * .8, 12);
          crate.y += ny * Math.min(penetration * .8, 12);
          if (approach > 0) {
            const impulse = Math.min(500, approach * (actualBump ? 1.20 : .72));
            crate.vx = clamp(crate.vx + nx * impulse, -650, 650);
            crate.vy = clamp(crate.vy + ny * impulse, -650, 650);
            const torque = (nx * (robotY - crate.y) - ny * (x - crate.x)) / Math.max(20, crate.halfW);
            crate.spin = clamp(crate.spin + torque * impulse * .50, -200, 200);
          }
        }
        if (actualBump) bump(crate, approach);
        crate.separated = 0;
      } else {
        crate.separated += delta;
      }
      crate.touching = touching;
    }

    // Crates can nudge one another without triggering discoveries by themselves.
    for (let i = 0; i < crates.length; i++) {
      for (let j = i + 1; j < crates.length; j++) {
        const a = crates[i];
        const b = crates[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const overlapX = (a.halfW + b.halfW) * .88 - Math.abs(dx);
        const overlapY = (a.halfH + b.halfH) * .72 - Math.abs(dy);
        if (overlapX <= 0 || overlapY <= 0) continue;
        const horizontal = overlapX < overlapY;
        const nx = horizontal ? Math.sign(dx) || 1 : 0;
        const ny = horizontal ? 0 : Math.sign(dy) || 1;
        const push = (horizontal ? overlapX : overlapY) * .5;
        a.x -= nx * push; a.y -= ny * push;
        b.x += nx * push; b.y += ny * push;
        const approach = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
        if (approach > 0) {
          const impulse = approach * .68;
          a.vx -= nx * impulse; a.vy -= ny * impulse;
          b.vx += nx * impulse; b.vy += ny * impulse;
          a.spin -= impulse * .07; b.spin += impulse * .07;
        }
      }
    }

    const drag = Math.exp(-4.1 * delta);
    const spinDrag = Math.exp(-5.8 * delta);
    for (const crate of crates) {
      contain(crate);
      crate.vx *= drag;
      crate.vy *= drag;
      crate.spin *= spinDrag;
      if (Math.abs(crate.vx) < 1.5) crate.vx = 0;
      if (Math.abs(crate.vy) < 1.5) crate.vy = 0;
      if (Math.abs(crate.spin) < .8) crate.spin = 0;
      if (crate.vx || crate.vy || crate.spin || crate.impact > 0) active = true;
      render(crate);
    }
    return active;
  }

  function reset() {
    if (destroyed) return;
    for (const spark of [...sparks.keys()]) removeSpark(spark);
    openedCount = 0;
    rewardBag = shuffledRewards();
    initialized = false;
    for (const crate of crates) {
      Object.assign(crate, { vx: 0, vy: 0, angle: 0, spin: 0, hits: 0, impact: 0, touching: false, separated: 1, cooldown: 0 });
      crate.element.classList.remove('is-opened');
      crate.element.dataset.hits = '0';
      delete crate.element.dataset.reward;
    }
    resize();
  }

  function destroy() {
    destroyed = true;
    for (const spark of [...sparks.keys()]) removeSpark(spark);
  }

  resize();
  return { resize, step, reset, destroy };
}
