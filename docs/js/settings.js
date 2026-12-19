$('#showExtended').checked = localStorage.getItem('financial-extended') !== 'off';
$('#showExtended').onchange = (e) => {
  localStorage.setItem('financial-extended', e.target.checked ? 'on' : 'off');
  render();
};
document.querySelectorAll('[data-theme-value]').forEach(
  (b) =>
    (b.onclick = () => {
      if (theme === b.dataset.themeValue) return;
      theme = b.dataset.themeValue;
      document.documentElement.dataset.theme = theme;
      localStorage.setItem('financial-center-theme', theme);
      book.theme = theme;
      document
        .querySelectorAll('[data-theme-value]')
        .forEach((option) => option.setAttribute('aria-pressed', String(option.dataset.themeValue === theme)));
      if (remoteReady) save();
    }),
);
$('#portfolioPicker').onchange = (e) => {
  selectPortfolio(e.target.value);
  hideSettings();
};
$('#newPortfolio').onclick = () => {
  hideSettings();
  portfolioDialog();
};
$('#managePortfolio').onclick = () => {
  hideSettings();
  portfolioDialog(true);
};
$('#quotes').onclick = () => {
  hideSettings();
  window.marketQuotes?.openSettings();
};
$('#refreshMain').onclick = async () => {
  const b = $('#refreshMain');
  b.disabled = true;
  b.setAttribute('aria-busy', 'true');
  try {
    await (tab === 'dashboard'
      ? window.marketQuotes?.refreshDashboard?.(true)
      : window.marketQuotes?.refreshNow());
  } finally {
    b.disabled = !remoteReady;
    b.removeAttribute('aria-busy');
  }
};
$('#refreshQuotes').onclick = () => {
  hideSettings();
  window.marketQuotes?.refreshNow();
};
$('#add').onclick = () => {
  if (remoteReady && tab === 'overview') editor();
};
function hideSettings() {
  $('#settingsPanel').hidden = true;
}
$('#settings').onclick = () => {
  $('#settingsPanel').hidden = false;
};
$('#closeSettings').onclick = hideSettings;
$('#settingsPanel').onclick = (e) => {
  if (e.target.id === 'settingsPanel' || e.target.id === 'signout') hideSettings();
};
