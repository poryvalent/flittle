// Chart tooltips. The charts and all figures are already in the page without this file.
const tip = document.querySelector('.tip');
for (const hit of document.querySelectorAll('.hit')) {
  const cross = hit.ownerSVGElement.querySelector('.cross');
  const show = e => {
    const [head, ...rows] = hit.dataset.tip.split('|');
    tip.replaceChildren(Object.assign(document.createElement('b'), { textContent: head }),
      ...rows.map(t => Object.assign(document.createElement('span'), { textContent: t })));
    tip.hidden = false;
    tip.style.left = Math.max(8, Math.min(e.clientX + 14, innerWidth - tip.offsetWidth - 8)) + 'px';
    tip.style.top = Math.max(8, e.clientY - tip.offsetHeight - 14) + 'px';
    if (cross) { cross.setAttribute('x1', hit.dataset.x); cross.setAttribute('x2', hit.dataset.x); cross.setAttribute('visibility', 'visible'); }
  };
  hit.addEventListener('pointermove', show);
  hit.addEventListener('pointerdown', show);
  hit.addEventListener('pointerleave', () => { tip.hidden = true; cross?.setAttribute('visibility', 'hidden'); });
}
