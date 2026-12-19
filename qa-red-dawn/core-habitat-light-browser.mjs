import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { Terrain } from '../src/world/Terrain.js';
import { EDGE, HABITAT_LAMP } from '../src/gameplay/HabitatLayout.js';
const { chromium }=await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,args:['--no-sandbox','--ignore-gpu-blocklist','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const output=process.env.RED_DAWN_SCREENSHOT_DIR ?? 'artifacts';
const url=process.env.RED_DAWN_URL ?? 'http://127.0.0.1:3005/solo-standalone.html';
const key='project-red-dawn:save:v1', settingsKey='project-red-dawn:settings:v1';
const terrain=new Terrain(), x=28, z=22;
const floor=Math.max(...[0,-EDGE,EDGE].flatMap(dx=>[0,-EDGE,EDGE].map(dz=>terrain.getHeightAt(x+dx,z+dz))))+.09;
const room={id:1,x,z,y:floor,turn:0,shell:true,seal:true,window:true,locker:{water_bottle:2}};
const fixture={version:4,savedAt:1700000000000,
  player:{x,z:16.9,yaw:Math.PI,pitch:-.13,jetpackUnlocked:false,jetpackFuel:1},
  environment:{dayTime:.01,dayCount:2},stats:{oxygen:81,hydration:81,health:95},
  terraform:{schema:1,values:{oxygen:0,heat:13,pressure:28,biomass:0,water:0},stage:0,surveyDone:false,fieldJobsDone:[]},
  resources:[],expeditions:{schema:1,active:null,progress:{}},buildings:[],
  inventory:{items:{silicon:7,cobalt:3,water_bottle:1}},habitats:{schema:1,nextId:2,rooms:[room]}};
await mkdir(output,{recursive:true});
try {
  for (const [label,opts] of [['desktop',{viewport:{width:1280,height:800}}],['rotated-touch',{viewport:{width:430,height:932},isMobile:true,hasTouch:true,deviceScaleFactor:1}]]) {
    const touch=label==='rotated-touch', ctx=await browser.newContext(opts), page=await ctx.newPage();
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    page.setDefaultTimeout(12000);
    await page.goto(url);
    const id=name=>page.getByTestId(name);
    const press=loc=>touch?loc.tap():loc.click();
    const text=(selector,expected)=>page.waitForFunction(({selector,expected})=>document.querySelector(selector)?.innerText.includes(expected),{selector,expected});
    const load=async data=>{
      await page.evaluate(({key,settingsKey,data,touch})=>{
        localStorage.setItem(key,JSON.stringify(data));
        localStorage.setItem(settingsKey,JSON.stringify({pointerLock:false,mute:true,touch,shadows:false}));
      },{key,settingsKey,data,touch});
      await page.reload({waitUntil:'networkidle'});
      await press(id('continue-game'));
    };
    const save=async ()=>{
      await press(id('open-pause'));
      await press(id('save-game'));
      const data=await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),key);
      await press(id('close-menu'));
      return data;
    };
    const inspectPose={...fixture.player,x,z:z-1.77,yaw:Math.PI,pitch:-.47};
    async function frame(data, state) {
      await load({...data,player:inspectPose,environment:fixture.environment});
      await text('#oxygen-number','100%');
      const power=await id('power-status').innerText();
      assert.match(power,/0\s*(?:\/\s*0\s*)?kW/);
      return page.screenshot({path:resolve(output,`red-dawn-light-${label}-${state}.png`)});
    }
    const base=await frame(fixture,'off');
    await load(fixture);
    await press(id('open-build'));
    await press(id('build-habitat-lamp'));
    await text('#prompt','Ready to place');
    if (touch) await press(page.locator('#place')); else await page.keyboard.press('e');
    await text('#toast','Built Battery Ceiling Light');
    const installed=await save();
    assert.deepEqual(installed.habitats.rooms,[{...room,lamp:true}]);
    assert.deepEqual(installed.inventory.items,{...fixture.inventory.items,silicon:5,cobalt:2});
    const lit=await frame(installed,'on');
    const brightness=await page.evaluate(async ({images,touch})=>{
      const decode = b64 => new Promise((resolve,reject)=>{
        const img=new Image(); img.onload=()=>resolve(img); img.onerror=reject; img.src=`data:image/png;base64,${b64}`;
      });
      return Promise.all(images.map(async b64=>{
        const img=await decode(b64), canvas=document.createElement('canvas');
        canvas.width=img.naturalWidth; canvas.height=img.naturalHeight;
        const cx=canvas.getContext('2d'); cx.drawImage(img,0,0);
        const sample = touch ? [.22,.43,.17,.14] : [.43,.61,.14,.19];
        const [x,y,w,h]=sample.map((n,i)=>Math.floor(n*(i%2?canvas.height:canvas.width)));
        const {data}=cx.getImageData(x,y,w,h);
        let total=0;
        for(let i=0;i<data.length;i+=4) total+=(data[i]+data[i+1]+data[i+2])/3;
        return total/(data.length/4);
      }));
    },{images:[base,lit].map(b=>b.toString('base64')),touch});
    console.log(`${label}: floor luminance ${brightness.map(n=>n.toFixed(1)).join(' -> ')}`);
    assert(brightness[1]>brightness[0]+20,`Expected visibly brighter living space; ${brightness.join(' -> ')}`);
    const entry=z+3.15, eye=terrain.getHeightAt(x,entry)+1.7;
    const pitch=Math.atan2(floor+HABITAT_LAMP.lensY-eye,entry-(z+HABITAT_LAMP.z));
    await load({...installed,player:{...fixture.player,x,z:entry,yaw:0,pitch}});
    await text('#prompt','Battery Ceiling Light');
    if(touch) await press(page.locator('#touch-deconstruct')); else await page.keyboard.press('f');
    await text('#toast','Habitat part dismantled');
    const removed=await save();
    assert.deepEqual(removed.habitats,fixture.habitats);
    assert.deepEqual(removed.inventory,fixture.inventory);
    assert.deepEqual(errors,[]);
    await ctx.close();
    console.log(`${label}: installed, lit during blackout after reload, removed with exact refund`);
  }
} finally { await browser.close(); }
