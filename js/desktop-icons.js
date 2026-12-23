// SVG parts share the page's styles. The originals in sources/ never ship.
const iconsReady = Promise.allSettled(
  Array.from(document.querySelectorAll('.shortcut'), setupShortcut)
);

async function setupShortcut(button) {
  const name = button.dataset.icon;
  const art = button.querySelector('.art');
  const sphere = art.querySelector('.sphere');
  let globe;
  if (sphere) {
    await sphere.querySelector('img').decode();
  } else {
    const url = './assets/icons/' + name + '.svg';
    try {
      const file = await fetch(url);
      if (!file.ok) throw new Error(file.statusText);
      const svg = new DOMParser().parseFromString(await file.text(), 'image/svg+xml').documentElement;
      if (svg.localName !== 'svg') throw new Error('Invalid SVG');
      art.append(svg);
    } catch {
      const fallback = new Image();
      fallback.src = url;
      fallback.alt = '';
      art.append(fallback);
    }
  }

  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const style = getComputedStyle(button);
  let hover = false, keyboard = false, held = false;
  function update() {
    const active = hover || keyboard || held;
    button.toggleAttribute('data-active', active);
    const play = active && !reduced.matches;
    if (reduced.matches) art.getAnimations({ subtree: true }).forEach(a => a.cancel());
    if (button.classList.contains('running') === play) return;

    // Sample the current pose before removing the CSS loops. A transition
    // interrupted by a second hover blends directly into the new moving pose.
    const blend = new Map();
    for (const animation of art.getAnimations({ subtree: true })) {
      const node = animation.effect.target;
      if (node instanceof HTMLCanvasElement || reduced.matches) continue;
      const { transform, opacity } = getComputedStyle(node);
      blend.set(node, { transform, opacity });
      if (!(animation instanceof CSSAnimation)) animation.cancel();
    }
    button.classList.toggle('running', play);
    for (const [node, pose] of blend) {
      node.animate([pose, {}], {
        duration: parseFloat(style.getPropertyValue('--return-ms')), easing: 'ease-out'
      });
    }
    if (sphere) {
      globe ??= makeGlobe(sphere);
      globe(play, parseFloat(style.getPropertyValue('--cycle')) * 1000);
    }
  }

  button.addEventListener('pointerenter', e => {
    if (e.pointerType === 'mouse') { hover = true; update(); }
  });
  button.addEventListener('pointerleave', () => { hover = false; update(); });
  button.addEventListener('pointerdown', e => {
    keyboard = false;
    if (e.pointerType !== 'mouse') {
      held = true;
      button.setPointerCapture(e.pointerId);
    }
    update();
  });
  for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    button.addEventListener(event, () => { held = false; update(); });
  }
  button.addEventListener('contextmenu', e => { if (held) e.preventDefault(); });
  button.addEventListener('focus', () => { keyboard = button.matches(':focus-visible'); update(); });
  button.addEventListener('blur', () => { keyboard = false; update(); });
  window.addEventListener('blur', () => { hover = keyboard = held = false; update(); });
  reduced.addEventListener('change', update);
}

// Two 31-pixel hemispheres, projected along each parallel. At the limb
// a longitude covers fewer screen pixels than it does at the equator.
function makeGlobe(sphere) {
  const img = sphere.querySelector('img');
  const size = img.naturalHeight;
  const side = size * 2;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = side;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(img, 0, 0);
  const map = new Uint32Array(ctx.getImageData(0, 0, side, size).data.buffer);
  const frame = ctx.createImageData(side, side);
  const pixels = new Uint32Array(frame.data.buffer);
  const rows = [];
  for (let y = 0; y < size; y++) {
    const offset = y * side;
    let left = 0;
    while (left < size && !map[offset + left]) left++;
    let right = size;
    while (right > left && !map[offset + right - 1]) right--;
    // The exported north and south edges are half a cell off center.
    const radius = right - left;
    const depth = [];
    for (let x = -radius + .5; x < radius; x++) depth.push(Math.sqrt(radius ** 2 - x ** 2));
    rows.push({ offset, left, right, radius, depth });
  }
  sphere.append(canvas);

  let request, phase = 0, stopped = -Infinity;
  return (play, duration) => {
    cancelAnimationFrame(request);
    const now = performance.now();
    if (!play) {
      stopped = now;
      return;
    }
    // A quick re-entry resumes the view that is still fading out.
    if (now - stopped >= parseFloat(getComputedStyle(sphere).getPropertyValue('--return-ms'))) phase = 0;
    const start = now - phase * duration;
    function draw(now) {
      phase = ((now - start) / duration) % 1;
      const angle = phase * Math.PI * 2;
      const sin = Math.sin(angle), cos = Math.cos(angle);
      for (const { offset, left, right, radius, depth } of rows) {
        for (let i = 0; i < depth.length; i++) {
          const x = i - radius + .5;
          const back = depth[i] * cos < x * sin;
          const u = (x * cos + depth[i] * sin) * (back ? -1 : 1);
          const col = Math.min(right - 1, left + Math.floor((radius + u) / 2));
          const dest = offset * 2 + left * 2 + i;
          pixels[dest] = pixels[dest + side] = map[offset + col + (back ? size : 0)];
        }
      }
      ctx.putImageData(frame, 0, 0);
      request = requestAnimationFrame(draw);
    }
    draw(now);
  };
}
