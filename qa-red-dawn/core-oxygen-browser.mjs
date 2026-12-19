import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const browser = await chromium.launch({ executablePath:process.env.CHROME_PATH,args:['--no-sandbox','--ignore-gpu-blocklist','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
const output = process.env.RED_DAWN_SCREENSHOT_DIR ?? 'artifacts';
const url = process.env.RED_DAWN_URL ?? 'http://127.0.0.1:3005/solo-standalone.html';
const key = 'project-red-dawn:save:v1', settingsKey = 'project-red-dawn:settings:v1';
const stage0 = {schema:1,values:{oxygen:0,heat:13,pressure:28,biomass:0,water:0},stage:0,surveyDone:false,fieldJobsDone:[]};
const fixture = {version:4, savedAt:1700000000000,
  player:{x:18,z:24,yaw:0,pitch:-0.13,jetpackUnlocked:false,jetpackFuel:1},
  environment:{dayTime:0.41,dayCount:2}, stats:{oxygen:38,hydration:65,health:90},
  terraform:stage0, resources:[], expeditions:{schema:1,active:null,progress:{}},
  buildings:[{kind:'crafting_station',x:18,z:21,rotY:0}],
  inventory:{items:{iron:8,titanium:4,cobalt:5,magnesium:3,silicate:4,oxygen_capsule:1}}};
await mkdir(output,{recursive:true});
try {
  for (const [label, opts] of [['desktop',{viewport:{width:1280,height:800}}],['rotated-touch',{viewport:{width:844,height:390},isMobile:true,hasTouch:true,deviceScaleFactor:1}]]) {
    const touch = label === 'rotated-touch';
    const ctx = await browser.newContext(opts);
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.setDefaultTimeout(12000);
    await page.goto(url);
    const id = value => page.getByTestId(value);
    const click = loc => touch ? loc.tap() : loc.click();
    const load = async data => {
      if (data) await page.evaluate(({key,settingsKey,data,touch}) => {
        localStorage.setItem(key,JSON.stringify(data));
        localStorage.setItem(settingsKey,JSON.stringify({pointerLock:false,mute:true,touch,shadows:false}));
      },{key,settingsKey,data,touch});
      await page.reload({waitUntil:'networkidle'});
      await click(id('continue-game'));
    };
    const menu = async () => {
      if (touch) await click(page.locator('#touch-interact')); else await page.keyboard.press('e');
      await id('craft-menu').waitFor({state:'visible'});
    };
    const save = async () => {
      await click(id('open-pause'));
      await click(id('save-game'));
      return page.evaluate(key => JSON.parse(localStorage.getItem(key)),key);
    };
    const mk1 = id('craft-oxygen_tank_mk1'), mk2 = id('craft-oxygen_tank_mk2');
    const oxygen = page.locator('#oxygen');
    const units = async () => (await oxygen.getAttribute('aria-valuetext'))?.match(/^([0-9]+) of ([0-9]+) oxygen units$/)?.slice(1).map(Number);
    await load(fixture);
    assert.equal(await oxygen.getAttribute('aria-valuetext'),null);
    await menu();
    await click(mk2);
    assert.match(await page.locator('#item-detail').innerText(),/Fit Oxygen Tank Mk I first/);
    assert.equal(await page.locator('#craft-selected').isDisabled(),true);
    await click(mk1);
    await click(page.locator('#craft-selected'));
    assert.match(await page.locator('#menu-note').innerText(),/Oxygen Tank Mk I fitted/);
    assert.match(await page.locator('#item-detail').innerText(),/Already fitted/);
    await click(mk2);
    assert.match(await page.locator('#item-detail').innerText(),/Unlocks at Blue Sky/);
    await click(mk1);
    await page.screenshot({path:resolve(output,`red-dawn-tank-${label}-upgrade.png`)});
    await click(id('close-menu'));
    const [remaining1,capacity1] = await units();
    assert.equal(capacity1,140);
    assert(remaining1 >= 35 && remaining1 <= 38);
    await click(id('slot-1'));
    const [refilled1] = await units();
    assert(refilled1 > remaining1+53 && refilled1 <= remaining1+58);
    const save1 = await save();
    assert.equal(save1.stats.oxygenTankTier,1);
    assert.equal(save1.inventory.items.iron,6);
    assert.equal(save1.inventory.items.titanium,3);
    assert.equal(save1.inventory.items.cobalt,3);
    await load();
    assert.equal((await units())[1],140);
    const blueSky = {...save1,terraform:{...stage0,stage:1,values:{...stage0.values,heat:50,pressure:64}}};
    await load(blueSky);
    await menu();
    await click(mk2);
    await click(page.locator('#craft-selected'));
    assert.match(await page.locator('#menu-note').innerText(),/Oxygen Tank Mk II fitted/);
    await click(id('close-menu'));
    assert.equal((await units())[1],190);
    const save2 = await save();
    assert.equal(save2.stats.oxygenTankTier,2);
    assert.equal(save2.inventory.items.silicate,2);
    assert.equal(save2.inventory.items.magnesium,1);
    assert.equal(save2.inventory.items.cobalt,1);
    // Seed a nearly full tank to check the actual refill ceiling without tying
    // this browser smoke to software-rendered frame rates.
    await load({...save2, stats:{...save2.stats,oxygen:185}, player:{...save2.player,x:0,z:6.5,pitch:-0.05}});
    await page.waitForFunction(() => document.querySelector('#oxygen').getAttribute('aria-valuetext') === '190 of 190 oxygen units');
    assert.equal(await page.locator('#oxygen-number').innerText(),'190/190');
    await page.screenshot({path:resolve(output,`red-dawn-tank-${label}-full.png`)});
    assert.deepEqual(errors,[]);
    await ctx.close();
    console.log(`${label}: old save -> Mk I -> capsule -> reload -> Blue Sky Mk II -> full safe-zone refill verified`);
  }
} finally { await browser.close(); }
