// node tests/diary.cjs http://127.0.0.1:4173/ webkit
const assert = require('node:assert/strict');
const { chromium, firefox, webkit } = require('playwright-core');
const [, , url = 'http://127.0.0.1:4173/', engine = 'chromium'] = process.argv;

async function checkDemo(lists, activate) {
  const phone = lists.locator('.phone');
  const categories = phone.locator('button[data-category]');
  await categories.nth(9).waitFor();
  assert.equal(await categories.count(), 10);
  await activate(categories.first());

  const input = phone.locator('input[type="text"]');
  const item = 'Mapa okolí';
  await input.fill(item);
  await input.press('Enter');
  const row = phone.locator('li').filter({ hasText: item });
  await row.waitFor();
  const checkbox = row.getByRole('checkbox');
  assert(!(await checkbox.isChecked()));
  await activate(checkbox);
  await row.getByRole('checkbox', { checked: true }).waitFor();
  await activate(row.locator('[data-delete]'));
  await activate(phone.locator('[data-confirm]'));
  await row.waitFor({ state: 'detached' });

  await activate(lists.locator('[data-start]'));
  // The intro may advance by itself. Advance it only if the film is still showing.
  await phone.locator('.trip-film, [data-skip]').first().waitFor();
  await phone.evaluate((el) => el.querySelector('.trip-film')?.click());
  await activate(phone.locator('[data-skip]'));
  await categories.nth(9).waitFor();
  assert.equal(await categories.count(), 10);
}

async function checkReader(win, activate) {
  const reader = win.locator('.reader');
  const sections = reader.locator('.diary-pages > section');
  await sections.nth(3).waitFor({ state: 'attached' });
  assert.equal(await sections.count(), 4);
  const glass = win.locator('.crt');
  assert.deepEqual(await glass.boundingBox(), await win.boundingBox());
  assert(
    await reader.evaluate((el) => {
      const overlay = el.closest('.gallery').querySelector('.crt');
      return Number(getComputedStyle(el).zIndex) > Number(getComputedStyle(overlay).zIndex);
    }),
    'The CRT overlay should sit below the project'
  );

  const tools = win.locator('.reader-tools');
  const picker = tools.locator('select');
  const next = tools.locator('.page-next');
  const prev = tools.locator('.page-prev');
  assert.equal(await picker.locator('option').count(), 4);
  assert(await prev.isDisabled());
  const cover = sections.first();
  const poster = cover.locator('.trip-film img');
  await poster.waitFor();
  await poster.evaluate((image) => image.decode());
  assert.match(await poster.getAttribute('src'), /\/splash\.webp(?:\?|$)/);
  assert.equal(await cover.locator('[data-start]').count(), 0);
  // Check clipping at normal zoom only. Zooming in allows intentional horizontal scrolling.
  for (const element of [reader, tools]) {
    assert(await element.evaluate((el) => el.scrollWidth <= el.clientWidth + 1), 'Horizontal overflow');
  }
  await activate(next);
  await picker.locator('option:nth-child(2):checked').waitFor({ state: 'attached' });
  assert(await reader.evaluate((el) => el.scrollTop > 0));
  const intro = sections.nth(1);
  assert.equal(await intro.locator('.trip-steps > div').count(), 4);
  assert.equal(
    await intro.locator('button, a[href], input, select, [role="button"], [data-step]').count(),
    0
  );
  assert.doesNotMatch(await intro.innerText(), /Vyber si obrazovku/i);
  await activate(prev);
  await picker.locator('option:first-child:checked').waitFor({ state: 'attached' });
  await picker.selectOption({ index: 3 });
  await tools.locator('.page-next:disabled').waitFor();
  const art = sections.nth(3);
  assert.equal(await art.locator('figure').count(), 5);
  const images = await art
    .locator('figure img')
    .evaluateAll((nodes) => nodes.map((img) => new URL(img.src).pathname.split('/').pop()));
  for (const name of ['homepage.svg', 'logo_appka.svg', 'vyber.svg']) {
    assert(images.includes(name), 'Missing illustration: ' + name);
  }
  await picker.selectOption({ index: 0 });
  await activate(tools.locator('.zoom-in'));
  await activate(tools.locator('.zoom-out'));
  await tools.locator('.zoom-out:disabled').waitFor();
  await activate(cover.locator('[data-demo]'));
  await picker.locator('option:nth-child(3):checked').waitFor({ state: 'attached' });
  await checkDemo(reader.locator('.diary-pages > .trip-lists'), activate);
}

async function check(browser, width, height) {
  const touch = width < 600;
  const page = await browser.newPage({
    viewport: { width, height },
    hasTouch: touch,
    isMobile: touch && engine !== 'firefox',
    reducedMotion: 'reduce',
  });
  const activate = (locator) => (touch ? locator.tap() : locator.click());
  const errors = [];
  const assets = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('response', (response) => {
    if (response.status() >= 400) errors.push(response.url());
  });
  page.on('request', (request) => {
    const path = new URL(request.url()).pathname;
    if (path.includes('/school/')) assets.push(path);
  });
  try {
    await page.goto(url);
    await activate(page.locator('.monitor'));
    await page.waitForSelector('body[data-view="desktop"] .screen:not([inert])');
    assert.deepEqual(assets, [], 'School assets loaded before the gallery opened');
    await activate(page.locator('.shortcut[aria-controls="school"]'));
    const win = page.locator('#school');
    const card = win.locator('[data-project="cestovni-denicek"]');
    await card.waitFor();
    assert(!assets.some((path) => /\/splash\.(mp4|svg)$/.test(path)), 'Animation requested on the grid');
    if (touch) await card.tap();
    else await card.press('Enter');
    await checkReader(win, activate);
    await activate(win.locator('.projects-back'));
    await card.waitFor();
    await page.locator('.screen > .crt').waitFor();
    await activate(card);
    await win.locator('.diary-pages').waitFor();
    await activate(win.locator('.close'));
    await win.waitFor({ state: 'hidden' });
    await page.locator('.screen > .crt').waitFor();
    assert.deepEqual(errors, []);
    console.log('Passed travel diary', engine, width, height);
  } finally {
    await page.close();
  }
}

async function run() {
  const type = { chromium, firefox, webkit }[engine];
  assert(type, 'Choose chromium, firefox or webkit');
  const browser = await type.launch(
    engine === 'chromium'
      ? process.env.CHROME_BIN
        ? { executablePath: process.env.CHROME_BIN }
        : { channel: 'chrome' }
      : {}
  );
  try {
    await check(browser, 1366, 768);
    await check(browser, 390, 844);
    await check(browser, 320, 690);
  } finally {
    await browser.close();
  }
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
