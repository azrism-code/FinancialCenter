let rowObserver,
  activeDrag = null;
$('#content').addEventListener('click', (e) => {
  const button = e.target.closest('[data-currency]');
  if (!button || !remoteReady || button.dataset.currency === portfolioCurrency()) return;
  book.displayCurrency = button.dataset.currency;
  save();
  render();
  window.marketQuotes?.updateFx();
});
function render() {
  if (activeDrag && remoteReady) return;
  rowObserver?.disconnect();
  portfolioControls();
  $('#refreshMain').disabled = !remoteReady || $('#refreshMain').getAttribute('aria-busy') === 'true';
  $('#refreshMain').hidden = tab !== 'overview' && tab !== 'dashboard';
  $('#import').textContent =
    state.kind === 'watchlist'
      ? 'ייבוא לרשימת המעקב'
      : tab === 'overview'
        ? 'ייבוא CSV, תיק JSON או סימולים'
        : 'ייבוא תיק חדש מ־JSON';
  $('#add').hidden = tab !== 'overview' || !remoteReady || reorderMode;
  $('#add').disabled = $('#add').hidden;
  document.querySelectorAll('[data-tab]').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
  $('#content').innerHTML = { dashboard, overview, research, alerts }[tab]();
  if (tab === 'research' && selected) window.marketQuotes?.onResearch(selected);
  if (tab === 'overview' && !reorderMode && remoteReady && window.IntersectionObserver) {
    rowObserver = new IntersectionObserver(
      (entries) => {
        for (const e of entries)
          if (e.isIntersecting) {
            rowObserver.unobserve(e.target);
            window.marketQuotes?.onVisible(e.target.dataset.symbol);
          }
      },
      { rootMargin: '80px' },
    );
    document.querySelectorAll('.basic-line[data-symbol]').forEach((el) => rowObserver.observe(el));
  }
  $('#pick')?.addEventListener('change', (e) => {
    selected = e.target.value;
    render();
  });
  document.querySelectorAll('[data-stocktab]').forEach(
    (b) =>
      (b.onclick = () => {
        stockTab = b.dataset.stocktab;
        render();
      }),
  );
  $('#listFilter')?.addEventListener('change', (e) => {
    listFilter = e.target.value;
    render();
  });
  $('#listSort')?.addEventListener('change', (e) => {
    listSort = e.target.value;
    render();
  });
  $('#cancelDraft')?.addEventListener('click', () => {
    draft = null;
    render();
  });
  $('#orderPortfolios')?.addEventListener('click', () => {
    reorderMode = !reorderMode;
    render();
  });
  $('#toggleReorder')?.addEventListener('click', () => {
    if (!reorderMode) {
      listFilter = 'all';
      listSort = 'manual';
      filtersOpen = false;
    }
    reorderMode = !reorderMode;
    render();
  });
  $('#filterToggle')?.addEventListener('click', () => {
    filtersOpen = !filtersOpen;
    render();
  });
  $('#changeMode')?.addEventListener('click', () => {
    changeMode = changeMode === 'percent' ? 'money' : 'percent';
    localStorage.setItem('financial-change-mode', changeMode);
    render();
  });
  $('#setupQuotes')?.addEventListener('click', () => window.marketQuotes?.openSettings());
  document.querySelectorAll('[data-period]').forEach(
    (b) =>
      (b.onclick = () => {
        period = b.dataset.period;
        render();
        window.marketQuotes?.primeHistory();
      }),
  );
  $('#backToPortfolio')?.addEventListener('click', () => {
    tab = 'overview';
    render();
  });
  $('#backToDashboard')?.addEventListener('click', () => {
    stopReorder();
    tab = 'dashboard';
    render();
    window.scrollTo(0, 0);
    window.marketQuotes?.onPortfolioLoaded(KEY.slice('financial-center-firebase-'.length));
  });
  $('#alertform')?.addEventListener('submit', (e) => {
    e.preventDefault();
    let f = new FormData(e.target);
    state.alerts.push({
      symbol: f.get('symbol'),
      direction: f.get('direction'),
      target: Number(f.get('target')),
    });
    save();
    render();
  });
}
document.querySelectorAll('[data-tab]').forEach(
  (b) =>
    (b.onclick = () => {
      stopReorder();
      tab = b.dataset.tab;
      render();
      window.scrollTo(0, 0);
      if (tab === 'dashboard' && remoteReady)
        window.marketQuotes?.onPortfolioLoaded(KEY.slice('financial-center-firebase-'.length));
    }),
);
$('#content').onkeydown = (e) => {
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[data-open]')) {
    e.preventDefault();
    selected = e.target.dataset.open;
    tab = 'research';
    render();
  }
};
$('#content').onclick = (e) => {
  let b = e.target.closest('[data-portfolio-id],[data-open],[data-edit],[data-remove],[data-delalert]');
  if (!b) return;
  if (b.dataset.portfolioId) {
    selectPortfolio(b.dataset.portfolioId);
    if (draft && state.kind !== 'watchlist') {
      const pending = draft;
      draft = null;
      editor(null, pending);
    }
    return;
  }
  if (reorderMode) return;
  if (b.dataset.open) {
    selected = b.dataset.open;
    stockTab = 'summary';
    tab = 'research';
    render();
  }
  if (b.dataset.edit) editor(b.dataset.edit);
  if (b.dataset.remove && confirm(`למחוק את ${b.dataset.remove}?`)) {
    state.items = state.items.filter((x) => x.symbol !== b.dataset.remove);
    state.alerts = state.alerts.filter((x) => x.symbol !== b.dataset.remove);
    selected = null;
    save();
    render();
  }
  if (b.dataset.delalert) {
    state.alerts.splice(Number(b.dataset.delalert), 1);
    save();
    render();
  }
};
render();
window.loadPortfolio = (user, portfolio) => {
  KEY = 'financial-center-firebase-' + user.uid;
  book = normalizeBook(portfolio);
  let restoreLocal = false;
  try {
    const cache = JSON.parse(localStorage.getItem(KEY) || 'null');
    restoreLocal = !!(
      cache?.portfolios?.length &&
      (localStorage.getItem(KEY + '-pending') ||
        (portfolio?.portfolios?.length === 1 &&
          cache.portfolios.length === 1 &&
          cache.portfolios[0].id !== portfolio.portfolios[0].id))
    );
    if (restoreLocal) book = normalizeBook(cache);
    theme = book.theme === 'dark' ? 'dark' : 'light';
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('financial-center-theme', theme);
    for (const section of book.portfolios) {
      const prior = cache?.portfolios?.find((x) => x.id === section.id);
      for (const item of section.items) {
        const saved = prior?.items?.find((x) => x.symbol === item.symbol);
        if (saved) {
          for (const prefix of ['history', 'intraday'])
            if (['Yahoo', 'Tiingo', 'TASE', 'TASE Maya'].includes(saved[prefix + 'Source']))
              for (const key of Object.keys(saved).filter((k) => k.startsWith(prefix))) item[key] = saved[key];
        }
      }
    }
  } catch {}
  let seeded = false;
  if (!book.portfolios.some((x) => x.familyInitialized)) {
    seeded = ensureFamilyPortfolios();
    book.portfolios[0].familyInitialized = true;
  }
  state = currentPortfolio();
  tab = 'dashboard';
  remoteReady = true;
  $('#add').disabled = false;
  $('#import').disabled = false;
  $('#quotes').disabled = false;
  $('#refreshQuotes').disabled = false;
  $('#signin').hidden = true;
  $('#signout').hidden = false;
  localStorage.setItem(KEY, JSON.stringify(book));
  $('#sync').textContent = 'מסונכרן';
  render();
  if (restoreLocal || seeded || !Array.isArray(portfolio?.portfolios)) save();
  window.marketQuotes?.onPortfolioLoaded(user.uid);
};
window.unloadPortfolio = () => {
  if (remoteReady) draft = null;
  stopReorder();
  close();
  hideSettings();
  tab = 'dashboard';
  remoteReady = false;
  KEY = '';
  book = { portfolios: [], activePortfolioId: '' };
  state = { items: [], alerts: [] };
  $('#add').disabled = true;
  $('#import').disabled = true;
  $('#quotes').disabled = true;
  $('#refreshQuotes').disabled = true;
  window.marketQuotes?.onSignOut();
  $('#signin').hidden = false;
  $('#signout').hidden = true;
  $('#sync').textContent = 'יש להתחבר';
  render();
};
