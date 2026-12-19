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
const terrain=new Terrain();
const rooms=[[-54,0],[-48,2]].map(([z,turn],i)=>({id:i+1,x:4,z,y:Math.max(...[0,-EDGE,EDGE].flatMap(dx=>[0,-EDGE,EDGE].map(dz=>terrain.getHeightAt(4+dx,z+dz))))+.09,turn,shell:true,seal:true}));
const fixture={version:4,savedAt:1700000000000,
  player:{x:4,z:-54.4,yaw:Math.PI,pitch:0,jetpackUnlocked:false,jetpackFuel:1},
  environment:{dayTime:.5,dayCount:2},stats:{oxygen:56,hydration:54,health:98},
  terraform:{schema:1,values:{oxygen:0,heat:13,pressure:28,biomass:0,water:0},stage:0,surveyDone:false,fieldJobsDone:[]},
  resources:[],expeditions:{schema:1,active:null,progress:{}},buildings:[],
  inventory:{items:{iron:7,titanium:4,silicon:3}},habitats:{schema:1,nextId:3,rooms}};
await mkdir(output,{recursive:true});
try {
  for(const [label,opts] of [['desktop',{viewport:{width:1280,height:800}}],['rotated-touch',{viewport:{width:430,height:932},isMobile:true,hasTouch:true,deviceScaleFactor:1}]]) {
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
    assert.equal((await save()).habitats.connectors,undefined);
    await press(id('open-build'));
    await press(id('build-habitat-connector'));
    await text('#prompt','Ready to place');
    if(touch) await press(page.locator('#place')); else await page.keyboard.press('e');
    await text('#toast','Built Pressure Connector');
    const built=await save();
    assert.deepEqual(built.habitats.connectors,[{a:1,b:2}]);
    assert.deepEqual(built.habitats.rooms,rooms);
    assert.deepEqual(built.inventory.items,{iron:5,titanium:3,silicon:2});
    await page.screenshot({path:resolve(output,`red-dawn-linked-habitat-${label}-joined.png`)});
    if(!touch){
      await page.evaluate(()=>{
        const oxygen=document.querySelector('[data-testid=oxygen-status]');
        window.__leftShelter=false;
        new MutationObserver(records=>{ if(records.some(r=>r.oldValue==='normal' || r.oldValue==='low')) window.__leftShelter=true; }).observe(oxygen,{attributes:true,attributeFilter:['data-state'],attributeOldValue:true});
      });
      // Wait by the in-game clock rather than software-rendered wall time.
      const start=await page.locator('#clock').innerText();
      await page.keyboard.down('w');
      try {
        await page.waitForFunction(start=>{
          const minutes=label=>{const m=label.match(/(\d+):(\d+)/);return m?Number(m[1])*60+Number(m[2]):0;};
          return (minutes(document.querySelector('#clock').innerText)-minutes(start)+1440)%1440>=6;
        },start,{timeout:40000});
      } finally { await page.keyboard.up('w'); }
      const crossed=await save();
      assert(crossed.player.z>-50.2 && crossed.player.z<-45.6,`Stopped at z=${crossed.player.z}`);
      assert.equal(await page.evaluate(()=>window.__leftShelter),false);
    }
    await load({...built,player:{...built.player,x:4,z:-51},stats:{...built.stats,oxygen:93}});
    await page.waitForFunction(()=>document.querySelector('[data-testid=oxygen-status]')?.dataset.state==='refill');
    await text('#oxygen-number','100%');
    await page.screenshot({path:resolve(output,`red-dawn-linked-habitat-${label}-tunnel.png`)});
    const reloaded=await save();
    assert.deepEqual(reloaded.habitats,built.habitats);
    assert.equal(reloaded.stats.oxygen,100);
    await load({...reloaded,player:{...reloaded.player,x:7,z:-51,yaw:Math.PI/2,pitch:0}});
    await text('#prompt','Pressure Connector');
    if(touch) await press(page.locator('#touch-deconstruct')); else await page.keyboard.press('f');
    await text('#toast','Habitat part dismantled');
    const restored=await save();
    assert.deepEqual(restored.habitats,fixture.habitats);
    assert.deepEqual(restored.inventory,fixture.inventory);
    assert.deepEqual(errors,[]);
    await ctx.close();
    console.log(`${label}: snap two existing rooms, save/restore oxygen corridor, dismantle/refund verified`);
  }
} finally { await browser.close(); }
