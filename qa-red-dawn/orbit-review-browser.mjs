import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createServer } from 'vite';
import { ORBIT_SAVE_KEY, PRIME_WORLD, RELAY_WORLD, VESPER_WORLD } from '../src/core/OrbitStore.js';
import { createGame } from './harness.mjs';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const exact = process.env.RD_EXACT_SOLO ? await readFile(process.env.RD_EXACT_SOLO) : null;
const serveExact = { name:'private-exact-solo-review', configureServer(vite) {
  vite.middlewares.use('/private-exact-solo.html', (req,res,next) => {
    if (!exact || req.method !== 'GET') return next();
    res.writeHead(200, { 'Content-Type':'text/html; charset=utf-8', 'Cache-Control':'no-store' }); res.end(exact);
  });
} };
const server = await createServer({ server: { host: '127.0.0.1', port: 0 }, plugins:[serveExact] });
await server.listen();
const base = `http://127.0.0.1:${server.httpServer.address().port}/${exact?'private-exact-solo.html':''}`;
const url = `${base}?orbit=review`;
const output = process.env.RED_DAWN_SCREENSHOT_DIR ?? 'artifacts';
await mkdir(output, { recursive: true });
const priorKey = 'project-red-dawn:save:v1';
const priorValue = await readFile(new URL('./fixtures/legacy-v2.json', import.meta.url), 'utf8');
const read = (page, key = ORBIT_SAVE_KEY) => page.evaluate(key => localStorage.getItem(key), key);
const campaign = async page => JSON.parse(await read(page));
const pause = page => page.getByTestId('open-pause').click();
const dock = async page => {
  await pause(page);
  await page.getByTestId('open-orbit-console').click();
  await page.getByRole('heading', { name: 'Plan orbital transfer' }).waitFor();
};
const shot = (page, name) => page.screenshot({ path: resolve(output, name), animations: 'disabled' });
const landedAt = (page, world) => page.waitForFunction(world => document.body.dataset.mode === 'play' && document.getElementById('world').dataset.orbitWorld === world, world);
let browser;
try {
  browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined,
    args: ['--no-sandbox', '--ignore-gpu-blocklist', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const errors = [];
  context.on('page', page => page.on('pageerror', failure => errors.push(failure.message)));
  const regular = await context.newPage();
  await regular.goto(base);
  await regular.evaluate(({ key, data }) => {
    localStorage.setItem(key, data);
    localStorage.setItem('project-red-dawn:settings:v1', JSON.stringify({ shadows: false, pointerLock: false, mute: true }));
  }, { key: priorKey, data: priorValue });
  await regular.reload();
  await regular.getByTestId('continue-game').waitFor();
  assert.equal(await regular.getByText('ORBIT CAMPAIGN PREVIEW').count(), 0);
  await regular.close();

  let page = await context.newPage();
  page.setDefaultTimeout(12000);
  await page.goto(url);
  await page.getByRole('button', { name: 'Start orbit campaign' }).click();
  await page.getByTestId('open-pause').waitFor();
  assert.equal((await campaign(page)).activeWorld, PRIME_WORLD);
  assert.equal(await read(page, priorKey), priorValue);

  // Create deterministic save data through the real serializers, not brittle GPU-timed movement.
  const fixture = createGame();
  assert.equal(fixture.place('wind_turbine', 13, 12), true);
  fixture.build.placeAt('drill_t1', 20, 12);
  fixture.advance(5, { simulateSurvival: false });
  const sample = { inventory: fixture.inventory.serialize(), buildings: fixture.build.serialize(), terraform: fixture.terra.serialize() };
  await page.evaluate(async ({ world, sample }) => {
    const { OrbitStore } = await import('/src/core/OrbitStore.js');
    const store = new OrbitStore();
    const { revision, worlds } = await store.read();
    await store.saveWorld({ revision, world, snapshot: { ...worlds[world].snapshot, ...sample }, learnedBlueprints: ['prime-research'] });
  }, { world: PRIME_WORLD, sample });
  await page.reload();
  await page.getByRole('button', { name: 'Continue orbit campaign' }).click();
  await page.getByTestId('open-pause').waitFor();
  await dock(page);
  await page.getByTestId('orbit-bag-iron').fill('999');
  assert.equal(await page.getByTestId('orbit-launch').isDisabled(), true);
  await page.getByTestId('orbit-bag-iron').fill('3');
  await page.getByTestId('orbit-bag-oxygen_capsule').fill('1');
  assert.match(await page.getByTestId('orbit-baggage-summary').textContent(), /2\/6 item kinds · 4\/24 units/);
  await shot(page, 'orbit-review-dock.png');
  await page.getByTestId('orbit-launch').click();
  await page.getByRole('heading', { name: 'In orbit' }).waitFor();
  const outbound = await campaign(page);
  assert.equal(outbound.activeWorld, null);
  assert.deepEqual(outbound.worlds[PRIME_WORLD].snapshot.buildings, sample.buildings);
  assert.deepEqual(outbound.transfer.cargo, { iron: 3, oxygen_capsule: 1 });
  await page.keyboard.press('Escape');
  assert.equal(await page.getByTestId('orbit-dialog').isVisible(), true);
  await page.close();

  page = await context.newPage();
  page.setDefaultTimeout(12000);
  await page.goto(url);
  await page.getByRole('heading', { name: 'In orbit' }).waitFor();
  assert.deepEqual(await campaign(page), outbound);
  assert.match(await page.getByTestId('orbit-manifest').textContent(), /Iron × 3/);
  await shot(page, 'orbit-review-interrupted.png');
  await page.setViewportSize({ width: 390, height: 844 });
  const dialog = await page.getByTestId('orbit-dialog').boundingBox();
  assert.ok(dialog.x >= 0 && dialog.x + dialog.width <= 390, 'transfer fits narrow viewport');
  await shot(page, 'orbit-review-narrow.png');
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.getByTestId('orbit-land').click();
  await landedAt(page, VESPER_WORLD);
  const relay = await campaign(page);
  assert.equal(relay.activeWorld, VESPER_WORLD);
  assert.deepEqual(relay.worlds[VESPER_WORLD].snapshot.inventory.items, { iron: 3, oxygen_capsule: 1 });
  assert.deepEqual(relay.worlds[VESPER_WORLD].snapshot.buildings, []);
  assert.deepEqual(relay.worlds[VESPER_WORLD].importedBlueprints, ['prime-research']);
  await page.getByTestId('next-stage').waitFor();
  await shot(page, 'vesper-landing-bench.png');
  await pause(page);
  assert.match(await page.getByTestId('orbit-world-badge').textContent(), /VESPER BASIN · LANDING BENCH/);
  await page.evaluate(async ({ world }) => {
    const { OrbitStore } = await import('/src/core/OrbitStore.js');
    const store = new OrbitStore();
    const { revision, worlds } = await store.read();
    const snapshot = worlds[world].snapshot;
    snapshot.player = { ...snapshot.player, x: 15, z: -19, yaw: -.54, pitch: -.12 };
    snapshot.resources = [{ id: 'vesper:ice_0', remaining: 1 }];
    await store.saveWorld({ revision, world, snapshot });
  }, { world: VESPER_WORLD });
  await page.reload();
  await page.getByRole('button', { name: 'Continue orbit campaign' }).click();
  await landedAt(page, VESPER_WORLD);
  await shot(page, 'vesper-frost-basin.png');
  await pause(page);
  await page.getByTestId('open-orbit-console').click();
  await page.getByTestId('orbit-back').click();
  await page.getByTestId('pause-menu').waitFor();
  await page.getByTestId('save-game').click();
  await page.getByText('Saved to the orbit campaign.').waitFor();
  const savedVesper = (await campaign(page)).worlds[VESPER_WORLD].snapshot;
  assert.ok(savedVesper.resources.some(node => node.id === 'vesper:ice_0' && node.remaining === 1));
  await page.getByTestId('open-orbit-console').click();
  await page.getByTestId('orbit-bag-iron').fill('3');
  await page.getByTestId('orbit-bag-oxygen_capsule').fill('1');
  await page.getByTestId('orbit-blueprint-policy').selectOption('reset');
  await page.getByTestId('orbit-launch').click();
  await page.getByRole('heading', { name: 'In orbit' }).waitFor();
  const back = await campaign(page);
  assert.equal(back.transfer.blueprintPolicy, 'reset');
  await page.reload();
  await page.getByRole('heading', { name: 'In orbit' }).waitFor();
  assert.deepEqual(await campaign(page), back);
  await page.getByTestId('orbit-land').click();
  await landedAt(page, PRIME_WORLD);
  const home = await campaign(page);
  const expected = structuredClone(outbound.worlds[PRIME_WORLD].snapshot);
  expected.inventory.items.iron += 3;
  expected.inventory.items.oxygen_capsule += 1;
  assert.deepEqual(home.worlds[PRIME_WORLD].snapshot, expected);
  assert.deepEqual(home.worlds[VESPER_WORLD].snapshot.inventory.items, {});
  assert.ok(home.worlds[VESPER_WORLD].snapshot.resources.some(node => node.id === 'vesper:ice_0' && node.remaining === 1));

  await dock(page);
  await page.getByTestId('orbit-bag-iron').fill('2');
  await page.getByTestId('orbit-launch').click();
  await page.getByRole('heading', { name: 'In orbit' }).waitFor();
  const abort = await campaign(page);
  await page.getByTestId('orbit-abort').click();
  await page.getByTestId('open-pause').waitFor();
  const aborted = await campaign(page);
  assert.equal(aborted.activeWorld, PRIME_WORLD);
  assert.equal(aborted.transfer, null);
  assert.equal(aborted.worlds[PRIME_WORLD].snapshot.inventory.items.iron, abort.worlds[PRIME_WORLD].snapshot.inventory.items.iron + 2);
  assert.deepEqual(aborted.worlds[VESPER_WORLD], home.worlds[VESPER_WORLD]);
  assert.equal(await read(page, priorKey), priorValue);

  // Deliberately change the revision outside the active UI session. Its stale manual save
  // must pause, not overwrite the committed campaign or resume without user confirmation.
  await pause(page);
  const other = await context.newPage();
  await other.goto(`${base}?qa-orbit-rival`);
  await other.evaluate(async ({ world }) => {
    const { OrbitStore } = await import('/src/core/OrbitStore.js');
    const store = new OrbitStore();
    const { revision, worlds } = await store.read();
    await store.saveWorld({ revision, world, snapshot: worlds[world].snapshot, learnedBlueprints: ['rival-write'] });
  }, { world: PRIME_WORLD });
  await other.close();
  await page.bringToFront();
  await page.getByTestId('save-game').click();
  await page.getByRole('heading', { name: 'Campaign paused' }).waitFor();
  assert.deepEqual((await campaign(page)).worlds[PRIME_WORLD].localBlueprints, ['prime-research', 'rival-write']);
  await page.getByTestId('orbit-recover').click();
  await page.getByTestId('open-pause').waitFor();
  assert.deepEqual(errors, [], 'uncaught browser exceptions');
  await context.close();

  // Emulate an existing review-era campaign with a separately stored Relay 01.
  const legacy = await browser.newContext({ viewport: { width: 1100, height: 720 } });
  const legacyPage = await legacy.newPage();
  await legacyPage.goto(base);
  await legacyPage.evaluate(async ({ from, to }) => {
    localStorage.setItem('project-red-dawn:settings:v1', JSON.stringify({ shadows: false, pointerLock: false, mute: true }));
    const { OrbitStore } = await import('/src/core/OrbitStore.js');
    const store = new OrbitStore();
    const snapshot = { inventory: { items: { iron: 5 } } };
    const start = await store.create(snapshot);
    const trip = await store.launch({ revision: start.revision, from, to, snapshot });
    const arrive = await store.settle({ revision: trip.revision, transferId: trip.transfer.id, action: 'land' });
    const originalRelay = arrive.worlds[to].snapshot;
    await store.saveWorld({ revision: arrive.revision, world: to, snapshot: { ...originalRelay, resources: [{ id: 'ice_0', remaining: 2 }] } });
  }, { from: PRIME_WORLD, to: RELAY_WORLD });
  await legacyPage.goto(url);
  await legacyPage.getByRole('button', { name: 'Continue orbit campaign' }).click();
  await landedAt(legacyPage, RELAY_WORLD);
  await pause(legacyPage);
  await legacyPage.getByTestId('save-game').click();
  await legacyPage.getByText('Saved to the orbit campaign.').waitFor();
  assert.deepEqual((await campaign(legacyPage)).worlds[RELAY_WORLD].snapshot.resources, [{ id: 'ice_0', remaining: 2 }]);
  await legacyPage.getByTestId('open-orbit-console').click();
  const destinations = await legacyPage.getByTestId('orbit-destination').locator('option').allTextContents();
  assert.deepEqual(destinations, ['Vesper Basin', 'Red Dawn']);
  await legacy.close();
  console.log('PASS: actual Vesper terrain, interrupted travel, world-local ore depletion, return, abort, stale save, and legacy solo isolation.');
} finally {
  try { await browser?.close(); }
  finally { await server.close(); }
}
