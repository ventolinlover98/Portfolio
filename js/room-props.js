import { clamp, smoothstep as ease } from './motion.js';

// Centres of the 44 keycaps in the Blender model, in millimetres. The two
// wider keys keep their full travel even when pressed near either end.
const keyRows = [
  [-156, -88, -62, -9, 46, 78, 152, 179, 207],
  [-156, -91, -63, -33, -6, 22, 50, 79, 153, 180, 207],
  [-156, -102, -74, -46, -19, 8, 36, 63, 90, 153, 180, 207],
  [-120, -92, -64, -36, -8, 19, 46, 73, 101, 152, 179, 207],
];
const keycaps = keyRows.flatMap((xs, row) =>
  xs.map((x) => ({
    x,
    y: [222, 249, 275, 302][row],
    w: x === -9 ? 76 : x === 78 ? 34 : 23,
  }))
);
export function keyAt(x, y) {
  return keycaps.findIndex((k) => Math.abs(x - k.x) <= k.w / 2 + 2 && Math.abs(y - k.y) <= 13.5);
}

export function createRoomProps(wake, reduced) {
  const panel = document.querySelector('.props');
  const lamp = panel.querySelector('.lamp');
  const camera = panel.querySelector('.camera');
  const lid = panel.querySelector('.lid');
  const front = panel.querySelector('.lid-front');
  const side = panel.querySelector('.lid-side');
  const disc = panel.querySelector('.vinyl');
  const tonearm = panel.querySelector('.tonearm');
  const keyboard = panel.querySelector('.keys');
  const keys = new Float32Array(keycaps.length);
  let held = -1,
    released = 0,
    pressed = 0;
  let closed = false,
    position = 0,
    tilt = 0,
    last;
  let playing = false,
    cue = 0;
  const pivot = [-0.447923, 0.555397, 0.8229];
  const arm = new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);
  let lampOn = false,
    switchTravel = 0,
    light = 0;

  lamp.addEventListener('click', () => {
    lampOn = !lampOn;
    lamp.setAttribute('aria-pressed', String(lampOn));
    last = performance.now();
    wake();
  });

  panel.addEventListener('click', (e) => {
    if (![lid, front, side].includes(e.target)) return;
    closed = !closed;
    lid.setAttribute('aria-expanded', String(!closed));
    disc.inert = closed;
    last = performance.now();
    wake();
  });
  disc.addEventListener('click', () => {
    if (closed) return;
    playing = !playing;
    disc.setAttribute('aria-pressed', String(playing));
    last = performance.now();
    wake();
  });
  camera.addEventListener('click', () => {
    camera.classList.add('flashing');
    for (const animation of camera.getAnimations({ subtree: true })) animation.currentTime = 0;
  });
  for (const type of ['animationend', 'animationcancel']) {
    camera.addEventListener(type, () => camera.classList.remove('flashing'));
  }

  function press(id, hold) {
    if (id < 0) return;
    held = id;
    pressed = performance.now();
    released = hold ? Infinity : pressed + 105;
    const k = keycaps[id];
    keyboard.style.setProperty('--key-x', k.x + 168 - k.w / 2 + 'px');
    keyboard.style.setProperty('--key-y', 314 - k.y - 12 + 'px');
    keyboard.style.setProperty('--key-w', k.w + 'px');
    wake();
  }
  function release() {
    if (held === -1) return;
    released = Math.min(released, Math.max(pressed + 100, performance.now()));
    wake();
  }
  // Wait for a tap on touch displays so a swipe to pan never presses a key.
  let tapped = -1;
  keyboard.addEventListener('pointerdown', (e) => {
    if (!e.isPrimary || e.button !== 0) return;
    const key = keyAt(e.offsetX - 168, 314 - e.offsetY);
    tapped = e.pointerType === 'touch' ? key : -1;
    if (e.pointerType !== 'touch') press(key, true);
  });
  keyboard.addEventListener('click', (e) => {
    press(e.detail === 0 ? 3 : tapped, false);
    tapped = -1;
  });
  for (const type of ['pointerup', 'pointercancel', 'blur']) window.addEventListener(type, release);

  // Local X runs along the rear hinge. Local Y points towards the wall.
  const deckAngle = 0.146;
  const c = Math.cos(deckAngle),
    s = Math.sin(deckAngle);
  const across = [c * 0.001, s * 0.001, 0];
  const deck = (x, y, z) => [-0.575 + x * c - y * s, 0.437 + x * s + y * c, z];
  // Lift the stylus before swinging in, then lower it to the record surface.
  // A single reversible path keeps rapid play/pause clicks continuous.
  function poseArm() {
    const yaw = deckAngle - 0.55 * ease((cue - 0.2) / 0.58);
    // Keep clearance under the closed cover even if it shuts mid-swing.
    // The final pitch still seats the stylus 8.7 mm above its rest height.
    const lift = 0.078 * ease(cue / 0.2) - 0.0403 * ease((cue - 0.78) / 0.22);
    const x = Math.cos(yaw),
      y = Math.sin(yaw);
    const a = Math.cos(lift),
      b = Math.sin(lift);
    // Rotate around the deck's local X axis, then swing around world Z.
    arm.set([
      x * c + y * a * s,
      y * c - x * a * s,
      b * s,
      x * s - y * a * c,
      y * s + x * a * c,
      -b * c,
      -y * b,
      x * b,
      a,
    ]);
  }
  function place(project, still) {
    // A generous hit target centred on the physical toggle at the base.
    project(lamp, [0.777, 0.69, 0.898], [0.001, 0, 0], [0, 0, -0.001]);
    project(camera, [-0.616, 0.008, 0.88], [0.000802, 0.000598, 0], [0, 0, -0.001]);
    project(keyboard, [-0.168, 0.314, 0.794], [0.001, 0, 0], [0, -0.001, -0.00019]);
    project(disc, deck(-0.1992, 0.1548, 0.819), across, [s * 0.001, -c * 0.001, 0]);
    if (still) {
      // The still-render cutout has its bearing 24 mm across and 60 mm down.
      const right = pivot.map((_, i) => 0.001 * (arm[i] * c + arm[i + 3] * s));
      const down = pivot.map((_, i) => 0.001 * (arm[i] * s - arm[i + 3] * c));
      project(
        tonearm,
        pivot.map((v, i) => v - 24 * right[i] - 60 * down[i]),
        right,
        down
      );
    }
    const co = Math.cos(tilt),
      si = Math.sin(tilt);
    // Hit the inside face when raised and the outside face when closed.
    const corner = (x, y, z) => deck(x, 0.176 + y * co - z * si, 0.795 + y * si + z * co);
    const down = 0.000217 * co + 0.000976 * si;
    const depth = 0.000992 * co - 0.000137 * si;
    const vertical = [-s * down, c * down, 0.000217 * si - 0.000976 * co];
    const thickness = [-s * depth, c * depth, 0.000992 * si + 0.000137 * co];
    project(lid, corner(-0.211, -0.069 + 0.056 * position, 0.332 + 0.007 * position), across, vertical);
    project(front, corner(-0.211, -0.069, 0.332), across, thickness);
    project(side, corner(0.211, -0.069, 0.332), thickness, vertical);
  }
  function update(now, visible) {
    const dt = Math.max(0, now - (last ?? now));
    last = now;
    switchTravel = reduced.matches ? +lampOn : clamp(switchTravel + ((lampOn ? 1 : -1) * dt) / 185);
    // The circuit closes halfway through the throw. The filament trails it.
    const contact = switchTravel >= 0.5;
    light = reduced.matches ? +lampOn : clamp(light + dt * (contact ? 1 / 190 : -1 / 260));
    position = reduced.matches ? +closed : clamp(position + ((closed ? 1 : -1) * dt) / 560);
    tilt = 1.344 * ease(position);
    if (cue !== +playing) {
      cue = reduced.matches ? +playing : clamp(cue + ((playing ? 1 : -1) * dt) / 960);
      poseArm();
    }
    // Hide the rotating detail as the cover crosses the line of sight.
    disc.toggleAttribute('data-covered', position > 0.65);
    keys.fill(0);
    let moving =
      position !== +closed || cue !== +playing || switchTravel !== +lampOn || light !== +lampOn;
    if (held !== -1) {
      const travel = clamp((now - pressed) / 48) * (1 - clamp((now - released) / 118));
      keys[held] = 1 - (1 - travel) ** 2;
      keyboard.style.setProperty('--press', keys[held]);
      if (now >= released + 118) held = -1;
      else moving ||= now < pressed + 48 || Number.isFinite(released);
    }
    return moving && visible;
  }
  return {
    keys,
    place,
    update,
    pivot,
    arm,
    get rocker() {
      return ease(switchTravel);
    },
    get lamp() {
      return ease(light);
    },
    get tilt() {
      return tilt;
    },
  };
}
