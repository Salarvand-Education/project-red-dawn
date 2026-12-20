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
const room={id:1,x,z,y:floor,turn:0,shell:true,seal:true,window:true,locker:{water_bottle:2},lamp:true};
const entry={x:x-5.1,z,yaw:-Math.PI/2,pitch:-.03,jetpackUnlocked:false,jetpackFuel:1};
const fixture={version:4,savedAt:1700000000000,player:entry,
  environment:{dayTime:.5,dayCount:2},stats:{oxygen:84,hydration:90,health:98},
  terraform:{schema:1,values:{oxygen:0,heat:13,pressure:28,biomass:0,water:0},stage:0,surveyDone:false,fieldJobsDone:[]},
  resources:[],expeditions:{schema:1,active:null,progress:{}},buildings:[],
  inventory:{items:{silicon:5,cobalt:3}},habitats:{schema:1,nextId:2,rooms:[room]}};
await mkdir(output,{recursive:true});
try {
  for (const [label,opts] of [['desktop',{viewport:{width:1280,height:800}}],['rotated-touch',{viewport:{width:430,height:932},isMobile:true,hasTouch:true,deviceScaleFactor:1}]]) {
    if (process.env.RED_DAWN_TEST_MODE && process.env.RED_DAWN_TEST_MODE!==label) continue;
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
    await load(fixture);
    await text('#prompt','Habitat Room');
    await press(id('open-build'));
    await press(id('build-habitat-leftDoor'));
    await text('#prompt','Ready to place');
    if(touch) await press(page.locator('#place')); else await page.keyboard.press('e');
    await text('#toast','Built Left Pressure Door');
    const installed=await save();
    assert.deepEqual(installed.habitats.rooms,[{...room,leftDoor:true}]);
    assert.deepEqual(installed.inventory.items,{silicon:3,cobalt:2});
    await page.screenshot({path:resolve(output,`red-dawn-left-door-${label}-opening.png`)});
    await load(installed,{...entry,x:x-2.95});
    assert.notEqual(await id('oxygen-status').getAttribute('data-state'),'refill');
    const cdp=touch?await ctx.newCDPSession(page):null;
    const joystick=touch?await page.locator('#joystick').boundingBox():null;
    if(touch){
      assert(joystick);
      const point={x:joystick.x+joystick.width*.82,y:joystick.y+joystick.height*.5,id:1};
      await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point]});
    } else await page.keyboard.down('w');
    try {
      await page.waitForFunction(()=>document.querySelector('[data-testid=oxygen-status]')?.dataset.state==='refill',null,{timeout:25000});
    } finally {
      if(touch) await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
      else await page.keyboard.up('w');
    }
    await text('#oxygen-number','100%');
    const crossed=await save();
    assert(crossed.player.x>x-2.18 && crossed.player.x<x+2.18,`Door did not admit player: x=${crossed.player.x}`);
    assert(Math.abs(crossed.player.z-z)<.25);
    assert.deepEqual(crossed.habitats,installed.habitats);
    const front={...entry,x:x+.86,z:z+3.75,yaw:0,pitch:0};
    await load(crossed,front);
    await text('#prompt','Pressure Door');
    assert.doesNotMatch(await page.locator('#prompt').innerText(),/Left Pressure Door/);
    if(touch) await press(page.locator('#touch-deconstruct')); else await page.keyboard.press('f');
    await text('#toast','Dismantle the left Pressure Door first');
    const refused=await save();
    assert.deepEqual(refused.habitats,crossed.habitats);
    assert.deepEqual(refused.inventory,crossed.inventory);
    await load(refused,{...entry,x:x-3.75,z:z+.87,pitch:0});
    await text('#prompt','Left Pressure Door');
    if(touch) await press(page.locator('#touch-deconstruct')); else await page.keyboard.press('f');
    await text('#toast','Habitat part dismantled');
    await text('#prompt','Habitat Room');
    const removed=await save();
    assert.deepEqual(removed.habitats,fixture.habitats);
    assert.deepEqual(removed.inventory,fixture.inventory);
    await load(removed,entry);
    await text('#prompt','Habitat Room');
    await page.screenshot({path:resolve(output,`red-dawn-left-door-${label}-closed.png`)});
    await load(removed,front);
    await text('#prompt','Pressure Door');
    if(touch) await press(page.locator('#touch-deconstruct')); else await page.keyboard.press('f');
    await text('#toast','Habitat part dismantled');
    const frontRemoved=await save();
    assert.equal(frontRemoved.habitats.rooms[0].seal,false);
    assert.deepEqual(errors,[]);
    await ctx.close();
    console.log(`${label}: placed, crossed the reloaded opening and recovered pressure; front removal refused; exact refund restores the solid wall and unlocks front removal`);
  }
} finally { await browser.close(); }
