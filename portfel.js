(() => {
'use strict';
const { el, toast, sb, state, store } = window.SK;
const view = document.getElementById('view');
const money = n => new Intl.NumberFormat('pl-PL', { style: 'currency', currency: 'PLN', maximumFractionDigits: 0 }).format(n);
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
const daysAgo = d => Math.max(0, Math.round((Date.now() - new Date(d + 'T12:00:00')) / 864e5));
const num = s => { const t = String(s).trim().replace(',', '.'); return t === '' ? null : Number(t); };
const LIAB = ['mortgage', 'cash_loan', 'other_loan'];
const KINDS = { cash: 'Gotówka i konta', deposit: 'Lokaty', wrapper: 'Pokrowiec', bonds: 'Obligacje', investment: 'Inwestycje (akcje, ETF)', real_estate: 'Nieruchomości', mortgage: 'Kredyt hipoteczny', cash_loan: 'Kredyt gotówkowy', other_loan: 'Inne zobowiązanie' };
const WRAP = { ike: 'IKE', ikze: 'IKZE', ppe: 'PPE', ppk: 'PPK', oki: 'OKI', pepp: 'PEPP', other: 'Inny' };
const SUB = { deposit: 'Lokata', savings_account: 'Konto oszczędnościowe', ots: 'OTS (3-miesięczne)', ror: 'ROR (roczne)', dor: 'DOR (2-letnie)', tos: 'TOS (3-letnie)', coi: 'COI (4-letnie, inflacyjne)', edo: 'EDO (10-letnie, inflacyjne)', ros: 'ROS (6-letnie, rodzinne)', rod: 'ROD (12-letnie, rodzinne)', corp_bond: 'Obligacje korporacyjne', other: 'Inne' };
const USE = { own_home: 'Własna, w której mieszkam', rental: 'Na wynajem', held: 'Trzymana, bez najmu (np. inwestycja, grunt)' };
const BEH_LABEL = { interest: 'Oprocentowane', idle: 'Nie pracują (0% lub brak stopy)', market: 'Rynkowe', rental: 'Nieruchomości na wynajem', own_home: 'Nieruchomość własna (zamieszkana)', held: 'Nieruchomość trzymana, bez najmu', re_unset: 'Nieruchomości (bez wskazania)', manual: 'Wartość ręczna' };
const cls = id => ((state.data && state.data.classes) || []).find(c => c.id === id);
const clsName = id => (cls(id) ? cls(id).name : 'Inne');
const hasRate = p => p.is_liability || (cls(p.class_id) && cls(p.class_id).behaviour === 'interest');
const helpKey = p => (p.wrapper_type && HELP[p.wrapper_type] ? p.wrapper_type : cls(p.class_id) && HELP[cls(p.class_id).key] ? cls(p.class_id).key : null);
const ROLES = { emergency_fund: 'Poduszka finansowa', retirement: 'Emerytura', long_term: 'Inwestycja długoterminowa', children: 'Dzieci', education: 'Edukacja', goal: 'Cel', current: 'Bieżące', none: 'Bez roli' };

// Słownik objaśnień ("?"). Informacje ogólne; limity i zasady zmieniają się, więc nie podajemy kwot.
const HELP_DATE = '2026-11';
const HELP = {
  crypto: ['Kryptowaluty', 'Bitcoin i inne kryptowaluty. Wartość mocno się zmienia, więc wpisuj aktualną wartość na dzień. Bez oprocentowania. Pamiętaj, że to aktywa o wysokim ryzyku, a ich opodatkowanie ma osobne zasady.'],
  wrapper: ['Pokrowiec', 'To opakowanie podatkowe, np. IKE czy IKZE. Nie jest rodzajem aktywa: w środku mogą leżeć obligacje, akcje, ETF-y albo środki na rachunku. Dodaj osobne pozycje dla różnych aktywów i przypisz im ten sam pokrowiec.'],
  deposits_bonds: ['Lokaty i obligacje', 'Aktywa oprocentowane: lokaty, konta oszczędnościowe i obligacje, także skarbowe (np. inflacyjne czy rodzinne). Wpisz rodzaj i datę zapadalności, a stopę możesz aktualizować w czasie.'],
  stocks_etf: ['Akcje i ETF-y', 'Akcje, ETF-y i fundusze. Wartość zmienia się z rynkiem, więc wpisujesz cyklicznie aktualną wartość, bez oprocentowania.'],
  gold: ['Złoto', 'Złoto fizyczne lub papierowe. Wpisz aktualną wartość. W przyszłości możemy ją liczyć z wagi i ceny publikowanej przez NBP.'],
  commodities: ['Inne surowce', 'Np. srebro lub inne surowce. Wartość wpisujesz ręcznie.'],
  collectibles: ['Antyki i kolekcje', 'Przedmioty kolekcjonerskie, których wartość szacujesz sam. Nie wlicza się ich do płynnych oszczędności, więc przypisz im odpowiednią rolę.'],
  holding: ['Co jest w środku', 'Oprocentowane (konto, lokata, obligacje) mają stopę procentową. Akcje, ETF i fundusze mają wartość rynkową, więc podajesz tylko aktualną wartość, bez oprocentowania. Jeśli w pokrowcu jest kilka rzeczy, wybierz przeważającą albo załóż osobne pozycje, np. IKE ETF i IKE obligacje.'],
  etf: ['ETF', 'Fundusz notowany na giełdzie, który odwzorowuje np. indeks akcji. Jego wartość zmienia się z rynkiem i nie ma stałego oprocentowania.'],
  stocks: ['Akcje', 'Udziały w spółkach. Wartość zależy od rynku, bez oprocentowania. Wpisuj aktualną wartość.'],
  funds: ['Fundusze', 'Fundusze inwestycyjne (akcyjne, mieszane, obligacji) mają wartość zmieniającą się z rynkiem. Oprocentowania nie wpisujesz.'],
  market_mix: ['Mieszane rynkowe', 'Portfel z akcji, ETF i funduszy. Wartość rynkowa, bez oprocentowania.'],
  ike: ['IKE', 'Indywidualne Konto Emerytalne to długoterminowe oszczędzanie na emeryturę. Po spełnieniu warunków (m.in. wieku) zyski nie podlegają podatkowi od zysków kapitałowych. Roczny limit wpłat ustalany jest co roku.'],
  ikze: ['IKZE', 'Indywidualne Konto Zabezpieczenia Emerytalnego: wpłaty (w rocznym limicie) można odliczyć od podstawy opodatkowania, a wypłata po spełnieniu warunków jest opodatkowana niskim, zryczałtowanym podatkiem. Opłaca się głównie przy wyższych progach podatkowych.'],
  ppe: ['PPE', 'Pracowniczy Program Emerytalny to oszczędzanie na emeryturę organizowane przez pracodawcę. Składki płaci pracodawca, czasem także pracownik.'],
  ppk: ['PPK', 'Pracownicze Plany Kapitałowe: oszczędzają wspólnie pracownik, pracodawca i państwo (dopłaty). Środki są przeznaczone na starość, a wypłata na preferencyjnych zasadach jest możliwa po 60. roku życia.'],
  oki: ['OKI', 'Osobiste Konto Inwestycyjne to forma długoterminowego inwestowania z preferencją podatkową. Zasady i dostępność sprawdź w aktualnych przepisach i u wybranego dostawcy.'],
  pepp: ['PEPP', 'Paneuropejski Produkt Emerytalny to dobrowolny, przenośny między krajami UE produkt emerytalny.'],
  cash: ['Gotówka i konta', 'Środki na kontach i w gotówce. Na kontach nieoprocentowanych tracisz w czasie realnie, bo inflacja zjada wartość pieniędzy. Wpisz oprocentowanie 0, aby później porównać to z obligacjami lub kredytem.'],
  deposit: ['Lokaty', 'Środki zablokowane w banku na ustalony czas z określonym oprocentowaniem.'],
  bonds: ['Obligacje', 'Pożyczasz pieniądze państwu lub firmie i dostajesz odsetki. Oprocentowanie bywa stałe albo powiązane z inflacją. Wpisuj aktualną wartość i stopę, a historię stóp aplikacja zachowa.'],
  investment: ['Inwestycje (akcje, ETF)', 'Akcje, ETF i fundusze. Wartość zmienia się z rynkiem, więc wpisuj ją cyklicznie na dzień. Nie podajesz oprocentowania.'],
  real_estate: ['Nieruchomości', 'Szacunkowa wartość mieszkania lub domu. Wystarczy wartość zaokrąglona, aktualizowana raz na jakiś czas.'],
  emergency_fund: ['Poduszka finansowa', 'Rezerwa na nagłe wydatki i utratę dochodu. Zwykle kilka miesięcy kosztów życia, trzymana w bezpiecznej, łatwo dostępnej formie.'],
  retirement: ['Emerytura', 'Środki przeznaczone na życie po zakończeniu pracy, np. IKE, IKZE, PPK, PPE.'],
  include_in_net: ['Wliczanie do majątku netto', 'Odznacz, jeśli pozycja nie ma wpływać na sumę majątku (np. środki, które są tylko przechowywane dla kogoś).']
};
function help(key) {
  return el('button', { type: 'button', class: 'help', 'aria-label': 'Co to jest?', onclick: () => {
    if (window.SK.glossary && window.SK.glossary[key] && window.SK.showTerm) { window.SK.showTerm(key); return; }
    const [t, x] = HELP[key];
    const d = el('dialog', {}, el('h2', {}, t), el('p', {}, x),
      el('p', { class: 'muted' }, `Informacja ogólna, nie porada. Opis z ${HELP_DATE}; limity i zasady się zmieniają, sprawdź aktualne przepisy.`),
      el('button', { class: 'btn', onclick: () => { d.close(); d.remove(); } }, 'Zamknij'));
    document.body.append(d); d.showModal();
  } }, '?');
}

// ---------- dane ----------
async function load() {
  if (state.offline) { const c = store.get('data'); state.data = c ? JSON.parse(c) : { positions: [], values: [], rates: [], classes: [] }; return; }
  const [p, v, r, k] = await Promise.all([
    sb.from('positions').select('*').eq('is_archived', false).order('created_at'),
    sb.from('position_values').select('position_id,as_of,amount').order('as_of', { ascending: false }),
    sb.from('rate_periods').select('position_id,valid_from,rate').order('valid_from', { ascending: false }),
    sb.from('asset_classes').select('*').order('sort_order')]);
  const err = p.error || v.error || r.error || k.error; if (err) throw err;
  state.data = { positions: p.data, values: v.data, rates: r.data, classes: k.data };
  if (store.get('offline') !== '0') store.set('data', JSON.stringify(state.data));
}
function calc() {
  const D = state.data, latest = {}, rate = {};
  for (const v of D.values) if (!(v.position_id in latest)) latest[v.position_id] = v;
  for (const r of D.rates) if (!(r.position_id in rate)) rate[r.position_id] = r;
  let assets = 0, debt = 0, newest = '', excluded = 0, reTotal = 0; const hideRE = store.get('charts_re') !== '1'; const byClass = {}, byRole = {}, byWrap = {}, byBeh = {};
  for (const p of D.positions) {
    const v = latest[p.id]; if (!v) continue;
    if (v.as_of > newest) newest = v.as_of;
    if (!p.include_in_net) { excluded++; continue; }
    const a = Number(v.amount);
    if (p.is_liability) debt += a;
    else {
      assets += a; const k = cls(p.class_id), re = !!k && k.key === 'real_estate'; if (re) reTotal += a;
      if (!(re && hideRE)) {
        const add = (o, key) => { o[key] = (o[key] || 0) + a; }; add(byClass, p.class_id); add(byRole, p.role || 'none'); add(byWrap, p.wrapper_type || 'none');
        const bh = (k && k.behaviour) || 'manual', rt = rate[p.id];
        add(byBeh, re ? ({ rental: 'rental', own_home: 'own_home', held: 'held' }[p.usage] || 're_unset') : bh === 'interest' && !(rt && Number(rt.rate) > 0) ? 'idle' : bh);
      }
    }
  }
  return { latest, rate, assets, debt, net: assets - debt, byClass, byRole, byWrap, byBeh, newest, excluded, reTotal, hideRE };
}
const refresh = () => window.SK.go(state.tab);

// ---------- okno z formularzem ----------
function modal(title, fields, save, after) {
  const d = el('dialog', {});
  const close = () => { d.close(); d.remove(); };
  const f = el('form', { onsubmit: async e => {
    e.preventDefault();
    const b = f.querySelector('.save'); b.disabled = true;
    try { await save(); close(); (after || refresh)(); } catch (err) { toast(err.message || 'Nie udało się zapisać.'); } finally { b.disabled = false; }
  } }, el('h2', {}, title), fields,
    el('div', { class: 'row' }, el('button', { class: 'btn save', type: 'submit' }, 'Zapisz'), el('button', { class: 'btn ghost', type: 'button', onclick: close }, 'Anuluj')));
  d.append(f); document.body.append(d); d.showModal();
}
const fld = (label, node, helpKey) => [el('label', {}, label, helpKey ? help(helpKey) : null), node];
const opts = (obj, sel) => Object.entries(obj).map(([k, l]) => el('option', { value: k, selected: k === sel }, l));
const looksLikeNumber = s => /\d{12,}/.test(String(s).replace(/[\s-]/g, ''));

function posDialog(p) {
  const classes = (state.data.classes || []).filter(c => !c.is_hidden || (p && p.class_id === c.id));
  const name = el('input', { type: 'text', maxlength: 80, value: p ? p.name : '', placeholder: 'np. Konto główne' });
  const kind = el('select', {},
    el('optgroup', { label: 'Aktywa' }, ...classes.map(c => el('option', { value: 'class:' + c.id, selected: !!p && !p.is_liability && p.class_id === c.id }, c.name))),
    el('optgroup', { label: 'Zobowiązania' }, ...LIAB.map(k => el('option', { value: k, selected: !!p && p.kind === k }, KINDS[k]))));
  const wrap = el('select', {}, el('option', { value: '' }, 'Brak'), ...opts(WRAP, p?.wrapper_type));
  const owner = el('input', { type: 'text', maxlength: 30, value: p?.owner_label || '', placeholder: 'np. Ja, Partner' });
  const sub = el('select', {}, el('option', { value: '' }, 'Wybierz'), ...opts(SUB, p?.subtype));
  const payout = el('select', {}, el('option', { value: '' }, 'Nie dotyczy'), ...opts({ capitalizing: 'Odsetki kapitalizowane', paying: 'Odsetki wypłacane' }, p?.payout));
  const mat = el('input', { type: 'date', value: p?.maturity_on || '' });
  const role = el('select', {}, el('option', { value: '' }, 'Bez roli'), ...opts(Object.fromEntries(Object.entries(ROLES).filter(([k]) => k !== 'none')), p?.role));
  const note = el('textarea', { maxlength: 500, rows: 3, placeholder: 'Opcjonalnie, bez numerów kont i polis' }); note.value = p?.note || '';
  const pay = el('input', { type: 'text', inputmode: 'decimal', value: p?.monthly_payment ?? '' });
  const end = el('input', { type: 'date', value: p?.loan_end_on || '' });
  const inc = el('input', { type: 'checkbox', checked: p ? p.include_in_net : true });
  const amount = el('input', { type: 'text', inputmode: 'decimal', placeholder: 'Kwota zaokrąglona' });
  const date = el('input', { type: 'date', value: today() });
  const rate = el('input', { type: 'text', inputmode: 'decimal', placeholder: '% rocznie, 0 dla konta bez odsetek' });
  const ownerBox = el('div', {}, ...fld('Czyj pokrowiec', owner));
  const wrapBox = el('div', {}, ...fld('Pokrowiec (opcjonalnie)', wrap, 'wrapper'), ownerBox);
  const bondBox = el('div', {}, ...fld('Rodzaj', sub), ...fld('Odsetki', payout), ...fld('Data zapadalności', mat));
  const loanBox = el('div', {}, ...fld('Miesięczna rata', pay), ...fld('Planowany koniec', end));
  const use = el('select', {}, el('option', { value: '' }, 'Nie wybrano'), ...opts(USE, p?.usage));
  const useBox = el('div', {}, ...fld('Jak jest wykorzystywana', use));
  const rateBox = el('div', {}, ...fld('Oprocentowanie (opcjonalnie)', rate));
  const kindHelp = el('span', {});
  const cur = () => (kind.value.startsWith('class:') ? classes.find(c => c.id === kind.value.slice(6)) : null);
  const isLiab = () => LIAB.includes(kind.value);
  const sync = () => {
    const c = cur(), liab = isLiab();
    wrapBox.hidden = liab; ownerBox.hidden = liab || !wrap.value; bondBox.hidden = !(c && c.key === 'deposits_bonds'); useBox.hidden = !(c && c.key === 'real_estate');
    loanBox.hidden = !liab; rateBox.hidden = !(liab || c?.behaviour === 'interest');
    kindHelp.replaceChildren(c && HELP[c.key] ? help(c.key) : '');
  };
  kind.addEventListener('change', sync); wrap.addEventListener('change', sync); sync();
  const fields = [...fld('Nazwa', name), el('label', {}, 'Rodzaj', kindHelp), kind, wrapBox, bondBox, useBox, ...fld('Rola środków', role, 'emergency_fund'), loanBox,
    ...fld('Notatka', note), el('label', {}, inc, 'Wliczaj do majątku netto', help('include_in_net'))];
  if (!p) fields.push(el('h2', {}, 'Pierwsza wartość'), ...fld('Wartość na dzień', date), ...fld('Kwota', amount), rateBox);
  modal(p ? 'Edytuj pozycję' : 'Nowa pozycja', fields, async () => {
    if (!name.value.trim()) throw new Error('Wpisz nazwę pozycji.');
    if (looksLikeNumber(name.value + note.value) && !confirm('To wygląda na numer konta lub inny numer. Na pewno zapisać?')) throw new Error('Anulowano.');
    const liab = isLiab(), c = cur(), bond = !bondBox.hidden;
    if (!liab && !c) throw new Error('Wybierz rodzaj pozycji.');
    const body = { name: name.value.trim(), kind: liab ? kind.value : 'asset', class_id: liab ? null : c.id, holding: null,
      wrapper_type: !liab && wrap.value ? wrap.value : null, owner_label: !liab && wrap.value && owner.value.trim() ? owner.value.trim() : null,
      subtype: bond && sub.value ? sub.value : null, payout: bond && payout.value ? payout.value : null, maturity_on: bond && mat.value ? mat.value : null, usage: !useBox.hidden && use.value ? use.value : null,
      role: role.value || null, note: note.value.trim() || null, monthly_payment: liab ? num(pay.value) : null,
      loan_end_on: liab && end.value ? end.value : null, include_in_net: inc.checked };
    if (p) { const { error } = await sb.from('positions').update(body).eq('id', p.id); if (error) throw error; return; }
    const a = num(amount.value); if (a === null || isNaN(a) || a < 0) throw new Error('Wpisz poprawną kwotę.');
    const r = rateBox.hidden ? null : num(rate.value);
    if (r !== null && (isNaN(r) || r < 0 || r > 100)) throw new Error('Oprocentowanie: liczba od 0 do 100.');
    const { data, error } = await sb.from('positions').insert(body).select('id').single(); if (error) throw error;
    const e1 = (await sb.from('position_values').insert({ position_id: data.id, as_of: date.value, amount: a })).error; if (e1) throw e1;
    if (r !== null) { const e2 = (await sb.from('rate_periods').insert({ position_id: data.id, valid_from: date.value, rate: r })).error; if (e2) throw e2; }
  });
}
function valueDialog(p, last, lastRate) {
  const withRate = hasRate(p);
  const amount = el('input', { type: 'text', inputmode: 'decimal', value: last ? last.amount : '' });
  const date = el('input', { type: 'date', value: today() });
  const rate = el('input', { type: 'text', inputmode: 'decimal', placeholder: lastRate ? `Obecnie ${lastRate.rate}% (od ${lastRate.valid_from})` : '% rocznie' });
  const fields = [...fld('Wartość na dzień', date), ...fld(withRate ? 'Kwota' : 'Aktualna wartość', amount)];
  if (withRate) fields.push(...fld('Nowe oprocentowanie od tego dnia (opcjonalnie)', rate));
  else if (cls(p.class_id)?.behaviour === 'market') fields.push(el('p', { class: 'muted' }, 'Wartość rynkowa: wpisz tylko aktualną wartość, bez oprocentowania.'));
  fields.push(el('p', { class: 'muted' }, 'Możesz wpisać datę z przeszłości. Wpis z tą samą datą zostanie zastąpiony.'));
  modal(`Aktualizacja: ${p.name}`, fields, async () => {
    const a = num(amount.value); if (a === null || isNaN(a) || a < 0) throw new Error('Wpisz poprawną kwotę.');
    const e1 = (await sb.from('position_values').upsert({ position_id: p.id, as_of: date.value, amount: a }, { onConflict: 'position_id,as_of' })).error; if (e1) throw e1;
    const r = withRate ? num(rate.value) : null; if (r === null) return;
    if (isNaN(r) || r < 0 || r > 100) throw new Error('Oprocentowanie: liczba od 0 do 100.');
    const e2 = (await sb.from('rate_periods').upsert({ position_id: p.id, valid_from: date.value, rate: r }, { onConflict: 'position_id,valid_from' })).error; if (e2) throw e2;
  });
}

// ---------- klasy aktywów ----------
async function showClasses() {
  state.tab = 'portfel';
  const root = el('div', {}, el('p', { class: 'muted' }, 'Wczytuję…'));
  view.replaceChildren(el('button', { class: 'btn ghost', onclick: () => window.SK.go('portfel') }, '← Portfel'), el('h1', {}, 'Klasy aktywów'), root);
  const { data, error } = await sb.from('asset_classes').select('*').order('sort_order');
  if (error) { root.replaceChildren(el('p', {}, 'Nie udało się wczytać. Sprawdź, czy w bazie uruchomiono SQL 10.')); return; }
  const BEH = { interest: 'oprocentowana (ma stopę)', market: 'rynkowa (sama wartość)', manual: 'wartość ręczna' };
  const dlg = c => {
    const nm = el('input', { type: 'text', maxlength: 40, value: c ? c.name : '' });
    const bh = el('select', {}, ...opts(BEH, c ? c.behaviour : 'manual'));
    modal(c ? 'Edytuj klasę' : 'Własna klasa', [...fld('Nazwa', nm), ...fld('Jak działa', bh), el('p', { class: 'muted' }, 'Oprocentowana pokazuje pole stopy. Rynkowa (np. akcje, złoto, kryptowaluty) i ręczna tylko wartość.')], async () => {
      if (!nm.value.trim()) throw new Error('Wpisz nazwę.');
      const { error: e } = c ? await sb.from('asset_classes').update({ name: nm.value.trim(), behaviour: bh.value }).eq('id', c.id) : await sb.from('asset_classes').insert({ name: nm.value.trim(), behaviour: bh.value });
      if (e) throw e.code === '23505' ? new Error('Taka klasa już istnieje.') : e;
    }, showClasses);
  };
  root.replaceChildren(el('button', { class: 'btn', onclick: () => dlg(null) }, 'Dodaj własną klasę'),
    el('p', { class: 'muted' }, 'Ukryta klasa znika z listy przy dodawaniu pozycji, a jej pozycje zostają.'),
    ...data.map(c => el('div', { class: 'item' }, el('strong', {}, c.name + (c.is_hidden ? ' (ukryta)' : '')), el('div', { class: 'muted' }, BEH[c.behaviour] + (c.key ? '' : ', własna')),
      el('div', { class: 'row' }, el('button', { class: 'btn ghost sm', onclick: () => dlg(c) }, 'Edytuj'),
        el('button', { class: 'btn ghost sm', onclick: async () => { const { error: e } = await sb.from('asset_classes').update({ is_hidden: !c.is_hidden }).eq('id', c.id); if (e) toast(e.message); else showClasses(); } }, c.is_hidden ? 'Pokaż' : 'Ukryj'),
        c.key ? '' : el('button', { class: 'btn danger sm', onclick: async () => { if (!confirm('Usunąć tę klasę?')) return; const { error: e } = await sb.from('asset_classes').delete().eq('id', c.id); if (e) toast('Nie można usunąć: są w niej pozycje.'); else showClasses(); } }, 'Usuń')))));
}

// ---------- paski proporcji ----------
function bars(title, entries) {
  const list = entries.filter(e => e[1] > 0).sort((a, b) => b[1] - a[1]);
  const total = list.reduce((s, e) => s + e[1], 0); if (!total) return '';
  const bar = el('div', { class: 'bar', role: 'img', 'aria-label': title });
  list.forEach((e, i) => { const s = el('span', { class: 'c' + (i % 8) }); s.style.width = (e[1] / total * 100) + '%'; bar.append(s); });
  return el('section', { class: 'card' }, el('h2', {}, title), bar,
    el('ul', { class: 'legend' }, ...list.map((e, i) => el('li', {}, el('i', { class: 'sw c' + (i % 8) }), el('span', {}, e[0]), el('span', { class: 'muted' }, `${Math.round(e[1] / total * 100)}% (${money(e[1])})`)))));
}

// ---------- widoki ----------
async function start() {
  const root = el('div', {}, el('p', { class: 'muted' }, 'Wczytuję…'));
  view.append(el('h1', {}, 'Start'), root);
  try { await load(); } catch { root.replaceChildren(el('p', {}, 'Nie udało się wczytać danych. Sprawdź połączenie.')); return; }
  const c = calc();
  const tile = el('div', {}, ...(await Promise.all([window.SK.goalsTile && window.SK.goalsTile(), window.SK.expenseTile && window.SK.expenseTile(), window.SK.moreTile && window.SK.moreTile()].map(p => Promise.resolve(p).catch(() => null)))).filter(Boolean));
  if (!state.data.positions.length) {
    root.replaceChildren(el('div', { class: 'card empty' }, el('p', {}, 'Dodaj pierwszą pozycję majątku, np. konto lub kredyt.'),
      el('button', { class: 'btn', onclick: () => window.SK.go('portfel') }, 'Przejdź do Portfela')), tile || '');
    return;
  }
  const age = c.newest ? daysAgo(c.newest) : null;
  root.replaceChildren(
    el('section', { class: 'card' }, el('p', { class: 'muted' }, 'Majątek netto'), el('div', { class: 'big' }, money(c.net)),
      el('p', {}, `Aktywa ${money(c.assets)}`), el('p', {}, `Zobowiązania ${money(c.debt)}`),
      age !== null ? el('p', { class: 'muted' }, `Ostatnia aktualizacja wartości: ${age === 0 ? 'dziś' : age + ' dni temu'}.${age > 35 ? ' Warto odświeżyć wpisy.' : ''}`) : null,
      c.reTotal ? el('p', { class: 'muted' }, `W tym nieruchomości: ${money(c.reTotal)} (${Math.round(c.reTotal / c.assets * 100)}% aktywów)`) : null,
      c.excluded ? el('p', { class: 'muted' }, `Poza sumą: ${c.excluded} poz.`) : null,
      el('button', { class: 'btn ghost', onclick: () => window.SK.go('portfel') }, 'Zaktualizuj wartości')),
    c.reTotal ? el('label', { class: 'togg' }, el('input', { type: 'checkbox', checked: c.hideRE, onchange: e => { store.set('charts_re', e.target.checked ? '0' : '1'); window.SK.go('start'); } }), 'Wykresy bez nieruchomości') : '',
    bars('Z czego składa się majątek' + (c.reTotal && c.hideRE ? ' (bez nieruchomości)' : ''), Object.entries(c.byClass).map(([k, v]) => [clsName(k), v])),
    Object.keys(c.byWrap).some(k => k !== 'none') ? bars('Ile w pokrowcach', Object.entries(c.byWrap).map(([k, v]) => [k === 'none' ? 'Poza pokrowcami' : WRAP[k], v])) : '',
    bars('Do czego służą środki', Object.entries(c.byRole).map(([k, v]) => [ROLES[k], v])),
    (() => { const b = bars('Jak pracują środki', Object.entries(c.byBeh).map(([k, v]) => [BEH_LABEL[k], v])); if (b && c.byBeh.idle) b.append(el('p', { class: 'muted' }, `Bez oprocentowania lub bez wpisanej stopy leży ${money(c.byBeh.idle)}. W Kalkulatorze (Koszt pieniądza) sprawdzisz, ile to kosztuje.`)); return b; })(),
    tile || '');
}

async function deletePosition(p, after) {
  if (!confirm(`Usunąć „${p.name}" razem z historią wartości i stóp? Tego nie da się cofnąć.`)) return;
  const { error } = await sb.from('positions').delete().eq('id', p.id);
  if (error) toast(error.message); else (after || refresh)();
}
function historyBlock(p) {
  const hv = state.data.values.filter(x => x.position_id === p.id), hr = state.data.rates.filter(x => x.position_id === p.id);
  const del = (t, col, val) => async () => { if (!confirm('Usunąć ten wpis?')) return; const { error } = await sb.from(t).delete().eq('position_id', p.id).eq(col, val); if (error) toast(error.message); else refresh(); };
  const row = (txt, fn) => el('div', { class: 'item' }, el('span', {}, txt), el('button', { class: 'btn danger sm', disabled: state.offline, onclick: fn }, 'Usuń'));
  return el('details', {}, el('summary', {}, `Historia wpisów (${hv.length + hr.length})`),
    ...hv.map(x => row(`${x.as_of}: ${money(x.amount)}`, del('position_values', 'as_of', x.as_of))), ...hr.map(x => row(`${x.valid_from}: stopa ${x.rate}%`, del('rate_periods', 'valid_from', x.valid_from))));
}
async function showArchived() {
  state.tab = 'portfel';
  const root = el('div', {}, el('p', { class: 'muted' }, 'Wczytuję…'));
  view.replaceChildren(el('button', { class: 'btn ghost', onclick: () => window.SK.go('portfel') }, '← Portfel'), el('h1', {}, 'Zarchiwizowane'), root);
  const { data, error } = await sb.from('positions').select('id,name,class_id,kind,is_liability').eq('is_archived', true).order('name');
  if (error) { root.replaceChildren(el('p', {}, 'Nie udało się wczytać.')); return; }
  root.replaceChildren(el('p', { class: 'muted' }, 'Zarchiwizowane pozycje nie wchodzą do majątku ani wykresów. Możesz je przywrócić albo usunąć na stałe.'),
    data.length ? '' : el('div', { class: 'card empty' }, el('p', {}, 'Brak zarchiwizowanych pozycji.')),
    ...data.map(p => el('div', { class: 'item' }, el('strong', {}, p.name), el('div', { class: 'muted' }, p.is_liability ? KINDS[p.kind] : clsName(p.class_id)),
      el('div', { class: 'row' }, el('button', { class: 'btn ghost sm', onclick: async () => { const { error: e } = await sb.from('positions').update({ is_archived: false }).eq('id', p.id); if (e) toast(e.message); else showArchived(); } }, 'Przywróć'),
        el('button', { class: 'btn danger sm', onclick: () => deletePosition(p, showArchived) }, 'Usuń na stałe')))));
}
async function portfel() {
  const f = { side: 'all', role: '' };
  const listBox = el('div'), root = el('div');
  const add = el('button', { class: 'btn', disabled: state.offline, onclick: () => posDialog(null) }, 'Dodaj pozycję');
  const side = el('select', { onchange: e => { f.side = e.target.value; draw(); } }, ...opts({ all: 'Wszystko', assets: 'Aktywa', debts: 'Zobowiązania' }));
  const role = el('select', { onchange: e => { f.role = e.target.value; draw(); } }, el('option', { value: '' }, 'Każda rola'), ...opts(ROLES));
  root.append(el('div', { class: 'row' }, side, role), listBox);
  view.append(el('h1', {}, 'Portfel'), el('div', { class: 'row' }, add, el('button', { class: 'btn ghost', disabled: state.offline, onclick: showClasses }, 'Klasy aktywów'), el('button', { class: 'btn ghost', disabled: state.offline, onclick: showArchived }, 'Zarchiwizowane'), window.SK.showGoals ? el('button', { class: 'btn ghost', disabled: state.offline, onclick: () => window.SK.showGoals() }, 'Cele') : ''), root);
  listBox.append(el('p', { class: 'muted' }, 'Wczytuję…'));
  try { await load(); } catch { listBox.replaceChildren(el('p', {}, 'Nie udało się wczytać danych.')); return; }
  const c = calc();
  function draw() {
    const items = state.data.positions.filter(p => (f.side === 'all' || (f.side === 'debts') === p.is_liability) && (!f.role || (p.role || 'none') === f.role));
    if (!items.length) { listBox.replaceChildren(el('div', { class: 'card empty' }, el('p', {}, state.data.positions.length ? 'Brak pozycji dla tych filtrów.' : 'Nie masz jeszcze pozycji. Zacznij od konta lub kredytu.'))); return; }
    listBox.replaceChildren(...items.map(p => {
      const v = c.latest[p.id], r = c.rate[p.id];
      return el('article', { class: 'card' },
        el('div', { class: 'pos-head' },
          el('div', {}, el('strong', {}, p.name), el('div', { class: 'muted' }, (p.is_liability ? KINDS[p.kind] : clsName(p.class_id) + (p.subtype ? ', ' + SUB[p.subtype] : '')), helpKey(p) ? help(helpKey(p)) : null),
            p.wrapper_type ? el('span', { class: 'tag' }, WRAP[p.wrapper_type] + (p.owner_label ? ' (' + p.owner_label + ')' : '')) : null,
            p.role ? el('span', { class: 'tag' }, ROLES[p.role]) : null),
          el('div', { class: 'pos-val' }, v ? money(v.amount) : 'brak wartości', v ? el('div', { class: 'muted' }, 'na ' + v.as_of) : null)),
        el('details', {}, el('summary', {}, 'Szczegóły'),
          r && hasRate(p) ? el('p', {}, `Oprocentowanie: ${r.rate}% (od ${r.valid_from})`) : null,
          p.monthly_payment ? el('p', {}, `Rata: ${money(p.monthly_payment)}${p.loan_end_on ? ', do ' + p.loan_end_on : ''}`) : null,
          p.include_in_net ? null : el('p', { class: 'muted' }, 'Nie wlicza się do majątku netto.'),
          p.note ? el('p', {}, p.note) : null,
          historyBlock(p),
          el('div', { class: 'row' },
            el('button', { class: 'btn', disabled: state.offline, onclick: () => valueDialog(p, v, r) }, 'Aktualizuj'),
            el('button', { class: 'btn ghost', disabled: state.offline, onclick: () => posDialog(p) }, 'Edytuj'),
            el('button', { class: 'btn danger', disabled: state.offline, onclick: async () => {
              if (!confirm('Zarchiwizować tę pozycję? Zniknie z list, a historia zostanie.')) return;
              const { error } = await sb.from('positions').update({ is_archived: true }).eq('id', p.id);
              if (error) toast(error.message); else refresh();
            } }, 'Archiwizuj'),
            el('button', { class: 'btn danger', disabled: state.offline, onclick: () => deletePosition(p) }, 'Usuń'))));
    }));
  }
  draw();
}

window.SK.ui = { modal, fld, opts, money, num, today, load, calc };
window.SK.views = { start, portfel };
})();
