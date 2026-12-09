// The shadows and click target stay put while the individual blocks rise.
export function animateCatalogue(sign, reduced) {
  const blocks = [...sign.querySelectorAll('.catalogue-block')];
  if (!blocks.length || !blocks[0].animate || !window.IntersectionObserver) return;
  const active = new Map();
  let visible = false, timer = 0, previous;

  function lift() {
    const choices = blocks.filter(block => block !== previous && !active.has(block));
    if (choices.length) {
      const block = choices[Math.floor(Math.random() * choices.length)];
      const raised = 'translateY(-' + (9 + Math.random() * 12) + 'px)';
      const animation = block.animate([
        { transform:'translateY(0)', easing:'cubic-bezier(.2,.8,.3,1)' },
        { transform:raised, offset:.38 },
        { transform:raised, offset:.53, easing:'cubic-bezier(.5,0,.45,1)' },
        { transform:'translateY(0)' },
      ], { duration:1050 + Math.random() * 450 });
      previous = block;
      active.set(block, animation);
      animation.onfinish = () => active.delete(block);
    }
    timer = setTimeout(lift, 480 + Math.random() * 620);
  }

  function sync() {
    if (visible && !document.hidden && !reduced.matches) {
      if (!timer) lift();
      return;
    }
    clearTimeout(timer);
    timer = 0;
    for (const animation of active.values()) animation.cancel();
    active.clear();
  }

  new IntersectionObserver(entries => {
    visible = entries[entries.length - 1].isIntersecting;
    sync();
  }).observe(sign);
  reduced.addEventListener('change', sync);
  document.addEventListener('visibilitychange', sync);
}
