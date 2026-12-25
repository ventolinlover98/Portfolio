const root = './assets/school/cestovni-denicek/';
const splash = root + 'splash.svg';
const poster = root + 'splash.webp';
const reduce = matchMedia('(prefers-reduced-motion: reduce)');

// Only request the project stylesheet, font and illustrations when the card is opened.
let styles;
export function loadStyles() {
  if (!styles) {
    styles = new Promise((resolve, reject) => {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = root + 'diary.css';
      link.onload = resolve;
      link.onerror = () => {
        link.remove();
        styles = null;
        reject(new Error('Diary stylesheet unavailable'));
      };
      document.head.append(link);
    });
  }
  return styles;
}

// Category order and initial lists from the Android release, with spelling corrected.
const categories = [
  [
    'Než pojedu',
    'cas',
    'Platnost pasu nebo občanského průkazu',
    'Cestovní pojištění',
    'Léky a osobní hygiena',
  ],
  [
    'Nouzové kontakty',
    'pomoc',
    'Rodinné kontakty',
    'Pojišťovna',
    'Ambasáda',
    'Místní tísňová linka',
    'Kontakt na ubytování',
  ],
  [
    'Doprava',
    'autobus',
    'Řidičský průkaz',
    'Doprava z letiště',
    'Telefonní číslo na taxi',
    'Hotovost na mýto',
    'Parkování',
  ],
  ['Ubytování', 'postel', 'Adresa', 'Kontakt', 'Check-in'],
  ['Rozpočet', 'prasatko', 'Hotovost v místní měně'],
  ['Cestovní dokumenty', 'dokument', 'Pas', 'Občanský průkaz', 'Cestovní pojištění', 'Vízum'],
  ['Rezervace a vstupenky', 'listek', 'Památky', 'Restaurace', 'Program v okolí'],
  ['Suvenýry', 'darek', 'Rodiče', 'Kamarádi', 'Magnetka do sbírky'],
  ['Restaurace v okolí', 'jidlo', 'Doporučené podniky', 'Otevírací doba', 'Jídla, která chci ochutnat'],
  ['Můj list', 'list'],
];

const intro = [
  ['logo_intro_obrz', 'Cestovní deníček'],
  ['postava_pani', 'Vytvoř si seznam potřebných údajů ke svým cestám'],
  ['kufr_fotak', 'Už nikdy nezapomeň jedinou část svého plánu nebo potřebné věci na cestu'],
  ['notes', 'Vítej ve svém cestovním deníčku'],
];

const image = (name, alt = '') => `<img draggable="false" alt="${alt}" src="${root}${name}.png">`;
const arrow = '<i class="trip-arrow" aria-hidden="true"></i>';
const label = (n, text) => `<p class="trip-label"><b>0${n}</b> ${text}</p>`;
const menu = categories
  .map(
    ([title, icon], index) =>
      `<button type="button" data-category="${index}">${image(icon)}<span>${title}</span></button>`
  )
  .join('');
const banner = image('homepage', 'Přidávej položky, na které nesmíš zapomenout, pomocí pluska.');
const stepArt = (index) => image(...intro[index]);
const nextLabel = (index) => (index === intro.length - 1 ? 'Začínáme' : 'Další');

function boards() {
  return `
    <section class="trip-cover" aria-label="Cestovní deníček">
      <div class="trip-text">
        <p class="trip-kicker"><img src="${root}compass.webp" alt="">Aplikace pro Android</p>
        <h2>Cestovní<br>deníček</h2>
        <p>Co zařídit před odjezdem, kde přespat a kolik utratit? Deset seznamů pro jednu cestu.</p>
        <div class="trip-actions">
          <button type="button" data-demo>Vyzkoušet aplikaci ${arrow}</button>
          <button type="button" data-start>Spustit od začátku</button>
        </div>
      </div>
      <div class="phone" role="group" aria-label="Interaktivní ukázka aplikace"></div>
      <p class="trip-caption">Android Studio <i></i> Java <i></i> Room</p>
    </section>
    <section class="trip-intro" aria-label="První spuštění">
      ${label(2, 'Úvodní obrazovky')}
      <h2>První spuštění</h2>
      <p>Vyber si obrazovku a pokračuj z ní v aplikaci.</p>
      <div class="trip-steps">
        ${intro
          .map(
            (entry, index) => `
          <button type="button" data-step="${index}" aria-label="Otevřít obrazovku – ${entry[1]}">
            ${stepArt(index)}<span>${nextLabel(index)}</span>
          </button>`
          )
          .join('')}
      </div>
    </section>
    <section class="trip-lists" aria-label="Seznamy na cestu">
      <div class="trip-text">
        ${label(3, 'Deset kategorií')}
        <h2>Seznamy na cestu</h2>
        <p>Vyber kategorii, přidej vlastní položku a odškrtni si ji. Změny zůstanou v ukázce do zavření projektu.</p>
        <div class="trip-icons">${menu}</div>
      </div>
      <div class="phone" role="group" aria-label="Ukázka seznamu"></div>
    </section>
    <section class="trip-art" aria-label="Ilustrace">
      <div>${label(4, 'Vizuální prvky')}<h2>Ilustrace</h2></div>
      <div class="trip-prints">
        <figure>${banner}<figcaption>Úvodní obrázek kategorií</figcaption></figure>
        <figure>${image('plus_pan', 'Cestovatel ukazuje na přidání vzpomínky')}<figcaption>Nápověda pro přidání vzpomínky</figcaption></figure>
        <figure>${image('upload_image', 'Obrázek s horami a symbolem plus')}<figcaption>Přidání fotky</figcaption></figure>
        <figure><img alt="Kompas" src="${root}compass.webp"><figcaption>Ikona aplikace</figcaption></figure>
        <figure>${image('vyber', 'Lupa')}<figcaption>Hledání</figcaption></figure>
        <figure>${image('mracek', 'Obláček s nápisem Načítání')}<figcaption>Načítání</figcaption></figure>
      </div>
    </section>`;
}

// No network writes or local persistence. Both phones share the same in-memory lists.
export function mount(pages, reader, jump) {
  pages.classList.add('diary-pages');
  pages.innerHTML = boards();
  const [cover, , lists] = pages.children;
  const phone = cover.querySelector('.phone');
  const example = lists.querySelector('.phone');
  const records = categories.map(([, , ...items]) => items.map((text) => ({ text, checked: false })));
  let active = false;
  let visible = false;
  let animation;
  let paused = false;
  let timer;
  let remaining = 0;
  let started;
  let step = -1;

  function scrollToPhone(frame) {
    // Limit automatic scrolling to the document viewer, including when zoomed.
    const host = reader.getBoundingClientRect();
    const box = frame.getBoundingClientRect();
    if (box.top < host.top || box.bottom > host.bottom) {
      reader.scrollTop += box.top - host.top - Math.max(0, (host.height - box.height) / 2);
    }
    if (box.left < host.left || box.right > host.right) {
      reader.scrollLeft += box.left - host.left - (host.width - box.width) / 2;
    }
  }

  function draw(frame, markup, focus = true) {
    frame.innerHTML = `<div class="trip-view">${markup}</div>`;
    if (focus) {
      frame.querySelector('button')?.focus({ preventScroll: true });
      scrollToPhone(frame);
    }
  }

  function stopTimer() {
    if (!timer) return;
    clearTimeout(timer);
    timer = null;
    remaining = Math.max(0, remaining - (performance.now() - started));
  }

  function syncSplash() {
    if (!animation) return;
    const play = active && visible && !paused;
    const source = play ? splash : poster;
    if (animation.getAttribute('src') !== source) animation.src = source;
    if (play && step === 0 && !timer) {
      started = performance.now();
      timer = setTimeout(() => showStep(1), remaining);
    } else if (!play) stopTimer();
  }

  const observer = new IntersectionObserver(
    ([entry]) => {
      visible = entry.isIntersecting;
      syncSplash();
    },
    { root: reader }
  );
  observer.observe(phone);

  function showStep(index) {
    stopTimer();
    delete phone.dataset.list;
    step = index;
    animation = null;
    if (index === intro.length + 1) {
      showMenu(phone);
    } else if (index > 0) {
      draw(
        phone,
        `<div class="trip-screen">
          ${stepArt(index - 1)}
          <button type="button" data-next>${nextLabel(index - 1)}</button>
          <button type="button" data-skip>Přeskočit</button>
        </div>`
      );
    } else {
      paused = reduce.matches && index < 0;
      remaining = 3003;
      draw(
        phone,
        `<button type="button" data-next class="trip-film" aria-label="Pokračovat na úvodní obrazovku">
        <img src="${poster}" alt="Cyklistka projíždí horskou krajinou">
      </button>
      <button type="button" class="trip-toggle" aria-label="${paused ? 'Přehrát' : 'Pozastavit'} animaci" aria-pressed="${!paused}"></button>`,
        index === 0
      );
      animation = phone.querySelector('.trip-film img');
      syncSplash();
    }
  }

  function showMenu(frame) {
    if (frame === phone) {
      stopTimer();
      animation = null;
      step = intro.length + 1;
    } else {
      lists.querySelector('[aria-pressed="true"]')?.setAttribute('aria-pressed', 'false');
    }
    delete frame.dataset.list;
    draw(frame, `<div class="trip-home">${banner}<div class="trip-categories">${menu}</div></div>`);
  }

  function showList(frame, index, focus = true) {
    frame.dataset.list = index;
    if (frame === example) {
      for (const button of lists.querySelectorAll('.trip-icons button')) {
        button.setAttribute('aria-pressed', String(Number(button.dataset.category) === index));
      }
    }
    draw(
      frame,
      `<div class="trip-list">
      <header><button type="button" data-menu aria-label="Zpět na kategorie">${arrow}</button>
        <strong>${categories[index][0]}</strong></header>
      <ul aria-label="Položky"></ul>
      <form><input type="text" aria-label="Nová položka" placeholder="Přidej novou položku" required maxlength="160" autocomplete="off">
        <button aria-label="Přidat položku" type="submit">+</button></form>
    </div>`,
      focus
    );
    renderRows(frame);
  }

  function renderRows(frame) {
    const list = frame.querySelector('ul');
    list.replaceChildren();
    for (const [index, item] of records[frame.dataset.list].entries()) {
      const row = document.createElement('li');
      row.innerHTML = `<button type="button" data-delete="${index}">×</button>
        <label><span></span><input type="checkbox" data-item="${index}"></label>`;
      row.querySelector('span').textContent = item.text;
      row.querySelector('button').setAttribute('aria-label', 'Smazat – ' + item.text);
      row.querySelector('input').checked = item.checked;
      list.append(row);
    }
    if (!list.childElementCount) list.textContent = 'Zde zatím nic není.';
  }

  function refresh(frame) {
    for (const view of [phone, example]) {
      if (frame.dataset.list === view.dataset.list) renderRows(view);
    }
  }

  function confirmDelete(frame, button) {
    const overlay = document.createElement('div');
    overlay.className = 'trip-dialog';
    overlay.setAttribute('role', 'alertdialog');
    overlay.setAttribute('aria-label', 'Vymazání položky');
    overlay.innerHTML = `<div><strong>Vymazání položky</strong><p></p><span>Opravdu chceš položku smazat?</span>
      <div><button type="button">Zrušit</button><button type="button" data-confirm>Ano</button></div></div>`;
    const items = records[frame.dataset.list];
    const idx = Number(button.dataset.delete);
    overlay.querySelector('p').textContent = items[idx].text;
    const view = frame.firstElementChild;
    view.inert = true;
    frame.append(overlay);
    const cancel = overlay.querySelector('button');
    cancel.focus({ preventScroll: true });
    const close = (remove) => {
      overlay.remove();
      view.inert = false;
      if (remove) {
        items.splice(idx, 1);
        refresh(frame);
        frame.querySelector('input[type="text"]').focus({ preventScroll: true });
      } else button.focus({ preventScroll: true });
    };
    overlay.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        close(false);
      } else if (event.key === 'Tab') {
        event.preventDefault();
        (event.target === cancel ? cancel.nextElementSibling : cancel).focus();
      }
    });
    overlay.addEventListener('click', (event) => {
      if (event.target.closest('button')) close(event.target.hasAttribute('data-confirm'));
    });
    overlay.addEventListener('focusout', (event) => {
      if (overlay.isConnected && event.relatedTarget && !overlay.contains(event.relatedTarget)) {
        overlay.remove();
        view.inert = false;
      }
    });
  }

  pages.addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (!button) return;
    const frame = button.closest('.phone');
    const data = button.dataset;
    if ('demo' in data || 'skip' in data) showMenu(phone);
    if ('start' in data) showStep(0);
    if ('step' in data) {
      jump(0);
      showStep(1 + Number(data.step));
    }
    if ('next' in data) showStep(Math.max(1, step + 1));
    if (button.classList.contains('trip-toggle')) {
      paused = !paused;
      button.setAttribute('aria-pressed', String(!paused));
      button.setAttribute('aria-label', (paused ? 'Přehrát' : 'Pozastavit') + ' animaci');
      syncSplash();
    }
    if ('menu' in data) showMenu(frame);
    if ('category' in data) showList(frame || example, Number(data.category));
    if ('delete' in data) confirmDelete(frame, button);
  });
  pages.addEventListener('submit', (event) => {
    event.preventDefault();
    const input = event.target.querySelector('input');
    const text = input.value.trim();
    if (!text) {
      input.value = '';
      input.focus();
      return;
    }
    const frame = input.closest('.phone');
    records[frame.dataset.list].push({ text, checked: false });
    input.value = '';
    refresh(frame);
    const list = frame.querySelector('ul');
    list.scrollTop = list.scrollHeight;
  });
  pages.addEventListener('change', (event) => {
    const checkbox = event.target;
    if (!checkbox.matches('[data-item]')) return;
    const frame = checkbox.closest('.phone');
    const index = checkbox.dataset.item;
    records[frame.dataset.list][index].checked = checkbox.checked;
    for (const view of [phone, example]) {
      if (view.dataset.list === frame.dataset.list) {
        view.querySelectorAll('li input')[index].checked = checkbox.checked;
      }
    }
  });

  showStep(-1);
  showList(example, 0, false);
  return {
    pause() {
      active = false;
      syncSplash();
    },
    resume() {
      active = true;
      syncSplash();
    },
    destroy() {
      stopTimer();
      observer.disconnect();
    },
  };
}
