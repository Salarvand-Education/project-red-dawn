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
    const focused=()=>page.evaluate(()=>document.activeElement.dataset.open || document.activeElement.id);
    const tab=k=>page.locator(`#menu-tabs [data-open=${k}]`);
    const panel=()=>page.locator('#game-menu').getAttribute('data-menu');
    const picked=()=>page.locator('#menu-tabs [aria-pressed=true]').evaluateAll(list=>list.map(n=>n.dataset.open));
    const close=page.getByTestId('close-menu');
    await page.locator('#objective-build').click();
    assert.equal(await focused(),'close-menu');
    await tab('inventory').click();
    assert.equal(await panel(),'inventory');
    assert.deepEqual(await picked(),['inventory']);
    assert.equal(await focused(),touch?'inventory':'close-menu');
    if(touch) {
      await page.keyboard.press('Tab');
      assert.equal(await focused(),'grid');
      await page.keyboard.press('Enter');
      assert.equal(await panel(),'grid');
      assert.equal(await focused(),'grid');
      assert.deepEqual(await picked(),['grid']);
    }
    await close.click();
    await page.waitForFunction(()=>document.activeElement.id==='objective-build');
    assert.deepEqual(errors,[]);
    await page.close();
  }
  console.log('Exact focused touch switches, native keyboard traversal and untouched desktop button behavior verified.');
} finally { await browser.close(); }
