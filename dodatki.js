(() => {
'use strict';
const { el, toast, sb, state } = window.SK;
const { modal, fld, opts, money, num, today } = window.SK.ui;
const view = document.getElementById('view');
const looks = s => /\d{12,}/.test(String(s).replace(/[\s-]/g, ''));
const daysTo = d => Math.round((Date.parse(d + 'T12:00:00') - Date.now()) / 864e5);
const when = d => { const n = daysTo(d); return n === 0 ? 'dziś' : n > 0 ? `za ${n} dni` : `minęło ${-n} dni temu`; };
const PER = { monthly: 'miesięcznie', quarterly: 'kwartalnie', yearly: 'rocznie' };
const FACT = { monthly: 12, quarterly: 4, yearly: 1 };
const back = () => el('button', { class: 'btn ghost', onclick: () => window.SK.go('start') }, '← Start');
const needNet = root => { if (state.offline) { root.replaceChildren(el('p', {}, 'Ten widok wymaga internetu.')); return true; } return false; };

// Definicje modułów: jedna wspólna lista, formularz i podsumowanie
const MODS = {
  subs: { title: 'Abonamenty', table: 'subscriptions', order: 'name', add: 'Dodaj abonament',
    fields: [
      { k: 'name', l: 'Nazwa', t: 'text', req: 1 }, { k: 'amount', l: 'Kwota', t: 'num', req: 1 },
      { k: 'period', l: 'Płatność', t: 'sel', o: { monthly: 'Miesięcznie', quarterly: 'Kwartalnie', yearly: 'Rocznie' }, def: 'monthly' },
      { k: 'next_payment_on', l: 'Najbliższa płatność (data). Aktywny abonament sam dodaje się do wydatków', t: 'date' }, { k: 'notice_deadline_on', l: 'Wypowiedzieć do (data)', t: 'date' }, { k: 'contract_end_on', l: 'Koniec umowy', t: 'date' },
      { k: 'auto_renews', l: 'Odnawia się automatycznie', t: 'bool', def: true }, { k: 'is_active', l: 'Aktywny', t: 'bool', def: true },
      { k: 'note', l: 'Notatka', t: 'text' }],
    row: r => [r.name, `${money(r.amount)} ${PER[r.period]}${r.is_active ? '' : ', nieaktywny'}`,
      r.is_active && r.next_payment_on && `Najbliższa płatność ${r.next_payment_on}`,
      r.notice_deadline_on && `Wypowiedzenie do ${r.notice_deadline_on} (${when(r.notice_deadline_on)})`,
      r.auto_renews ? 'Odnawia się automatycznie' : 'Bez automatycznego odnowienia', r.note],
    summary: rows => { const y = rows.filter(r => r.is_active).reduce((s, r) => s + Number(r.amount) * FACT[r.period], 0); return `Aktywne abonamenty: ok. ${money(y)} rocznie (${money(y / 12)} miesięcznie).`; } },
  ins: { title: 'Ubezpieczenia', table: 'insurances', order: 'renews_on', add: 'Dodaj ubezpieczenie',
    fields: [
      { k: 'name', l: 'Nazwa', t: 'text', req: 1 }, { k: 'coverage', l: 'Na co jest', t: 'text' },
      { k: 'provider_label', l: 'Gdzie wzięte (nazwa ogólna)', t: 'text' }, { k: 'renews_on', l: 'Odnowienie / koniec', t: 'date' },
      { k: 'remind_days_before', l: 'Przypomnij na ile dni przed', t: 'num', int: 1, def: 30 }, { k: 'annual_cost', l: 'Koszt roczny', t: 'num' },
      { k: 'is_active', l: 'Aktywne', t: 'bool', def: true }, { k: 'note', l: 'Notatka (bez numeru polisy)', t: 'text' }],
    row: r => [r.name, r.coverage, r.provider_label, r.renews_on && `Odnowienie ${r.renews_on} (${when(r.renews_on)})`, r.annual_cost != null && `Koszt roczny ${money(r.annual_cost)}`, r.note],
    summary: rows => { const y = rows.filter(r => r.is_active).reduce((s, r) => s + Number(r.annual_cost || 0), 0); return `Wpisane koszty aktywnych ubezpieczeń: ${money(y)} rocznie.`; } },
  lot: { title: 'Loteria', table: 'lottery_entries', order: 'entry_on', asc: false, add: 'Dodaj wpis',
    fields: [
      { k: 'kind', l: 'Rodzaj', t: 'sel', o: { spend: 'Wydatek', win: 'Wygrana' }, def: 'spend' }, { k: 'amount', l: 'Kwota', t: 'num', req: 1, pos: 1 },
      { k: 'entry_on', l: 'Data', t: 'date', req: 1, def: 'today' }, { k: 'note', l: 'Notatka', t: 'text' }],
    row: r => [`${r.entry_on}: ${r.kind === 'win' ? 'wygrana' : 'wydatek'} ${money(r.amount)}`, r.note],
    summary: rows => {
      const by = {}; for (const r of rows) { const y = r.entry_on.slice(0, 4); const x = by[y] ||= { s: 0, w: 0 }; x[r.kind === 'win' ? 'w' : 's'] += Number(r.amount); }
      const ys = Object.keys(by).sort().reverse();
      return ys.length ? ys.map(y => `${y}: wydano ${money(by[y].s)}, wygrano ${money(by[y].w)}, bilans ${money(by[y].w - by[y].s)}`) : ['Brak wpisów.'];
    } }
};

function formDialog(m, row, after) {
  const inp = {};
  const fields = m.fields.flatMap(f => {
    const v = row ? row[f.k] : f.def === 'today' ? today() : f.def !== undefined ? f.def : '';
    const n = f.t === 'sel' ? el('select', {}, ...opts(f.o, v))
      : f.t === 'bool' ? el('input', { type: 'checkbox', checked: !!v })
      : el('input', { type: f.t === 'date' ? 'date' : 'text', inputmode: f.t === 'num' ? 'decimal' : null, maxlength: f.t === 'text' ? 200 : null, value: v ?? '' });
    inp[f.k] = n;
    return f.t === 'bool' ? [el('label', {}, n, f.l)] : fld(f.l, n);
  });
  modal(row ? 'Edytuj' : m.add, fields, async () => {
    const body = {};
    for (const f of m.fields) {
      const n = inp[f.k]; let v;
      if (f.t === 'bool') v = n.checked;
      else if (f.t === 'num') {
        v = num(n.value);
        if (v !== null && (isNaN(v) || v < 0 || (f.pos && v <= 0))) throw new Error(`${f.l}: wpisz poprawną liczbę.`);
        if (v !== null && f.int) v = Math.round(v);
      } else v = n.value.trim() || null;
      if (f.req && (v === null || v === '')) throw new Error(`Uzupełnij: ${f.l}.`);
      if (f.t === 'text' && v && looks(v) && !confirm('To wygląda na numer konta lub polisy. Na pewno zapisać?')) throw new Error('Anulowano.');
      body[f.k] = v;
    }
    const { error } = row ? await sb.from(m.table).update(body).eq('id', row.id) : await sb.from(m.table).insert(body);
    if (error) throw error;
  }, after);
}

async function showModule(key) {
  const m = MODS[key]; state.tab = 'start';
  const root = el('div', {}, el('p', { class: 'muted' }, 'Wczytuję…'));
  view.replaceChildren(back(), el('h1', {}, m.title), root);
  if (needNet(root)) return;
  const { data, error } = await sb.from(m.table).select('*').order(m.order, { ascending: m.asc !== false, nullsFirst: false });
  if (error) { root.replaceChildren(el('p', {}, 'Nie udało się wczytać danych.')); return; }
  const again = () => showModule(key);
  const sum = [].concat(m.summary(data));
  root.replaceChildren(el('button', { class: 'btn', onclick: () => formDialog(m, null, again) }, m.add), ...sum.map(l => el('p', { class: 'muted' }, l)),
    data.length ? '' : el('div', { class: 'card empty' }, el('p', {}, 'Nic tu jeszcze nie ma.')),
    ...data.map(r => { const [t, ...meta] = m.row(r);
      return el('div', { class: 'item' }, el('strong', {}, t), ...meta.filter(Boolean).map(x => el('div', { class: 'muted' }, String(x))),
        el('div', { class: 'row' }, el('button', { class: 'btn ghost sm', onclick: () => formDialog(m, r, again) }, 'Edytuj'),
          el('button', { class: 'btn danger sm', onclick: async () => {
            if (!confirm('Usunąć ten wpis?')) return;
            const { error: e } = await sb.from(m.table).delete().eq('id', r.id);
            if (e) toast(e.message); else again();
          } }, 'Usuń')));
    }));
}

async function showCar() {
  state.tab = 'start';
  const root = el('div', {}, el('p', { class: 'muted' }, 'Wczytuję…'));
  view.replaceChildren(back(), el('h1', {}, 'Auto'), root);
  if (needNet(root)) return;
  const { data, error } = await sb.from('car_entries').select('kind,description,liters,price_per_liter,odometer_km,expenses(spent_on,amount)');
  if (error) { root.replaceChildren(el('p', {}, 'Nie udało się wczytać danych.')); return; }
  const rows = data.filter(r => r.expenses).sort((a, b) => b.expenses.spent_on.localeCompare(a.expenses.spent_on));
  const rep = rows.filter(r => r.kind === 'repair'), fuel = rows.filter(r => r.kind === 'fuel');
  const L = fuel.reduce((s, r) => s + Number(r.liters || 0), 0), C = fuel.reduce((s, r) => s + (r.liters ? Number(r.expenses.amount) : 0), 0);
  root.replaceChildren(
    el('section', { class: 'card' }, el('h2', {}, 'Historia napraw'),
      ...(rep.length ? rep.slice(0, 50).map(r => el('div', { class: 'item' }, el('strong', {}, r.description || 'Naprawa'), el('div', { class: 'muted' }, `${r.expenses.spent_on}, ${money(r.expenses.amount)}`))) : [el('p', { class: 'muted' }, 'Brak wpisów. Dodasz je przez „＋", wybierając kategorię Mechanik.')])),
    el('section', { class: 'card' }, el('h2', {}, 'Paliwo'),
      L > 0 ? el('p', {}, `Średnia cena: ${(C / L).toFixed(2).replace('.', ',')} zł/l (z ${fuel.length} tankowań)`) : null,
      ...(fuel.length ? fuel.slice(0, 30).map(r => el('div', { class: 'item' }, el('strong', {}, r.expenses.spent_on),
        el('div', { class: 'muted' }, `${money(r.expenses.amount)}${r.liters ? `, ${r.liters} l` : ''}${r.price_per_liter ? `, ${r.price_per_liter} zł/l` : ''}${r.odometer_km ? `, ${r.odometer_km} km` : ''}`))) : [el('p', { class: 'muted' }, 'Brak wpisów. Dodasz je przez „＋", wybierając kategorię Paliwo.')])));
}

async function showCategories() {
  state.tab = 'start';
  const root = el('div', {}, el('p', { class: 'muted' }, 'Wczytuję…'));
  view.replaceChildren(back(), el('h1', {}, 'Kategorie wydatków'), root);
  if (needNet(root)) return;
  const { data, error } = await sb.from('categories').select('id,name,is_hidden').order('name');
  if (error) { root.replaceChildren(el('p', {}, 'Nie udało się wczytać danych.')); return; }
  const again = showCategories;
  const dup = e => (e.code === '23505' ? new Error('Taka kategoria już istnieje.') : e);
  const nameDialog = c => {
    const name = el('input', { type: 'text', maxlength: 40, value: c ? c.name : '' });
    modal(c ? 'Zmień nazwę' : 'Nowa kategoria', [...fld('Nazwa', name), c ? el('p', { class: 'muted' }, 'Pola paliwa i napraw w formularzu włączają się dla kategorii o nazwie „Paliwo" i „Mechanik".') : null], async () => {
      if (!name.value.trim()) throw new Error('Wpisz nazwę.');
      const { error: e } = c ? await sb.from('categories').update({ name: name.value.trim() }).eq('id', c.id) : await sb.from('categories').insert({ name: name.value.trim() });
      if (e) throw dup(e);
    }, again);
  };
  root.replaceChildren(el('button', { class: 'btn', onclick: () => nameDialog(null) }, 'Dodaj kategorię'),
    el('p', { class: 'muted' }, 'Ukryta kategoria znika z listy przy dodawaniu, ale jej wpisy zostają.'),
    ...data.map(c => el('div', { class: 'item' }, el('strong', {}, c.name + (c.is_hidden ? ' (ukryta)' : '')),
      el('div', { class: 'row' }, el('button', { class: 'btn ghost sm', onclick: () => nameDialog(c) }, 'Zmień nazwę'),
        el('button', { class: 'btn ghost sm', onclick: async () => { const { error: e } = await sb.from('categories').update({ is_hidden: !c.is_hidden }).eq('id', c.id); if (e) toast(e.message); else again(); } }, c.is_hidden ? 'Pokaż' : 'Ukryj'),
        el('button', { class: 'btn danger sm', onclick: async () => { if (!confirm('Usunąć kategorię?')) return; const { error: e } = await sb.from('categories').delete().eq('id', c.id); if (e) toast('Nie można usunąć: kategoria ma wpisy. Ukryj ją albo najpierw usuń jej wpisy.'); else again(); } }, 'Usuń')))));
}

// ---------- kafelek na Starcie: terminy i skróty ----------
async function moreTile() {
  if (state.offline) return null;
  const [s, i] = await Promise.all([
    sb.from('subscriptions').select('name,notice_deadline_on').eq('is_active', true).not('notice_deadline_on', 'is', null),
    sb.from('insurances').select('name,renews_on,remind_days_before').eq('is_active', true).not('renews_on', 'is', null)]);
  const due = [];
  for (const r of s.data || []) { const n = daysTo(r.notice_deadline_on); if (n <= 30 && n >= -30) due.push([n, `Wypowiedzenie: ${r.name}`, r.notice_deadline_on]); }
  for (const r of i.data || []) { const n = daysTo(r.renews_on); if (n <= (r.remind_days_before ?? 30) && n >= -30) due.push([n, `Ubezpieczenie: ${r.name}`, r.renews_on]); }
  due.sort((a, b) => a[0] - b[0]);
  const go = k => () => (k === 'car' ? showCar() : k === 'cat' ? showCategories() : k === 'grp' ? window.SK.showGroups() : k === 'years' ? window.SK.showYears() : showModule(k));
  const terms = due.length ? el('section', { class: 'card' }, el('h2', {}, 'Najbliższe terminy'),
    el('ul', { class: 'list' }, ...due.map(d => el('li', { class: d[0] < 0 ? 'due' : '' }, el('span', {}, d[1]), el('span', { class: 'muted' }, `${d[2]}, ${when(d[2])}`))))) : '';
  const shortcuts = el('section', { class: 'card' }, el('h2', {}, 'Moduły'), el('div', { class: 'row' }, ...[['subs', 'Abonamenty'], ['ins', 'Ubezpieczenia'], ['car', 'Auto'], ['lot', 'Loteria'], ['cat', 'Kategorie'], ['grp', 'Rozliczenia grupowe'], ['years', 'Lata']]
    .map(([k, l]) => el('button', { class: 'btn ghost sm', onclick: go(k) }, l))));
  return el('div', {}, terms, shortcuts);
}

Object.assign(window.SK, { moreTile, showModule, showCar, showCategories });
})();
