// The product catalogue's motion. Each product row already gets `is-in` from the reveal observer
// (lib/reveal.js); this tags the row's parts so they join that cascade, then adds the pieces the
// cascade can't do: a slow parallax pan inside each demo still while the page scrolls, and a tilt
// toward the pointer, with a glare, on hover.

// Cascade timing, ms: the still opens first, then the copy follows.
const COPY_START = 260;
const STEP_COPY = 90;
const STEP_CHIP = 60;
// Pan inside the still, as a share of its height, over one pass through the window.
const PAN = 0.05;
// Most the frame tilts toward the pointer, degrees.
const TILT = 5;

export function initCatalogueMotion() {
  const rows = [...document.querySelectorAll('.catalogue__list > li')];
  if (!rows.length) return;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

  for (const row of rows) {
    const copy = row.querySelector('.product__copy');
    let d = COPY_START;
    for (const el of copy.querySelectorAll('.product__name, .product__line, .product__text, .chip, .product__cta')) {
      el.classList.add('rv');
      const chip = el.classList.contains('chip');
      if (chip) el.classList.add('rv--chip');
      el.style.setProperty('--d', String(d));
      d += chip ? STEP_CHIP : STEP_COPY;
    }
    // the still must be decoded before its row opens, or the wipe reveals an empty frame
    const img = row.querySelector('.product__shot img');
    img.loading = 'eager';
    const glare = document.createElement('i');
    glare.className = 'product__glare';
    glare.setAttribute('aria-hidden', 'true');
    row.querySelector('.product__shot').append(glare);
  }
  // the no-lock-in points rise in one after another, after the heading
  let d = 420;
  for (const el of document.querySelectorAll('.own__item, .own__note')) {
    el.classList.add('rv');
    el.style.setProperty('--d', String(d));
    d += 140;
  }
  if (still) return;

  // ---- parallax pan inside each still ----
  const imgs = rows.map((row) => row.querySelector('.product__shot img'));
  let queued = false;
  function pan() {
    queued = false;
    const vh = window.innerHeight;
    for (const img of imgs) {
      const r = img.parentElement.getBoundingClientRect();
      if (r.bottom < -vh || r.top > 2 * vh) continue;
      // -1 when the still enters at the bottom, +1 when it leaves at the top
      const p = Math.max(-1, Math.min(1, ((r.top + r.height / 2) - vh / 2) / (vh / 2 + r.height / 2)));
      img.style.setProperty('--pan', `${(p * PAN * 50).toFixed(3)}%`);
    }
  }
  window.addEventListener('scroll', () => { if (!queued) { queued = true; requestAnimationFrame(pan); } }, { passive: true });
  window.addEventListener('resize', pan);
  pan();

  // ---- tilt toward the pointer ----
  if (!matchMedia('(hover: hover) and (pointer: fine)').matches) return;
  for (const row of rows) {
    const shot = row.querySelector('.product__shot');
    const link = row.querySelector('.product');
    link.addEventListener('pointermove', (e) => {
      if (!row.classList.contains('is-in')) return;
      const r = shot.getBoundingClientRect();
      const x = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
      const y = Math.max(0, Math.min(1, (e.clientY - r.top) / r.height));
      shot.classList.add('is-tilting');
      shot.style.setProperty('--ry', `${((x - 0.5) * 2 * TILT).toFixed(2)}deg`);
      shot.style.setProperty('--rx', `${((0.5 - y) * 2 * TILT).toFixed(2)}deg`);
      shot.style.setProperty('--gx', `${(x * 100).toFixed(1)}%`);
      shot.style.setProperty('--gy', `${(y * 100).toFixed(1)}%`);
    });
    link.addEventListener('pointerleave', () => {
      shot.classList.remove('is-tilting');
      for (const p of ['--rx', '--ry', '--gx', '--gy']) shot.style.removeProperty(p);
    });
  }
}
