(() => {
'use strict';
const { el, sb, store } = window.SK;
const pl = d => (d ? d.split('-').reverse().join('.') : '');
// Opisy edukacyjne. Tokeny {klucz} i {klucz|zapas} są podstawiane wartościami z paczki parametrów (zapas = wartość z ustawy, gdy paczka jej nie ma).
const GL = {
  ike: { title: 'IKE: Indywidualne Konto Emerytalne', verified: '2026-12',
    short: 'Konto do długoterminowego oszczędzania na emeryturę. Wpłat nie odliczasz od podatku, ale zysk po spełnieniu warunków nie jest opodatkowany podatkiem od zysków kapitałowych.',
    who: 'Dla osób, które chcą inwestować długoterminowo i mogą zostawić pieniądze do emerytury bez utraty ulgi. W środku mogą być obligacje, akcje, ETF-y i inne aktywa.',
    conditions: ['Wypłata bez podatku: po ukończeniu 60 lat albo 55 lat, jeśli masz uprawnienia emerytalne.',
      'Dodatkowo wpłaty muszą być dokonywane co najmniej w 5 dowolnych latach kalendarzowych albo ponad połowa wartości wpłat musi być zrobiona nie później niż 5 lat przed wypłatą.',
      'Wypłata przed spełnieniem warunków (zwrot): zysk opodatkowany jest podatkiem od zysków kapitałowych ({capital_gains_tax|19%}).'],
    limits: [['Roczny limit wpłat', '{ike_limit}'], ['Podatek od zysków kapitałowych', '{capital_gains_tax|19%}']],
    watch: ['Limit jest na osobę, więc każde z Was ma własny.', 'Mimo braku ulgi przy wpłacie zysk rośnie bez podatku Belki, co przy długim horyzoncie ma duże znaczenie.', 'Limity zmieniają się co roku. Sprawdzaj paczkę parametrów.'],
    sources: [['PITax: zasady IKE i IKZE', 'https://www.pitax.pl/wiedza/sytuacje-podatkowe/emerytura-oszczedzania'], ['UNIQA: wypłata z IKE', 'https://www.uniqa.pl/porady-emerytura-i-inwestycje/wyplata-z-ike-co-nalezy-wiedziec/'], ['Freenance: IKE i IKZE w 2026', 'https://freenance.io/podatki/pit-38-realizacja-z-ike-ikze-2026-zwolnienie-emerytalne-kiedy-bez-podatku']] },
  ikze: { title: 'IKZE: Indywidualne Konto Zabezpieczenia Emerytalnego', verified: '2026-12',
    short: 'Konto emerytalne z ulgą na wejściu: wpłaty (do limitu) odliczasz od podstawy opodatkowania w PIT, więc płacisz niższy podatek już za rok wpłaty. Podatek płacisz dopiero przy wypłacie, ale zryczałtowany.',
    who: 'Dla osób płacących PIT, zwłaszcza w drugim progu podatkowym, bo wtedy odliczenie daje największą oszczędność.',
    conditions: ['Wypłata preferencyjna: po ukończeniu 65 lat i przy wpłatach co najmniej w 5 latach kalendarzowych.',
      'Wtedy cała wypłacana kwota (wpłaty i zysk) jest opodatkowana ryczałtem {ikze_payout_tax|10%}, niezależnie od innych dochodów.',
      'Wypłata wcześniejsza: cała kwota jest doliczana do dochodu i opodatkowana według skali ({pit_rate_low} i {pit_rate_high}), bo wcześniej odliczałeś wpłaty.'],
    limits: [['Roczny limit wpłat', '{ikze_limit_standard}'], ['Limit dla prowadzących działalność', '{ikze_limit_business}'], ['Ryczałt od wypłaty', '{ikze_payout_tax|10%}'], ['Stawki PIT (progi)', '{pit_rate_low} i {pit_rate_high}']],
    watch: ['Odliczenie zmniejsza podstawę opodatkowania, więc oszczędność = wpłata × Twoja stawka PIT.', 'Środki są praktycznie zamrożone do 65. roku życia, jeśli chcesz zachować korzyść.', 'Możesz trzymać w środku różne aktywa (np. obligacje albo ETF-y).'],
    changes: 'Prasa opisuje propozycje zmian w IKE i IKZE (m.in. progresywny ryczałt 0, 5 i 10 proc., obniżenie wieku wypłaty z IKZE do 60 lat, ulga liczona od podatku). To propozycje. Sprawdź, czy weszły w życie.',
    sources: [['mBank: IKE czy IKZE', 'https://www.mbank.pl/artykuly/IKE-czy-IKZE-co-wybrac-i-co-bardziej-sie-oplaca/'], ['PITax: zasady IKE i IKZE', 'https://www.pitax.pl/wiedza/sytuacje-podatkowe/emerytura-oszczedzania'], ['Parkiet: propozycje zmian', 'https://www.parkiet.com/emerytura/art45382641-ike-i-ikze-moga-zniknac-rewolucja-w-oszczedzaniu-na-emeryture']] },
  ppk: { title: 'PPK: Pracownicze Plany Kapitałowe', verified: '2026-12',
    short: 'Oszczędzanie na emeryturę, do którego dokładają się Ty, pracodawca i państwo. Środki są Twoją własnością i podlegają dziedziczeniu.',
    who: 'Dla osób zatrudnionych, którym pracodawca wprowadził PPK. Rezygnacja oznacza utratę wpłat pracodawcy i dopłat państwa.',
    conditions: ['Wypłata po ukończeniu 60 lat: 25% jednorazowo (ta część jest zwolniona z podatku dochodowego), a 75% w co najmniej 120 miesięcznych ratach. Można też wypłacić 100% w ratach.',
      'Wypłata powyżej 25% jednorazowo wiąże się z podatkiem od zysków kapitałowych.',
      'Przed 60. rokiem życia możesz zrobić zwrot, ale z potrąceniami (m.in. dopłat państwa i części wpłat pracodawcy) i podatkiem od zysków.',
      'Dopłata roczna przysługuje po spełnieniu warunków ustawowych (m.in. wysokości wpłat w roku względem płacy minimalnej).'],
    limits: [['Twoja wpłata podstawowa', '{ppk_employee_basic|2%}'], ['Wpłata podstawowa pracodawcy', '{ppk_employer_basic|1,5%}'], ['Wpłata powitalna od państwa', '{ppk_welcome_bonus|250 zł}'], ['Dopłata roczna od państwa', '{ppk_annual_subsidy|240 zł}']],
    watch: ['Wpłata pracodawcy to dla Ciebie przychód, więc od jej wartości pobierana jest zaliczka na podatek z wynagrodzenia.', 'Możesz dobrowolnie wpłacać więcej niż wpłata podstawowa.'],
    sources: [['Infor: 5 najważniejszych zasad PPK', 'https://www.infor.pl/ppk-pkotfi/3032872,5-najwazniejszych-zasad-PPK-z-punktu-widzenia-pracownika.html'], ['Infor: wypłata środków z PPK', 'https://kadry.infor.pl/kadry/ubezpieczenia/pracownicze-plany-kapitalowe/3000922,Wyplata-srodkow-z-PPK-zasady-dziedziczenie.html']] },
  ppe: { title: 'PPE: Pracowniczy Program Emerytalny', verified: '2026-12',
    short: 'Dodatkowe oszczędzanie na emeryturę organizowane przez pracodawcę. Zasady (wysokość składek, wypłata) zależą od regulaminu programu u Twojego pracodawcy.',
    who: 'Dla osób zatrudnionych w firmach, które prowadzą taki program.',
    conditions: ['Preferencyjna wypłata od 60. roku życia (lub powszechnego wieku emerytalnego), zgodnie z zasadami programu.'],
    limits: [], watch: ['Opis jest podstawowy. Dokładne warunki sprawdź w regulaminie swojego PPE.'],
    sources: [['Rzeczpospolita: IKE, IKZE, PPE i PPK', 'https://www.rp.pl/ekonomia/art45379631-rewolucja-w-oszczedzaniu-na-emeryture-ike-i-ikze-moga-zniknac']] },
  oki: { title: 'OKI: Osobiste Konto Inwestycyjne', verified: '2026-12',
    short: 'Nowy, dobrowolny produkt do inwestowania i oszczędzania z preferencją podatkową. Zamiast podatku od zysków kapitałowych (podatku Belki) obowiązuje podatek od wartości aktywów na koncie, z ustawowymi zwolnieniami.',
    who: 'Dla osób, które chcą inwestować bez podatku Belki i nie potrzebują blokady do emerytury, jak w IKE i IKZE.',
    conditions: ['Ustawa z 3 lipca 2026 r. została ogłoszona 18 sierpnia 2026 r. (Dz.U. poz. 1098), a OKI zaczynają działać od 1 stycznia 2027 r.',
      'Dochody z aktywów na OKI nie są opodatkowane podatkiem Belki. W zamian płaci się podatek od wartości aktywów.',
      'Zwolnienie z tego podatku obejmuje aktywa inwestycyjne do {oki_exempt_investment|100 tys. zł}, w tym aktywa oszczędnościowe (lokaty, konta oszczędnościowe, obligacje detaliczne) do {oki_exempt_savings|25 tys. zł}.'],
    limits: [['Zwolnione aktywa inwestycyjne', '{oki_exempt_investment|100 tys. zł}'], ['Zwolnione aktywa oszczędnościowe', '{oki_exempt_savings|25 tys. zł}'], ['Podatek od wartości aktywów', '{oki_asset_tax|0,85%}']],
    watch: ['Będą różne rodzaje OKI (oszczędnościowe, maklerskie), więc szczegóły zależą od dostawcy.', 'Trzeba pilnować limitów zwolnienia. Przy przekroczeniu płaci się podatek od nadwyżki.', 'Stawka podatku (0,85%) pochodzi z opracowania Deloitte i wymaga potwierdzenia w ustawie.'],
    sources: [['Deloitte: OKI, nowe zasady opodatkowania', 'https://www.deloitte.com/pl/pl/services/legal/perspectives/strefa-pracodawcy/osobiste-konta-inwestycyjne-OKI-nowe-zasady-opodatkowania-oszczednosci-i-inwestycji.html'], ['money.pl: co warto wiedzieć o OKI', 'https://direct.money.pl/artykuly/porady/osobiste-konta-inwestycyjne-od-1-stycznia-2027-co-warto-wiedziec-o-oki']] },
  pepp: { title: 'PEPP: Paneuropejski Produkt Emerytalny', verified: 'niezweryfikowany',
    short: 'Dobrowolny, przenośny między krajami UE produkt emerytalny. To opis ogólny: warunki i dostępność w Polsce zależą od oferty instytucji finansowej.',
    who: 'Dla osób, które pracują w kilku krajach UE.', conditions: [], limits: [], watch: ['Ten opis nie został jeszcze zweryfikowany w źródłach. Sprawdź ofertę dostawcy.'], sources: [] }
};

let cache = null;
async function getParams() {
  if (cache) return cache;
  try {
    const t = window.SK.ui.today();
    const [d, v] = await Promise.all([sb.from('param_defs').select('key,unit'), sb.from('param_values').select('key,value,valid_from').lte('valid_from', t).order('valid_from', { ascending: false })]);
    if (d.error || v.error) throw new Error('params');
    const unit = Object.fromEntries(d.data.map(x => [x.key, x.unit])), m = {};
    for (const r of v.data) if (!m[r.key]) m[r.key] = { value: Number(r.value), from: r.valid_from, unit: unit[r.key] || '' };
    cache = m; store.set('params', JSON.stringify(m)); return m;
  } catch { try { return JSON.parse(store.get('params') || '{}'); } catch { return {}; } }
}
const num = n => new Intl.NumberFormat('pl-PL', { maximumFractionDigits: 4 }).format(n);
function fill(text, params, withDate) {
  return text.replace(/\{([a-z0-9_]+)(?:\|([^}]*))?\}/g, (m, k, fb) => {
    const p = params[k];
    if (p) return num(p.value) + (p.unit === '%' ? '%' : p.unit ? ' ' + p.unit : '') + (withDate ? ` (od ${pl(p.from)})` : '');
    return fb ? fb + (withDate ? ' (wg ustawy, brak w paczce)' : '') : 'brak w paczce parametrów';
  });
}
async function showTerm(key) {
  const g = GL[key], p = await getParams();
  const h = t => el('h3', {}, t), ul = a => el('ul', {}, ...a.map(t => el('li', {}, fill(t, p, false))));
  const d = el('dialog', { class: 'gl' }, el('h2', {}, g.title), el('p', {}, g.short),
    h('Dla kogo'), el('p', {}, g.who),
    g.conditions.length ? [h('Warunki'), ul(g.conditions)] : '',
    g.limits.length ? [h('Limity i stawki (z paczki parametrów)'), el('ul', { class: 'list' }, ...g.limits.map(([l, t]) => el('li', {}, el('span', {}, l), el('strong', {}, fill(t, p, true)))))] : '',
    g.watch.length ? [h('Na co uważać'), ul(g.watch)] : '',
    g.changes ? [h('Możliwe zmiany'), el('p', {}, g.changes)] : '',
    g.sources.length ? [h('Źródła'), el('ul', {}, ...g.sources.filter(s => /^https:\/\//.test(s[1])).map(s => el('li', {}, el('a', { href: s[1], target: '_blank', rel: 'noopener noreferrer' }, s[0]))))] : '',
    el('p', { class: 'muted' }, `Sprawdzono: ${g.verified}. Informacja ogólna, nie porada podatkowa. Zasady i limity się zmieniają.`),
    el('button', { class: 'btn', onclick: () => { d.close(); d.remove(); } }, 'Zamknij'));
  document.body.append(d); d.showModal();
}
window.SK.glossary = GL; window.SK.showTerm = showTerm;
})();
