import { clamp, reducedMotion } from './motion.js';

// SVG parts share the page's styles. The originals in sources/ never ship.
export function setupIcons() {
  const panel = document.querySelector('.shortcuts');
  enableIconDrag(panel);
  return Promise.allSettled(Array.from(panel.querySelectorAll('.shortcut'), setupShortcut));
}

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

  const style = getComputedStyle(button);
  let hover = false,
    keyboard = false,
    held = false;
  function update() {
    const active = hover || keyboard || held;
    button.toggleAttribute('data-active', active);
    const play = active && !reducedMotion.matches;
    if (reducedMotion.matches) art.getAnimations({ subtree: true }).forEach((a) => a.cancel());
    if (button.classList.contains('running') === play) return;

    // Sample the current pose before removing the CSS loops. A transition
    // interrupted by a second hover blends directly into the new moving pose.
    const blend = new Map();
    for (const animation of art.getAnimations({ subtree: true })) {
      const node = animation.effect.target;
      if (node instanceof HTMLCanvasElement || reducedMotion.matches) continue;
      const { transform, opacity } = getComputedStyle(node);
      blend.set(node, { transform, opacity });
      if (!(animation instanceof CSSAnimation)) animation.cancel();
    }
    button.classList.toggle('running', play);
    for (const [node, pose] of blend) {
      node.animate([pose, {}], {
        duration: parseFloat(style.getPropertyValue('--return-ms')),
        easing: 'ease-out',
      });
    }
    if (sphere) {
      globe ??= makeGlobe(sphere);
      globe(play, parseFloat(style.getPropertyValue('--cycle')) * 1000);
    }
  }

  button.addEventListener('pointerenter', (e) => {
    if (e.pointerType === 'mouse') {
      hover = true;
      update();
    }
  });
  button.addEventListener('pointerleave', () => {
    hover = false;
    update();
  });
  button.addEventListener('pointerdown', (e) => {
    keyboard = false;
    if (e.pointerType !== 'mouse') held = true;
    update();
  });
  for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    button.addEventListener(event, () => {
      held = false;
      update();
    });
  }
  button.addEventListener('contextmenu', (e) => {
    if (held) e.preventDefault();
  });
  button.addEventListener('focus', () => {
    keyboard = button.matches(':focus-visible');
    update();
  });
  button.addEventListener('blur', () => {
    keyboard = false;
    update();
  });
  function stop() {
    hover = keyboard = held = false;
    update();
  }
  window.addEventListener('blur', stop);
  window.addEventListener('desktop-leave', stop);
  reducedMotion.addEventListener('change', update);

  // A real click can bring the next press forward without restarting the float.
  const key = art.querySelector('.video-key');
  if (key)
    button.addEventListener('click', () => {
      if (!button.classList.contains('running')) return;
      const playing = getComputedStyle(key.querySelector('.play')).visibility === 'visible';
      for (const anim of key.getAnimations({ subtree: true })) {
        if (anim instanceof CSSAnimation) {
          anim.currentTime = anim.effect.getTiming().duration * (playing ? 0.17 : 0.67);
        }
      }
    });
}

// Keep the default grid intact. Only the button moves, independently of its artwork.
function enableIconDrag(panel) {
  const desktop = panel.parentElement;
  const speaker = desktop.querySelector('.sound-toggle');
  const leave = document.querySelector('.leave');
  const positions = new Map();
  const box = (el) => el.getBoundingClientRect();
  let drag, suppressClick;

  function move(button, origin, x, y) {
    button.style.translate = x - origin.x + 'px ' + (y - origin.y) + 'px';
  }

  // Only test the requested point and nearby edges when dropping or resizing.
  // The closest free position must touch an obstacle on each displaced axis.
  function place(button, desk, x, y) {
    button.style.translate = '';
    const origin = box(button);
    const { width, height } = origin;
    const occupied = [speaker, leave, ...panel.children].filter((el) => el !== button).map(box);
    const xs = [x],
      ys = [y];
    for (const b of occupied) {
      xs.push(b.left - width, b.right);
      ys.push(b.top - height, b.bottom);
    }
    let best,
      distance = Infinity;
    for (const left of xs)
      for (const top of ys) {
        const d = (left - x) ** 2 + (top - y) ** 2;
        if (
          d >= distance ||
          left < desk.left ||
          top < desk.top ||
          left + width > desk.right ||
          top + height > desk.bottom
        )
          continue;
        if (
          occupied.some(
            (b) => left < b.right && left + width > b.left && top < b.bottom && top + height > b.top
          )
        )
          continue;
        best = { left, top };
        distance = d;
      }
    if (!best) return;
    move(button, origin, best.left, best.top);
    positions.set(button, {
      x: (best.left - desk.left) / Math.max(1, desk.width - width),
      y: (best.top - desk.top) / Math.max(1, desk.height - height),
    });
  }

  panel.addEventListener('pointerdown', (e) => {
    if (drag || !e.isPrimary || e.button !== 0) return;
    const button = e.target.closest('.shortcut');
    if (!button) return;
    suppressClick = null;
    const start = box(button);
    const previous = button.style.translate;
    button.style.translate = '';
    const origin = box(button);
    button.style.translate = previous;
    button.setPointerCapture(e.pointerId);
    drag = {
      button,
      origin,
      previous,
      start,
      desk: box(desktop),
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      threshold: e.pointerType === 'mouse' ? 5 : 9,
    };
  });
  panel.addEventListener('pointermove', (e) => {
    if (e.pointerId !== drag?.id || !(e.buttons & 1)) return;
    const { button, origin, start, desk } = drag;
    const dx = e.clientX - drag.x,
      dy = e.clientY - drag.y;
    if (!drag.moving) {
      if (Math.hypot(dx, dy) < drag.threshold) return;
      drag.moving = true;
      button.toggleAttribute('data-dragging', true);
    }
    move(
      button,
      origin,
      clamp(start.x + dx, desk.left, desk.right - start.width),
      clamp(start.y + dy, desk.top, desk.bottom - start.height)
    );
  });
  // Don't let a fast swipe consume the next tap as a request to stop scrolling.
  panel.addEventListener(
    'touchmove',
    (e) => {
      if (drag?.moving && e.cancelable) e.preventDefault();
    },
    { passive: false }
  );

  function finish(drop) {
    if (!drag) return;
    const { button, id, moving, previous, desk } = drag;
    drag = null;
    if (moving) {
      button.removeAttribute('data-dragging');
      suppressClick = button;
      const { x, y } = box(button);
      button.style.translate = previous;
      if (drop) place(button, desk, x, y);
    }
    if (button.hasPointerCapture(id)) button.releasePointerCapture(id);
  }
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    panel.addEventListener(type, (e) => {
      if (e.pointerId === drag?.id) finish(type === 'pointerup');
    });
  }
  panel.addEventListener(
    'click',
    (e) => {
      if (e.detail && e.target === suppressClick) {
        e.preventDefault();
        e.stopPropagation();
        suppressClick = null;
      }
    },
    true
  );
  window.addEventListener('blur', () => finish(false));
  window.addEventListener('desktop-leave', () => finish(false));
  window.addEventListener('desktop-reset', () => {
    finish(false);
    positions.clear();
    for (const button of panel.children) button.style.translate = '';
  });
  let needsLayout = false;
  function layout() {
    finish(false);
    if (!positions.size) return;
    // Wait until the desktop is flat again to measure drag coordinates.
    needsLayout = document.body.dataset.view !== 'desktop';
    if (needsLayout) return;
    const desk = box(desktop);
    for (const button of positions.keys()) button.style.translate = '';
    for (const [button, pos] of positions) {
      const { width, height } = box(button);
      place(
        button,
        desk,
        desk.x + pos.x * (desk.width - width),
        desk.y + pos.y * (desk.height - height)
      );
    }
  }
  window.addEventListener('desktop-enter', () => {
    if (needsLayout) layout();
  });
  new ResizeObserver(layout).observe(panel);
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
    for (let x = -radius + 0.5; x < radius; x++) depth.push(Math.sqrt(radius ** 2 - x ** 2));
    rows.push({ offset, left, right, radius, depth });
  }
  sphere.append(canvas);

  let request,
    phase = 0,
    stopped = -Infinity;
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
      const sin = Math.sin(angle),
        cos = Math.cos(angle);
      for (const { offset, left, right, radius, depth } of rows) {
        for (let i = 0; i < depth.length; i++) {
          const x = i - radius + 0.5;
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
