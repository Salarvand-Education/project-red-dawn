import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join } from 'node:path';

// npm run build:standalone && node qa-red-dawn/grid-battery-reserve-browser.mjs
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const html = await readFile(process.env.RD_EXACT_SOLO ?? 'dist/solo-standalone.html');
const screenshots = process.env.RED_DAWN_SCREENSHOT_DIR ?? 'artifacts';
await mkdir(screenshots, { recursive: true });
const server = createServer((request, response) => {
  response.writeHead(request.url === '/' ? 200 : 404, { 'content-type': 'text/html', 'cache-control': 'no-store' });
  response.end(request.url === '/' ? html : null);
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const url = `http://127.0.0.1:${server.address().port}/`;
const key = 'project-red-dawn:save:v1';
const desktop = { viewport: { width: 1280, height: 720 } };
const compact = { viewport: { width: 640, height: 300 }, screen: { width: 640, height: 300 }, hasTouch: true, isMobile: true,
  userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36' };
const fixture = {
  version: 4,
  savedAt: 1700000000000,
  player: { x: 18, z: 24, yaw: 0, pitch: -0.13 },
  stats: { oxygen: 85, hydration: 85, health: 100 },
  terraform: { schema: 1, stage: 1, values: { pressure: 64, heat: 50, oxygen: 0, water: 0, biomass: 0 } },
  resources: [],
  buildings: [{ kind: 'crafting_station', x: 18, z: 21, rotY: 0 },
    { kind: 'drill_t1', x: 25, z: 21, rotY: 0 }, { kind: 'solar_panel', x: 26, z: 17, rotY: 0 }],
  inventory: { items: {} },
};
let browser;
try {
  browser = await chromium.launch({ executablePath: process.env.CHROME_PATH,
    args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  async function check({ profile, dayTime, energy, load, expected, name }) {
    const save = { ...fixture, environment: { dayTime, dayCount: 2 },
      ...(energy === undefined ? {} : { gridBattery: { schema: 1, installed: true, energy } }) };
    const context = await browser.newContext(profile);
    try {
      await context.addInitScript(({ key, save }) => {
        localStorage.setItem(key, JSON.stringify(save));
        localStorage.setItem('project-red-dawn:settings:v1', JSON.stringify({ pointerLock: false, shadows: false, mute: true }));
      }, { key, save });
      const page = await context.newPage();
      page.setDefaultTimeout(10_000);
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.goto(url);
      const hit = locator => profile.hasTouch ? locator.tap() : locator.click();
      await hit(page.getByTestId('continue-game'));
      await hit(page.getByTestId('open-pause'));
      await hit(page.locator('#game-menu [data-open=grid]'));
      await page.getByTestId('grid-priority-summary').waitFor();
      const reserve = page.getByTestId('grid-battery-reserve');
      if (expected) {
        assert.match(await reserve.innerText(), expected);
        assert.match(await page.getByTestId('grid-priority-summary').innerText(), load);
        for (const part of [page.locator('#menu-title'), reserve]) {
          assert(await part.evaluate(node => new Promise(resolve => {
            const observer = new IntersectionObserver(([entry]) => {
              observer.disconnect();
              resolve(entry.intersectionRatio >= 0.95);
            });
            observer.observe(node);
          })), 'The title and reserve card must fit before scrolling');
        }
        if (name) await page.screenshot({ path: join(screenshots, `${name}.png`), animations: 'disabled' });
      } else assert.equal(await reserve.count(), 0);
      assert.equal(await page.evaluate(key => localStorage.getItem(key), key), JSON.stringify(save));
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  }
  await check({ profile: desktop, dayTime: 0.08 });
  await check({ profile: desktop, dayTime: 0.5, energy: 120, load: /12 kW available \/ 4 kW requested/,
    expected: /(?:40|41)% stored\. Charging\. Estimated time to full: (?:35|36) s at the current rate\./,
    name: 'battery-charging-desktop' });
  if (process.env.RD_DESKTOP_ONLY !== '1') await check({ profile: compact, dayTime: 0.08, energy: 120, load: /4 kW available \/ 4 kW requested/,
    expected: /(?:39|40)% stored\. Discharging\. Estimated time to empty: (?:29|30) s at the current draw\./,
    name: 'battery-discharging-touch' });
  await check({ profile: desktop, dayTime: 0.08, energy: 0, load: /0 kW available \/ 4 kW requested/,
    expected: /0% stored\. Empty\. Surplus power will recharge it\./ });
  const checks = process.env.RD_DESKTOP_ONLY === '1' ? 'desktop charge' : 'desktop charge and compact discharge';
  console.log(`Grid battery reserve browser checks passed: ${checks}, absent without a battery, empty fallback, and unchanged expedition saves.`);
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
}
