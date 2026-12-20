import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

const { chromium }=await import(process.env.PLAYWRIGHT_MODULE??'playwright');
const variants=new Map();
for(const [name,path] of [
  ['candidate',process.env.RD_EXACT_SOLO??'dist/solo-standalone.html'],
  ['before',process.env.RD_HOTBAR_BASELINE],['live',process.env.RD_HOTBAR_LIVE],
]) if(path) variants.set(name,await readFile(path));
const dir=process.env.RED_DAWN_SCREENSHOT_DIR??'artifacts';
await mkdir(dir,{recursive:true});
const server=createServer((req,res)=>res.writeHead(200,{'content-type':'text/html'}).end(variants.get(new URL(req.url,'http://localhost').pathname.slice(1))));
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const url=`http://127.0.0.1:${server.address().port}/`;
const mobile=(width,height)=>({viewport:{width,height},screen:{width,height},isMobile:true,hasTouch:true,userAgent:'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36'});
const profiles=[['native',mobile(500,260)],['rotated',mobile(260,500)],['desktop',{viewport:{width:1280,height:800}}]];
const inspect=page=>page.evaluate(()=>({focus:document.activeElement.dataset.testid||document.activeElement.id||document.activeElement.tagName,
  focusVisible:document.activeElement.matches(':focus-visible'),
  oxygen:document.querySelector('#oxygen-number').textContent.trim(), dialog:document.querySelector('#game-menu').open,
  buttons:[...document.querySelectorAll('#hotbar button')].map(b=>({id:b.dataset.testid,label:b.getAttribute('aria-label'),disabled:b.disabled})),
}));
let browser;
try {
  browser=await chromium.launch({executablePath:process.env.CHROME_PATH,args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  for(const [variant] of variants) for(const [profile,settings] of profiles) {
    if (process.env.RD_HOTBAR_PROFILE && profile!==process.env.RD_HOTBAR_PROFILE) continue;
    if(variant==='live' && profile!=='native') continue;
    const page=await browser.newPage(settings);
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    try {
      await page.addInitScript(profile=>{
        localStorage.setItem('project-red-dawn:settings:v1',JSON.stringify({touch:profile!=='desktop',pointerLock:false,mute:true,shadows:false}));
        localStorage.setItem('project-red-dawn:save:v1',JSON.stringify({version:4,savedAt:1700000000000,
          player:{x:27,z:19,yaw:0,pitch:0},environment:{dayTime:.41,dayCount:2},stats:{oxygen:18,hydration:20,health:100},
          terraform:{schema:1,stage:0,values:{}},buildings:[],inventory:{items:{oxygen_capsule:2,water_bottle:1}},resources:[]}));
      },profile);
      await page.goto(url+variant);
      await page.getByTestId('continue-game').click();
      const water=page.getByTestId('slot-2'),oxygen=page.getByTestId('slot-1');
      await oxygen.waitFor();
      if(profile==='desktop') await oxygen.focus();
      else {
        await water.focus();
        await page.keyboard.press('Shift+Tab');
      }
      const before=await inspect(page);
      assert.equal(before.focus,'slot-1');
      await page.keyboard.press('Enter');
      await page.locator('#toast:not([hidden]),#capsule-toast:not([hidden])').filter({hasText:'Used Oxygen Capsule'}).waitFor();
      const once=await inspect(page);
      assert.match(once.buttons[0].label,/1 available/);
      assert.ok(parseInt(once.oxygen)>parseInt(before.oxygen));
      console.log(variant,profile,JSON.stringify({before,once}));
      if(profile==='native'||profile==='rotated') await page.screenshot({path:join(dir,`${variant}-${profile}-after-one.png`)});
      if(variant!=='candidate'||process.env.RD_HOTBAR_DIAGNOSTIC) continue;
      assert.equal(once.focus,'slot-1');
      assert.equal(once.focusVisible,true);
      const input=await page.context().newCDPSession(page);
      async function repeatEnter(){
        await input.send('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter',windowsVirtualKeyCode:13,autoRepeat:true});
        await input.send('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});
      }
      await repeatEnter();
      assert.match((await inspect(page)).buttons[0].label,/1 available/);
      await page.keyboard.press('Enter');
      const twice=await inspect(page);
      assert.equal(twice.buttons[0].disabled,true);
      assert.equal(twice.focus,'slot-2');
      await repeatEnter();
      assert.equal((await inspect(page)).buttons[1].disabled,false);
      if(profile==='native') await page.screenshot({path:join(dir,'candidate-native-focus-next.png')});
      await page.keyboard.press('Enter');
      const gone=await inspect(page);
      assert.equal(gone.buttons[1].disabled,true);
      assert.equal(gone.focus,'open-inventory');
      await repeatEnter();
      assert.equal((await inspect(page)).dialog,false);
      if(profile==='native') await page.screenshot({path:join(dir,'candidate-native-focus-pack.png')});
      await page.keyboard.press('Enter');
      await page.getByRole('dialog',{name:'Suit inventory'}).waitFor();
      await page.goto(url+variant);
      await page.getByTestId('continue-game').click();
      await water.focus();
      await page.keyboard.press('Enter');
      assert.equal((await inspect(page)).focus,'slot-1','previous slot is still reachable when a higher slot runs out');
      const pause=page.getByTestId('open-pause');
      await pause.focus();
      await page.keyboard.press('Digit1');
      const unchanged=await inspect(page);
      assert.equal(unchanged.focus,'open-pause','inventory updates must not steal focus outside the hotbar');
      assert.match(unchanged.buttons[0].label,/1 available/);
      assert.deepEqual(errors,[]);
    } finally {await page.close();}
  }
} finally {await browser?.close();server.close();}
