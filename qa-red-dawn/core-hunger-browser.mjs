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
  environment:{dayTime:.5,dayCount:2},stats:{oxygen:75,hydration:60,health:100},
  terraform:{schema:1,values:{oxygen:0,heat:13,pressure:28,biomass:0,water:0},stage:0,surveyDone:false,fieldJobsDone:[]},
  resources:[],expeditions:{schema:1,active:null,progress:{}}, buildings:[],inventory:{items:{field_ration:2}}};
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
    const waitText=async (selector,expected)=>page.waitForFunction(({selector,expected})=>document.querySelector(selector)?.innerText.includes(expected),{selector,expected});
    const load=async data=>{
      if(data) await page.evaluate(({key,settingsKey,data,touch})=>{
        localStorage.setItem(key,JSON.stringify(data));
        localStorage.setItem(settingsKey,JSON.stringify({pointerLock:false,mute:true,touch,shadows:false}));
      },{key,settingsKey,data,touch});
      await page.reload({waitUntil:'networkidle'});
      await press(id('continue-game'));
    };
    const save=async ()=>{
      await press(id('save-game'));
      return page.evaluate(key=>JSON.parse(localStorage.getItem(key)),key);
    };
    const readMode=loc=>loc.getAttribute('aria-pressed');
    await load(initial);
    assert(!await id('hunger-status').isVisible());
    await press(id('open-pause'));
    assert.equal(await readMode(id('hunger-mode-off')),'true');
    const old=await save();
    assert.equal(old.stats.hunger,undefined);
    await press(id('hunger-mode-relaxed'));
    assert.equal(await readMode(id('hunger-mode-relaxed')),'true');
    await press(id('hunger-mode-standard'));
    assert.equal(await readMode(id('hunger-mode-standard')),'true');
    await page.screenshot({path:resolve(output,`red-dawn-hunger-${label}-mode.png`)});
    const configured=await save();
    assert.deepEqual(configured.stats.hunger,{schema:1,mode:'standard',food:100});
    await load();
    await id('hunger-status').waitFor({state:'visible'});
    await load({...configured,stats:{...configured.stats,health:100,hunger:{...configured.stats.hunger,food:10}}});
    assert.match(await id('hunger-status').innerText(),/Low/);
    await press(id('slot-3'));
    await waitText('#toast','Used Field Ration');
    assert(!/Low/.test(await id('hunger-status').innerText()));
    await page.screenshot({path:resolve(output,`red-dawn-hunger-${label}-fed.png`)});
    await press(id('open-pause'));
    const fed=await save();
    assert.equal(fed.stats.health,100);
    assert(fed.stats.hunger.food>42 && fed.stats.hunger.food<=45);
    assert.equal(fed.inventory.items.field_ration,1);
    await press(id('hunger-mode-off'));
    const disabled=await save();
    assert.equal(disabled.stats.hunger.mode,'off');
    assert.equal(disabled.stats.hunger.food,fed.stats.hunger.food);
    await load();
    assert(!await id('hunger-status').isVisible());
    await load({...fed,stats:{...fed.stats,health:.02,hunger:{schema:1,mode:'standard',food:0}}});
    await waitText('#toast','Suit failure. Back at the landing pod.');
    await press(id('open-pause'));
    const revived=await save();
    assert(revived.stats.hunger.food>58);
    assert(revived.stats.health>=75 && revived.stats.oxygen>0);
    assert.deepEqual(errors,[]);
    await ctx.close();
    console.log(`${label}: old save Off, explicit modes, ration feeds at full health, persistence and starvation revival verified`);
  }
} finally { await browser.close(); }
