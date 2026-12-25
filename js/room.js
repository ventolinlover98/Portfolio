import { clamp, reducedMotion as reduced, smoothstep as smooth } from './motion.js';
import { createRoomProps } from './room-props.js';
import { createRoomRenderer } from './room-renderer.js';

// The glass and the HTML desktop use the same camera as the Blender meshes.
// Keeping a single DOM tree preserves video, dragged icons, windows and focus.
export function setupRoom({ prepareDesktop, startDesktop, screenElement }) {
  const body = document.body;
  const canvas = document.querySelector('.scene');
  const poster = document.querySelector('.still');
  let lampPoster;
  const paper = document.querySelector('.paper');
  const note = document.querySelector('#about');
  const enter = document.querySelector('.monitor');
  const exit = document.querySelector('.leave');
  const surface = document.querySelector('.projection');
  const bloom = document.querySelector('.bloom');
  const props = createRoomProps(wake, reduced);
  const mix = (a, b, t) => a + (b - a) * t;
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const glass = [-0.1729, 0.3885, 1.1263]; // upper left of the inner bezel
  const middle = [0.0008, 0.3885, 1.0129];
  // Reach the outer Polaroids and wall hooks even on tall phone displays.
  const leftExtent = 0.35,
    rightExtent = 0.43;
  const paperCentre = [-0.123, 0.04, 0.7525];
  const paperAngle = 0.136;
  // Portrait sheet in metres, shared by the camera, hit area and still view.
  const paperWidth = 0.194056,
    paperHeight = 0.266827;
  paper.style.width = paperWidth * 1000 + 'px';
  paper.style.height = paperHeight * 1000 + 'px';
  const deltaX = [0.3474, 0, 0];
  const deltaY = [0, 0, -0.2268];
  const across = [paperWidth * Math.cos(paperAngle), paperWidth * Math.sin(paperAngle), 0];
  const down = [paperHeight * Math.sin(paperAngle), -paperHeight * Math.cos(paperAngle), 0];
  const corner = paperCentre.map((v, i) => v - (across[i] + down[i]) / 2);
  let inspecting = false;
  let width, height, render, lastTime, frame, lastFocus;
  let panX = 0,
    panY = 0,
    x = 0,
    y = 0,
    progress = 0,
    target = 0;

  function view(zoom) {
    // At rest aim just below the CRT, keeping the keyboard and desk in frame.
    const focal = Math.max(0.79 * height, Math.min(0.902 * width, 1.55 * height));
    const shift = (render ? 1 - zoom : 0) * Math.min(1, width / height);
    // A small horizontal drag on a narrow phone can reveal either end of the desk.
    const overflow = Math.max(0, (x > 0 ? rightExtent : leftExtent) * height - 0.5 * width);
    const slide = x * overflow * (1 - zoom);
    const start = [0.604 + x * 0.075 * shift, -1.91, 1.62 - y * 0.035 * shift];
    const aim = [0.086 + x * 0.057 * shift, 0.396, 0.93 - y * 0.039 * shift];
    const direction = aim.map((a, i) => a - start[i]);
    const distance = Math.hypot(...direction);
    const dir = direction.map((n) => n / distance);
    const go = render ? zoom : 0;
    // Tilt down to the sheet without losing the right axis at the vertical pole.
    const yaw = mix(Math.atan2(-dir[0], dir[1]), inspecting ? paperAngle : 0, go);
    const pitch = mix(Math.asin(-dir[2]), inspecting ? Math.PI / 2 : 0, go);
    const right = [Math.cos(yaw), Math.sin(yaw), 0];
    const forward = [-right[1] * Math.cos(pitch), right[0] * Math.cos(pitch), -Math.sin(pitch)];
    const up = [
      right[1] * forward[2],
      -right[0] * forward[2],
      right[0] * forward[1] - right[1] * forward[0],
    ];
    const focus = inspecting ? paperCentre : middle;
    const paperFit = Math.min((0.88 * width) / paperWidth, (0.84 * height) / paperHeight);
    const end = inspecting
      ? focal / paperFit
      : Math.min((focal * 0.3474) / width, (focal * 0.2268) / height) * 0.935;
    const radius = distance * Math.pow(end / distance, go);
    const eye = aim.map((a, i) => mix(a, focus[i], go) - forward[i] * radius);
    const f = render ? focal : Math.max(focal, width * 0.75);
    const rows = [right, up, forward].map((axis) => [...axis, -dot(axis, eye)]);
    const [r, u, d] = rows;
    const matrix = [];
    for (let k = 0; k < 4; k++) {
      matrix.push(
        (r[k] * 2 * f - (render ? 2 * slide * d[k] : 0)) / width,
        (u[k] * 2 * f) / height,
        d[k] * 1.001 - (k === 3 ? 0.02 : 0),
        d[k]
      );
    }
    function project(point, vector = false) {
      const [a, b, z] = rows.map((row) => dot(row, point) + (vector ? 0 : row[3]));
      return [a * f + z * (width / 2 - (render ? slide : 0)), (z * height) / 2 - b * f, z];
    }
    const glassAxes = [project(glass), project(deltaX, true), project(deltaY, true)];
    const sheet = [project(corner), project(across, true), project(down, true)];
    let offsetX = 0,
      offsetY = 0,
      stillScale = 1;
    if (!render) {
      // The fallback is a still render made from this starting camera.
      const centre = project(focus);
      const scale = Math.pow(inspecting ? 1.65 : distance / end, zoom);
      const tx = -slide - x * width * 0.032 * (1 - zoom),
        ty = -y * height * 0.032 * (1 - zoom);
      const ox = tx + (width / 2 - centre[0] / centre[2]) * scale * zoom;
      const oy = ty + (height / 2 - centre[1] / centre[2]) * scale * zoom;
      offsetX = ox;
      offsetY = oy;
      stillScale = scale;
      poster.style.width = f / 0.7 + 'px';
      poster.style.transform = `translate(-50%,-50%) translate(${ox}px,${oy}px) scale(${scale})`;
      if (lampPoster) lampPoster.style.opacity = props.lamp;
      for (const v of [...glassAxes, ...sheet]) {
        v[0] = (v[0] - width * 0.5 * v[2]) * scale + (width * 0.5 + ox) * v[2];
        v[1] = (v[1] - height * 0.5 * v[2]) * scale + (height * 0.5 + oy) * v[2];
      }
    }
    if (inspecting && !render) {
      // The still-image fallback lifts the sheet out of the same perspective.
      const w = paperWidth * paperFit,
        h = paperHeight * paperFit;
      const goal = [
        [(width - w) / 2, (height - h) / 2, 1],
        [w, 0, 0],
        [0, h, 0],
      ];
      const z = sheet[0][2];
      sheet.forEach((v, i) =>
        v.forEach((n, j) => {
          v[j] = mix(n / z, goal[i][j], zoom);
        })
      );
    }
    // Normalize the perspective transform, then fit the user's aspect ratio as
    // the bezel leaves the viewport. No change of document, no second boot.
    function transform(w, h, fit, [tl, dx, dy] = glassAxes) {
      const depth = tl[2];
      const factor = (1 - fit) / depth;
      const a = dx.map((v) => (v * factor) / w),
        b = dy.map((v) => (v * factor) / h);
      return (
        'matrix3d(' +
        [
          a[0] + fit,
          a[1],
          0,
          a[2],
          b[0],
          b[1] + fit,
          0,
          b[2],
          0,
          0,
          1,
          0,
          tl[0] * factor,
          tl[1] * factor,
          0,
          1,
        ].join(',') +
        ')'
      );
    }
    // Object controls share the room camera and the still image's pan offset.
    function place(node, origin, horizontal, vertical) {
      const axes = [project(origin), project(horizontal, true), project(vertical, true)];
      for (const v of axes) {
        v[0] = (v[0] - width * 0.5 * v[2]) * stillScale + (width * 0.5 + offsetX) * v[2];
        v[1] = (v[1] - height * 0.5 * v[2]) * stillScale + (height * 0.5 + offsetY) * v[2];
      }
      node.style.transform = transform(1, 1, 0, axes);
    }
    return { matrix, eye, transform, sheet, place, paperFocus: inspecting ? zoom : 0 };
  }

  function paint() {
    const zoom = smooth(progress);
    if (zoom === 1 && !inspecting) return;
    const camera = view(zoom);
    const lit = body.classList.contains('ready');
    camera.paperHover = body.dataset.view === 'room' && paper.matches(':hover, :focus-visible, :active');
    if (!zoom || !render) props.place(camera.place, !render);
    render?.(camera, lit ? 1 : 0, width, height, props);
    if (!zoom || (inspecting && !render)) {
      paper.style.transform = camera.transform(paperWidth * 1000, paperHeight * 1000, 0, camera.sheet);
    }
    // Hide the projected desktop before the glass crosses the near plane.
    const behind = inspecting && zoom > 0.57;
    surface.hidden = bloom.hidden = behind;
    if (behind) return;
    const box = camera.transform(347, 227, 0);
    enter.style.transform = box;
    bloom.style.transform = box;
    bloom.style.opacity = lit ? 1 - smooth((zoom - 0.5) * 2) : 0;
    const fit = inspecting ? 0 : smooth((zoom - 0.93) / 0.07);
    // A tall phone screen would otherwise stretch to more than three times its width.
    const portrait = Math.min(1, width / (1.25 * height));
    surface.style.setProperty('--portrait', mix(portrait, 1, smooth((zoom - 0.55) / 0.4)));
    surface.style.transform = camera.transform(width, height, fit);
  }

  function settle() {
    if (target && inspecting) {
      body.dataset.view = 'paper';
      if (keyboard) note.focus({ preventScroll: true });
    } else if (target) {
      body.dataset.view = 'desktop';
      surface.inert = false;
      window.dispatchEvent(new Event('desktop-enter'));
      startDesktop().then(() => {
        if (body.dataset.view !== 'desktop') return;
        if (lastFocus?.isConnected && !lastFocus.closest('[hidden]'))
          lastFocus.focus({ preventScroll: true });
        else screenElement.focus({ preventScroll: true });
      });
    } else {
      body.dataset.view = 'room';
      enter.inert = paper.inert = false;
      body.classList.remove('inspecting');
      if (keyboard) (inspecting ? paper : enter).focus({ preventScroll: true });
      inspecting = false;
    }
  }

  function tick(time) {
    frame = 0;
    // Keep the pan and zoom close to real time on slower WebGL implementations.
    const dt = Math.min(250, Math.max(0, time - lastTime));
    lastTime = time;
    const step = reduced.matches ? 1 : 1 - Math.exp(-dt / 145);
    const ease = (a, b) => (Math.abs(a - b) < 0.001 ? b : mix(a, b, step));
    x = ease(x, panX);
    y = ease(y, panY);
    progress = reduced.matches ? target : clamp(progress + (target ? dt / 985 : -dt / 860));
    const animating = props.update(time, !progress && !target);
    paint();
    if (progress === target && body.dataset.view === 'moving') settle();
    if (progress !== target || x !== panX || y !== panY || animating)
      frame = requestAnimationFrame(tick);
  }
  function wake() {
    if (frame) return;
    lastTime = performance.now();
    frame = requestAnimationFrame(tick);
  }

  let keyboard = false;
  function travel(to, byKey) {
    if (to === target) return;
    if (!to && surface.contains(document.activeElement)) lastFocus = document.activeElement;
    if (to) {
      keyboard = byKey;
      (inspecting ? paper : enter).setAttribute('data-visited', '');
    } else if (!inspecting) {
      window.dispatchEvent(new Event('desktop-leave'));
      enter.toggleAttribute('data-resting', true);
    }
    panX = panY = 0;
    target = to;
    body.dataset.view = 'moving';
    enter.inert = paper.inert = surface.inert = true;
    wake();
  }
  // Redraw the mesh outline even if the camera is stationary.
  for (const event of ['pointerenter', 'pointerleave', 'focus', 'blur']) {
    paper.addEventListener(event, wake);
  }
  paper.addEventListener('click', (e) => {
    inspecting = true;
    body.classList.add('inspecting');
    travel(1, e.detail === 0);
  });
  note.addEventListener('click', () => travel(0));
  // Start loading the desktop on intent. A keyboard click may arrive without a pointer event.
  for (const type of ['pointerenter', 'focus', 'pointerdown']) {
    enter.addEventListener(type, prepareDesktop, { once: true });
  }
  enter.addEventListener('click', (e) => {
    prepareDesktop();
    travel(1, e.detail === 0);
  });
  exit.addEventListener('click', () => travel(0));
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !e.defaultPrevented && target && !body.hasAttribute('data-switching')) {
      e.preventDefault();
      travel(0);
    }
  });
  window.addEventListener('desktop-off', () => {
    lastFocus = null;
    travel(0);
  });
  const edge = (n) => Math.sign(n) * smooth((Math.abs(n) - 0.48) / 0.52);
  window.addEventListener(
    'pointermove',
    (e) => {
      if (body.dataset.view !== 'room' || e.pointerType === 'touch') return;
      enter.removeAttribute('data-resting');
      if ([enter, paper].includes(document.activeElement)) document.activeElement.blur();
      if (reduced.matches) return;
      panX = edge((2 * e.clientX) / width - 1);
      panY = edge((2 * e.clientY) / height - 1);
      if (x !== panX || y !== panY) wake();
    },
    { passive: true }
  );
  function reset() {
    drag = null;
    if (panX || panY || x || y) {
      panX = panY = 0;
      wake();
    }
  }
  let drag;
  body.addEventListener('pointerdown', (e) => {
    if (
      e.pointerType !== 'touch' ||
      !e.isPrimary ||
      body.dataset.view !== 'room' ||
      width >= 2 * rightExtent * height ||
      e.target.closest('.monitor, .paper, a')
    )
      return;
    drag = { id: e.pointerId, start: e.clientX, offset: panX, moved: false };
  });
  body.addEventListener('pointermove', (e) => {
    if (e.pointerId !== drag?.id) return;
    if (!drag.moved) {
      if (Math.abs(drag.start - e.clientX) < 8) return;
      drag.moved = true;
      body.setPointerCapture(e.pointerId);
    }
    const dx = (drag.start - e.clientX) / (0.32 * width);
    panX = clamp(drag.offset + dx, -1, 1);
    wake();
  });
  // A native fling after a room pan can consume the next tap on the switch.
  body.addEventListener(
    'touchmove',
    (e) => {
      if (drag?.moved && e.touches.length === 1 && e.cancelable) e.preventDefault();
    },
    { passive: false }
  );
  for (const type of ['pointerup', 'pointercancel']) {
    window.addEventListener(type, (e) => {
      if (e.pointerId === drag?.id) drag = null;
    });
  }
  document.documentElement.addEventListener('pointerleave', (e) => {
    if (e.pointerType !== 'touch') reset();
  });
  window.addEventListener('blur', reset);
  reduced.addEventListener('change', reset);
  function resize() {
    if (width !== body.clientWidth) x = panX = 0;
    width = body.clientWidth;
    height = body.clientHeight;
    paint();
  }
  window.addEventListener('resize', resize);
  resize();

  // Only browsers without the real-time renderer need the second exposure.
  function usePoster() {
    render = null;
    body.classList.remove('rendering');
    if (!lampPoster) {
      lampPoster = new Image();
      lampPoster.alt = '';
      lampPoster.src = './assets/room/desk-lit.webp?v=puppy-1';
      poster.append(lampPoster);
    }
    paint();
  }
  async function load() {
    try {
      render = await createRoomRenderer(canvas);
      paint();
      body.classList.add('rendering');
    } catch (error) {
      console.warn('Using the rendered room:', error);
      usePoster();
    }
  }
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    usePoster();
  });
  canvas.addEventListener('webglcontextrestored', load);
  // Allow the poster and controls to paint before starting the WebGL driver.
  requestAnimationFrame(() => requestAnimationFrame(load));
}
