(() => {
'use strict';
const { el, toast, sb, state } = window.SK;
const { modal, fld, num, today, money, load, calc } = window.SK.ui;
const view = document.getElementById('view');
const pl = d => (d ? d.split('-').reverse().join('.') : '');
const monthsTo = d => Math.max(0, Math.ceil((Date.parse(d + 'T12:00:00') - Date.now()) / (30.44 * 864e5)));
const SRC = { goal: 'Pozycje z rolą „Cel"', emergency_fund: 'Pozycje z rolą „Poduszka finansowa"', retirement: 'Pozycje z rolą „Emerytura"', long_term: 'Pozycje z rolą „Inwestycja długoterminowa"',
  children: 'Pozycje z rolą „Dzieci"', education: 'Pozycje z rolą „Edukacja"', current: 'Pozycje z rolą „Bieżące"', positions: 'Wybrane pozycje' };
const srcOf = (g, links) => g.source || (links.some(x => x.goal_id === g.id) ? 'positions' : 'goal');
const sourceIds = (g, links) => { const s = srcOf(g, links); return s === 'positions' ? links.filter(x => x.goal_id === g.id).map(x => x.position_id) : state.data.positions.filter(p => !p.is_liability && p.role === s).map(p => p.id); };
const bad = v => v === null || isNaN(v);

async function fetchGoals() {
  const [g, l] = await Promise.all([sb.from('goals').select('*').eq('is_archived', false).order('target_on', { ascending: true, nullsFirst: false }), sb.from('goal_positions').select('goal_id,position_id')]);
  if (g.error || l.error) throw new Error('Nie udało się wczytać celów.');
  return { goals: [...g.data].sort((x, y) => (x.target_on || '9999-12-31').localeCompare(y.target_on || '9999-12-31')), links: l.data };
}
// Cele z najbliższym terminem dostają środki jako pierwsze, gdy pozycja jest przypisana do kilku celów
function allocate(goals, links, c) {
  const left = {};
  for (const p of state.data.positions) if (!p.is_liability) { const v = c.latest[p.id]; left[p.id] = v ? Number(v.amount) : 0; }
  const order = [...goals].sort((a, b) => (a.target_on || '9999-12-31').localeCompare(b.target_on || '9999-12-31') || a.created_at.localeCompare(b.created_at));
  const res = {};
  for (const gl of order) {
    const need = Number(gl.target_amount); let got = 0;
    for (const pid of sourceIds(gl, links)) { const take = Math.min(left[pid] || 0, need - got); if (take > 0) { left[pid] -= take; got += take; } }
    res[gl.id] = got;
  }
  return res;
}
const progress = pct => {
  const b = el('div', { class: 'bar', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': Math.round(pct) }), s = el('span', { class: 'c0' });
  s.style.width = Math.min(100, pct) + '%'; b.append(s); return b;
};
function goalBlock(g, got, linked) {
  const target = Number(g.target_amount), need = Math.max(0, target - got), m = g.target_on ? monthsTo(g.target_on) : null;
  const line = got >= target ? 'Cel osiągnięty.' : !linked ? 'Brak pozycji zasilających: nadaj pozycjom rolę „Cel" w Portfelu albo wybierz konkretne pozycje w tym celu.'
    : g.target_on ? (m > 0 ? `Do ${pl(g.target_on)} (za ${m} mies.): brakuje ${money(need)}, ok. ${money(need / m)} miesięcznie.` : `Termin ${pl(g.target_on)} minął, brakuje ${money(need)}.`) : `Bez terminu, brakuje ${money(need)}.`;
  return [el('div', { class: 'pr' }, el('strong', {}, g.name), el('span', {}, `${money(got)} z ${money(target)}`)), progress(got / target * 100), el('div', { class: 'muted' }, line)];
}

async function goalsTile() {
  if (state.offline || !state.data) return null;
  let r; try { r = await fetchGoals(); } catch { return null; }
  if (!r.goals.length) return null;
  const c = calc(), got = allocate(r.goals, r.links, c);
  return el('section', { class: 'card' }, el('h2', {}, 'Cele'),
    ...r.goals.slice(0, 3).map(g => el('div', { class: 'goal' }, ...goalBlock(g, got[g.id], sourceIds(g, r.links).length > 0))),
    el('button', { class: 'btn ghost', onclick: () => showGoals() }, 'Wszystkie cele'));
}

function goalDialog(g, links, after) {
  const assets = state.data.positions.filter(p => !p.is_liability);
  const name = el('input', { type: 'text', maxlength: 60, value: g ? g.name : '', placeholder: 'np. Wakacje, remont, poduszka' });
  const amount = el('input', { type: 'text', inputmode: 'decimal', value: g ? g.target_amount : '' });
  const date = el('input', { type: 'date', value: g && g.target_on ? g.target_on : '' });
  const src = el('select', {}, ...Object.entries(SRC).map(([k, l]) => el('option', { value: k, selected: k === (g ? srcOf(g, links) : 'goal') }, l)));
  const boxes = assets.map(p => ({ p, cb: el('input', { type: 'checkbox', checked: !!g && links.some(x => x.goal_id === g.id && x.position_id === p.id) }) }));
  const pick = el('div', {}, el('p', { class: 'muted' }, 'Zaznacz pozycje zasilające ten cel.'), ...boxes.map(b => el('label', {}, b.cb, b.p.name)));
  const sync = () => { pick.hidden = src.value !== 'positions'; }; src.addEventListener('change', sync); sync();
  modal(g ? 'Edytuj cel' : 'Nowy cel', [...fld('Nazwa', name), ...fld('Kwota docelowa (zł)', amount), ...fld('Termin (opcjonalnie)', date), ...fld('Skąd bierzemy środki', src),
    el('p', { class: 'muted' }, 'Domyślnie z pozycji, którym w Portfelu nadano rolę „Cel". Gdy kilka celów korzysta z tych samych środków, najpierw zasilany jest ten z najbliższym terminem.'), pick], async () => {
    const t = num(amount.value); if (!name.value.trim() || bad(t) || t === null || t <= 0) throw new Error('Wpisz nazwę i kwotę docelową.');
    const body = { name: name.value.trim(), target_amount: t, target_on: date.value || null, source: src.value };
    let id = g && g.id;
    if (g) { const { error } = await sb.from('goals').update(body).eq('id', id); if (error) throw error; }
    else { const { data, error } = await sb.from('goals').insert(body).select('id').single(); if (error) throw error; id = data.id; }
    const d = await sb.from('goal_positions').delete().eq('goal_id', id); if (d.error) throw d.error;
    const rows = src.value === 'positions' ? boxes.filter(b => b.cb.checked).map(b => ({ goal_id: id, position_id: b.p.id })) : [];
    if (rows.length) { const i2 = await sb.from('goal_positions').insert(rows); if (i2.error) throw i2.error; }
  }, after);
}

async function showGoals() {
  state.tab = 'portfel';
  const root = el('div', {}, el('p', { class: 'muted' }, 'Wczytuję…'));
  view.replaceChildren(el('button', { class: 'btn ghost', onclick: () => window.SK.go('portfel') }, '← Portfel'), el('h1', {}, 'Cele'), root);
  if (state.offline) { root.replaceChildren(el('p', {}, 'Ten widok wymaga internetu.')); return; }
  try { await load(); const r = await fetchGoals(), c = calc(), got = allocate(r.goals, r.links, c);
    root.replaceChildren(el('button', { class: 'btn', onclick: () => goalDialog(null, r.links, showGoals) }, 'Dodaj cel'),
      el('p', { class: 'muted' }, 'Cele są ułożone od najbliższego terminu. Ten sam kapitał zasila najpierw cel z najbliższą datą.'),
      r.goals.length ? '' : el('div', { class: 'card empty' }, el('p', {}, 'Nie masz jeszcze celów.')),
      ...r.goals.map(g => el('section', { class: 'card goal' }, ...goalBlock(g, got[g.id], sourceIds(g, r.links).length > 0),
        el('div', { class: 'row' }, el('button', { class: 'btn ghost sm', onclick: () => goalDialog(g, r.links, showGoals) }, 'Edytuj'),
          el('button', { class: 'btn danger sm', onclick: async () => { if (!confirm('Usunąć ten cel?')) return; const { error } = await sb.from('goals').delete().eq('id', g.id); if (error) toast(error.message); else showGoals(); } }, 'Usuń')))));
  } catch (e) { root.replaceChildren(el('p', {}, e.message || 'Nie udało się wczytać.')); }
}
window.SK.goalsTile = goalsTile; window.SK.showGoals = showGoals;
})();
