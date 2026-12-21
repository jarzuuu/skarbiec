(() => {
'use strict';
const { el, toast, sb, state } = window.SK;
const { modal, fld, opts, num, today } = window.SK.ui;
const view = document.getElementById('view');
const cur = c => { try { new Intl.NumberFormat('pl-PL', { style: 'currency', currency: c }); return c; } catch { return 'PLN'; } };
const fmt = (cents, c) => new Intl.NumberFormat('pl-PL', { style: 'currency', currency: cur(c) }).format(cents / 100);
const pl = d => (d ? d.split('-').reverse().join('.') : '');
let standalone = false;

// ---------- silnik: podział kosztów i rozliczenie (w groszach, bez błędów zaokrągleń) ----------
function splitCents(cents, shares) {
  const tw = shares.reduce((s, x) => s + x.w, 0), raw = shares.map(x => cents * x.w / tw), fl = raw.map(Math.floor);
  let rest = cents - fl.reduce((s, x) => s + x, 0);
  raw.map((r, i) => [r - fl[i], i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]).forEach(([, i]) => { if (rest > 0) { fl[i]++; rest--; } });
  return shares.map((x, i) => [x.pid, fl[i]]);
}
function balances(participants, expenses, sharesBy) {
  const bal = Object.fromEntries(participants.map(p => [p.id, 0]));
  for (const e of expenses) {
    const c = Math.round(Number(e.amount) * 100), sh = (sharesBy[e.id] && sharesBy[e.id].length) ? sharesBy[e.id] : participants.map(p => ({ pid: p.id, w: 1 }));
    bal[e.paid_by] = (bal[e.paid_by] || 0) + c;
    for (const [pid, v] of splitCents(c, sh)) bal[pid] = (bal[pid] || 0) - v;
  }
  return bal;
}
// Zachłannie paruje największego dłużnika z największym wierzycielem: co najwyżej (liczba osób - 1) przelewów
function settle(bal) {
  const cr = [], db = [];
  for (const [id, v] of Object.entries(bal)) { if (v > 0) cr.push([id, v]); else if (v < 0) db.push([id, -v]); }
  const out = []; cr.sort((a, b) => b[1] - a[1]); db.sort((a, b) => b[1] - a[1]);
  let i = 0, j = 0;
  while (i < cr.length && j < db.length) { const t = Math.min(cr[i][1], db[j][1]); out.push({ from: db[j][0], to: cr[i][0], cents: t }); cr[i][1] -= t; db[j][1] -= t; if (!cr[i][1]) i++; if (!db[j][1]) j++; }
  return out;
}

// ---------- lista grup ----------
const backTo = () => (standalone ? window.SK.renderOnboarding() : window.SK.go('start'));
async function showGroups(o) {
  if (o && o.standalone !== undefined) standalone = !!o.standalone; else if (state.hh) standalone = false;
  state.tab = 'start';
  const root = el('div', {}, el('p', { class: 'muted' }, 'Wczytuję…'));
  view.replaceChildren(el('button', { class: 'btn ghost', onclick: backTo }, '← Wstecz'), el('h1', {}, 'Rozliczenia grupowe'), root);
  if (state.offline) { root.replaceChildren(el('p', {}, 'Ten widok wymaga internetu.')); return; }
  const { data, error } = await sb.from('trip_groups').select('id,name,mode,currency,status,owner_id').order('created_at', { ascending: false });
  if (error) { root.replaceChildren(el('p', {}, 'Nie udało się wczytać grup.')); return; }
  root.replaceChildren(el('div', { class: 'row' }, el('button', { class: 'btn', onclick: () => groupDialog() }, 'Nowa grupa'), el('button', { class: 'btn ghost', onclick: () => joinDialog() }, 'Dołącz kodem')),
    el('p', { class: 'muted' }, 'Wyjazd, impreza, wspólne zakupy: wpisujecie koszty, a aplikacja liczy, kto komu ile oddaje.'),
    data.length ? '' : el('div', { class: 'card empty' }, el('p', {}, 'Nie masz jeszcze grup.')),
    ...data.map(g => el('section', { class: 'card' }, el('h2', {}, g.name), el('p', { class: 'muted' }, `${g.mode === 'solo' ? 'Wpisuje jedna osoba' : 'Każdy dodaje swoje'}, ${g.currency}${g.status === 'closed' ? ', zamknięta' : ''}`),
      el('button', { class: 'btn ghost', onclick: () => showGroup(g.id) }, 'Otwórz'))));
}
function groupDialog() {
  const name = el('input', { type: 'text', maxlength: 60, placeholder: 'np. Wyjazd w góry' }), me = el('input', { type: 'text', maxlength: 40, placeholder: 'Twoje imię w tej grupie' });
  const mode = el('select', {}, ...opts({ solo: 'Wpisuję wszystko sam za wszystkich', shared: 'Zapraszam osoby, każdy dodaje swoje' }, 'solo')), cc = el('input', { type: 'text', maxlength: 3, value: 'PLN' });
  let id = null;
  modal('Nowa grupa', [...fld('Nazwa', name), ...fld('Twoje imię', me), ...fld('Tryb', mode), ...fld('Waluta (kod, np. PLN, EUR)', cc)], async () => {
    if (!name.value.trim() || !me.value.trim()) throw new Error('Wpisz nazwę grupy i swoje imię.');
    const { data, error } = await sb.rpc('create_group', { p_name: name.value, p_mode: mode.value, p_currency: cur(cc.value.trim().toUpperCase()), p_my_name: me.value }); if (error) throw error; id = data;
  }, () => (id ? showGroup(id) : showGroups()));
}
function joinDialog(prefill) {
  const t = el('input', { type: 'text', maxlength: 80, value: prefill || '', placeholder: 'Wklej kod od organizatora' }); let gid = null;
  modal('Dołącz do grupy', [...fld('Kod zaproszenia', t), el('p', { class: 'muted' }, 'Zostaniesz przypisany do imienia, które wpisał organizator.')], async () => {
    const { data, error } = await sb.rpc('claim_participant', { p_token: t.value }); if (error) throw error; gid = data;
  }, () => (gid ? showGroup(gid) : showGroups()));
}

// ---------- widok grupy ----------
async function showGroup(id) {
  state.tab = 'start';
  const root = el('div', {}, el('p', { class: 'muted' }, 'Wczytuję…'));
  view.replaceChildren(el('button', { class: 'btn ghost', onclick: () => showGroups() }, '← Grupy'), el('h1', {}, 'Grupa'), root);
  const [g, p, e, s] = await Promise.all([sb.from('trip_groups').select('*').eq('id', id).single(), sb.from('group_participants').select('*').eq('group_id', id).order('created_at'),
    sb.from('group_expenses').select('*').eq('group_id', id).order('spent_on', { ascending: false }), sb.from('group_expense_shares').select('*').eq('group_id', id)]);
  if (g.error || p.error || e.error || s.error) { root.replaceChildren(el('p', {}, 'Nie udało się wczytać grupy.')); return; }
  const grp = g.data, ps = p.data, ex = e.data, again = () => showGroup(id), uid = state.user && state.user.id;
  const admin = grp.owner_id === uid, open = grp.status === 'open', canAdd = open && (admin || grp.mode === 'shared');
  const name = Object.fromEntries(ps.map(x => [x.id, x.display_name])), C = grp.currency;
  const sharesBy = {}; for (const x of s.data) (sharesBy[x.expense_id] ||= []).push({ pid: x.participant_id, w: Number(x.weight) });
  const bal = balances(ps, ex, sharesBy), tr = settle(bal), total = ex.reduce((sum, x) => sum + Math.round(Number(x.amount) * 100), 0);
  const claim = async part => { const { data, error } = await sb.rpc('create_participant_claim', { p_participant_id: part.id }); if (error) { toast(error.message); return; }
    const link = location.origin + location.pathname + '#join=' + data;
    const d = el('dialog', {}, el('h2', {}, `Zaproszenie: ${part.display_name}`), el('p', { class: 'muted' }, 'Wyślij ten kod albo link. Jest ważny 7 dni i działa raz. Osoba musi mieć konto w Skarbcu.'), el('div', { class: 'code' }, data),
      el('div', { class: 'row' }, el('button', { class: 'btn', onclick: async () => { try { await navigator.clipboard.writeText(link); toast('Skopiowano link.'); } catch { toast('Nie udało się skopiować.'); } } }, 'Skopiuj link'),
        el('button', { class: 'btn ghost', onclick: () => { d.close(); d.remove(); } }, 'Zamknij')));
    document.body.append(d); d.showModal(); };
  root.replaceChildren(
    el('section', { class: 'card' }, el('h2', {}, grp.name), el('p', { class: 'muted' }, `${grp.mode === 'solo' ? 'Wpisuje jedna osoba' : 'Każdy dodaje swoje'}, ${C}${open ? '' : ', zamknięta (bez edycji)'}`),
      el('p', {}, `Wydatki razem: ${fmt(total, C)}${ps.length ? `, średnio na osobę ${fmt(total / ps.length, C)}` : ''}`)),
    el('section', { class: 'card result' }, el('h2', {}, 'Kto komu ile oddaje'),
      tr.length ? el('ul', { class: 'list' }, ...tr.map(t => el('li', {}, el('span', {}, `${name[t.from]} → ${name[t.to]}`), el('strong', {}, fmt(t.cents, C))))) : el('p', {}, ex.length ? 'Wszyscy rozliczeni.' : 'Dodaj pierwszy koszt.'),
      ps.length ? el('details', {}, el('summary', {}, 'Salda uczestników'), ...ps.map(x => el('div', { class: 'pr' }, el('span', {}, x.display_name), el('strong', {}, (bal[x.id] > 0 ? '+' : '') + fmt(bal[x.id], C)))), el('p', { class: 'muted' }, 'Plus: powinien dostać zwrot. Minus: powinien oddać.')) : null),
    canAdd ? el('button', { class: 'btn', onclick: () => expenseDialog(grp, ps, null, sharesBy, again) }, 'Dodaj koszt') : '',
    el('section', { class: 'card' }, el('h2', {}, 'Koszty'), ex.length ? '' : el('p', { class: 'muted' }, 'Brak kosztów.'),
      ...ex.map(x => { const mine = open && (admin || x.created_by === uid), n = (sharesBy[x.id] || []).length || ps.length;
        return el('div', { class: 'item' }, el('div', { class: 'pr' }, el('strong', {}, x.description), el('span', {}, fmt(Math.round(Number(x.amount) * 100), C))),
          el('div', { class: 'muted' }, `${pl(x.spent_on)}, płaci ${name[x.paid_by] || '?'}, dzielone na ${n} os.`),
          mine ? el('div', { class: 'row' }, el('button', { class: 'btn ghost sm', onclick: () => expenseDialog(grp, ps, x, sharesBy, again) }, 'Edytuj'),
            el('button', { class: 'btn danger sm', onclick: async () => { if (!confirm('Usunąć ten koszt?')) return; const { error } = await sb.from('group_expenses').delete().eq('id', x.id); if (error) toast(error.message); else again(); } }, 'Usuń')) : null); })),
    el('section', { class: 'card' }, el('h2', {}, 'Uczestnicy'),
      ...ps.map(x => el('div', { class: 'item' }, el('div', { class: 'pr' }, el('strong', {}, x.display_name), el('span', { class: 'muted' }, x.user_id === uid ? 'to Ty' : x.user_id ? 'ma konto' : 'bez konta')),
        admin && open && !x.user_id ? el('div', { class: 'row' }, el('button', { class: 'btn ghost sm', onclick: () => claim(x) }, 'Zaproś'),
          el('button', { class: 'btn danger sm', onclick: async () => { if (!confirm('Usunąć uczestnika?')) return; const { error } = await sb.from('group_participants').delete().eq('id', x.id); if (error) toast('Nie można usunąć: uczestnik ma koszty.'); else again(); } }, 'Usuń')) : null)),
      admin && open ? el('button', { class: 'btn ghost', onclick: () => participantDialog(id, again) }, 'Dodaj uczestnika') : ''),
    admin ? el('details', { class: 'card' }, el('summary', {}, 'Zarządzaj grupą'), el('div', { class: 'row' },
      el('button', { class: 'btn ghost', onclick: async () => { if (open && !confirm('Zamknąć grupę po rozliczeniu? Nie da się wtedy edytować kosztów.')) return; const { error } = await sb.from('trip_groups').update({ status: open ? 'closed' : 'open' }).eq('id', id); if (error) toast(error.message); else again(); } }, open ? 'Zamknij po rozliczeniu' : 'Otwórz ponownie'),
      el('button', { class: 'btn danger', onclick: async () => { if (!confirm('Usunąć grupę ze wszystkimi kosztami?')) return; const { error } = await sb.from('trip_groups').delete().eq('id', id); if (error) toast(error.message); else showGroups(); } }, 'Usuń grupę'))) : '');
}
function participantDialog(gid, after) {
  const n = el('input', { type: 'text', maxlength: 40, placeholder: 'Imię' });
  modal('Nowy uczestnik', [...fld('Imię', n), el('p', { class: 'muted' }, 'Uczestnik nie potrzebuje konta. Możesz go później zaprosić kodem.')], async () => {
    if (!n.value.trim()) throw new Error('Wpisz imię.'); const { error } = await sb.from('group_participants').insert({ group_id: gid, display_name: n.value.trim() }); if (error) throw error;
  }, after);
}
function expenseDialog(grp, ps, ex, sharesBy, after) {
  const desc = el('input', { type: 'text', maxlength: 100, value: ex ? ex.description : '', placeholder: 'np. Kolacja, paliwo, nocleg' }), amount = el('input', { type: 'text', inputmode: 'decimal', value: ex ? ex.amount : '' });
  const date = el('input', { type: 'date', value: ex ? ex.spent_on : today() }), me = ps.find(x => x.user_id === (state.user && state.user.id));
  const payer = el('select', {}, ...ps.map(x => el('option', { value: x.id, selected: ex ? ex.paid_by === x.id : me ? me.id === x.id : false }, x.display_name)));
  const cur0 = ex && sharesBy[ex.id] ? sharesBy[ex.id].map(s => s.pid) : ps.map(x => x.id), boxes = ps.map(x => ({ x, cb: el('input', { type: 'checkbox', checked: cur0.includes(x.id) }) }));
  modal(ex ? 'Edytuj koszt' : 'Nowy koszt', [...fld('Za co', desc), ...fld(`Kwota (${grp.currency})`, amount), ...fld('Data', date), ...fld('Kto zapłacił', payer),
    el('h2', {}, 'Kto bierze udział'), el('p', { class: 'muted' }, 'Koszt dzielimy po równo między zaznaczone osoby.'), ...boxes.map(b => el('label', {}, b.cb, b.x.display_name))], async () => {
    const a = num(amount.value), chosen = boxes.filter(b => b.cb.checked).map(b => b.x.id);
    if (!desc.value.trim() || a === null || isNaN(a) || a <= 0) throw new Error('Wpisz opis i poprawną kwotę.'); if (!chosen.length) throw new Error('Zaznacz co najmniej jedną osobę.');
    const body = { paid_by: payer.value, amount: a, spent_on: date.value, description: desc.value.trim() }; let id = ex && ex.id;
    if (ex) { const { error } = await sb.from('group_expenses').update(body).eq('id', id); if (error) throw error; const d = await sb.from('group_expense_shares').delete().eq('expense_id', id); if (d.error) throw d.error; }
    else { const { data, error } = await sb.from('group_expenses').insert({ group_id: grp.id, ...body }).select('id').single(); if (error) throw error; id = data.id; }
    const { error } = await sb.from('group_expense_shares').insert(chosen.map(pid => ({ expense_id: id, group_id: grp.id, participant_id: pid }))); if (error) throw error;
  }, after);
}
// zaproszenie linkiem (#join=kod) po zalogowaniu
async function checkJoin() {
  const m = /^#join=([a-f0-9]{16,64})$/i.exec(location.hash || ''); if (!m || !state.user) return;
  const { data, error } = await sb.rpc('claim_participant', { p_token: m[1] }); history.replaceState(null, '', location.pathname + location.search);
  if (error) { toast(error.message); return; } standalone = !state.hh; showGroup(data);
}
window.SK.groupEngine = { splitCents, balances, settle }; window.SK.showGroups = showGroups; window.SK.checkJoin = checkJoin;
})();
