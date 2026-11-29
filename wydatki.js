(() => {
'use strict';
const { el, toast, sb, state } = window.SK;
const { modal, fld, opts, money, num, today } = window.SK.ui;
const view = document.getElementById('view');
const yearNow = new Date().getFullYear();
const pos = x => { const n = num(x); return n !== null && !isNaN(n) && n > 0 ? n : null; };

async function fetchYear(y) {
  const from = `${y}-01-01`, to = `${y}-12-31`;
  const [e, i, c] = await Promise.all([
    sb.from('expenses').select('id,spent_on,amount,note,category_id').gte('spent_on', from).lte('spent_on', to).order('spent_on', { ascending: false }),
    sb.from('incomes').select('id,received_on,amount,source_label,note').gte('received_on', from).lte('received_on', to).order('received_on', { ascending: false }),
    sb.from('categories').select('id,name').order('name')]);
  const err = e.error || i.error || c.error; if (err) throw err;
  return { expenses: e.data, incomes: i.data, catList: c.data, cats: Object.fromEntries(c.data.map(x => [x.id, x.name])) };
}
const groupSums = d => {
  const g = {};
  for (const e of d.expenses) { const x = g[e.category_id] ||= { name: d.cats[e.category_id] || 'Inne', sum: 0, items: [] }; x.sum += Number(e.amount); x.items.push(e); }
  return Object.values(g).sort((a, b) => b.sum - a.sum);
};

// ---------- dodawanie / edycja ----------
async function expenseDialog(ex, after) {
  let list;
  try { const r = await sb.from('categories').select('id,name').eq('is_hidden', false).order('name'); if (r.error) throw r.error; list = r.data; }
  catch (e) { toast(e.message || 'Nie udało się wczytać kategorii.'); return; }
  const amount = el('input', { type: 'text', inputmode: 'decimal', value: ex ? ex.amount : '' });
  const cat = el('select', {}, ...list.map(c => el('option', { value: c.id, selected: !!ex && ex.category_id === c.id }, c.name)));
  const date = el('input', { type: 'date', value: ex ? ex.spent_on : today() });
  const note = el('input', { type: 'text', maxlength: 200, value: ex ? ex.note || '' : '', placeholder: 'Opcjonalnie' });
  const liters = el('input', { type: 'text', inputmode: 'decimal' });
  const ppl = el('input', { type: 'text', inputmode: 'decimal', placeholder: 'np. 6,29' });
  const odo = el('input', { type: 'text', inputmode: 'numeric' });
  const desc = el('input', { type: 'text', maxlength: 200, placeholder: 'np. klocki hamulcowe' });
  const fuelBox = el('div', {}, ...fld('Litry', liters), ...fld('Cena za litr', ppl), ...fld('Przebieg (km, opcjonalnie)', odo));
  const repBox = el('div', {}, ...fld('Co było naprawiane', desc));
  const sync = () => {
    const n = (list.find(c => c.id === cat.value)?.name || '').toLowerCase();
    fuelBox.hidden = !!ex || n !== 'paliwo'; repBox.hidden = !!ex || n !== 'mechanik';
  };
  cat.addEventListener('change', sync); sync();
  const toIncome = ex ? null : el('button', { type: 'button', class: 'btn ghost', onclick: () => {
    document.querySelectorAll('dialog').forEach(d => d.remove()); incomeDialog(null, after);
  } }, 'Dodaj przychód zamiast tego');
  modal(ex ? 'Edytuj wydatek' : 'Nowy wydatek', [...fld('Kwota', amount), ...fld('Kategoria', cat), fuelBox, repBox,
    ...fld('Data', date), ...fld('Notatka', note), toIncome], async () => {
    const L = pos(liters.value), P = pos(ppl.value);
    let total = num(amount.value);
    if ((total === null || isNaN(total)) && !fuelBox.hidden && L && P) total = Math.round(L * P * 100) / 100;
    if (total === null || isNaN(total) || total <= 0) throw new Error('Wpisz poprawną kwotę.');
    const body = { spent_on: date.value, amount: total, category_id: cat.value, note: note.value.trim() || null };
    if (ex) { const { error } = await sb.from('expenses').update(body).eq('id', ex.id); if (error) throw error; return; }
    const { data, error } = await sb.from('expenses').insert(body).select('id').single(); if (error) throw error;
    if (!fuelBox.hidden || !repBox.hidden) {
      const fuel = !fuelBox.hidden;
      const car = { expense_id: data.id, kind: fuel ? 'fuel' : 'repair', description: fuel ? null : desc.value.trim() || null,
        liters: fuel ? L : null, price_per_liter: fuel ? P : null, odometer_km: fuel && pos(odo.value) ? Math.round(pos(odo.value)) : null };
      const e2 = (await sb.from('car_entries').insert(car)).error; if (e2) throw e2;
    }
  }, after);
}
function incomeDialog(inc, after) {
  const amount = el('input', { type: 'text', inputmode: 'decimal', value: inc ? inc.amount : '' });
  const src = el('input', { type: 'text', maxlength: 60, value: inc ? inc.source_label || '' : '', placeholder: 'np. pensja, premia' });
  const date = el('input', { type: 'date', value: inc ? inc.received_on : today() });
  const note = el('input', { type: 'text', maxlength: 200, value: inc ? inc.note || '' : '', placeholder: 'Opcjonalnie' });
  modal(inc ? 'Edytuj przychód' : 'Nowy przychód', [...fld('Kwota', amount), ...fld('Źródło', src), ...fld('Data', date), ...fld('Notatka', note)], async () => {
    const a = num(amount.value); if (a === null || isNaN(a) || a <= 0) throw new Error('Wpisz poprawną kwotę.');
    const body = { received_on: date.value, amount: a, source_label: src.value.trim() || null, note: note.value.trim() || null };
    const { error } = inc ? await sb.from('incomes').update(body).eq('id', inc.id) : await sb.from('incomes').insert(body);
    if (error) throw error;
  }, after);
}

// ---------- kafelek na Starcie ----------
async function expenseTile() {
  if (state.offline) return null;
  let d; try { d = await fetchYear(yearNow); } catch { return null; }
  const groups = groupSums(d), inc = d.incomes.reduce((s, x) => s + Number(x.amount), 0);
  return el('section', { class: 'card' }, el('h2', {}, `Wpisane wydatki w ${yearNow}`),
    groups.length ? el('ul', { class: 'list' }, ...groups.slice(0, 6).map(g => el('li', {}, el('span', {}, g.name), el('strong', {}, money(g.sum)))))
      : el('p', { class: 'muted' }, 'Nic jeszcze nie wpisano. Wpisuj tylko to, co chcesz śledzić, np. koszty stałe.'),
    groups.length ? el('p', { class: 'muted' }, 'Sumy wpisanych kategorii, nie całość Waszych wydatków.') : null,
    inc > 0 ? el('p', {}, `Wpisane przychody: ${money(inc)}`) : null,
    el('button', { class: 'btn ghost', onclick: () => showExpenses(yearNow) }, 'Zobacz wszystko'));
}

// ---------- pełny widok ----------
async function showExpenses(y) {
  state.tab = 'start';
  const root = el('div', {}, el('p', { class: 'muted' }, 'Wczytuję…'));
  view.replaceChildren(el('button', { class: 'btn ghost', onclick: () => window.SK.go('start') }, '← Start'), el('h1', {}, 'Wydatki i przychody'), root);
  if (state.offline) { root.replaceChildren(el('p', {}, 'Ten widok wymaga internetu.')); return; }
  let d; try { d = await fetchYear(y); } catch { root.replaceChildren(el('p', {}, 'Nie udało się wczytać danych.')); return; }
  const again = () => showExpenses(y);
  const del = (table, id) => async () => {
    if (!confirm('Usunąć ten wpis?')) return;
    const { error } = await sb.from(table).delete().eq('id', id);
    if (error) toast(error.message); else again();
  };
  const groups = groupSums(d), inc = d.incomes.reduce((s, x) => s + Number(x.amount), 0);
  root.replaceChildren(
    el('div', { class: 'row' },
      el('button', { class: 'btn ghost sm', 'aria-label': 'Poprzedni rok', onclick: () => showExpenses(y - 1) }, '‹'),
      el('strong', {}, String(y)),
      el('button', { class: 'btn ghost sm', 'aria-label': 'Następny rok', disabled: y >= yearNow, onclick: () => showExpenses(y + 1) }, '›'),
      el('button', { class: 'btn sm', onclick: () => expenseDialog(null, again) }, 'Dodaj wydatek'),
      el('button', { class: 'btn ghost sm', onclick: () => incomeDialog(null, again) }, 'Dodaj przychód')),
    el('section', { class: 'card' }, el('h2', {}, 'Wydatki wg kategorii'),
      el('p', { class: 'muted' }, 'Sumy wpisanych kategorii. Kategorie bez wpisów się nie wyświetlają.'),
      groups.length ? groups.map(g => el('details', { class: 'cat' }, el('summary', {}, el('span', {}, g.name), el('strong', {}, money(g.sum))),
        ...g.items.map(e => el('div', { class: 'entry' }, el('span', {}, e.spent_on), el('span', { class: 'muted' }, e.note || ''), el('strong', {}, money(e.amount)),
          el('div', { class: 'row' }, el('button', { class: 'btn ghost sm', onclick: () => expenseDialog(e, again) }, 'Edytuj'),
            el('button', { class: 'btn danger sm', onclick: del('expenses', e.id) }, 'Usuń')))))) : el('p', {}, 'Brak wpisów w tym roku.')),
    el('section', { class: 'card' }, el('h2', {}, 'Przychody'), el('p', {}, `Wpisane w ${y}: ${money(inc)}`),
      ...d.incomes.map(i => el('div', { class: 'entry' }, el('span', {}, i.received_on), el('span', { class: 'muted' }, i.source_label || i.note || ''), el('strong', {}, money(i.amount)),
        el('div', { class: 'row' }, el('button', { class: 'btn ghost sm', onclick: () => incomeDialog(i, again) }, 'Edytuj'),
          el('button', { class: 'btn danger sm', onclick: del('incomes', i.id) }, 'Usuń'))))));
}

window.SK.openAdd = () => expenseDialog(null);
window.SK.expenseTile = expenseTile;
window.SK.showExpenses = showExpenses;
})();
