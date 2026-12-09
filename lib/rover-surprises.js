const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const PALETTE = ['#8b6fe9', '#f69fbb', '#e8b849', '#5fbdab', '#75a9e2'];
const BUG = `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true" shape-rendering="crispEdges"><path d="M5 3h3v3h8V3h3v3h-2v3h3v3h3v2h-3v3h3v2h-4v3H5v-3H1v-2h3v-3H1v-2h3V9h3V6H5V3Z" fill="#23334b"/><path d="M7 8h10v3h2v8h-3v2H8v-2H5v-8h2V8Z" fill="#b39be5"/><path d="M7 8h10v3H7z" fill="#dacaf6"/><path d="M7 12h4v5H7zm6 0h4v5h-4z" fill="#fff7dc"/><path d="M9 14h2v3H9zm6 0h2v3h-2z" fill="#23334b"/><path d="M10 19h4v2h-4z" fill="#8069bc"/></svg>`;
const EGG = `<svg viewBox="0 0 20 24" fill="none" aria-hidden="true" shape-rendering="crispEdges"><path d="M8 1h4v2h3v3h2v4h2v10h-2v2H3v-2H1V10h2V6h2V3h3V1Z" fill="#34415a"/><path d="M8 3h4v2h3v5h2v9h-2v2H5v-2H3v-9h2V5h3V3Z" fill="#fff5d5"/><path d="M5 7h3v4H5zm6 6h3v3h-3zm-6 3h3v3H5z" fill="#d3bee7"/><path d="M13 6h2v4h2v9h-2v2H6v-2h7V6Z" fill="#e2d6bb"/><path d="M7 5h3v2H7v3H5V7h2V5Z" fill="#fff"/></svg>`;
const CHICK = `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true" shape-rendering="crispEdges"><path d="M9 2h6v2h4v3h2v11h-3v3H6v-3H3V7h2V4h4V2Z" fill="#34415a"/><path d="M9 4h6v2h4v11h-3v2H8v-2H5V8h2V6h2V4Z" fill="#f4cd69"/><path d="M7 8h3v4H7zm7 0h3v4h-3z" fill="#34415a"/><path d="M10 12h4v3h-4z" fill="#e69a60"/><path d="M3 18h4v-2h3v3h4v-3h3v2h4v4H3v-4Z" fill="#fff5d5"/><path d="M6 22h3v2H6zm9 0h3v2h-3z" fill="#e69a60"/></svg>`;

/** Optional tiny games and real powerups. Runs on the rover's existing animation clock. */
export function createRoverSurprises({
  stage, hero, robot, onSpeed = () => {}, onAnnounce = () => {}, onWake = () => {}, reducedMotion = false,
}) {
  let bounds = { left: 0, top: 0, width: 1, height: 1 };
  let boss = null, egg = null, destroyed = false, trailElapsed = 0;
  const powers = new Map(), particles = [];
  const lessMotion = () => typeof reducedMotion === 'function' ? reducedMotion()
    : reducedMotion && typeof reducedMotion === 'object' ? reducedMotion.matches : Boolean(reducedMotion);
  const layer = document.createElement('div');
  layer.className = 'rover-surprises';
  const hud = document.createElement('div');
  hud.className = 'rover-powerups';
  hud.setAttribute('aria-label', 'Active discoveries');
  hero.append(hud);
  stage.append(layer);

  function position(element, x, y) {
    element.style.left = `${x.toFixed(1)}px`;
    element.style.top = `${y.toFixed(1)}px`;
  }

  function groundPoint(reward = {}, inset = 86) {
    const padding = Math.min(inset, bounds.width * .26);
    const verticalPadding = Math.min(inset >= 100 ? 90 : 45, bounds.height * .5);
    const top = bounds.playfield ? bounds.top + verticalPadding : bounds.top + bounds.height * .59;
    const bottom = bounds.playfield ? bounds.top + bounds.height - verticalPadding : bounds.top + bounds.height * .82;
    return {
      x: clamp(Number.isFinite(reward.x) ? reward.x : bounds.left + bounds.width * .5, bounds.left + padding, bounds.left + bounds.width - padding),
      y: clamp(Number.isFinite(reward.y) ? reward.y - 48 : bounds.top + bounds.height * .7, top, bottom),
    };
  }

  function spark(x, y, color, size = 7, lifetime = .55, dx = 0, dy = 0) {
    if (lessMotion() || particles.length >= 32) return;
    const element = document.createElement('span');
    element.className = 'rover-prize-particle';
    element.setAttribute('aria-hidden', 'true');
    element.style.background = color;
    element.style.width = element.style.height = `${size}px`;
    position(element, x, y);
    layer.append(element);
    particles.push({ element, x, y, dx, dy, left: lifetime, lifetime });
  }

  function celebration(x, y) {
    for (let index = 0; index < 12; index++) {
      const angle = index / 12 * Math.PI * 2;
      spark(x, y, PALETTE[index % PALETTE.length], 6 + index % 3, .8, Math.cos(angle) * 85, Math.sin(angle) * 75 - 28);
    }
  }

  function endPower(type, announce = false) {
    const power = powers.get(type);
    if (!power) return;
    power.element.remove();
    powers.delete(type);
    robot.classList.remove(type === 'turbo' ? 'is-turbo' : 'is-party');
    if (type === 'turbo') onSpeed(1);
    if (announce) onAnnounce(type === 'turbo' ? 'Turbo cooled down. Back to cruising.' : 'Disco delivery complete.');
  }

  function startPower(type) {
    endPower(type);
    const seconds = type === 'turbo' ? 7 : 9;
    const element = document.createElement('div');
    element.className = `rover-powerup rover-powerup--${type}`;
    element.setAttribute('role', 'group');
    element.setAttribute('aria-label', type === 'turbo' ? 'Turbo treads powerup' : 'Disco delivery powerup');
    element.innerHTML = `<span class="powerup-symbol" aria-hidden="true">${type === 'turbo' ? '↯' : '✦'}</span><span>${type === 'turbo' ? 'Turbo treads' : 'Disco delivery'}<small>BRIEFLY EXCELLENT</small></span><span class="powerup-time" aria-hidden="true">${seconds}s</span><button type="button" class="powerup-dismiss" aria-label="End ${type === 'turbo' ? 'turbo' : 'disco'} powerup">×</button><span class="powerup-meter" aria-hidden="true"></span>`;
    element.querySelector('button').addEventListener('click', () => endPower(type));
    hud.append(element);
    powers.set(type, { element, left: seconds, seconds, label: element.querySelector('.powerup-time'), meter: element.querySelector('.powerup-meter'), displayed: seconds });
    robot.classList.add(type === 'turbo' ? 'is-turbo' : 'is-party');
    if (type === 'turbo') onSpeed(1.7);
  }

  function dismissBoss(announce = false) {
    if (!boss) return;
    boss.element.remove();
    boss = null;
    if (announce) onAnnounce('The bug has other plans. Carry on.');
  }

  function damageBoss() {
    if (!boss || boss.cooldown > 0 || boss.won) return;
    boss.hp -= 1;
    boss.cooldown = .65;
    boss.element.classList.add('is-booped');
    boss.element.style.setProperty('--bug-health', boss.hp / 3);
    boss.health.textContent = `${boss.hp} / 3`;
    boss.action.setAttribute('aria-label', `Boop the bug. ${boss.hp} of 3 health remaining`);
    celebration(boss.x, boss.y - 12);
    if (boss.hp === 0) {
      boss.won = true;
      boss.afterlife = 1.5;
      boss.element.classList.add('is-debugged');
      boss.label.textContent = 'BUG FIXED. NICE.';
      boss.action.disabled = true;
      onAnnounce('Bug fixed. Three boops, zero bugs. Nice work.');
    } else {
      onAnnounce(`${boss.hp} ${boss.hp === 1 ? 'boop' : 'boops'} to go.`);
    }
    onWake();
  }

  function spawnBoss(reward) {
    dismissBoss();
    const point = groundPoint(reward, 102);
    const element = document.createElement('div');
    element.className = 'rover-boss';
    element.style.setProperty('--bug-health', '1');
    element.innerHTML = `<div class="bug-label">A WILD BUG</div><button type="button" class="bug-body" aria-label="Boop the bug. 3 of 3 health remaining">${BUG}</button><div class="bug-health" aria-hidden="true"><span></span></div><div class="bug-directions">Bump to debug <span>3 / 3</span></div><button type="button" class="bug-dismiss">Let it go ×</button>`;
    position(element, point.x, point.y);
    layer.append(element);
    boss = { element, ...point, homeX: point.x, homeY: point.y, hp: 3, cooldown: .6, age: 0, touching: true, won: false, afterlife: 0,
      health: element.querySelector('.bug-directions span'), action: element.querySelector('.bug-body'), label: element.querySelector('.bug-label') };
    boss.action.addEventListener('click', damageBoss);
    element.querySelector('.bug-dismiss').addEventListener('click', () => dismissBoss(true));
  }

  function collectEgg() {
    if (!egg || egg.collected) return;
    egg.collected = true;
    egg.afterlife = 2.2;
    egg.element.classList.add('is-hatched');
    egg.element.querySelector('button').disabled = true;
    // Sometimes it really is just an egg. No inventory, quest, or hidden catch.
    const hatched = Math.random() > .55;
    egg.element.querySelector('.egg-art').innerHTML = hatched ? CHICK : EGG;
    egg.element.querySelector('.egg-caption').textContent = hatched ? 'Oh. Hello, little one.' : 'Yep. Just an egg.';
    onAnnounce(hatched ? 'It hatched. Hello, little one.' : 'You found an egg. That is all. It is a good egg.');
    celebration(egg.x, egg.y);
    onWake();
  }

  function spawnEgg(reward) {
    egg?.element.remove();
    const point = groundPoint(reward, 84);
    const element = document.createElement('div');
    element.className = 'rover-egg';
    element.innerHTML = `<button type="button" class="egg-art" aria-label="Collect the mysterious egg">${EGG}</button><span class="egg-caption">JUST AN EGG?</span>`;
    position(element, point.x, point.y);
    layer.append(element);
    egg = { element, ...point, collected: false, afterlife: 0, grace: .8 };
    element.querySelector('button').addEventListener('click', collectEgg);
  }

  function trigger(reward) {
    if (destroyed || !reward) return;
    if (reward.type === 'turbo' || reward.type === 'party') startPower(reward.type);
    else if (reward.type === 'boss') spawnBoss(reward);
    else if (reward.type === 'egg') spawnEgg(reward);
    onWake();
  }

  function step({ x, y, vx = 0, vy = 0, dt = 1 / 60, radius = 26 }) {
    if (destroyed) return false;
    const delta = clamp(Number.isFinite(dt) ? dt : 1 / 60, 0, .05);
    for (const [type, power] of powers) {
      power.left -= delta;
      if (power.left <= 0) { endPower(type, true); continue; }
      power.meter.style.transform = `scaleX(${power.left / power.seconds})`;
      const seconds = Math.ceil(power.left);
      if (seconds !== power.displayed) { power.label.textContent = `${seconds}s`; power.displayed = seconds; }
    }
    trailElapsed += delta;
    if (powers.size && Math.hypot(vx, vy) > 30 && trailElapsed >= .075) {
      trailElapsed = 0;
      const color = powers.has('party') ? PALETTE[Math.floor(Math.random() * PALETTE.length)] : '#f7b951';
      spark(x + (Math.random() - .5) * radius, y + radius, color, powers.has('turbo') ? 8 : 6, .55, -vx * .06, -vy * .06);
    }
    for (let index = particles.length - 1; index >= 0; index--) {
      const particle = particles[index];
      particle.left -= delta;
      if (particle.left <= 0) { particle.element.remove(); particles.splice(index, 1); continue; }
      particle.x += particle.dx * delta; particle.y += particle.dy * delta;
      position(particle.element, particle.x, particle.y);
      particle.element.style.opacity = String(particle.left / particle.lifetime);
    }
    if (egg) {
      egg.grace = Math.max(0, egg.grace - delta);
      if (!egg.collected && !egg.grace && Math.hypot(x - egg.x, y + radius * .4 - egg.y) < radius + 23) collectEgg();
      if (egg.collected) {
        egg.afterlife -= delta;
        if (egg.afterlife <= 0) { egg.element.remove(); egg = null; }
      }
    }
    if (boss) {
      boss.age += delta;
      boss.cooldown = Math.max(0, boss.cooldown - delta);
      if (!boss.cooldown) boss.element.classList.remove('is-booped');
      if (boss.won) {
        boss.afterlife -= delta;
        if (boss.afterlife <= 0) dismissBoss();
      } else if (boss.age > 35) {
        dismissBoss(true);
      } else {
        const drift = lessMotion() ? 0 : Math.min(40, bounds.width * .05);
        const edge = Math.min(90, bounds.width * .26);
        boss.x = clamp(boss.homeX + Math.sin(boss.age * 1.2) * drift, bounds.left + edge, bounds.left + bounds.width - edge);
        boss.y = boss.homeY + (lessMotion() ? 0 : Math.sin(boss.age * 2.2) * 5);
        position(boss.element, boss.x, boss.y);
        const touching = Math.hypot(x - boss.x, y + radius * .4 - boss.y) < radius + 28;
        if (touching && !boss.touching && Math.hypot(vx, vy) > 25) damageBoss();
        boss.touching = touching;
      }
    }
    return Boolean(powers.size || boss || particles.length || (egg && (egg.collected || egg.grace > 0)));
  }

  function resize() {
    if (destroyed) return;
    const stageRect = stage.getBoundingClientRect(), heroRect = hero.getBoundingClientRect();
    const playfieldRect = hero.querySelector('[data-playfield]')?.getBoundingClientRect();
    const explicitPlayfield = Boolean(playfieldRect?.width && playfieldRect?.height);
    const region = explicitPlayfield ? playfieldRect : heroRect;
    const previous = bounds;
    bounds = { left: region.left - stageRect.left, top: region.top - stageRect.top, width: region.width || 1, height: region.height || 1, playfield: explicitPlayfield };
    // Keep controls outside the decorative playfield's aria-hidden subtree,
    // but align the optional chips to its measured, empty centre-top area.
    hud.classList.toggle('is-in-playfield', explicitPlayfield);
    hud.style.setProperty('--hud-playfield-x', `${region.left - heroRect.left + region.width * .5}px`);
    hud.style.setProperty('--hud-playfield-y', `${region.top - heroRect.top}px`);
    for (const item of [boss, egg]) {
      if (!item) continue;
      const point = groundPoint({ x: bounds.left + (item.x - previous.left) / previous.width * bounds.width, y: bounds.top + (item.y - previous.top) / previous.height * bounds.height + 48 }, item === boss ? 102 : 84);
      Object.assign(item, point, { homeX: point.x, homeY: point.y });
      position(item.element, point.x, point.y);
    }
  }

  function reset() {
    for (const type of [...powers.keys()]) endPower(type);
    dismissBoss();
    egg?.element.remove(); egg = null;
    for (const particle of particles) particle.element.remove();
    particles.length = 0;
    trailElapsed = 0;
  }

  function destroy() { reset(); destroyed = true; layer.remove(); hud.remove(); }
  resize();
  return { trigger, step, resize, reset, destroy };
}
