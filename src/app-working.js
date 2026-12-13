'use strict';

// Track overlapping tasks so the status stays visible until all work finishes.
const appWork = (() => {
  const overlay = document.getElementById('appWorking'),
    card = overlay.querySelector('.app-working-card'),
    message = document.getElementById('appWorkingMessage'),
    active = new Map(),
    observer = new ResizeObserver(positionCard);
  let anchor = null, observed = null;

  function positionCard() {
    const target = (typeof anchor === 'function' ? anchor() : anchor) ?? null;
    if (target !== observed) {
      if (observed) observer.unobserve(observed);
      if (target) observer.observe(target);
      observed = target;
    }

    const rect = target?.getBoundingClientRect(), width = target ? overlay.clientWidth : 0,
      height = target ? overlay.clientHeight : 0,
      visible = rect?.width > 0 && rect.height > 0 && rect.right > 0 && rect.bottom > 0 &&
        rect.left < width && rect.top < height;
    if (!visible) {
      Object.assign(card.style, { position: '', left: '', top: '', translate: '' });
      return;
    }

    const inside = (center, viewport, size) => {
      const margin = Math.min(size / 2 + 12, viewport / 2);
      return Math.min(viewport - margin, Math.max(margin, center));
    };
    card.style.position = 'absolute';
    card.style.translate = '-50% -50%';
    card.style.left = `${inside(rect.left + rect.width / 2, width, card.offsetWidth)}px`;
    card.style.top = `${inside(rect.top + rect.height / 2, height, card.offsetHeight)}px`;
  }

  // Scrolling can move the paper without resizing it, including inside a document set.
  const repositionIfAnchored = () => { if (anchor) positionCard(); };
  window.addEventListener('resize', repositionIfAnchored);
  window.addEventListener('scroll', repositionIfAnchored, true);

  function paintStatus() {
    overlay.hidden = !active.size;
    const {label = '', target = null} = [...active.values()].at(-1) ?? {};
    if (message.textContent !== label) message.textContent = label;
    anchor = target;
    positionCard();
  }

  // The caller gets a callback that removes only its own task from the status.
  function begin(label, target) {
    const id = Symbol();
    active.set(id, { label, target });
    paintStatus();
    return () => {
      active.delete(id);
      paintStatus();
    };
  }

  async function run(label, work, target) {
    const finish = begin(label, target);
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
