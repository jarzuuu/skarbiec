(() => {
'use strict';
const { el, state } = window.SK;
const { fld, opts, money, num, load, calc } = window.SK.ui;
const view = document.getElementById('view');
const back = to => el('button', { class: 'btn ghost', onclick: () => window.SK.go(to) }, '← ' + (to === 'kalk' ? 'Kalkulatory' : 'Start'));
const inp = (ph, v) => el('input', { type: 'text', inputmode: 'decimal', placeholder: ph || '', value: v ?? '' });
const bad = v => v === null || isNaN(v);
const plural = (n, a, b, c) => (n === 1 ? a : n % 10 >= 2 && n % 10 <= 4 && !(n % 100 >= 12 && n % 100 <= 14) ? b : c);
const dur = m => { const y = Math.floor(m / 12), r = m % 12; return [y ? `${y} ${plural(y, 'rok', 'lata', 'lat')}` : '', r ? `${r} mies.` : ''].filter(Boolean).join(' ') || '0 mies.'; };
const monthsTo = d => { const t = new Date(), e = new Date(d + 'T12:00:00'); return (e.getFullYear() - t.getFullYear()) * 12 + e.getMonth() - t.getMonth(); };
const num0 = v => { const n = num(v); return n === null ? 0 : n; };

// Symulacja miesiąc po miesiącu (raty równe). o: B saldo, n miesiące, R stopa %, ch zmiany stopy, lump, extra, base = raty bazowe (tryb skracania)
function simulate(o) {
  const ann = (b, r, k) => (k <= 0 ? b * (1 + r) : r === 0 ? b / k : b * r / (1 - Math.pow(1 + r, -k)));
  const useBase = !!o.base;
  let bal = o.B - o.lump, r = o.R / 1200, month = 0, interest = 0, paid = o.lump;
  let P = useBase ? o.base[0] : ann(bal, r, o.n);
  const pays = [];
  while (bal > 0.5 && month < 1200) {
    month++;
    const c = o.ch.find(x => x.m === month);
    if (c) { r = c.rate / 1200; if (!useBase) P = ann(bal, r, o.n - month + 1); }
    if (useBase) P = o.base[Math.min(month, o.base.length) - 1];
    const int = bal * r; let p = P + o.extra; if (p > bal + int) p = bal + int;
    bal -= p - int; interest += int; paid += p; pays.push(P);
  }
  return { months: month, interest, paid, pays, first: pays[0], ok: bal <= 0.5 };
}

async function prep() {
  try { await load(); return { c: calc(), loans: state.data.positions.filter(p => p.is_liability) }; } catch { return { c: null, loans: [] }; }
}

async function overpay() {
  state.tab = 'kalk';
  const root = el('div', {}, el('p', { class: 'muted' }, 'Wczytuję…'));
  view.replaceChildren(back('kalk'), el('h1', {}, 'Nadpłata kredytu'), root);
  const { c, loans } = await prep();
  const sel = el('select', {}, el('option', { value: '' }, 'Wpisz ręcznie'), ...loans.map(p => el('option', { value: p.id }, p.name)));
  const bal = inp('Saldo do spłaty'), rate = inp('% rocznie'), months = inp('Liczba miesięcy'), lump = inp('0'), extra = inp('0');
  const mode = el('select', {}, ...opts({ shorten: 'Skrócić okres kredytu', reduce: 'Zmniejszyć ratę' }, 'shorten'));
  const chBox = el('div'), out = el('div'), note = el('p', { class: 'muted' }), changes = [];
  function addChange(m, r) {
    const mi = inp('Od miesiąca nr', m), ri = inp('Nowa stopa %', r), o = { m: mi, r: ri };
    const row = el('div', { class: 'row' }, mi, ri, el('button', { class: 'btn ghost sm', type: 'button', onclick: () => { changes.splice(changes.indexOf(o), 1); row.remove(); compute(); } }, 'Usuń'));
    changes.push(o); chBox.append(row); [mi, ri].forEach(i => i.addEventListener('input', compute));
  }
  sel.addEventListener('change', () => {
    const p = loans.find(x => x.id === sel.value); note.textContent = ''; if (!p || !c) return;
    const v = c.latest[p.id], r = c.rate[p.id];
    if (v) bal.value = v.amount; if (r) rate.value = r.rate;
    if (p.loan_end_on && monthsTo(p.loan_end_on) > 0) months.value = monthsTo(p.loan_end_on);
    note.textContent = p.monthly_payment ? `Rata zapisana w Portfelu: ${money(p.monthly_payment)}.` : '';
    compute();
  });
  function compute() {
    const B = num(bal.value), R = num(rate.value), n = Math.round(num0(months.value)), L = num0(lump.value), X = num0(extra.value);
    if (bad(B) || bad(R) || B <= 0 || R < 0 || R > 100 || n < 1 || bad(L) || bad(X) || L < 0 || X < 0 || L >= B) { out.replaceChildren(el('p', { class: 'muted' }, 'Uzupełnij saldo, oprocentowanie i okres (nadpłata jednorazowa musi być mniejsza niż saldo).')); return; }
    const ch = changes.map(x => ({ m: Math.round(num0(x.m.value)), rate: num(x.r.value) })).filter(x => x.m >= 1 && !bad(x.rate) && x.rate >= 0);
    const base = simulate({ B, n, R, ch, lump: 0, extra: 0 });
    const sc = simulate({ B, n, R, ch, lump: L, extra: X, base: mode.value === 'shorten' || (L === 0) ? base.pays : null });
    if (!base.ok || !sc.ok) { out.replaceChildren(el('p', {}, 'Przy tych założeniach rata nie pokrywa odsetek. Sprawdź dane.')); return; }
    const saving = base.interest - sc.interest, shorter = base.months - sc.months;
    out.replaceChildren(
      el('section', { class: 'card result' }, el('p', { class: 'muted' }, 'Szacowana oszczędność na odsetkach'), el('div', { class: 'big' }, money(Math.max(0, saving))),
        shorter > 0 ? el('p', {}, `Kredyt krótszy o ${dur(shorter)}.`) : null,
        mode.value === 'reduce' && L > 0 ? el('p', {}, `Rata spada z ${money(base.first)} do ${money(sc.first)}.`) : null,
        el('p', { class: 'muted' }, 'To szacunek: zależy od przyszłych stóp i zasad banku.')),
      el('section', { class: 'card' }, el('ul', { class: 'list' },
        el('li', {}, el('span', {}, 'Bez nadpłaty'), el('span', {}, `${dur(base.months)}, odsetki ${money(base.interest)}, rata ${money(base.first)}`)),
        el('li', {}, el('span', {}, 'Z nadpłatą'), el('span', {}, `${dur(sc.months)}, odsetki ${money(sc.interest)}, rata ${money(sc.first)}`))),
        el('details', {}, el('summary', {}, 'Założenia i parametry'),
          el('p', {}, `Saldo ${money(B)}, stopa ${R}%, okres ${n} mies., nadpłata jednorazowa ${money(L)}, miesięczna ${money(X)}${ch.length ? ', zmiany stopy: ' + ch.map(x => `od mies. ${x.m}: ${x.rate}%`).join('; ') : ''}.`),
          el('p', { class: 'muted' }, 'Raty równe (annuitetowe), naliczanie odsetek co miesiąc. Zmiana stopy przelicza ratę na pozostały okres. Bez prowizji i opłat za wcześniejszą spłatę. W trybie skracania płacisz dotychczasową ratę plus nadpłatę. Rata liczona tu może się różnić od rzeczywistej, bo bank stosuje własne zasady zaokrągleń i liczenia dni.'))));
  }
  [bal, rate, months, lump, extra].forEach(i => i.addEventListener('input', compute)); mode.addEventListener('change', compute);
  root.replaceChildren(el('section', { class: 'card' }, ...fld('Kredyt z Portfela', sel), note, ...fld('Saldo do spłaty (zł)', bal), ...fld('Oprocentowanie (% rocznie)', rate), ...fld('Pozostały okres (miesiące)', months),
    el('h2', {}, 'Zmiany stopy (opcjonalnie)'), el('p', { class: 'muted' }, 'Dodaj, od którego miesiąca kredyt będzie miał inną stopę.'), chBox, el('button', { class: 'btn ghost sm', type: 'button', onclick: () => addChange('', '') }, 'Dodaj zmianę stopy'),
    el('h2', {}, 'Nadpłata'), ...fld('Jednorazowa, teraz (zł)', lump), ...fld('Jednorazowa nadpłata ma', mode), ...fld('Miesięczna, co miesiąc (zł)', extra)), out);
  compute();
}

async function koszt() {
  state.tab = 'kalk';
  const root = el('div', {}, el('p', { class: 'muted' }, 'Wczytuję…'));
  view.replaceChildren(back('kalk'), el('h1', {}, 'Koszt pieniądza'), root);
  const { c, loans } = await prep();
  let cash = 0, lrate = '', lbal = 0;
  if (c) {
    for (const p of state.data.positions) { const v = c.latest[p.id]; if (((state.data.classes || []).find(x => x.id === p.class_id) || {}).key === 'cash' && p.include_in_net && v && (!c.rate[p.id] || Number(c.rate[p.id].rate) === 0)) cash += Number(v.amount); }
    for (const p of loans) { const r = c.rate[p.id]; if (r && Number(r.rate) > Number(lrate || 0)) lrate = r.rate; if (c.latest[p.id]) lbal += Number(c.latest[p.id].amount); }
  }
  const k = inp('Kwota', cash || ''), infl = inp('% rocznie'), bond = inp('% rocznie'), lr = inp('% rocznie', lrate), lb = inp('Saldo kredytu', lbal || '');
  const out = el('div');
  function compute() {
    const K = num(k.value), I = num(infl.value), Bd = num(bond.value), L = num(lr.value), LB = num(lb.value);
    if (bad(K) || K <= 0) { out.replaceChildren(el('p', { class: 'muted' }, 'Wpisz kwotę, którą trzymasz bez oprocentowania.')); return; }
    const rows = [];
    if (!bad(I)) rows.push(['Strata realna na koncie bez odsetek', -K * I / 100]);
    if (!bad(Bd) && !bad(I)) rows.push(['Realny zysk z obligacji (przed podatkiem)', K * (Bd - I) / 100]);
    if (!bad(L)) rows.push(['Oszczędność odsetek przy nadpłacie kredytu', Math.min(K, bad(LB) || LB <= 0 ? K : LB) * L / 100]);
    if (!rows.length) { out.replaceChildren(el('p', { class: 'muted' }, 'Uzupełnij inflację, oprocentowanie obligacji lub kredytu.')); return; }
    const best = rows.slice(1).sort((a, b) => b[1] - a[1])[0] || rows[0];
    out.replaceChildren(el('section', { class: 'card result' }, el('p', { class: 'muted' }, 'W skali roku, szacunkowo'),
      el('ul', { class: 'list' }, ...rows.map(r => el('li', {}, el('span', {}, r[0]), el('strong', {}, (r[1] > 0 ? '+' : '') + money(r[1]))))),
      rows.length > 1 ? el('p', {}, `Najwięcej daje: ${best[0].toLowerCase()}.`) : null,
      el('p', { class: 'muted' }, 'Szacunek uproszczony: bez podatku od zysków, bez opłat i bez ryzyka. Obligacje i kredyt mają różne warunki, a nadpłata zmniejsza płynność.')));
  }
  [k, infl, bond, lr, lb].forEach(i => i.addEventListener('input', compute));
  root.replaceChildren(el('section', { class: 'card' }, el('p', { class: 'muted' }, cash ? 'Kwota policzona z Twoich kont bez oprocentowania, możesz ją zmienić.' : 'Wpisz ręcznie lub dodaj konta w Portfelu.'),
    ...fld('Środki bez oprocentowania (zł)', k), ...fld('Inflacja (% rocznie)', infl), ...fld('Oprocentowanie obligacji (% rocznie)', bond), ...fld('Oprocentowanie kredytu (% rocznie)', lr), ...fld('Saldo kredytu (zł, opcjonalnie)', lb)), out);
  compute();
}

function menu() {
  const item = (t, d, fn) => el('section', { class: 'card' }, el('h2', {}, t), el('p', { class: 'muted' }, d), el('button', { class: 'btn', onclick: fn }, 'Otwórz'));
  view.append(el('h1', {}, 'Kalkulator'), el('p', { class: 'muted' }, 'Obliczenia liczone lokalnie w przeglądarce. Nic nie jest wysyłane na zewnątrz.'),
    item('Nadpłata kredytu', 'Ile oszczędzisz na odsetkach i o ile skrócisz kredyt albo zmniejszysz ratę, także przy zmiennej stopie.', overpay),
    item('Koszt pieniądza', 'Ile tracisz na koncie bez odsetek, a ile dają obligacje albo nadpłata kredytu.', koszt),
    window.SK.showGroups ? item('Rozliczenia grupowe', 'Podział rachunku na kilka osób: kto zapłacił, kto bierze udział i kto komu ile oddaje.', () => window.SK.showGroups()) : '',
    window.SK.openPit ? item('Rozliczenie PIT', 'Osobno czy wspólnie z małżonkiem, dzieci, ulgi i działalność. Pokazuje podatek, zwrot lub dopłatę oraz ile oszczędzisz wpłatą na IKZE.', () => window.SK.openPit()) : '',
    window.SK.openIkze ? item('IKZE: opłacalność długoterminowa', 'Zwrot z PIT, wartość po wypłacie i porównanie z IKE oraz zwykłą inwestycją, z limitami i stawkami z Twojej paczki parametrów.', () => window.SK.openIkze()) : '',
    window.SK.openLoans ? item('Kredyt: harmonogram', 'Pełny harmonogram ze zmienną stopą, dodatkami, nadpłatami i zawieszeniami spłaty.', () => window.SK.openLoans()) : '',
    el('div', { class: 'card empty' }, el('p', { class: 'muted' }, 'Kalkulator obligacji i refinansowanie kredytu: wkrótce.')));
}
window.SK.views.kalk = menu;
})();
