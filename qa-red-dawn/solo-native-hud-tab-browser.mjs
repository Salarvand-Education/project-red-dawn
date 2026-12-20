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
    const objective=page.locator('#objective-build');
    const close=page.getByTestId('close-menu');
    const focused=()=>page.evaluate(()=>document.activeElement.id || document.activeElement.tagName);
    const inventory=()=>page.getByRole('dialog',{name:'Suit inventory'}).waitFor();
    await objective.click();
    await close.click();
    await page.waitForFunction(()=>document.activeElement.id==='objective-build');
    await page.keyboard.press('Tab');
    if(touch) {
      assert.equal(await focused(),'SUMMARY','Touch Tab from the returned objective focus must stay in the HUD');
      await page.keyboard.press('Shift+Tab');
      assert.equal(await focused(),'objective-build');
      await page.keyboard.press('i');
      await inventory();
      await close.click();
      await page.mouse.click(670,440);
      assert.equal(await focused(),'BODY');
      await page.keyboard.press('Tab');
      await inventory();
    } else {
      await inventory();
    }
    assert.deepEqual(errors,[]);
    await page.close();
  }
  console.log('Touch HUD Tab and Shift+Tab traverse controls; Touch I, field Tab and touch-off desktop Tab still open Inventory.');
} finally { await browser.close(); }
