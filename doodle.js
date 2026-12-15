(() => {
  const trigger = document.querySelector('.doodle-trigger');
  const sketch = trigger.querySelector('img');
  const viewer = document.createElement('dialog');
  viewer.className = 'doodle-viewer';
  viewer.setAttribute('aria-label', sketch.alt);

  const image = new Image();
  image.alt = sketch.alt;
  const closeButton = document.createElement('button');
  closeButton.type = 'button';
  closeButton.className = 'doodle-close';
  closeButton.setAttribute('aria-label', 'Close sketch');
  closeButton.textContent = '×';
  viewer.append(image, closeButton);
  document.body.append(viewer);

  trigger.addEventListener('click', () => {
    image.src = sketch.currentSrc || sketch.src;
    viewer.showModal();
  });
  viewer.addEventListener('click', () => viewer.close());
})();
