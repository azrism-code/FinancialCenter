function alerts() {
  return /* HTML */ `<div class="grid">
    <section class="card half">
      <h2>התראות מחיר אישיות</h2>
      <form id="alertform" class="form">
        <div>
          <label>מניה</label
          ><select name="symbol" required>
            ${state.items.map((x) => `<option value="${esc(x.symbol)}">${marketEmoji(x)}${esc(x.listingAlias || x.symbol)}</option>`).join('')}
          </select>
        </div>
        <div>
          <label>כיוון</label
          ><select name="direction">
            <option value="above">מעל</option>
            <option value="below">מתחת</option>
          </select>
        </div>
        <div>
          <label>מחיר יעד ($)</label><input name="target" type="number" step="0.01" min="0.01" required />
        </div>
        <button class="btn primary" ${state.items.length ? '' : 'disabled'}>הוסף התראה</button>
      </form>
      <p class="note">התראות אלה נבדקות כרגע רק כאשר מזינים מחיר באפליקציה. אין Push או בדיקות ברקע.</p>
      ${state.alerts.map((a, i) => `<div class="row"><span dir="ltr">${marketFlag(state.items.find((x) => x.symbol === a.symbol) || a)}${esc(a.symbol)} ${a.direction === 'above' ? '≥' : '≤'} ${money(a.target)}</span><button class="btn" data-delalert="${i}">הסר</button></div>`).join('')}
    </section>
    <section class="card half">
      <h2>התראות אירועים וסוף יום</h2>
      <div class="empty">
        חיבור חדשות, דוחות, דירוגי אנליסטים ומחירים רציפים נמצא בשלב הבא. כאן יופיעו אירועים מאומתים עם מקור
        ושעת פרסום.
      </div>
    </section>
  </div>`;
}
