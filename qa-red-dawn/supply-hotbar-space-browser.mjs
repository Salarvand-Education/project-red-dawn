import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

const { chromium }=await import(process.env.PLAYWRIGHT_MODULE??'playwright');
const variants=new Map();
for(const [name,path] of [
  ['candidate',process.env.RD_EXACT_SOLO??'dist/solo-standalone.html'],
  ['before',process.env.RD_HOTBAR_SPACE_BASELINE],['live',process.env.RD_HOTBAR_SPACE_LIVE],
]) if(path) variants.set(name,await readFile(path));
const dir=process.env.RED_DAWN_SCREENSHOT_DIR??'artifacts';
await mkdir(dir,{recursive:true});
const server=createServer((req,res)=>res.writeHead(200,{'content-type':'text/html'}).end(variants.get(new URL(req.url,'http://localhost').pathname.slice(1))));
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const url=`http://127.0.0.1:${server.address().port}/`;
const mobile=(width,height)=>({viewport:{width,height},screen:{width,height},isMobile:true,hasTouch:true,userAgent:'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36'});
const profiles=[['native',mobile(500,260)],['rotated',mobile(260,500)],['desktop',{viewport:{width:1280,height:800}}]];
const inspect=page=>page.evaluate(()=>({focus:document.activeElement.dataset.testid||document.activeElement.id||document.activeElement.tagName,
  visible:document.activeElement.matches(':focus-visible'), fuel:Number(document.getElementById('fuel').value),
  count:document.querySelector('#hotbar button').getAttribute('aria-label'),trace:window.spaceFocusTrace,
}));
let browser;
try {
  browser=await chromium.launch({executablePath:process.env.CHROME_PATH,args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  for(const [variant] of variants) for(const [profile,settings] of profiles) {
    if(variant==='live'&&profile!=='native') continue;
    if(process.env.RD_HOTBAR_SPACE_PROFILE&&profile!==process.env.RD_HOTBAR_SPACE_PROFILE) continue;
    const page=await browser.newPage(settings);
    const touch=profile!=='desktop';
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    try {
      await page.addInitScript(touch=>{
        localStorage.setItem('project-red-dawn:settings:v1',JSON.stringify({touch,pointerLock:false,mute:true,shadows:false}));
        localStorage.setItem('project-red-dawn:save:v1',JSON.stringify({version:4,savedAt:1700000000000,
          player:{x:27,z:19,yaw:0,pitch:0,jetpackUnlocked:true,jetpackFuel:1},environment:{dayTime:.41,dayCount:2},stats:{oxygen:18,hydration:20,health:100},
          terraform:{schema:1,stage:0,values:{}},buildings:[],inventory:{items:{oxygen_capsule:3,water_bottle:2}},resources:[]}));
        window.spaceFocusTrace=[];
        window.addEventListener('keydown',event=>{
          if(event.code==='Space') window.spaceFocusTrace.push([event.target.dataset?.testid||event.target.tagName,event.target.matches?.(':focus-visible')]);
        },true);
      },touch);
      const start=async()=>{
        await page.goto(url+variant);
        const deploy=page.getByTestId('continue-game');
        if(touch) await deploy.tap(); else {await deploy.focus();await page.keyboard.press('Enter');}
        await page.getByTestId('slot-1').waitFor();
        await page.locator('#landing').waitFor({state:'hidden'});
        await page.waitForTimeout(350);
      };
      const space=async(jump=false)=>{
        await page.keyboard.down('Space');
        if(jump) await page.waitForFunction(()=>Number(document.getElementById('fuel').value)<100,{},{timeout:3000});
        else {await page.keyboard.down('Space');await page.waitForTimeout(240);}
        const down=await inspect(page);
        await page.keyboard.up('Space');
        return {down,up:await inspect(page)};
      };
      await start();
      const oxygen=page.getByTestId('slot-1'),water=page.getByTestId('slot-2');
      const focusOxygen=async()=>{
        if(touch) {await water.focus();await page.keyboard.press('Shift+Tab');}
        else {await oxygen.focus();await page.keyboard.press('Shift');}
      };
      await focusOxygen();
      const focused=await inspect(page);
      assert.equal(focused.focus,'slot-1');
      assert.equal(focused.visible,true);
      const key=await space();
      await page.screenshot({path:join(dir,`${variant}-${profile}-keyboard.png`)});
      await start();
      if(touch) await oxygen.tap(); else await oxygen.click();
      const pointed=await inspect(page);
      assert.match(pointed.count,/2 available/);
      const pointer=await space(variant==='candidate'&&!process.env.RD_HOTBAR_SPACE_DIAGNOSTIC);
      await start();
      const field=await space(variant==='candidate'&&!process.env.RD_HOTBAR_SPACE_DIAGNOSTIC);
      console.log(variant,profile,JSON.stringify({focused,key,pointed,pointer,field}));
      if(variant==='candidate'&&!process.env.RD_HOTBAR_SPACE_DIAGNOSTIC) {
        assert.match(key.up.count,/2 available/);
        assert.equal(key.down.fuel,focused.fuel);
        assert.match(key.down.count,/3 available/);
        assert.equal(key.up.focus,'slot-1');
        assert.match(pointer.up.count,/2 available/);
        assert.ok(pointer.down.fuel<pointed.fuel);
        assert.match(field.up.count,/3 available/);
        assert.ok(field.down.fuel<100);
        await start();
        if(touch) {
          await water.tap();
          assert.equal((await inspect(page)).focus,'slot-2');
          await page.keyboard.press('Shift+Tab');
          const refocused=await inspect(page);
          assert.equal(refocused.focus,'slot-1');
          assert.match((await space()).up.count,/2 available/);
        } else {
          await focusOxygen();
          await page.locator('canvas').first().click({position:{x:400,y:250}});
          assert.equal((await inspect(page)).focus,'slot-1');
          const mouseLook=await space(true);
          assert.match(mouseLook.up.count,/3 available/);
        }
        await start();
        await focusOxygen();
        await page.keyboard.press('Enter');
        assert.match((await inspect(page)).count,/2 available/);
      }
      assert.deepEqual(errors,[]);
    } finally {await page.close();}
  }
} finally {await browser?.close();server.close();}
