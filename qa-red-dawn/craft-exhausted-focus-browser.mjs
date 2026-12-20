import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

const { chromium }=await import(process.env.PLAYWRIGHT_MODULE??'playwright');
const variants=new Map();
for (const [name,path] of [['candidate',process.env.RD_EXACT_SOLO??'dist/solo-standalone.html'],['before',process.env.RD_CRAFT_FOCUS_BASELINE],['live',process.env.RD_CRAFT_FOCUS_LIVE]]) {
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
const profiles=[['desktop',{viewport:{width:1280,height:800}}],['native',phone(500,260)],['rotated',phone(260,500)]];
const focus=page=>page.evaluate(()=>({name:document.activeElement.id||document.activeElement.dataset.testid||document.activeElement.tagName,
  visible:document.activeElement.matches(':focus-visible'),
  onScreen:(()=>{const e=document.activeElement,r=e.getBoundingClientRect();
    return !!r.width&&!!r.height&&e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));})()}));
let browser;
try {
  browser=await chromium.launch({executablePath:process.env.CHROME_PATH,args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  for(const [variant] of variants) for(const [profile,settings] of profiles) {
    if (variant==='live'&&profile!=='native') continue;
    if (process.env.RD_CRAFT_FOCUS_PROFILE&&profile!==process.env.RD_CRAFT_FOCUS_PROFILE) continue;
    const page=await browser.newPage(settings);
    const touch=profile!=='desktop';
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    const activate=locator=>touch?locator.tap():locator.click();
    try {
      await page.addInitScript(({fixture,touch})=>{
        localStorage.setItem('project-red-dawn:save:v1',JSON.stringify(fixture));
        localStorage.setItem('project-red-dawn:settings:v1',JSON.stringify({pointerLock:false,mute:true,touch,shadows:false}));
      },{fixture,touch});
      await page.goto(root+variant);
      await activate(page.getByTestId('continue-game'));
      await page.locator('#prompt').filter({hasText:'Crafting Station'}).waitFor();
      if(touch) await page.locator('#touch-interact').tap(); else await page.keyboard.press('e');
      await page.getByTestId('craft-menu').waitFor();
      const recipe=page.getByTestId('craft-water_bottle'),button=page.locator('#craft-selected'),note=page.locator('#menu-note');
      await activate(recipe);
      assert.equal(await button.isEnabled(),true);
      await button.focus();
      await page.keyboard.press('Enter');
      await note.filter({hasText:'Crafted 1 × Water Bottle.'}).waitFor();
      assert.equal(await button.isEnabled(),true);
      assert.equal((await focus(page)).name,'craft-selected');
      await page.keyboard.press('Enter');
      await note.filter({hasText:'Crafted 1 × Water Bottle.'}).waitFor();
      assert.equal(await button.isDisabled(),true);
      const exhausted=await focus(page);
      console.log(variant,profile,'exhausted',JSON.stringify(exhausted));
      await page.screenshot({path:join(output,`${variant}-${profile}-exhausted.png`)});
      if(variant==='candidate'&&!process.env.RD_CRAFT_FOCUS_DIAGNOSTIC) {
        assert.equal(exhausted.name,'craft-water_bottle');
        assert.equal(exhausted.visible,true);
        assert.equal(exhausted.onScreen,true);
        await page.keyboard.press('Enter');
        assert.equal(await button.isDisabled(),true);
      }
      const jetpack=page.getByTestId('craft-jetpack_upgrade');
      await activate(jetpack);
      assert.equal(await button.isEnabled(),true);
      await button.focus();
      await page.keyboard.press('Enter');
      await note.filter({hasText:'Jetpack installed.'}).waitFor();
      const installed=await focus(page);
      assert.equal(await button.isDisabled(),true);
      await page.screenshot({path:join(output,`${variant}-${profile}-installed.png`)});
      console.log(variant,profile,'installed',JSON.stringify(installed));
      if(variant==='candidate'&&!process.env.RD_CRAFT_FOCUS_DIAGNOSTIC) {
        assert.equal(installed.name,'craft-jetpack_upgrade');
        assert.equal(installed.visible,true);
        assert.equal(installed.onScreen,true);
      }
      await activate(page.getByTestId('close-menu'));
      await activate(page.getByTestId('open-pause'));
      await activate(page.getByTestId('save-game'));
      const save=await page.evaluate(()=>JSON.parse(localStorage.getItem('project-red-dawn:save:v1')));
      assert.deepEqual(save.inventory.items,{water_bottle:2});
      assert.equal(save.player.jetpackUnlocked,true);
      assert.deepEqual(errors,[]);
    } finally {await page.close();}
  }
} finally {await browser?.close();server.close();}
