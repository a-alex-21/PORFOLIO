export function layoutAlbum(board) {
  const photos = [...board.querySelectorAll('.album-photo')];
  const pairedAlbum = board.hasAttribute('data-final-pair');
  const twoColumns = matchMedia('(max-width: 600px)').matches || (pairedAlbum && matchMedia('(hover: none) and (pointer: coarse) and (orientation: landscape) and (max-height: 600px)').matches);
  const finalPair = pairedAlbum && !twoColumns;
  const count = photos.length - (finalPair ? 2 : 0);
  const rowCount = Math.ceil(count / (twoColumns ? 2 : 3));
  const rows = [];
  let offset = 0;
  for (let i = 0; i < rowCount + Number(finalPair); i++) {
    const size = i === rowCount ? 2 : Math.floor(count / rowCount) + (i < count % rowCount ? 1 : 0);
    const row = document.createElement('div');
    row.className = 'album-row';
    photos.slice(offset, offset + size).forEach(photo => {
      const img = photo.querySelector('img');
      photo.style.setProperty('--ratio', Number(img.getAttribute('width')) / Number(img.getAttribute('height')));
      row.append(photo);
    });
    offset += size;
    rows.push(row);
  }
  board.replaceChildren(...rows);
}

export function mountAlbum(signal) {
  const board = document.querySelector('.album-board');
  const photos = [...board.querySelectorAll('.album-photo')];
  const details = document.querySelector('.album-details');
  const compact = window.matchMedia('(max-width: 600px)');
  const touchLayout = window.matchMedia('(hover: none) and (pointer: coarse)');
  const phoneLayout = window.matchMedia('(max-width: 600px), (orientation: landscape) and (max-height: 600px)');
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let hovered = null;
  let focused = null;
  let tapped = null;
  let enlargedPhoto = null;
  let closing = false;
  let imageRequest = 0;
  const overlay = document.createElement('dialog');
  overlay.className = 'photo-overlay';
  overlay.tabIndex = -1;
  const enlargedImage = document.createElement('img');
  const overlayDetails = document.createElement('div');
  overlayDetails.className = 'overlay-details';
  overlayDetails.setAttribute('aria-live', 'polite');
  overlayDetails.setAttribute('aria-atomic', 'true');
  overlay.append(overlayDetails, enlargedImage);
  document.body.append(overlay);
  signal.addEventListener('abort', () => {
    imageRequest++;
    overlay.remove();
    document.body.classList.remove('photo-open');
  }, { once: true });

  const header = document.querySelector('.album-header');
  let previousScroll = window.scrollY;

  function resetHeader() {
    previousScroll = window.scrollY;
    header.classList.remove('is-scrolled-down');
  }

  window.addEventListener('scroll', () => {
    if (compact.matches || (touchLayout.matches && phoneLayout.matches) || overlay.open) return;
    const bottom = document.documentElement.scrollHeight - window.innerHeight;
    const current = Math.max(0, Math.min(window.scrollY, bottom));
    if (current === previousScroll) return;
    header.classList.toggle('is-scrolled-down', current > previousScroll && current > 0);
    previousScroll = current;
  }, { passive: true, signal });

  header.addEventListener('focusin', resetHeader, { signal });
  compact.addEventListener('change', resetHeader, { signal });
  phoneLayout.addEventListener('change', resetHeader, { signal });
  touchLayout.addEventListener('change', resetHeader, { signal });
  window.addEventListener('pageshow', resetHeader, { signal });

  // Keep the current photo between two previews so native scroll snapping
  // can follow the finger, settle, and wrap at either end of the album.
  const strip = document.createElement('div');
  strip.className = 'photo-strip';
  const slides = [-1, 0, 1].map(offset => {
    const slide = document.createElement('div');
    slide.className = 'photo-slide';
    if (offset) {
      slide.setAttribute('aria-hidden', 'true');
      slide.append(new Image());
    }
    strip.append(slide);
    return slide;
  });

  function configureStrip() {
    const mobile = touchLayout.matches && phoneLayout.matches;
    if (mobile && !strip.isConnected) {
      slides[1].append(enlargedImage);
      overlay.append(strip);
    } else if (!mobile && strip.isConnected) {
      overlay.append(enlargedImage);
      strip.remove();
    }
    if (mobile && enlargedPhoto && overlay.open) refreshStrip();
  }

  function neighbor(direction) {
    const index = photos.indexOf(enlargedPhoto);
    return photos[(index + direction + photos.length) % photos.length];
  }

  function refreshStrip() {
    for (const offset of [-1, 1]) {
      const original = neighbor(offset).querySelector('img');
      const preview = slides[1 + offset].firstElementChild;
      preview.width = Number(original.getAttribute('width'));
      preview.height = Number(original.getAttribute('height'));
      preview.style.width = preview.width + 'px';
      preview.sizes = '(max-width: 600px) 94vw, 90vw';
      preview.srcset = original.srcset;
      preview.src = original.src;
    }
    strip.scrollLeft = strip.clientWidth;
  }

  let settleTimer;
  function settleStrip() {
    clearTimeout(settleTimer);
    if (!strip.isConnected || !overlay.open || closing || !strip.clientWidth) return;
    const offset = Math.round(strip.scrollLeft / strip.clientWidth) - 1;
    if (offset && Math.abs(strip.scrollLeft - (1 + offset) * strip.clientWidth) < 2) {
      cyclePhoto(offset);
    }
  }
  if ('onscrollend' in strip) {
    strip.addEventListener('scrollend', settleStrip);
  } else {
    strip.addEventListener('scroll', () => {
      clearTimeout(settleTimer);
      settleTimer = setTimeout(settleStrip, 100);
    }, { passive: true });
  }
  phoneLayout.addEventListener('change', configureStrip, { signal });
  touchLayout.addEventListener('change', configureStrip, { signal });

  function openPhoto(photo) {
    if (overlay.open) return;
    configureStrip();
    document.body.classList.add('photo-open');
    overlay.showModal();
    showPhoto(photo);
    overlay.focus();
  }

  function cyclePhoto(direction) {
    if (!overlay.open || closing || !enlargedPhoto) return;
    const preview = strip.isConnected && slides[1 + direction].firstElementChild;
    showPhoto(neighbor(direction), preview?.currentSrc);
  }

  function showPhoto(photo, previewUrl) {
    enlargedPhoto = photo;
    const original = photo.querySelector('img');
    enlargedImage.src = previewUrl || original.currentSrc || original.src;
    enlargedImage.alt = original.alt;
    // Reserve the final display size even while showing the smaller preview.
    enlargedImage.width = Number(original.getAttribute('width'));
    enlargedImage.height = Number(original.getAttribute('height'));
    enlargedImage.style.width = `${enlargedImage.width}px`;
    const request = ++imageRequest;
    const fullImage = new Image();
    fullImage.src = original.dataset.original || original.src;
    fullImage.decode().then(() => {
      if (request === imageRequest && overlay.open && !closing) {
        enlargedImage.src = fullImage.src;
      }
    }).catch(() => {
      // Keep the available preview if the original cannot be downloaded.
    });
    if (strip.isConnected) refreshStrip();
    overlayDetails.replaceChildren();
    for (const key of ['name', 'date']) {
      const span = document.createElement('span');
      span.textContent = photo.dataset[key];
      overlayDetails.append(span);
    }
    overlay.setAttribute('aria-label', `${photo.dataset.name}, ${photo.dataset.date}. Click beside the photo or use the left and right arrow keys to browse. Press Escape or click the photo to close.`);
  }

  function closePhoto() {
    if (!overlay.open || closing) return;
    closing = true;
    imageRequest++;
    overlay.classList.add('is-closing');
    document.body.classList.remove('photo-open');
    setTimeout(() => {
      overlay.close();
      overlay.classList.remove('is-closing');
      if (!signal.aborted) enlargedPhoto?.focus({ preventScroll: true });
      enlargedPhoto = null;
      closing = false;
    }, reducedMotion.matches ? 0 : 550);
  }

  overlay.addEventListener('click', event => {
    const bounds = enlargedImage.getBoundingClientRect();
    // object-fit can leave empty space inside the image element itself.
    // Use the visible photo edges so that all of that space navigates too.
    const ratio = enlargedImage.naturalWidth && enlargedImage.naturalHeight
      ? enlargedImage.naturalWidth / enlargedImage.naturalHeight
      : enlargedImage.width / enlargedImage.height;
    const visibleWidth = Math.min(bounds.width, bounds.height * ratio);
    let left = bounds.left + (bounds.width - visibleWidth) / 2;
    let right = left + visibleWidth;

    // Widen invisible navigation targets on touch-first screens only.
    if (touchLayout.matches && (!event.pointerType || event.pointerType === 'touch')) {
      const area = overlay.getBoundingClientRect();
      const targetWidth = Math.min(44, area.width / 4);
      left = Math.max(left, area.left + targetWidth);
      right = Math.min(right, area.right - targetWidth);
    }
    if (event.clientX < left) cyclePhoto(-1);
    else if (event.clientX > right) cyclePhoto(1);
    else closePhoto();
  });
  overlay.addEventListener('keydown', event => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    cyclePhoto(event.key === 'ArrowLeft' ? -1 : 1);
  });
  overlay.addEventListener('cancel', event => {
    event.preventDefault();
    closePhoto();
  });

  function showDetails() {
    const photo = hovered || tapped || focused;
    details.replaceChildren();
    if (!photo) return;
    for (const key of ['name', 'date']) {
      const span = document.createElement('span');
      span.textContent = photo.dataset[key];
      details.append(span);
    }
  }

  photos.forEach(photo => {
    photo.addEventListener('pointerenter', event => {
      if (event.pointerType === 'touch') return;
      hovered = photo;
      showDetails();
    }, { signal });
    photo.addEventListener('pointerleave', () => {
      if (hovered === photo) hovered = null;
      showDetails();
    }, { signal });
    photo.setAttribute('aria-haspopup', 'dialog');
    photo.setAttribute('aria-label', `Enlarge ${photo.dataset.name}, ${photo.dataset.date}`);
    photo.addEventListener('click', () => {
      tapped = photo;
      showDetails();
      openPhoto(photo);
    }, { signal });
    // Keep keyboard access without making desktop mouse clicks pin details.
    photo.addEventListener('focus', () => {
      focused = photo.matches(':focus-visible') ? photo : null;
      showDetails();
    }, { signal });
    photo.addEventListener('blur', () => { focused = null; showDetails(); }, { signal });
  });
  document.addEventListener('pointerdown', event => {
    if (event.pointerType === 'touch' && !event.target.closest('.album-photo')) {
      tapped = null;
      focused = null;
      showDetails();
    }
  }, { signal });
  const layout = () => layoutAlbum(board);
  compact.addEventListener('change', layout, { signal });
  phoneLayout.addEventListener('change', layout, { signal });
  touchLayout.addEventListener('change', layout, { signal });
  if (!board.querySelector('.album-row')) layout();
}
