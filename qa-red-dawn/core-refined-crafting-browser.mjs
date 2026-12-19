import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
const { chromium }=await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,args:['--no-sandbox','--ignore-gpu-blocklist','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const output=process.env.RED_DAWN_SCREENSHOT_DIR ?? 'artifacts';
const url=process.env.RED_DAWN_URL ?? 'http://127.0.0.1:3005/solo-standalone.html';
const key='project-red-dawn:save:v1', settingsKey='project-red-dawn:settings:v1';
const initial={version:4,savedAt:1700000000000,
  player:{x:18,z:24,yaw:0,pitch:-.13,jetpackUnlocked:false,jetpackFuel:1},
  environment:{dayTime:.5,dayCount:2},stats:{oxygen:75,hydration:48,health:90},
  terraform:{schema:1,values:{oxygen:0,heat:50,pressure:64,biomass:0,water:0},stage:1,surveyDone:false,fieldJobsDone:[]},
  resources:[],expeditions:{schema:1,active:null,progress:{}},
  buildings:[{kind:'crafting_station',x:18,z:21,rotY:0}],
  inventory:{items:{cobalt:5,silicate:3,magnesium:4,brine:4,water_bottle:996}}};
await mkdir(output,{recursive:true});
try {
  for(const [label,opts] of [['desktop',{viewport:{width:1280,height:800}}],['rotated-touch',{viewport:{width:844,height:390},isMobile:true,hasTouch:true,deviceScaleFactor:1}]]) {
    const touch=label==='rotated-touch', ctx=await browser.newContext(opts), page=await ctx.newPage();
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    page.setDefaultTimeout(12000);
    await page.goto(url);
    const id=name=>page.getByTestId(name);
    const press=loc=>touch?loc.tap():loc.click();
    const mesh=id('craft-filter_mesh'), oxygen=id('craft-oxygen_batch'), water=id('craft-filtered_water_batch');
    const openCraft=async ()=>{
      if(touch) await press(page.locator('#touch-interact')); else await page.keyboard.press('e');
      await id('craft-menu').waitFor({state:'visible'});
    };
    const load=async data=>{
      await page.evaluate(({key,settingsKey,data,touch})=>{
        localStorage.setItem(key,JSON.stringify(data));
        localStorage.setItem(settingsKey,JSON.stringify({pointerLock:false,mute:true,touch,shadows:false}));
      },{key,settingsKey,data,touch});
      await page.reload({waitUntil:'networkidle'});
      await press(id('continue-game'));
    };
    const save=async ()=>{
      await press(id('open-pause'));
      await press(id('save-game'));
      return page.evaluate(key=>JSON.parse(localStorage.getItem(key)),key);
    };
    await load(initial);
    await openCraft();
    await press(water);
    assert.match(await page.locator('#item-detail').innerText(),/Unlocks at Clouds & Rain/);
    await press(oxygen);
    assert.match(await page.locator('#item-detail').innerText(),/Missing materials/);
    await press(mesh);
    await press(page.locator('#craft-selected'));
    assert.match(await page.locator('#menu-note').innerText(),/Crafted 2 × Filter Mesh/);
    await press(oxygen);
    await press(page.locator('#craft-selected'));
    assert.match(await page.locator('#menu-note').innerText(),/Crafted 2 × Oxygen Capsule/);
    await press(id('close-menu'));
    const meshSave=await save();
    assert.deepEqual(meshSave.inventory.items,{cobalt:2,silicate:2,magnesium:3,brine:4,water_bottle:996,oxygen_capsule:2,filter_mesh:1});
    const later={...meshSave,terraform:{...meshSave.terraform,stage:2,values:{...meshSave.terraform.values,pressure:830,heat:690}}};
    await load(later);
    await openCraft();
    await press(water);
    assert.match(await page.locator('#item-detail').innerText(),/Make room for Water Bottle/);
    assert(await page.locator('#craft-selected').isDisabled());
    await page.screenshot({path:resolve(output,`red-dawn-refined-craft-${label}-gate.png`)});
    await press(id('close-menu'));
    await press(id('slot-2'));
    await openCraft();
    await press(water);
    await press(page.locator('#craft-selected'));
    await press(id('close-menu'));
    const both=await save();
    assert.deepEqual(both.inventory.items,{cobalt:2,silicate:2,magnesium:3,brine:1,water_bottle:999,oxygen_capsule:2});
    assert.deepEqual(errors,[]);
    await ctx.close();
    console.log(`${label}: mesh prerequisite, two supply branches, stage locks, cap guard and saved balance verified`);
  }
} finally { await browser.close(); }
