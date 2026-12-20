import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { Terrain } from '../src/world/Terrain.js';

// npm run build:standalone && node qa-red-dawn/compact-machine-prompt-browser.mjs
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const html = await readFile(process.env.RD_EXACT_SOLO ?? 'dist/solo-standalone.html');
const screenshots = process.env.RED_DAWN_SCREENSHOT_DIR ?? 'artifacts';
await mkdir(screenshots, { recursive: true });
const variants = new Map([['/candidate',html]]);
for (const [label, path] of [['live',process.env.RD_PROMPT_LIVE],['before',process.env.RD_PROMPT_BASELINE]]) if (path) variants.set('/'+label, await readFile(path));
const server = createServer((req, res) => res.writeHead(200, {'content-type':'text/html'}).end(variants.get(new URL(req.url,'http://localhost').pathname) ?? html));
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const url = `http://127.0.0.1:${server.address().port}/`;
const saveKey = 'project-red-dawn:save:v1';
const desktop = { viewport: { width: 1280, height: 720 } };
const touch = (width, height) => ({ viewport: { width, height }, screen: { width, height },
  isMobile: true, hasTouch: true,
  userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36' });
const terrain = new Terrain();
const x = 27, z = 19, towerZ = 16;
const modes = [
  ['440-native', touch(440, 260), true], ['440-rotated', touch(260, 440), true],
  ['480-rotated', touch(260, 480), true], ['499-native', touch(499, 292), true],
  ['recovery-440', touch(260, 440), false],
  ['urgent-440', touch(260, 440), false], ['progressed-440', touch(260, 440), false],
  ['500-native', touch(500, 260), false], ['desktop', desktop, false], ['preview-440', touch(260, 440), false],
];
const cases = [['vegetube_t1',0.9],['wind_turbine',0.9],['drill_t1',0.65]];
const inspect = async page => page.evaluate(() => {
  const rotated = matchMedia('(orientation:portrait)').matches && document.documentElement.classList.contains('phone-landscape');
  const rect = selector => {
    const node = document.querySelector(selector);
    if (!node || node.hidden || getComputedStyle(node).visibility === 'hidden' || getComputedStyle(node).display === 'none') return null;
    const {left,top,right,bottom}=node.getBoundingClientRect();
    return rotated ? [top,innerWidth-right,bottom,innerWidth-left] : [left,top,right,bottom];
  };
  const prompt=rect('#prompt');
  const distance = (a,b) => !a || !b ? null : Math.max(b[0]-a[2],a[0]-b[2],b[1]-a[3],a[1]-b[3]);
  const toast = document.querySelector('#toast');
  const target = id => {
    const el = document.getElementById(id);
    if (!el || el.hidden) return false;
    const { left, top, width, height } = el.getBoundingClientRect();
    return el.contains(document.elementFromPoint(left + width / 2, top + height / 2));
  };
  return { toast:toast.hidden ? null : toast.textContent, targets: ['open-pause','objective-build','open-build','open-inventory','open-expeditions'].map(target),
    text:document.querySelector('#prompt').textContent.trim(),prompt, promptHeight:prompt[3]-prompt[1],
    extra:{toastClock:distance(rect('#toast'),rect('#clock')),toastCompass:distance(rect('#toast'),rect('#compass')),clockCompass:distance(rect('#clock'),rect('#compass')),clockMission:distance(rect('#clock'),rect('#mission'))},
    gaps:Object.fromEntries(['#quickbar','#hotbar','#shortcuts','#toast','#mission','#telemetry','#crosshair','#touch-actions','#joystick','#urgent-guide','#open-pause','#clock','#compass'].map(id=>[id,distance(prompt,rect(id))]))};
});
let browser;
try {
  browser = await chromium.launch({executablePath:process.env.CHROME_PATH,args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  const pending=[];
  const observations = new Map();
  for(const [variant] of variants) for(const [mode, profile, inScope] of modes) for(const [kind,targetHeight] of cases) {
    if (process.env.RD_PROMPT_FILTER && !`${variant} ${mode} ${kind}`.includes(process.env.RD_PROMPT_FILTER)) continue;
    if ((!inScope || variant === '/live') && kind !== 'wind_turbine') continue;
    if (variant === '/live' && mode !== '440-rotated') continue;
    pending.push(async()=>{
      const pitch=Math.atan2(terrain.getHeightAt(x,towerZ)+targetHeight-(terrain.getHeightAt(x,z)+1.7),z-towerZ);
      const urgent = mode.startsWith('urgent');
      const progressed = mode.startsWith('progressed');
      const recovery = mode.startsWith('recovery');
      const save={version:4,savedAt:1700000000000,player:{x,z,yaw:0,pitch,jetpackUnlocked:false},
        environment:{dayTime:0.41,dayCount:2},stats:{oxygen:urgent ? 18 : 100,hydration:100,health:100},
        terraforming:{schema:1,stage:0,values:{}},buildings:[{kind,x,z:towerZ}],inventory:{items:{iron:2,silicon:5}},resources:[],
        ...(progressed ? { expeditions:{schema:1,progress:{'mast-baseline':{step:5}}} } : {})};
      const context=await browser.newContext(profile);
      try {
        await context.addInitScript(({saveKey,save,recovery})=>{
          localStorage.setItem(recovery ? 'project-red-dawn:recovery:v1' : saveKey,JSON.stringify(save));
          localStorage.setItem('project-red-dawn:settings:v1',JSON.stringify({pointerLock:false,mute:true,shadows:false}));
        },{saveKey,save,recovery});
        const page=await context.newPage();page.setDefaultTimeout(15_000);
        const errors=[];page.on('pageerror',error=>errors.push(error.message));
        const hit=locator=>profile.hasTouch?locator.tap():locator.click();
        await page.goto(`${url}${variant.slice(1)}${mode.startsWith('preview')?'?coop-preview=1':''}`);
        await hit(page.getByTestId(recovery ? 'continue-recovery' : 'continue-game'));
        await page.locator('#prompt').waitFor();
        await page.locator('#toast:not([hidden])').waitFor();
        if (urgent) await page.locator('#urgent-guide:not([hidden])').waitFor();
        if (progressed) await page.locator('#objective-build[hidden]').waitFor({state:'attached'});
        const data=await inspect(page);
        observations.set(`${variant}:${mode}:${kind}`, data);
        console.log(JSON.stringify({variant,mode,kind,...data}));
        if (['wind_turbine','drill_t1'].includes(kind) && ['440-rotated','440-native','480-rotated','urgent-440'].includes(mode)) {
          await page.screenshot({path:join(screenshots,`${variant.slice(1)}-${kind}-${mode}.png`)});
        }
        assert.deepEqual(errors,[]);
        if (variant !== '/candidate' || !inScope) return;
        assert.equal(data.toast, 'Expedition loaded.');
        assert.ok(data.targets.every(Boolean), 'Pause, starter objective and three quickbar actions receive the center hit');
        for (const [id,gap] of Object.entries(data.gaps)) if (id !== '#urgent-guide') assert.ok(gap >= 2, `${mode} ${kind} prompt clears ${id}: ${gap}`);
        for (const [id,gap] of Object.entries(data.extra)) assert.ok(gap >= .5, `${mode} ${kind} header separation ${id}: ${gap}`);
        if (mode === '440-rotated' && kind === 'drill_t1') {
          const tapCenter = async locator => {
            const box = await locator.boundingBox();
            assert.ok(box);
            await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
          };
          await page.locator('#toast[hidden]').waitFor({state:'attached'});
          assert.deepEqual((await inspect(page)).prompt,data.prompt,'short load toast expires without shifting the readout');
          const stage = page.locator('#mission-details summary');
          await tapCenter(stage);
          await page.locator('#mission-details[open]').waitFor({state:'attached'});
          await tapCenter(stage);
          await page.locator('#mission-details:not([open])').waitFor({state:'attached'});
          await tapCenter(page.getByTestId('open-build'));
          await page.getByRole('heading',{name:'Build catalog',exact:true}).waitFor();
          await hit(page.getByTestId('close-menu'));
          await tapCenter(page.getByTestId('open-pause'));
          await page.locator('#game-menu[open][data-menu=pause]').waitFor();
        }
        assert.deepEqual(errors,[]);
      }finally{await context.close();}
    });
  }
  await Promise.all(Array.from({length:Number(process.env.RD_PROMPT_CONCURRENCY??3)},async()=>{while(pending.length)await pending.shift()();}));
  for (const [mode, , inScope] of modes) for (const [kind] of cases) {
    const candidate = observations.get(`/candidate:${mode}:${kind}`);
    const before = observations.get(`/before:${mode}:${kind}`);
    if (!candidate || !before) continue;
    assert.equal(candidate.text, before.text, 'machine text is unchanged');
    if (!inScope) {
      assert.deepEqual(candidate.prompt, before.prompt, `unaffected ${mode} keeps exact prompt geometry`);
      assert.deepEqual(candidate.gaps, before.gaps, `unaffected ${mode} keeps exact HUD geometry`);
    }
    else assert.ok(before.gaps['#shortcuts'] < 0, `${mode} ${kind} pre-fix prompt intersects quickbar actions`);
  }
  const live = observations.get('/live:440-rotated:wind_turbine');
  if (live) assert.ok(live.gaps['#shortcuts'] < 0, 'shipped 440px machine prompt crosses the quickbar');
}finally{await browser?.close();server.close();}
