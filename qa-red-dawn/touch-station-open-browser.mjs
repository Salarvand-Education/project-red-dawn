import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

const { chromium }=await import(process.env.PLAYWRIGHT_MODULE??'playwright');
const variants=new Map();
for (const [name,path] of [['candidate',process.env.RD_EXACT_SOLO??'dist/solo-standalone.html'],['before',process.env.RD_STATION_OPEN_BASELINE],['live',process.env.RD_STATION_OPEN_LIVE]]) {
  if(path) variants.set(name,await readFile(path));
}
const output=process.env.RED_DAWN_SCREENSHOT_DIR??'artifacts';
await mkdir(output,{recursive:true});
const server=createServer((req,res)=>res.writeHead(200,{'content-type':'text/html'}).end(variants.get(new URL(req.url,'http://localhost').pathname.slice(1))));
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const root=`http://127.0.0.1:${server.address().port}/`;
const fixture={version:4,savedAt:1700000000000,
  player:{x:18,z:24,yaw:0,pitch:-.13,jetpackUnlocked:false,jetpackFuel:1},
  environment:{dayTime:.41,dayCount:2},stats:{oxygen:75,hydration:48,health:90},
  terraform:{schema:1,values:{oxygen:0,heat:13,pressure:28,biomass:0,water:0},stage:0,surveyDone:false,fieldJobsDone:[]},
  resources:[],expeditions:{schema:1,active:null,progress:{}},buildings:[{kind:'crafting_station',x:18,z:21,rotY:0}],
  inventory:{items:{ice:2,titanium:4,silicon:3,magnesium:3,cobalt:2}}};
const phone=(width,height)=>({viewport:{width,height},screen:{width,height},isMobile:true,hasTouch:true,
  userAgent:'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36'});
const profiles=[['native-440',phone(440,260)],['native-500',phone(500,260)],['rotated-500',phone(260,500)],['native-561',phone(561,292)]];
// A generated iron vein confirmed by the stock terrain raycast (iron_0).
const mineFixture={...fixture,player:{x:-33.181274587440626,z:-5.979139764169032,yaw:0,pitch:-.46347466149636557},buildings:[]};
let browser;
try {
  browser=await chromium.launch({executablePath:process.env.CHROME_PATH,args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  for(const [variant] of variants) for(const [profile,settings] of profiles) {
    if (process.env.RD_STATION_OPEN_PROFILE&&!profile.includes(process.env.RD_STATION_OPEN_PROFILE)) continue;
    const page=await browser.newPage(settings);
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    const input=await page.context().newCDPSession(page);
    try {
      await page.addInitScript(({fixture,mineFixture})=>{
        const save=new URLSearchParams(location.search).has('mine-fixture')?mineFixture:fixture;
        localStorage.setItem('project-red-dawn:save:v1',JSON.stringify(save));
        localStorage.setItem('project-red-dawn:settings:v1',JSON.stringify({pointerLock:false,mute:true,touch:true,shadows:false}));
        window.stationTouchTrace=[];
        for(const type of ['pointerdown','pointerup','touchstart','touchend','click']) document.addEventListener(type,event=>{
          const target=event.target.closest?.('button')||event.target;
          window.stationTouchTrace.push({type,target:target.id||target.dataset?.testid||target.tagName,open:document.getElementById('game-menu')?.open||false});
        },true);
      },{fixture,mineFixture});
      await page.goto(root+variant);
      await page.getByTestId('continue-game').tap();
      await page.locator('#prompt').filter({hasText:'Crafting Station'}).waitFor();
      const hit=await page.locator('#touch-interact').boundingBox();
      const point={x:Math.round(hit.x+hit.width/2),y:Math.round(hit.y+hit.height/2)};
      await page.evaluate(()=>window.stationTouchTrace.length=0);
      await input.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point]});
      await page.getByTestId('craft-menu').waitFor();
      await input.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
      const after=await page.evaluate(()=>({note:document.getElementById('menu-note').textContent,
        actionDisabled:document.getElementById('craft-selected').disabled, trace:window.stationTouchTrace}));
      console.log(variant,profile,JSON.stringify(after));
      await page.screenshot({path:join(output,`${variant}-${profile}-after-opening.png`)});
      if(variant==='candidate'&&!process.env.RD_STATION_OPEN_DIAGNOSTIC) {
        assert.doesNotMatch(after.note,/Crafted/);
        assert.equal(after.actionDisabled,false);
        assert.ok(!after.trace.some(event=>event.type==='click'&&event.open));
        await page.locator('#craft-selected').tap();
        await page.locator('#menu-note').filter({hasText:'Crafted 1 × Oxygen Capsule.'}).waitFor();
        assert.equal(await page.locator('#craft-selected').isDisabled(),true);
        await page.screenshot({path:join(output,`${variant}-${profile}-intentional-craft.png`)});
        await page.getByTestId('close-menu').tap();
        await page.getByTestId('open-pause').tap();
        await page.getByTestId('save-game').tap();
        const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('project-red-dawn:save:v1')));
        assert.equal(saved.inventory.items.oxygen_capsule,1);
        assert.equal(saved.inventory.items.cobalt??0,0);
        if(profile==='native-500') {
          await page.goto(root+variant);
          await page.getByTestId('continue-game').tap();
          await page.locator('#prompt').filter({hasText:'Crafting Station'}).waitFor();
          await page.locator('#touch-interact').focus();
          await page.keyboard.press('Enter');
          await page.getByTestId('craft-menu').waitFor();
          assert.equal(await page.locator('#craft-selected').isEnabled(),true,'keyboard activation still opens the menu');
        }
        if(profile==='native-500'||profile==='rotated-500') {
          await page.goto(root+variant+'?mine-fixture');
          await page.getByTestId('continue-game').tap();
          await page.locator('#prompt').filter({hasText:'Iron'}).waitFor();
          const hit=await page.locator('#touch-interact').boundingBox();
          const point={x:Math.round(hit.x+hit.width/2),y:Math.round(hit.y+hit.height/2)};
          await input.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point]});
          await page.waitForFunction(()=>Number(document.querySelector('#mine-progress')?.value)>.2);
          await input.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
          // Partial progress belongs to the ore, so release must hold it, not reset it.
          const progress=()=>page.locator('#mine-progress').evaluate(el=>el.value);
          await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
          const stopped=await progress();
          await page.waitForTimeout(260);
          assert.equal(await progress(),stopped,'released touch does not keep mining');
          await input.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point]});
          await page.waitForFunction(value=>Number(document.querySelector('#mine-progress')?.value)>value+.1,stopped);
          await input.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
          assert.equal(await page.locator('#game-menu').evaluate(dialog=>dialog.open),false);
          console.log(variant,profile,'verified mining hold, retained progress and release');
        }
      }
      assert.deepEqual(errors,[]);
    } finally {await page.close();}
  }
} finally {await browser?.close();server.close();}
