import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { EXPEDITIONS } from '../src/gameplay/TerraformBalance.js';

// npm run build:standalone && node qa-red-dawn/urgent-joystick-browser.mjs
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const candidate = await readFile(process.env.RD_EXACT_SOLO ?? 'dist/solo-standalone.html');
const baseline = process.env.RD_URGENT_BASELINE ? await readFile(process.env.RD_URGENT_BASELINE) : null;
const live = process.env.RD_URGENT_LIVE ? await readFile(process.env.RD_URGENT_LIVE) : null;
const artifacts = process.env.RED_DAWN_SCREENSHOT_DIR ?? 'artifacts';
await mkdir(artifacts, { recursive: true });
const server = createServer((request, response) => {
  const path = new URL(request.url, 'http://localhost').pathname;
  const body = path === '/baseline' ? baseline : path === '/live' ? live : candidate;
  response.writeHead(body ? 200 : 404, { 'content-type': 'text/html' }).end(body);
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const url = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH,
  args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const mobile = (width, height) => ({ viewport: { width, height }, screen: { width, height },
  isMobile: true, hasTouch: true,
  userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36' });
const save = { version: 4, savedAt: 1700000000000,
  player: { x: 27, z: 19, yaw: 0, pitch: -.13, jetpackUnlocked: true, jetpackFuel: 100 },
  environment: { dayTime: .82, dayCount: 2 }, stats: { oxygen: 18, hydration: 100, health: 100 },
  terraform: { schema: 1, stage: 0, values: {} }, buildings: [], inventory: { items: {} }, resources: [],
  expeditions: { schema: 1, progress: { 'mast-baseline': { step: EXPEDITIONS.find(route => route.id === 'mast-baseline').steps.length } } } };
const cases = [
  { name: 'native-440', profile: mobile(440, 260) },
  { name: 'rotated-440', profile: mobile(260, 440) },
  { name: 'rotated-440-power', profile: mobile(260, 440), powered: true },
  { name: 'native-440-power', profile: mobile(440, 260), powered: true },
  { name: 'rotated-480-power', profile: mobile(260, 480), powered: true },
  { name: 'native-440-by-280-power', profile: mobile(440, 280), powered: true },
  { name: 'rotated-560-power', profile: mobile(280, 560), powered: true },
  { name: 'native-640-power', profile: mobile(640, 300), powered: true },
  { name: 'native-440-normal', profile: mobile(440, 260), normal: true, powered: true },
];
const geometry = page => page.evaluate(() => {
  const r = id => document.getElementById(id).getBoundingClientRect();
  const joystick = r('joystick'), telemetry = r('telemetry'), warning = r('oxygen-note');
  const grid = document.querySelector('[data-testid=power-status]');
  const rotated = matchMedia('(orientation:portrait)').matches;
  const contains = (outer, inner) => inner.top >= outer.top - 1 && inner.bottom <= outer.bottom + 1
    && inner.left >= outer.left - 1 && inner.right <= outer.right + 1;
  return {
    rotated,
    clearance: rotated ? telemetry.left - joystick.right : joystick.top - telemetry.bottom,
    warningFits: contains(telemetry, warning),
    readingFits: contains(grid.getBoundingClientRect(), r('power-number')),
    stick: { x: joystick.left, y: joystick.top, width: joystick.width, height: joystick.height },
    powerContent: grid.scrollHeight, powerViewport: grid.clientHeight,
  };
});
const powerDetails = page => page.getByTestId('power-status');
const onlyBefore = Boolean(process.env.RD_URGENT_BEFORE_ONLY);
const seen = new Map();
try {
  for (const [path, group] of [[live ? '/live' : null, 'live'], [baseline ? '/baseline' : null, 'before'], ...(!onlyBefore ? [['/', 'candidate']] : [])]) {
    if (!path) continue;
    for (const { name, profile, powered, normal } of cases) {
      if (group === 'live' && !['rotated-440', 'rotated-440-power'].includes(name)) continue;
      const page = await browser.newPage(profile);
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      try {
        await page.addInitScript(fixture => {
          localStorage.setItem('project-red-dawn:save:v1', JSON.stringify(fixture));
          localStorage.setItem('project-red-dawn:settings:v1', JSON.stringify({ mute: true, pointerLock: false, shadows: false }));
        }, { ...save, terraform: powered ? { ...save.terraform, stage: 1, values: { pressure: 64, heat: 50 } } : save.terraform,
          // Include the actual dormant Solar Panel so the night note exercises the final scroll row.
          buildings: powered ? [{ kind: 'wind_turbine', x: 27, z: 16 }, { kind: 'solar_panel', x: 34, z: 19 }] : [],
          stats: { ...save.stats, oxygen: normal ? 100 : 18 } });
        await page.goto(`${url}${path}`);
        await page.getByTestId('continue-game').tap();
        await page.locator('#fuel-row').waitFor();
        await powerDetails(page).getByText(powered ? '5.7 / 0 kW' : '0 / 0 kW', { exact: true }).waitFor();
        if (group === 'candidate' && powered) assert.equal(await page.locator('#power-solar').evaluate(node => node.hidden), false, 'night solar is registered');
        if (!normal) await page.locator('#oxygen-note[data-tone=warn]').waitFor();
        if (name === 'rotated-440-power' || name === 'rotated-440') await page.locator('#toast').waitFor({ state: 'hidden' });
        const result = await geometry(page);
        if (name === 'rotated-560-power' && group === 'candidate') await page.screenshot({ path: join(artifacts, `${group}-${name}.png`) });
        console.log(group, name, result);
        if (group === 'before') seen.set(name, result);
        if (group !== 'candidate' && name === 'rotated-440-power') assert.ok(result.clearance < 0, 'prior card reaches joystick');
        if (name === 'rotated-440-power' || name === 'rotated-440') await page.screenshot({ path: join(artifacts, `${group}-${name}.png`) });
        if (group === 'candidate') {
          if (seen.has(name)) assert.deepEqual(result.stick, seen.get(name).stick, 'stick size and position do not change');
          if (!normal) {
            assert.ok(result.clearance >= 5, 'leave a visible gap above the joystick');
            assert.equal(result.warningFits, true, 'the full warning is visible without scrolling');
            assert.equal(result.readingFits, true, 'the power total is visible before scrolling');
          } else if (seen.has(name)) assert.equal(result.clearance, seen.get(name).clearance, 'healthy suit layout remains the same');
          const cdp = await page.context().newCDPSession(page);
          const { stick, rotated } = result;
          if (name === 'rotated-440-power' || name === 'native-440-power') assert.ok(result.powerContent > result.powerViewport, 'small powered sample exercises the scroll path');
          if (!normal && powered && result.powerContent > result.powerViewport) {
            const box = await powerDetails(page).boundingBox();
            const swipe = async direction => {
              const start = rotated ? { x: direction > 0 ? box.x + 4 : box.x + box.width - 4, y: box.y + box.height / 2 }
                : { x: box.x + box.width / 2, y: direction > 0 ? box.y + box.height - 4 : box.y + 4 };
              await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [start] });
              for (let amount = 8; amount <= 80; amount += 8) {
                const delta = direction * amount;
                const point = rotated ? { ...start, x: start.x + delta } : { ...start, y: start.y - delta };
                await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [point] });
              }
              await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
            };
            await swipe(1);
            await page.waitForFunction(() => {
              const grid = document.querySelector('[data-testid=power-status]');
              return grid.scrollTop >= grid.scrollHeight - grid.clientHeight - 1;
            }, undefined, { timeout: 2000 });
            const solarVisible = await page.locator('#power-solar').evaluate(note => {
              const grid = note.closest('[data-testid=power-status]').getBoundingClientRect();
              const range = document.createRange();
              range.selectNodeContents(note);
              const r = range.getBoundingClientRect();
              return r.top >= grid.top - 1 && r.bottom <= grid.bottom + 1 && r.left >= grid.left - 1 && r.right <= grid.right + 1;
            });
            assert.equal(solarVisible, true, 'last detail can be read after a swipe');
            assert.equal((await geometry(page)).warningFits, true, 'warning stays visible while power details scroll');
            if (name === 'rotated-440-power') await page.screenshot({ path: join(artifacts, `${group}-${name}-scrolled.png`) });
            await swipe(-1);
            await page.waitForFunction(() => document.querySelector('[data-testid=power-status]').scrollTop === 0, undefined, { timeout: 2000 });
          }
          const point = rotated ? { x: stick.x + stick.width - 7, y: stick.y + stick.height / 2 }
            : { x: stick.x + stick.width / 2, y: stick.y + 7 };
          await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
          await page.waitForFunction(() => document.querySelector('#joystick i').style.transform.startsWith('translate('));
          await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
          await page.waitForFunction(() => !document.querySelector('#joystick i').style.transform);
        }
        assert.deepEqual(errors, []);
      } finally { await page.close(); }
    }
  }
  if (!onlyBefore && baseline) {
    const preview = async path => {
      const page = await browser.newPage(mobile(260, 440));
      try {
        await page.addInitScript(() => localStorage.setItem('project-red-dawn:settings:v1', JSON.stringify({ mute: true, pointerLock: false, shadows: false })));
        await page.goto(`${url}${path}?coop-preview=1`);
        await page.getByTestId('deploy').tap();
        await powerDetails(page).waitFor();
        return await page.evaluate(() => {
          const suit = document.getElementById('telemetry');
          const note = document.getElementById('oxygen-note');
          // Exercise the warning selector without relying on live campaign state.
          note.dataset.tone = 'warn';
          return { panel: getComputedStyle(suit.firstElementChild).display,
            powerOverflow: getComputedStyle(suit.querySelector('.grid')).overflowY };
        });
      } finally { await page.close(); }
    };
    assert.deepEqual(await preview('/'), await preview('/baseline'), 'co-op preview excludes the short warning layout');
  }
} finally {
  await browser.close();
  await new Promise(resolve => server.close(resolve));
}
