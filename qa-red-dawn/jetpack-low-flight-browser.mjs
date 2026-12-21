import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const html = await readFile(process.env.RD_JETPACK_LOW_EXACT ?? 'dist/solo-standalone.html');
const variant = process.env.RD_JETPACK_LOW_VARIANT ?? 'isolated';
const out = process.env.RED_DAWN_SCREENSHOT_DIR ?? 'artifacts'; await mkdir(out, { recursive: true });
const server = createServer((_, res) => res.writeHead(200, { 'content-type': 'text/html' }).end(html));
await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
const url = `http://127.0.0.1:${server.address().port}/`, key='project-red-dawn:save:v1';
const desktop = { viewport: { width:1280, height:800 } };
const touch = (width,height) => ({viewport:{width,height},screen:{width,height},isMobile:true,hasTouch:true});
const cases = [['desktop',desktop],['native-minimum',touch(440,240)],['rotated-minimum',touch(240,440)],['preview',desktop],['locked',desktop]];
let browser;
try {
  browser = await chromium.launch({executablePath:process.env.CHROME_PATH,args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  for (const [name, options] of cases) {
    if (process.env.RD_JETPACK_LOW_CASE && !process.env.RD_JETPACK_LOW_CASE.split(",").includes(name)) continue;
    const preview = name==='preview', unlocked = name!=='locked', show = variant!=='live' && unlocked && !preview;
    const guidance = variant==='composed' && show ? 'Fuel refills while you are on the ground.' : null;
    const fixture = {version:4,savedAt:1700000000000,player:{x:27,z:19,yaw:0,pitch:-.05,jetpackUnlocked:unlocked,jetpackFuel:.40},
      environment:{dayTime:.41,dayCount:2},stats:{oxygen:92,hydration:78,health:100},terraform:{schema:1,stage:0,values:{}},
      buildings:[],inventory:{items:{}},resources:[]};
    const page = await browser.newPage(options), errors=[];
    page.setDefaultTimeout(17000);page.on('pageerror',e=>errors.push(e.message));
    try {
      await page.addInitScript(({ key, fixture, touch }) => {
        localStorage.setItem(key, JSON.stringify(fixture));
        localStorage.setItem('project-red-dawn:settings:v1', JSON.stringify({touch,pointerLock:false,mute:true,shadows:false}));
      }, {key,fixture,touch:!!options.hasTouch});
      await page.goto(url+(preview?'?coop-preview=1':''));
      const resume=page.getByTestId('continue-game'); if(options.hasTouch) await resume.tap(); else await resume.click();
      await page.getByTestId('oxygen-status').waitFor();
      const cdp=await page.context().newCDPSession(page);await cdp.send('Accessibility.enable');
      const meter=page.locator('#fuel-number');
      const read=async()=>{
        const {root}=await cdp.send('DOM.getDocument');
        const {nodeId}=await cdp.send('DOM.querySelector',{nodeId:root.nodeId,selector:'#fuel'});
        const {nodes:[node]}=await cdp.send('Accessibility.getPartialAXTree',{nodeId,fetchRelatives:false});
        return {ignored:node.ignored,role:node.role?.value,value:node.value?.value,description:node.description?.value??null,
          live:node.properties?.some(p=>p.name==='live')??false};
      };
      const initial=await read();
      assert.equal(await meter.getAttribute('data-low-in-flight'),null);
      let flying=null,landed=null,geometry=null;
      if(!unlocked) assert.equal(initial.ignored,true);
      else {
        if (variant==='composed' && show && initial.value>40 && initial.value<100) {
          assert.ok([guidance,'Jetpack fuel is recharging.'].includes(initial.description));
        } else assert.equal(initial.description,guidance);
        if(options.hasTouch){
          const b=await page.locator('#touch-jump').boundingBox();
          await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:b.x+b.width/2,y:b.y+b.height/2}]});
        } else await page.keyboard.down('Space');
        try {
          await page.waitForFunction(()=>document.getElementById('fuel').value<31,undefined,{timeout:45000});
          flying=await read();assert.equal(flying.role,'progressbar');assert.equal(flying.live,false);
          assert.equal(flying.description,show?'Low jetpack fuel. Land to refill.':null);
          assert.equal((await meter.getAttribute('data-low-in-flight'))!==null,show);
          if(show){
            geometry=await meter.evaluate(el=>{
              const box=el.getBoundingClientRect(),label=el.parentElement.firstElementChild.getBoundingClientRect(),
                bar=el.parentElement.querySelector('progress').getBoundingClientRect(),panel=el.closest('#telemetry').getBoundingClientRect();
              const overlaps=(a,b)=>Math.min(a.right,b.right)-Math.max(a.left,b.left)>1&&Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>1;
              return {cue:getComputedStyle(el,'::before').content,clear:box.left>=Math.max(panel.left,0)&&box.top>=Math.max(panel.top,0)&&
                box.right<=Math.min(panel.right,innerWidth)&&box.bottom<=Math.min(panel.bottom,innerHeight)&&!overlaps(box,label)&&!overlaps(box,bar)};
            });
            await page.screenshot({path:join(out,`${variant}-${name}-jetpack-low-flight.png`),animations:'disabled'});
            assert.match(geometry.cue,/!/);assert.equal(geometry.clear,true);
          }
        } finally {
          if(options.hasTouch) await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
          else await page.keyboard.up('Space');
        }
        await page.waitForFunction(()=>document.getElementById('fuel').value===100,undefined,{timeout:45000});
        landed=await read();assert.equal(landed.description,guidance);
        assert.equal(await meter.getAttribute('data-low-in-flight'),null);
      }
      assert.equal(await page.evaluate(key=>localStorage.getItem(key),key),JSON.stringify(fixture));
      assert.deepEqual(errors,[]);
      console.log(variant,name,JSON.stringify({show,initial,flying,geometry,landed,errors}));
    } finally { await page.close(); }
  }
} finally { await browser?.close(); await new Promise(resolve=>server.close(resolve)); }
