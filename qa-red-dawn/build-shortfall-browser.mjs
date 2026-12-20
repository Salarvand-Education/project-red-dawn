import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join } from 'node:path';

// npm run build:standalone && node qa-red-dawn/build-shortfall-browser.mjs
// Optional: RD_BASELINE_SOLO=<unmodified standalone HTML> captures matched before pictures.
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const candidate = await readFile(process.env.RD_EXACT_SOLO ?? 'dist/solo-standalone.html');
const baseline = process.env.RD_BASELINE_SOLO ? await readFile(process.env.RD_BASELINE_SOLO) : null;
const screenshots = process.env.RED_DAWN_SCREENSHOT_DIR ?? 'artifacts';
await mkdir(screenshots, { recursive: true });

const server = createServer((request, response) => {
  const html = request.url === '/candidate' ? candidate : request.url === '/baseline' ? baseline : null;
  response.writeHead(html ? 200 : 404, { 'content-type': 'text/html', 'cache-control': 'no-store' });
  response.end(html);
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const url = `http://127.0.0.1:${server.address().port}`;
const saveKey = 'project-red-dawn:save:v1';
const settingsKey = 'project-red-dawn:settings:v1';
let browser;
try {
  browser = await chromium.launch({ executablePath: process.env.CHROME_PATH,
    args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const setup = async (profile, route, save) => {
    const context = await browser.newContext(profile);
    await context.addInitScript(({ saveKey, settingsKey, save }) => {
      if (save) localStorage.setItem(saveKey, JSON.stringify(save));
      localStorage.setItem(settingsKey, JSON.stringify({ pointerLock: false, shadows: false, mute: true }));
    }, { saveKey, settingsKey, save });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.setDefaultTimeout(10_000);
    await page.goto(`${url}/${route}`);
    return { context, page, errors, hit: locator => profile.hasTouch ? locator.tap() : locator.click() };
  };
  const desktop = { viewport: { width: 1280, height: 720 } };
  const compact = { viewport: { width: 640, height: 300 }, screen: { width: 640, height: 300 },
    isMobile: true, hasTouch: true,
    userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36' };

  // Capture a real v4 save, then edit only fixture inventory in isolated contexts.
  const fresh = await setup(desktop, 'candidate');
  await fresh.hit(fresh.page.getByTestId('deploy'));
  await fresh.hit(fresh.page.getByTestId('open-pause'));
  await fresh.hit(fresh.page.getByTestId('save-game'));
  const freshSave = await fresh.page.evaluate(key => JSON.parse(localStorage.getItem(key)), saveKey);
  assert(freshSave?.inventory.items.iron >= 4);
  assert.deepEqual(fresh.errors, []);
  await fresh.context.close();

  const short = structuredClone(freshSave);
  short.inventory.items.iron = 2;
  delete short.inventory.items.silicon;
  delete short.inventory.items.magnesium;
  const oneMissing = structuredClone(freshSave);
  delete oneMissing.inventory.items.silicon;

  async function check({ route, name, profile, save, expected, enabled, secondary }) {
    const { context, page, errors, hit } = await setup(profile, route, save);
    try {
      await hit(page.getByTestId('continue-game'));
      await hit(page.locator('#objective-build'));
      const select = page.locator('#select-structure');
      const footer = page.locator('#build-detail .build-footer');
      const hint = footer.locator('p');
      const hintText = async () => (await hint.innerText()).replaceAll('\u00a0', ' ');
      assert.equal(await hintText(), expected);
      assert.equal(await select.isEnabled(), enabled);
      if (route === 'candidate') {
        assert.equal(await hint.getAttribute('id'), 'build-placement-hint');
        assert.equal(await select.getAttribute('aria-describedby'), 'build-placement-hint');
      }
      await footer.scrollIntoViewIfNeeded();
      const bounds = await footer.boundingBox();
      assert(bounds && bounds.x >= 0 && bounds.y >= 0 && bounds.x + bounds.width <= profile.viewport.width + 1);
      assert(bounds.y + bounds.height <= profile.viewport.height + 1);
      if (name) await page.screenshot({ path: join(screenshots, `${name}.png`), animations: 'disabled' });
      if (secondary) {
        await hit(page.getByTestId('build-solar_panel'));
        assert.match(await hintText(), /^Unlocks at /);
        assert.equal(await select.isDisabled(), true);
        await hit(page.getByTestId('build-wind_turbine'));
        assert.equal(await hintText(), expected);
      }
      if (profile.hasTouch && route === 'candidate') {
        await hit(page.getByTestId('build-crafting_station'));
        assert.equal(await hintText(), 'Missing: 2 Iron · 2 Silicon · 1 Magnesium');
        await hint.scrollIntoViewIfNeeded();
        const textFits = await hint.evaluate(p => p.scrollWidth <= p.clientWidth && p.getBoundingClientRect().bottom <= innerHeight);
        assert.equal(textFits, true);
        await page.screenshot({ path: join(screenshots, 'after-touch-three-materials.png'), animations: 'disabled' });
      }
      if (enabled) {
        await hit(select);
        await page.locator('#cancel-placement').waitFor({ state: 'visible' });
        await hit(page.locator('#cancel-placement'));
        await page.locator('#cancel-placement').waitFor({ state: 'hidden' });
      }
      assert.equal(await page.evaluate(key => localStorage.getItem(key), saveKey), JSON.stringify(save));
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  }

  const viewports = process.env.RD_DESKTOP_ONLY === '1' ? [['desktop', desktop]] : [['desktop', desktop], ['touch', compact]];
  for (const [size, profile] of viewports) {
    if (baseline) await check({ route: 'baseline', name: `before-${size}`, profile, save: short,
      expected: 'Missing materials.', enabled: false });
    await check({ route: 'candidate', name: `after-${size}`, profile, save: short,
      expected: 'Missing: 2 Iron · 1 Silicon', enabled: false, secondary: true });
  }
  await check({ route: 'candidate', profile: desktop, save: oneMissing,
    expected: 'Missing: 1 Silicon', enabled: false });
  await check({ route: 'candidate', name: 'enough-desktop', profile: desktop, save: freshSave,
    expected: 'Aim at dry, level ground to place.', enabled: true });
  console.log('Build shortfalls verified for selected viewports: exact deficits, lock precedence, sufficient stock, and unchanged saves.');
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
}
