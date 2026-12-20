import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

const { chromium }=await import(process.env.PLAYWRIGHT_MODULE??'playwright');
const variants=new Map();
for(const [name,path] of [
  ['candidate',process.env.RD_EXACT_SOLO??'dist/solo-standalone.html'],
  ['before',process.env.RD_OXYGEN_AX_BASELINE],['live',process.env.RD_OXYGEN_AX_LIVE],
]) if(path) variants.set(name,await readFile(path));
const dir=process.env.RED_DAWN_SCREENSHOT_DIR??'artifacts';
await mkdir(dir,{recursive:true});
const server=createServer((req,res)=>res.writeHead(200,{'content-type':'text/html'}).end(variants.get(new URL(req.url,'http://localhost').pathname.slice(1))));
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const url=`http://127.0.0.1:${server.address().port}/`;
const mobile=(width,height)=>({viewport:{width,height},screen:{width,height},isMobile:true,hasTouch:true,userAgent:'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36'});
const profiles=[['native',mobile(500,260)],['rotated',mobile(260,500)],['desktop',{viewport:{width:1280,height:800}}]];
const low='Low oxygen. Use a capsule or return to safety.';
const normal='Return to the pod to refill';
const safe='Refilling in a safe zone';
let browser;
try {
  browser=await chromium.launch({executablePath:process.env.CHROME_PATH,args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  for(const [variant] of variants) for(const [profile,settings] of profiles) {
    if(variant==='live'&&profile!=='native') continue;
    if(process.env.RD_OXYGEN_AX_PROFILE&&process.env.RD_OXYGEN_AX_PROFILE!==profile) continue;
    const page=await browser.newPage(settings);
    const touch=profile!=='desktop';
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    try {
      const activate=locator=>touch?locator.tap():locator.click();
      const session=await page.context().newCDPSession(page);
      await session.send('Accessibility.enable');
      const read=async()=>{
        const {root}=await session.send('DOM.getDocument');
        const {nodeId}=await session.send('DOM.querySelector',{nodeId:root.nodeId,selector:'#oxygen'});
        const {nodes}=await session.send('Accessibility.getPartialAXTree',{nodeId,fetchRelatives:false});
        const [node]=nodes;
        const result=await page.locator('#oxygen').evaluate(meter=>({
          tone:document.getElementById('oxygen-note').dataset.tone,
          note:document.getElementById('oxygen-note').textContent,
          reportedUnitText:meter.getAttribute('aria-valuetext'),
        }));
        return {...result, axRole:node.role.value,axName:node.name.value,axDescription:node.description?.value??null,
          axValue:node.value?.value};
      };
      const check=(actual,note,tone)=>{
        assert.equal(actual.note,note);
        assert.equal(actual.tone,tone);
        assert.equal(actual.axRole,'progressbar');
        assert.equal(actual.axName,'Oxygen');
        assert.equal(actual.axDescription,variant==='candidate'&&!process.env.RD_OXYGEN_AX_DIAGNOSTIC?note:null);
      };
      // URL fixtures exercise outside use and an installed tank in the pod. The comparator and candidate get identical saves.
      await page.addInitScript(touch=>{
        const installed=location.search.includes('tank');
        localStorage.setItem('project-red-dawn:settings:v1',JSON.stringify({touch,pointerLock:false,mute:true,shadows:false}));
        localStorage.setItem('project-red-dawn:save:v1',JSON.stringify({version:4,savedAt:1700000000000,
          player:{x:installed?0:27,z:installed?6.5:19,yaw:0,pitch:-.05,jetpackUnlocked:false},environment:{dayTime:.41,dayCount:2},
          stats:{oxygen:18,hydration:65,health:100,...(installed?{oxygenTankTier:1}:{})},terraform:{schema:1,stage:0,values:{}},
          inventory:{items:{oxygen_capsule:1}},buildings:[],resources:[]}));
      },touch);
      const load=async(opts='')=>{
        await page.goto(url+variant+opts);
        await activate(page.getByTestId('continue-game'));
        await page.getByTestId('oxygen-status').waitFor();
      };
      await load();
      await page.waitForFunction(expected=>document.getElementById('oxygen-note').textContent===expected,low);
      const warned=await read();
      check(warned,low,'warn');
      assert.ok(warned.axValue>0&&warned.axValue<=18);
      await page.screenshot({path:join(dir,`${variant}-${profile}-low.png`)});
      await activate(page.getByTestId('slot-1'));
      await page.waitForFunction(expected=>document.getElementById('oxygen-note').textContent===expected,normal);
      const recovered=await read();
      check(recovered,normal,'');
      assert.ok(recovered.axValue>50);
      await page.screenshot({path:join(dir,`${variant}-${profile}-recovered.png`)});
      await load('?tank');
      await page.waitForFunction(expected=>document.getElementById('oxygen-note').textContent===expected,safe);
      const refilling=await read();
      check(refilling,safe,'good');
      assert.match(refilling.reportedUnitText,/^\d+ of 140 oxygen units$/);
      console.log(variant,profile,JSON.stringify({warned,recovered,refilling}));
      assert.deepEqual(errors,[]);
    } finally {await page.close();}
  }
} finally {await browser?.close();server.close();}
