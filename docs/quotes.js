// Provider preference syncs with the account; private API tokens stay on this device.
(() => {
  let uid='', generation=0, running=null, refreshed=0;
  const pending=new Set(), failures=new Map(), controllers=new Set();
  const labels={auto:'אוטומטי',yahoo:'Yahoo',tiingo:'Tiingo',tase:'בורסת ת״א · מניות וקרנות'};
  const errors={missing_token:'חסר טוקן Tiingo במכשיר הזה',invalid_token:'טוקן Tiingo אינו תקף',rate_limit:'מכסת הבקשות הושגה; נסה מאוחר יותר',access_denied:'הספק דחה את החיבור',unsupported_symbol:'הסימול אינו נתמך בספק',intraday_unavailable:'גרף תוך יומי אינו זמין בספק זה',missing_quote:'לא התקבל שער',invalid_response:'התקבלה תשובה לא תקינה',unavailable:'אין חיבור לספק',upstream_error:'שגיאה אצל ספק הנתונים'};
  const storage=name=>`financial-center-tiingo-${name}-${uid}`;
  const token=()=>localStorage.getItem(storage('token')) || '';
  const relay=()=>localStorage.getItem(storage('relay')) || 'https://financial-center-quotes.azrism.workers.dev/';
  const preference=()=>['auto','yahoo','tiingo','tase'].includes(book.marketProvider)?book.marketProvider:'auto';
  const isIsraeli=symbol=>/^\d{6,8}$/.test(symbol);
  const marketId=item=>['ILS','ILA'].includes(item.currency)&&isIsraeli(String(item.sourceSecurityNumber||''))?String(item.sourceSecurityNumber):item.symbol;
  const localItem=item=>isIsraeli(marketId(item));
  const message=code=>errors[code] || 'לא ניתן לעדכן נתונים';
  const status=text=>{quoteStatus=text;render();};
  const refreshStamp=()=>new Date().toLocaleString('he-IL',{day:'numeric',month:'numeric',hour:'2-digit',minute:'2-digit'});
  const current=(g,portfolio)=>g===generation&&remoteReady&&state===portfolio;
  const validPrice=x=>typeof x==='number'&&Number.isFinite(x)&&x>0;
  async function query(route,parameters,provider) {
    if(provider==='tiingo'&&!token())throw Object.assign(Error(errors.missing_token),{code:'missing_token'});
    const url=new URL(route,relay());Object.entries({...parameters,provider}).forEach(([k,v])=>url.searchParams.set(k,v));
    const controller=new AbortController();controllers.add(controller);const timer=setTimeout(()=>controller.abort(),45000);
    try {
      const response=await fetch(url,{headers:provider==='tiingo'?{'X-Tiingo-Token':token()}:{},cache:'no-store',signal:controller.signal});
      let body;try{body=await response.json();}catch{throw Object.assign(Error(errors.invalid_response),{code:'invalid_response'});}
      if(!response.ok)throw Object.assign(Error(message(body.error)),{code:body.error||'unavailable'});
      return body;
    } finally{clearTimeout(timer);controllers.delete(controller);}
  }
  let fxPending = null;
  const fxKey = 'financial-center-usdils';
  try {
    const cached = JSON.parse(localStorage.getItem(fxKey));
    if (valuation.validFx(cached)) exchange = {...cached, cached:true};
  } catch {}
  async function updateFx(force=false) {
    if (!remoteReady || !uid || fxPending === generation) return;
    if (!force && valuation.validFx(exchange) && !exchange.cached && Date.now()-exchange.fetched<300000) return;
    const g = generation;
    fxPending = g;
    exchangeLoading = true;
    try {
      const result = await query('fx', {}, 'yahoo');
      if (g !== generation) return;
      if (!valuation.validFx(result) || (valuation.validFx(exchange) && result.time < exchange.time)) throw Error();
      exchange = {...result, fetched:Date.now()};
      try { localStorage.setItem(fxKey, JSON.stringify(exchange)); } catch {}
    } catch {
      if (g === generation) exchange = valuation.validFx(exchange) ? {...exchange, cached:true} : null;
    } finally {
      if (g === generation) {fxPending=null;exchangeLoading=false;render();}
    }
  }
  async function market(symbols,chosen=preference()) {
    if(chosen==='auto' && symbols.some(isIsraeli)){
      const local=symbols.filter(isIsraeli),other=symbols.filter(s=>!isIsraeli(s));
      const results=await Promise.all([query('market',{symbols:local.join(',')},'tase').catch(e=>({quotes:[],errors:local.map(symbol=>({symbol,code:e.code||'unavailable'}))})),other.length?market(other,'auto'):Promise.resolve({quotes:[],errors:[]})]);
      return {quotes:results.flatMap(r=>r.quotes||[]),errors:results.flatMap(r=>r.errors||[])};
    }
    const first=chosen==='auto'?'yahoo':chosen;
    let data;try{data=await query('market',{symbols:symbols.join(',')},first);}catch(e){data={quotes:[],errors:symbols.map(symbol=>({symbol,code:e.code||'unavailable'}))};}
    if(chosen==='auto'&&token()&&data.errors?.length) {
      const failed=data.errors.map(e=>e.symbol);let backup;
      try{backup=await query('market',{symbols:failed.join(',')},'tiingo');}catch(e){backup={quotes:[],errors:failed.map(symbol=>({symbol,code:e.code||'unavailable'}))};}
      data.quotes.push(...backup.quotes.map(q=>({...q,fallback:true})));data.errors=backup.errors;
    }
    return data;
  }
  function applyQuote(item,q) {
    if(!validPrice(q.price)||!Number.isFinite(q.quoteTime)||q.quoteTime>Date.now()+300000||Date.now()-q.quoteTime>7*86400000)return false;
    // Allow a different provider's official close for the same session, even if its timestamp differs.
    if(item.quoteSessionDate&&q.sessionDate<item.quoteSessionDate)return false;
    if(item.quoteSource===q.source&&item.quoteKind===q.quoteKind&&q.quoteTime<Number(item.quoteTime))return false;
    // A shekel-denominated snapshot can receive TASE quotes in agorot.
    if (item.currency && q.currency && item.currency !== q.currency) {
      if (![item.currency,q.currency].every(c=>['ILA','ILS'].includes(c))) return false;
      const scale = q.currency === 'ILA' ? 100 : .01;
      if (item.avg) item.avg *= scale;
      for (const lot of item.lots || []) lot.avg *= scale;
      if (item.historySource==='manual') item.history = (item.history||[]).map(v=>v*scale);
    }
    item.price=q.price;item.quoteTime=q.quoteTime;item.quoteFetched=Date.now();item.quoteSource=q.source;item.quoteKind=q.quoteKind;item.quoteSessionDate=q.sessionDate;item.quoteFallback=!!q.fallback;item.quoteError='';
    item.currency=q.currency||valuation.unit(item);item.exchangeTimezone=q.timezone||'America/New_York';
    if(q.name&&!(localItem(item)&&item.name&&item.name!==item.symbol))item.name=q.name;
    item.prevClose=validPrice(q.prevClose)?q.prevClose:null;item.dayChange=validPrice(q.prevClose)?(q.price/q.prevClose-1)*100:null;
    for(const key of ['open','high','low','volume'])item['market'+key[0].toUpperCase()+key.slice(1)]=Number.isFinite(q[key])?q[key]:null;
    return true;
  }
  async function refresh(force=false) {
    if(!remoteReady||!uid||running===generation||(!force&&Date.now()-refreshed<300000))return;
    updateFx(force);
    const g=generation,portfolio=state,items=[...portfolio.items],selectedProvider=preference();running=g;
    let updated=0,fallback=0;
    status(`מעדכן שערים · ${labels[selectedProvider]}…`);
    try {
      for(let i=0;i<items.length;i+=8) {
        if(!current(g,portfolio))return;
        const batch=items.slice(i,i+8),result=await market(batch.map(marketId),selectedProvider);
        if(!current(g,portfolio))return;
        const bySymbol=new Map(result.quotes.map(q=>[q.symbol,q]));
        for(const item of batch){if(!portfolio.items.includes(item))continue;const q=bySymbol.get(marketId(item));if(q&&applyQuote(item,q)){updated++;if(q.fallback)fallback++;}else{const code=result.errors.find(e=>e.symbol===marketId(item))?.code||'missing_quote';item.quoteError=message(code);}}
        render();
        // Stop repeated requests when an explicit provider rejects every request for authentication or quota.
        if(selectedProvider!=='auto'&&!result.quotes.length&&result.errors.some(e=>['invalid_token','missing_token','rate_limit','access_denied'].includes(e.code))) {
          const code=result.errors[0].code;for(const item of items.slice(i+8)){item.quoteError=message(code);}break;
        }
      }
      refreshed=Date.now();if(updated)save();
      status(items.length?`${updated}/${items.length} שערים עודכנו · ${refreshStamp()}${fallback?` · ${fallback} מספק הגיבוי`:''}`:'הוסף ניירות לתיק');
      if(updated)primeHistory();
    } catch(e){if(current(g,portfolio))status(e.message||errors.unavailable);}
    finally{if(running===g)running=null;}
  }
  async function refreshDashboard(force=false) {
    if(!remoteReady||!uid||running===generation||(!force&&Date.now()-refreshed<300000))return;
    updateFx(force);
    const g=generation,portfolios=[...book.portfolios],entries=portfolios.flatMap(portfolio=>portfolio.items.map(item=>({portfolio,item}))),symbols=[...new Set(entries.map(({item})=>marketId(item)))],selectedProvider=preference();running=g;
    let updated=0;
    status(`מעדכן שערים בכל התיקים · ${labels[selectedProvider]}…`);
    try{
      for(let i=0;i<symbols.length;i+=8){
        if(g!==generation||!remoteReady)return;
        const batch=symbols.slice(i,i+8),result=await market(batch,selectedProvider);
        if(g!==generation||!remoteReady)return;
        const quotes=new Map((result.quotes||[]).map(q=>[q.symbol,q]));
        for(const {portfolio,item} of entries){
          if(!batch.includes(marketId(item))||!book.portfolios.includes(portfolio)||!portfolio.items.includes(item))continue;
          const q=quotes.get(marketId(item));
          if(q&&applyQuote(item,q))updated++;
          else {const code=result.errors?.find(e=>e.symbol===marketId(item))?.code||'missing_quote';item.quoteError=message(code);}
        }
        render();
        if(selectedProvider!=='auto'&&!result.quotes?.length&&result.errors?.some(e=>['invalid_token','missing_token','rate_limit','access_denied'].includes(e.code))){
          const remaining=new Set(symbols.slice(i+8));
          for(const {item} of entries)if(remaining.has(marketId(item))){item.quoteError=message(result.errors[0].code);}
          break;
        }
      }
      refreshed=Date.now();if(updated)save();
      status(`${updated}/${entries.length} שערים עודכנו · ${refreshStamp()}`);
    }catch(e){if(g===generation)status(e.message||errors.unavailable)}
    finally{if(running===g)running=null}
  }
  let activeSeries=0;const queue=[];
  async function limited(work) {if(activeSeries>=3)await new Promise(resolve=>queue.push(resolve));activeSeries++;try{return await work();}finally{activeSeries--;queue.shift()?.();}}
  async function history(symbol,kind='daily',quiet=true) {
    const item=state.items.find(x=>x.symbol===symbol);if(!item||!remoteReady||!uid)return;
    const g=generation,portfolio=state,pref=preference(),source=pref==='auto'?(localItem(item)?'tase':item.quoteSource==='Tiingo'&&item.quoteFallback?'tiingo':'yahoo'):pref;
    if(source==='tase'&&kind==='intraday')return;
    const key=[g,symbol,kind,source].join(':'),field=kind==='daily'?'history':'intraday';
    if(pending.has(key)||Date.now()-(failures.get(key)||0)<300000)return;
    const sameProvider=pref==='auto'||(pref==='tase'?['TASE','TASE Maya'].includes(item[field+'Source']):item[field+'Source']===labels[pref]);
    const ttl=kind==='daily'&&item.quoteKind==='close'?6*3600000:300000;
    if(sameProvider&&item[field+'Fetched']&&Date.now()-item[field+'Fetched']<ttl&&(kind==='daily'?item.historyRequestedSessionDate:item.intradaySessionDate)===item.quoteSessionDate&&(kind!=='daily'||item.historyQuoteKind===item.quoteKind))return;
    pending.add(key);
    try {
      const result=await limited(async()=>{if(!current(g,portfolio))return null;return query('series',{symbol:marketId(item),kind},source);});
      if(!result||!current(g,portfolio)||!portfolio.items.includes(item))return;
      const points=(result.points||[]).filter(p=>validPrice(p.close));if(points.length<2)throw Error('אין מספיק נקודות לגרף');
      if(kind==='daily') {
        item.history=points.map(p=>p.close);item.historyDates=points.map(p=>p.date);item.historyHigh=points.map(p=>p.high);item.historyLow=points.map(p=>p.low);item.historyVolume=points.map(p=>p.volume);item.historySessionDate=points.at(-1).date;item.historyQuoteKind=item.quoteKind;item.historyRequestedSessionDate=item.quoteSessionDate;
      } else {
        item.intraday=points.map(p=>({value:p.close,time:p.time,date:new Date(p.time*1000).toLocaleTimeString('he-IL',{timeZone:result.timezone||'America/New_York',hour:'2-digit',minute:'2-digit',hourCycle:'h23'})}));item.intradaySessionDate=result.sessionDate;item.extended=result.extended||null;
      }
      item[field+'Source']=result.source;item[field+'Fetched']=Date.now();item[field+'Error']='';item.exchangeTimezone=result.timezone||item.exchangeTimezone;save();render();
    }catch(e){failures.set(key,Date.now());if(current(g,portfolio)){item[field+'Error']=e.message||errors.unavailable;if(!quiet)status(item[field+'Error']);}}
    finally{pending.delete(key);}
  }
  async function primeHistory(){const g=generation,portfolio=state;for(const item of [...portfolio.items].filter(x=>Number(x.qty)>0)){if(!current(g,portfolio))break;if(!localItem(item))await history(item.symbol,'intraday');if(period!=='day'||localItem(item))await history(item.symbol,'daily');}if(current(g,portfolio))render();}
  function reset(){generation++;exchangeLoading=false;fxPending=null;running=null;refreshed=0;failures.clear();for(const c of controllers)c.abort();}
  function clearQuote(item) {for(const k of ['quoteTime','quoteFetched','quoteSource','quoteKind','quoteSessionDate','quoteFallback','prevClose','dayChange','marketOpen','marketHigh','marketLow','marketVolume','extended'])delete item[k];item.quoteError='';}
  async function diagnose() {
    const output=document.getElementById('quoteTestResult');if(!output)return;output.textContent='בודק את UPS מול שני הספקים…';
    const rows=[];
    for(const provider of ['yahoo','tiingo']){
      const line=document.createElement('div');
      try{
        const r=await market(['UPS'],provider),q=r.quotes[0];
        if(q){
          line.textContent=`${labels[provider]}: ${fmt(q.price)} · `;
          const change=document.createElement('bdi'),m=metric(q.price,q.prevClose);
          change.className=metricClass(m);change.dir='ltr';
          change.textContent=m?fmt(m.pct)+'%':'ללא סגירה קודמת';
          line.append(change,` · ${q.sessionDate} · ${q.quoteKind==='close'?'סגירה':'במהלך המסחר'}`)
        }else line.textContent=`${labels[provider]}: ${message(r.errors[0]?.code)}`
      }catch(e){line.textContent=`${labels[provider]}: ${e.message}`}
      rows.push(line)
    }
    if(output.isConnected)output.replaceChildren(...rows);
  }
  window.marketQuotes={
    updateFx,onPortfolioLoaded(newUid){reset();uid=newUid;if(tab==='dashboard')refreshDashboard();else refresh();},onSignOut(){reset();uid='';quoteStatus='';},refreshNow(){return tab==='dashboard'?refreshDashboard(true):refresh(true);},refreshDashboard,lookup(parameters){return query('lookup',parameters,'yahoo');},primeHistory,
    onResearch(symbol){history(symbol,'daily');const item=state.items.find(x=>x.symbol===symbol);if(item&&!localItem(item))history(symbol,'intraday');},onVisible(symbol){const item=state.items.find(x=>x.symbol===symbol);if(item)history(symbol,localItem(item)?'daily':'intraday');},clearQuote,
    openSettings(){
      if(!uid)return;const configured=!!token();
      document.getElementById('modal').innerHTML=`<div class="dialog"><div role="dialog" aria-modal="true" aria-label="ספק נתוני שוק"><h2>שערים וגרפים</h2><form id="quotekeyform"><label for="marketProvider">ספק נתונים</label><select id="marketProvider">${Object.entries(labels).map(([key,label])=>`<option value="${key}" ${key===preference()?'selected':''}>${label}</option>`).join('')}</select><p class="note">אוטומטי: מניות וקרנות סל ישראליות לפי מספר נייר מאתר הבורסה; קרנות נאמנות ממאיה; ניירות אחרים מ־Yahoo עם גיבוי Tiingo אם הוגדר טוקן. שערי מניות באתר הבורסה מושהים, ושערי קרנות נאמנות מתפרסמים פעם ביום.</p><label for="quotekey">טוקן Tiingo · רשות</label><input id="quotekey" type="password" autocomplete="off" placeholder="${configured?'טוקן שמור במכשיר · הזן חדש להחלפה':'נדרש רק לשימוש ב־Tiingo'}"><p class="note">הטוקן נשמר במכשיר הזה. <a href="https://api.tiingo.com/account/api/token" target="_blank" rel="noopener noreferrer">עמוד הטוקן</a> · Tiingo בחינם מגביל בקשות; עדכון סגירות והיסטוריה לכל הרשימה עשוי לדרוש כמה סבבים.</p><details><summary>הגדרות חיבור מתקדמות</summary><label>כתובת המתווך</label><input id="relay" type="url" required value="${esc(relay())}"></details><div id="quoteTestResult" class="note" style="white-space:pre-line" role="status"></div><div class="actions"><button type="button" class="btn" id="closequotes">סגור</button><button type="button" class="btn" id="testquotes">בדיקת חיבור והשוואה</button>${configured?'<button type="button" class="btn" id="clearquotes">מחק טוקן</button>':''}<button class="btn primary">שמור ורענן</button></div></form></div></div>`;
      document.getElementById('closequotes').onclick=close;
      document.getElementById('testquotes').onclick=()=>{const key=document.getElementById('quotekey').value.trim();if(key){if(!/^[A-Za-z0-9_-]{20,100}$/.test(key)){document.getElementById('quoteTestResult').textContent='טוקן לא תקין';return;}localStorage.setItem(storage('token'),key);}diagnose();};
      document.getElementById('clearquotes')?.addEventListener('click',()=>{localStorage.removeItem(storage('token'));this.openSettings();});
      document.getElementById('quotekeyform').onsubmit=e=>{e.preventDefault();let address;try{address=new URL(document.getElementById('relay').value);}catch{alert('כתובת מתווך אינה תקינה');return;}const key=document.getElementById('quotekey').value.trim(),chosen=document.getElementById('marketProvider').value;
        if(address.protocol!=='https:'){alert('יש להזין כתובת HTTPS');return;}if(key&&!/^[A-Za-z0-9_-]{20,100}$/.test(key)){alert('טוקן לא תקין');return;}if(key)localStorage.setItem(storage('token'),key);if(chosen==='tiingo'&&!token()){alert('יש להזין טוקן Tiingo');return;}
        localStorage.setItem(storage('relay'),address.origin+'/');book.marketProvider=chosen;save();reset();close();this.refreshNow();
      };
    }
  };
})();
