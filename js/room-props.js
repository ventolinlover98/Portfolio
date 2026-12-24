// Centres of the 44 keycaps in the Blender model, in millimetres. The two
// wider keys keep their full travel even when pressed near either end.
const keyRows = [
  [-156,-88,-62,-9,46,78,152,179,207],
  [-156,-91,-63,-33,-6,22,50,79,153,180,207],
  [-156,-102,-74,-46,-19,8,36,63,90,153,180,207],
  [-120,-92,-64,-36,-8,19,46,73,101,152,179,207]
];
const keycaps = keyRows.flatMap((xs, row) => xs.map(x => ({
  x, y: [222,249,275,302][row], w: x === -9 ? 76 : x === 78 ? 34 : 23
})));
function keyAt(x, y) {
  return keycaps.findIndex(k => Math.abs(x-k.x) <= k.w/2+2 && Math.abs(y-k.y) <= 13.5);
}

function createRoomProps(wake, reduced) {
  const panel = document.querySelector('.props');
  const camera = panel.querySelector('.camera');
  const lid = panel.querySelector('.lid');
  const front = panel.querySelector('.lid-front');
  const side = panel.querySelector('.lid-side');
  const disc = panel.querySelector('.vinyl');
  const keyboard = panel.querySelector('.keys');
  const keys = new Float32Array(keycaps.length);
  const clamp = x => Math.max(0, Math.min(1, x));
  let held = -1, released = 0, pressed = 0;
  let closed = false, position = 0, tilt = 0, last;
  let playing = false, since = 0, angle = 0, currentAngle = 0;
  const speed = 2*Math.PI/1800; // 33⅓ RPM
  const phase = now => (angle + (playing ? (now-since)*speed : 0)) % (2*Math.PI);

  panel.addEventListener('click', e => {
    if (![lid,front,side].includes(e.target)) return;
    closed = !closed;
    lid.setAttribute('aria-expanded', String(!closed));
    disc.inert = closed;
    last = performance.now();
    wake();
  });
  disc.addEventListener('click', () => {
    if (closed) return;
    const now = performance.now();
    angle = phase(now);
    since = now;
    playing = !playing;
    disc.setAttribute('aria-pressed', String(playing));
    wake();
  });
  camera.addEventListener('click', () => {
    camera.classList.add('flashing');
    for (const animation of camera.getAnimations({subtree:true})) animation.currentTime = 0;
  });
  for (const type of ['animationend','animationcancel']) {
    camera.addEventListener(type, () => camera.classList.remove('flashing'));
  }

  function press(id, hold) {
    if (id < 0) return;
    held = id;
    pressed = performance.now();
    released = hold ? Infinity : pressed + 105;
    const k = keycaps[id];
    keyboard.style.setProperty('--key-x', (k.x+168-k.w/2)+'px');
    keyboard.style.setProperty('--key-y', (314-k.y-12)+'px');
    keyboard.style.setProperty('--key-w', k.w+'px');
    wake();
  }
  function release() {
    if (held === -1) return;
    released = Math.min(released, Math.max(pressed+100,performance.now()));
    wake();
  }
  // Wait for a tap on touch displays so a swipe to pan never presses a key.
  let tapped = -1;
  keyboard.addEventListener('pointerdown', e => {
    if (!e.isPrimary || e.button !== 0) return;
    const key = keyAt(e.offsetX-168,314-e.offsetY);
    tapped = e.pointerType === 'touch' ? key : -1;
    if (e.pointerType !== 'touch') press(key,true);
  });
  keyboard.addEventListener('click', e => {
    press(e.detail === 0 ? 3 : tapped,false);
    tapped = -1;
  });
  for (const type of ['pointerup','pointercancel','blur']) window.addEventListener(type,release);

  // Local X runs along the rear hinge. Local Y points towards the wall.
  const c = Math.cos(.146), s = Math.sin(.146);
  const across = [c*.001,s*.001,0];
  const deck = (x,y,z) => [-.575+x*c-y*s,.437+x*s+y*c,z];
  function place(project) {
    project(camera,[-.616,.008,.88],[.000802,.000598,0],[0,0,-.001]);
    project(keyboard,[-.168,.314,.794],[.001,0,0],[0,-.001,-.00019]);
    project(disc,deck(-.1992,.1548,.819),across,[s*.001,-c*.001,0]);
    const co = Math.cos(tilt), si = Math.sin(tilt);
    // Hit the inside face when raised and the outside face when closed.
    const corner = (x,y,z) => deck(x,.176+y*co-z*si,.795+y*si+z*co);
    const down = .000217*co+.000976*si;
    const depth = .000992*co-.000137*si;
    const vertical = [-s*down,c*down,.000217*si-.000976*co];
    const thickness = [-s*depth,c*depth,.000992*si+.000137*co];
    project(lid,corner(-.211,-.069+.056*position,.332+.007*position),across,vertical);
    project(front,corner(-.211,-.069,.332),across,thickness);
    project(side,corner(.211,-.069,.332),thickness,vertical);
  }
  function update(now, visible) {
    const dt = Math.max(0,now-(last ?? now));
    last = now;
    position = reduced.matches ? +closed : clamp(position + (closed ? 1 : -1)*dt/560);
    tilt = 1.344*position*position*(3-2*position);
    currentAngle = phase(now);
    keys.fill(0);
    let moving = position !== +closed;
    if (held !== -1) {
      const travel = clamp((now-pressed)/48) * (1-clamp((now-released)/118));
      keys[held] = 1-(1-travel)**2;
      keyboard.style.setProperty('--press',keys[held]);
      if (now >= released+118) held = -1;
      else moving ||= now < pressed+48 || Number.isFinite(released);
    }
    return moving && visible;
  }
  return {
    keys, place, update, disc,
    get tilt() { return tilt; },
    get angle() { return currentAngle; },
    get spinning() { return playing && !closed; }
  };
}
