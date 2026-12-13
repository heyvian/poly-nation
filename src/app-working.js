'use strict';

// Track overlapping tasks so the status stays visible until all work finishes.
const appWork = (() => {
  const overlay = document.getElementById('appWorking'),
    card = overlay.querySelector('.app-working-card'),
    message = document.getElementById('appWorkingMessage'),
    active = new Map();
  let anchor = null;
  const resize = new ResizeObserver(placeCard);

  function placeCard() {
    const box = anchor?.getBoundingClientRect();
    const positioned = Boolean(box?.width && box?.height);
    overlay.classList.toggle('app-working--anchored', positioned);
    if (!positioned) return;
    const insetX = card.offsetWidth / 2 + 12, insetY = card.offsetHeight / 2 + 12;
    const within = (centre, inset, span) => span < 2 * inset ? span / 2 : Math.min(Math.max(centre, inset), span - inset);
    card.style.left = `${within(box.left + box.width / 2, insetX, overlay.clientWidth)}px`;
    card.style.top = `${within(box.top + box.height / 2, insetY, overlay.clientHeight)}px`;
  }

  window.addEventListener('resize', placeCard);
  window.addEventListener('scroll', placeCard, { capture: true, passive: true });

  function paintStatus() {
    overlay.hidden = !active.size;
    const { label = '', target = null } = [...active.values()].at(-1) ?? {};
    if (message.textContent !== label) message.textContent = label;
    if (anchor !== target) {
      resize.disconnect();
      anchor = target;
      if (anchor) {
        resize.observe(anchor);
        if (anchor.parentElement) resize.observe(anchor.parentElement);
      }
    }
    placeCard();
  }

  // The caller gets a callback that removes only its own task from the status.
  function begin(label, target = null) {
    const id = Symbol();
    active.set(id, { label, target });
    paintStatus();
    return () => {
      active.delete(id);
      paintStatus();
    };
  }

  async function run(label, work) {
    const finish = begin(label);
    try {
      // Let the browser paint the status before work occupies the main thread.
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      return await work();
    } finally {
      finish();
    }
  }

  return { begin, run };
})();
