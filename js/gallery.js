export function setupGalleries(screenElement) {
  // The actual scrollTop is the single source of truth for both the grid and the reader.
  function installScrollbar(win) {
    const sheet = win.querySelector('.gallery-sheet');
    const content = sheet.querySelector('.window-body');
    const rail = document.getElementById('gallery-scrollbar').content.firstElementChild.cloneNode(true);
    sheet.append(rail);
    const track = rail.querySelector('.scroll-track');
    const thumb = track.firstElementChild;
    const [up, down] = rail.querySelectorAll('button');
    let viewport = content;
    let limit = 0,
      travel = 0,
      drag,
      timer;

    function sync() {
      const ratio = limit ? Math.max(0, Math.min(1, viewport.scrollTop / limit)) : 0;
      thumb.style.transform = 'translateY(' + ratio * travel + 'px)';
      track.setAttribute('aria-valuenow', Math.round(100 * ratio));
      up.disabled = ratio <= 0;
      down.disabled = ratio >= 1;
    }

    function measure() {
      const height = track.clientHeight;
      limit = Math.max(0, viewport.scrollHeight - viewport.clientHeight);
      const size = Math.min(
        height,
        Math.max(36, (height * viewport.clientHeight) / (viewport.scrollHeight || 1))
      );
      travel = limit ? height - size : 0;
      thumb.style.height = limit ? size + 'px' : '';
      track.tabIndex = limit ? 0 : -1;
      track.setAttribute('aria-disabled', String(!limit));
      sync();
    }

    const observer = new ResizeObserver(measure);
    function follow(target) {
      cancel();
      viewport.removeEventListener('scroll', sync);
      observer.disconnect();
      viewport = target;
      if (win.hidden) return;
      viewport.addEventListener('scroll', sync);
      track.setAttribute('aria-controls', viewport.id);
      observer.observe(track);
      observer.observe(viewport);
      if (viewport.firstElementChild) observer.observe(viewport.firstElementChild);
      measure();
    }

    function cancel() {
      drag = null;
      clearTimeout(timer);
    }
    rail.addEventListener('pointerdown', (event) => {
      if (!limit || !event.isPrimary || event.button !== 0) return;
      const button = event.target.closest('button');
      if (button?.disabled) return;
      event.preventDefault();
      const handle = button || track;
      handle.setPointerCapture(event.pointerId);
      viewport.focus({ preventScroll: true });
      if (button) {
        const step = button === up ? -54 : 54;
        const repeat = () => {
          if (button.disabled) return;
          viewport.scrollTop += step;
          timer = setTimeout(repeat, 58);
        };
        viewport.scrollTop += step;
        timer = setTimeout(repeat, 350);
      } else if (thumb.contains(event.target)) {
        drag = { id: event.pointerId, y: event.clientY, top: viewport.scrollTop };
      } else {
        viewport.scrollTop +=
          viewport.clientHeight * (event.clientY < thumb.getBoundingClientRect().top ? -0.9 : 0.9);
      }
    });
    track.addEventListener('pointermove', (event) => {
      if (drag?.id !== event.pointerId || !travel) return;
      viewport.scrollTop = drag.top + ((event.clientY - drag.y) * limit) / travel;
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'])
      rail.addEventListener(type, cancel);
    window.addEventListener('blur', cancel);
    window.addEventListener('desktop-leave', cancel);
    win.addEventListener('windowclose', () => follow(content));
    rail.addEventListener('click', (event) => {
      // Keyboard and assistive activation have no preceding pointerdown.
      if (event.detail === 0 && event.target.closest('button')) {
        viewport.scrollTop += event.target.closest('button') === up ? -54 : 54;
      }
    });
    rail.addEventListener(
      'wheel',
      (event) => {
        if (event.ctrlKey || !limit) return;
        event.preventDefault();
        viewport.scrollTop += event.deltaY * [1, 18, viewport.clientHeight][event.deltaMode];
      },
      { passive: false }
    );
    document.addEventListener('keydown', (event) => {
      // Reaching an end disables its arrow, which can return focus to the body.
      if (
        !limit ||
        !win.hasAttribute('data-active') ||
        document.body.dataset.view !== 'desktop' ||
        event.defaultPrevented ||
        event.target.closest('select, input, textarea, .phone') ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey
      )
        return;
      const step = {
        ArrowUp: -54,
        ArrowDown: 54,
        PageUp: -viewport.clientHeight * 0.9,
        PageDown: viewport.clientHeight * 0.9,
        Home: -limit,
        End: limit,
      }[event.key];
      if (step === undefined) return;
      event.preventDefault();
      viewport.scrollTop += step;
    });
    // A fresh window starts at the top. Back from a project keeps the selected row.
    win.addEventListener('windowopen', () => {
      content.scrollTop = 0;
      follow(content);
    });
    return follow;
  }

  const crt = screenElement.querySelector('.crt');
  const graphics = document.getElementById('graphics');
  const school = document.getElementById('school');
  const controls = graphics.querySelector('.reader-tools').cloneNode(true);
  controls.setAttribute('aria-label', 'Ovládání projektu');
  school.querySelector('.gallery-sheet').before(controls);
  for (const gallery of [graphics, school]) {
    setupReader(gallery, installScrollbar(gallery), screenElement, crt);
  }
}

function setupReader(gallery, follow, screenElement, crt) {
  const grid = gallery.querySelector('.project-grid');
  const tools = gallery.querySelector('.reader-tools');
  const reader = gallery.querySelector('.reader');
  const back = tools.querySelector('.projects-back');
  const prev = tools.querySelector('.page-prev');
  const next = tools.querySelector('.page-next');
  const picker = tools.querySelector('select');
  const counter = tools.querySelector('.page-picker span');
  const smaller = tools.querySelector('.zoom-out');
  const larger = tools.querySelector('.zoom-in');
  const scales = [1, 1.25, 1.5, 2, 2.5, 3];
  const projects = {
    'cestovni-denicek': {
      pages: ['Cestovní deníček', 'První spuštění', 'Seznamy na cestu', 'Ilustrace'],
      load: () => import('./travel-diary.js'),
    },
    'classic-fitness': {
      revision: 2,
      pages: [
        'Obálka',
        'Hlavní znak',
        'Stavba znaku',
        'Varianty loga',
        'Ochranná zóna',
        'Barevné varianty',
        'Chybné použití',
        'Paleta barev',
        'Teko',
        'Barlow',
        'Permanentka',
        'Vizualizace permanentky',
        'Instagram',
        'Tričko a lahev',
        'Animace – rotace znaku',
        'Animace – písmena a koruna',
        'Tiráž',
      ],
      photos: [1, 12, 13, 14],
      videos: [15, 16],
    },
  };

  let opener, pages, zoom, current, previousScroll, jumpTop, interactive, pending;
  gallery.addEventListener('windowopen', () => {
    for (const image of grid.querySelectorAll('img[data-src]')) {
      image.src = image.dataset.src;
      delete image.dataset.src;
    }
  });
  const visibleVideos = new Set();

  function playback(video) {
    const button = video.nextElementSibling;
    if (!visibleVideos.has(video) || button.classList.contains('paused')) {
      video.pause();
      return;
    }
    video.play().catch((error) => {
      // A low-power browser may require a tap even for silent inline video.
      if (error.name === 'NotAllowedError') showPlay(button, true);
    });
  }

  function showPlay(button, paused) {
    button.classList.toggle('paused', paused);
    button.setAttribute(
      'aria-label',
      (paused ? 'Přehrát' : 'Pozastavit') + ' – ' + button.dataset.title
    );
  }

  // One extra page rather than an entire viewport, which can span several
  // pages on a phone. Wait for actual visibility before requesting a video.
  const pageObserver = new IntersectionObserver(
    (entries) => {
      for (const { target, isIntersecting } of entries) {
        if (target.parentElement !== pages) continue;
        const media = target.firstElementChild;
        if (isIntersecting) {
          if (!media.src) media.src = media.dataset.src;
          const ahead = target.nextElementSibling?.firstElementChild;
          if (ahead instanceof HTMLImageElement && !ahead.src) ahead.src = ahead.dataset.src;
        }
        if (!(media instanceof HTMLVideoElement)) continue;
        if (isIntersecting) visibleVideos.add(media);
        else visibleVideos.delete(media);
        playback(media);
      }
    },
    { root: reader, rootMargin: '-2px 0px' }
  );

  function suspendReader() {
    interactive?.pause();
    pageObserver.disconnect();
    pageObserver.takeRecords();
    visibleVideos.forEach((video) => video.pause());
    visibleVideos.clear();
  }

  function observePages() {
    if (!pages || document.hidden || document.body.dataset.view !== 'desktop') return;
    if (interactive) interactive.resume();
    else for (const page of pages.children) pageObserver.observe(page);
  }

  window.addEventListener('desktop-leave', suspendReader);
  window.addEventListener('desktop-enter', observePages);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) suspendReader();
    else observePages();
  });

  function addPage(path, number, title, project) {
    const film = project.videos.includes(number);
    const page = document.createElement('div');
    page.className = 'reader-page';
    const media = document.createElement(film ? 'video' : 'img');
    const extension = film ? '.mp4' : project.photos.includes(number) ? '.avif' : '.svg';
    media.dataset.src = path + String(number).padStart(2, '0') + extension;
    if (project.revision) media.dataset.src += '?v=' + project.revision;
    page.append(media);
    if (film) {
      media.muted = media.defaultMuted = media.loop = media.playsInline = true;
      media.preload = 'metadata';
      media.setAttribute('aria-label', title);
      const toggle = document.createElement('button');
      toggle.type = 'button';
      toggle.className = 'play-logo';
      toggle.dataset.title = title;
      showPlay(toggle, false);
      toggle.addEventListener('click', () => {
        showPlay(toggle, !toggle.classList.contains('paused'));
        playback(media);
      });
      page.append(toggle);
    } else {
      media.alt = number + '. ' + title;
      media.decoding = 'async';
      media.draggable = false;
    }
    // The cover is always visible on entry. Start it before the first observer callback.
    if (number === 1) media.src = media.dataset.src;
    pages.append(page);
  }

  function select(index) {
    current = picker.selectedIndex = index;
    counter.textContent = index + 1 + ' / ' + pages.childElementCount;
    prev.disabled = index === 0;
    next.disabled = index === pages.childElementCount - 1;
  }
  function jump(index) {
    const target = pages?.children[index];
    if (!target) return;
    select(index);
    reader.scrollTop = target.offsetTop - pages.firstElementChild.offsetTop;
    // On a phone the last two or three pages can share the same scroll position.
    jumpTop = reader.scrollTop;
  }
  function resize(level) {
    zoom = level;
    smaller.disabled = level === 0;
    larger.disabled = level === scales.length - 1;
    pages.style.setProperty('--zoom', scales[level]);
    jump(current);
    reader.scrollLeft = (reader.scrollWidth - reader.clientWidth) / 2;
  }
  reader.addEventListener('scroll', () => {
    if (!pages || reader.scrollTop === jumpTop) return;
    jumpTop = null;
    // Responsive project boards can have different heights. Also handle the
    // last short page, where scrolling cannot align its top with the reader.
    const atEnd =
      reader.scrollTop > 0 && reader.scrollTop + reader.clientHeight >= reader.scrollHeight - 1;
    let index = pages.childElementCount - 1;
    if (!atEnd && index > 0) {
      const first = pages.firstElementChild;
      if (interactive) {
        const midpoint = reader.scrollTop + Math.min(reader.clientHeight, first.offsetHeight) / 2;
        while (index > 0 && pages.children[index].offsetTop - first.offsetTop > midpoint) index--;
      } else {
        const step = pages.children[1].offsetTop - first.offsetTop;
        if (!step) return;
        index = Math.round(reader.scrollTop / step);
      }
    }
    if (index !== current && pages.children[index]) select(index);
  });
  picker.addEventListener('change', () => {
    jump(picker.selectedIndex);
    reader.focus({ preventScroll: true });
  });
  prev.addEventListener('click', () => jump(current - 1));
  next.addEventListener('click', () => jump(current + 1));
  smaller.addEventListener('click', () => resize(zoom - 1));
  larger.addEventListener('click', () => resize(zoom + 1));
  gallery.addEventListener('keydown', (event) => {
    if (
      !pages ||
      event.target.closest('select, input, textarea, .phone') ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey
    )
      return;
    const delta = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!delta) return;
    event.preventDefault();
    jump(current + delta);
  });

  grid.addEventListener('click', async (event) => {
    const card = event.target.closest('[data-project]');
    if (!card || pages || pending) return;
    const project = projects[card.dataset.project];
    if (!project) return;
    let module;
    if (project.load) {
      const request = (pending = {});
      const caption = card.querySelector('small');
      caption.dataset.original ??= caption.textContent;
      caption.textContent = caption.dataset.original;
      card.setAttribute('aria-busy', 'true');
      try {
        module = await project.load();
        await module.loadStyles();
      } catch {
        if (request === pending) caption.textContent = 'Načtení se nezdařilo. Zkus to znovu.';
        return;
      } finally {
        if (pending === request) {
          pending = null;
          card.removeAttribute('aria-busy');
        } else module = null;
      }
      if (!module) return;
    }
    previousScroll = grid.parentElement.scrollTop;
    opener = card;
    reader.setAttribute('aria-label', card.innerText.trim());
    grid.hidden = true;
    tools.hidden = reader.hidden = false;
    // Share the window's stacking context so the pages can sit above the glass.
    gallery.append(crt);
    pages = document.createElement('div');
    pages.className = 'reader-pages';
    reader.append(pages);
    project.pages.forEach((title, i) => picker.add(new Option(i + 1 + '. ' + title)));
    if (module) {
      interactive = module.mount(pages, reader, jump);
    } else {
      const path = './assets/graphics/' + card.dataset.project + '/';
      project.pages.forEach((title, i) => addPage(path, i + 1, title, project));
    }
    current = 0;
    resize(0);
    follow(reader);
    observePages();
    reader.focus({ preventScroll: true });
  });

  function closeProject() {
    pending = null;
    grid.querySelector('[aria-busy]')?.removeAttribute('aria-busy');
    if (!pages) return;
    screenElement.append(crt);
    suspendReader();
    interactive?.destroy();
    interactive = null;
    for (const video of reader.querySelectorAll('video')) {
      video.removeAttribute('src');
      video.load();
    }
    reader.replaceChildren();
    picker.replaceChildren();
    pages = null;
    tools.hidden = reader.hidden = true;
    grid.hidden = false;
    if (!gallery.hidden) {
      grid.parentElement.scrollTop = previousScroll;
      follow(grid.parentElement);
      opener.focus({ preventScroll: true });
    }
  }
  back.addEventListener('click', closeProject);
  gallery.addEventListener('windowclose', closeProject);
}
