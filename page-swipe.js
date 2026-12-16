(() => {
  if (window !== window.top) {
    if (window.name === 'album-swipe-preview') {
      document.documentElement.classList.add('swipe-preview');
      window.frameElement?.classList.add('preview-ready');
    }
    return;
  }
  const routes = ['/home/', '/FG/', '/KONICA/'];
  const index = routes.indexOf(location.pathname);
  if (index < 0) return;
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const root = document.documentElement;
  const menu = document.querySelector('.camera-nav');
  const cameraLabel = document.querySelector('.camera-label');
  let underlineFrom;
  let underlineTo;

  function underlineBounds(page, adjacent) {
    const link = menu.children[(page || adjacent) - 1];
    const bounds = link.getBoundingClientRect();
    const left = bounds.left - menu.getBoundingClientRect().left;
    return page ? { left, width: bounds.width } : { left: left + bounds.width / 2, width: 0 };
  }

  let start;
  let frame;
  let direction;
  let destination;
  let distance;
  let settling = false;
  let committed = false;
  let suppressClick = false;
  let timer;
  let wheelTimer;

  function reset() {
    clearTimeout(timer);
    clearTimeout(wheelTimer);
    suppressClick = false;
    root.classList.remove('page-dragging', 'page-settling');
    root.style.removeProperty('--page-offset');
    cameraLabel.removeAttribute('style');
    frame?.remove();
    frame = null;
    start = null;
    settling = false;
    committed = false;
  }

  function position(offset) {
    distance = offset;
    root.style.setProperty('--page-offset', offset + 'px');
    const progress = Math.abs(offset) / root.clientWidth;
    if (!reducedMotion.matches) {
      const widthFrom = cameraLabel.firstElementChild.textContent.length;
      const widthTo = cameraLabel.lastElementChild.textContent.length;
      cameraLabel.style.width = (widthFrom + (widthTo - widthFrom) * progress) + 'ch';
      cameraLabel.style.setProperty('--morph', progress);
    }
    const left = underlineFrom.left + (underlineTo.left - underlineFrom.left) * progress;
    const width = underlineFrom.width + (underlineTo.width - underlineFrom.width) * progress;
    menu.style.setProperty('--line-x', left + 'px');
    menu.style.setProperty('--line-width', width + 'px');
    frame.style.translate = (direction * root.clientWidth + offset) + 'px 0';
  }

  function begin(step) {
    direction = step;
    frame = document.createElement('iframe');
    destination = (index + direction + routes.length) % routes.length;
    cameraLabel.lastElementChild.textContent = destination ? menu.children[destination - 1].textContent + ' ' : '';
    underlineFrom = underlineBounds(index, destination);
    underlineTo = underlineBounds(destination, index);
    frame.name = 'album-swipe-preview';
    frame.className = 'swipe-destination';
    frame.title = 'Destination preview';
    frame.tabIndex = -1;
    frame.inert = true;
    frame.setAttribute('aria-hidden', 'true');
    frame.src = routes[destination];
    document.body.append(frame);
    root.classList.add('page-dragging');
    position(0);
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
        location.assign(routes[destination]);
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
    if (event.button !== 0 || frame || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey ||
        document.querySelector('dialog[open]') ||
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
      if (Math.abs(dx) < 1.4 * Math.abs(dy)) {
        start = null;
        return;
      }
      suppressClick = true;
      begin(direction);
      root.setPointerCapture(event.pointerId);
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
  window.addEventListener('resize', reset);
  window.addEventListener('dragstart', event => {
    if (start && event.target.closest('img, a')) event.preventDefault();
  });

  window.addEventListener('wheel', event => {
    if (event.ctrlKey || event.metaKey || start || document.querySelector('dialog[open]') ||
        (window.visualViewport?.scale ?? 1) !== 1) return;
    if (!event.deltaX || Math.abs(event.deltaX) < 1.5 * Math.abs(event.deltaY)) return;
    if (event.cancelable) event.preventDefault();
    if (settling) return;
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? root.clientWidth : 1;
    const dx = event.deltaX * unit;
    if (!frame) begin(Math.sign(dx));
    position(-direction * Math.min(root.clientWidth, Math.max(0, -direction * (distance - dx))));
    clearTimeout(wheelTimer);
    wheelTimer = setTimeout(() => finish(Math.abs(distance) >= Math.min(140, root.clientWidth * 0.24)), 115);
  }, { passive: false });

  // Give desktop menu clicks the same transition as a completed drag.
  document.addEventListener('click', event => {
    const link = event.target.closest('.camera-nav a, .site-name a');
    if (!link || !matchMedia('(hover: hover) and (pointer: fine)').matches ||
        event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const next = routes.indexOf(link.pathname);
    if (next < 0 || next === index || link.hash) return;
    event.preventDefault();
    if (frame) return;
    begin(next === (index + 1) % routes.length ? 1 : -1);
    frame.getBoundingClientRect();
    finish(true);
  });
})();
