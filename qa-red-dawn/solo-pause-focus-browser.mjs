import assert from 'node:assert/strict';
const { chromium }=await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,args:['--no-sandbox','--ignore-gpu-blocklist','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try {
  for(const touch of [true,false]) {
    const page=await browser.newPage({viewport:{width:1280,height:800}});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.setDefaultTimeout(8000);
    await page.addInitScript(touch=>localStorage.setItem('project-red-dawn:settings:v1',JSON.stringify({touch,pointerLock:false,mute:true,shadows:false})),touch);
    await page.goto(process.env.RED_DAWN_URL);
    await page.getByTestId('deploy').click();
    const focused=()=>page.evaluate(()=>document.activeElement.id || document.activeElement.tagName);
    const close=page.getByTestId('close-menu');
    const launcher=page.getByTestId('open-pause');
    if(touch) {
      await launcher.focus();
      await page.keyboard.press('Enter');
      await close.waitFor();
      await page.keyboard.press('Escape');
      await close.waitFor({state:'hidden'});
      assert.equal(await focused(),'open-pause','Closing dialog should restore the focused solo touch Pause launcher');
      await page.keyboard.press('Tab');
      assert.notEqual(await focused(),'open-pause','Native HUD focus moves from Pause rather than opening another menu');
      assert.equal(await page.locator('body').getAttribute('data-mode'),'play');
    }
    await page.mouse.click(670,440);
    assert.equal(await focused(),'BODY');
    await page.keyboard.press('Escape');
    await close.click();
    await close.waitFor({state:'hidden'});
    assert.notEqual(await focused(),'open-pause','Field Escape should not focus the Pause launcher');
    await page.locator('#objective-build').click();
    await close.click();
    await page.waitForFunction(()=>document.activeElement.id==='objective-build');
    assert.deepEqual(errors,[]);
    await page.close();
  }
  console.log('Focused touch Pause restores on keyboard close; native traversal, field Escape and Build focus remain distinct.');
} finally { await browser.close(); }
