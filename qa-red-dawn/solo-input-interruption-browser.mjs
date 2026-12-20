import assert from 'node:assert/strict';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const browser = await chromium.launch({executablePath:process.env.CHROME_PATH,args:['--no-sandbox','--ignore-gpu-blocklist','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const page = await browser.newPage({viewport:{width:1280,height:800}});
const errors=[];
page.on('pageerror',error=>errors.push(error.message));
page.setDefaultTimeout(8000);
try {
  await page.addInitScript(()=>localStorage.setItem('project-red-dawn:settings:v1',JSON.stringify({pointerLock:false,mute:true,shadows:false,touch:true})));
  await page.goto(process.env.RED_DAWN_URL);
  await page.getByTestId('deploy').click();
  const stick=page.locator('#joystick');
  const state=()=>stick.evaluate(el=>({offset:el.firstElementChild.style.transform,captured:el.hasPointerCapture(1)}));
  const {x,y,width,height}=await stick.boundingBox();
  async function drag() {
    await page.mouse.move(x+width/2,y+height/2);
    await page.mouse.down();
    await page.mouse.move(x+width/2+width/4,y+height/2);
    const s=await state();
    assert.ok(s.captured && s.offset,'drag must own a real pointer and move the stick');
  }
  await drag();
  await page.keyboard.press('Escape');
  await page.getByTestId('save-game').waitFor({state:'visible'});
  assert.deepEqual(await state(),{offset:'',captured:false},'Pause clears the still-held pointer and centers the stick before mouseup');
  await page.mouse.up();
  await page.getByTestId('close-menu').click();
  await drag();
  await page.mouse.up();
  assert.deepEqual(await state(),{offset:'',captured:false});
  assert.deepEqual(errors,[]);
  console.log('Desktop pointer: pause resets still-held joystick, and fresh drag works after Resume.');
} finally { await browser.close(); }
