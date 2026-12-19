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
const only=process.env.RED_DAWN_BRANCH_BROWSER_MODE;
assert(!only || ['desktop','rotated-touch','flood'].includes(only));
const terrain=new Terrain(), x=36, z=-32;
const room=(id,x,z,turn,optional={})=>({id,x,z,y:Math.max(...[0,-EDGE,EDGE].flatMap(dx=>[0,-EDGE,EDGE].map(dz=>terrain.getHeightAt(x+dx,z+dz))))+.09,turn,shell:true,seal:true,...optional});
const rooms=[room(1,x,z,0,{leftDoor:true}),room(2,x,z+6,2),room(3,x-6,z,1)];
const entry={x:x-3,z:z-5.1,yaw:Math.PI,pitch:0,jetpackUnlocked:false,jetpackFuel:1};
const fixture={version:4,savedAt:1700000000000,player:entry,
  environment:{dayTime:.5,dayCount:2},stats:{oxygen:84,hydration:90,health:98},
  terraform:{schema:1,values:{oxygen:0,heat:13,pressure:28,biomass:0,water:0},stage:0,surveyDone:false,fieldJobsDone:[]},
  resources:[],expeditions:{schema:1,active:null,progress:{}},buildings:[],
  inventory:{items:{iron:6,titanium:4,silicon:4}},habitats:{schema:1,nextId:4,rooms,connectors:[{a:1,b:2}]}};
await mkdir(output,{recursive:true});
try {
  for (const [label,opts] of [['desktop',{viewport:{width:1280,height:800}}],['rotated-touch',{viewport:{width:430,height:932},isMobile:true,hasTouch:true,deviceScaleFactor:1}]]) {
    if(only && label!==(only==='flood'?'desktop':only)) continue;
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
    const refill=()=>page.waitForFunction(()=>document.querySelector('[data-testid=oxygen-status]')?.dataset.state==='refill');
    if (only==='flood') {
      const fx=56,fz=-24;
      // Real terrain: the western room floods at Liquid Water, the other two stay dry.
      const basins=[room(1,fx,fz,0,{leftDoor:true}),room(2,fx,fz+6,2),room(3,fx-6,fz,1)];
      const habitats={...fixture.habitats,rooms:basins,branchLinks:[{a:1,b:3}]};
      const branch={...entry,x:fx-3,z:fz,yaw:-Math.PI/2};
      const front={...entry,x:fx,z:fz+3,yaw:Math.PI};
      const dry={...fixture,habitats};
      const wet={...dry,terraform:{...dry.terraform,stage:3,values:{oxygen:0,heat:690,pressure:830,biomass:0,water:1570}}};
      await load(dry,branch);
      await refill();
      await text('#oxygen-number','100%');
      await load(wet,branch);
      await text('#stage-name','Liquid Water');
      const start=await page.locator('#clock').innerText();
      await page.waitForFunction(start=>document.querySelector('[data-testid=oxygen-status]')?.dataset.state==='normal' && document.querySelector('#clock')?.innerText!==start,start,{timeout:30000});
      await page.screenshot({path:resolve(output,'red-dawn-side-connector-flooded.png')});
      const flooded=await save();
      assert(flooded.stats.oxygen<dry.stats.oxygen);
      assert.deepEqual(flooded.habitats,habitats);
      assert.deepEqual(flooded.inventory,fixture.inventory);
      await load(flooded,front);
      await refill();
      await text('#oxygen-number','100%');
      assert.deepEqual((await save()).habitats,habitats);
      await load({...flooded,terraform:dry.terraform,stats:dry.stats},branch);
      await refill();
      await text('#oxygen-number','100%');
      assert.deepEqual((await save()).habitats,habitats);
      assert.deepEqual(errors,[]);
      await ctx.close();
      console.log('desktop flood: a real wet-terrain endpoint prevents branch refill and consumes oxygen, preserves branch and stock on Save, dry front corridor still refills, restored dry branch refills again');
      continue;
    }
    await load(fixture);
    await press(id('open-build'));
    await press(id('build-habitat-branchConnector'));
    await text('#prompt','Ready to place');
    if(touch) await press(page.locator('#place')); else await page.keyboard.press('e');
    await text('#toast','Built Side Pressure Connector');
    await text('#prompt','Side Pressure Connector');
    await page.screenshot({path:resolve(output,`red-dawn-side-connector-${label}-outside.png`)});
    const installed=await save();
    assert.deepEqual(installed.habitats,{...fixture.habitats,branchLinks:[{a:1,b:3}]});
    assert.deepEqual(installed.inventory.items,{iron:4,titanium:3,silicon:3});
    await load(installed,{...entry,x:x-3,z,yaw:-Math.PI/2});
    await refill();
    await text('#oxygen-number','100%');
    await page.screenshot({path:resolve(output,`red-dawn-side-connector-${label}-inside.png`)});
    await load(installed,{...entry,x:x-3.94,z,yaw:-Math.PI/2});
    await refill();
    await text('#oxygen-number','100%');
    await page.evaluate(()=>{
      const oxygen=document.querySelector('[data-testid=oxygen-status]');
      window.leftPressure=false;
      new MutationObserver(records=>{
        if(records.some(r=>r.oldValue==='normal'||r.oldValue==='low')) window.leftPressure=true;
      }).observe(oxygen,{attributes:true,attributeFilter:['data-state'],attributeOldValue:true});
    });
    const cdp=touch?await ctx.newCDPSession(page):null;
    const joystick=touch?await page.locator('#joystick').boundingBox():null;
    const start=await page.locator('#clock').innerText();
    if(touch){
      assert(joystick);
      const point={x:joystick.x+joystick.width*.82,y:joystick.y+joystick.height*.5,id:1};
      await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point]});
    } else await page.keyboard.down('w');
    try {
      await page.waitForFunction(start=>{
        const min=value=>{const m=value.match(/(\d+):(\d+)/);return m?Number(m[1])*60+Number(m[2]):0;};
        return (min(document.querySelector('#clock').innerText)-min(start)+1440)%1440>=4;
      },start,{timeout:30000});
    } finally {
      if(touch) await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
      else await page.keyboard.up('w');
    }
    assert.equal(await page.evaluate(()=>window.leftPressure),false);
    const crossed=await save();
    assert(crossed.player.x>x-2.18 && crossed.player.x<x+2.18,`Failed to cross from side room: x=${crossed.player.x}`);
    assert(Math.abs(crossed.player.z-z)<.28);
    assert.equal(crossed.stats.oxygen,100);
    await load(crossed,entry);
    await text('#prompt','Side Pressure Connector');
    if(touch) await press(page.locator('#touch-deconstruct')); else await page.keyboard.press('f');
    await text('#toast','Habitat part dismantled');
    const removed=await save();
    assert.deepEqual(removed.habitats,fixture.habitats);
    assert.deepEqual(removed.inventory,fixture.inventory);
    await load(removed,{...entry,x,z:z+3,yaw:Math.PI});
    await refill();
    await text('#oxygen-number','100%');
    assert.deepEqual(errors,[]);
    await ctx.close();
    console.log(`${label}: active third-room branch built, saved/reloaded and traversed at full oxygen; removal refunds and leaves legacy front corridor intact`);
  }
} finally { await browser.close(); }
