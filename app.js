(() => {
'use strict';
const C = window.SKARBIEC_CONFIG || {};
// Adres projektu: bez spacji, bez końcowego "/" i bez dopisków /rest/v1 lub /auth/v1
const baseUrl = (C.SUPABASE_URL || '').trim().replace(/\/(rest|auth)\/v1.*$/, '').replace(/\/+$/, '');
const configured = baseUrl && !baseUrl.includes('TWOJ');
const sb = configured ? supabase.createClient(baseUrl, (C.SUPABASE_KEY || '').trim()) : null;
const view = document.getElementById('view');
const tabs = document.getElementById('tabs');
const state = { user: null, hh: null, offline: false, tab: 'start' };

// ---------- narzędzia ----------
const store = {
  get: k => { try { return localStorage.getItem('skarbiec.' + k); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem('skarbiec.' + k, v); } catch {} },
  del: k => { try { localStorage.removeItem('skarbiec.' + k); } catch {} }
};
// Budowanie DOM przez textContent: dane użytkownika nigdy nie trafiają do innerHTML
const el = (tag, props = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') n.className = v;
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else if (v !== false && v != null) n.setAttribute(k, v === true ? '' : v);
  }
  n.append(...kids.flat().filter(x => x != null));
  return n;
};
const toast = (msg, action) => {
  const t = el('div', { class: 'toast', role: 'status' }, el('span', {}, msg));
  if (action) t.append(el('button', { class: 'btn', onclick: action.fn }, action.label));
  document.body.append(t);
  setTimeout(() => t.remove(), action ? 15000 : 4500);
};
const guard = fn => async e => {
  const b = e.currentTarget; b.disabled = true;
  try { await fn(e); } catch (err) { toast(err.message || 'Coś poszło nie tak. Spróbuj ponownie.'); }
  finally { b.disabled = false; }
};
const applyTheme = () => {
  const t = store.get('theme') || 'auto';
  if (t === 'auto') document.documentElement.removeAttribute('data-theme');
  else document.documentElement.dataset.theme = t;
};
const needOnline = () => { if (!navigator.onLine) throw new Error('Ta akcja wymaga internetu.'); };

// ---------- logowanie ----------
function renderAuth(mode = 'login') {
  tabs.hidden = true;
  const reg = mode === 'register';
  const name = el('input', { type: 'text', maxlength: 40, autocomplete: 'nickname' });
  const email = el('input', { type: 'email', autocomplete: 'email', required: true });
  const pass = el('input', { type: 'password', minlength: reg ? 10 : 1, required: true, autocomplete: reg ? 'new-password' : 'current-password' });
  const submit = guard(async () => {
    needOnline();
    if (reg) {
      const { error } = await sb.auth.signUp({ email: email.value.trim(), password: pass.value, options: { data: { display_name: name.value.trim() || 'Użytkownik' } } });
      if (error) throw error;
      toast('Sprawdź e-mail i potwierdź adres, potem się zaloguj.');
      renderAuth('login');
    } else {
      const { error } = await sb.auth.signInWithPassword({ email: email.value.trim(), password: pass.value });
      if (error) throw error;
      boot();
    }
  });
  const form = el('form', { class: 'card', onsubmit: e => { e.preventDefault(); submit({ currentTarget: e.target.querySelector('button[type=submit]') }); } },
    reg ? [el('label', {}, 'Twoje imię'), name] : null,
    el('label', {}, 'E-mail'), email,
    el('label', {}, reg ? 'Hasło (min. 10 znaków)' : 'Hasło'), pass,
    el('button', { class: 'btn', type: 'submit' }, reg ? 'Załóż konto' : 'Zaloguj'));
  view.replaceChildren(
    el('h1', {}, 'Skarbiec'),
    el('p', { class: 'muted' }, 'Budżet domowy, majątek i kalkulatory. Bez numerów kont i haseł do banków.'),
    el('div', { class: 'seg' },
      el('button', { class: 'btn' + (reg ? ' ghost' : ''), onclick: () => renderAuth('login') }, 'Logowanie'),
      el('button', { class: 'btn' + (reg ? '' : ' ghost'), onclick: () => renderAuth('register') }, 'Nowe konto')),
    form);
}

// ---------- pierwsze uruchomienie: gospodarstwo ----------
function renderOnboarding() {
  tabs.hidden = true;
  const hhName = el('input', { type: 'text', maxlength: 60, placeholder: 'np. Nasz dom' });
  const code = el('input', { type: 'text', maxlength: 12, placeholder: 'Kod od partnera', autocapitalize: 'characters' });
  view.replaceChildren(
    el('h1', {}, 'Zaczynamy'),
    el('p', { class: 'muted' }, 'Gospodarstwo to wspólna przestrzeń Waszych finansów. Widzicie i edytujecie to samo.'),
    el('section', { class: 'card' }, el('h2', {}, 'Załóż gospodarstwo'), hhName,
      el('button', { class: 'btn', onclick: guard(async () => {
        needOnline();
        if (!hhName.value.trim()) throw new Error('Wpisz nazwę gospodarstwa.');
        const { error } = await sb.rpc('create_household', { p_name: hhName.value });
        if (error) throw error;
        boot();
      }) }, 'Utwórz')),
    el('section', { class: 'card' }, el('h2', {}, 'Dołącz do partnera'),
      el('p', { class: 'muted' }, 'Wpisz kod, który wygenerował właściciel. Dostęp dostaniesz po jego zatwierdzeniu.'), code,
      el('div', { class: 'row' },
        el('button', { class: 'btn', onclick: guard(async () => {
          needOnline();
          const { error } = await sb.rpc('request_join', { p_code: code.value });
          if (error) throw error;
          toast('Prośba wysłana. Poczekaj na zatwierdzenie i odśwież.');
        }) }, 'Wyślij prośbę'),
        el('button', { class: 'btn ghost', onclick: () => boot() }, 'Odśwież'))),
    el('section', { class: 'card' }, el('h2', {}, 'Tylko rozliczenia grupowe'), el('p', { class: 'muted' }, 'Jeśli znajomy zaprosił Cię do wspólnych rachunków, nie musisz zakładać gospodarstwa.'),
      el('button', { class: 'btn ghost', onclick: () => window.SK.showGroups({ standalone: true }) }, 'Przejdź do grup')),
    el('button', { class: 'btn danger', onclick: signOut }, 'Wyloguj'));
}

// ---------- powłoka z dolnym paskiem ----------
const ICONS = {
  start: '<path d="M3 11l9-8 9 8v10h-6v-6H9v6H3z"/>',
  portfel: '<rect x="3" y="6" width="18" height="14" rx="2"/><path d="M3 10h18M16 15h2"/>',
  add: '<path d="M12 5v14M5 12h14"/>',
  kalk: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 7h8M8 12h2M14 12h2M8 16h2M14 16h2"/>',
  ust: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"/>'
};
const TABS = [['start', 'Start'], ['portfel', 'Portfel'], ['add', 'Dodaj'], ['kalk', 'Kalkulator'], ['ust', 'Ustawienia']];

function renderShell() {
  tabs.hidden = false;
  tabs.replaceChildren(...TABS.map(([id, label]) => {
    const b = el('button', { class: id === 'add' ? 'add' : '', 'aria-label': label, 'aria-current': id === state.tab ? 'page' : null, disabled: id === 'add' && state.offline,
      onclick: () => id === 'add' ? openAdd() : go(id) });
    b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[id]}</svg>`;
    b.append(id === 'add' ? '' : el('span', {}, label));
    return b;
  }));
  go(state.tab);
}
function go(id) {
  state.tab = id;
  tabs.querySelectorAll('button').forEach((b, i) => b.setAttribute('aria-current', TABS[i][0] === id ? 'page' : 'false'));
  const banner = state.offline ? [el('div', { class: 'banner' }, 'Tryb offline: dane z ostatniej synchronizacji, dodawanie wyłączone.')] : [];
  const placeholders = {
    start: ['Start', 'Tu zobaczysz majątek netto, proporcje i podsumowania wydatków.', 'Pojawi się w etapie 3.'],
    portfel: ['Portfel', 'Pozycje majątku, „pokrowce", zobowiązania i cele.', 'Pojawi się w etapie 3.'],
    kalk: ['Kalkulator', 'Nadpłata kredytu, ulga IKZE i inne obliczenia liczone lokalnie.', 'Pojawi się w etapie 5.']
  };
  if (id === 'ust') { view.replaceChildren(...banner); viewSettings(); return; }
  if (window.SK.views && window.SK.views[id]) { view.replaceChildren(...banner); window.SK.views[id](); return; }
  const [t, d, s] = placeholders[id];
  view.replaceChildren(...banner, el('h1', {}, t), el('div', { class: 'card empty' }, el('p', {}, d), el('p', { class: 'muted' }, s)));
}
function openAdd() {
  if (window.SK.openAdd) return window.SK.openAdd();
  const d = el('dialog', {}, el('h2', {}, 'Szybkie dodawanie'),
    el('p', { class: 'muted' }, 'Wydatek, przychód i wpis wartości dodamy w kolejnych etapach.'),
    el('button', { class: 'btn', onclick: () => { d.close(); d.remove(); } }, 'Zamknij'));
  document.body.append(d); d.showModal();
}

// ---------- ustawienia ----------
async function viewSettings() {
  const hh = state.hh, owner = hh.role === 'owner';
  const members = el('ul', { class: 'list' });
  const pending = el('div');
  const inviteBox = el('div');
  const hhCard = el('section', { class: 'card' }, el('h2', {}, hh.name), el('p', { class: 'muted' }, owner ? 'Jesteś właścicielem' : 'Jesteś członkiem'), members);
  if (owner && !state.offline) hhCard.append(
    el('button', { class: 'btn ghost', onclick: guard(async () => {
      const { data, error } = await sb.rpc('create_invite');
      if (error) throw error;
      inviteBox.replaceChildren(el('div', { class: 'code' }, data), el('p', { class: 'muted' }, 'Kod ważny 24 godziny. Po jego wpisaniu zatwierdzisz prośbę tutaj.'));
    }) }, 'Zaproś partnera'), inviteBox, pending);

  const theme = el('select', { onchange: e => { store.set('theme', e.target.value); applyTheme(); } },
    ...[['auto', 'Jak w systemie'], ['light', 'Jasny'], ['dark', 'Ciemny']].map(([v, l]) => el('option', { value: v, selected: (store.get('theme') || 'auto') === v }, l)));
  const off = el('input', { type: 'checkbox', checked: store.get('offline') !== '0', onchange: e => {
    store.set('offline', e.target.checked ? '1' : '0');
    if (!e.target.checked) { store.del('cache'); store.del('data'); }
  } });

  view.append(el('h1', {}, 'Ustawienia'), hhCard,
    el('section', { class: 'card' }, el('h2', {}, 'Wygląd i dane'), el('label', {}, 'Motyw'), theme,
      el('label', {}, off, 'Zapamiętuj dane do podglądu offline'),
      el('p', { class: 'muted' }, 'Wylogowanie zawsze czyści dane zapamiętane na tym urządzeniu.')),
    el('section', { class: 'card' }, el('h2', {}, 'Prywatność'),
      el('ul', {}, ...['Wpisuj kwoty zaokrąglone, nie co do grosza.',
        'Nie wpisuj haseł, PIN-ów, numerów rachunków, PESEL-i ani numerów polis.',
        'Nazwy pozycji mogą być ogólne, np. „konto główne", bez nazwy banku.',
        'Dane trzymamy w Supabase z włączoną izolacją (RLS): widzi je tylko Twoje gospodarstwo.'].map(t => el('li', {}, t)))),
    owner ? el('section', { class: 'card' }, el('h2', {}, 'Dane testowe'), el('p', { class: 'muted' }, 'Usuwa wszystkie dane finansowe gospodarstwa: pozycje, wydatki, przychody, cele, kredyty, abonamenty, ubezpieczenia i loterię. Zostają konto, gospodarstwo, kategorie i klasy aktywów.'),
      el('button', { class: 'btn danger', onclick: async () => { if (!confirm('Usunąć WSZYSTKIE dane finansowe gospodarstwa? Tego nie da się cofnąć.')) return; if (prompt('Wpisz USUŃ, aby potwierdzić.') !== 'USUŃ') return; const { error } = await sb.rpc('reset_household_data'); if (error) toast(error.message); else { store.del('data'); toast('Dane zostały usunięte.'); go('start'); } } }, 'Usuń wszystkie dane finansowe')) : '',
    window.SK.showParams ? el('section', { class: 'card' }, el('h2', {}, 'Parametry'), el('p', { class: 'muted' }, 'Limity, stawki podatków, stopy i inne wartości używane w kalkulatorach.'), el('button', { class: 'btn ghost', onclick: () => window.SK.showParams() }, 'Zobacz parametry')) : '',
    el('section', { class: 'card' }, el('h2', {}, 'Konto'), el('p', { class: 'muted' }, state.user.email),
      el('button', { class: 'btn danger', onclick: signOut }, 'Wyloguj')));

  if (state.offline) return;
  const [m, p] = await Promise.all([sb.from('household_members').select('user_id,role'), sb.from('profiles').select('id,display_name')]);
  const names = Object.fromEntries((p.data || []).map(x => [x.id, x.display_name]));
  members.replaceChildren(...(m.data || []).map(x => el('li', {}, names[x.user_id] || 'Użytkownik', el('span', { class: 'muted' }, x.role === 'owner' ? 'właściciel' : 'członek'))));
  if (owner) loadPending(pending, names);
}
async function loadPending(box, knownNames) {
  const { data } = await sb.from('household_invites').select('id,requested_by').eq('status', 'requested').gt('expires_at', new Date().toISOString());
  if (!data || !data.length) return;
  const { data: ps } = await sb.from('profiles').select('id,display_name').in('id', data.map(x => x.requested_by));
  const names = { ...knownNames, ...Object.fromEntries((ps || []).map(x => [x.id, x.display_name])) };
  box.replaceChildren(el('h2', {}, 'Prośby o dołączenie'), ...data.map(inv => el('div', { class: 'row' },
    el('span', {}, names[inv.requested_by] || 'Użytkownik'),
    el('button', { class: 'btn', onclick: guard(async () => { const { error } = await sb.rpc('approve_join', { p_invite_id: inv.id }); if (error) throw error; toast('Dodano do gospodarstwa.'); go('ust'); }) }, 'Zatwierdź'),
    el('button', { class: 'btn ghost', onclick: guard(async () => { const { error } = await sb.rpc('reject_join', { p_invite_id: inv.id }); if (error) throw error; go('ust'); }) }, 'Odrzuć'))));
}

async function signOut() {
  store.del('cache'); store.del('data');
  await sb.auth.signOut();
  state.user = null; state.hh = null;
  renderAuth();
}

// ---------- start ----------
async function boot() {
  applyTheme();
  if (!configured) {
    view.replaceChildren(el('h1', {}, 'Skarbiec'), el('div', { class: 'card' }, el('p', {}, 'Uzupełnij plik config.js adresem projektu i kluczem publicznym Supabase.')));
    return;
  }
  const { data: { session } } = await sb.auth.getSession();
  if (!session) return renderAuth();
  state.user = session.user;
  try {
    const { data, error } = await sb.from('household_members').select('role, households(id,name)').eq('user_id', state.user.id).maybeSingle();
    if (error) throw error;
    state.hh = data ? { id: data.households.id, name: data.households.name, role: data.role } : null;
    state.offline = false;
    if (state.hh) sb.rpc('process_subscriptions').then(r => { if (r.data > 0) toast(`Dodano ${r.data} wydatków z abonamentów.`); }, () => {});
    if (store.get('offline') !== '0') store.set('cache', JSON.stringify({ hh: state.hh, at: Date.now() }));
  } catch (e) {
    const c = store.get('cache');
    if (c && store.get('offline') !== '0') { state.hh = JSON.parse(c).hh; state.offline = true; }
    else { view.replaceChildren(el('h1', {}, 'Brak połączenia'), el('p', { class: 'muted' }, 'Połącz się z internetem i spróbuj ponownie.'), el('button', { class: 'btn', onclick: boot }, 'Spróbuj ponownie')); return; }
  }
  state.hh ? renderShell() : renderOnboarding();
  if (window.SK.checkJoin) window.SK.checkJoin();
}

function registerSW() {
  if (!('serviceWorker' in navigator)) return;
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (!reloading) { reloading = true; location.reload(); } });
  navigator.serviceWorker.register('sw.js').then(reg => reg.addEventListener('updatefound', () => {
    const w = reg.installing;
    w && w.addEventListener('statechange', () => {
      if (w.state === 'installed' && navigator.serviceWorker.controller) toast('Dostępna nowa wersja.', { label: 'Odśwież', fn: () => w.postMessage('skip') });
    });
  }));
}

if (sb) sb.auth.onAuthStateChange(ev => { if (ev === 'SIGNED_OUT') renderAuth(); });
window.addEventListener('online', () => state.offline && boot());
window.SK = { el, toast, sb, state, store, go, renderOnboarding };
registerSW();
boot();
})();
