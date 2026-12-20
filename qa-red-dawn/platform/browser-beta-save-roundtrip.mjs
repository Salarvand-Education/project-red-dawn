import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { PRIMARY_SOLO_KEY, RECOVERY_SOLO_KEY } from '../../src/core/SoloRecovery.js';

const primary = PRIMARY_SOLO_KEY;
const recovery = RECOVERY_SOLO_KEY;
const settingsKey = 'project-red-dawn:settings:v1';
const settings = JSON.stringify({ pointerLock: false, shadows: false, mute: true, touch: false });
assert.ok(process.env.RD_OLD_SOLO, 'Set RD_OLD_SOLO to the exact previous beta HTML.');
const previous = await readFile(process.env.RD_OLD_SOLO);
const candidate = await readFile(process.env.RD_CANDIDATE || 'dist/solo-standalone.html');
assert.ok(previous.length && candidate.length, 'Both standalone builds must be present.');
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');

// A deliberately quiet legacy world: no generation, no active expedition or
// automation. Progress can be compared without freezing the engine clock.
const fixture = {
  version: 4,
  player: { x: 0, z: 5, yaw: 0, pitch: 0 },
  environment: { dayTime: 0.5, dayCount: 2 },
  stats: { oxygen: 90, hydration: 90, health: 95 },
  inventory: { items: { iron: 9, titanium: 5, ice: 2, water_bottle: 2 } },
  buildings: [
    { kind: 'drill_t1', x: 18, z: 21, rotY: 0, retrofit: 'eco' },
    { kind: 'drill_t1', x: 22, z: 21, rotY: 0, retrofit: 'high_flow' },
    { kind: 'heater_t1', x: 29, z: 23, rotY: 0 },
  ],
  gridPriority: { schema: 1, enabled: true, overrides: { heater_t1: 'essential' } },
  terraform: { schema: 1, values: { oxygen: 0, heat: 50, pressure: 64, biomass: 0, water: 0 }, stage: 1 },
  expeditions: { schema: 1, active: null, progress: { 'shelf-core': { step: 4 } } },
  resources: [{ id: 'cobalt_0', remaining: 1 }],
};

// Releasing is represented by switching the HTML served at the very same URL,
// so both builds see exactly the same origin and browser storage.
let served = previous;
const server = createServer((req, res) => {
  if (req.url !== '/') { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(served);
});
server.listen(0, '127.0.0.1');
await once(server, 'listening');
const url = `http://127.0.0.1:${server.address().port}/`;
let browser;
try {
  browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined,
    args: ['--no-sandbox', '--ignore-gpu-blocklist', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const context = await browser.newContext({ viewport: { width: 1100, height: 700 } });
  // Standalone releases do not need other sites. Keep fixture data on loopback.
  await context.route('**/*', route => new URL(route.request().url()).origin === new URL(url).origin
    ? route.continue() : route.abort());
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.setDefaultTimeout(20000);
  const id = name => page.getByTestId(name);
  const raw = key => page.evaluate(key => localStorage.getItem(key), key);
  const state = async () => ({ main: await raw(primary), archive: await raw(recovery), settings: await raw(settingsKey) });
  const title = async () => { await page.goto(url); await id('deploy').waitFor(); };
  const save = async key => {
    const before = await raw(key);
    await id('open-pause').click();
    await id('save-game').click();
    await page.waitForFunction(({ key, before }) => {
      const value = localStorage.getItem(key);
      return value !== null && value !== before;
    }, { key, before });
    return raw(key);
  };
  const active = async control => { await id(control).click(); await id('open-pause').waitFor(); };
  const equivalent = (actual, expected, scenario) => {
    const got = JSON.parse(actual), want = JSON.parse(expected);
    for (const key of ['inventory', 'buildings', 'gridPriority', 'resources', 'habitats', 'automation', 'fabrication']) {
      assert.deepEqual(got[key], want[key], `${scenario}: ${key}`);
    }
    assert.equal(got.terraform.stage, want.terraform.stage, `${scenario}: terraforming stage`);
  };

  await title();
  await page.evaluate(({ primary, fixture, settingsKey, settings }) => {
    localStorage.setItem(primary, JSON.stringify(fixture));
    localStorage.setItem(settingsKey, settings);
  }, { primary, fixture, settingsKey, settings });
  await title();
  await active('continue-game');
  const previousArchive = await save(primary);
  const rich = JSON.parse(previousArchive);
  assert.deepEqual(rich.buildings, fixture.buildings, 'previous build saved both installed retrofit kits');
  assert.deepEqual(rich.gridPriority, fixture.gridPriority);
  assert.deepEqual(rich.inventory, fixture.inventory);
  assert.ok(rich.resources.some(item => item.id === 'cobalt_0' && item.remaining === 1));
  await title();
  await id('deploy').click();
  await active('confirm-new-game');
  assert.equal(await raw(recovery), previousArchive, 'old build created an exact recovery copy');
  const previousMain = await save(primary);
  assert.notEqual(previousMain, previousArchive, 'main and archive must contain distinct progress');
  assert.equal(await raw(settingsKey), settings);

  served = candidate;
  await title();
  assert.deepEqual(await state(), { main: previousMain, archive: previousArchive, settings });
  await active('continue-game');
  const candidateMain = await save(primary);
  equivalent(candidateMain, previousMain, 'upgrade main');
  assert.equal(await raw(recovery), previousArchive);
  await title();
  await active('continue-recovery');
  const candidateArchive = await save(recovery);
  equivalent(candidateArchive, previousArchive, 'upgrade recovery');
  assert.equal(await raw(primary), candidateMain);
  assert.equal(await raw(settingsKey), settings);

  served = previous;
  await title();
  assert.deepEqual(await state(), { main: candidateMain, archive: candidateArchive, settings });
  await active('continue-game');
  const rolledMain = await save(primary);
  equivalent(rolledMain, candidateMain, 'rollback main');
  assert.equal(await raw(recovery), candidateArchive);
  await title();
  await active('continue-recovery');
  const rolledArchive = await save(recovery);
  equivalent(rolledArchive, candidateArchive, 'rollback recovery');
  assert.equal(await raw(primary), rolledMain);
  assert.equal(await raw(settingsKey), settings);
  assert.deepEqual(errors, []);
  console.log('Same-origin upgrade and rollback: both saves continued and re-saved; held the other slot and settings byte-identical, preserved retrofit kits, grid priority, inventory and mined resource, and saw zero uncaught errors.');
} finally {
  await browser?.close();
  server.close();
}
