const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
(async()=>{
  const browser=await chromium.launch(process.env.FC_CHROMIUM_BINARY?{executablePath:process.env.FC_CHROMIUM_BINARY,args:['--no-sandbox','--disable-dev-shm-usage']}:{});
  try{
    const page=await browser.newPage({viewport:{width:360,height:810},hasTouch:true,isMobile:true,serviceWorkers:'block'});
    const errors=[],l=s=>page.locator(s),click=s=>l(s).click();
    page.setDefaultTimeout(5000);
    page.on('pageerror',e=>{errors.push(e.message);console.error(e)});
    await page.clock.setFixedTime(new Date('2025-02-04T13:30:00Z'));
    const close=Date.parse('2025-02-03T21:00:00Z'),sessionDate='2025-02-03';
    await page.route('**/firebase.js',r=>r.fulfill({contentType:'text/javascript',body:'window.portfolioStore={save:async data=>window.saved=structuredClone(data)}'}));
    await page.route('**/financial-center-quotes.azrism.workers.dev/**',r=>{
      const u=new URL(r.request().url()),q=u.searchParams;
      if(u.pathname==='/fx')return r.fulfill({json:{pair:'USDILS',rate:4,time:close}});
      if(u.pathname==='/market')return r.fulfill({json:{quotes:q.get('symbols').split(',').map(symbol=>({
        symbol,price:100.25,prevClose:99.5,source:'Yahoo',currency:'USD',quoteTime:close,quoteKind:'close',sessionDate
      })),errors:[]}});
      if(u.pathname==='/series'){
        const symbol=q.get('symbol'),kind=symbol==='BBB'?'pre':'post';
        const extended={source:'Yahoo',kind,price:kind==='pre'?99.5:102.21,time:kind==='pre'?close+16*3600000:close+3600000};
        return r.fulfill({json:{source:'Yahoo',sessionDate,timezone:'America/New_York',extended:symbol==='CCC'?null:extended,
          points:[{time:close/1000-300,close:99.75,date:sessionDate},{time:close/1000,close:100.25,date:sessionDate}]}});
      }
      return r.fulfill({status:404});
    });
    await page.goto('http://127.0.0.1:8765/');
    await page.evaluate(()=>window.loadPortfolio({uid:'example'},{displayCurrency:'USD',activePortfolioId:'a',portfolios:[{
      id:'a',name:'בדיקה',kind:'investment',familyInitialized:true,items:[
        {symbol:'AAA',qty:3.5,avg:95.5,name:'חברה לדוגמה'},{symbol:'BBB',qty:0},{symbol:'CCC',qty:0}
      ]
    }]}));
    await click('[data-portfolio-id="a"]');
    const row='[data-symbol="AAA"]';
    assert.equal(await l(row+' .extended-change.positive').textContent(),'+1.96%');
    assert.equal(await l('[data-symbol="BBB"] .extended-change.negative').textContent(),'-0.75%');
    assert.equal(await l('.extended-change').count(),2);
    assert.equal(await l(row+' .last').textContent(),'100.25');
    assert.equal(await l(row+' .holding-value bdi').textContent(),'$351');
    assert.equal(await l('.dashboard-top strong.number').textContent(),'$351');
    assert.equal(await l('.gain-line .change-pair span').first().textContent(),'+$17');
    const rejected=await page.evaluate(()=>{
      const x=state.items[0],e=x.extended;
      return [
        {currency:'ILA'},{quoteSource:'Tiingo'},{quoteKind:'regular'},{intradayError:'failed'},
        {intradaySessionDate:'2025-01-31'},{extended:{...e,time:Date.now()+60000}},
        {extended:{...e,time:x.quoteTime}},{extended:{...e,time:Date.now()-5*86400000}},
        {extended:{...e,price:0}}
      ].every(change=>!extendedBadge({...x,...change}));
    });
    assert.equal(rejected,true);
    await l('.basic-list').scrollIntoViewIfNeeded();
    fs.mkdirSync('/tmp/fc17',{recursive:true});
    await l('.basic-list').screenshot({path:'/tmp/fc17/after.png'});
    await page.clock.setFixedTime(new Date('2025-02-04T15:00:00Z'));
    assert.equal(await page.evaluate(()=>state.items.every(x=>!extendedBadge(x))),true);
    await page.clock.setFixedTime(new Date('2025-02-04T13:30:00Z'));
    await click('#settings');await click('#showExtended');await click('#closeSettings');
    assert.equal(await l('.extended-change').count(),0);
    await click('#settings');await click('#showExtended');await click('#managePortfolio');
    await l('#openedOn').fill('2024-01-01');await click('#portfolioForm button.primary');await click('[data-portfolio-id="a"]');
    assert.match(await l('.opened').textContent(),/01\/01\/2024/);
    await click(row);await click('[data-stocktab="holdings"]');await click('[data-edit="AAA"]');
    await l('#purchaseDate').fill('2024-02-02');await click('#addLot');
    await l('.lot [name="qty"]').fill('1.5');await l('.lot [name="avg"]').fill('100');
    await l('.lot [name="purchaseDate"]').fill('2024-03-01');
    assert.equal(await l('#editform').evaluate(f=>f.scrollWidth<=f.clientWidth+1),true);
    await click('#saveStock');
    await l('#editform').waitFor({state:'hidden'});
    assert.match(await l('#content').innerText(),/02\/02\/2024/);
    assert.match(await l('#content').innerText(),/01\/03\/2024/);
    await click('#backToPortfolio');await click('#settings');
    const files={};
    for(const type of ['Csv','Json']){
      const wait=page.waitForEvent('download');await click('#export'+type);
      const file=await wait;
      files[type]=await file.path();
      assert.ok(file.suggestedFilename().includes('בדיקה'));
    }
    const snapshot=JSON.parse(fs.readFileSync(files.Json,'utf8'));
    assert.equal(snapshot.openedOn,'2024-01-01');
    assert.equal(snapshot.items[0].avg,96.85);assert.equal(snapshot.items[0].qty,5);
    assert.equal(snapshot.items[0].lots[1].purchaseDate,'2024-03-01');
    for(const type of ['Csv','Json']){
      await click('#import');
      await l('#csvfile').setInputFiles({name:'test.'+type.toLowerCase(),mimeType:type==='Csv'?'text/csv':'application/json',buffer:fs.readFileSync(files[type])});
      await l('#targetChoice').waitFor();
      if(type==='Csv') await l('#importTarget').selectOption('update');
      await page.waitForFunction(()=>document.querySelector('#preview').textContent.includes('3'));
      await click('#apply');await l('#apply').waitFor({state:'hidden'});
      assert.equal(await page.evaluate(()=>state.items[0].lots[1].purchaseDate),'2024-03-01');
      assert.equal(await page.evaluate(()=>state.openedOn),'2024-01-01');
      if(type==='Csv')await click('#settings');
    }
    assert.notEqual(await page.evaluate(()=>state.id),'a');
    assert.deepEqual(errors,[]);
    console.log('PASS: extended market, rounded totals, dated purchases, settings downloads, CSV merge and JSON restore');
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
