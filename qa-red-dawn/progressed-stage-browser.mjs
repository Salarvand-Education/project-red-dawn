import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { EXPEDITIONS } from '../src/gameplay/TerraformBalance.js';

// npm run build:standalone && node qa-red-dawn/progressed-stage-browser.mjs
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const html = await readFile(process.env.RD_EXACT_SOLO ?? 'dist/solo-standalone.html');
const live = process.env.RD_PROGRESSED_LIVE ? await readFile(process.env.RD_PROGRESSED_LIVE) : null;
const before = process.env.RD_PROGRESSED_BASELINE ? await readFile(process.env.RD_PROGRESSED_BASELINE) : null;
const dir = process.env.RED_DAWN_SCREENSHOT_DIR ?? 'artifacts';
await mkdir(dir, { recursive: true });
const server = createServer((req, res) => {
  const path = new URL(req.url, 'http://localhost').pathname;
  const body = path === '/before' ? before : path === '/live' ? live : html;
  res.writeHead(body ? 200 : 404, { 'content-type': 'text/html' }).end(body);
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const url = `http://127.0.0.1:${server.address().port}`;
const mobile = (width, height) => ({ viewport: { width, height }, screen: { width, height },
  isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36' });
const idle = { version: 4, savedAt: 1700000000000,
  player: { x: 27, z: 19, yaw: 0, pitch: -.13, jetpackUnlocked: true, jetpackFuel: 100 },
  environment: { dayTime: .82, dayCount: 2 }, stats: { oxygen: 100, hydration: 100, health: 100 },
  terraform: { schema: 1, stage: 0, values: {} }, buildings: [{ kind: 'wind_turbine', x: 27, z: 16 }],
  inventory: { items: {} }, resources: [],
  expeditions: { schema: 1, progress: { 'mast-baseline': { step: EXPEDITIONS.find(route => route.id === 'mast-baseline').steps.length } } } };
const urgent = { ...idle, stats: { ...idle.stats, oxygen: 18 } };
const active = { ...idle, player: { ...idle.player, x: 24, z: 13 }, expeditions: { schema: 1, active: 'mast-baseline', progress: { 'mast-baseline': { step: 0 } } } };
const activeUrgent = { ...active, stats: { ...urgent.stats, oxygen: 22 } };
const activeWithoutWind = { ...activeUrgent, buildings: [] };
const activeLong = { ...active, expeditions: { ...active.expeditions, progress: { 'mast-baseline': { step: 1 } } } };
const cases = [
  ['idle-urgent-440', mobile(260, 440), urgent], ['idle-native-440', mobile(440, 260), idle],
  ['idle-urgent-480', mobile(260, 480), urgent], ['idle-urgent-500', mobile(260, 500), urgent],
  ['idle-urgent-native-500', mobile(500, 260), urgent], ['idle-urgent-520', mobile(260, 520), urgent],
  ['idle-urgent-560', mobile(280, 560), urgent], ['active-440', mobile(260, 440), active],
  ['active-urgent-440', mobile(260, 440), activeUrgent], ['active-urgent-native-440', mobile(440, 260), activeUrgent],
  ['active-long-440', mobile(260, 440), activeLong], ['active-no-wind-440', mobile(260, 440), activeWithoutWind], ['active-urgent-480', mobile(260, 480), activeUrgent],
  ['active-urgent-500', mobile(260, 500), activeUrgent], ['active-urgent-560', mobile(280, 560), activeUrgent],
];
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH,
  args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const visibleLayout = page => page.evaluate(() => {
  const r = id => document.getElementById(id).getBoundingClientRect();
  const toast = r('toast'), cue = r('urgent-guide'), mission = r('mission');
  const suit = r('telemetry'), clock = r('clock'), compass = r('compass'), pause = r('open-pause'), prompt = r('prompt');
  const field = document.getElementById('field-feedback');
  const rotated = matchMedia('(orientation:portrait)').matches;
  const overlap = (a, b) => a.width && b.width && a.height && b.height
    && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
  return {
    toastOccludes: Object.entries({ cue, mission, clock, compass, pause, prompt }).filter(([, box]) => overlap(box, toast)).map(([id]) => id),
    cueGap: rotated ? Math.min(cue.top - suit.bottom, mission.top - cue.bottom) : Math.min(cue.left - suit.right, mission.left - cue.right),
    fieldActive: Boolean(field && getComputedStyle(field).position === 'absolute' && prompt.width && prompt.height),
    toastPosition: getComputedStyle(document.getElementById('toast')).position,
    cueVisible: cue.width > 0 && cue.height > 0,
    toastVisible: toast.width > 0 && toast.height > 0,
  };
});
const measure = locator => locator.evaluate(el => {
  const box = el.getBoundingClientRect();
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  const element = document.elementFromPoint(x, y);
  const hits = [];
  for (const dx of [.16, .5, .84]) for (const dy of [.15, .5, .85]) {
    const hit = document.elementFromPoint(box.x + box.width * dx, box.y + box.height * dy);
    if (!el.contains(hit)) hits.push(hit?.closest('button')?.id || hit?.id || hit?.tagName || 'offscreen');
  }
  return { x, y, height: el.offsetHeight, width: el.offsetWidth, center: element?.closest('button')?.id || element?.tagName || '',
    receivesCenter: el.contains(element), hits };
});
try {
  const onlyBefore = Boolean(process.env.RD_PROGRESSED_BEFORE_ONLY);
  const groups = [[live && '/live', 'live'], [before && '/before', 'before'], ...(!onlyBefore ? [['/', 'candidate']] : [])];
  for (const [path, group] of groups) {
    if (!path) continue;
    for (const [name, profile, fixture] of cases) {
      if (process.env.RD_PROGRESSED_CASE && !name.includes(process.env.RD_PROGRESSED_CASE)) continue;
      if (group === 'live' && !['idle-urgent-440', 'active-urgent-440'].includes(name)) continue;
      const page = await browser.newPage(profile);
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      try {
        await page.addInitScript(save => {
          localStorage.setItem('project-red-dawn:save:v1', JSON.stringify(save));
          localStorage.setItem('project-red-dawn:settings:v1', JSON.stringify({ mute: true, pointerLock: false, shadows: false }));
        }, fixture);
        await page.goto(`${url}${path}`);
        await page.getByTestId('continue-game').tap();
        const stage = page.locator('#mission-details summary');
        await stage.waitFor();
        await page.locator('#fuel-row').waitFor();
        await page.locator(`[data-testid=expedition-status][data-idle=${fixture.expeditions.active ? 'false' : 'true'}]`).waitFor({ state: 'attached' });
        if (fixture !== activeWithoutWind) await page.locator('#objective-build[hidden]').waitFor({ state: 'attached', timeout: 8000 });
        else {
          await page.locator('#objective-build:not([hidden])').waitFor({ state: 'attached', timeout: 8000 });
          assert.equal(await page.locator('#objective-build').isVisible(), false, 'active route retains priority over the starter button');
        }
        if (fixture.expeditions.active && fixture !== activeLong) await page.getByTestId('expedition-action').waitFor({ timeout: 8000 });
        if (fixture.stats.oxygen < 25) await page.locator('#oxygen-note[data-tone=warn]').waitFor();
        if (group === 'candidate' && fixture.stats.oxygen < 25) {
          await page.locator('#toast[data-kind=resume]:not([hidden])').waitFor();
          if (name.startsWith('idle-urgent') && name.endsWith('500')) await page.locator('#prompt').filter({ hasText: 'Wind Turbine' }).waitFor();
        }
        const closed = await measure(stage);
        const layout = await visibleLayout(page);
        const activeCase = Boolean(fixture.expeditions.active);
        const decisive = name === 'idle-urgent-440' || name === 'active-urgent-440';
        if (decisive || name.startsWith('idle-urgent') && name.endsWith('500') || (group === 'candidate' && name === 'active-urgent-560')) await page.screenshot({ path: join(dir, `${group}-${name}-closed.png`) });
        console.log(group, name, { ...closed, ...layout });
        if (group === 'candidate') {
          assert.equal(closed.receivesCenter, true);
          assert.deepEqual(closed.hits, []);
          assert.ok(closed.height >= 44 && closed.width >= 44);
          if (fixture.stats.oxygen < 25) {
            assert.equal(layout.cueVisible, true);
            assert.ok(layout.cueGap >= 5, 'Landing pod cue clears both cards');
            assert.equal(layout.toastVisible, true, 'resume feedback is present during the geometry check');
            assert.equal(layout.toastPosition, 'fixed', 'the resume rail is independent of positioned prompt wrappers');
            if (process.env.RD_PROGRESSED_EXPECT_FIELD && name.startsWith('idle-urgent') && name.endsWith('500')) assert.equal(layout.fieldActive, true, 'exercise the positioned field wrapper');
            assert.deepEqual(layout.toastOccludes, [], 'new load rail does not cover the cue or upper controls');
          }
          if (activeCase && fixture !== activeLong) {
            const action = await measure(page.getByTestId('expedition-action'));
            assert.ok(action.height >= 44 && action.width >= 44);
            assert.deepEqual(action.hits, [], 'live route action keeps its own touch target');
          }
        }
        await page.touchscreen.tap(closed.x, closed.y);
        const opened = await stage.evaluate(el => el.parentElement.open);
        if (group === 'candidate') {
          assert.equal(opened, true, 'actual Stage center tap opens details');
          assert.ok(!(await visibleLayout(page)).toastOccludes.includes('mission'), 'load toast clears expanded details');
          if (decisive) await page.screenshot({ path: join(dir, `${group}-${name}-opened.png`) });
          const expanded = await measure(stage);
          assert.equal(expanded.receivesCenter, true, 'expanded summary receives the close tap');
          await page.touchscreen.tap(expanded.x, expanded.y);
          assert.equal(await stage.evaluate(el => el.parentElement.open), false);
          if (['active-urgent-440', 'active-urgent-native-440', 'active-no-wind-440'].includes(name)) {
            const action = await measure(page.getByTestId('expedition-action'));
            await page.touchscreen.tap(action.x, action.y);
            await page.getByTestId('expedition-current').filter({ hasText: 'Give the mast a steady supply' }).waitFor();
            assert.equal(await stage.evaluate(el => el.parentElement.open), false, 'separate route action did not toggle Stage details');
          }
        } else if ((decisive || name === 'active-urgent-native-440') && !closed.receivesCenter) {
          assert.equal(opened, false, 'prior center tap did not reach Stage details');
        }
        console.log(group, name, { opened });
        assert.deepEqual(errors, []);
      } finally { await page.close(); }
    }
  }
} finally {
  await browser.close();
  await new Promise(resolve => server.close(resolve));
}
