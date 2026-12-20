import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Terrain } from '../src/world/Terrain.js';

// npm run build:standalone && node qa-red-dawn/stage-scroll-cue-browser.mjs
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const variants = new Map();
for (const [name,path] of [['candidate', process.env.RD_EXACT_SOLO ?? 'dist/solo-standalone.html'], ['before',process.env.RD_STAGE_SCROLL_BASELINE], ['live',process.env.RD_STAGE_SCROLL_LIVE]]) {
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
  const summary=document.querySelector('#mission-details summary');
  const header=document.querySelector('#mission > .panel-kicker');
  const readings=document.querySelector('#stage-readings');
  const clock=document.getElementById('clock');
  const range=document.createRange();range.selectNodeContents(clock);
  const raw=el=>el.getBoundingClientRect().toJSON();
  const pick=(rect,outer)=>{
    const x=rect.left+rect.width/2,y=rect.top+rect.height/2;
    return {x,y,hit:outer.contains(document.elementFromPoint(x,y))};
  };
  const pause=document.getElementById('open-pause');
  const cue=readings.querySelector('.stage-scroll-cue');
  return {textBounds:raw(document.getElementById('stage-metric-meter')),scrollHeight:readings.scrollHeight,scrollTop:readings.scrollTop,clientHeight:readings.clientHeight,
    cue:cue?getComputedStyle(cue).display!=='none':false, summary:raw(summary),readings:raw(readings),header:raw(header),clock:range.getBoundingClientRect().toJSON(),
    stageTap:pick(raw(summary),summary),headerTap:pick(raw(header),summary),pauseTap:pick(raw(pause),pause),
    readingsTap:pick(raw(readings),summary),readingsHeight:readings.clientHeight};
});
const empty={...machine,buildings:[],expeditions:undefined};
const cases=[
  ['rotated-500',touch(260,500),machine,true],['native-500',touch(500,260),machine,true],
  ['rotated-520',touch(260,520),machine,true],['rotated-560',touch(280,560),machine,true],
  ['rotated-500-active',touch(260,500),active,true],['native-500-active',touch(500,260),active,true],
  ['healthy-500',touch(260,500),healthy,true],['healthy-560-active',touch(560,292),healthyActive,true],
  ['native-500-long-calendar',touch(500,260),{...healthy,environment:{...healthy.environment,dayCount:365}},true],
  ['rotated-500-starter-empty',touch(260,500),empty,true],['urgent-480',touch(260,480),machine,true],['starter-440',touch(440,260),empty,true],
  ['healthy-561',touch(561,280),healthy,false],
];
let browser;
try {
  browser=await chromium.launch({executablePath:process.env.CHROME_PATH,args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  const observations=new Map();
  for (const [variant] of variants) for(const [name,profile,fixture,inScope] of cases) {
    if (variant==='live' && name!=='rotated-500') continue;
    if (process.env.RD_STAGE_SCROLL_CASE && !name.includes(process.env.RD_STAGE_SCROLL_CASE)) continue;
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
      if (!closed.stageTap.hit) {
        assert.equal(variant,'live','composed Stage can be opened by real taps');
        console.log(variant,name,'Stage center intercepted');
        continue;
      }
      await page.touchscreen.tap(closed.stageTap.x,closed.stageTap.y);
      await page.locator('#mission-details[open]').waitFor({state:'attached'});
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
      const open=await inspect(page);
      observations.set(`${variant}:${name}`,{closed,open});
      console.log(variant,name,JSON.stringify(open));
      if (['rotated-500','native-500','rotated-560','rotated-500-active','healthy-500'].includes(name)) await page.screenshot({path:join(dir,`${variant}-${name}-opened.png`)});
      if (variant!=='candidate' || process.env.RD_STAGE_SCROLL_DIAGNOSTIC || !inScope) continue;
      assert.ok(!closed.cue,'cue stays hidden while Stage is closed');
      assert.ok(open.scrollHeight>open.clientHeight,'fixture has extra readings');
      assert.ok(open.cue,'shows overflow at the top');
      if (name==='native-500') {
        const r=await page.locator('#stage-readings').boundingBox();
        const session=await page.context().newCDPSession(page);
        const x=Math.round(r.x+r.width/2),start=Math.round(r.y+r.height-10);
        const swipe=(type,y)=>session.send('Input.dispatchTouchEvent',{type,touchPoints:y===undefined?[]:[{x,y}]});
        await swipe('touchStart',start);
        for(let i=1;i<=5;i++) {
          await swipe('touchMove',start-i*8);
          await page.waitForTimeout(40);
        }
        await swipe('touchEnd');
        await page.waitForFunction(()=>document.getElementById('stage-readings').scrollTop>0);
        assert.ok((await inspect(page)).cue,'cue remains visible while there are more readings');
        await session.detach();
      }
      await page.locator('#stage-readings').evaluate(el=>{el.scrollTop=el.scrollHeight;});
      await page.waitForFunction(()=>getComputedStyle(document.querySelector('.stage-scroll-cue')).display==='none');
      assert.ok(await page.locator('#mission-details[open]').count());
      if(name==='native-500') {
        const settle=() => page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
        await settle();
        const end=await inspect(page);
        assert.ok(end.scrollTop + end.clientHeight >= end.scrollHeight - 1 && !end.cue,'at real scroll end without cue');
        await page.screenshot({path:join(dir,'candidate-native-500-end.png')});
        const painted=await inspect(page);
        assert.equal(painted.cue,false, 'cue remains absent during capture');
        if (process.env.RD_STAGE_SCROLL_PIXELS) console.log('end', JSON.stringify(painted));
      }
      await page.locator('#stage-readings').evaluate(el=>{el.scrollTop=0;});
      await page.waitForFunction(()=>getComputedStyle(document.querySelector('.stage-scroll-cue')).display!=='none');
      if (name==='rotated-500-starter-empty') {
        // Remove fixture readings to exercise the no-overflow state independently.
        const style=await page.addStyleTag({content:'#stage-readings > :not(.stage-scroll-cue) {display:none!important}'});
        await page.waitForFunction(()=>{
          const scroll=document.getElementById('stage-readings');
          return scroll.scrollHeight===scroll.clientHeight && getComputedStyle(scroll.querySelector('.stage-scroll-cue')).display==='none';
        });
        await style.evaluate(el=>el.remove());
        await page.waitForFunction(()=>getComputedStyle(document.querySelector('.stage-scroll-cue')).display!=='none');
      }
      await page.touchscreen.tap(open.stageTap.x,open.stageTap.y);
      await page.locator('#mission-details:not([open])').waitFor({state:'attached'});
      assert.deepEqual(errors,[]);
    }finally{await page.close();}
  }
  if (!process.env.RD_STAGE_SCROLL_DIAGNOSTIC) for (const [name,,,inScope] of cases) {
    const before=observations.get(`before:${name}`),candidate=observations.get(`candidate:${name}`);
    if (!before || !candidate) continue;
    assert.deepEqual(candidate.closed.summary,before.closed.summary,`closed target geometry unchanged for ${name}`);
    assert.deepEqual(candidate.open.textBounds,before.open.textBounds,`expanded reading text geometry unchanged for ${name}`);
    assert.equal(candidate.open.readingsHeight,before.open.readingsHeight,`expanded readings height unchanged for ${name}`);
    assert.equal(candidate.open.cue,inScope,`indicator is scoped at ${name}`);
    assert.equal(candidate.open.scrollHeight,before.open.scrollHeight,`scroll extent stays unchanged for ${name}`);
  }
}finally{await browser?.close();server.close();}
