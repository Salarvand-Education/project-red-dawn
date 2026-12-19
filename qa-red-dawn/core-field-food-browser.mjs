import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const browser = await chromium.launch({executablePath:process.env.CHROME_PATH,args:['--no-sandbox','--ignore-gpu-blocklist','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const output = process.env.RED_DAWN_SCREENSHOT_DIR ?? 'artifacts';
const url = process.env.RED_DAWN_URL ?? 'http://127.0.0.1:3005/solo-standalone.html';
const key = 'project-red-dawn:save:v1', settingsKey = 'project-red-dawn:settings:v1';
const bench = {kind:'crafting_station',x:18,z:21,rotY:0}, wind = {kind:'wind_turbine',x:29,z:15,rotY:0};
const fixture = {version:4,savedAt:1700000000000,
  player:{x:18,z:24,yaw:0,pitch:-0.13,jetpackUnlocked:false,jetpackFuel:1},
  environment:{dayTime:0.41,dayCount:2},stats:{oxygen:75,hydration:12,health:50},
  terraform:{schema:1,values:{oxygen:0,heat:13,pressure:28,biomass:0,water:0},stage:0,surveyDone:false,fieldJobsDone:[]},
  resources:[],expeditions:{schema:1,active:null,progress:{}},
  buildings:[bench],inventory:{items:{iron:6,silicon:4,water_bottle:1}}};
await mkdir(output,{recursive:true});
try {
  for (const [label,opts] of [['desktop',{viewport:{width:1280,height:800}}], ['rotated-touch',{viewport:{width:844,height:390},isMobile:true,hasTouch:true,deviceScaleFactor:1}]]) {
    const touch = label === 'rotated-touch';
    const ctx = await browser.newContext(opts);
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.setDefaultTimeout(12000);
    await page.goto(url);
    const id = name => page.getByTestId(name);
    const press = loc => touch ? loc.tap() : loc.click();
    const tray = id('field-grow-tray');
    const openTray = async () => {
      if (touch) await press(page.locator('#touch-interact')); else await page.keyboard.press('e');
      await press(id('craft-field-grow-tray'));
      await tray.waitFor({state:'visible'});
    };
    const load = async data => {
      await page.evaluate(({key,settingsKey,data,touch}) => {
        localStorage.setItem(key,JSON.stringify(data));
        localStorage.setItem(settingsKey,JSON.stringify({pointerLock:false,mute:true,touch,shadows:false}));
      },{key,settingsKey,data,touch});
      await page.reload({waitUntil:'networkidle'});
      await press(id('continue-game'));
    };
    const save = async () => {
      await press(id('open-pause'));
      await press(id('save-game'));
      return page.evaluate(key => JSON.parse(localStorage.getItem(key)),key);
    };
    await load(fixture);
    assert.equal(await id('slot-3').count(),0);
    await openTray();
    await press(tray.getByTestId('grow-action-claim'));
    assert.match(await page.locator('#menu-note').innerText(),/Received one ration and one seed/);
    await press(tray.getByTestId('grow-action-plant'));
    assert.match(await tray.innerText(),/No grid power/);
    await press(id('close-menu'));
    await press(id('slot-3'));
    assert.equal(await id('slot-3').count(),0);
    const planted = await save();
    assert.equal(planted.stats.health,72);
    assert.deepEqual(planted.growTray,{schema:1,kitClaimed:true,planted:true,progress:0,rations:0});
    assert.equal(planted.inventory.items.sprout_seed,undefined);
    assert.equal(planted.inventory.items.field_ration,undefined);
    const nearReady = {...planted,buildings:[bench,wind],growTray:{...planted.growTray,progress:44.7}};
    await load(nearReady);
    // The model test covers the full 45 second timer. The browser verifies
    // active power completes the last fraction at software-rendered frame rates.
    await page.waitForFunction(() => document.querySelector('[data-testid=power-status]')?.dataset.state === 'online');
    await page.waitForTimeout(3000);
    await openTray();
    assert.match(await tray.innerText(),/1\/3 rations/);
    assert.equal(await tray.getByTestId('grow-action-claim').count(),0);
    await page.screenshot({path:resolve(output,`red-dawn-field-tray-${label}-ready.png`)});
    await press(tray.getByTestId('grow-action-harvest'));
    await press(id('close-menu'));
    assert.equal(await id('slot-3').count(),1);
    await page.screenshot({path:resolve(output,`red-dawn-field-tray-${label}-hotbar.png`)});
    const harvested = await save();
    assert.equal(harvested.inventory.items.field_ration,1);
    assert.equal(harvested.growTray.rations,0);
    assert.equal(harvested.growTray.planted,true);
    assert.deepEqual(errors,[]);
    await ctx.close();
    console.log(`${label}: claim ration and seed, eat for health, plant, resume powered growth, harvest and persist verified`);
  }
} finally { await browser.close(); }
