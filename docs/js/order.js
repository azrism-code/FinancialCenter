function stopReorder() {
  activeDrag?.finish(false);
  reorderMode = false;
}
const content = $('#content');
// A dashboard group can change its own slots in the book, never the other group's slots.
function saveOrder(list) {
  const group = list.dataset.orderGroup;
  const keys = [...list.children].map((el) => (group ? el.dataset.orderId : el.dataset.symbol));
  const isMember = (p) => (p.kind === 'watchlist' ? 'watchlist' : 'investment') === group;
  const rows = group ? book.portfolios.filter(isMember) : state.items;
  const byKey = new Map(rows.map((row) => [group ? row.id : row.symbol, row]));
  if (keys.length !== rows.length || new Set(keys).size !== keys.length || keys.some((key) => !byKey.has(key)))
    return;
  const ordered = keys.map((k) => byKey.get(k));
  if (group) {
    let i = 0;
    book.portfolios = book.portfolios.map((p) => (isMember(p) ? ordered[i++] : p));
  } else state.items = ordered;
  save();
}
function moveRow(control, step) {
  if (!reorderMode || activeDrag || !remoteReady) return;
  const row = control.closest('.basic-line'),
    list = row.parentElement;
  const other = step < 0 ? row.previousElementSibling : row.nextElementSibling;
  if (!other) return;
  const number = [...list.children].indexOf(row) + step;
  const group = list.dataset.orderGroup;
  list.insertBefore(row, step < 0 ? other : other.nextElementSibling);
  saveOrder(list);
  render();
  const target = (group ? document.querySelector(`[data-order-group="${group}"]`) : $('#stockList')).children[
    number
  ];
  const next = control.dataset.step && target.querySelector(`[data-step="${step}"]:enabled`);
  (next || target.querySelector('.sort-handle')).focus({ preventScroll: true });
  target.scrollIntoView({ block: 'nearest' });
}
content.addEventListener('click', (e) => {
  const move = e.target.closest('[data-step]');
  if (move) moveRow(move, Number(move.dataset.step));
});
content.addEventListener('keydown', (e) => {
  const handle = e.target.closest('.sort-handle');
  if (!reorderMode || !handle || !['ArrowUp', 'ArrowDown'].includes(e.key)) return;
  e.preventDefault();
  moveRow(handle, e.key === 'ArrowUp' ? -1 : 1);
});
content.addEventListener('pointerdown', (e) => {
  if (!reorderMode || activeDrag || !e.isPrimary || e.button !== 0 || !e.target.closest('.sort-handle')) return;
  const row = e.target.closest('.basic-line'),
    list = row?.parentElement,
    portfolio = state,
    view = tab,
    id = e.pointerId;
  if (!row || !list) return;
  e.preventDefault();
  let y = e.clientY,
    frame,
    changed = false;
  const start = row.getBoundingClientRect(),
    offset = y - start.top;
  list.setPointerCapture(id);
  row.classList.add('dragging');
  function place() {
    row.style.transform = '';
    const center = y - offset + start.height / 2;
    const before =
      [...list.children].find((other) => {
        if (other === row) return false;
        const rect = other.getBoundingClientRect();
        return center < rect.top + rect.height / 2;
      }) || null;
    if (row.nextElementSibling !== before) {
      list.insertBefore(row, before);
      changed = true;
    }
    const rect = list.getBoundingClientRect();
    const top = Math.max(rect.top, Math.min(y - offset, rect.bottom - start.height));
    row.style.transform = `translateY(${top - row.getBoundingClientRect().top}px)`;
  }
  function tick() {
    if (!list.isConnected || tab !== view || portfolio !== state) {
      finish(false);
      return;
    }
    const edge = Math.min(85, innerHeight * 0.18),
      rect = list.getBoundingClientRect();
    const speed =
      y < edge && rect.top < 0
        ? -Math.min(16, Math.ceil((edge - y) / 4))
        : y > innerHeight - edge && rect.bottom > innerHeight
          ? Math.min(16, Math.ceil((y - innerHeight + edge) / 4))
          : 0;
    if (speed) {
      window.scrollBy(0, speed);
      place();
    }
    frame = requestAnimationFrame(tick);
  }
  function move(ev) {
    if (ev.pointerId === id) {
      y = ev.clientY;
      place();
    }
  }
  function end(ev) {
    if (ev.pointerId === id) finish(ev.type === 'pointerup');
  }
  function cancel() {
    finish(false);
  }
  function finish(commit) {
    cancelAnimationFrame(frame);
    activeDrag = null;
    list.removeEventListener('pointermove', move);
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'])
      list.removeEventListener(type, end);
    window.removeEventListener('blur', cancel);
    if (list.hasPointerCapture(id)) list.releasePointerCapture(id);
    row.classList.remove('dragging');
    row.style.transform = '';
    if (commit && changed && state === portfolio && tab === view && remoteReady) saveOrder(list);
    render();
  }
  activeDrag = { finish };
  list.addEventListener('pointermove', move);
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) list.addEventListener(type, end);
  window.addEventListener('blur', cancel);
  frame = requestAnimationFrame(tick);
});
