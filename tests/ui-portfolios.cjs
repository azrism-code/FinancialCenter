const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
(async()=>{
  const browser=await chromium.launch({...(process.env.FC_CHROMIUM_BINARY?{executablePath:process.env.FC_CHROMIUM_BINARY,args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage']}:{})});
  try{
    const page=await browser.newPage({viewport:{width:390,height:800},hasTouch:true,isMobile:true,serviceWorkers:'block'});
    const problems=[];
    page.on('pageerror',e=>{problems.push(e.message);console.error(e)});
    page.setDefaultTimeout(7000);
    fs.mkdirSync('/tmp/fc17',{recursive:true});
    let offline=false;
    await page.route('**/firebase.js',r=>r.fulfill({contentType:'text/javascript',body:'window.portfolioStore={save:async data=>{window.saved=structuredClone(data)}}'}));
    await page.route('**/financial-center-quotes.azrism.workers.dev/**',async r=>{
      const u=new URL(r.request().url());
      if(u.pathname==='/fx')return offline?r.fulfill({status:502,json:{error:'unavailable'}}):r.fulfill({json:{pair:'USDILS',rate:4,time:Date.now()}});
      if(u.pathname==='/market'){
        const local=u.searchParams.get('provider')==='tase',symbols=u.searchParams.get('symbols').split(',');
        const quotes=symbols.filter(s=>s!=='BAD').map(symbol=>({
          symbol,source:local?'TASE':'Yahoo',currency:local?'ILA':'USD',price:local?2000:100,prevClose:local?1950:95,
          quoteTime:Date.now(),quoteKind:'close',sessionDate:new Date().toISOString().slice(0,10)
        }));
        return r.fulfill({json:{quotes,errors:symbols.includes('BAD')?[{symbol:'BAD',code:'missing_quote'}]:[]}});
      }
      if(u.pathname==='/series')return r.fulfill({status:404,json:{error:'unavailable'}});
      return r.fulfill({status:404,json:{}});
    });
    await page.goto('http://127.0.0.1:8765/');
    await page.evaluate(()=>window.loadPortfolio({uid:'demo'},{
      activePortfolioId:'mixed',portfolios:[
        {id:'mixed',role:'mine',name:'התיק שלי',items:[
          {symbol:'SAMPLE',currency:'USD',qty:2,avg:80,name:'Example Corp'},
          {symbol:'1095264',currency:'ILA',qty:10,avg:1500,name:'חברה לדוגמה'},
          {symbol:'BAD',qty:0,price:6},...Array.from({length:28},(_,i)=>({symbol:'TEST'+i,qty:0}))]},
        {id:'other',role:'mother',name:'התיק של אמא',items:[{symbol:'SAMPLE',qty:1,avg:125}]},
        {id:'watch',role:'watch-us',kind:'watchlist',name:'מעקב ארה״ב',items:[{symbol:'SAMPLE',qty:3,avg:8}]}
      ]
    }));
    const mixed=page.locator('[data-portfolio-id="mixed"]');
    await page.waitForFunction(()=>document.querySelector('[data-portfolio-id="mixed"]')?.textContent.includes('1,000.00'));
    assert.equal(await page.locator('[data-tab="overview"]').count(),0);
    assert.equal(await page.locator('#add').isVisible(),false);
    assert.equal(await page.locator('.portfolio-tile').count(),5);
    assert.match(await mixed.innerText(),/\+₪210\.00.*26\.58%/s);
    assert.match(await page.locator('[data-portfolio-id="other"] .negative').last().innerText(),/-₪100\.00/);
    await page.screenshot({path:'/tmp/fc17/family.png',fullPage:true});
    await page.locator('[data-currency="USD"]').click();
    assert.match(await mixed.innerText(),/\$250\.00/);
    assert.match(await mixed.innerText(),/\+\$52\.50.*26\.58%/s);
    assert.equal(await page.evaluate(()=>saved.displayCurrency),'USD');
    await mixed.click();
    await page.waitForSelector('.basic-line .quote-warning');
    assert.equal(await page.locator('#add').isVisible(),true);
    assert.match(await page.locator('.dashboard-top').innerText(),/\$250\.00/);
    assert.match(await page.locator('[data-symbol="1095264"] .holding-value').innerText(),/₪200\.00/);
    assert.match(await page.locator('[data-symbol="SAMPLE"] .holding-value').innerText(),/\$200\.00/);
    assert.equal(await page.locator('.holding-value').count(),2);
    assert.equal(await page.locator('.basic-line .quote-warning').count(),1);
    assert.doesNotMatch(await page.locator('.basic-list').innerText(),/Yahoo|TASE|שער שמור/);
    assert.ok((await page.locator('.basic-line').first().boundingBox()).height<80);
    await page.screenshot({path:'/tmp/fc17/mixed.png'});
    offline=true;
    await page.locator('#refreshMain').click();
    await page.waitForFunction(()=>document.querySelector('.fx-note')?.textContent.includes('שער שמור'));
    assert.match(await page.locator('.dashboard-top').innerText(),/\$250\.00/);
    offline=false;
    await page.locator('#filterToggle').click();
    await page.locator('#toggleReorder').click();
    await page.evaluate(()=>document.querySelector('#stockList').scrollIntoView());
    const client=await page.context().newCDPSession(page);
    const touch=(type,x,y)=>client.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x,y}]});
    await page.waitForTimeout(120);
    const top=await page.evaluate(()=>scrollY);
    await touch('touchStart',140,560);
    for(let y=540;y>=280;y-=20)await touch('touchMove',140,y);
    await touch('touchEnd');
    await page.waitForFunction(s=>window.scrollY>s+100,top);
    await page.waitForTimeout(450);
    await page.evaluate(()=>document.querySelector('#stockList').scrollIntoView());
    await page.waitForTimeout(150);
    const box=await page.locator('.sort-handle').first().boundingBox(),x=box.x+box.width/2;
    await touch('touchStart',x,box.y+box.height/2);
    for(let y=100;y<=780;y+=40)await touch('touchMove',x,y);
    await page.waitForFunction(s=>window.scrollY>s+110,top);
    await touch('touchEnd');
    await page.waitForFunction(()=>saved.portfolios[0].items[0].symbol==='1095264');
    assert.ok(await page.evaluate(()=>saved.portfolios[0].items.findIndex(i=>i.symbol==='SAMPLE')>10));
    assert.equal(await page.evaluate(()=>saved.portfolios[1].items[0].symbol),'SAMPLE');
    await page.locator('#backToDashboard').click();
    await page.locator('[data-portfolio-id="watch"]').click();
    assert.equal(await page.locator('.holding-value,.gain-line').count(),0);
    assert.ok(await page.locator('#add').isVisible());
    await page.locator('#settings').click();await page.locator('#import').click();
    const snapshot={format:'financial-center-portfolio',version:1,asOf:'2026-12-18',name:'בדיקת ייבוא',items:[{symbol:'1095264',currency:'ILS',avg:15,price:20,qty:10}]};
    await page.setInputFiles('#csvfile',{name:'sample.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(snapshot))});
    await page.waitForFunction(()=>document.querySelector('#apply')?.textContent==='צור תיק');
    await page.click('#apply');
    await page.waitForFunction(()=>document.querySelector('.quote-notice')?.textContent.includes('1/1'));
    assert.match(await page.locator('.dashboard-top').innerText(),/\$50\.00/);
    assert.match(await page.locator('.gain-line').innerText(),/\+\$12\.50/);
    await page.click('[data-currency="ILS"]');
    assert.match(await page.locator('.dashboard-top').innerText(),/₪200\.00/);
    await page.click('[data-tab="dashboard"]');
    for(const width of [320,390,1280]){
      await page.setViewportSize({width,height:800});
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    }
    assert.deepEqual(problems,[]);
    console.log('PASS: mixed valuation, return, FX fallback, watchlists, quote failures, touch scroll and drag, JSON import, navigation');
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
