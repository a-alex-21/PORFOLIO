(() => {
  if (window !== window.top) return;
  const routes = ['/home/', '/FG/', '/KONICA/'];
  const index = routes.indexOf(location.pathname);
  if (index < 0) return;
  const phone = matchMedia('(hover: none) and (pointer: coarse) and (max-width: 600px), (hover: none) and (pointer: coarse) and (orientation: landscape) and (max-height: 600px)');
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const root = document.documentElement;
  let start;
  let frame;
  let direction;
  let distance;
  let settling = false;
  let committed = false;
  let suppressClick = false;
  let timer;

  function reset() {
    clearTimeout(timer);
    root.classList.remove('page-dragging', 'page-settling');
    root.style.removeProperty('--page-offset');
    frame?.remove();
    frame = null;
    start = null;
    settling = false;
    committed = false;
  }

  function position(offset) {
    distance = offset;
    root.style.setProperty('--page-offset', offset + 'px');
    frame.style.translate = (direction * root.clientWidth + offset) + 'px 0';
  }

  function finish(advance) {
    start = null;
    if (!frame) return;
    settling = true;
    root.classList.add('page-settling');
    position(advance ? -direction * root.clientWidth : 0);
    timer = setTimeout(() => {
      if (advance) {
        committed = true;
        location.assign(routes[index + direction]);
      } else {
        reset();
      }
    }, reducedMotion.matches ? 0 : 240);
  }

  window.addEventListener('pointerdown', event => {
    if (!event.isPrimary) {
      if (start) finish(false);
      return;
    }
    if (settling) return;
    suppressClick = false;
    if (!phone.matches || event.pointerType !== 'touch' || document.querySelector('dialog[open]') ||
        (window.visualViewport?.scale ?? 1) !== 1) return;
    start = { id: event.pointerId, x: event.clientX, y: event.clientY, time: event.timeStamp };
  }, { passive: true });

  window.addEventListener('pointermove', event => {
    if (!start || event.pointerId !== start.id) return;
    const dx = event.clientX - start.x;
    if (!frame) {
      const dy = event.clientY - start.y;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 10) return;
      direction = dx < 0 ? 1 : -1;
      if (Math.abs(dx) < 1.4 * Math.abs(dy) || !routes[index + direction]) {
        start = null;
        return;
      }
      suppressClick = true;
      frame = document.createElement('iframe');
      frame.className = 'swipe-destination';
      frame.title = 'Destination preview';
      frame.tabIndex = -1;
      frame.inert = true;
      frame.setAttribute('aria-hidden', 'true');
      frame.src = routes[index + direction];
      document.body.append(frame);
      root.classList.add('page-dragging');
    }
    position(-direction * Math.min(root.clientWidth, Math.max(0, -direction * dx)));
  }, { passive: true });

  window.addEventListener('pointerup', event => {
    if (!start || start.id !== event.pointerId) return;
    const travel = Math.abs(distance);
    const flick = travel > 44 && travel / Math.max(1, event.timeStamp - start.time) > 0.45;
    finish(!!frame && (travel > root.clientWidth * 0.24 || flick));
  });
  window.addEventListener('pointercancel', event => {
    if (start?.id === event.pointerId) finish(false);
  });
  window.addEventListener('click', event => {
    if (!suppressClick || !event.detail) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  }, true);
  window.addEventListener('pageswap', event => {
    if (committed) event.viewTransition?.skipTransition();
  });
  window.addEventListener('pagehide', reset);
  window.addEventListener('pageshow', reset);
  phone.addEventListener('change', reset);
})();
