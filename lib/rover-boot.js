/** A single, asset-aware opening: build the guide, then open the workshop. */
export function createRoverBoot({ overlay, robot, sheetUrl, paintRobot, reducedMotion, onComplete }) {
  const root = document.documentElement;
  const assembly = overlay.querySelector('.boot-assembly');
  const progress = overlay.querySelector('[role="progressbar"]');
  const number = overlay.querySelector('.loader-percent span');
  const phase = overlay.querySelector('.boot-phase');
  const pieces = [
    { name: 'left-track', clip: 'inset(76% 50% 0 0)', x: -145, y: 45, r: -18, at: 8 },
    { name: 'right-track', clip: 'inset(76% 0 0 50%)', x: 145, y: 45, r: 18, at: 26 },
    { name: 'chassis', clip: 'inset(58% 0 24% 0)', x: 0, y: 100, r: 0, at: 44 },
    { name: 'head', clip: 'inset(18% 0 42% 0)', x: -60, y: -95, r: -12, at: 63 },
    { name: 'antenna', clip: 'inset(0 0 82% 0)', x: 15, y: -140, r: 12, at: 82 },
  ].map(piece => {
    const element = document.createElement('div');
    element.className = `boot-part boot-part--${piece.name}`;
    element.style.clipPath = piece.clip;
    element.style.setProperty('--from-x', `${piece.x}px`);
    element.style.setProperty('--from-y', `${piece.y}px`);
    element.style.setProperty('--from-r', `${piece.r}deg`);
    element.append(robot.querySelector('svg').cloneNode(true));
    assembly.append(element);
    return { ...piece, element };
  });
  // Every load gets the same five beats. Slow assets can hold the last few
  // percent, but the inline fallback can build immediately even while offline.
  const assemblyMs = 2100, landingMs = 720;
  overlay.style.setProperty('--landing-time', `${landingMs}ms`);
  let target = 86, value = 0, ending = false, done = false;
  let raf = 0, last = 0, finishTimer = 0;
  const lessMotion = () => Boolean(reducedMotion?.matches ?? reducedMotion);

  function resize() {
    if (done || ending) return;
    const height = Math.min(270, innerHeight * .36, innerWidth * .57);
    for (const {element} of pieces) paintRobot(element, {height, direction:'S', sheetUrl});
    assembly.style.width = `${height * 240 / 290}px`;
    assembly.style.height = `${height}px`;
  }
  function finish() {
    if (done) return;
    done = true;
    cancelAnimationFrame(raf);clearTimeout(finishTimer);
    root.classList.remove('playground-booting');
    overlay.hidden = true;
    onComplete();
  }
  function reveal() {
    if (ending || done) return;
    ending = true;
    if (lessMotion()) { finish();return; }
    // The constructed sprite moves to the live rover's actual starting position.
    const to = robot.getBoundingClientRect(), from = assembly.getBoundingClientRect();
    assembly.style.setProperty('--landing-x', `${to.left + to.width / 2 - from.left - from.width / 2}px`);
    assembly.style.setProperty('--landing-y', `${to.top + to.height / 2 - from.top - from.height / 2}px`);
    assembly.style.setProperty('--landing-scale', `${to.height / from.height}`);
    overlay.classList.add('is-opening');
    finishTimer = setTimeout(finish, landingMs + 40);
  }
  function tick(now) {
    raf = 0;
    if (done || ending) return;
    const elapsedMs = Math.min(now - (last || now), 50);
    last = now;
    value = Math.min(target, value + elapsedMs * 100 / assemblyMs);
    const amount = Math.floor(value);
    progress.setAttribute('aria-valuenow', String(amount));
    progress.firstElementChild.style.width = `${value}%`;
    number.textContent = String(amount).padStart(3,'0');
    for (const piece of pieces) piece.element.classList.toggle('is-fitted', value >= piece.at);
    phase.textContent = value < 35 ? 'Fitting the tracks' : value < 60 ? 'Building the body' : value < 83 ? 'A little personality' : value < 100 ? 'Preparing your playground' : 'Let’s make something';
    if (value >= 100) finishTimer = setTimeout(reveal, 260);
    else if (value < target) raf = requestAnimationFrame(tick);
  }
  function advance(next) {
    if (done || ending || next <= target) return;
    target = next;
    if (!raf) raf = requestAnimationFrame(tick);
  }
  root.classList.add('playground-booting');
  overlay.hidden = false;
  resize();raf = requestAnimationFrame(tick);
  return {
    setProgress(amount) { advance(86 + Math.min(100, amount) * .1); },
    complete() { advance(100); },
    skip: finish,
    resize,
    destroy() { done = true;cancelAnimationFrame(raf);clearTimeout(finishTimer);root.classList.remove('playground-booting'); },
  };
}
