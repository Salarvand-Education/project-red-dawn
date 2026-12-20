import assert from 'node:assert/strict';
import { readFile, mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { BALANCE, MACHINES } from '../src/gameplay/TerraformBalance.js';

const playwrightPath = process.env.PLAYWRIGHT_MODULE ?? 'playwright';
const { chromium } = await import(playwrightPath);
const url = process.env.RED_DAWN_URL ?? 'http://127.0.0.1:3005/';
const output = process.env.RED_DAWN_SCREENSHOT_DIR ?? 'artifacts';
await mkdir(output, { recursive: true });
const storageKey = 'project-red-dawn:save:v1';
const fixture = JSON.parse(await readFile(new URL('./fixtures/legacy-v2.json', import.meta.url), 'utf8'));
function testId(page, id) { return page.getByTestId(id); }
async function persisted(page) { return await page.evaluate(key => JSON.parse(localStorage.getItem(key)), storageKey); }
async function checkText(page, id) {
  const element = testId(page, id);
  await element.waitFor({ state: 'visible' });
  const text = (await element.innerText()).trim();
  assert.ok(text, `${id} should be readable`);
  return text;
}
async function exitAndSave(page) {
  await testId(page, 'open-pause').click();
  await testId(page, 'save-game').click();
  await page.waitForFunction(key => JSON.parse(localStorage.getItem(key))?.version >= 3, storageKey, { timeout: 8000 });
  return persisted(page);
}
const browser = await chromium.launch({
  headless: process.env.HEADED !== '1',
  executablePath: process.env.CHROME_PATH || undefined,
  args: ['--no-sandbox', '--ignore-gpu-blocklist', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
try {
  const freshContext = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const fresh = await freshContext.newPage();
  fresh.setDefaultTimeout(7000);
  const errors = [];
  fresh.on('pageerror', error => errors.push(error.message));
  await fresh.goto(url, { waitUntil: 'networkidle' });
  const capture = fresh.getByRole('checkbox', { name: /capture|pointer lock/i });
  if (await capture.count()) await capture.uncheck();
  await testId(fresh, 'deploy').click();
  assert.equal(await fresh.locator('#toast').innerText(), 'Start with wind power. Use B to open the build catalog.');
  assert.ok((await fresh.locator('canvas').count()) > 0);
  const hud = Object.fromEntries(await Promise.all(['next-stage', 'next-objective', 'power-status', 'oxygen-status'].map(async id => [id, await checkText(fresh, id)])));
  await fresh.screenshot({ path: resolve(output, 'red-dawn-fresh-hud.png') });
  await fresh.keyboard.press('b');
  await testId(fresh, 'build-menu').waitFor({ state: 'visible' });
  assert.equal(await testId(fresh, 'build-wind_turbine').getAttribute('data-locked'), 'false');
  assert.equal(await testId(fresh, 'build-restoration_hub').getAttribute('data-locked'), 'true');
  await fresh.screenshot({ path: resolve(output, 'red-dawn-build-lock.png') });
  await testId(fresh, 'build-wind_turbine').click();
  await fresh.locator('#select-structure').click();
  const place = fresh.locator('#place');
  await place.waitFor({ state: 'visible' });
  if (await place.isDisabled()) {
    await fresh.keyboard.down('s');
    try {
      await fresh.waitForFunction(() => !document.getElementById('place').disabled, null, { timeout: 20000 });
    } finally {
      await fresh.keyboard.up('s');
    }
  }
  await place.click();
  await fresh.waitForFunction(() => document.querySelector('[data-testid=power-status]')?.dataset.state === 'online');
  const save = await exitAndSave(fresh);
  assert.ok(save.version >= 3);
  assert.ok(save.buildings.some(b => b.kind === 'wind_turbine'), 'actual keyboard walk/placement persisted a turbine');
  for (const [id, amount] of Object.entries(MACHINES.wind_turbine.cost)) assert.equal(save.inventory.items[id], BALANCE.startingItems[id] - amount);
  await fresh.waitForTimeout(900);
  await testId(fresh, 'save-game').click();
  const stillPaused = await persisted(fresh);
  assert.deepEqual(stillPaused.environment, save.environment, 'paused game must not advance its world clock');
  assert.deepEqual(stillPaused.terraform, save.terraform, 'paused game must not produce progress');
  await testId(fresh, 'load-game').click();
  await testId(fresh, 'confirm-load-game').click();
  await checkText(fresh, 'next-stage');
  console.log('Fresh deployment, locks, movement, charged placement, live power HUD, paused clock and confirmed save/load passed.');
  await fresh.reload({ waitUntil: 'networkidle' });
  await testId(fresh, 'continue-game').click();
  assert.equal(await fresh.locator('#toast').innerText(), 'Expedition loaded.');
  await checkText(fresh, 'next-stage');
  assert.deepEqual(errors, [], 'uncaught page errors');
  await freshContext.close();

  const legacyContext = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const legacy = await legacyContext.newPage();
  legacy.setDefaultTimeout(7000);
  const legacyErrors = [];
  legacy.on('pageerror', error => legacyErrors.push(error.message));
  await legacy.goto(url, { waitUntil: 'networkidle' });
  await legacy.evaluate(({ key, value }) => localStorage.setItem(key, JSON.stringify(value)), { key: storageKey, value: fixture });
  await legacy.reload({ waitUntil: 'networkidle' });
  await legacy.getByRole('checkbox', { name: /capture mouse/i }).uncheck();
  await testId(legacy, 'continue-game').click();
  const legacyStage = await checkText(legacy, 'next-stage');
  assert.equal(legacyStage, hud['next-stage'], 'legacy aggregate stage cannot bypass the new gates');
  await legacy.screenshot({ path: resolve(output, 'red-dawn-legacy-hud.png') });
  const migrated = await exitAndSave(legacy);
  assert.deepEqual(migrated.inventory, fixture.inventory);
  assert.deepEqual(migrated.buildings, fixture.buildings);
  assert.deepEqual([...migrated.resources].sort((a,b) => a.id.localeCompare(b.id)), [...fixture.resources].sort((a,b) => a.id.localeCompare(b.id)));
  assert.deepEqual(legacyErrors, [], 'legacy load uncaught page errors');
  console.log(JSON.stringify({ freshHud: hud, legacyNextStage: legacyStage, migratedVersion: migrated.version, uncaughtPageErrors: [...errors, ...legacyErrors] }, null, 2));
} finally {
  await browser.close();
}
