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

const image = (name, alt = '', extension = 'png') =>
  `<img draggable="false" alt="${alt}" src="${root}${name}.${extension}">`;
const arrow = '<i class="trip-arrow" aria-hidden="true"></i>';
const label = (n, text) => `<p class="trip-label"><b>0${n}</b> ${text}</p>`;
const menu = categories
  .map(
    ([title, icon], index) =>
      `<button type="button" data-category="${index}">${image(icon)}<span>${title}</span></button>`
  )
  .join('');
const banner = image('homepage', 'Přidávej položky, na které nesmíš zapomenout, pomocí pluska.', 'svg');
const stepArt = (index) => image(...intro[index]);
const nextLabel = (index) => (index === intro.length - 1 ? 'Začínáme' : 'Další');

function boards() {
  return `
    <section class="trip-cover" aria-label="Cestovní deníček">
      <div class="trip-text">
        <p class="trip-kicker">${image('logo_appka', '', 'svg')}Aplikace pro Android</p>
        <h2>Cestovní<br>deníček</h2>
        <p>Co zařídit před odjezdem, kde přespat a kolik utratit? Deset seznamů pro jednu cestu.</p>
        <div class="trip-actions">
          <button type="button" data-demo>Vyzkoušet aplikaci ${arrow}</button>
        </div>
      </div>
      <div class="phone trip-film">
        <img src="${poster}" alt="Cyklistka projíždí horskou krajinou">
      </div>
      <p class="trip-caption">Android Studio <i></i> Java <i></i> Room</p>
    </section>
    <section class="trip-intro" aria-label="První spuštění">
      <h2>První spuštění</h2>
      <div class="trip-steps">
        ${intro.map((entry, index) => `<div>${image(...entry)}<span>${nextLabel(index)}</span></div>`).join('')}
      </div>
    </section>
    <section class="trip-lists" aria-label="Seznamy na cestu">
      <div class="trip-text">
        ${label(3, 'Deset kategorií')}
        <h2>Seznamy na cestu</h2>
        <p>Vyber kategorii, přidej vlastní položku a odškrtni si ji. Změny zůstanou v ukázce do zavření projektu.</p>
        <div class="trip-icons">${menu}</div>
      </div>
      <div class="trip-app">
        <div class="phone" role="group" aria-label="Interaktivní ukázka aplikace"></div>
        <button type="button" data-start>Spustit od začátku</button>
      </div>
    </section>
    <section class="trip-art" aria-label="Ilustrace">
      <div>${label(4, 'Vizuální prvky')}<h2>Ilustrace</h2></div>
      <div class="trip-prints">
        <figure>${banner}<figcaption>Úvodní obrázek kategorií</figcaption></figure>
        <figure>${image('plus_pan', 'Cestovatel ukazuje na přidání vzpomínky')}<figcaption>Nápověda pro přidání vzpomínky</figcaption></figure>
        <figure>${image('upload_image', 'Obrázek s horami a symbolem plus')}<figcaption>Přidání fotky</figcaption></figure>
        <figure>${image('logo_appka', 'Kompas', 'svg')}<figcaption>Ikona aplikace</figcaption></figure>
        <figure>${image('vyber', 'Lupa', 'svg')}<figcaption>Hledání</figcaption></figure>
      </div>
    </section>`;
}

// Only the phone on the third page is interactive. Lists live until the project closes.
export function mount(pages, reader, jump) {
  pages.classList.add('diary-pages');
  pages.innerHTML = boards();
  const [cover, , lists] = pages.children;
  const film = cover.querySelector('.trip-film img');
  const app = lists.querySelector('.trip-app');
  const phone = app.querySelector('.phone');
  const icons = lists.querySelectorAll('.trip-icons button');
  const records = categories.map(([, , ...items]) => items.map((text) => ({ text, checked: false })));
  let active = false;
  let coverVisible = false;
  let phoneVisible = false;
  let timer;
  let remaining;
  let started;
  let step;

  function scrollToPhone() {
    // Limit automatic scrolling to the viewer. Keep the restart action in sight when possible.
    const host = reader.getBoundingClientRect();
    const box = (app.offsetHeight <= host.height ? app : phone).getBoundingClientRect();
    if (box.top < host.top || box.bottom > host.bottom) {
      reader.scrollTop += box.top - host.top - Math.max(0, (host.height - box.height) / 2);
    }
    if (box.left < host.left || box.right > host.right) {
      reader.scrollLeft += box.left - host.left - (host.width - box.width) / 2;
    }
  }

  function draw(markup, focus = true, category = -1) {
    stopTimer();
    for (const button of icons) {
      button.setAttribute('aria-pressed', String(Number(button.dataset.category) === category));
    }
    phone.innerHTML = `<div class="trip-view">${markup}</div>`;
    if (focus) {
      phone.querySelector('button')?.focus({ preventScroll: true });
      scrollToPhone();
    }
  }

  function stopTimer() {
    if (!timer) return;
    clearTimeout(timer);
    timer = null;
    remaining = Math.max(0, remaining - (performance.now() - started));
  }

  function syncSplash() {
    const source = active && coverVisible && !reduce.matches ? splash : poster;
    if (film.getAttribute('src') !== source) film.src = source;
    if (step !== 0) return;
    const play = active && phoneVisible;
    const introFilm = phone.querySelector('.trip-film img');
    introFilm.src = play && !reduce.matches ? splash : poster;
    if (play && !timer) {
      started = performance.now();
      timer = setTimeout(() => showStep(1), remaining);
    } else if (!play) stopTimer();
  }

  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.target === film) coverVisible = entry.isIntersecting;
        if (entry.target === phone) phoneVisible = entry.isIntersecting;
      }
      syncSplash();
    },
    { root: reader }
  );
  observer.observe(film);
  observer.observe(phone);
  reduce.addEventListener('change', syncSplash);

  function showStep(index) {
    step = index;
    if (index > intro.length) {
      showMenu();
    } else if (index > 0) {
      draw(`<div class="trip-screen">
          ${stepArt(index - 1)}
          <button type="button" data-next>${nextLabel(index - 1)}</button>
          <button type="button" data-skip>Přeskočit</button>
        </div>`);
    } else {
      draw(`<button type="button" data-next class="trip-film" aria-label="Pokračovat na úvodní obrazovku">
        <img src="${poster}" alt="Cyklistka projíždí horskou krajinou">
      </button>`);
      remaining = 3003;
      syncSplash();
    }
  }

  function showMenu() {
    step = null;
    draw(`<div class="trip-home">${banner}<div class="trip-categories">${menu}</div></div>`);
  }

  let items;
  function showList(index, focus = true) {
    step = null;
    items = records[index];
    draw(
      `<div class="trip-list">
      <header><button type="button" data-menu aria-label="Zpět na kategorie">${arrow}</button>
        <strong>${categories[index][0]}</strong></header>
      <ul aria-label="Položky"></ul>
      <form><input type="text" aria-label="Nová položka" placeholder="Přidej novou položku" required maxlength="160" autocomplete="off">
        <button aria-label="Přidat položku" type="submit">+</button></form>
    </div>`,
      focus,
      index
    );
    renderRows();
  }

  function renderRows() {
    const list = phone.querySelector('ul');
    list.replaceChildren();
    for (const [index, item] of items.entries()) {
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

  function confirmDelete(button) {
    const overlay = document.createElement('div');
    overlay.className = 'trip-dialog';
    overlay.setAttribute('role', 'alertdialog');
    overlay.setAttribute('aria-label', 'Vymazání položky');
    overlay.innerHTML = `<div><strong>Vymazání položky</strong><p></p><span>Opravdu chceš položku smazat?</span>
      <div><button type="button">Zrušit</button><button type="button" data-confirm>Ano</button></div></div>`;
    const idx = Number(button.dataset.delete);
    overlay.querySelector('p').textContent = items[idx].text;
    const view = phone.firstElementChild;
    view.inert = true;
    phone.append(overlay);
    const cancel = overlay.querySelector('button');
    cancel.focus({ preventScroll: true });
    const close = (remove) => {
      overlay.remove();
      view.inert = false;
      if (remove) {
        items.splice(idx, 1);
        renderRows();
        phone.querySelector('input[type="text"]').focus({ preventScroll: true });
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
    const data = button.dataset;
    if ('demo' in data) {
      jump(2);
      showMenu();
    } else if ('start' in data) showStep(0);
    else if ('next' in data) showStep(step + 1);
    else if ('skip' in data || 'menu' in data) showMenu();
    else if ('category' in data) showList(Number(data.category));
    else if ('delete' in data) confirmDelete(button);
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
    items.push({ text, checked: false });
    input.value = '';
    renderRows();
    const list = phone.querySelector('ul');
    list.scrollTop = list.scrollHeight;
  });
  pages.addEventListener('change', (event) => {
    const checkbox = event.target;
    if (!checkbox.matches('[data-item]')) return;
    items[checkbox.dataset.item].checked = checkbox.checked;
  });

  showList(0, false);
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
      reduce.removeEventListener('change', syncSplash);
    },
  };
}
