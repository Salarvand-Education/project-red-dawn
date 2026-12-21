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
  environment:{dayTime:.5,dayCount:2},stats:{oxygen:75,hydration:50,health:90},
  terraform:{schema:1,values:{oxygen:0,heat:50,pressure:64,biomass:0,water:0},stage:1,surveyDone:false,fieldJobsDone:[]},
  resources:[],expeditions:{schema:1,active:null,progress:{}},
  buildings:[{kind:'crafting_station',x:18,z:21,rotY:0},{kind:'drill_t1',x:25,z:21,rotY:0},{kind:'solar_panel',x:26,z:17,rotY:0}],
  inventory:{items:{cobalt:5,silicate:6,magnesium:5}}};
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
    const waitText=async (selector,expected)=>page.waitForFunction(({selector,expected})=>document.querySelector(selector)?.innerText.replace(/\s+/g,' ').includes(expected),{selector,expected});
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
      const result=await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),key);
      await press(id('close-menu'));
      return result;
    };
    const night={...initial.environment,dayTime:.08};
    await load({...initial,environment:night});
    await waitText('#power-number','0 / 4 kW');
    assert(!(await page.locator('#power-status-note').innerText()).includes('Battery'));
    const legacy=await save();
    assert.equal(legacy.gridBattery,undefined);
    await load(initial);
    if(touch) await press(page.locator('#touch-interact')); else await page.keyboard.press('e');
    const recipe=id('craft-grid_battery');
    await press(recipe);
    await press(page.locator('#craft-selected'));
    assert.match(await page.locator('#item-detail').innerText(),/Grid Battery already installed/);
    assert.match(await page.locator('#menu-note').innerText(),/Surplus power will charge it/);
    await press(id('close-menu'));
    await waitText('#power-status-note','Charging');
    const daySave=await save();
    assert(daySave.gridBattery.energy>0 && daySave.gridBattery.energy<300);
    assert.deepEqual(daySave.inventory.items,{cobalt:3,silicate:3,magnesium:3});
    // Start night with a charged fixture; unit tests separately cover full charge time.
    await load({...daySave,environment:night,gridBattery:{...daySave.gridBattery,energy:120}});
    await waitText('#power-status-note','4 kW out');
    await waitText('#power-number','4 / 4 kW');
    await page.screenshot({path:resolve(output,`red-dawn-grid-battery-${label}-night.png`)});
    const nightSave=await save();
    assert(nightSave.gridBattery.energy>0 && nightSave.gridBattery.energy<120);
    await load({...nightSave,gridBattery:{...nightSave.gridBattery,energy:.02}});
    await waitText('#power-number','0 / 4 kW');
    await waitText('#power-status-note','Battery 0%');
    assert.deepEqual(errors,[]);
    await ctx.close();
    console.log(`${label}: no-purchase parity, one station install, day charge, night discharge, saved charge and empty-grid fallback verified`);
  }
} finally { await browser.close(); }
