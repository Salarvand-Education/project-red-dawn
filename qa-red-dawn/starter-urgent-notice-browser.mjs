import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Terrain } from '../src/world/Terrain.js';

// npm run build:standalone && node qa-red-dawn/starter-urgent-notice-browser.mjs
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const variants = new Map();
for (const [name,path] of [['candidate', process.env.RD_EXACT_SOLO ?? 'dist/solo-standalone.html'], ['before',process.env.RD_STARTER_URGENT_BASELINE], ['live',process.env.RD_STARTER_URGENT_LIVE]]) {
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
const machine={...save,buildings:[{kind:'wind_turbine',x,z:towerZ}]};
const station={...save,buildings:[{kind:'crafting_station',x,z:towerZ}]};
const healthy={...machine,stats:{...save.stats,oxygen:100}};
const inspect=page=>page.evaluate(()=>{
  const box=id=>{
    const el=document.getElementById(id);
    if (!el || el.hidden || getComputedStyle(el).visibility === 'hidden') return null;
    const rect=el.getBoundingClientRect();
    return rect.width && rect.height ? rect : null;
  };
  const gap=(a,b)=>!a || !b ? null : Math.max(b.left-a.right,a.left-b.right,b.top-a.bottom,a.top-b.bottom);
  const toast=box('toast'), cue=box('urgent-guide');
  const mission=box('mission'), suit=box('telemetry'), summary=document.querySelector('#mission-details summary');
  const rect=summary.getBoundingClientRect(), x=rect.left+rect.width/2,y=rect.top+rect.height/2;
  const portrait=matchMedia('(orientation:portrait)').matches;
  const nearCue=cue ? (portrait? Math.min(cue.top-suit.bottom,mission.top-cue.bottom) : Math.min(cue.left-suit.right,mission.left-cue.right)) : null;
  return {x,y,hit:summary.contains(document.elementFromPoint(x,y)), width:summary.offsetWidth,height:summary.offsetHeight,nearCue,
    toast:toast?.toJSON() ?? null,compass:box('compass')?.toJSON() ?? null,
    clockGaps:Object.fromEntries(['mission','compass','open-pause','prompt'].map(id=>[id,gap(box('clock'),box(id))])),
    gaps:Object.fromEntries(['urgent-guide','telemetry','mission','compass','clock','open-pause','prompt'].map(id=>[id,gap(toast,box(id))]))};
});
const cases=[
  ['rotated-440',touch(260,440),machine],['native-440',touch(440,260),machine],['rotated-440-no-machine',touch(260,440),save],
  ['rotated-480',touch(260,480),machine],['native-480',touch(480,260),save],['native-499',touch(499,292),machine],
  ['healthy-440',touch(260,440),healthy],['healthy-500',touch(500,260),healthy],
  ['urgent-500',touch(260,500),station],['native-500',touch(500,260),station],['plain-500',touch(500,260),save],
  ['native-540',touch(540,260),save],['rotated-560',touch(292,560),station],
];
let browser;
try {
  browser=await chromium.launch({executablePath:process.env.CHROME_PATH,args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  const matches=new Map();
  for (const [variant] of variants) for(const [name,profile,fixture] of cases) {
    if (variant==='before' && fixture!==healthy) continue;
    if (variant==='live' && !['urgent-500','native-500','plain-500','native-540','rotated-560'].includes(name)) continue;
    if (process.env.RD_STARTER_URGENT_CASE && !process.env.RD_STARTER_URGENT_CASE.split(',').some(filter=>name.includes(filter))) continue;
    const page=await browser.newPage(profile);
    page.setDefaultTimeout(9000);
    console.log('checking',variant,name);
    try {
      await page.addInitScript(fixture=>{
        localStorage.setItem('project-red-dawn:save:v1',JSON.stringify(fixture));
        localStorage.setItem('project-red-dawn:settings:v1',JSON.stringify({mute:true,pointerLock:false,shadows:false}));
      },fixture);
      await page.goto(url+variant);
      await page.getByTestId('continue-game').tap();
      await page.locator('#objective-build:not([hidden])').waitFor();
      await page.locator('#toast').filter({hasText:'Expedition loaded.'}).waitFor();
      if (fixture!==healthy) await page.locator('#urgent-guide').filter({hasText:'Landing pod'}).waitFor();
      if (fixture.buildings.length) await page.locator('#prompt').filter({hasText:fixture===station?'Crafting Station':'Wind Turbine'}).waitFor();
      const m=await inspect(page);
      matches.set(`${variant}:${name}`,m);
      console.log(variant,name,m.nearCue,m.gaps,JSON.stringify(m.toast),m.clockGaps);
      if (['rotated-440','native-440','rotated-480','urgent-500','native-500','plain-500','native-540','rotated-560'].includes(name)) await page.screenshot({path:join(dir,`${variant}-${name}-closed.png`)});
      if (variant!=='candidate' || process.env.RD_STARTER_URGENT_DIAGNOSTIC || fixture===healthy) continue;
      const widerClosed=['urgent-500','native-500','plain-500','native-540','rotated-560'].includes(name);
      assert.ok(m.toast && m.nearCue !== null, 'verify the simultaneous load toast and safety cue');
      if (!widerClosed) assert.ok(m.nearCue>=5, 'the narrow safety cue keeps its space');
      assert.ok(m.gaps['urgent-guide'] >= 4, 'resume notice clears safety cue');
      for (const id of ['telemetry','mission','compass','clock','open-pause','prompt']) if (m.gaps[id] !== null) assert.ok(m.gaps[id]>=1, `resume notice clears ${id}`);
      assert.ok(m.hit && m.width>=44 && m.height>=44);
      if (widerClosed) {
        for (const [id,distance] of Object.entries(m.clockGaps)) if (distance !== null) assert.ok(distance>=1, `clock clears ${id}`);
        if (name==='native-500') {
          const clockBefore=await page.locator('#clock').boundingBox();
          await page.locator('#toast[hidden]').waitFor({state:'attached'});
          const clockAfter=await page.locator('#clock').boundingBox();
          assert.ok(clockBefore && clockAfter && clockAfter.y<clockBefore.y,'clock leaves the temporary rail after the notice hides');
        }
        continue;
      }
      await page.touchscreen.tap(m.x,m.y);
      await page.locator('#mission-details[open]').waitFor({state:'attached'});
      const open=await inspect(page);
      assert.equal(open.nearCue,null,'stale closed safety cue is not pinned over expanded details');
      console.log(variant,name,'open',open.gaps);
      if (['rotated-440','native-480','native-499'].includes(name)) await page.screenshot({path:join(dir,`${variant}-${name}-opened.png`)});
      assert.ok(open.gaps.mission >= 4,'opened details keep the resume toast outside the card');
      await page.touchscreen.tap(open.x,open.y);
      await page.locator('#mission-details:not([open])').waitFor({state:'attached'});
    }finally{await page.close();}
  }
  if (!process.env.RD_STARTER_URGENT_DIAGNOSTIC) for (const name of ['healthy-440','healthy-500']) {
    const before=matches.get(`before:${name}`),candidate=matches.get(`candidate:${name}`);
    if(before && candidate) assert.deepEqual(candidate.toast,before.toast,'out-of-scope toast keeps exact placement');
  }
}finally{await browser?.close();server.close();}
