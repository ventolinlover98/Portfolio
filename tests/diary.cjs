// node tests/diary.cjs http://127.0.0.1:4173/ webkit
const assert = require('node:assert/strict');
const { chromium, firefox, webkit } = require('playwright-core');
const [, , url = 'http://127.0.0.1:4173/', engine = 'chromium'] = process.argv;

async function checkDemo(section, activate) {
  await activate(section.locator('[data-demo]'));
  const phone = section.locator('.phone');
  const categories = phone.locator('[data-category]');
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
  await activate(section.locator('[data-confirm]'));
  await row.waitFor({ state: 'detached' });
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
  // Check clipping at normal zoom only. Zooming in allows intentional horizontal scrolling.
  for (const element of [reader, tools]) {
    assert(await element.evaluate((el) => el.scrollWidth <= el.clientWidth + 1), 'Horizontal overflow');
  }
  await activate(next);
  await picker.locator('option:nth-child(2):checked').waitFor({ state: 'attached' });
  assert(await reader.evaluate((el) => el.scrollTop > 0));
  await activate(prev);
  await picker.locator('option:first-child:checked').waitFor({ state: 'attached' });
  await picker.selectOption({ index: 3 });
  await tools.locator('.page-next:disabled').waitFor();
  await picker.selectOption({ index: 0 });
  await activate(tools.locator('.zoom-in'));
  await activate(tools.locator('.zoom-out'));
  await tools.locator('.zoom-out:disabled').waitFor();
  await checkDemo(sections.first(), activate);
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
