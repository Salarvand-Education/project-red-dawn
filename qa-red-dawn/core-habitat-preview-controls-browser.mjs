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
const room=(id,x,z,turn,optional={})=>({id,x,z,y:Math.max(...[0,-EDGE,EDGE].flatMap(dx=>[0,-EDGE,EDGE].map(dz=>terrain.getHeightAt(x+dx,z+dz))))+.09,turn,shell:true,seal:true,...optional});
const center=room(1,36,-32,0,{leftDoor:true}), front=room(2,36,-26,2);
const pose=(x,z,aimX,aimZ,aimY)=>({x,z,yaw:Math.atan2(x-aimX,z-aimZ),pitch:Math.atan2(aimY-(terrain.getHeightAt(x,z)+1.7),Math.hypot(aimX-x,aimZ-z)),jetpackUnlocked:false,jetpackFuel:1});
const aiming=pose(27.95,-29.13,center.x-EDGE,center.z,center.y+1.2);
const wrong={...aiming,yaw:aiming.yaw+Math.PI/2};
const foundationPose=pose(30,-37.1,30,-32,0);
const fixture={version:4,savedAt:1700000000000,player:wrong,
  environment:{dayTime:.5,dayCount:2},stats:{oxygen:84,hydration:90,health:98},
  terraform:{schema:1,values:{oxygen:0,heat:13,pressure:28,biomass:0,water:0},stage:0,surveyDone:false,fieldJobsDone:[]},
  resources:[],expeditions:{schema:1,active:null,progress:{}},buildings:[],
  inventory:{items:{iron:16,titanium:9,silicon:8,cobalt:4}},habitats:{schema:1,nextId:3,rooms:[center,front],connectors:[{a:1,b:2}]}};
await mkdir(output,{recursive:true});
try {
  for (const [label,opts] of [['desktop',{viewport:{width:1280,height:800}}],['rotated-touch',{viewport:{width:430,height:932},isMobile:true,hasTouch:true,deviceScaleFactor:1}]]) {
    if(process.env.RED_DAWN_HABITAT_CONTROLS_MODE && process.env.RED_DAWN_HABITAT_CONTROLS_MODE!==label) continue;
    const touch=label==='rotated-touch',ctx=await browser.newContext(opts),page=await ctx.newPage(),errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    page.setDefaultTimeout(15000);
    await page.goto(url);
    const id=name=>page.getByTestId(name);
    const press=loc=>touch?loc.tap():loc.click();
    const ctl=selector=>page.locator(`#${selector}`);
    const text=(selector,expected)=>page.waitForFunction(({selector,expected})=>document.querySelector(selector)?.innerText.includes(expected),{selector,expected});
    const load=async player=>{
      await page.evaluate(({key,settingsKey,data,player,touch})=>{
        localStorage.setItem(key,JSON.stringify({...data,player}));
        localStorage.setItem(settingsKey,JSON.stringify({pointerLock:false,mute:true,touch,shadows:false}));
      },{key,settingsKey,data:fixture,player,touch});
      await page.reload({waitUntil:'networkidle'});
      await press(id('continue-game'));
    };
    const menu=()=>press(id('open-build'));
    const pick=async kind=>{
      await menu();
      await press(id(`build-habitat-${kind}`));
      await ctl('placement-controls').waitFor({state:'visible'});
      await text('#prompt',({'extension':'Snap Extension Foundation','foundation':'Habitat Foundation','window':'Sealed Window','leftDoor':'Left Pressure Door','branchConnector':'Side Pressure Connector'})[kind]);
    };
    const cancel=async()=>{
      await press(ctl('cancel-placement'));
      await ctl('placement-controls').waitFor({state:'hidden'});
    };
    const snapshot=state=>page.screenshot({path:resolve(output,`red-dawn-preview-controls-${label}-${state}.png`)});
    await load(wrong);
    await pick('extension');
    await text('#prompt','Outside: aim through a front or left door.');
    assert.equal(await ctl('rotate').isVisible(),false);
    assert.equal(await ctl('place').isEnabled(),false);
    assert.equal(await ctl('cancel-placement').isEnabled(),true);
    await snapshot('guidance');
    await cancel();
    for (const kind of ['window','leftDoor','branchConnector']) {
      await pick(kind);
      assert.equal(await ctl('rotate').isVisible(),false,kind);
      await cancel();
    }
    await load(foundationPose);
    await pick('foundation');
    await text('#prompt','Rotate for the doorway');
    await ctl('rotate').waitFor({state:'visible'});
    await press(ctl('rotate'));
    await snapshot('free-foundation');
    if(touch) await press(ctl('place')); else await page.keyboard.press('e');
    await text('#toast','Built Habitat Foundation');
    await press(id('open-pause'));
    await press(id('save-game'));
    assert.equal(await page.evaluate(key=>JSON.parse(localStorage.getItem(key)).habitats.rooms.at(-1).turn,key),1);
    await load(aiming);
    await pick('extension');
    await text('#prompt','Ready to place');
    assert.equal(await ctl('rotate').isVisible(),false);
    assert.equal(await ctl('place').isEnabled(),true);
    await snapshot('ready');
    await cancel();
    await menu();
    await press(id('build-wind_turbine'));
    await press(ctl('select-structure'));
    await ctl('placement-controls').waitFor({state:'visible'});
    assert.equal(await ctl('rotate').isVisible(),true);
    assert.equal(await ctl('rotate').isEnabled(),true);
    await cancel();
    assert.deepEqual(errors,[]);
    await ctx.close();
    console.log(`${label}: fixed Habitat kits hide Rotate, invalid snap shows accurate guidance, legal snap keeps Place, ordinary foundation rotates and persists, wind controls stay available`);
  }
} finally { await browser.close(); }
