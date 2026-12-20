import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Terrain } from '../src/world/Terrain.js';

// npm run build:standalone && node qa-red-dawn/compact-supply-confirmation-browser.mjs
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const variants = new Map();
for (const [name,path] of [['candidate', process.env.RD_EXACT_SOLO ?? 'dist/solo-standalone.html'], ['before',process.env.RD_SUPPLY_BASELINE], ['live',process.env.RD_SUPPLY_LIVE]]) {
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
const starter={...save,stats:{oxygen:18,hydration:20,health:100}};
const dense={...active,environment:{dayTime:.02,dayCount:2},gridBattery:{schema:1,installed:true,energy:120},stats:{...active.stats,hydration:10,health:51}};
const cases=[
  ['native-starter-500',touch(500,260),starter,1,false,true],['rotated-starter-500',touch(260,500),starter,1,false,true],
  ['rotated-low-water-500',touch(260,500),starter,2,false,false],['native-open-500',touch(500,260),machine,1,true,true],
  ['rotated-active-500',touch(260,500),active,1,false,true],['native-active-560',touch(560,292),active,1,false,true],
  ['native-dense-500',touch(500,260),dense,1,false,true,'bottom'],
  ['rotated-dense-500',touch(260,500),dense,1,false,true,'bottom'],
  ['native-dense-open-500',touch(500,260),dense,1,true,true,'bottom'],
  ['native-dense-500-safe-inset',touch(500,260),dense,1,false,false,'',10],
  ['native-dense-500-large-notice',touch(500,260),dense,1,false,false,'',0,true],
  ['rotated-open-560',touch(292,560),healthy,1,true,true],['native-561',touch(561,280),starter,1,false,false],
];
const inspect=page=>page.evaluate(()=>{
  const activeToast=document.querySelector('#capsule-toast:not([hidden])')??document.getElementById('toast');
  const ids=['toast','prompt','joystick','quickbar','rd-touch-tools','telemetry','mission','clock','compass','open-pause','crosshair'];
  const rotated=innerHeight>innerWidth;
  const rectangles=Object.fromEntries(ids.map(id=>{
    const element=id==='toast'?activeToast:document.getElementById(id);
    const r=element.getBoundingClientRect();
    return [id,!r.width||!r.height?null:(rotated?[r.top,innerWidth-r.right,r.bottom,innerWidth-r.left]:[r.left,r.top,r.right,r.bottom]).map(Math.round)];
  }));
  return {rectangles,kind:activeToast.dataset.kind??'',dock:activeToast.dataset.dock??'',text:activeToast.textContent,role:activeToast.getAttribute('role'),hasClippedText:activeToast.scrollWidth>activeToast.clientWidth};
});
const overlaps=(a,b)=>a&&b&&Math.min(a[2],b[2])-Math.max(a[0],b[0])>1 && Math.min(a[3],b[3])-Math.max(a[1],b[1])>1;
let browser;
try {
  browser=await chromium.launch({executablePath:process.env.CHROME_PATH,args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  const results=new Map();
  for(const [variant] of variants) for(const [name,profile,base,slot,open,inScope,dock='',safeInset=0,largeNotice=false] of cases) {
    if (variant==='live' && name!=='native-starter-500') continue;
    if (process.env.RD_SUPPLY_CASE && !name.includes(process.env.RD_SUPPLY_CASE)) continue;
    const page=await browser.newPage(profile);
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    try {
      const fixture={...base,inventory:{items:{oxygen_capsule:2,water_bottle:1}}};
      await page.addInitScript(fixture=>{
        localStorage.setItem('project-red-dawn:save:v1',JSON.stringify(fixture));
        localStorage.setItem('project-red-dawn:settings:v1',JSON.stringify({mute:true,pointerLock:false,shadows:false}));
      },fixture);
      await page.goto(url+variant);
      if(safeInset) await page.addStyleTag({content:`html.phone-landscape .show-touch #game-ui{--touch-safe-bottom:${safeInset}px!important}`});
      if(largeNotice) await page.addStyleTag({content:'#capsule-toast {font-size:16px!important}'});
      await page.getByTestId('continue-game').tap();
      if(fixture.buildings.length) await page.locator('#prompt').filter({hasText:'Wind Turbine'}).waitFor();
      if(open) {
        await page.locator('#mission-details summary').tap();
        await page.locator('#mission-details[open]').waitFor({state:'attached'});
      }
      const ready=page.locator('#toast:not([hidden]),#capsule-toast:not([hidden])');
      const box=await page.getByTestId(`slot-${slot}`).boundingBox();
      await page.touchscreen.tap(box.x+box.width/2,box.y+box.height/2);
      await ready.filter({hasText:slot===1?'Used Oxygen Capsule':'Used Water Bottle'}).waitFor();
      // The capsule raises oxygen out of the warning range. Compare fallback
      // geometry only after the HUD has applied that update, not mid-transition.
      if (name.includes('dense') && slot === 1) await page.locator('#urgent-guide').waitFor({state:'hidden'});
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
      const after=await inspect(page);
      results.set(`${variant}:${name}`,after);
      const collisions=Object.entries(after.rectangles).filter(([key,r])=>key!=='toast'&&overlaps(after.rectangles.toast,r)).map(([key])=>key);
      console.log(variant,name,JSON.stringify(after),collisions);
      await page.screenshot({path:join(dir,`${variant}-${name}.png`)});
      if(variant==='candidate'&&!process.env.RD_SUPPLY_DIAGNOSTIC) {
        assert.equal(after.kind,inScope?'compact-capsule':'');
        assert.equal(after.dock,dock);
        if (dock==='bottom') assert.ok(after.rectangles.toast[1]>=after.rectangles.joystick[3]+14,'Move label remains clear');
        if(inScope) {
          assert.deepEqual(collisions,[],`${name}: toast cannot cover any nearby HUD element`);
          assert.equal(after.role,'status');
          assert.ok(!after.hasClippedText);
          assert.equal(await ready.count(),1,'only one status surface is active');
          if(name==='native-open-500') {
            await page.locator('#capsule-toast').waitFor({state:'hidden'});
            assert.deepEqual((await inspect(page)).rectangles.prompt,after.rectangles.prompt,'expiry does not move the machine prompt');
          }
          if(name==='native-starter-500') {
            await page.getByTestId('slot-2').tap();
            await page.locator('#toast:not([hidden])').filter({hasText:'Used Water Bottle'}).waitFor();
            assert.equal(await page.locator('#capsule-toast:not([hidden])').count(),0,'new ordinary feedback replaces the capsule notice');
          }
        }
      }
      if(variant==='candidate' && dock==='bottom' && name==='rotated-dense-500') {
        await page.getByTestId('open-pause').tap();
        await page.getByRole('dialog',{name:'Expedition paused'}).waitFor();
      }
      assert.deepEqual(errors,[]);
    } finally {await page.close();}
  }
  for(const name of ['native-starter-500','rotated-open-560','native-561','native-dense-500-safe-inset']) {
    if(results.has(`before:${name}`)&&results.has(`candidate:${name}`))
      assert.deepEqual(results.get(`candidate:${name}`).rectangles.toast,results.get(`before:${name}`).rectangles.toast,`${name}: preserves the existing dock`);
  }
} finally {await browser?.close();server.close();}
