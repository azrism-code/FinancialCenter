const {chromium}=require('playwright');
const assert=require('node:assert/strict');

(async()=>{
  const browser=await chromium.launch(process.env.FC_CHROMIUM_BINARY?{executablePath:process.env.FC_CHROMIUM_BINARY,args:['--no-sandbox','--disable-dev-shm-usage']}:{});
  try {
    const page=await browser.newPage({viewport:{width:390,height:810},hasTouch:true,isMobile:true,serviceWorkers:'block'});
    const errors=[];
    page.on('pageerror',e=>{errors.push(e.message);console.error(e)});
    page.setDefaultTimeout(6000);
    await page.route('**/firebase.js',r=>r.fulfill({contentType:'text/javascript',body:'window.portfolioStore={save:async data=>window.saved=structuredClone(data)}'}));
    await page.route('**/financial-center-quotes.azrism.workers.dev/**',r=>{
      const url=new URL(r.request().url()),q=url.searchParams;
      if(url.pathname==='/fx')return r.fulfill({json:{pair:'USDILS',rate:4,time:Date.now()}});
      if(url.pathname==='/lookup')return r.fulfill({json:{symbol:q.get('symbol'),name:'חברה מקומית חדשה',currency:'ILA'}});
      if(url.pathname==='/market'){
        const local=q.get('provider')==='tase';
        return r.fulfill({json:{quotes:q.get('symbols').split(',').map(symbol=>({
          symbol,source:local?'TASE':'Yahoo',currency:local?'ILA':'USD',price:local?1000:50,
          prevClose:local?1100:symbol==='FLAT'?50:45,quoteTime:Date.now(),
          quoteKind:'close',sessionDate:'2026-12-18'
        })),errors:[]}});
      }
      return r.fulfill({status:404,json:{error:'unavailable'}});
    });
    const load=()=>page.evaluate(()=>window.loadPortfolio({uid:'demo'},window.saved||{
      activePortfolioId:'a',portfolios:[
        {id:'a',name:'תיק ראשון',familyInitialized:true,items:[
          {symbol:'1234567',name:'מניה ישראלית',currency:'ILA',qty:5,avg:800},
          {symbol:'US',name:'Company',currency:'USD',qty:1,avg:60},
          {symbol:'FLAT',name:'Flat',currency:'USD',qty:2,avg:50}]},
        {id:'w1',name:'רשימה ראשונה',kind:'watchlist',items:[]},
        {id:'b',name:'תיק שני',items:[]},
        {id:'w2',name:'רשימה שנייה',kind:'watchlist',items:[]}
      ]
    }));
    const l=s=>page.locator(s),click=s=>l(s).click();
    const ids=()=>page.evaluate(()=>saved.portfolios.map(p=>p.id));
    const color=async(selector,positive)=>{
      const rgb=await l(selector).evaluate(el=>getComputedStyle(el).color);
      const [red,green]=rgb.match(/\d+/g).map(Number);
      assert.ok(positive?green>red:red>green,selector+' '+rgb);
    };
    await page.goto('http://127.0.0.1:8765/#holding=7654321&qty=3&avg=987.65');
    await load();await l(".draft-banner").waitFor();await click("#cancelDraft");
    await click('#orderPortfolios');
    await click('[data-order-id="b"] [data-step="-1"]');
    assert.deepEqual(await ids(),['b','w1','a','w2']);
    assert.equal(await page.evaluate(()=>saved.activePortfolioId),'a');
    const first=await l('[data-order-id="w1"] .sort-handle').boundingBox();
    const second=await l('[data-order-id="w2"] .sort-handle').boundingBox();
    await page.mouse.move(first.x+15,first.y+20);await page.mouse.down();
    await page.mouse.move(second.x+16,second.y+40,{steps:10});await page.mouse.up();
    assert.deepEqual(await ids(),['b','w2','a','w1']);
    await click('#orderPortfolios');
    await load();
    assert.equal(await l('.portfolio-tile').first().getAttribute('data-portfolio-id'),'b');
    await click('[data-portfolio-id="a"]');
    await page.waitForFunction(()=>document.querySelector('.quote-notice')?.textContent.includes('3/3'));
    const il='[data-symbol="1234567"] ',us='[data-symbol="US"] ';
    assert.equal(await l(il+'.symbol').innerText(),'מניה ישראלית');
    assert.equal(await l(il+'.security-secondary').innerText(),'1234567');
    assert.equal(await l(us+'.symbol').innerText(),'US');
    assert.equal(await l('[data-symbol="FLAT"] .change.neutral').count(),1);
    for(const theme of ['dark','light']){
      await click('#settings');await click('[data-theme-value="'+theme+'"]');await click('#closeSettings');
      await color(il+'.change',false);await color(us+'.change',true);
      await click(il.trim());
      assert.equal(await l('.stock-identity h2').innerText(),'מניה ישראלית');
      await color('.stock-price>span',false);
      await color('.row:last-child .number',false);
      await click('[data-stocktab="holdings"]');
      await color('.row .negative',false);await color('.row .positive',true);
      assert.match(await l('.row .change-pair').textContent(),/₪10.00.*25.00%/);
      await click('#backToPortfolio');await click('#changeMode');
      await click(us.trim());await click('[data-stocktab="holdings"]');
      await color('.row .positive',true);await color('.row .negative',false);
      assert.match(await l('.row .change-pair').textContent(),/-\$10.00.*-16.67%/);
      await click('#backToPortfolio');
    }
    await click('#toggleReorder');await click(il+'[data-step="1"]');
    assert.equal(await page.evaluate(()=>saved.portfolios.find(p=>p.id==='a').items[0].symbol),'US');
    assert.deepEqual(await ids(),['b','w2','a','w1']);
    await click('#toggleReorder');
    const draft='http://127.0.0.1:8765/#holding=7654321&qty=3&avg=987.65';
    for(let n=0;n<2;n++){
      await page.goto(draft);await l('.draft-banner').waitFor();
      await click('[data-portfolio-id="b"]');
      if(!n){
        await page.waitForSelector('#saveStock:enabled');
        assert.equal(await l('[name="avg"]').inputValue(),'987.65');
        assert.equal(await page.evaluate(()=>saved.portfolios[0].items.length),0);
        await click('#saveStock');
        await page.waitForFunction(()=>saved.portfolios[0].items[0]?.price===1000);
      }else{
        await page.waitForFunction(()=>document.querySelector('#stockLookupStatus')?.textContent.includes('כבר קיימת'));
        assert.ok(await l('#saveStock').isDisabled());await click('#cancel')
      }
      assert.equal(await page.evaluate(()=>saved.portfolios[0].items.length),1);
    }
    assert.equal(await page.evaluate(()=>saved.portfolios[0].items[0].qty),3);
    for(const width of [320,390,1280]){
      await page.setViewportSize({width,height:810});
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    }
    assert.deepEqual(errors,[]);
    console.log('PASS: group reorder, persistence, labels, gain colors in both themes, holding review and duplicates');
  } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
