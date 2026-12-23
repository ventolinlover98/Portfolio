// The glass and the HTML desktop use the same camera as the Blender meshes.
// Keeping a single DOM tree preserves video, dragged icons, windows and focus.
(() => {
  const body = document.body;
  const canvas = document.querySelector('.scene');
  const poster = document.querySelector('.still');
  const enter = document.querySelector('.monitor');
  const exit = document.querySelector('.leave');
  const surface = document.querySelector('.projection');
  const bloom = document.querySelector('.bloom');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const clamp = x => Math.max(0, Math.min(1, x));
  const mix = (a,b,t) => a+(b-a)*t;
  const smooth = t => t*t*(3-2*t);
  const dot = (a,b) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
  const unit = v => v.map(x => x/Math.hypot(...v));
  const glass = [-.1729, .3885, 1.1263]; // upper left of the inner bezel
  const middle = [.0008, .3885, 1.0129];
  let width, height, render, lastTime, frame, lastFocus;
  let panX = 0, panY = 0, x = 0, y = 0, progress = 0, target = 0;

  function view(zoom) {
    // At rest aim just below the CRT, keeping the keyboard and desk in frame.
    const focal = Math.max(.99*height, Math.min(1.045*width,2.1*height));
    const shift = (render ? 1-zoom : 0)*Math.min(1, width/height);
    const start = [.55+x*.075*shift, -1.355, 1.426-y*.035*shift];
    const aim = [.008+x*.057*shift, .416, .881-y*.039*shift];
    const dir = unit(aim.map((a,i) => a-start[i]));
    const go = render ? zoom : 0;
    const forward = unit(dir.map((d,i) => mix(d, i===1 ? 1 : 0, go)));
    const right = unit([forward[1],-forward[0],0]);
    const up = [right[1]*forward[2], -right[0]*forward[2],
      right[0]*forward[1]-right[1]*forward[0]];
    const distance = Math.hypot(...aim.map((a,i) => a-start[i]));
    const end = Math.min(focal*.3474/width, focal*.2268/height)*.935;
    const radius = distance * Math.pow(end/distance, go);
    const eye = aim.map((a,i) => mix(a,middle[i],go) - forward[i]*radius);
    const f = render ? focal : Math.max(height*.99,width*1.045);
    const rows = [right,up,forward].map(axis => [...axis,-dot(axis,eye)]);
    const [r,u,d] = rows;
    const matrix = [];
    for (let k=0;k<4;k++) {
      matrix.push(r[k]*2*f/width, u[k]*2*f/height, d[k]*1.001-(k === 3 ? .02 : 0), d[k]);
    }
    function project(point, vector=false) {
      const [a,b,z] = rows.map(row => dot(row,point)+(vector ? 0 : row[3]));
      return [a*f+z*width/2, z*height/2-b*f, z];
    }
    const tl = project(glass), dx = project([.3474,0,0],true), dy = project([0,0,-.2268],true);
    if (!render) {
      // The fallback is a Cycles render made from exactly this starting camera.
      const centre = project(middle);
      const scale = Math.pow(distance/end,zoom);
      const tx = -x*width*.032*(1-zoom), ty = -y*height*.032*(1-zoom);
      const ox = tx+(width/2-centre[0]/centre[2])*scale*zoom;
      const oy = ty+(height/2-centre[1]/centre[2])*scale*zoom;
      poster.style.width = f*36/32.5+'px';
      poster.style.transform = `translate(-50%,-50%) translate(${ox}px,${oy}px) scale(${scale})`;
      for (const v of [tl,dx,dy]) {
        v[0] = (v[0]-width*.5*v[2])*scale+(width*.5+ox)*v[2];
        v[1] = (v[1]-height*.5*v[2])*scale+(height*.5+oy)*v[2];
      }
    }
    // Normalize the perspective transform, then fit the user's aspect ratio as
    // the bezel leaves the viewport. No change of document, no second boot.
    function transform(w,h,fit) {
      const depth = tl[2];
      const factor = (1-fit)/depth;
      const a = dx.map(v => v*factor/w), b = dy.map(v => v*factor/h);
      return 'matrix3d('+[a[0]+fit,a[1],0,a[2], b[0],b[1]+fit,0,b[2], 0,0,1,0,
        tl[0]*factor,tl[1]*factor,0,1].join(',')+')';
    }
    return { matrix,eye,transform };
  }

  function paint() {
    const zoom = smooth(progress);
    if (zoom === 1) return;
    const camera = view(zoom);
    const lit = body.classList.contains('ready');
    render?.(camera, lit ? 1 : 0, width, height);
    const box = camera.transform(347,227,0);
    enter.style.transform = box;
    bloom.style.transform = box;
    bloom.style.opacity = lit ? 1-smooth(clamp((zoom-.5)*2)) : 0;
    const fit = smooth(clamp((zoom-.93)/.07));
    // A tall phone screen would otherwise stretch to more than three times its width.
    const portrait = Math.min(1, width / (1.25 * height));
    surface.style.setProperty('--portrait', mix(portrait, 1, smooth(clamp((zoom-.55)/.4))));
    surface.style.transform = camera.transform(width,height,fit);
  }

  function settle() {
    if (target) {
      body.dataset.view = 'desktop';
      surface.inert = false;
      window.dispatchEvent(new Event('desktop-enter'));
      startDesktop().then(() => {
        if (body.dataset.view !== 'desktop') return;
        if (lastFocus?.isConnected && !lastFocus.closest('[hidden]')) lastFocus.focus({preventScroll:true});
        else screenElement.focus({preventScroll:true});
      });
    } else {
      body.dataset.view = 'room';
      enter.inert = false;
      if (keyboard) enter.focus({preventScroll:true});
    }
  }

  function tick(time) {
    frame = 0;
    const dt = Math.min(64, Math.max(0,time-lastTime));
    lastTime = time;
    const step = reduced.matches ? 1 : 1-Math.exp(-dt/145);
    const ease = (a,b) => Math.abs(a-b)<.001 ? b : mix(a,b,step);
    x = ease(x,panX);
    y = ease(y,panY);
    progress = reduced.matches ? target : clamp(progress+(target ? dt/985 : -dt/860));
    paint();
    if (progress === target && body.dataset.view === 'moving') settle();
    if (progress !== target || x !== panX || y !== panY) frame = requestAnimationFrame(tick);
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
    if (to) keyboard = byKey;
    else {
      window.dispatchEvent(new Event('desktop-leave'));
      enter.toggleAttribute('data-resting', true);
    }
    panX = panY = 0;
    target = to;
    body.dataset.view = 'moving';
    enter.inert = surface.inert = true;
    wake();
  }
  enter.addEventListener('click', e => travel(1,e.detail===0));
  exit.addEventListener('click', () => travel(0));
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && target) {
      e.preventDefault();
      travel(0);
    }
  });
  const edge = n => Math.sign(n)*smooth(clamp((Math.abs(n)-.48)/.52));
  window.addEventListener('pointermove', e => {
    if (body.dataset.view !== 'room' || e.pointerType === 'touch') return;
    enter.removeAttribute('data-resting');
    if (document.activeElement === enter) enter.blur();
    if (reduced.matches) return;
    panX = edge(2*e.clientX/width-1);
    panY = edge(2*e.clientY/height-1);
    if (x !== panX || y !== panY) wake();
  }, {passive:true});
  function reset() { panX=panY=0; wake(); }
  document.documentElement.addEventListener('pointerleave',reset);
  window.addEventListener('blur',reset);
  reduced.addEventListener('change',reset);
  function resize() {
    width = body.clientWidth;
    height = body.clientHeight;
    paint();
  }
  window.addEventListener('resize',resize);
  resize();

  async function load() {
    try {
      render = await createRoomRenderer(canvas);
      paint();
      body.classList.add('rendering');
    } catch (error) {
      console.warn('Using the rendered room:', error);
    }
  }
  canvas.addEventListener('webglcontextlost', e => {
    e.preventDefault();
    render = null;
    body.classList.remove('rendering');
    paint();
  });
  canvas.addEventListener('webglcontextrestored', load);
  load();
})();
