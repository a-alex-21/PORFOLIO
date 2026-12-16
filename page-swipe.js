import { mountHome } from './gallery.js?v=panels-1';
import { layoutAlbum, mountAlbum } from './album.js?v=panels-1';

(() => {
  const routes = ['/home/', '/FG/', '/KONICA/'];
  const legacy = location.pathname.match(/^\/(?:albums\/(FG|KONICA)\.html|(FG|KONICA)\/index\.html)$/);
  if (legacy || ['/', '/index.html', '/home/index.html'].includes(location.pathname)) {
    const route = legacy ? '/' + (legacy[1] || legacy[2]) + '/' : routes[0];
    history.replaceState(history.state, '', route + location.search + location.hash);
  }
  let index = routes.indexOf(location.pathname);
  if (index < 0) return;
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const root = document.documentElement;
  const menu = document.querySelector('.camera-nav');
  const cameraLabel = document.querySelector('.camera-label');
  const header = document.querySelector('header');
  const pages = new Map();
  const metadata = 'title, link[rel="canonical"], meta[name="description"], meta[property^="og:"], script[type="application/ld+json"]';
  let lifecycle = new AbortController();
  let active;
  let revision = 0;

  function collect(source) {
    const panel = document.createElement('div');
    panel.className = 'gallery-panel';
    const main = source.querySelector('main');
    if (!main) throw new Error('Missing gallery');
    const nav = source.querySelector('.album-nav');
    if (nav) panel.append(nav);
    panel.append(main, source.querySelector('footer'));
    return { panel, meta: [...source.querySelectorAll(metadata)].map(node => node.cloneNode(true)) };
  }

  function mount() {
    if (index === 0) mountHome(lifecycle.signal);
    else mountAlbum(lifecycle.signal);
  }

  active = collect(document);
  document.body.append(active.panel);
  pages.set(index, Promise.resolve(active));
  mount();

  function load(page) {
    if (!pages.has(page)) {
      const request = fetch(routes[page]).then(async response => {
        if (!response.ok) throw new Error('Gallery request failed');
        const template = document.createElement('template');
        template.innerHTML = await response.text();
        const result = collect(template.content);
        const board = result.panel.querySelector('.album-board');
        if (board) {
          layoutAlbum(board);
          result.width = innerWidth;
        }
        return result;
      }).catch(error => {
        pages.delete(page);
        throw error;
      });
      pages.set(page, request);
    }
    return pages.get(page);
  }

  function prepare(event) {
    const link = event.target.closest('.camera-nav a, .site-name a');
    if (!link || navigator.connection?.saveData) return;
    const page = routes.indexOf(link.pathname);
    if (page < 0 || page === index) return;
    load(page).then(gallery => {
      if (gallery.warmed || gallery === active) return;
      gallery.warmed = true;
      const firstRow = gallery.panel.querySelector('.album-row') || gallery.panel.querySelector('.photo');
      for (const img of firstRow.querySelectorAll('img')) {
        const preview = new Image();
        preview.fetchPriority = 'low';
        preview.sizes = img.sizes;
        preview.srcset = img.srcset;
        preview.src = img.src;
        preview.decode().catch(() => {});
      }
    }).catch(() => {});
  }
  header.addEventListener('pointerover', prepare);
  header.addEventListener('focusin', prepare);

  function activate(page, gallery, push, scrollTop) {
    lifecycle.abort();
    lifecycle = new AbortController();
    if (push) {
      history.replaceState({ ...history.state, galleryY: scrollY }, '');
      history.pushState({ galleryY: 0 }, '', routes[page]);
    }
    active.panel.remove();
    active = gallery;
    index = page;
    document.body.append(active.panel);
    document.body.classList.toggle('album-page', page !== 0);
    document.body.id = page ? '' : 'top';
    header.className = page ? 'album-header' : 'home-header';
    header.querySelector('.album-details').replaceChildren();
    header.querySelector('.site-name a').setAttribute('href', page ? '../home/' : '#top');
    cameraLabel.firstElementChild.textContent = page ? menu.children[page - 1].textContent + ' ' : '';
    [...menu.children].forEach((link, i) => {
      if (i + 1 === page) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });
    document.head.querySelectorAll(metadata).forEach(node => node.remove());
    document.head.append(...gallery.meta.map(node => node.cloneNode(true)));
    reset();
    window.scrollTo(0, scrollTop);
    if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
    mount();
  }
  let underlineFrom;
  let underlineTo;

  function underlineBounds(page, adjacent) {
    const link = menu.children[(page || adjacent) - 1];
    const bounds = link.getBoundingClientRect();
    const left = bounds.left - menu.getBoundingClientRect().left;
    return page ? { left, width: bounds.width } : { left: left + bounds.width / 2, width: 0 };
  }

  let start;
  let surface;
  let direction;
  let destination;
  let distance;
  let pageWidth;
  let settling = false;
  let incoming;
  let velocity = 0;
  let sampledAt = 0;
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
    surface?.remove();
    surface = null;
    start = null;
    settling = false;
    incoming = null;
    revision++;
  }

  function position(offset) {
    const now = performance.now();
    const elapsed = now - sampledAt;
    if (elapsed > 0) velocity = Math.abs(offset - distance) / Math.max(12, elapsed);
    sampledAt = now;
    distance = offset;
    root.style.setProperty('--page-offset', offset + 'px');
    const progress = Math.abs(offset) / pageWidth;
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
    surface.style.translate = (direction * pageWidth + offset) + 'px 0';
  }

  function begin(step) {
    direction = step;
    surface = document.createElement('div');
    destination = (index + direction + routes.length) % routes.length;
    cameraLabel.lastElementChild.textContent = destination ? menu.children[destination - 1].textContent + ' ' : '';
    underlineFrom = underlineBounds(index, destination);
    underlineTo = underlineBounds(destination, index);
    surface.className = 'swipe-destination';
    surface.inert = true;
    const target = surface;
    pageWidth = root.clientWidth;
    incoming = load(destination).then(gallery => {
      if (surface === target) {
        const board = gallery.panel.querySelector('.album-board');
        if (board && gallery.width !== innerWidth) {
          layoutAlbum(board);
          gallery.width = innerWidth;
        }
        target.append(gallery.panel);
      }
      return gallery;
    }).catch(() => null);
    distance = 0;
    sampledAt = performance.now();
    velocity = 0;
    document.body.append(surface);
    root.classList.add('page-dragging');
    position(0);
  }

  function finish(advance) {
    start = null;
    if (!surface) return;
    settling = true;
    const token = revision;
    function settle() {
      if (token !== revision) return;
      const remaining = advance ? pageWidth - Math.abs(distance) : Math.abs(distance);
      const duration = reducedMotion.matches ? 0 : Math.min(340, Math.max(95, remaining / (1.8 + Math.min(3, velocity))));
      root.style.setProperty('--settle-time', duration + 'ms');
      root.classList.add('page-settling');
      position(advance ? -direction * pageWidth : 0);
      timer = setTimeout(async () => {
        if (!advance) return reset();
        const gallery = await incoming;
        if (revision !== token) return;
        if (!gallery) return location.assign(routes[destination]);
        activate(destination, gallery, true, 0);
      }, duration);
    }
    // A cold connection may still be fetching the first view. Keep the
    // current page on screen until the incoming panel can finish the slide.
    if (advance && !surface.firstChild) incoming.then(settle);
    else settle();
  }

  window.addEventListener('pointerdown', event => {
    if (!event.isPrimary) {
      if (start) finish(false);
      return;
    }
    if (settling) return;
    suppressClick = false;
    if (event.button !== 0 || surface || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey ||
        document.querySelector('dialog[open]') ||
        (window.visualViewport?.scale ?? 1) !== 1) return;
    start = { id: event.pointerId, x: event.clientX, y: event.clientY, time: event.timeStamp };
  }, { passive: true });

  window.addEventListener('pointermove', event => {
    if (!start || event.pointerId !== start.id) return;
    const dx = event.clientX - start.x;
    if (!surface) {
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
    finish(!!surface && (travel > root.clientWidth * 0.24 || flick));
  });
  window.addEventListener('pointercancel', event => {
    if (start?.id === event.pointerId) finish(false);
  });
  window.addEventListener('click', event => {
    if (!suppressClick || !event.detail) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  }, true);
  window.addEventListener('popstate', async event => {
    reset();
    const page = routes.indexOf(location.pathname);
    if (page < 0 || page === index) return;
    const token = revision;
    try {
      const gallery = await load(page);
      if (revision === token) activate(page, gallery, false, event.state?.galleryY || 0);
    } catch {
      location.reload();
    }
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
    if (!surface) begin(Math.sign(dx));
    position(-direction * Math.min(root.clientWidth, Math.max(0, -direction * (distance - dx))));
    clearTimeout(wheelTimer);
    wheelTimer = setTimeout(() => finish(Math.abs(distance) >= Math.min(140, root.clientWidth * 0.24)), 72);
  }, { passive: false });

  // Give desktop menu clicks the same transition as a completed drag.
  document.addEventListener('click', event => {
    const link = event.target.closest('.camera-nav a, .site-name a');
    if (!link ||
        event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const next = routes.indexOf(link.pathname);
    if (next < 0 || next === index || link.hash) return;
    event.preventDefault();
    if (surface) return;
    begin(next === (index + 1) % routes.length ? 1 : -1);
    surface.getBoundingClientRect();
    finish(true);
  });
})();
