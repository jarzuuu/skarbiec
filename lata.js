(() => {
'use strict';
const { el, toast, sb, state } = window.SK;
const { money, load } = window.SK.ui;
const view = document.getElementById('view');
const BEH = { none: 'Bez roli', emergency_fund: 'Poduszka finansowa', retirement: 'Emerytura', long_term: 'Inwestycja długoterminowa', children: 'Dzieci', education: 'Edukacja', goal: 'Cel', current: 'Bieżące' };
const day = y => `${y}-12-31`;
function netAt(y) {
  const end = day(y), D = state.data; let assets = 0, debt = 0; const stale = [];
  for (const p of D.positions) {
    const v = D.values.find(x => x.position_id === p.id && x.as_of <= end); if (!v) continue;
    if (v.as_of < `${y}-11-15`) stale.push(`${p.name} (${v.as_of})`);
    if (!p.include_in_net) continue; if (p.is_liability) debt += Number(v.amount); else assets += Number(v.amount);
  }
  return { assets, debt, net: assets - debt, stale };
}
const top = (obj, n) => Object.entries(obj || {}).sort((a, b) => b[1] - a[1]).slice(0, n);

async function showYears() {
  state.tab = 'start';
  const root = el('div', {}, el('p', { class: 'muted' }, 'Wczytuję…'));
  view.replaceChildren(el('button', { class: 'btn ghost', onclick: () => window.SK.go('start') }, '← Start'), el('h1', {}, 'Lata'), root);
  if (state.offline) { root.replaceChildren(el('p', {}, 'Ten widok wymaga internetu.')); return; }
  try { await load(); } catch { root.replaceChildren(el('p', {}, 'Nie udało się wczytać danych.')); return; }
  const { data: cl, error } = await sb.from('year_closures').select('year,closed_at,snapshot').order('year', { ascending: false });
  if (error) { root.replaceChildren(el('p', {}, 'Nie udało się wczytać. Sprawdź, czy w bazie uruchomiono SQL 17.')); return; }
  const closed = Object.fromEntries(cl.map(x => [x.year, x])), ys = new Set([...cl.map(x => x.year), new Date().getFullYear()]);
  for (const v of state.data.values) ys.add(+v.as_of.slice(0, 4));
  const list = [...ys].sort((a, b) => b - a), maxNet = Math.max(1, ...cl.map(x => Math.abs(Number(x.snapshot.net_worth || 0))));
  const again = showYears;
  root.replaceChildren(el('p', { class: 'muted' }, 'Zamknięcie roku zapisuje stały obraz majątku na 31.12 oraz sum wydatków i przychodów, i blokuje zmiany wpisów z tego roku, dopóki go nie odmrozisz.'),
    ...list.map(y => {
      const c = closed[y];
      if (c) {
        const s = c.snapshot, prev = cl.find(x => x.year < y), d = prev ? Number(s.net_worth) - Number(prev.snapshot.net_worth) : null;
        const bar = el('div', { class: 'bar' }), sp = el('span', { class: 'c0' }); sp.style.width = Math.max(2, Math.abs(Number(s.net_worth)) / maxNet * 100) + '%'; bar.append(sp);
        return el('section', { class: 'card' }, el('h2', {}, `${y}: zamknięty`), el('p', { class: 'muted' }, 'Majątek netto na 31.12'), el('div', { class: 'big' }, money(s.net_worth)), bar,
          d !== null ? el('p', {}, `${d >= 0 ? '+' : ''}${money(d)} względem ${prev.year}`) : null,
          el('div', { class: 'stats' }, el('div', { class: 'stat' }, el('span', {}, 'Aktywa'), el('strong', {}, money(s.assets))), el('div', { class: 'stat' }, el('span', {}, 'Zobowiązania'), el('strong', {}, money(s.liabilities))),
            el('div', { class: 'stat' }, el('span', {}, 'Wpisane przychody'), el('strong', {}, money(s.income_total))), el('div', { class: 'stat' }, el('span', {}, 'Loteria (bilans)'), el('strong', {}, money(Number(s.lottery_won) - Number(s.lottery_spent))))),
          el('details', {}, el('summary', {}, 'Skład majątku i wydatki'), el('h2', {}, 'Klasy aktywów'), ...(s.by_class ? top(s.by_class, 12).map(([k, v]) => el('div', { class: 'pr' }, el('span', {}, k), el('strong', {}, money(v)))) : [el('p', { class: 'muted' }, 'Zapis sprzed podziału na klasy.')]),
            s.by_role ? el('h2', {}, 'Do czego służyły środki') : null, ...(s.by_role ? top(s.by_role, 8).map(([k, v]) => el('div', { class: 'pr' }, el('span', {}, BEH[k] || k), el('strong', {}, money(v)))) : []),
            el('h2', {}, 'Wpisane wydatki wg kategorii'), ...top(s.expenses_by_category, 15).map(([k, v]) => el('div', { class: 'pr' }, el('span', {}, k), el('strong', {}, money(v)))), el('p', { class: 'muted' }, 'To sumy wpisanych kategorii, nie całość wydatków.')),
          el('button', { class: 'btn ghost', onclick: async () => { if (!confirm(`Odmrozić rok ${y}? Zapisany obraz zostanie usunięty, a wpisy z tego roku znów będzie można zmieniać.`)) return; const { error: e } = await sb.rpc('reopen_year', { p_year: y }); if (e) toast(e.message); else again(); } }, 'Odmroź rok'));
      }
      const n = netAt(y);
      return el('section', { class: 'card' }, el('h2', {}, `${y}: otwarty`), el('p', { class: 'muted' }, 'Stan na 31.12 według bieżących wpisów'), el('div', { class: 'big' }, money(n.net)),
        el('p', {}, `Aktywa ${money(n.assets)}, zobowiązania ${money(n.debt)}`),
        n.stale.length ? el('p', { class: 'warnline' }, `Pozycje bez świeżej wartości (ostatni wpis przed 15.11): ${n.stale.join(', ')}.`) : el('p', { class: 'muted' }, 'Wszystkie pozycje mają wartość z końcówki roku.'),
        el('button', { class: 'btn', onclick: async () => {
          if (!confirm(`Zamknąć rok ${y}?\n\nMajątek netto na 31.12: ${money(n.net)}.\n${n.stale.length ? 'Uwaga: część pozycji nie ma świeżej wartości. Możesz najpierw dopisać wartość „na dzień" 31.12.\n\n' : '\n'}Po zamknięciu nie zmienisz wpisów z ${y} roku (wartości, wydatki, przychody, loteria), dopóki nie odmrozisz roku.`)) return;
          const { error: e } = await sb.rpc('close_year', { p_year: y }); if (e) toast(e.message); else { toast(`Rok ${y} zamknięty.`); again(); } } }, `Zamknij rok ${y}`));
    }));
}
window.SK.showYears = showYears;
})();
