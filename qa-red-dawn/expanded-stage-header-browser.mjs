import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Terrain } from '../src/world/Terrain.js';

// npm run build:standalone && node qa-red-dawn/expanded-stage-header-browser.mjs
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const variants = new Map();
for (const [name,path] of [['candidate', process.env.RD_EXACT_SOLO ?? 'dist/solo-standalone.html'], ['before',process.env.RD_STAGE_HEADER_BASELINE], ['live',process.env.RD_STAGE_HEADER_LIVE]]) {
  if (path) variants.set(name,await readFile(path));
}
const dir = process.env.RED_DAWN_SCREENSHOT_DIR ?? 'artifacts';
await mkdir(dir,{recursive:true});
const server=createServer((req,res)=>res.writeHead(200,{'content-type':'text/html'}).end(variants.get(new URL(req.url,'http://localhost').pathname.slice(1))));
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const url=`http://127.0.0.1:${server.address().port}/`;
const touch=(width,height)=>({viewport:{width,height},screen:{width,height},isMobile:true,hasTouch:true,
  userAgent:'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36'});
const terrain=new Terrain();
const x=27,z=19,towerZ=16,pitch=Math.atan2(terrain.getHeightAt(x,towerZ)+.9-(terrain.getHeightAt(x,z)+1.7),z-towerZ);
const save={version:4,savedAt:1700000000000,player:{x,z,yaw:0,pitch,jetpackUnlocked:true,jetpackFuel:100},
  environment:{dayTime:.41,dayCount:2},stats:{oxygen:18,hydration:100,health:100},
  terraform:{schema:1,stage:0,values:{}},buildings:[],inventory:{items:{}},resources:[]};
const idleRoute={schema:1,progress:{'mast-baseline':{step:5}}};
const machine={...save,expeditions:idleRoute,buildings:[{kind:'wind_turbine',x,z:towerZ}]};
const active={...machine,stats:{...machine.stats,oxygen:22},player:{...machine.player,x:24,z:13,pitch:Math.atan2(terrain.getHeightAt(24,10)+.9-(terrain.getHeightAt(24,13)+1.7),3)},buildings:[{kind:'wind_turbine',x:24,z:10}],expeditions:{schema:1,active:'mast-baseline',progress:{'mast-baseline':{step:0}}}};
const healthy={...machine,stats:{...save.stats,oxygen:100}};
const healthyActive={...active,stats:healthy.stats};
const inspect=page=>page.evaluate(()=>{
  const box=id=>{
    const el=document.getElementById(id) ?? document.querySelector(`.${id}`);
    if (!el || el.hidden || getComputedStyle(el).visibility === 'hidden') return null;
    const rect=id==='clock' ? (()=>{ const range=document.createRange();range.selectNodeContents(el);return range.getBoundingClientRect(); })() : el.getBoundingClientRect();
    return rect.width && rect.height ? rect : null;
  };
  const gap=(a,b)=>!a || !b ? null : Math.max(b.left-a.right,a.left-b.right,b.top-a.bottom,a.top-b.bottom);
  const hit = el => {
    const r=el.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2;
    return {x,y,hit:el.contains(document.elementFromPoint(x,y))};
  };
  const ids=['mission','clock','toast','prompt','open-pause','telemetry','joystick','shortcuts','rd-touch-tools','stage-index','mission-details','compass','crosshair','mission-kicker-short'];
  const pause=document.getElementById('open-pause'),summary=document.querySelector('#mission-details summary');
  const readings=document.getElementById('stage-readings');
  return {stage:hit(summary),pause:hit(pause),
    clock:box('clock')?.toJSON() ?? null,
    clockText:document.getElementById('clock').textContent.trim(),
    toast:box('toast')?.toJSON() ?? null, prompt:box('prompt')?.toJSON() ?? null,
    readings:{ height:readings.clientHeight,scrollHeight:readings.scrollHeight },
    clockGaps:Object.fromEntries(ids.filter(id=>id!=='clock').map(id=>[id,gap(box('clock'),box(id))])),
    toastGaps:Object.fromEntries(ids.filter(id=>id!=='toast').map(id=>[id,gap(box('toast'),box(id))])),
    promptGaps:Object.fromEntries(ids.filter(id=>id!=='prompt').map(id=>[id,gap(box('prompt'),box(id))]))};
});
const empty={...machine,buildings:[],expeditions:undefined};
const cases=[
  ['rotated-500',touch(260,500),machine,true],['native-500',touch(500,260),machine,true],
  ['rotated-520',touch(260,520),machine,true],['rotated-560',touch(280,560),machine,true],
  ['rotated-500-active',touch(260,500),active,true],['native-500-active',touch(500,260),active,true],
  ['healthy-500',touch(260,500),healthy,true],['healthy-560-active',touch(560,292),healthyActive,true],
  ['native-500-long-calendar',touch(500,260),{...healthy,environment:{...healthy.environment,dayCount:365}},true],
  ['rotated-500-starter-empty',touch(260,500),empty,true],['urgent-480',touch(260,480),machine,false],
  ['healthy-561',touch(561,280),healthy,false],
];
let browser;
try {
  browser=await chromium.launch({executablePath:process.env.CHROME_PATH,args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  const matches=new Map();
  for (const [variant] of variants) for(const [name,profile,fixture,inScope] of cases) {
    if (variant==='live' && name!=='rotated-500') continue;
    if (process.env.RD_STAGE_HEADER_CASE && !name.includes(process.env.RD_STAGE_HEADER_CASE)) continue;
    const page=await browser.newPage(profile);
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    try {
      await page.addInitScript(fixture=>{
        localStorage.setItem('project-red-dawn:save:v1',JSON.stringify(fixture));
        localStorage.setItem('project-red-dawn:settings:v1',JSON.stringify({mute:true,pointerLock:false,shadows:false}));
      },fixture);
      await page.goto(url+variant);
      await page.getByTestId('continue-game').tap();
      const isActive = fixture === active || fixture === healthyActive;
      if (isActive) await page.getByTestId('expedition-action').waitFor();
      else await page.locator(`#objective-build${fixture===empty?':not([hidden])':'[hidden]'}`).waitFor({state:'attached'});
      await page.locator('#toast').filter({hasText:'Expedition loaded.'}).waitFor();
      if (fixture.buildings.length) await page.locator('#prompt').filter({hasText:'Wind Turbine'}).waitFor();
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      const closed=await inspect(page);
      if (!closed.stage.hit) {
        assert.equal(variant,'live','composed Stage can be opened by real taps');
        console.log(variant,name,'Stage center intercepted');
        continue;
      }
      await page.touchscreen.tap(closed.stage.x,closed.stage.y);
      await page.locator('#mission-details[open]').waitFor({state:'attached'});
      const open=await inspect(page);
      matches.set(`${variant}:${name}`,{closed,open});
      console.log(variant,name,JSON.stringify(open));
      if (['rotated-500','native-500','rotated-560','rotated-500-active','healthy-500'].includes(name)) await page.screenshot({path:join(dir,`${variant}-${name}-opened.png`)});
      if (variant!=='candidate' || process.env.RD_STAGE_HEADER_DIAGNOSTIC || !inScope) continue;
      assert.match(open.clockText,/DAY \d+ · \d\d:\d\d/i);
      assert.ok(open.clock && open.toast && open.pause.hit,'clock and resume notice are visible and Pause remains a real target');
      for(const id of ['stage-index','mission-kicker-short','toast','open-pause','telemetry']) assert.ok(open.clockGaps[id]>=2, `clock clears ${id}`);
      for(const id of ['mission','open-pause','clock','prompt']) if (open.prompt && open.toastGaps[id]!==null) assert.ok(open.toastGaps[id]>=2, `notice clears ${id}`);
      if (open.prompt) for(const id of ['mission','crosshair','rd-touch-tools']) assert.ok(open.promptGaps[id]>=2,`prompt clears ${id}`);
      assert.ok(open.readings.height >= 55 && open.readings.scrollHeight > open.readings.height, 'expanded readings still have room and scroll');
      if (name==='native-500-long-calendar') {
        const readings=page.locator('#stage-readings');
        const bounds=await readings.boundingBox();
        const session=await page.context().newCDPSession(page);
        const x=Math.round(bounds.x+bounds.width/2),start=Math.round(bounds.y+bounds.height-10);
        const dispatch=(type,y)=>session.send('Input.dispatchTouchEvent',{type,touchPoints:y===undefined?[]:[{x,y}]});
        await dispatch('touchStart',start);
        for(let i=1;i<=5;i++) await dispatch('touchMove',start-i*10);
        await dispatch('touchEnd');
        await page.waitForFunction(()=>document.getElementById('stage-readings').scrollTop>0);
        await page.locator('#toast[hidden]').waitFor({state:'attached'});
        const faded=await inspect(page);
        assert.deepEqual(faded.prompt,open.prompt,'the Wind readout stays put after the toast fades');
        assert.ok(faded.clockGaps['stage-index'] >= 2,'the live clock stays visible after the toast fades');
        await session.detach();
      }
      if (name==='rotated-500-active') {
        await page.touchscreen.tap(open.pause.x,open.pause.y);
        await page.locator('#game-menu[open][data-menu=pause]').waitFor();
        await page.getByTestId('close-menu').tap();
      } else {
        await page.touchscreen.tap(open.stage.x,open.stage.y);
        await page.locator('#mission-details:not([open])').waitFor({state:'attached'});
      }
      assert.deepEqual(errors,[]);
    }finally{await page.close();}
  }
  if (!process.env.RD_STAGE_HEADER_DIAGNOSTIC) for (const [name,,,inScope] of cases) {
    const before=matches.get(`before:${name}`),candidate=matches.get(`candidate:${name}`);
    if(before && candidate) {
      assert.deepEqual(candidate.closed.clock,before.closed.clock,'closed clock placement stays unchanged');
      if (!inScope) assert.deepEqual(candidate.open.clock,before.open.clock,'out-of-range clock placement stays unchanged');
    }
  }
}finally{await browser?.close();server.close();}
