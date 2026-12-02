(() => {
'use strict';
const { el, toast, sb, state } = window.SK;
const { modal, fld, num, today } = window.SK.ui;
const view = document.getElementById('view');
const pl = d => (d ? d.split('-').reverse().join('.') : '');
const fmt = (n, u) => { const s = new Intl.NumberFormat('pl-PL', { maximumFractionDigits: 4 }).format(Number(n)); return u === '%' ? s + '%' : u ? `${s} ${u}` : s; };
const CAT = { emerytalne: 'Emerytalne i oszczędzanie', podatki: 'Podatki', praca: 'Praca i ZUS', rynek: 'Rynek i stopy', obligacje: 'Obligacje skarbowe' };
const safeUrl = u => (u && /^https:\/\//.test(u) ? u : null);
const send = async (items, apply) => {
  const { data, error } = await sb.rpc('import_params', { p_payload: { schema: 'skarbiec-params-v1', items }, p_apply: apply });
  if (error) throw error; return data;
};
const rowText = r => `${r.label || r.key}: ${r.old == null ? 'brak' : fmt(r.old, r.unit)} → ${r.new == null ? '?' : fmt(r.new, r.unit)}${r.valid_from ? ' od ' + pl(r.valid_from) : ''}`;
const STATUS = { ok: 'nowa wartość', same: 'bez zmian', warn: 'DUŻA ZMIANA, sprawdź źródło', error: 'BŁĄD' };

function editDialog(def, cur, after) {
  const v = el('input', { type: 'text', inputmode: 'decimal', value: cur ? cur.value : '' }), d = el('input', { type: 'date', value: today() });
  const u = el('input', { type: 'text', maxlength: 300, value: cur && cur.source_url ? cur.source_url : '', placeholder: 'https://… (oficjalne źródło)' });
  const n = el('input', { type: 'text', maxlength: 300, placeholder: 'Opcjonalnie, np. rozporządzenie z dnia…' });
  modal(def.label, [...fld(`Wartość (${def.unit || 'liczba'})`, v), ...fld('Obowiązuje od', d), ...fld('Adres źródła', u), ...fld('Opis źródła', n)], async () => {
    const x = num(v.value); if (x === null || isNaN(x)) throw new Error('Wpisz poprawną wartość.');
    const r = await send([{ key: def.key, value: x, valid_from: d.value, source_url: u.value.trim() || null, source_note: n.value.trim() || null }], true);
    const bad = r.report.find(i => i.status === 'error'); if (bad) throw new Error(bad.message);
  }, after);
}

function importDialog(after) {
  const ta = el('textarea', { rows: 9, placeholder: '{"schema":"skarbiec-params-v1","items":[…]}' }), out = el('div'); let last = null;
  ta.addEventListener('input', () => { last = null; });
  const check = el('button', { class: 'btn ghost', type: 'button', onclick: async () => {
    let payload; try { payload = JSON.parse(ta.value); } catch { toast('To nie jest poprawny JSON.'); return; }
    try {
      const { data, error } = await sb.rpc('import_params', { p_payload: payload, p_apply: false }); if (error) throw error;
      last = { payload, errors: data.errors };
      out.replaceChildren(el('p', { class: 'muted' }, `Pozycji: ${data.report.length}, błędów: ${data.errors}. Nic jeszcze nie zapisano.`),
        ...data.report.map(r => el('div', { class: 'item' }, el('div', {}, rowText(r)), el('div', { class: r.status === 'warn' || r.status === 'error' ? 'warnline' : 'muted' }, STATUS[r.status] + (r.message ? ': ' + r.message : '')))));
    } catch (e) { toast(e.message || 'Nie udało się sprawdzić.'); }
  } }, 'Sprawdź, bez zapisu');
  modal('Import parametrów', [...fld('Wklej JSON z paczką', ta), check, out], async () => {
    if (!last) throw new Error('Najpierw kliknij „Sprawdź, bez zapisu".');
    if (last.errors) throw new Error('Popraw błędy w JSON przed zapisem.');
    const { data, error } = await sb.rpc('import_params', { p_payload: last.payload, p_apply: true }); if (error) throw error;
    toast(`Zapisano ${data.applied} wartości.`);
  }, after);
}

async function showParams() {
  state.tab = 'ust';
  const root = el('div', {}, el('p', { class: 'muted' }, 'Wczytuję…'));
  view.replaceChildren(el('button', { class: 'btn ghost', onclick: () => window.SK.go('ust') }, '← Ustawienia'), el('h1', {}, 'Parametry'), root);
  if (state.offline) { root.replaceChildren(el('p', {}, 'Ten widok wymaga internetu.')); return; }
  const [d, v, a] = await Promise.all([sb.from('param_defs').select('*').order('sort_order'), sb.from('param_values').select('*').order('valid_from', { ascending: false }), sb.rpc('is_admin')]);
  if (d.error || v.error) { root.replaceChildren(el('p', {}, 'Nie udało się wczytać. Sprawdź, czy w bazie uruchomiono SQL 11.')); return; }
  const t = today(), year = t.slice(0, 4), admin = a.data === true, missing = [];
  const forGem = async () => {
    const cur = key => v.data.find(x => x.key === key && x.valid_from <= t);
    const out = { schema: 'skarbiec-params-v1', today: t,
      keys: d.data.map(x => ({ key: x.key, label: x.label, unit: x.unit, min: Number(x.min_value), max: Number(x.max_value), yearly: x.yearly })),
      current: d.data.map(x => { const c = cur(x.key); return c ? { key: x.key, value: Number(c.value), valid_from: c.valid_from, source_url: c.source_url } : { key: x.key, value: null }; }) };
    try { await navigator.clipboard.writeText(JSON.stringify(out)); toast('Skopiowano. Wklej to do Gema i dopisz polecenie.'); } catch { toast('Nie udało się skopiować do schowka.'); }
  };
  const sections = Object.entries(CAT).map(([c, title]) => {
    let stale = 0;
    const rows = d.data.filter(x => x.category === c).map(def => {
      const vals = v.data.filter(x => x.key === def.key), cur = vals.find(x => x.valid_from <= t), nxt = vals.filter(x => x.valid_from > t).pop();
      const old = def.yearly && (!cur || cur.valid_from.slice(0, 4) < year); if (old) { stale++; missing.push(def.label); }
      const url = cur && safeUrl(cur.source_url);
      return el('div', { class: 'item' }, el('div', { class: 'pr' }, el('span', {}, def.label), el('strong', {}, cur ? fmt(cur.value, def.unit) : 'brak')),
        cur ? el('div', { class: 'muted' }, `od ${pl(cur.valid_from)} `, url ? el('a', { href: url, target: '_blank', rel: 'noopener noreferrer' }, 'źródło') : '', !url && cur.source_note ? cur.source_note : '') : null,
        nxt ? el('div', { class: 'muted' }, `Od ${pl(nxt.valid_from)}: ${fmt(nxt.value, def.unit)}`) : null,
        old ? el('div', { class: 'warnline' }, `Brak wartości na ${year}`) : null,
        admin ? el('button', { class: 'btn ghost sm', onclick: () => editDialog(def, cur, showParams) }, 'Zmień') : null);
    });
    return el('details', { class: 'card', open: stale > 0 }, el('summary', {}, title + (stale ? ` (do uzupełnienia: ${stale})` : '')), ...rows);
  });
  root.replaceChildren(
    el('section', { class: 'card' }, el('p', {}, 'Wartości używane w kalkulatorach: limity, stawki, stopy. Każda ma datę obowiązywania i źródło.'),
      missing.length ? el('p', { class: 'warnline' }, `Brakuje aktualnych wartości na ${year}: ${missing.length}.`) : el('p', { class: 'muted' }, 'Wszystkie roczne parametry mają wartość na ten rok.'),
      admin ? el('div', { class: 'row' }, el('button', { class: 'btn', onclick: () => importDialog(showParams) }, 'Importuj JSON'), el('button', { class: 'btn ghost', onclick: forGem }, 'Skopiuj dane dla Gema')) : el('div', {}, el('p', { class: 'muted' }, a.error ? `Nie udało się sprawdzić uprawnień: ${a.error.message}` : 'Parametry aktualizuje administrator aplikacji.'),
        el('button', { class: 'btn ghost sm', onclick: async () => { const e = ((state.user && state.user.email) || '').replace(/'/g, "''"); const q = `insert into public.app_admins (user_id) select id from auth.users where lower(email) = lower('${e}') on conflict do nothing;`; try { await navigator.clipboard.writeText(q); toast('Skopiowano polecenie. Uruchom je w Supabase (SQL Editor), potem odśwież aplikację.'); } catch { toast('Nie udało się skopiować do schowka.'); } } }, 'Jestem administratorem, a nie widzę narzędzi'))),
    ...sections);
}
window.SK.showParams = showParams;
})();
