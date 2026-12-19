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
const terrain=new Terrain(), x=36, z=-32;
const room=(id,x,z,turn,optional={})=>({id,x,z,y:Math.max(...[0,-EDGE,EDGE].flatMap(dx=>[0,-EDGE,EDGE].map(dz=>terrain.getHeightAt(x+dx,z+dz))))+.09,turn,shell:true,seal:true,...optional});
const rooms=[room(1,x,z,0,{leftDoor:true}),room(2,x,z+6,2),room(3,x-6,z,1)];
const [center,front,side]=rooms;
const foundation={...side,shell:false,seal:false};
const pose=(x,z,aimX,aimZ,aimY)=>({x,z,yaw:Math.atan2(x-aimX,z-aimZ),pitch:Math.atan2(aimY-(terrain.getHeightAt(x,z)+1.7),Math.hypot(aimX-x,aimZ-z)),jetpackUnlocked:false,jetpackFuel:1});
const entry=pose(27.95,-29.13,center.x-EDGE,center.z,center.y+1.2);
const fixture={version:4,savedAt:1700000000000,player:entry,
  environment:{dayTime:.5,dayCount:2},stats:{oxygen:84,hydration:90,health:98},
  terraform:{schema:1,values:{oxygen:0,heat:13,pressure:28,biomass:0,water:0},stage:0,surveyDone:false,fieldJobsDone:[]},
  resources:[],expeditions:{schema:1,active:null,progress:{}},buildings:[],
  inventory:{items:{iron:13,titanium:7,silicon:5,cobalt:3}},habitats:{schema:1,nextId:3,rooms:[center,front],connectors:[{a:1,b:2}]}};
await mkdir(output,{recursive:true});
try {
  for (const [label,opts] of [['desktop',{viewport:{width:1280,height:800}}],['rotated-touch',{viewport:{width:430,height:932},isMobile:true,hasTouch:true,deviceScaleFactor:1}]]) {
    if(process.env.RED_DAWN_LEFT_SNAP_BROWSER_MODE && process.env.RED_DAWN_LEFT_SNAP_BROWSER_MODE!==label) continue;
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
    const stage=async kind=>{
      await press(id('open-build'));
      await press(id(`build-habitat-${kind}`));
      await text('#prompt','Ready to place');
    };
    const place=async expected=>{
      if(touch) await press(page.locator('#place')); else await page.keyboard.press('e');
      await text('#toast',`Built ${expected}`);
    };
    await load(fixture);
    await stage('extension');
    await page.screenshot({path:resolve(output,`red-dawn-left-snap-${label}-preview.png`)});
    await place('Snap Extension Foundation');
    const snapped=await save();
    assert.deepEqual(snapped.habitats,{...fixture.habitats,nextId:4,rooms:[center,front,foundation]});
    assert.deepEqual(snapped.inventory.items,{...fixture.inventory.items,iron:10,titanium:6});
    const target=pose(side.x,side.z-5.1,side.x,side.z,side.y+.02);
    await load(snapped,target);
    await text('#prompt','Habitat Foundation');
    if(touch) await press(page.locator('#touch-deconstruct')); else await page.keyboard.press('f');
    await text('#toast','Habitat part dismantled');
    const refunded=await save();
    assert.deepEqual(refunded.habitats,{...fixture.habitats,nextId:4});
    assert.deepEqual(refunded.inventory,fixture.inventory);
    await load(snapped,target);
    await stage('shell');
    await place('Habitat Room');
    await stage('seal');
    await place('Pressure Door');
    const completed=await save();
    assert.deepEqual(completed.habitats,{...fixture.habitats,nextId:4,rooms});
    await load(completed,{...entry,x:x-3,z:z-5.1,yaw:Math.PI,pitch:0});
    await stage('branchConnector');
    await place('Side Pressure Connector');
    await text('#prompt','Side Pressure Connector');
    await page.screenshot({path:resolve(output,`red-dawn-left-snap-${label}-branch.png`)});
    const connected=await save();
    assert.deepEqual(connected.habitats,{...fixture.habitats,nextId:4,rooms,branchLinks:[{a:1,b:3}]});
    assert.deepEqual(connected.inventory.items,{iron:4,titanium:3,silicon:2,cobalt:2});
    await load(connected,{...entry,x:x-3,z,yaw:-Math.PI/2,pitch:0});
    await text('#oxygen-number','100%');
    assert.equal(await id('oxygen-status').getAttribute('data-state'),'refill');
    assert.deepEqual(errors,[]);
    await ctx.close();
    console.log(`${label}: free left aperture snapped an ordinary foundation; exact refund; finished third room and kept the existing front corridor`);
  }
} finally { await browser.close(); }
