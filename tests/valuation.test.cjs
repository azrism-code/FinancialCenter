const test=require('node:test');
const assert=require('node:assert/strict');
const {summary,validFx}=require('node:vm').runInThisContext(require('node:fs').readFileSync('docs/valuation.js','utf8')+';valuation');
const us={symbol:'SAMPLE',currency:'USD',qty:2,price:100,avg:80};
const il={symbol:'1095264',currency:'ILA',qty:10,price:2000,avg:1500};
const mixed={items:[us,il,{qty:0,price:900}]};
test('mixed holdings convert cost and value in one currency, ignoring unheld symbols',()=>{
  const ils=summary(mixed,'ILS',4),usd=summary(mixed,'USD',4);
  assert.deepEqual(ils,{amount:1000,cost:790,count:2,reason:''});
  assert.deepEqual(usd,{amount:250,cost:197.5,count:2,reason:''});
  assert.equal(ils.amount/ils.cost,usd.amount/usd.cost);
  assert.equal(il.avg,1500);
});
test('Israeli quotes in agorot and shekels are counted once without FX',()=>{
  assert.equal(summary({items:[il,{...il,currency:'ILS',avg:15,price:20} ]},'ILS',null).amount,400);
  assert.equal(summary({items:[{...il,currency:undefined}]},'ILS',null).amount,200);
  assert.equal(summary({items:[us]},'USD',null).amount,200);
});
test('missing prices, conversion rates or costs cannot yield invented returns',()=>{
  for(const rate of [0,null,undefined,NaN,Infinity])assert.equal(summary(mixed,'ILS',rate).amount,null);
  assert.equal(summary({items:[us,{...il,price:0}]},'USD',4).amount,null);
  const unknown=summary({items:[us,{...il,avg:0}]},'USD',4);
  assert.equal(unknown.amount,250);assert.equal(unknown.cost,null);
  assert.equal(summary({...mixed,kind:'watchlist'},'USD',4).amount,null);
  assert.equal(summary({items:[{...il,currency:'EUR'}]},'USD',4).reason,'currency');
});
test('FX rejects wrong pair, non-positive, stale and future rates',()=>{
  const fx={pair:'USDILS',rate:3.9,time:Date.now()};
  assert.ok(validFx(fx));
  for(const bad of [{pair:'ILSUSD'},{rate:-1},{time:0},{time:Date.now()+1000000}])assert.ok(!validFx({...fx,...bad}));
});
