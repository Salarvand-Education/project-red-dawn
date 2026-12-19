import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const browser = await chromium.launch({executablePath:process.env.CHROME_PATH,args:['--no-sandbox','--ignore-gpu-blocklist','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const output = process.env.RED_DAWN_SCREENSHOT_DIR ?? 'artifacts';
const url = process.env.RED_DAWN_URL ?? 'http://127.0.0.1:3005/solo-standalone.html';
const key = 'project-red-dawn:save:v1', settingsKey = 'project-red-dawn:settings:v1';
const fixture = {version:4,savedAt:1700000000000,
  player:{x:28,z:27.1,yaw:0,pitch:0,jetpackUnlocked:false,jetpackFuel:1},
  environment:{dayTime:0.41,dayCount:2},stats:{oxygen:62,hydration:50,health:90},
  terraform:{schema:1,values:{oxygen:0,heat:13,pressure:28,biomass:0,water:0},stage:0,surveyDone:false,fieldJobsDone:[]},
  resources:[],expeditions:{schema:1,active:null,progress:{}},
  buildings:[],inventory:{items:{iron:16,titanium:9,cobalt:6,silicon:6}}};
await mkdir(output,{recursive:true});
try {
  for (const [label,opts] of [['desktop',{viewport:{width:1280,height:800}}], ['rotated-touch',{viewport:{width:844,height:390},isMobile:true,hasTouch:true,deviceScaleFactor:1}]]) {
    const touch = label==='rotated-touch';
    const ctx=await browser.newContext(opts);
    const page=await ctx.newPage();
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    page.setDefaultTimeout(12000);
    await page.goto(url);
    const id=name=>page.getByTestId(name);
    const press=loc=>touch?loc.tap():loc.click();
    const text=async (selector,expected)=>page.waitForFunction(({selector,expected})=>document.querySelector(selector)?.innerText.includes(expected),{selector,expected});
    const load=async data=>{
      if(data) await page.evaluate(({key,settingsKey,data,touch})=>{
        localStorage.setItem(key,JSON.stringify(data));
        localStorage.setItem(settingsKey,JSON.stringify({pointerLock:false,mute:true,touch,shadows:false}));
      },{key,settingsKey,data,touch});
      await page.reload({waitUntil:'networkidle'});
      await press(id('continue-game'));
    };
    const save=async ()=>{
      await press(id('open-pause'));
      await press(id('save-game'));
      const data=await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),key);
      await press(id('close-menu'));
      return data;
    };
    const place=async (kind,name)=>{
      await press(id('open-build'));
      await press(id(`build-habitat-${kind}`));
      await text('#prompt','Ready to place');
      if(touch) await press(page.locator('#place')); else await page.keyboard.press('e');
      await text('#toast',`Built ${name}`);
    };
    await load(fixture);
    await place('foundation','Habitat Foundation');
    await place('shell','Habitat Room');
    await place('seal','Pressure Door');
    const built=await save();
    assert.equal(built.habitats.rooms.length,1);
    const [room]=built.habitats.rooms;
    assert.deepEqual({x:room.x,z:room.z,turn:room.turn,shell:room.shell,seal:room.seal},{x:28,z:22,turn:0,shell:true,seal:true});
    assert.deepEqual(built.inventory.items,{iron:9,titanium:6,cobalt:5,silicon:4});
    assert.deepEqual(built.buildings,[]);
    await page.screenshot({path:resolve(output,`red-dawn-habitat-${label}-exterior.png`)});
    if(!touch) {
      await page.keyboard.down('w');
      try { await page.waitForFunction(()=>document.querySelector('[data-testid=oxygen-status]')?.dataset.state==='refill'); }
      finally { await page.keyboard.up('w'); }
      const entered=await save();
      assert(entered.player.z < room.z+2.25 && entered.player.z > room.z-2.25);
    }
    await load({...built,player:{...built.player,x:room.x,z:room.z+.7,pitch:-.08},stats:{...built.stats,oxygen:94}});
    await page.waitForFunction(()=>document.querySelector('[data-testid=oxygen-status]')?.dataset.state==='refill');
    await text('#oxygen-number','100%');
    await text('#prompt','Step outside to dismantle');
    const inside=await save();
    assert.deepEqual(inside.habitats,built.habitats);
    assert.equal(inside.stats.oxygen,100);
    await page.screenshot({path:resolve(output,`red-dawn-habitat-${label}-interior.png`)});
    if(!touch) {
      const dismantle=async (data,pose,target)=>{
        await load({...data,player:{...data.player,...pose}});
        await text('#prompt',target);
        await page.keyboard.press('f');
        await text('#toast','Habitat part dismantled');
        return save();
      };
      const unsealed=await dismantle(inside,{x:28.86,z:26,yaw:0,pitch:-.1},'Pressure Door');
      const shellGone=await dismantle(unsealed,{x:28,z:26,yaw:0,pitch:0},'Habitat Room');
      const clear=await dismantle(shellGone,{x:28,z:26,yaw:0,pitch:-.55},'Habitat Foundation');
      assert.equal(clear.habitats,undefined);
      assert.deepEqual(clear.inventory,fixture.inventory);
    }
    assert.deepEqual(errors,[]);
    await ctx.close();
    console.log(`${label}: real 3-D foundation/room/door placement, save, dry passive oxygen and reload verified`);
  }
} finally { await browser.close(); }
