import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Terrain } from '../src/world/Terrain.js';

// npm run build:standalone && node qa-red-dawn/expanded-wind-readout-browser.mjs
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const variants = new Map();
for (const [name,path] of [['candidate', process.env.RD_EXACT_SOLO ?? 'dist/solo-standalone.html'], ['before',process.env.RD_EXPANDED_WIND_BASELINE], ['live',process.env.RD_EXPANDED_WIND_LIVE]]) {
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
const neighbor={...active,buildings:[{kind:'vegetube_t1',x:24,z:10}]};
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
  const textLayout=selector=>{
    const el=document.querySelector(selector);
    if(!el || !box('prompt')) return null;
    const range=document.createRange();range.selectNodeContents(el);
    return {text:el.textContent.trim(),lineBoxes:[...range.getClientRects()].map(r=>r.toJSON())};
  };
  const pause=document.getElementById('open-pause'),summary=document.querySelector('#mission-details summary');
  const readings=document.getElementById('stage-readings');
  return {stage:hit(summary),pause:hit(pause),title:textLayout('#prompt .prompt-title'),value:textLayout('#prompt .prompt-sub'),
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
  ['native-500-faded',touch(500,260),healthy,true],
  ['rotated-500-starter-empty',touch(260,500),empty,false],['urgent-480',touch(260,480),machine,false],
  ['healthy-561',touch(561,280),healthy,false],['active-500-vegetube',touch(500,260),neighbor,false],
];
let browser;
try {
  browser=await chromium.launch({executablePath:process.env.CHROME_PATH,args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  const matches=new Map();
  for (const [variant] of variants) for(const [name,profile,fixture,inScope] of cases) {
    if (variant==='live' && name!=='rotated-500') continue;
    if (process.env.RD_EXPANDED_WIND_CASE && !name.includes(process.env.RD_EXPANDED_WIND_CASE)) continue;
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
      const isActive = fixture === active || fixture === healthyActive || fixture === neighbor;
      if (isActive) await page.getByTestId('expedition-action').waitFor();
      else await page.locator(`#objective-build${fixture===empty?':not([hidden])':'[hidden]'}`).waitFor({state:'attached'});
      await page.locator('#toast').filter({hasText:'Expedition loaded.'}).waitFor();
      if (fixture.buildings.length) await page.locator('#prompt').filter({hasText:fixture===neighbor?/vegetube/i:'Wind Turbine'}).waitFor();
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
      if (variant!=='candidate' || process.env.RD_EXPANDED_WIND_DIAGNOSTIC || !inScope) continue;
      assert.equal(open.title?.text,'Wind Turbine');
      assert.equal(open.value?.text,'+5.0 kW');
      assert.equal(open.title.lineBoxes.length,1,'machine name stays on one line');
      assert.equal(open.value.lineBoxes.length,1,'power number and unit stay on one line');
      for (const line of [open.title.lineBoxes[0],open.value.lineBoxes[0]]) {
        assert.ok(line.left >= open.prompt.left && line.right <= open.prompt.right && line.top >= open.prompt.top && line.bottom <= open.prompt.bottom, 'line stays inside prompt');
      }
      assert.ok(open.pause.hit && open.toastGaps['open-pause']>=2);
      for (const id of ['mission','clock','toast','open-pause','crosshair','rd-touch-tools']) assert.ok(open.promptGaps[id]>=2,`prompt clears ${id}`);
      if (name==='native-500-faded') {
        await page.locator('#toast[hidden]').waitFor({state:'attached'});
        const faded=await inspect(page);
        assert.deepEqual(faded.prompt,open.prompt,'readout stays put as notice fades');
        assert.deepEqual(faded.title,open.title);
        assert.deepEqual(faded.value,open.value);
      }
      await page.touchscreen.tap(open.stage.x,open.stage.y);
      await page.locator('#mission-details:not([open])').waitFor({state:'attached'});
      assert.deepEqual(errors,[]);
    }finally{await page.close();}
  }
  if (!process.env.RD_EXPANDED_WIND_DIAGNOSTIC) for (const [name,,,inScope] of cases) {
    const before=matches.get(`before:${name}`),candidate=matches.get(`candidate:${name}`);
    if(before && candidate) {
      assert.deepEqual(candidate.closed.prompt,before.closed.prompt,'closed prompt placement stays unchanged');
      if (!inScope) {
        assert.deepEqual(candidate.open.prompt,before.open.prompt,'out-of-scope prompt placement stays unchanged');
        assert.deepEqual(candidate.open.title,before.open.title,'out-of-scope name wrapping stays unchanged');
        assert.deepEqual(candidate.open.value,before.open.value,'out-of-scope output wrapping stays unchanged');
      }
    }
  }
}finally{await browser?.close();server.close();}
