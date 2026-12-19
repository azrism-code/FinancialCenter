try {
  document.documentElement.dataset.theme =
    localStorage.getItem('financial-center-theme') ||
    (matchMedia('(max-width:600px)').matches ? 'light' : 'dark');
} catch {
  document.documentElement.dataset.theme = 'light';
}
