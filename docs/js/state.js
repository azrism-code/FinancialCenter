const $ = (s) => document.querySelector(s);
let KEY = '';
let theme = document.documentElement.dataset.theme || 'light';
let remoteReady = false;
let book = { portfolios: [], activePortfolioId: '' };
let state = { items: [], alerts: [] };
let listFilter = 'all',
  listSort = 'manual',
  reorderMode = false,
  filtersOpen = false,
  changeMode = localStorage.getItem('financial-change-mode') === 'money' ? 'money' : 'percent',
  period = 'day';
$('#add').disabled = true;
$('#import').disabled = true;
if (!Array.isArray(state.items)) state.items = [];
if (!Array.isArray(state.alerts)) state.alerts = [];
let tab = 'dashboard',
  selected = null,
  stockTab = 'summary';
let quoteStatus = '';
const esc = (s) =>
    String(s ?? '').replace(
      /[&<>"']/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
    ),
  fmt = (n, d = 2) =>
    Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: d }),
  save = () => {
    localStorage.setItem(KEY, JSON.stringify(book));
    if (remoteReady) {
      const revision = String(Date.now()) + '-' + Math.random();
      localStorage.setItem(KEY + '-pending', revision);
      document.getElementById('sync').textContent = 'שומר...';
      window.portfolioStore
        .save(book)
        .then(() => {
          if (localStorage.getItem(KEY + '-pending') === revision) {
            localStorage.removeItem(KEY + '-pending');
            document.getElementById('sync').textContent = 'מסונכרן';
          }
        })
        .catch((e) => {
          document.getElementById('sync').textContent =
            'השמירה בענן נכשלה · נשמר במכשיר' + (e?.code ? ' (' + e.code + ')' : '');
        });
    }
  },
  holding = (x) => Number(x.qty) > 0,
  stock = () => state.items.find((x) => x.symbol === selected),
  money = (v, c = 'USD', digits = 2) =>
    new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: c,
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    }).format(v || 0);

function price(x) {
  return Number(x.price) || 0;
}
function value(x) {
  return price(x) * (Number(x.qty) || 0);
}
function makePortfolio(name, items = [], alerts = [], kind = 'investment', role = '') {
  return { id: crypto.randomUUID(), name, kind, role, items, alerts };
}
function normalizeBook(data) {
  if (Array.isArray(data?.portfolios) && data.portfolios.length) {
    let portfolios = data.portfolios
      .filter((x) => x && Array.isArray(x.items))
      .map((x) => ({ ...x, alerts: Array.isArray(x.alerts) ? x.alerts : [] }));
    if (portfolios.length)
      return {
        displayCurrency: (data.displayCurrency || portfolios[0].displayCurrency) === 'USD' ? 'USD' : 'ILS',
        theme: data.theme || data.portfolios?.[0]?.theme || theme,
        marketProvider: data.marketProvider || data.portfolios?.[0]?.marketProvider || 'auto',
        portfolios,
        activePortfolioId: portfolios.some((x) => x.id === data.activePortfolioId)
          ? data.activePortfolioId
          : portfolios[0].id,
      };
  }
  let first = makePortfolio(
    'התיק שלי',
    Array.isArray(data?.items) ? data.items : [],
    Array.isArray(data?.alerts) ? data.alerts : [],
  );
  return {
    displayCurrency: 'ILS',
    theme: data?.theme || theme,
    marketProvider: data?.marketProvider || 'auto',
    portfolios: [first],
    activePortfolioId: first.id,
  };
}
function ensureFamilyPortfolios() {
  let changed = false;
  const definitions = [
    ['mine', 'התיק שלי', 'investment'],
    ['mother', 'התיק של אמא', 'investment'],
    ['daughter', 'התיק של הבת', 'investment'],
    ['watch-us', 'מעקב ארה״ב', 'watchlist'],
    ['watch-il', 'מעקב ישראל', 'watchlist'],
  ];
  for (const [role, name, kind] of definitions) {
    let match = book.portfolios.find((x) => x.role === role);
    if (!match) {
      const names =
        role === 'mine'
          ? /^(התיק שלי|שלי|my portfolio)$/i
          : role === 'mother'
            ? /אמא|אמי|mother/i
            : role === 'daughter'
              ? /הבת|הבת שלי|daughter/i
              : role === 'watch-us'
                ? /מעקב.*(ארה|אמריק|us|usa)/i
                : /מעקב.*(ישראל|תל אביב|ת״א|tase)/i;
      match = book.portfolios.find((x) => !x.role && names.test(x.name || ''));
      if (!match && role === 'mine')
        match =
          book.portfolios.find((x) => x.id === book.activePortfolioId && x.items.length && !x.role) ||
          book.portfolios.find((x) => !x.role && x.kind !== 'watchlist' && x.items.length) ||
          book.portfolios.find((x) => !x.role && x.kind !== 'watchlist');
      if (match) {
        match.role = role;
        changed = true;
      } else {
        match = makePortfolio(name, [], [], kind, role);
        book.portfolios.push(match);
        changed = true;
      }
    }
    if (match.kind !== kind) {
      match.kind = kind;
      changed = true;
    }
  }
  return changed;
}
function currentPortfolio() {
  return book.portfolios.find((x) => x.id === book.activePortfolioId) || book.portfolios[0];
}
function selectPortfolio(id) {
  const next = book.portfolios.find((x) => x.id === id);
  if (!next) return;
  stopReorder();
  quoteStatus = '';
  book.activePortfolioId = id;
  state = next;
  selected = null;
  listFilter = 'all';
  reorderMode = false;
  filtersOpen = false;
  tab = 'overview';
  save();
  render();
  window.scrollTo(0, 0);
  window.marketQuotes?.onPortfolioLoaded?.(KEY.slice('financial-center-firebase-'.length));
}
function portfolioControls() {
  document
    .querySelectorAll('[data-theme-value]')
    .forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.themeValue === theme)));
  const picker = $('#portfolioPicker');
  picker.innerHTML = book.portfolios
    .map(
      (x) =>
        `<option value="${esc(x.id)}" ${x.id === book.activePortfolioId ? 'selected' : ''}>${esc(x.name)}</option>`,
    )
    .join('');
  picker.disabled = !remoteReady;
  $('#newPortfolio').disabled = !remoteReady;
  $('#managePortfolio').disabled = !remoteReady;
  $('#exportLabel').textContent = remoteReady ? 'ייצוא · ' + state.name : '';
  $('#exportCsv').disabled = $('#exportJson').disabled = !remoteReady || !state.items.length;
}
function close() {
  $('#modal').innerHTML = '';
}
