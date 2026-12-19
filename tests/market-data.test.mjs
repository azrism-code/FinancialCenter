import test from 'node:test';
import assert from 'node:assert/strict';
import worker, { normalizeYahoo, normalizeMayaFund, parseMayaHistory, normalizeTaseSecurity, parseTaseHistory } from '../worker/src/index.js';
const chart=()=>({meta:{regularMarketPrice:92.07,regularMarketTime:Date.parse('2026-09-24T20:03:00Z')/1000,currency:'USD',exchangeTimezoneName:'America/New_York',chartPreviousClose:100.17,currentTradingPeriod:{regular:{start:Date.parse('2026-09-25T13:30:00Z')/1000,end:Date.parse('2026-09-25T20:00:00Z')/1000}}},timestamp:['2026-09-22T13:30Z','2026-09-23T13:30Z','2026-09-24T13:30Z'].map(x=>Date.parse(x)/1000),indicators:{quote:[{close:[95.87,95.82,92.05]}]}});
test('closed session uses official daily close, not extended price or range baseline',()=>{let q=normalizeYahoo('UPS',chart(),Date.parse('2026-09-25T08:00Z'));assert.equal(q.price,92.05);assert.equal(q.prevClose,95.82);assert.equal(q.sessionDate,'2026-09-24');assert.equal(q.quoteKind,'close');assert.equal(q.changePercent.toFixed(2),'-3.93');});
test('missing previous-session bar does not become a multi-day daily change',()=>{let c=chart();c.indicators.quote[0].close[1]=null;assert.equal(normalizeYahoo('UPS',c).prevClose,null);});
test('during regular market quote uses live price instead of unfinished daily candle',()=>{let c=chart();c.meta.regularMarketTime=Date.parse('2026-09-25T14:00Z')/1000;c.timestamp.push(Date.parse('2026-09-25T13:30Z')/1000);c.indicators.quote[0].close.push(91);let q=normalizeYahoo('UPS',c,Date.parse('2026-09-25T14:01Z'));assert.equal(q.price,92.07);assert.equal(q.prevClose,92.05);assert.equal(q.quoteKind,'regular');});
test('Maya mutual-fund NAV retains published date and agorot units',()=>{const q=normalizeMayaFund('5117585',{fundId:5117585,longName:'מור מחקה NASDAQ 100',redemptionPrice:881.57,ratesAsOf:'2026-12-16',yields:{dayYield:2.05}});assert.equal(q.price,881.57);assert.equal(q.sessionDate,'2026-12-16');assert.equal(q.currency,'ILA');assert.equal(q.quoteKind,'close');assert.equal(q.source,'TASE Maya');assert.ok(Math.abs(q.prevClose-863.86)<0.02);});
test('Maya history selects redemption prices, matching only requested fund',()=>{const csv="\uFEFFמס' קרן,תאריך,מחיר קניה,מחיר פדיון,דמי ניהול (%)\r\n05117585,16.12.2026,882,881.57,0.5\r\n05117585,15.12.2026,864,863.85,0.5\r\n05117586,14.12.2026,500,500,0.5\r\n";assert.deepEqual(parseMayaHistory(csv,'5117585').map(p=>[p.date,p.close]),[['2026-12-15',863.85],['2026-12-16',881.57]]);});
test('Worker serves Maya fund quote and history to the portfolio client',async()=>{
  const oldFetch=globalThis.fetch;
  const fund={fundId:5117585,longName:'מור מחקה NASDAQ 100',redemptionPrice:881.57,ratesAsOf:'2026-12-16',yields:{dayYield:2.05}};
  const csv="\uFEFFמס' קרן,תאריך,מחיר קניה,מחיר פדיון\n05117585,16.12.2026,881.57,881.57\n05117585,15.12.2026,863.85,863.85\n";
  globalThis.fetch=async(url,options)=>new Response(options?.method==='POST'?csv:JSON.stringify(fund),{headers:{'Content-Type':options?.method==='POST'?'text/csv':'application/json'}});
  try {
    const request=path=>new Request('https://relay.example/'+path,{headers:{Origin:'https://azrism-code.github.io'}});
    const market=await (await worker.fetch(request('market?provider=tase&symbols=5117585'))).json();
    assert.equal(market.quotes[0].price,881.57);assert.equal(market.quotes[0].prevClose,863.85);assert.equal(market.quotes[0].currency,'ILA');
    const history=await (await worker.fetch(request('series?provider=tase&symbol=5117585&kind=daily'))).json();
    assert.equal(history.points.length,2);assert.equal(history.points[1].date,'2026-12-16');
    const lookup=await (await worker.fetch(request('lookup?symbol=5117585'))).json();
    assert.equal(lookup.name,fund.longName);
  } finally {globalThis.fetch=oldFetch;}
});
test('TASE Camtek quote stays in agorot with its delayed trading timestamp',()=>{
  const data={Id:'01095264',Name:'קמטק',Type:' מניות',SecurityLongName:'קמטק בע״מ',LastRate:30680,BaseRate:30590,TradeDate:'18/12/2026',TradeTime:'10:51',Change:0.29,OverallTurnOverUnits:13473};
  const q=normalizeTaseSecurity('1095264',data,Date.parse('2026-12-18T09:05:00Z'));
  assert.equal(q.price,30680);assert.equal(q.prevClose,30590);assert.equal(q.currency,'ILA');assert.equal(q.quoteKind,'delayed');assert.equal(q.sessionDate,'2026-12-18');
  assert.equal(new Date(q.quoteTime).toISOString(),'2026-12-18T08:51:00.000Z');
});
test('TASE CSV history parses dated closing prices and does not confuse adjusted price with close',()=>{
  const csv=' Historical Data - End of Day CAMTEK,,,,\r\n From 18/09/2026 To 17/12/2026\r\nDate,Adjusted Closing Price,Type of Adjusted Price,Closing Price (0.01 ILS),Change (%),Opening Price,Base Price,High Price,Low Price,Volume\r\n17/12/2026,30600,Closing Price,30590,7.26,29500,28520,30950,29420,227866\r\n16/12/2026,28520,Closing Price,28520,1.64,28790,28060,29530,28400,209000\r\n';
  assert.deepEqual(parseTaseHistory(csv).map(p=>[p.date,p.close,p.volume]),[['2026-12-16',28520,209000],['2026-12-17',30590,227866]]);
});
test('Worker resolves a TASE share by security number and returns delayed quote',async()=>{
  const oldFetch=globalThis.fetch;
  globalThis.fetch=async()=>new Response(JSON.stringify({Id:'01095264',Name:'קמטק',Type:' מניות',LastRate:30680,BaseRate:30590,TradeDate:'18/12/2026',TradeTime:'10:51'}),{headers:{'Content-Type':'application/json'}});
  try{
    const request=path=>new Request('https://relay.example/'+path,{headers:{Origin:'https://azrism-code.github.io'}});
    const lookup=await (await worker.fetch(request('lookup?symbol=1095264'))).json();assert.equal(lookup.currency,'ILA');
    const market=await (await worker.fetch(request('market?provider=tase&symbols=1095264'))).json();
    assert.equal(market.quotes[0].price,30680);assert.equal(market.quotes[0].source,'TASE');assert.deepEqual(market.errors,[]);
  } finally {globalThis.fetch=oldFetch;}
});
test('FX route uses a fixed USD/ILS pair, rejects mismatched metadata and respects Origin',async()=>{
  const original=globalThis.fetch;
  const meta={symbol:'USDILS=X',currency:'ILS',regularMarketPrice:3.75,regularMarketTime:1790000000};
  globalThis.fetch=async url=>{
    assert.match(url,/\/USDILS%3DX\?/);
    return Response.json({chart:{result:[{meta}]}});
  };
  try{
    const url='https://relay.example/fx?symbol=OTHER';
    const fx=()=>worker.fetch(new Request(url,{headers:{Origin:'https://azrism-code.github.io'}}));
    assert.equal((await worker.fetch(new Request(url))).status,403);
    assert.deepEqual(await (await fx()).json(),{pair:'USDILS',rate:3.75,time:1790000000000,source:'Yahoo'});
    meta.currency='USD';assert.equal((await fx()).status,502);
  }finally{globalThis.fetch=original}
});
