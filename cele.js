(() => {
'use strict';
const { el, toast, sb, state } = window.SK;
const { modal, fld, num, today, money, load, calc } = window.SK.ui;
const view = document.getElementById('view');
const pl = d => (d ? d.split('-').reverse().join('.') : '');
const monthsTo = d => Math.max(0, Math.ceil((Date.parse(d + 'T12:00:00') - Date.now()) / (30.44 * 864e5)));
const bad = v => v === null || isNaN(v);

async function fetchGoals() {
  const [g, l] = await Promise.all([sb.from('goals').select('*').eq('is_archived', false).order('target_on', { ascending: true, nullsFirst: false }), sb.from('goal_positions').select('goal_id,position_id')]);
  if (g.error || l.error) throw new Error('Nie udało się wczytać celów.');
  return { goals: g.data, links: l.data };
}
// Cele z najbliższym terminem dostają środki jako pierwsze, gdy pozycja jest przypisana do kilku celów
function allocate(goals, links, c) {
  const left = {};
  for (const p of state.data.positions) if (!p.is_liability) { const v = c.latest[p.id]; left[p.id] = v ? Number(v.amount) : 0; }
  const order = [...goals].sort((a, b) => (a.target_on || '9999-12-31').localeCompare(b.target_on || '9999-12-31') || a.created_at.localeCompare(b.created_at));
  const res = {};
  for (const gl of order) {
    const need = Number(gl.target_amount); let got = 0;
    for (const lk of links.filter(x => x.goal_id === gl.id)) { const take = Math.min(left[lk.position_id] || 0, need - got); if (take > 0) { left[lk.position_id] -= take; got += take; } }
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
  const line = got >= target ? 'Cel osiągnięty.' : !linked ? 'Przypisz pozycje, aby zobaczyć postęp.'
    : g.target_on ? (m > 0 ? `Do ${pl(g.target_on)} (za ${m} mies.): brakuje ${money(need)}, ok. ${money(need / m)} miesięcznie.` : `Termin ${pl(g.target_on)} minął, brakuje ${money(need)}.`) : `Bez terminu, brakuje ${money(need)}.`;
  return [el('div', { class: 'pr' }, el('strong', {}, g.name), el('span', {}, `${money(got)} z ${money(target)}`)), progress(got / target * 100), el('div', { class: 'muted' }, line)];
}

async function goalsTile() {
  if (state.offline || !state.data) return null;
  let r; try { r = await fetchGoals(); } catch { return null; }
  if (!r.goals.length) return null;
  const c = calc(), got = allocate(r.goals, r.links, c);
  return el('section', { class: 'card' }, el('h2', {}, 'Cele'),
    ...r.goals.slice(0, 3).map(g => el('div', { class: 'goal' }, ...goalBlock(g, got[g.id], r.links.some(x => x.goal_id === g.id)))),
    el('button', { class: 'btn ghost', onclick: () => showGoals() }, 'Wszystkie cele'));
}

function goalDialog(g, links, after) {
  const assets = state.data.positions.filter(p => !p.is_liability);
  const name = el('input', { type: 'text', maxlength: 60, value: g ? g.name : '', placeholder: 'np. Wakacje, remont, poduszka' });
  const amount = el('input', { type: 'text', inputmode: 'decimal', value: g ? g.target_amount : '' });
  const date = el('input', { type: 'date', value: g && g.target_on ? g.target_on : '' });
  const boxes = assets.map(p => ({ p, cb: el('input', { type: 'checkbox', checked: !!g && links.some(x => x.goal_id === g.id && x.position_id === p.id) }) }));
  modal(g ? 'Edytuj cel' : 'Nowy cel', [...fld('Nazwa', name), ...fld('Kwota docelowa (zł)', amount), ...fld('Termin (opcjonalnie)', date),
    el('h2', {}, 'Z jakich pozycji'), el('p', { class: 'muted' }, 'Wartość zaznaczonych pozycji zasila cel. Gdy pozycja jest w kilku celach, najpierw zasila ten z najbliższym terminem.'),
    ...boxes.map(b => el('label', {}, b.cb, b.p.name))], async () => {
    const t = num(amount.value); if (!name.value.trim() || bad(t) || t === null || t <= 0) throw new Error('Wpisz nazwę i kwotę docelową.');
    const body = { name: name.value.trim(), target_amount: t, target_on: date.value || null };
    let id = g && g.id;
    if (g) { const { error } = await sb.from('goals').update(body).eq('id', id); if (error) throw error; }
    else { const { data, error } = await sb.from('goals').insert(body).select('id').single(); if (error) throw error; id = data.id; }
    const d = await sb.from('goal_positions').delete().eq('goal_id', id); if (d.error) throw d.error;
    const rows = boxes.filter(b => b.cb.checked).map(b => ({ goal_id: id, position_id: b.p.id }));
    if (rows.length) { const i = await sb.from('goal_positions').insert(rows); if (i.error) throw i.error; }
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
      ...r.goals.map(g => el('section', { class: 'card goal' }, ...goalBlock(g, got[g.id], r.links.some(x => x.goal_id === g.id)),
        el('div', { class: 'row' }, el('button', { class: 'btn ghost sm', onclick: () => goalDialog(g, r.links, showGoals) }, 'Edytuj'),
          el('button', { class: 'btn danger sm', onclick: async () => { if (!confirm('Usunąć ten cel?')) return; const { error } = await sb.from('goals').delete().eq('id', g.id); if (error) toast(error.message); else showGoals(); } }, 'Usuń')))));
  } catch (e) { root.replaceChildren(el('p', {}, e.message || 'Nie udało się wczytać.')); }
}
window.SK.goalsTile = goalsTile; window.SK.showGoals = showGoals;
})();
