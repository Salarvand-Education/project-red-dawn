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
const [old,completed]=rooms;
const foundation={...completed,shell:false,seal:false};
const pose=(x,z,aimX,aimZ,aimY)=>({x,z,yaw:Math.atan2(x-aimX,z-aimZ),pitch:Math.atan2(aimY-(terrain.getHeightAt(x,z)+1.7),Math.hypot(aimX-x,aimZ-z)),jetpackUnlocked:false,jetpackFuel:1});
const entry=pose(6.93,-45.92,old.x,old.z+EDGE,old.y+1.19);
const fixture={version:4,savedAt:1700000000000,player:entry,
  environment:{dayTime:.5,dayCount:2},stats:{oxygen:88,hydration:88,health:98},
  terraform:{schema:1,values:{oxygen:0,heat:13,pressure:28,biomass:0,water:0},stage:0,surveyDone:false,fieldJobsDone:[]},
  resources:[],expeditions:{schema:1,active:null,progress:{}},buildings:[],
  inventory:{items:{iron:12,titanium:6,silicon:4,cobalt:2}},habitats:{schema:1,nextId:2,rooms:[old]}};
await mkdir(output,{recursive:true});
try {
  for(const [label,opts] of [['desktop',{viewport:{width:1280,height:800}}],['rotated-touch',{viewport:{width:430,height:932},isMobile:true,hasTouch:true,deviceScaleFactor:1}]]) {
    const touch=label==='rotated-touch', ctx=await browser.newContext(opts), page=await ctx.newPage();
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    page.setDefaultTimeout(15000);
    await page.goto(url);
    const id=name=>page.getByTestId(name);
    const press=loc=>touch?loc.tap():loc.click();
    const text=(selector,expected)=>page.waitForFunction(({selector,expected})=>document.querySelector(selector)?.innerText.includes(expected),{selector,expected});
    const load=async (data,player=data.player)=>{
      await page.evaluate(({key,settingsKey,data,player,touch})=>{
        localStorage.setItem(key,JSON.stringify({...data,player}));
        localStorage.setItem(settingsKey,JSON.stringify({pointerLock:false,mute:true,touch,shadows:false}));
      },{key,settingsKey,data,player,touch});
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
    const stage=async(kind)=>{
      await press(id('open-build'));
      await press(id(`build-habitat-${kind}`));
      await text('#prompt','Ready to place');
    };
    const place=async(label)=>{
      if(touch) await press(page.locator('#place')); else await page.keyboard.press('e');
      await text('#toast',`Built ${label}`);
    };
    const remove=async()=>{
      if(touch) await press(page.locator('#touch-deconstruct')); else await page.keyboard.press('f');
      await text('#toast','Habitat part dismantled');
    };
    await load(fixture);
    await stage('extension');
    await page.screenshot({path:resolve(output,`red-dawn-snap-extension-${label}-preview.png`)});
    await place('Snap Extension Foundation');
    const snapped=await save();
    assert.deepEqual(snapped.habitats,{schema:1,nextId:3,rooms:[old,foundation]});
    assert.deepEqual(snapped.inventory.items,{...fixture.inventory.items,iron:9,titanium:5});
    const target=pose(8.9,-48,4,-48,foundation.y+.12);
    await load(snapped,target);
    await text('#prompt','Habitat Foundation');
    await remove();
    const refunded=await save();
    assert.deepEqual(refunded.habitats,{schema:1,nextId:3,rooms:[old]});
    assert.deepEqual(refunded.inventory,fixture.inventory);
    await load(snapped,target);
    await stage('shell');
    await place('Habitat Room');
    await stage('seal');
    await place('Pressure Door');
    const finishedRoom=await save();
    assert.deepEqual(finishedRoom.habitats,{schema:1,nextId:3,rooms:[old,completed]});
    await load(finishedRoom,pose(9.1,-51,4,-51,old.y+1));
    await stage('connector');
    await place('Pressure Connector');
    const joined=await save();
    assert.deepEqual(joined.habitats,{schema:1,nextId:3,rooms,connectors:[{a:1,b:2}]});
    assert.deepEqual(joined.inventory.items,{iron:3,titanium:2,silicon:1,cobalt:1});
    await load(joined,{...joined.player,x:4,z:-51,yaw:Math.PI,pitch:0});
    await text('#oxygen-number','100%');
    await page.screenshot({path:resolve(output,`red-dawn-snap-extension-${label}-joined.png`)});
    assert.deepEqual(errors,[]);
    await ctx.close();
    console.log(`${label}: snapped ordinary foundation from aimed door, exact refund, new room and door, joined pressure corridor after save/reload`);
  }
} finally { await browser.close(); }
