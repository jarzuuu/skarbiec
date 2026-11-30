(() => {
'use strict';
const { el, toast, sb, state } = window.SK;
const { modal, fld, opts, money, num, today } = window.SK.ui;
const E = window.SK.loanEngine;
const view = document.getElementById('view');
const pl = d => (d ? d.split('-').reverse().join('.') : '');
const m2 = n => new Intl.NumberFormat('pl-PL', { style: 'currency', currency: 'PLN' }).format(n);
const pct = n => `${Number(n).toFixed(2).replace('.', ',')}%`;
const numIn = (v, ph) => el('input', { type: 'text', inputmode: 'decimal', value: v ?? '', placeholder: ph || '' });
const txtIn = (v, ph) => el('input', { type: 'text', maxlength: 60, value: v ?? '', placeholder: ph || '' });
const dateIn = v => el('input', { type: 'date', value: v || '' });
const bad = v => v === null || isNaN(v);
const BASIS = { act365_366: 'Rzeczywista liczba dni / 365 lub 366', act365: 'Rzeczywista / 365 (stałe)', act360: 'Rzeczywista / 360', thirty360: '30/360' };
const SUSP = { statutory: 'ustawowe: bez odsetek, okres dłuższy', capital_grace: 'karencja kapitału: tylko odsetki', deferral: 'odroczenie z doliczaniem odsetek' };
const back = (t, f) => el('button', { class: 'btn ghost', onclick: f }, '← ' + t);
const stat = (l, v) => el('div', { class: 'stat' }, el('span', {}, l), el('strong', {}, v));
const skeleton = (title, backBtn) => { state.tab = 'kalk'; const root = el('div', {}, el('p', { class: 'muted' }, 'Wczytuję…')); view.replaceChildren(backBtn, el('h1', {}, title), root); return root; };

// ---------- lista kredytów ----------
async function openLoans(forceList) {
  const root = skeleton('Kredyty', back('Kalkulatory', () => window.SK.go('kalk')));
  if (state.offline) { root.replaceChildren(el('p', {}, 'Ten widok wymaga internetu.')); return; }
  const { data, error } = await sb.from('loans').select('id,name,principal').order('created_at');
  if (error) { root.replaceChildren(el('p', {}, 'Nie udało się wczytać. Sprawdź, czy w bazie uruchomiono SQL 09.')); return; }
  if (data.length === 1 && !forceList) return showLoan(data[0].id);
  root.replaceChildren(el('button', { class: 'btn', onclick: () => loanDialog(null, () => openLoans(true)) }, 'Dodaj kredyt'),
    data.length ? '' : el('div', { class: 'card empty' }, el('p', {}, 'Nie masz jeszcze kredytów. Dodaj pierwszy.')),
    ...data.map(l => el('section', { class: 'card' }, el('h2', {}, l.name), el('p', { class: 'muted' }, `Kwota: ${money(l.principal)}`),
      el('button', { class: 'btn ghost', onclick: () => showLoan(l.id) }, 'Otwórz'))));
}

// ---------- konfiguracja kredytu ----------
async function loanDialog(loan, after) {
  const pr = await sb.from('positions').select('id,name').eq('is_liability', true).eq('is_archived', false);
  const name = txtIn(loan?.name, 'np. Kredyt hipoteczny'), amount = numIn(loan?.principal), start = dateIn(loan?.start_on), first = dateIn(loan?.first_payment_on);
  const term = numIn(loan?.term_months, 'liczba miesięcy, np. 216'), type = el('select', {}, ...opts({ equal: 'Raty równe', decreasing: 'Raty malejące' }, loan?.installment_type));
  const basis = el('select', {}, ...opts(BASIS, loan?.day_basis || 'act365_366'));
  const link = el('select', {}, el('option', { value: '' }, 'Brak'), ...(pr.data || []).map(p => el('option', { value: p.id, selected: loan?.position_id === p.id }, p.name)));
  const wName = txtIn('WIBOR 3M'), wVal = numIn('', 'np. 5,05'), mVal = numIn('', 'np. 1,99'), cost = numIn('', 'prowizja, wycena itp.');
  const fields = [...fld('Nazwa', name), ...fld('Kwota kredytu (zł)', amount), ...fld('Data uruchomienia', start), ...fld('Data pierwszej raty', first), ...fld('Okres (miesiące)', term),
    ...fld('Rodzaj rat', type), ...fld('Liczenie dni (sprawdź w umowie)', basis), ...fld('Powiązana pozycja w Portfelu', link)];
  if (!loan) fields.push(el('h2', {}, 'Oprocentowanie na start'), el('p', { class: 'muted' }, 'Stała stopa: wpisz w „Wskaźnik" całość, a marżę zostaw pustą. Późniejsze zmiany i dodatki dodasz w kredycie.'),
    ...fld('Nazwa wskaźnika', wName), ...fld('Wskaźnik (% rocznie)', wVal), ...fld('Marża (% rocznie)', mVal), ...fld('Koszty startowe jednorazowe (zł, opcjonalnie)', cost));
  let createdId = null;
  modal(loan ? 'Edytuj kredyt' : 'Nowy kredyt', fields, async () => {
    const P = num(amount.value), T = Math.round(num(term.value) || 0);
    if (!name.value.trim() || bad(P) || P <= 0 || T < 1 || !start.value || !first.value) throw new Error('Uzupełnij nazwę, kwotę, daty i okres.');
    const body = { name: name.value.trim(), principal: P, start_on: start.value, first_payment_on: first.value, term_months: T, installment_type: type.value, day_basis: basis.value, position_id: link.value || null };
    if (loan) { const { error } = await sb.from('loans').update(body).eq('id', loan.id); if (error) throw error; return; }
    const { data, error } = await sb.from('loans').insert(body).select('id').single(); if (error) throw error; createdId = data.id;
    const w = num(wVal.value), mg = num(mVal.value), pts = [];
    if (w !== null && !bad(w)) pts.push({ loan_id: createdId, series: wName.value.trim() || 'Wskaźnik', kind: 'index', from_on: start.value, value: w });
    if (mg !== null && !bad(mg)) pts.push({ loan_id: createdId, series: 'Marża', kind: 'margin', from_on: start.value, value: mg });
    if (pts.length) { const e2 = (await sb.from('loan_rate_points').insert(pts)).error; if (e2) throw e2; }
    const c = num(cost.value);
    if (c && !bad(c) && c > 0) { const e3 = (await sb.from('loan_costs').insert({ loan_id: createdId, name: 'Koszty startowe', kind: 'one_time', amount: c, from_on: start.value })).error; if (e3) throw e3; }
  }, () => (createdId ? showLoan(createdId) : loan ? showLoan(loan.id) : openLoans(true)));
}

// ---------- widok kredytu ----------
async function showLoan(id) {
  const root = skeleton('Kredyt', back('Kredyty', () => openLoans(true)));
  if (state.offline) { root.replaceChildren(el('p', {}, 'Ten widok wymaga internetu.')); return; }
  const q = t => sb.from(t).select('*').eq('loan_id', id);
  const [l, p, c, e] = await Promise.all([sb.from('loans').select('*').eq('id', id).single(), q('loan_rate_points'), q('loan_costs'), q('loan_events')]);
  if (l.error || p.error || c.error || e.error) { root.replaceChildren(el('p', {}, 'Nie udało się wczytać danych kredytu.')); return; }
  const loan = l.data, points = p.data, costs = c.data, events = e.data, again = () => showLoan(id);
  const cfg = { principal: loan.principal, startOn: loan.start_on, firstPaymentOn: loan.first_payment_on, payDay: loan.pay_day, termMonths: loan.term_months,
    installmentType: loan.installment_type, dayBasis: loan.day_basis,
    points: points.map(x => ({ series: x.series, kind: x.kind, from: x.from_on, value: x.value })),
    costs: costs.map(x => ({ name: x.name, kind: x.kind, amount: x.amount, from: x.from_on, to: x.to_on, duringSuspension: x.during_suspension })),
    events: events.map(x => x.kind === 'overpayment' ? { kind: 'overpayment', date: x.date_from, amount: x.amount, effect: x.effect }
      : x.kind === 'suspension' ? { kind: 'suspension', date: x.date_from, dateTo: x.date_to, effect: x.effect, extend: x.extend_term }
      : { kind: 'override', date: x.date_from, interest: x.interest, payment: x.payment, balanceAfter: x.balance_after }) };
  const { rows, summary: s } = E.schedule(cfg, { today: today() });
  const ins = async (t, row) => { const { error } = await sb.from(t).insert({ loan_id: id, ...row }); if (error) throw error; };
  const t0 = today();

  const comps = [...new Set(points.map(x => x.series))].map(n => {
    const pt = points.filter(x => x.series === n && x.from_on <= t0).sort((a, b) => b.from_on.localeCompare(a.from_on))[0];
    return pt ? [n, `${pct(pt.value)} od ${pl(pt.from_on)}`] : null;
  }).filter(Boolean);
  const adj = Object.entries(s.costBySeries).filter(([n]) => points.find(x => x.series === n)?.kind === 'adjustment');
  const hist = [
    ...points.map(x => ({ t: 'loan_rate_points', id: x.id, d: x.from_on, txt: `${x.series}: ${pct(x.value)}` })),
    ...events.map(x => ({ t: 'loan_events', id: x.id, d: x.date_from, txt: x.kind === 'overpayment' ? `Nadpłata ${m2(x.amount)} (${x.effect === 'shorten' ? 'skrócenie okresu' : 'niższa rata'})`
      : x.kind === 'suspension' ? `Zawieszenie do ${pl(x.date_to)} (${SUSP[x.effect]})` : `Korekta z banku${x.interest != null ? ', odsetki ' + m2(x.interest) : ''}${x.payment != null ? ', rata ' + m2(x.payment) : ''}${x.balance_after != null ? ', saldo ' + m2(x.balance_after) : ''}` })),
    ...costs.map(x => ({ t: 'loan_costs', id: x.id, d: x.from_on, txt: `Koszt: ${x.name} ${m2(x.amount)}${x.kind === 'monthly' ? ' miesięcznie' : ''}` }))].sort((a, b) => b.d.localeCompare(a.d));

  const years = [...new Set(rows.map(r => r.date.slice(0, 4)))], ny = String(new Date().getFullYear());
  const sched = el('div', { class: 'sched' });
  const draw = y => sched.replaceChildren(el('div', { class: 'srow head' }, ...['Data', 'Rata', 'Odsetki', 'Saldo'].map(h => el('span', {}, h))),
    ...rows.filter(r => r.date.startsWith(y)).map(r => el('details', { class: 'srow ' + r.status },
      el('summary', {}, el('span', {}, pl(r.date)), el('span', {}, r.status === 'suspended' && !r.payment ? 'wakacje' : money(r.payment)), el('span', {}, money(r.interest)), el('span', {}, money(r.balance))),
      el('div', { class: 'detail' }, `Kapitał ${m2(r.capital)}${r.overpay ? `, nadpłata ${m2(r.overpay)}` : ''}${r.fees ? `, koszty ${m2(r.fees)}` : ''}, ${r.days} dni, stopa ${pct(r.rate)}${r.source === 'bank' ? ', dane z banku' : r.status === 'forecast' ? ', prognoza' : ''}`))));
  const ysel = el('select', { onchange: e => draw(e.target.value) }, ...years.map(y => el('option', { value: y, selected: y === (years.includes(ny) ? ny : years[0]) }, y)));
  draw(years.includes(ny) ? ny : years[0]);

  const act = (title, fields, save) => modal(title, fields, save, again);
  const actions = [
    ['Zmiana stopy', () => { const names = [...new Set(points.map(x => x.series))];
      const sel = el('select', {}, ...names.map(n => el('option', { value: n }, n)), el('option', { value: '' }, 'Nowy składnik…'));
      const nn = txtIn('', 'np. Pomostowe, Ubezpieczenie'), kind = el('select', {}, ...opts({ adjustment: 'Dodatek lub zniżka', index: 'Wskaźnik', margin: 'Marża', fixed: 'Stała stopa' }, 'adjustment'));
      const box = el('div', {}, ...fld('Nazwa', nn), ...fld('Rodzaj', kind)); const sync = () => { box.hidden = sel.value !== ''; }; sel.addEventListener('change', sync); sync();
      const d = dateIn(t0), v = numIn('', 'np. 5,05, a 0 kończy dodatek');
      act('Zmiana oprocentowania', [...fld('Składnik', sel), box, ...fld('Obowiązuje od', d), ...fld('Nowa wartość (% rocznie, ujemna = zniżka)', v), el('p', { class: 'muted' }, 'Możesz wpisać datę z przeszłości. Harmonogram przeliczy się od tego dnia.')], async () => {
        const series = sel.value || nn.value.trim(), val = num(v.value);
        if (!series || !d.value || val === null || bad(val) || val < -50 || val > 100) throw new Error('Uzupełnij składnik, datę i wartość.');
        const k = points.find(x => x.series === series)?.kind || kind.value;
        const { error } = await sb.from('loan_rate_points').upsert({ loan_id: id, series, kind: k, from_on: d.value, value: val }, { onConflict: 'loan_id,series,from_on' }); if (error) throw error;
      }); }],
    ['Nadpłata', () => { const d = dateIn(t0), a = numIn(''), ef = el('select', {}, ...opts({ shorten: 'Skrócić okres', reduce: 'Zmniejszyć ratę' }, 'shorten'));
      act('Nadpłata', [...fld('Data', d), ...fld('Kwota (zł)', a), ...fld('Skutek', ef)], async () => { const x = num(a.value); if (!d.value || x === null || bad(x) || x <= 0) throw new Error('Wpisz datę i kwotę.'); await ins('loan_events', { kind: 'overpayment', date_from: d.value, amount: x, effect: ef.value }); }); }],
    ['Zawieszenie', () => { const a = dateIn(t0), b = dateIn(''), ty = el('select', {}, ...opts(SUSP, 'statutory')), ex = el('input', { type: 'checkbox' });
      act('Zawieszenie spłaty', [...fld('Od (data)', a), ...fld('Do (data)', b), ...fld('Rodzaj', ty), el('label', {}, ex, 'Wydłuż okres (dla karencji kapitału)')], async () => { if (!a.value || !b.value || b.value < a.value) throw new Error('Podaj poprawny zakres dat.'); await ins('loan_events', { kind: 'suspension', date_from: a.value, date_to: b.value, effect: ty.value, extend_term: ex.checked }); }); }],
    ['Korekta z banku', () => { const d = dateIn(t0), i = numIn(''), r = numIn(''), b = numIn('');
      act('Korekta z banku', [el('p', { class: 'muted' }, 'Wpisz wartości z harmonogramu banku dla wybranej raty. Wypełnij tylko to, co znasz.'), ...fld('Data raty', d), ...fld('Odsetki (zł)', i), ...fld('Rata (zł)', r), ...fld('Saldo po racie (zł)', b)], async () => {
        const n = [i, r, b].map(x => num(x.value)); if (!d.value || n.every(x => x === null) || n.some(x => x !== null && (bad(x) || x < 0))) throw new Error('Wpisz datę i co najmniej jedną wartość.');
        await ins('loan_events', { kind: 'override', date_from: d.value, interest: n[0], payment: n[1], balance_after: n[2] }); }); }],
    ['Koszt', () => { const nm = txtIn('', 'np. Ubezpieczenie'), kd = el('select', {}, ...opts({ monthly: 'Miesięczny', one_time: 'Jednorazowy' }, 'monthly')), am = numIn(''), a = dateIn(t0), b = dateIn(''), ds = el('input', { type: 'checkbox', checked: true });
      act('Koszt kredytu', [...fld('Nazwa', nm), ...fld('Rodzaj', kd), ...fld('Kwota (zł)', am), ...fld('Od (data zapłaty)', a), ...fld('Do (dla miesięcznego, opcjonalnie)', b), el('label', {}, ds, 'Płatny także w czasie zawieszenia')], async () => {
        const x = num(am.value); if (!nm.value.trim() || x === null || bad(x) || x < 0 || !a.value) throw new Error('Uzupełnij nazwę, kwotę i datę.');
        await ins('loan_costs', { name: nm.value.trim(), kind: kd.value, amount: x, from_on: a.value, to_on: b.value || null, during_suspension: ds.checked }); }); }]];

  root.replaceChildren(
    el('section', { class: 'card hero' }, el('h2', {}, loan.name), el('p', { class: 'muted' }, s.currentBalance === 0 ? 'Spłacony' : 'Do spłaty'), el('div', { class: 'big' }, money(s.currentBalance)),
      el('div', { class: 'stats' }, stat('Oprocentowanie', pct(s.currentRate)), stat('Najbliższa rata', s.paymentsLeft ? m2(s.nextPayment) : '-'), stat('Pozostało rat', String(s.paymentsLeft)), stat('Koniec spłaty', pl(s.endDate))),
      s.ok ? null : el('p', { class: 'muted' }, 'Przy tych danych rata nie pokrywa odsetek. Sprawdź parametry.'), el('p', { class: 'muted' }, 'Wynik to szacunek, a przyszłość liczy się przy ostatniej znanej stopie.')),
    el('div', { class: 'actions' }, ...actions.map(([t, f]) => el('button', { class: 'btn ghost', onclick: f }, t))),
    el('section', { class: 'card' }, el('h2', {}, 'Koszt kredytu'), el('ul', { class: 'list' },
      el('li', {}, el('span', {}, 'Odsetki zapłacone'), el('strong', {}, m2(s.interestPaid))), el('li', {}, el('span', {}, 'Odsetki do końca'), el('strong', {}, m2(s.interestLeft))),
      el('li', {}, el('span', {}, 'Odsetki razem'), el('strong', {}, m2(s.interestTotal))), ...adj.map(([n, v]) => el('li', {}, el('span', {}, `w tym ${n}`), el('strong', {}, m2(v)))),
      el('li', {}, el('span', {}, 'Inne koszty'), el('strong', {}, m2(s.feesTotal))), el('li', {}, el('span', {}, 'Razem'), el('strong', {}, m2(s.totalCost))),
      s.overpaidTotal ? el('li', {}, el('span', {}, 'Nadpłacono kapitał'), el('strong', {}, m2(s.overpaidTotal))) : '')),
    el('section', { class: 'card' }, el('h2', {}, 'Oprocentowanie dziś'), el('ul', { class: 'list' }, ...comps.map(([n, v]) => el('li', {}, el('span', {}, n), el('strong', {}, v))))),
    el('section', { class: 'card' }, el('h2', {}, 'Harmonogram'), ysel, sched),
    el('details', { class: 'card' }, el('summary', {}, `Historia zmian (${hist.length})`),
      ...hist.map(h => el('div', { class: 'item' }, el('strong', {}, pl(h.d)), el('div', { class: 'muted' }, h.txt), el('button', { class: 'btn danger sm', onclick: async () => {
        if (!confirm('Usunąć ten wpis?')) return; const { error } = await sb.from(h.t).delete().eq('id', h.id); if (error) toast(error.message); else again(); } }, 'Usuń')))),
    el('details', { class: 'card' }, el('summary', {}, 'Zarządzaj kredytem'), el('div', { class: 'row' },
      el('button', { class: 'btn ghost', onclick: () => loanDialog(loan, again) }, 'Edytuj parametry'),
      el('button', { class: 'btn ghost', onclick: async () => {
        try { if (!loan.position_id) throw new Error('Powiąż kredyt z pozycją w Portfelu (Edytuj parametry).');
          const e1 = (await sb.from('position_values').upsert({ position_id: loan.position_id, as_of: t0, amount: s.currentBalance }, { onConflict: 'position_id,as_of' })).error; if (e1) throw e1;
          const e2 = (await sb.from('rate_periods').upsert({ position_id: loan.position_id, valid_from: t0, rate: s.currentRate }, { onConflict: 'position_id,valid_from' })).error; if (e2) throw e2;
          const e3 = (await sb.from('positions').update({ monthly_payment: s.nextPayment, loan_end_on: s.endDate }).eq('id', loan.position_id)).error; if (e3) throw e3;
          toast('Zapisano saldo, stopę i ratę w Portfelu.'); } catch (err) { toast(err.message); } } }, 'Zapisz stan do Portfela'),
      el('button', { class: 'btn danger', onclick: async () => { if (!confirm('Usunąć kredyt wraz z całą historią?')) return; const { error } = await sb.from('loans').delete().eq('id', id); if (error) toast(error.message); else openLoans(true); } }, 'Usuń kredyt'))));
}
window.SK.openLoans = openLoans;
})();
