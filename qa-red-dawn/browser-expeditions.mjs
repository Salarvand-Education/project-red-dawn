import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { BALANCE, EXPEDITIONS, EXPEDITION_SITES } from '../src/gameplay/TerraformBalance.js';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined,
  args: ['--no-sandbox', '--ignore-gpu-blocklist', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const url = process.env.RED_DAWN_URL ?? 'http://127.0.0.1:3005/';
const screenshot = process.env.RED_DAWN_SCREENSHOT_DIR ?? 'artifacts';
await mkdir(screenshot, { recursive: true });
const route = EXPEDITIONS.find(item => item.id === 'shelf-core');
const site = EXPEDITION_SITES.find(item => item.id === route.steps[0].site);
const storageKey = 'project-red-dawn:save:v1';
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.setDefaultTimeout(9000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(url, { waitUntil: 'networkidle' });
  const initial = { version: 3, player: { x: site.x + 7.5, z: site.z, yaw: Math.PI / 2, pitch: -0.05 },
    stats: { oxygen: 100, hydration: 100, health: 100 }, inventory: { items: { ...BALANCE.startingItems } } };
  // True gameplay state after load. Only arrival is seeded; nothing else is
  // granted and all mission steps, choice handling and persistence use the UI.
  await page.evaluate(({ key, save }) => localStorage.setItem(key, JSON.stringify(save)), { key: storageKey, save: initial });
  await page.evaluate(() => localStorage.setItem('project-red-dawn:settings:v1', JSON.stringify({ shadows: false, pointerLock: false })));
  await page.reload({ waitUntil: 'networkidle' });
  const id = value => page.getByTestId(value);
  async function current(title) {
    await page.waitForFunction(expected => document.querySelector('[data-testid=expedition-current]')?.textContent.trim() === expected, title);
  }
  async function openExpeditions() {
    if (!(await id('expedition-menu').isVisible())) await page.keyboard.press('x');
    await id('expedition-menu').waitFor({ state: 'visible' });
  }
  await page.getByRole('checkbox', { name: /capture mouse/i }).uncheck();
  await id('continue-game').click();
  await openExpeditions();
  assert.equal(await id('expedition-qualification').getAttribute('data-qualified'), 'false');
  const legalRoutes = EXPEDITIONS.filter(item => item.stage === 0);
  for (const available of legalRoutes) await id(`expedition-route-${available.id}`).waitFor({ state: 'visible' });
  await page.screenshot({ path: resolve(screenshot, 'red-dawn-real-expedition-menu.png') });
  await id(`expedition-route-${route.id}`).getByRole('button', { name: 'Select route' }).click();
  if (await id('expedition-menu').isVisible()) await id('close-menu').click();
  await current(route.steps[0].title);
  await id('expedition-action').click();
  await current(route.steps[1].title);
  await page.keyboard.press('c');
  await current(route.steps[2].title);
  await page.keyboard.press('c');
  await openExpeditions();
  const wrong = route.steps[2].options.find(o => o.id !== route.steps[2].correct);
  await page.screenshot({ path: resolve(screenshot, 'red-dawn-real-expedition-choice.png') });
  await id(`expedition-choice-${wrong.id}`).click();
  await current(route.steps[2].title);
  await openExpeditions();
  await id(`expedition-choice-${route.steps[2].correct}`).click();
  await current(route.steps[3].title);
  if (await id('expedition-menu').isVisible()) await id('close-menu').click();
  await page.keyboard.press('c');
  await page.waitForFunction(() => Number(document.querySelector('#expedition-progress')?.value) > 0);
  await id('open-pause').click();
  await id('save-game').click();
  const save = await page.evaluate(key => JSON.parse(localStorage.getItem(key)), storageKey);
  for (const [item, cost] of Object.entries(route.steps[1].cost)) {
    assert.equal(save.inventory.items[item] ?? 0, (BALANCE.startingItems[item] ?? 0) - cost);
  }
  const expeditionSave = save.expeditions ?? save.expedition;
  assert.equal(expeditionSave.active, route.id);
  assert.equal(expeditionSave.progress[route.id].step, 3);
  assert.ok(expeditionSave.progress[route.id].running && expeditionSave.progress[route.id].elapsed > 0);
  await id('load-game').click();
  await id('confirm-load-game').click();
  await current(route.steps[3].title);
  await page.waitForFunction(() => Number(document.querySelector('#expedition-progress')?.value) > 0);
  await page.screenshot({ path: resolve(screenshot, 'red-dawn-real-expedition-reload.png') });
  if (process.env.RED_DAWN_COMPLETE_BROWSER === '1') {
    // Separate near-complete fixture, only after authentic partial save/resume
    // above. Avoids requiring a hardware-speed 40-second WebGL run in CI.
    const nearFinish = structuredClone(save);
    const routeState = (nearFinish.expeditions ?? nearFinish.expedition).progress[route.id];
    routeState.elapsed = route.steps[3].seconds - 0.4;
    await page.evaluate(({ key, data }) => localStorage.setItem(key, JSON.stringify(data)), { key: storageKey, data: nearFinish });
    await page.reload({ waitUntil: 'networkidle' });
    await id('continue-game').click();
    await page.waitForFunction(() => Number(document.querySelector('#expedition-progress')?.value) >= 1, undefined, { timeout: 15000 });
    await page.keyboard.press('c');
    await current('Stage operation logged');
    await openExpeditions();
    assert.equal(await id('expedition-qualification').getAttribute('data-qualified'), 'true');
    await id('close-menu').click();
    await id('open-pause').click();
    await id('save-game').click();
    const completed = await page.evaluate(key => JSON.parse(localStorage.getItem(key)), storageKey);
    assert.equal(completed.expeditions.progress[route.id].step, route.steps.length);
    for (const [item, reward] of Object.entries(route.reward)) assert.equal(completed.inventory.items[item] ?? 0, (save.inventory.items[item] ?? 0) + reward);
    await id('close-menu').click();
    await page.screenshot({ path: resolve(screenshot, 'red-dawn-real-expedition-complete.png') });
  }
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ route: route.id, wrongChoiceRejected: true, charged: route.steps[1].cost,
    commissionSecondsSaved: expeditionSave.progress[route.id].elapsed, uncaughtPageErrors: errors }, null, 2));
} finally {
  await browser.close();
}
