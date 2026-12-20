import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { Terrain } from '../src/world/Terrain.js';
import { EDGE } from '../src/gameplay/HabitatLayout.js';
const { chromium }=await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,args:['--no-sandbox','--ignore-gpu-blocklist','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const output=process.env.RED_DAWN_SCREENSHOT_DIR ?? 'artifacts';
const url=process.env.RED_DAWN_URL ?? 'http://127.0.0.1:3005/solo-standalone.html';
const key='project-red-dawn:save:v1', settingsKey='project-red-dawn:settings:v1';
const terrain=new Terrain(), x=28, z=22;
const floor=Math.max(...[0,-EDGE,EDGE].flatMap(dx=>[0,-EDGE,EDGE].map(dz=>terrain.getHeightAt(x+dx,z+dz))))+.09;
const room={id:1,x,z,y:floor,turn:0,shell:true,seal:true};
const fixture={version:4,savedAt:1700000000000,
  player:{x,z:16.9,yaw:Math.PI,pitch:-.13,jetpackUnlocked:false,jetpackFuel:1},
  environment:{dayTime:.5,dayCount:2},stats:{oxygen:64,hydration:54,health:95},
  terraform:{schema:1,values:{oxygen:0,heat:13,pressure:28,biomass:0,water:0},stage:0,surveyDone:false,fieldJobsDone:[]},
  resources:[],expeditions:{schema:1,active:null,progress:{}},buildings:[],
  inventory:{items:{silicon:7,titanium:3}},habitats:{schema:1,nextId:2,rooms:[room]}};
await mkdir(output,{recursive:true});
try {
  for(const [label,opts] of [['desktop',{viewport:{width:1280,height:800}}],['rotated-touch',{viewport:{width:430,height:932},isMobile:true,hasTouch:true,deviceScaleFactor:1}]]) {
    if (process.env.RED_DAWN_TEST_MODE && process.env.RED_DAWN_TEST_MODE!==label) continue;
    const touch=label==='rotated-touch', ctx=await browser.newContext(opts), page=await ctx.newPage();
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    page.setDefaultTimeout(12000);
    await page.goto(url);
    const id=name=>page.getByTestId(name);
    const press=loc=>touch?loc.tap():loc.click();
    const text=async (selector,expected)=>page.waitForFunction(({selector,expected})=>document.querySelector(selector)?.innerText.includes(expected),{selector,expected});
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
      const data=await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),key);
      await press(id('close-menu'));
      return data;
    };
    await load(fixture);
    await text('#prompt','Habitat Room');
    await press(id('open-build'));
    await press(id('build-habitat-window'));
    await text('#prompt','Ready to place');
    if(touch) await press(page.locator('#place')); else await page.keyboard.press('e');
    await text('#toast','Built Sealed Window');
    await text('#prompt','Sealed Window');
    const installed=await save();
    assert.deepEqual(installed.habitats.rooms,[{...room,window:true}]);
    assert.deepEqual(installed.inventory.items,{silicon:4,titanium:2});
    await load({...installed,player:{...installed.player,x,z:21.5,yaw:0,pitch:.01},stats:{...installed.stats,oxygen:94}});
    await page.waitForFunction(()=>document.querySelector('[data-testid=oxygen-status]')?.dataset.state==='refill');
    await text('#prompt','Sealed Window');
    await text('#oxygen-number','100%');
    await page.screenshot({path:resolve(output,`red-dawn-habitat-window-${label}-view.png`)});
    if(!touch){
      const start=await page.locator('#clock').innerText();
      await page.keyboard.down('w');
      try { await page.waitForFunction(start=>{
        const minutes=label=>{const m=label.match(/(\d+):(\d+)/);return m?Number(m[1])*60+Number(m[2]):0;};
        return (minutes(document.querySelector('#clock').innerText)-minutes(start)+1440)%1440>=3;
      },start,{timeout:35000}); } finally { await page.keyboard.up('w'); }
      const against=await save();
      assert(against.player.z>19.65 && against.player.z<20.65,`Window body test z=${against.player.z}`);
    }
    await load(installed);
    await text('#prompt','Sealed Window');
    if(touch) await press(page.locator('#touch-deconstruct')); else await page.keyboard.press('f');
    await text('#toast','Habitat part dismantled');
    await text('#prompt','Habitat Room');
    const removed=await save();
    assert.deepEqual(removed.habitats,fixture.habitats);
    assert.deepEqual(removed.inventory,fixture.inventory);
    assert.deepEqual(errors,[]);
    await ctx.close();
    console.log(`${label}: window kit snaps, persists, preserves room oxygen and removes for a full refund`);
  }
} finally { await browser.close(); }
