const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const io=vm.createContext({});
for(const script of ['valuation','js/listings','portfolio-io'])vm.runInContext(fs.readFileSync('docs/'+script+'.js','utf8'),io);
const p={name:'תיק, "בדיקה"',kind:'investment',openedOn:'2024-01-01',items:[
  {symbol:'1234567',name:'שם, "בעברית"',qty:3.5,avg:1215.125,price:1295.37,currency:'ILA',priceDate:'2025-01-07',purchaseDate:'2024-02-03'},
  {symbol:'US',name:'=2+2',price:103.125,currency:'USD',...io.purchaseSummary([{qty:2,avg:90,purchaseDate:'2024-11-03'},{qty:1,avg:105,purchaseDate:'2025-01-01'}])},
  {symbol:'OTHER',qty:0,price:5,history:[4,5],historySource:'Yahoo',intraday:[1],quoteTime:123}
],alerts:[{symbol:'US',direction:'above',target:110}]};
test('Hebrew CSV stores unrounded amounts, native units, dates and lot breakdown',()=>{
  const output=io.portfolioCsv(p),rows=io.csvRows(output.slice(1));
  assert.equal(output.charCodeAt(0),0xfeff);
  assert.equal(rows[1][2],'1234567');assert.equal(rows[2][1],"'=2+2");
  assert.equal(Number(rows[1][10]),3.5*1295.37/100);assert.equal(rows[1][11],'ILS');
  assert.equal(Number(rows[2][12]),24.375);assert.equal(rows[3][12],'');
  const result=io.parsePortfolioCsv(output);
  assert.equal(result.openedOn,p.openedOn);
  for(const [i,item] of p.items.slice(0,2).entries()){
    for(const key of ['symbol','name','avg','qty','price','currency','purchaseDate'])assert.equal(result.items[i][key],item[key]);
  }
  assert.equal(result.items[1].lots[1].purchaseDate,'2025-01-01');
  assert.equal(result.items[0].priceDate,'2025-01-07');
});
test('JSON exports portfolio data without cached market data, retains legacy snapshot compatibility',()=>{
  const json=JSON.stringify(io.portfolioSnapshot(p));
  assert.doesNotMatch(json,/intraday|quoteTime|Yahoo/);
  const result=io.parsePortfolioJson(json);
  assert.equal(result.alerts[0].target,110);assert.equal(result.openedOn,p.openedOn);
  assert.equal(result.items[1].lots.length,2);assert.equal(result.items[1].avg,95);
  const old=io.parsePortfolioJson(JSON.stringify({format:'financial-center-portfolio',version:1,asOf:'2025-09-01',items:[{symbol:'XYZ',qty:1,price:20,avg:10}]}));
  assert.equal(old.items[0].purchaseDate,'');assert.equal(old.openedOn,'');
  assert.equal(old.items[0].priceDate,'2025-09-01');
});
test('Trade Date is separate from Date, sales do not create purchases',()=>{
  const parsed=io.parsePortfolioCsv('Symbol,Quantity,Purchase Price,Current Price,Date,Trade Date,Transaction Type\nABC,1,15,23,2025-08-01,20250215,BUY\nABC,3,19,23,2025-08-01,22/04/2025,BUY\nABC,2,50,23,2025-08-01,20250730,SELL');
  const x=parsed.items[0];
  assert.equal(x.qty,2);assert.equal(x.avg,18);assert.equal(x.purchaseDate,'');
  assert.equal(x.priceDate,'2025-08-01');assert.equal(x.lots.length,0);
  assert.throws(()=>io.parsePortfolioCsv('Symbol,Purchase Date\nUS,31/02/2025'));
  assert.throws(()=>io.readDay('2999-01-01'));
  const heb=io.parsePortfolioCsv('סימול,תאריך קנייה,תאריך פתיחת תיק\nABC,12/03/2025,02/01/2025');
  assert.equal(heb.openedOn,'2025-01-02');assert.equal(heb.items[0].purchaseDate,'2025-03-12');
});
test('CSV merge retains live prices and existing dates, rescales all lots for agorot',()=>{
  const local={openedOn:'2024-01-01',items:[{symbol:'1234567',currency:'ILA',price:1050,quoteTime:5,purchaseDate:'2024-03-01'}]};
  io.mergePortfolioCsv(local,io.parsePortfolioCsv('Symbol,Date,Current Price\n1234567,2025-01-01,15'),assert.fail);
  const x=local.items[0];
  assert.equal(x.price,1050);assert.equal(x.purchaseDate,'2024-03-01');assert.equal(local.openedOn,'2024-01-01');
  io.mergePortfolioCsv(local,io.parsePortfolioCsv('Symbol,Currency,Quantity,Average Cost,Purchase Date\n1234567,ILS,1,12,20/02/2025\n1234567,ILS,1,10,20/01/2025'),assert.fail);
  assert.equal(x.avg,1100);assert.equal(x.lots[0].avg,1200);assert.equal(x.purchaseDate,'2025-01-20');
});
