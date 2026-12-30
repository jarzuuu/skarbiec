(() => {
'use strict';
const { el, state } = window.SK;
const { fld, num, money } = window.SK.ui;
const view = document.getElementById('view');
const R0 = x => Math.round(x);
const scaleTax = (base, P) => Math.max(0, P.low / 100 * Math.min(base, P.thr) + P.high / 100 * Math.max(0, base - P.thr) - P.low / 100 * P.free);
const TYPES = { uop: 'Umowa o pracę lub zlecenie, skala', biz_scale: 'Działalność, skala podatkowa', biz_linear: 'Działalność, podatek liniowy', none: 'Brak dochodów' };

// ---------- silnik ----------
function personCalc(p, C) {
  const biz = p.type === 'biz_scale' || p.type === 'biz_linear', linear = p.type === 'biz_linear';
  let dochod = 0;
  if (p.type === 'uop') dochod = Math.max(0, p.revenue - p.costs - p.zus);
  else if (p.type === 'biz_scale') dochod = Math.max(0, p.revenue - p.zus);
  else if (linear) dochod = Math.max(0, p.revenue - p.zus - Math.min(p.health, C.healthLimit));
  const odl = Math.min(p.internet || 0, C.internet) + Math.min(p.donations || 0, C.donPct / 100 * dochod) + Math.min(p.thermo || 0, C.thermo) + (p.rehab || 0) + (p.other || 0);
  const limit = p.type === 'none' ? 0 : biz ? C.limBiz : C.limStd, ikze = Math.min(p.ikze || 0, limit ?? Infinity);
  const base = R0(Math.max(0, dochod - odl - ikze)), tax = linear ? R0(base * C.linRate / 100) : R0(scaleTax(base, C.P));
  return { dochod, odl, ikze, limit, base, tax, linear, biz, paid: p.zus + p.health, advance: p.advance || 0 };
}
const reliefAmount = (kids, C) => { let r = 0; for (let i = 0; i < kids; i++) r += C.child[Math.min(i, 3)]; return r; };
function pitCompute(A, B, kids, married, C) {
  const a = personCalc(A, C), b = personCalc(B, C), R = kids === 1 && a.dochod + b.dochod > C.childLimit ? 0 : reliefAmount(kids, C), cap = a.paid + b.paid, adv = a.advance + b.advance;
  const mk = tax => { const eff = Math.min(R, tax + cap), final = tax - eff; return { tax, relief: eff, final, advance: adv, balance: adv - final }; };
  const separate = mk(a.tax + b.tax), joint = married && !a.linear && !b.linear ? mk(2 * R0(scaleTax((a.base + b.base) / 2, C.P))) : null;
  const best = joint && joint.final < separate.final ? 'joint' : 'separate';
  return { a, b, R, separate, joint, best, bestFinal: best === 'joint' ? joint.final : separate.final };
}
// Szacunek dla etatu z pensji (bez PIT-11): ZUS pracownika, koszty ryczałtowe
function estimateUop(e, C) {
  const revenue = e.monthly * e.months + e.bonus, zus = revenue * C.zusRate / 100;
  return { type: 'uop', revenue, costs: e.costsMonthly * e.months, zus, health: (revenue - zus) * 0.09, advance: 0 };
}
// Plan IKZE: gdzie wpłata oszczędza najwięcej. Segmenty stawek wyliczane analitycznie, więc granice są dokładne.
function ikzePlan(A, B, kids, married, mode, C) {
  const r0 = pitCompute({ ...A, ikze: 0 }, { ...B, ikze: 0 }, kids, married, C), a0 = r0.a, b0 = r0.b;
  const joint = !!(married && mode !== 'solo' && r0.joint && (mode === 'joint' || r0.best === 'joint'));
  const limA = a0.limit || 0, limB = married ? (b0.limit || 0) : 0, fin = (da, db) => { const r = pitCompute({ ...A, ikze: da }, { ...B, ikze: db }, kids, married, C); return joint ? r.joint.final : r.separate.final; };
  const capA = Math.min(limA, a0.base), capB = Math.min(limB, b0.base);   // wpłata osoby nie może przekroczyć jej własnego dochodu
  const segs = [], P = C.P;
  const bands = (who, base, thr, free) => { segs.push({ who, len: Math.max(0, base - thr), rate: P.high }, { who, len: Math.max(0, Math.min(base, thr) - free), rate: P.low }); };
  if (joint) bands('both', a0.base + b0.base, 2 * P.thr, 2 * P.free);
  else for (const [w, p] of [['A', a0], ['B', b0]]) { if (p.linear) segs.push({ who: w, len: p.base, rate: C.linRate }); else if (p.dochod > 0) bands(w, p.base, P.thr, P.free); }
  // przydział kwoty T według malejącej stawki, z limitami osób; zwraca {a, b, rate ostatniej złotówki}
  const allocate = (T, minRate) => {
    let a = 0, b = 0, last = 0; const used = { A: 0, B: 0 }, lim = { A: capA, B: capB };
    for (const s of [...segs].sort((x, y) => y.rate - x.rate)) {
      if (s.rate < minRate || s.len <= 0 || T <= 0) continue;
      let len = Math.min(s.len, T);
      if (s.who === 'both') { const ta = Math.min(len, capA - used.A); used.A += ta; const tb = Math.min(len - ta, capB - used.B); used.B += tb; len = ta + tb; a += ta; b += tb; }
      else { len = Math.min(len, lim[s.who] - used[s.who]); used[s.who] += len; if (s.who === 'A') a += len; else b += len; }
      if (len > 0) { T -= len; last = s.rate; }
    }
    return { a, b, total: a + b, rate: last };
  };
  const base0 = fin(0, 0);
  return { joint, limA, limB, segs, allocate, fin, base0, r0, saving: (a, b) => base0 - fin(a, b), over: joint ? (a0.base + b0.base) / 2 - P.thr : null,
    overA: a0.base - P.thr, overB: b0.base - P.thr };
}
const scaled = (p, f) => ({ ...p, revenue: p.revenue * f, zus: p.type === 'uop' ? p.zus * f : p.zus });

// ---------- ekran ----------
async function openPit() {
  state.tab = 'kalk';
  const root = el('div', {}, el('p', { class: 'muted' }, 'Wczytuję…'));
  view.replaceChildren(el('button', { class: 'btn ghost', onclick: () => window.SK.go('kalk') }, '← Kalkulatory'), el('h1', {}, 'Rozliczenie PIT i IKZE'), root);
  const pm = window.SK.getParams ? await window.SK.getParams() : {}, used = [];
  const g = (k, fb) => (pm[k] ? pm[k].value : fb), gf = (k, fb) => { if (!pm[k]) used.push(k); return g(k, fb); };
  const C = { P: { low: g('pit_rate_low'), high: g('pit_rate_high'), thr: g('pit_threshold'), free: g('pit_tax_free') }, limStd: g('ikze_limit_standard'), limBiz: g('ikze_limit_business'),
    linRate: gf('pit_linear_rate', 19), healthLimit: gf('health_linear_deduct_limit', 12900), internet: gf('relief_internet', 760), thermo: gf('relief_thermo_limit', 53000), donPct: gf('relief_donation_pct', 6),
    childLimit: gf('relief_child_income_limit_joint', 112000), zusRate: gf('zus_employee_rate', 13.71), costs: gf('pit_costs_monthly', 250), costsCommute: gf('pit_costs_commute_monthly', 300),
    child: [gf('child_relief_1', 1112.04), gf('child_relief_2', 1112.04), gf('child_relief_3', 2000.04), gf('child_relief_4plus', 2700)] };
  const coreMissing = Object.values(C.P).some(v => v === undefined) || C.limStd === undefined;
  const inp = (ph, v) => el('input', { type: 'text', inputmode: 'decimal', placeholder: ph || '0', value: v ?? '' }), N = x => { const v = num(x.value); return v === null || isNaN(v) ? 0 : v; };
  const out = el('div'), sliderBox = el('div'), slider = el('input', { type: 'range', min: 0, max: 0, step: 10, value: 0 }), readout = el('div');
  let current = null;

  function personForm(title, isB) {
    const f = { type: el('select', {}, ...Object.entries(TYPES).map(([k, l]) => el('option', { value: k, selected: k === (isB ? 'none' : 'uop') }, l))), how: el('select', {}, el('option', { value: 'est' }, 'Szacunek z pensji'), el('option', { value: 'exact' }, 'Dokładne kwoty (PIT-11 lub narastająco)')),
      monthly: inp('pensja brutto miesięcznie'), months: inp('12', 12), bonus: inp('premie, 13. pensja itp. (brutto, rocznie)'), commute: el('select', {}, el('option', { value: 'local' }, `Koszty ${C.costs} zł (pracuję w miejscu zamieszkania)`), el('option', { value: 'commute' }, `Koszty ${C.costsCommute} zł (dojeżdżam z innej miejscowości)`)),
      revenue: inp(), costs: inp(), zus: inp(), health: inp(), advance: inp(), internet: inp(), donations: inp(), thermo: inp(), rehab: inp(), other: inp() };
    const lab = el('span', {}), estBox = el('div', {}, ...fld('Pensja brutto miesięcznie (zł)', f.monthly), ...fld('Liczba miesięcy z tą pensją', f.months), ...fld('Premie i dodatkowe wypłaty w roku (zł)', f.bonus), ...fld('Koszty uzyskania', f.commute));
    const exBox = el('div', {}, el('label', {}, lab), f.revenue, el('div', {}, ...fld('Koszty uzyskania przychodu (zł)', f.costs)), ...fld('Składki na ubezpieczenia społeczne (zł)', f.zus), ...fld('Składka zdrowotna (zł)', f.health), ...fld('Zaliczki zapłacone w roku (zł, opcjonalnie)', f.advance));
    const costsRow = exBox.children[2], howBox = el('div', {}, ...fld('Jak podajesz dane', f.how));
    const sync = () => { const t = f.type.value, uop = t === 'uop', est = uop && f.how.value === 'est'; howBox.hidden = !uop; estBox.hidden = !est; exBox.hidden = t === 'none' || est; costsRow.hidden = !uop; lab.textContent = uop ? 'Przychód roczny (zł)' : 'Dochód z działalności: przychód minus koszty (zł)'; };
    const body = el('div', {}, ...fld('Rodzaj dochodu', f.type), howBox, estBox, exBox,
      el('details', {}, el('summary', {}, 'Ulgi i odliczenia od dochodu'), ...fld('Wydatki na internet (2026 to ostatni rok ulgi)', f.internet), ...fld('Darowizny (zł)', f.donations), ...fld('Termomodernizacja: wydatki (zł)', f.thermo), ...fld('Ulga rehabilitacyjna: kwota do odliczenia (zł)', f.rehab), ...fld('Inne odliczenia od dochodu (zł)', f.other)));
    f.type.addEventListener('change', () => { sync(); compute(); }); f.how.addEventListener('change', () => { sync(); compute(); });
    Object.values(f).forEach(i => ![f.type, f.how, f.commute].includes(i) && i.addEventListener('input', compute)); f.commute.addEventListener('change', compute); sync();
    const get = () => { const t = f.type.value, base = { internet: N(f.internet), donations: N(f.donations), thermo: N(f.thermo), rehab: N(f.rehab), other: N(f.other), ikze: 0 };
      if (t === 'uop' && f.how.value === 'est') return { ...estimateUop({ monthly: N(f.monthly), months: Math.min(12, N(f.months) || 12), bonus: N(f.bonus), costsMonthly: f.commute.value === 'commute' ? C.costsCommute : C.costs }, C), ...base };
      return { type: t, revenue: N(f.revenue), costs: t === 'uop' ? N(f.costs) : 0, zus: N(f.zus), health: N(f.health), advance: N(f.advance), ...base }; };
    return { node: el('section', { class: 'card' }, el('h2', {}, title), body), get };
  }
  const mode = el('select', {}, el('option', { value: 'solo' }, 'Rozliczam się samodzielnie'), el('option', { value: 'joint' }, 'Wspólnie z małżonkiem'), el('option', { value: 'compare' }, 'Porównaj oba sposoby')), kids = inp('0');
  const minRate = el('select', {}, el('option', { value: 'high' }, 'Tylko tam, gdzie oszczędność to II próg'), el('option', { value: '19' }, 'Także podatek liniowy 19%'), el('option', { value: 'low' }, 'Każda wpłata do limitu'));
  const A = personForm('Ty', false), B = personForm('Małżonek', true), married = () => mode.value !== 'solo', rateOf = () => (minRate.value === 'high' ? C.P.high - 0.0001 : minRate.value === '19' ? C.linRate - 0.0001 : 0);
  const syncMode = () => { B.node.hidden = !married(); };
  mode.addEventListener('change', () => { syncMode(); compute(); }); kids.addEventListener('input', compute); minRate.addEventListener('change', compute);

  function personsAt(f) { const a = A.get(), b = married() ? B.get() : { type: 'none', revenue: 0, costs: 0, zus: 0, health: 0, advance: 0, internet: 0, donations: 0, thermo: 0, rehab: 0, other: 0, ikze: 0 }; return [scaled(a, f), scaled(b, f)]; }
  const name = who => (who === 'A' ? 'Ty' : 'Małżonek');
  function updateSlider() {
    if (!current) return; const T = Math.max(0, Math.min(Number(slider.value), current.maxT)), al = current.plan.allocate(T, 0), s = current.plan.saving(al.a, al.b);
    readout.replaceChildren(el('p', { class: 'big' }, money(s)), el('p', {}, `Wpłata ${money(al.total)}${current.married ? ` (Ty ${money(al.a)}, małżonek ${money(al.b)})` : ''} obniża podatek o ${money(s)}${al.total ? `, średnio ${Math.round(s / al.total * 100)}% wpłaty. Ostatnia złotówka oszczędza ${Math.round(al.rate)}%.` : '.'}`));
  }
  slider.addEventListener('input', updateSlider);

  function compute() {
    syncMode();
    if (coreMissing) { out.replaceChildren(el('div', { class: 'banner' }, 'W paczce brakuje stawek PIT, progu lub limitu IKZE. Uzupełnij je w Ustawienia → Parametry.')); sliderBox.hidden = true; return; }
    const k = Math.max(0, Math.round(N(kids))), m = married(), [a, b] = personsAt(1);
    if (a.revenue + b.revenue <= 0) { out.replaceChildren(el('p', { class: 'muted' }, 'Wpisz pensję lub dochód, aby zobaczyć analizę progu i IKZE.')); sliderBox.hidden = true; current = null; return; }
    const plan = ikzePlan(a, b, k, m, mode.value, C), minR = rateOf(), rec = plan.allocate(Infinity, minR), all = plan.allocate(Infinity, 0), recSave = plan.saving(rec.a, rec.b), allSave = plan.saving(all.a, all.b);
    current = { plan, maxT: all.total, married: m }; sliderBox.hidden = false; slider.setAttribute('max', all.total); slider.value = Math.min(Number(slider.value) || rec.total, all.total); if (!slider.dirty) slider.value = rec.total; updateSlider();
    const sens = [0.9, 1, 1.1].map(f => { const [sa, sb] = personsAt(f), p = ikzePlan(sa, sb, k, m, mode.value, C), r = p.allocate(Infinity, minR); return { f, total: r.total, over: p.joint ? p.over : Math.max(p.overA, m ? p.overB : -1e9) }; });
    const safe = Math.min(...sens.map(s => s.total)), P = C.P, row = (l, v) => el('li', {}, el('span', {}, l), el('strong', {}, v)), r0 = plan.r0;
    const thrLines = plan.joint ? [`Rozliczenie wspólne: podstawa na osobę ${money((r0.a.base + r0.b.base) / 2)}, II próg ${money(P.thr)}: ${plan.over > 0 ? `przekroczony o ${money(plan.over)} na osobę (łącznie ${money(plan.over * 2)})` : `nie przekraczacie, brakuje ${money(-plan.over)} na osobę`}.`]
      : [['A', r0.a, plan.overA], ['B', r0.b, plan.overB]].filter(([w, p]) => (w === 'A' || m) && p.dochod > 0).map(([w, p, o]) => `${name(w)}: podstawa ${money(p.base)}${p.linear ? ' (podatek liniowy, bez II progu)' : `, II próg ${money(P.thr)}: ${o > 0 ? `przekroczony o ${money(o)}` : `nie przekraczasz, brakuje ${money(-o)}`}`}.`);
    out.replaceChildren(
      el('section', { class: 'card result' }, el('p', { class: 'muted' }, 'Rekomendowana wpłata na IKZE do końca roku'), el('div', { class: 'big' }, rec.total > 0 ? money(rec.total) : 'Brak'),
        rec.total > 0 ? el('p', {}, `${m ? `Ty ${money(rec.a)}, małżonek ${money(rec.b)}. ` : ''}Obniża podatek o ${money(recSave)} (${Math.round(recSave / rec.total * 100)}% wpłaty).${rec.total >= (all.total - 1) ? ' To cały dostępny limit.' : ''}`)
          : el('p', {}, 'Przy tych danych żadna wpłata nie spełnia wybranej reguły. Wpłata do limitu oszczędziłaby ' + money(allSave) + (all.total ? ` (${Math.round(allSave / all.total * 100)}% wpłaty).` : '.')),
        el('p', { class: 'muted' }, `Bezpieczna kwota przy dochodzie niższym o 10%: ${money(safe)}.`), ...thrLines.map(t => el('p', {}, t))),
      el('section', { class: 'card' }, el('h2', {}, 'Podatek za rok'), el('ul', { class: 'list' }, row('Bez IKZE', money(plan.base0)), row('Z rekomendowaną wpłatą', money(plan.fin(rec.a, rec.b))), row('Z wpłatą do limitu', money(plan.fin(all.a, all.b))),
        ...(plan.r0.joint ? [row('Rozliczenie wspólne (bez IKZE)', money(r0.joint.final)), row('Rozliczenie osobno (bez IKZE)', money(r0.separate.final))] : []), row('Ulga na dzieci', money(r0.R)),
        ...(r0.separate.advance ? [row('Zaliczki zapłacone', money(r0.separate.advance)), row('Rozliczenie bez IKZE', (plan.joint ? r0.joint : r0.separate).balance >= 0 ? `zwrot ${money((plan.joint ? r0.joint : r0.separate).balance)}` : `dopłata ${money(-(plan.joint ? r0.joint : r0.separate).balance)}`)] : [])),
        plan.r0.joint && mode.value === 'compare' ? el('p', { class: 'muted' }, `Najkorzystniej: ${plan.joint ? 'wspólnie' : 'osobno'}.`) : null),
      el('section', { class: 'card' }, el('h2', {}, 'Czułość na dochód'), el('p', { class: 'muted' }, 'Szacunki z października mogą się zmienić. Zobacz, jak zmienia się wpłata, jeśli dochód wyjdzie niższy lub wyższy.'),
        el('ul', { class: 'list' }, ...sens.map(s => row(`Dochód ${s.f === 1 ? 'jak wpisano' : s.f < 1 ? '−10%' : '+10%'}`, `${money(s.total)}, nad progiem: ${s.over > 0 ? money(s.over) : 'nie'}`)))));
  }
  slider.addEventListener('input', () => { slider.dirty = true; });
  sliderBox.replaceChildren(el('section', { class: 'card' }, el('h2', {}, 'Sprawdź własną kwotę'), slider, readout));
  root.replaceChildren(el('div', { class: 'banner' }, 'Nic, co tu wpisujesz, nie jest zapisywane ani wysyłane. Obliczenia dzieją się w przeglądarce.'),
    el('section', { class: 'card' }, ...fld('Sposób rozliczenia', mode), ...fld('Liczba dzieci uprawnionych do ulgi', kids), ...fld('Kiedy wpłata na IKZE ma sens', minRate)), A.node, B.node, out, sliderBox,
    el('details', { class: 'card' }, el('summary', {}, 'Założenia i uproszczenia'), el('p', { class: 'muted' }, 'Wpłata liczy się, jeśli Twój rachunek zostanie obciążony do 31 grudnia, ale dostawca IKZE może mieć własny termin. Szacunek z pensji: składki ZUS pracownika wg stawki z paczki, zdrowotna 9% (nieodliczana), koszty ryczałtowe; pomijam PPK, benefity i ulgi szczególne. Wspólne rozliczenie: podatek od połowy łącznej podstawy, pomnożony przez dwa, niedostępne przy podatku liniowym. Ulga na dzieci: pełne 12 miesięcy; limit dochodu dla jednego dziecka. Rehabilitacyjna: wpisz kwotę po uwzględnieniu ustawowych limitów. Ulga na internet obowiązuje po raz ostatni za 2026. To szacunek, nie gotowe zeznanie.'),
      used.length ? el('p', { class: 'muted' }, `Wartości z przepisów (brak w paczce): ${used.join(', ')}.`) : null));
  syncMode(); sliderBox.hidden = true; compute();
}
window.SK.pitCompute = pitCompute; window.SK.ikzePlan = ikzePlan; window.SK.estimateUop = estimateUop; window.SK.openPit = openPit;
})();
