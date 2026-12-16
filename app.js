/* ZiPMEAL Lite – alternatív zipmeal.hu kliens (PWA)
 *
 * Copyright (C) 2026 KecskeTech
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU Affero General Public License as published by
 * the Free Software Foundation, either version 3 of the License, or
 * (at your option) any later version.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
 * GNU Affero General Public License for more details.
 *
 * You should have received a copy of the GNU Affero General Public License
 * along with this program. If not, see <https://www.gnu.org/licenses/>.
 */
'use strict';

const API = 'https://zipmeal.hu/api';

/* A kísérleti (v2) felület a /v2 címen érhető el. Ugyanez az app.js fut
   mindkét helyen; a v2.html data-v2="1" attribútuma kapcsolja be a heti
   csíkot és az összecsukható napokat. Így a cache-, API- és offline-logika
   közös marad, az éles nézetet pedig nem érinti. */
const V2_MODE = document.documentElement.dataset.v2 === '1';

/* A hagyományos (V1) felület heti vagy napi bontásban jeleníthető meg. A
   választás a beállításokban kapcsolható; a modern (V2) nézetre nem
   vonatkozik, ezért ott a kapcsoló szürkítve jelenik meg. */
const V1_LAYOUT_KEY = 'zm_v1_layout';

function v1Layout() {
  try { return localStorage.getItem(V1_LAYOUT_KEY) === 'day' ? 'day' : 'week'; }
  catch (_) { return 'week'; }
}

function isDayView() {
  return !V2_MODE && v1Layout() === 'day';
}

/* ---------- token storage ---------- */
const store = {
  get access() { return localStorage.getItem('zm_access'); },
  set access(t) { t ? localStorage.setItem('zm_access', t) : localStorage.removeItem('zm_access'); },
  get refresh() { return localStorage.getItem('zm_refresh'); },
  set refresh(t) { t ? localStorage.setItem('zm_refresh', t) : localStorage.removeItem('zm_refresh'); },
};

/* ---------- téma (sötét / világos) ----------
   A sötét az alapértelmezett. A kezdeti data-theme attribútumot az
   index.html inline szkriptje állítja be még a CSS előtt (villanás nélkül),
   itt csak szinkronban tartjuk a meta színt, a gomb feliratát és mentünk. */
const THEME_KEY = 'zm_theme';

function applyTheme(theme) {
  const t = theme === 'light' ? 'light' : 'dark';
  document.documentElement.dataset.theme = t;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', t === 'dark' ? '#0f0f18' : '#f2f3fa');
  const btn = document.getElementById('theme-toggle');
  if (btn) {
    const label = t === 'dark' ? 'Világos mód' : 'Sötét mód';
    btn.setAttribute('aria-label', label);
    btn.setAttribute('title', label);
    btn.setAttribute('aria-pressed', String(t === 'dark'));
  }
}

function setTheme(theme) {
  applyTheme(theme);
  try { localStorage.setItem(THEME_KEY, theme === 'light' ? 'light' : 'dark'); } catch (_) { /* privát mód */ }
}

function initTheme() {
  let saved = null;
  try { saved = localStorage.getItem(THEME_KEY); } catch (_) { /* privát mód */ }
  applyTheme(saved === 'light' ? 'light' : 'dark');
  document.getElementById('theme-toggle')?.addEventListener('click', () => {
    setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
  });
}

initTheme();

/* ---------- beállítások menü ----------
   A fogaskerék a topbarban kis dropdownot nyit; ebben van a V1/V2 felület-
   kapcsoló. Mindkét nézet tartalmazza, de a hivatkozások opcionálisak. */
function initSettingsMenu() {
  const btn = document.getElementById('settings-btn');
  const menu = document.getElementById('settings-menu');
  if (!btn || !menu) return;

  const setOpen = (open) => {
    menu.hidden = !open;
    btn.setAttribute('aria-expanded', String(open));
  };

  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    const installHint = document.getElementById('install-hint');
    if (installHint) installHint.hidden = true;
    const installBtn = document.getElementById('install-btn');
    if (installBtn) installBtn.setAttribute('aria-expanded', 'false');
    setOpen(menu.hidden);
  });

  document.addEventListener('click', (e) => {
    if (menu.hidden) return;
    if (!e.target.closest('.settings-wrap')) setOpen(false);
  });

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || menu.hidden) return;
    setOpen(false);
    btn.focus();
  });
}

initSettingsMenu();

/* ---------- hagyományos nézet: heti / napi ----------
   A V1/V2 kapcsoló alatt egy második, csak a hagyományos felületre vonatkozó
   váltó. Modern nézetben (v2.html) szürkítve, nem kattinthatóan jelenik meg. */
function syncLayoutSetting() {
  const layout = v1Layout();
  document.querySelectorAll('[data-v1-layout]').forEach((btn) => {
    const active = btn.dataset.v1Layout === layout;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', String(active));
  });
  const group = document.getElementById('traditional-layout-group');
  if (!group) return;
  group.classList.toggle('is-disabled', V2_MODE);
  group.setAttribute('aria-disabled', String(V2_MODE));
  group.querySelectorAll('button').forEach((b) => { b.disabled = V2_MODE; });
}

function initLayoutSetting() {
  syncLayoutSetting();
  document.querySelectorAll('[data-v1-layout]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (V2_MODE || btn.disabled || v1Layout() === btn.dataset.v1Layout) return;
      try { localStorage.setItem(V1_LAYOUT_KEY, btn.dataset.v1Layout === 'day' ? 'day' : 'week'); } catch (_) { /* privát mód */ }
      state.dayIso = null;
      syncLayoutSetting();
      if (state.data && !document.getElementById('main-view').hidden) renderDays();
    });
  });
}

initLayoutSetting();

/* ---------- telepítés (PWA) ----------
   Chromiumon a beforeinstallprompt natív telepítő párbeszédjét nyitja.
   iOS/Safari és Firefox esetén nincs ilyen esemény, ezért rövid útmutatót
   mutatunk. Telepített (standalone) módban a gomb nem jelenik meg. */
function initInstall() {
  const btn = document.getElementById('install-btn');
  const hint = document.getElementById('install-hint');
  if (!btn || !hint) return;

  const standalone = (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) ||
    window.navigator.standalone === true;
  if (standalone) {
    const wrap = btn.closest('.install-wrap');
    if (wrap) wrap.hidden = true;
    return;
  }

  let deferredPrompt = null;

  const setOpen = (open) => {
    hint.hidden = !open;
    btn.setAttribute('aria-expanded', String(open));
  };

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
  });

  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    setOpen(false);
    const wrap = btn.closest('.install-wrap');
    if (wrap) wrap.hidden = true;
  });

  btn.addEventListener('click', async (e) => {
    e.stopPropagation();
    if (deferredPrompt) {
      const prompt = deferredPrompt;
      deferredPrompt = null;
      setOpen(false);
      try { await prompt.prompt(); } catch (_) { /* megszakítva */ }
      return;
    }
    // Nincs natív prompt (iOS/Safari, Firefox): útmutatót mutatunk.
    const settingsMenu = document.getElementById('settings-menu');
    if (settingsMenu) settingsMenu.hidden = true;
    const settingsBtn = document.getElementById('settings-btn');
    if (settingsBtn) settingsBtn.setAttribute('aria-expanded', 'false');
    setOpen(hint.hidden);
  });

  document.addEventListener('click', (e) => {
    if (hint.hidden) return;
    if (!e.target.closest('.install-wrap')) setOpen(false);
  });

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || hint.hidden) return;
    setOpen(false);
    btn.focus();
  });
}

initInstall();

/* ---------- offline cache (localStorage) ----------
   A havi orders válasz és a munkamenet-adatai localStorage-ba kerülnek, hogy
   offline is látható legyen a becsült étlap. Az API-t a service worker nem
   cache-eli, ezért ez az app-szintű cache fontos a PWA offline módhoz. */
const CACHE_PREFIX = 'zm_cache_v1_';
const cache = {
  set(key, value) {
    try {
      localStorage.setItem(CACHE_PREFIX + key, JSON.stringify({ ts: Date.now(), value }));
    } catch (_) { /* quota / privát mód */ }
  },
  get(key) {
    try {
      const raw = localStorage.getItem(CACHE_PREFIX + key);
      if (!raw) return null;
      return JSON.parse(raw)?.value ?? null;
    } catch (_) { return null; }
  },
  clear() {
    try {
      Object.keys(localStorage)
        .filter((k) => k.startsWith(CACHE_PREFIX))
        .forEach((k) => localStorage.removeItem(k));
    } catch (_) { /* ignore */ }
  },
};

function monthCacheKey(cardId, target) { return 'month_' + cardId + '_' + target; }

function saveMonthCache(target, payload) {
  if (!state.diner?.cardId || !payload?.data) return;
  cache.set(monthCacheKey(state.diner.cardId, target), {
    // A mealDict is kell az offline módhoz, különben a reggeli/vacsora
    // étkezés-típus nem azonosítható a cache-elt menüből.
    data: payload.data,
    dataNext: payload.dataNext || null,
  });
}

function loadMonthCache(target) {
  if (!state.diner?.cardId) return null;
  return cache.get(monthCacheKey(state.diner.cardId, target));
}

const sessionCache = {
  save() {
    cache.set('session', {
      isParent: state.isParent,
      diners: state.diners,
      diner: state.diner,
      profile: state.profile,
    });
  },
  load() { return cache.get('session'); },
};

/* ---------- api layer ---------- */

async function api(path, { method = 'GET', body, auth = true } = {}) {
  const headers = { Accept: 'application/json' };
  if (body) headers['Content-type'] = 'application/json';
  if (auth && store.access) headers['Authorization'] = 'Bearer ' + store.access;

  let res = await fetch(API + path, {
    method, headers,
    body: body ? JSON.stringify(body) : undefined,
  });

  // access token lejár -> refresh, majd újra
  if (res.status === 401 && auth && store.refresh) {
    const ok = await refreshTokens();
    if (!ok) { logout(); throw new Error('A munkamenet lejárt, jelentkezz be újra.'); }
    return api(path, { method, body, auth });
  }
  if (!res.ok) {
    let detail = '';
    try { detail = (await res.json())?.message || ''; } catch (_) {}
    throw new Error(`HTTP ${res.status} ${detail}`);
  }
  const ct = res.headers.get('content-type') || '';
  return ct.includes('json') ? res.json() : res.text();
}

async function refreshTokens() {
  try {
    const res = await fetch(API + '/users/refresh-token', {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-type': 'application/json' },
      body: JSON.stringify({ refresh_token: store.refresh }),
    });
    if (!res.ok) return false;
    const d = await res.json();
    if (!d?.access_token) return false;
    store.access = d.access_token;
    store.refresh = d.refresh_token;
    return true;
  } catch { return false; }
}

function logout() {
  if (window.ZiPMEALSelect && typeof window.ZiPMEALSelect.lock === 'function') {
    window.ZiPMEALSelect.lock();
  }
  store.access = null;
  store.refresh = null;
  state.diner = null;
  state.diners = [];
  state.isParent = false;
  state.data = null;
  state.dataNext = null;
  state.months = {};
  state.weekOffset = 0;
  state.weekRange = null;
  state.dayIso = null;
  state.profile = null;
  state.autoScrolled = false;
  resetV2Ui();
  cache.clear(); // offline másolat törlése kijelentkezéskor
  setOffline(false);
  showView('login');
}

/* ---------- app state ---------- */
const state = {
  diner: null,   // { cardId, institutionId, fullName, group, institutionName }
  profile: null, // az étkező nyers diner-info objektuma (avatarhoz, cache-hez)
  diners: [],    // szülői fióknál az összes kezelhető étkező (gyermek)
  isParent: false,
  data: null,    // a kiválasztott hétre összefűzött orders response
  dataNext: null,
  months: {},    // hónaponkénti API-válaszok (memória-cache a heti navigációhoz)
  weekOffset: 0, // 0 = aktuális hét, -1 = előző hét, +1 = következő hét
  weekRange: null, // { week, monday, sunday, offset }
  dayIso: null, // napi nézetben a megjelenített nap (YYYY-MM-DD)
  busy: false,
  refreshing: false, // induló háttér-frissítés a cache-elt étlap felett
  offline: false, // offline mód: becsült adatok, módosítás tiltva
  searchMode: false, // a topbar search módban a fogások Google Képek linkek
  autoScrolled: false, // már az aznapi ebédre ugrottunk?
  lastMealWeek: null, // az utoljára megjelenített, étellel rendelkező hét offsetje
  stayPinned: false,  // üres időszak: az ételes héten maradunk (nem lépünk tovább)
};

/* month key: YYYYMM for a Date shifted by the given month offset */
function monthKey(offset) {
  const d = new Date();
  d.setDate(1);
  d.setMonth(d.getMonth() + offset);
  return '' + d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0');
}

/* Egy adott YYYYMM hónap offsetje az aktuális hónaphoz képest (a fetchMonth
   ezt várja). Heti navigációnál a kiválasztott hét hónapjait kérjük le. */
function monthOffsetForKey(key) {
  const y = +key.slice(0, 4), m = +key.slice(4, 6) - 1;
  const now = new Date();
  return (y - now.getFullYear()) * 12 + (m - now.getMonth());
}

/* A mai naphoz viszonyított ISO hét (hétfő–vasárnap). */
function weekRangeForOffset(offset) {
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() + offset * 7);
  const info = weekInfo(localIso(d));
  return { week: info.week, monday: info.monday, sunday: info.sunday, offset };
}

/* A hét által érintett hónapok YYYYMM kulcsai (hónaphatáron kettő is lehet). */
function monthsForWeek(range) {
  const out = [];
  const d = new Date(range.monday + 'T12:00:00');
  const end = new Date(range.sunday + 'T12:00:00');
  while (d <= end) {
    const key = '' + d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0');
    if (!out.includes(key)) out.push(key);
    d.setDate(d.getDate() + 1);
  }
  return out;
}

/* A mealDate / orderDate a magyar éjfélt jelöli, pl. "2026-11-01T23:00:00.000Z"
   = november 2. 00:00 magyar idő. A napot ezért a KÉSZÜLÉK HELYI idejéből kell
   venni (new Date(...) helyi napja) – pontosan így számol az eredeti zipmeal
   kliens is (`new Date(o).toDateString()`).

   FONTOS: ne a UTC dátumrészhez adjunk +1 napot! Az csak a téli időszámítás
   alatt (UTC+1) esik egybe a helyi nappal; nyáron (CEST, UTC+2) 01:00-re
   csúszna, és a hétfői/vasárnapi ételek rossz hétre kerülnének.

   Kétféle kulcs van:
   - `ymd(iso)`    → "YYYYMMDD", a szerver által várt nap (kezdete/vege,
                     choose-meal), azaz az ISO string UTC dátumrésze;
   - `dayIso(iso)` → "YYYY-MM-DD", a megjelenített (helyi) nap. */
function ymd(iso) { return String(iso).slice(0, 10).replace(/-/g, ''); }

function localIsoFromDate(d) {
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' +
    String(d.getDate()).padStart(2, '0');
}

/* API-dátum → megjelenített helyi nap ("YYYY-MM-DD").
   A zipmeal a helyi napot 23:00-kor jelöli (pl. "...T23:00:00.000Z"), így a
   helyi nap egyszerűen leolvasható. Biztonsági korrekció: ha a szerver mégis
   ÉJFÉLKORI (UTC 00:00) értéket küldene, a helyi idő szerint előző nap 01:00-re
   esne – ilyenkor a következő naptól számolunk, mert az étkezés a nap elejére
   (reggeli/ebéd) vonatkozik, nem az előző estére. */
function dayIso(value) {
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) {
    const k = ymd(value);
    return k.slice(0, 4) + '-' + k.slice(4, 6) + '-' + k.slice(6, 8);
  }
  const local = new Date(d);
  // Csak a valódi UTC-éjfél (00:00Z) esetén tolunk. A szokásos "…T23:00:00Z"
  // értékeket NEM: azok helyi idő szerint lehetnek 00:00-kor (télen) vagy
  // 01:00-kor (nyáron), és mindkettő a helyes napot jelöli.
  const utcMidnight = d.getUTCHours() === 0 && d.getUTCMinutes() === 0 &&
    d.getUTCSeconds() === 0 && d.getUTCMilliseconds() === 0;
  if (utcMidnight) local.setDate(local.getDate() + 1);
  return localIsoFromDate(local);
}

/* Egy menü-/rendelés-elem helyi napja kulcsként ("YYYYMMDD"). */
function dayKey(value) { return dayIso(value).replace(/-/g, ''); }

function fmtDate(iso) {
  const d = new Date(iso.slice(0, 10) + 'T12:00:00Z');
  return d.toLocaleDateString('hu-HU', { month: 'short', day: 'numeric', weekday: 'long' });
}

/* Helyi (magyar) mai nap YYYY-MM-DD formában. Az UTC-s slice éjfél körül
   elcsúszhat, ezért itt a böngésző helyi idejét használjuk. */
function todayIso() {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' +
    String(d.getDate()).padStart(2, '0');
}

function localIso(d) {
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' +
    String(d.getDate()).padStart(2, '0');
}

/* A választási / lemondási határidők UTC ISO stringek; a megjelenítés helyi idő. */
function isDeadlinePassed(iso) {
  if (!iso) return false;
  const t = Date.parse(iso);
  return Number.isFinite(t) && t <= Date.now();
}

function fmtDeadline(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('hu-HU', {
    month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
  });
}

/* A kártyacsippantás (az étel elfogyasztásának) helyi ideje óra:perc formában.
   Az orders válasz `consumedDate` mezőjét használjuk – ugyanazt, amit az
   eredeti zipmeal kliens is kiír az étel mellett. */
function fmtConsumedTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('hu-HU', { hour: '2-digit', minute: '2-digit' });
}

function isNetworkError(err) {
  return !navigator.onLine || err instanceof TypeError ||
    /Failed to fetch|NetworkError|Load failed|ERR_NETWORK|ERR_INTERNET_DISCONNECTED/i.test(err?.message || '');
}

function setOffline(flag, message) {
  state.offline = !!flag;
  const banner = document.getElementById('offline-banner');
  if (banner) {
    banner.hidden = !flag;
    banner.textContent = message ||
      'Offline mód. A becsült étlap látható. Az étel kiválasztása és a lemondás most nem elérhető.';
  }
  document.body.classList.toggle('is-offline', !!flag);
}

/* ---------- iso hét ---------- */
function weekInfo(iso) {
  const base = new Date(iso + 'T12:00:00');
  const monday = new Date(base);
  monday.setDate(base.getDate() - ((base.getDay() + 6) % 7));
  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);
  const thursday = new Date(monday);
  thursday.setDate(monday.getDate() + 3);
  const firstThursday = new Date(thursday.getFullYear(), 0, 4, 12);
  firstThursday.setDate(firstThursday.getDate() - ((firstThursday.getDay() + 6) % 7) + 3);
  const week = 1 + Math.round((thursday - firstThursday) / 604800000);
  return { week, monday: localIso(monday), sunday: localIso(sunday) };
}

function fmtWeekRange(mondayIso, sundayIso) {
  const m = new Date(mondayIso + 'T12:00:00');
  const s = new Date(sundayIso + 'T12:00:00');
  const mName = m.toLocaleDateString('hu-HU', { month: 'long' });
  const sName = s.toLocaleDateString('hu-HU', { month: 'long' });
  if (m.getFullYear() !== s.getFullYear()) {
    return `${m.getFullYear()}. ${mName} ${m.getDate()} - ${s.getFullYear()}. ${sName} ${s.getDate()}.`;
  }
  if (mName === sName) return `${mName} ${m.getDate()} - ${s.getDate()}.`;
  return `${mName} ${m.getDate()} - ${sName} ${s.getDate()}.`;
}

/* allergén kódok -> nevek, ha van szótár. A Zipmeal „Tej / laktóz”
   összevont címkéjét „Tej” néven jelenítjük meg: a hivatalos allergén a tej,
   a laktóz inkább intolerancia. */
function allergeneNames(str, dict) {
  if (!str) return '';
  return str.split(',').map((c) => {
    const name = String(dict?.[c.trim()] || c.trim()).trim();
    return /^tej\s*\/\s*lakt[óo]z$/i.test(name) ? 'Tej' : name;
  }).join(', ');
}

/* ---------- data fetch ---------- */

/* A /users/details roles mezője alapján ismerjük fel a szülői fiókot
   (az eredeti app is a "parent" role-ra szűr). */
async function fetchParentRole() {
  try {
    const details = unwrap(await api('/users/details'));
    const roles = Array.isArray(details?.roles) ? details.roles : [];
    state.isParent = roles.includes('parent');
  } catch (err) {
    // Hálózati hiba esetén ne írjuk felül a cache-elt szerepkört.
    if (!isNetworkError(err)) state.isParent = false;
  }
}

/* A /users/diner-info szülőnél több étkezőt (gyermeket) ad vissza,
   sima fióknál egyet. Mindig tömbként dolgozunk vele. */
async function fetchDiners() {
  let infos = unwrap(await api('/users/diner-info'));
  if (infos && !Array.isArray(infos) && Array.isArray(infos.diners)) infos = infos.diners;
  state.diners = Array.isArray(infos) ? infos : infos ? [infos] : [];
  // Ha a details nem elérhető, a több étkező is szülői fiókra utal.
  state.isParent = state.isParent || state.diners.length > 1;
  sessionCache.save();
  return state.diners;
}

function setActiveDiner(me) {
  if (!me) throw new Error('Nem található étkező profil.');
  state.profile = me;
  state.diner = {
    cardId: me.cardId,
    institutionId: me.institutionId || me.institution?.id,
    fullName: me.fullName,
  };
  document.getElementById('user-name').textContent = me.nickname || me.fullName || '';
  document.getElementById('switch-diner-btn').hidden = !state.isParent;
  document.body.classList.toggle('is-parent', !!state.isParent);
  sessionCache.save();
}

/* Az aktuális hét azonnali kirajzolása kizárólag a localStorage-ban mentett
   havi válaszokból. Így induláskor nem kell a hálózatra várni: a korábban
   betöltött étlap azonnal látszik, a frissítés a háttérben fut. */
function loadCachedWeek(offset = 0) {
  if (!state.diner) return false;
  let range = weekRangeForOffset(offset);
  let payloads = monthsForWeek(range)
    .map((key) => cachedPayloadForMonth(key))
    .filter(Boolean);
  if (!payloads.length) return false;

  let data = mergeWeekData(payloads);
  // Nyitáskor az aktuális hét üres lehet (pl. szünet): ilyenkor a cache-ből
  // is előre lépünk az első ételes hétre, hogy ne üres étlap fogadjon.
  if (offset === 0 && !dataHasMeals(range, data)) {
    for (let step = 1; step <= WEEK_SKIP_LIMIT; step++) {
      const nextRange = weekRangeForOffset(step);
      const nextPayloads = monthsForWeek(nextRange)
        .map((key) => cachedPayloadForMonth(key))
        .filter(Boolean);
      if (!nextPayloads.length) break;
      const nextData = mergeWeekData(nextPayloads);
      if (dataHasMeals(nextRange, nextData)) {
        offset = step;
        range = nextRange;
        payloads = nextPayloads;
        data = nextData;
        break;
      }
    }
  }

  state.weekOffset = offset;
  state.weekRange = range;
  state.autoScrolled = false;
  state.data = data;
  state.dataNext = null;
  if (dataHasMeals(range, state.data)) state.lastMealWeek = offset;
  renderDays();
  prefetchNeighborWeeks(offset);
  return true;
}

/* A legutóbbi munkamenet (étkezők + aktív étkező + havi adatok)
   visszaállítása a localStorage cache-ből. `offline: false` esetén csak a
   cache-ből renderelünk, a hálózati frissítést a hívó indítja el. */
function restoreCachedSession({ offline = true } = {}) {
  const saved = sessionCache.load();
  if (!saved || !Array.isArray(saved.diners) || !saved.diners.length) return false;

  state.isParent = !!saved.isParent;
  state.diners = saved.diners;
  state.autoScrolled = false;

  if (saved.diner && saved.profile) {
    setActiveDiner(saved.profile);
    showView('main');
    // Az offline állapotot a render ELŐTT állítjuk be, hogy a kártyák
    // rögtön letiltva jelenjenek meg.
    if (offline) setOffline(true);
    if (loadCachedWeek(0)) return true;
    // Nincs mentett havi adat: ilyenkor offline a hálózat nélküli út
    // próbálkozik, online pedig a háttér-frissítés tölti be.
    if (offline) loadWeek(0, false, { skipEmpty: true, dir: 1 });
    return true;
  }

  state.diner = null;
  state.profile = null;
  renderDiners();
  showView('diner');
  DINER_ERROR_EL.textContent = offline
    ? 'Offline mód: a becsült adatok láthatók, a módosítás nem elérhető.'
    : '';
  DINER_ERROR_EL.hidden = !offline;
  return true;
}

/* Egyes válaszok { result: {...} } csomagolásban is jöhetnek – levesszük */
function unwrap(d) {
  return d && typeof d === 'object' && !Array.isArray(d) &&
    d.result && typeof d.result === 'object' &&
    d.orders === undefined && d.access_token === undefined
    ? d.result : d;
}

/* Az adott (orders|ordersNext) blokk tartalmazza-e a target (YYYYMM) hónapot.
   Itt a HELYI hónapot kell nézni (a mealDate a magyar éjfél), különben a
   hónap utolsó vasárnapjának ételei a következő hónapra csúsznának. */
function monthHasData(m, target) {
  if (!m || typeof m !== 'object') return false;
  const menu = Array.isArray(m.menu) ? m.menu : [];
  const orders = Array.isArray(m.orders) ? m.orders : [];
  return menu.some((x) => dayIso(x?.mealDate || '').slice(0, 7).replace('-', '') === target) ||
    orders.some((x) => dayIso(x?.orderDate || x?.menuMeal?.mealDate || '').slice(0, 7).replace('-', '') === target);
}

/* A szerver a "orders" blokkba a startMonth+advance hónapot adja, az "ordersNext"-be
   a rákövetkezőt (leírás 7. pont). A kért hónap ehhez startMonth = monthKey(offset-1),
   advance = 1 – de ha a szerver máshogy értelmezi (pl. múltbeli startMonth-ot nem fogad),
   a kért hónap az ordersNext-ben van, vagy a startMonth = kért hónap, advance nélküli
   kérés működik. Ezért több stratégiával kérünk, és azt a blokkot használjuk,
   amelyik tényleg a kért hónap adatait tartalmazza. */
async function fetchMonth(offset) {
  const target = monthKey(offset);
  const bodies = [
    { cardId: state.diner.cardId, startMonth: monthKey(offset - 1), advance: 1 },
    { cardId: state.diner.cardId, startMonth: target },
    { cardId: state.diner.cardId, startMonth: monthKey(Math.max(offset, 0)), advance: offset },
  ];
  const seen = new Set();
  let fallback = null;
  let lastErr = null;
  try {
    for (const body of bodies) {
      const key = JSON.stringify(body);
      if (seen.has(key)) continue;
      seen.add(key);
      let r;
      try {
        r = unwrap(await api('/users/orders', { method: 'POST', body }));
      } catch (e) {
        lastErr = e;
        continue;
      }
      const chunks = [r, r && r.ordersNext].filter(Boolean);
      const hit = chunks.find((m) => monthHasData(m, target));
      if (hit) {
        const payload = { data: hit, dataNext: chunks.find((m) => m !== hit) || null };
        saveMonthCache(target, payload);
        setOffline(false);
        return payload;
      }
      if (!fallback && chunks.some((m) => m.menu || m.orders)) fallback = r;
    }
    if (fallback) {
      // válasz jött, csak a kért hónaphoz nincs menü -> "Nincs menü ebben a hónapban"
      const payload = { data: fallback, dataNext: fallback.ordersNext || null };
      saveMonthCache(target, payload);
      setOffline(false);
      return payload;
    }
    throw lastErr || new Error('Nem sikerült betölteni a menüt.');
  } catch (err) {
    // Hálózati hiba / offline: a korábban lekért havi adatokból dolgozunk.
    const cached = loadMonthCache(target);
    if (cached?.data && isNetworkError(err)) {
      setOffline(true);
      return { data: cached.data, dataNext: cached.dataNext || null };
    }
    if (!navigator.onLine) {
      throw new Error('Nincs becsült adat erre a hónapra offline módban.');
    }
    throw err;
  }
}

/* ---------- étkezés-típusok (reggeli / ebéd / vacsora) ----------
   Az API `mealDict` mezője a mealType -> étkezés kulcs leképezése, pl.
   "Reggeli" -> "breakfast", "Ebéd A" -> "lunch", "Vacsora" -> "dinner".
   Ha a válaszban van reggeli vagy vacsora, akkor ezekre is lehet választani. */

/* Az étkezés-csoportok megjelenítési sorrendje és felirata. */
const MEAL_GROUPS = [
  { key: 'breakfast', label: 'Reggeli' },
  { key: 'lunch', label: 'Ebéd' },
  { key: 'dinner', label: 'Vacsora' },
];
const MEAL_ORDER = MEAL_GROUPS.map((g) => g.key);

function mealGroupOf(mealType, data = state.data) {
  const dict = data?.mealDict;
  const mapped = mealType ? dict?.[mealType] : null;
  if (mapped) return mapped;
  // tartalék: a mealDict hiányában a magyar étkezésnév kezdete alapján
  return /^\s*reggeli/i.test(mealType || '') ? 'breakfast'
    : /^\s*vacsora/i.test(mealType || '') ? 'dinner'
      : 'lunch';
}

/* A menüelem "másodlagos" jelölése: "Ebéd A" -> "A", "Reggeli" -> "".
   A take-meal body-ba a választási betű (A/B/...) megy (implicit A, ha nincs). */
function mealVariant(mealType, data = state.data) {
  const type = String(mealType || '').trim();
  const group = mealGroupOf(type, data);
  const pretty = MEAL_GROUPS.find((g) => g.key === group)?.label || 'Ebéd';
  if (type === pretty) return '';
  return type.startsWith(pretty) ? type.slice(pretty.length).trim() : '';
}

/* Az étkezés teljes felirata a menükártyán, pl. "Ebéd A", "Reggeli". */
function mealDisplayType(group, mealType, data = state.data) {
  const pretty = MEAL_GROUPS.find((g) => g.key === group)?.label || 'Ebéd';
  const variant = mealVariant(mealType, data);
  return variant ? `${pretty} ${variant}` : pretty;
}

/* A kártyán megjelenő étkezés-csoportok: mindig van ebéd, reggeli/vacsora
   csak akkor, ha az adott napra az orders válaszban tényleg van ilyen menü
   (őszi/téli szünetben, vagy ha az intézmény nem ad ilyet, egyszerűen nincs). */
function dayGroups(menusByGroup, ordersByGroup) {
  return MEAL_ORDER.filter((key) => key === 'lunch' ||
    (menusByGroup[key]?.length || 0) > 0 || (ordersByGroup[key]?.length || 0) > 0);
}

/* adott naphoz összeállítja a nap adatait étkezésenként.
   A `dateKey` a HELYI nap kulcsa ("YYYYMMDD", lásd dayKey()), az `iso` pedig
   ugyanaz "YYYY-MM-DD" alakban. A `groups` az adott napra létező étkezések
   [{key, label, menus, order}]: a `menus` a választható menük (pl. A és B
   ebéd), az `order` pedig az adott étkezéshez tartozó rendelés (a napon tehát
   reggelihez és ebédhez külön rendelés lehet). A nap-szintű `order` a
   lemondáshoz az ebéd rendelése. */
function dayInfo(dateKey, data = state.data) {
  const resp = data;
  const iso = dateKey.slice(0, 4) + '-' + dateKey.slice(4, 6) + '-' + dateKey.slice(6, 8);
  const menu = (resp?.menu || []).filter((m) => dayKey(m.mealDate) === dateKey);
  const orders = (resp?.orders || [])
    .filter((o) => dayKey(o.orderDate || o.menuMeal?.mealDate) === dateKey);

  const menusByGroup = {};
  for (const m of menu) {
    const group = mealGroupOf(m.mealType, resp);
    (menusByGroup[group] = menusByGroup[group] || []).push(m);
  }
  const ordersByGroup = {};
  for (const o of orders) {
    const group = mealGroupOf(o.menuMeal?.mealType, resp);
    (ordersByGroup[group] = ordersByGroup[group] || []).push(o);
  }

  // A rendelés a választási határidőket tartalmazza. Ha a napra több
  // étkezés is tartozik, az ebédét használjuk a nap-szintű lemondáshoz.
  const order = ordersByGroup.lunch?.[0] || orders[0] || null;

  const groups = dayGroups(menusByGroup, ordersByGroup).map((key) => {
    const info = MEAL_GROUPS.find((g) => g.key === key);
    return {
      key,
      label: info.label,
      menus: menusByGroup[key] || [],
      order: ordersByGroup[key]?.[0] || null,
    };
  });

  const selectDeadline = order?.selectMenuDeadline || null;
  const cancelDeadline = order?.cancelDeadline || null;
  return {
    dateKey, iso, order, groups,
    selectDeadline,
    cancelDeadline,
    selectClosed: isDeadlinePassed(selectDeadline),
    cancelClosed: isDeadlinePassed(cancelDeadline),
  };
}

/* A kiválasztott hét napjai, amelyekhez van menü. A hónaphatáron átnyúló
   heteket a loadWeek két hónap adataiból fűzi össze. */
function collectDays() {
  const range = state.weekRange;
  if (!range) return [];
  const keys = new Set((state.data?.menu || []).map((m) => dayKey(m.mealDate)));
  return [...keys].sort().map((k) => dayInfo(k))
    .filter((d) => d.iso >= range.monday && d.iso <= range.sunday);
}

/* ---------- mutations ---------- */
/* Az `o` a kiválasztott étkezés rendelése (reggeli / ebéd / vacsora),
   a `menuLetter` pedig a választási betű (A/B/…; üres = egyetlen menü). */
/* Az API a `kezdete`/`vege` mezőkben a HELYI (magyar) napot várja (YYYYMMDD).
   Az eredeti zipmeal kliens is a kiválasztott nap `niceDate`-jét küldi, ami a
   rendelés ISO-dátumának helyi napja. A korábbi UTC-dátumrész (ymd) télen
   egy nappal korábbi napot adott (pl. december 1. -> "20261130"), erre a
   szerver 403-mal válaszolt. */
function apiDayKey(day, o) {
  const iso = o?.orderDate || o?.menuMeal?.mealDate;
  return iso ? dayKey(iso) : day.dateKey;
}

async function chooseMeal(day, o, menuLetter) {
  if (!o) throw new Error('Nincs rendelés erre a napra.');
  if (state.offline) throw new Error('Offline módban nem módosítható.');
  if (isDeadlinePassed(o.selectMenuDeadline)) throw new Error('A választási határidő lejárt.');
  const dayKeyForApi = apiDayKey(day, o);
  const body = {
    cardId: state.diner.cardId,
    orderId: o.externalOrderId,
    organOrder: {
      fejId: o.externalOrderTypeId,
      etkezesTipusId: o.externalMealTypeId,
      kezdete: dayKeyForApi,
      vege: dayKeyForApi,
      cancelDate: o.cancelDate,
    },
    version: o.orderVersion,
    institutionId: state.diner.institutionId,
    menu: menuLetter || 'A',
  };
  await api('/users/choose-meal?no_cache=' + Date.now(), { method: 'POST', body });
}

async function cancelDay(day) {
  if (state.offline) throw new Error('Offline módban nem módosítható.');
  if (isDeadlinePassed(day.order?.cancelDeadline) || day.order?.consumedDate) {
    throw new Error('A lemondási határidő lejárt.');
  }
  const key = apiDayKey(day, day.order);
  await api('/users/cancel-meals?no_cache=' + Date.now(), {
    method: 'POST',
    body: { cardId: state.diner.cardId, organOrder: { kezdete: key, vege: key } },
  });
}

async function uncancelDay(day) {
  if (state.offline) throw new Error('Offline módban nem módosítható.');
  if (isDeadlinePassed(day.order?.cancelDeadline) || day.order?.consumedDate) {
    throw new Error('A lemondási határidő lejárt.');
  }
  const key = apiDayKey(day, day.order);
  await api('/users/add-meal?no_cache=' + Date.now(), {
    method: 'POST',
    body: { cardId: state.diner.cardId, organOrder: { kezdete: key, vege: key } },
  });
}

/* ---------- rendering ---------- */
const DAYS_EL = document.getElementById('days');
const STATUS_EL = document.getElementById('status');
const DINERS_EL = document.getElementById('diner-list');
const DINER_ERROR_EL = document.getElementById('diner-error');

function showView(name) {
  document.getElementById('login-view').hidden = name !== 'login';
  document.getElementById('diner-view').hidden = name !== 'diner';
  document.getElementById('main-view').hidden = name !== 'main';
  const seo = document.getElementById('seo-block');
  if (seo) seo.hidden = name !== 'login';
  if (name !== 'main' && state.searchMode) setSearchMode(false, { render: false });
}

function setStatus(msg) {
  STATUS_EL.hidden = !msg;
  STATUS_EL.textContent = msg || '';
}

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/* Az étel neve vesszővel elválasztott fogásokból áll; ezeket külön sorba
   tesszük, hogy ne egy hosszú, vesszős sor legyen belőle. */
function mealNameHtml(name) {
  return String(name ?? '')
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean)
    .map(esc)
    .join(',<br>');
}

/* ---------- keresés mód ----------
   A topbar search gombja egy ideiglenes módot kapcsol be: ilyenkor a
   menükártyák fogásai Google Képek linkké válnak. Ital nem kereshető. */
function searchUrl(text) {
  return 'https://www.google.com/search?tbm=isch&hl=hu&q=' + encodeURIComponent(String(text || '').trim());
}

function mealSearchCourses(meal) {
  const name = String(meal?.mealName || '').trim();
  const ai = window.ZiPMEALAI;
  if (ai && typeof ai.getMenu === 'function') {
    const cached = ai.getMenu(name);
    if (cached) return cached;
  }
  const parser = window.ZiPMEALMenu;
  if (parser && typeof parser.parseMenu === 'function') {
    try { return parser.parseMenu(name); } catch (_) { /* tartalék az alábbi */ }
  }
  const parts = name.split(',').map((part) => part.trim()).filter(Boolean);
  return {
    courses: parts.map((text) => ({ type: 'other', text, searchable: true })),
    searchableText: parts.join(', '),
  };
}

function courseSearchHtml(course) {
  if (!course.searchable) {
    return `<span class="course-disabled" title="Ital – nem kereshető">${esc(course.text)} <small>ital</small></span>`;
  }
  return `<a class="course-search" href="${esc(searchUrl(course.text))}"
            target="_blank" rel="noopener noreferrer"
            title="Keresés Google Képeken: ${esc(course.text)}">${esc(course.text)}</a>`;
}

function searchMealCard(day, group, meal) {
  const allerg = allergeneNames(meal.allergenes, state.data?.allergenes);
  const letter = mealVariant(meal.mealType);
  const o = group.order;
  const tag = mealDisplayType(group.key, meal.mealType);
  const chosen = !!o?.menuMeal?.chosen && mealVariant(o.menuMeal.mealType) === letter;
  const cancelled = !!o?.cancelDate;
  const parsed = mealSearchCourses(meal);
  const items = parsed.searchItems || parsed.courses;
  const links = items.map(courseSearchHtml).join('');
  const fallback = parsed.searchableText || String(meal.mealName || '').trim();
  const hasSearchable = items.some((course) => course.searchable) ||
    (!items.length && !!fallback);
  const body = links ||
    (fallback
      ? courseSearchHtml({ type: 'other', text: fallback, searchable: true })
      : '<span class="course-disabled">Nincs kereshető fogás</span>');
  return `
    <div class="meal-choice search-card${chosen ? ' selected' : ''}${cancelled ? ' cancelled' : ''}"
         data-day="${day.dateKey}" data-group="${group.key}">
      <span class="meal-tag meal-tag-${group.key}">${esc(tag)}</span>
      <div class="meal-name meal-courses">${body}${hasSearchable ? '' : '<span class="course-note">Nincs kereshető fogás</span>'}</div>
      <div class="meal-meta">${meal.energy ? meal.energy + ' kcal' : ''}${allerg ? ' • ' + esc(allerg) : ''}</div>
    </div>`;
}

function setSearchMode(on, { render = true } = {}) {
  state.searchMode = !!on;
  const btn = document.getElementById('search-mode-btn');
  const banner = document.getElementById('search-banner');
  if (btn) btn.setAttribute('aria-pressed', String(state.searchMode));
  if (banner) banner.hidden = !state.searchMode;
  document.body.classList.toggle('search-mode', state.searchMode);
  if (state.searchMode && render) window.scrollTo({ top: 0, behavior: 'smooth' });
  if (render) renderDays();
}

/* Docker/self-host módban a basic parser által nem ismert menüket egy
   hónapra csoportosítva küldi el az LLM fallbacknek. Publikus oldalon az
   ai-config.js parserFallback=false, így ez a függvény azonnal visszatér. */
async function maybeParseMonthsWithAI(monthKeys) {
  const ai = window.ZiPMEALAI;
  if (!ai || !ai.enabled()) return;
  const names = [];
  for (const key of monthKeys || []) {
    const payload = state.months[key];
    for (const chunk of [payload?.data, payload?.dataNext]) {
      for (const meal of chunk?.menu || []) {
        if (meal && typeof meal.mealName === 'string' && meal.mealName.trim()) {
          names.push(meal.mealName);
        }
      }
    }
  }
  if (!names.length) return;
  const changed = await ai.ensureParsed(names);
  if (changed && state.searchMode && state.data) renderDays();
}

function initSearchMode() {
  const btn = document.getElementById('search-mode-btn');
  const cancel = document.getElementById('search-cancel');
  if (btn) btn.addEventListener('click', () => setSearchMode(!state.searchMode));
  if (cancel) cancel.addEventListener('click', () => setSearchMode(false));
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && state.searchMode) setSearchMode(false);
  });
}

/* Egy menükártya egy étkezés-csoporton belül (pl. "Ebéd A", "Reggeli").
   A `group.order` a csoport rendelése; ha nincs (pl. vacsorára nincs
   rendelés, csak menü), a kártya csak megjelenít, választani nem lehet. */
function mealCard(day, group, meal) {
  if (!meal) return '';
  if (state.searchMode) return searchMealCard(day, group, meal);
  const allerg = allergeneNames(meal.allergenes, state.data?.allergenes);
  const letter = mealVariant(meal.mealType);
  const o = group.order;
  const tag = mealDisplayType(group.key, meal.mealType);
  const chosen = !!o?.menuMeal?.chosen && mealVariant(o.menuMeal.mealType) === letter;
  const cancelled = !!o?.cancelDate;
  let reason = '';
  if (!o) reason = `Erre a napra nincs rendelés (${group.label.toLowerCase()}).`;
  else if (cancelled) reason = 'A nap le van mondva. Előbb vond vissza a lemondást.';
  else if (state.refreshing) reason = 'Frissítés folyamatban…';
  else if (state.offline) reason = 'Offline módban nem módosítható.';
  else if (isDeadlinePassed(o.selectMenuDeadline)) {
    reason = `A választási határidő lejárt (${fmtDeadline(o.selectMenuDeadline)}).`;
  } else if (state.busy) reason = 'Feldolgozás…';
  const disabled = !!reason;
  return `
    <button class="meal-choice${chosen ? ' selected' : ''}${cancelled ? ' cancelled' : ''}${isDeadlinePassed(o?.selectMenuDeadline) ? ' closed' : ''}"
            data-day="${day.dateKey}" data-group="${group.key}" data-meal="${esc(meal.id || '')}" data-menu="${esc(letter)}"
            aria-pressed="${chosen ? 'true' : 'false'}"
            title="${esc(reason)}" ${disabled ? 'disabled' : ''}>
      <span class="meal-tag meal-tag-${group.key}">${esc(tag)}</span>
      <div class="meal-name">${mealNameHtml(meal.mealName)}</div>
      <div class="meal-meta">${meal.energy ? meal.energy + ' kcal' : ''}${allerg ? ' • ' + esc(allerg) : ''}</div>
    </button>`;
}

/* Egy étkezés-csoport (Reggeli / Ebéd / Vacsora) blokkja a napkártyán. */
function mealGroupBlock(day, group) {
  const menus = Array.isArray(group.menus) ? group.menus : [];
  if (!menus.length) return '';
  return `
    <section class="meal-group meal-group-${group.key}">
      <header class="meal-group-head">
        <span class="meal-group-title">${esc(group.label)}</span>
        ${consumedChip(group.order)}
      </header>
      <div class="meal-choices">
        ${menus.map((meal) => mealCard(day, group, meal)).join('')}
      </div>
    </section>`;
}

/* Ha a kártyát már lecsippantották (a rendelés `consumedDate` mezője kitöltött),
   kiírjuk a csippantás helyi idejét. Lemondott napnál nem jelenik meg. */
function consumedChip(order) {
  if (!order?.consumedDate || order.cancelDate) return '';
  const time = fmtConsumedTime(order.consumedDate);
  if (!time) return '';
  return `<span class="meal-ate" title="A kártya csippantásának ideje">${esc(time)}-kor ettél</span>`;
}

function isUnselected(day) {
  const groups = Array.isArray(day.groups) ? day.groups : [];
  return groups.some((g) => g.order && !g.order.cancelDate && !g.order.menuMeal?.chosen);
}

function dayBadge(day) {
  const groups = (Array.isArray(day.groups) ? day.groups : []).filter((g) => g.order);
  const active = groups.filter((g) => !g.order.cancelDate);
  if (!active.length) return '<span class="day-badge cancelled">Lemondva</span>';
  if (active.every((g) => g.order.menuMeal?.chosen)) {
    return '<span class="day-badge ok">Választva</span>';
  }
  return '<span class="day-badge none"><span class="badge-long">Nincs választva</span><span class="badge-short">Hiányzik</span></span>';
}

/* A választási és a lemondási határidő külön dátum lehet – mindkettőt kiírjuk,
   a lejártat áthúzva/szürkén. */
function deadlineChips(day) {
  if (!day.order) return '';
  const parts = [];
  if (day.selectDeadline) {
    parts.push(`<span class="deadline${day.selectClosed ? ' expired' : ''}" title="Étel kiválasztásának / módosításának határideje">
      Választás: ${esc(fmtDeadline(day.selectDeadline))}</span>`);
  }
  if (day.cancelDeadline) {
    parts.push(`<span class="deadline${day.cancelClosed ? ' expired' : ''}" title="Ebéd lemondásának / visszavonásának határideje">
      Lemondás: ${esc(fmtDeadline(day.cancelDeadline))}</span>`);
  }
  return parts.length ? `<div class="deadlines">${parts.join('')}</div>` : '';
}

/* A lemondás megerősítését váró nap (YYYY-MM-DD), közös a v1 és v2 nézetben. */
let pendingCancelKey = null;

function renderDayCard(day, today) {
  const d = new Date(day.iso + 'T12:00:00');
  const dayNum = d.getDate();
  const weekday = ['Va', 'Hé', 'Ke', 'Sz', 'Cs', 'Pé', 'Sz'][d.getDay()];
  const month = d.toLocaleDateString('hu-HU', { month: 'long' });
  const isToday = day.iso === today;
  const cancelled = !!day.order?.cancelDate;
  const confirming = pendingCancelKey === day.iso;

  // A lemondás a nap egészére szól (ebéd), ezért csak akkor jelenik meg,
  // ha erre a napra tényleg van rendelés.
  let cancelReason = '';
  if (!day.order) cancelReason = 'Erre a napra nincs rendelés.';
  else if (day.order.consumedDate) cancelReason = 'Az ebéd már elfogyasztva.';
  else if (state.offline) cancelReason = 'Offline módban nem módosítható.';
  else if (day.cancelClosed) cancelReason = `A lemondási határidő lejárt (${fmtDeadline(day.cancelDeadline)}).`;
  else if (state.busy) cancelReason = 'Feldolgozás…';

  const cancelIcon = cancelled
    ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7v6h6"/><path d="M3 13a9 9 0 1 0 3-7.7L3 8"/></svg>'
    : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>';

  // Kompakt lemondás a nap fejlécében: a felirat balra, az X jobbra kerül.
  // Így nem foglalja a kártya alját egy teljes szélességű gomb.
  const cancelAction = day.order ? `
    <button class="day-cancel-head${cancelled ? ' is-uncancel' : ''}${day.cancelClosed ? ' closed' : ''}"
            data-day="${day.dateKey}" data-action="${cancelled ? 'uncancel' : 'cancel'}"
            aria-label="${cancelled ? 'Lemondás visszavonása' : 'Ebéd lemondása'}"
            title="${esc(cancelReason || (cancelled ? 'Lemondás visszavonása' : 'Ebéd lemondása'))}"
            ${cancelReason ? 'disabled' : ''}>
      <span class="day-cancel-label">${cancelled ? 'Visszavonás' : 'Lemondás'}</span>
      <span class="day-cancel-glyph">${cancelIcon}</span>
    </button>` : '';

  return `
    <section class="day-card${isToday ? ' day-today' : ''}${isUnselected(day) ? ' day-unselected' : ''}"
             data-date="${day.iso}">
      <div class="day-head">
        <div class="day-num"><b>${dayNum}</b><small>${esc(weekday)}</small></div>
        <span class="day-title">${esc(month)}${isToday ? ' <span class="today-tag">Ma</span>' : ''}</span>
        ${dayBadge(day)}
        ${cancelAction}
      </div>
      ${confirming && !cancelled && day.order ? `
        <div class="day-confirm" role="group" aria-label="Lemondás megerősítése">
          <span>Biztosan lemondod ezt az ebédet?</span>
          <span class="day-confirm-actions">
            <button class="btn danger small" data-cancel-confirm="${day.dateKey}">Igen, lemondom</button>
            <button class="btn ghost small" data-cancel-dismiss="${day.iso}">Mégse</button>
          </span>
        </div>` : ''}
      <div class="day-body">
        ${deadlineChips(day)}
        ${(day.groups || []).map((group) => mealGroupBlock(day, group)).join('')}
      </div>
    </section>`;
}

/* ---------- v2: heti csík + összecsukható napok ----------
   A v2 nézet a heti áttekintést egy kattintható nap-csíkba teszi a fejléc
   alá, a napokat pedig összecsukható sorokként rajzolja ki. Csak a nyitott
   nap mutatja a részletes ételválasztót, így a hét egy képernyőn átlátható. */

const WEEKDAY_SHORT = ['Va', 'Hé', 'Ke', 'Sz', 'Cs', 'Pé', 'Sz'];

/* A nyitva tartott napok (YYYY-MM-DD). A render újraépíti a DOM-ot, ezért
   kell külön állapotban tartani. */
const expandedDays = new Set();
let autoExpandedRange = null;

function resetV2Ui() {
  expandedDays.clear();
  pendingCancelKey = null;
  autoExpandedRange = null;
}

/* Egy nap állapota a csíkhoz és a sor badge-éhez. */
function v2DayStatus(day) {
  const groups = (Array.isArray(day.groups) ? day.groups : []).filter((g) => g.order);
  if (!groups.length) return { cls: 'off', label: 'Nincs rendelés' };
  const active = groups.filter((g) => !g.order.cancelDate);
  if (!active.length) return { cls: 'cancelled', label: 'Lemondva' };
  if (active.every((g) => g.order.menuMeal?.chosen)) return { cls: 'ok', label: 'Választva' };
  return { cls: 'todo', label: 'Nincs választva' };
}

/* A kiválasztott ételek (leggyakrabban csak az ebéd) a sor összefoglalójához. */
function chosenMeals(day) {
  const out = [];
  for (const g of day.groups || []) {
    const o = g.order;
    if (!o || o.cancelDate || !o.menuMeal?.chosen) continue;
    const letter = mealVariant(o.menuMeal.mealType);
    const meal = (g.menus || []).find((m) => mealVariant(m.mealType) === letter);
    const name = meal?.mealName || o.menuMeal?.mealName;
    if (name) out.push({ group: g.key, name });
  }
  return out;
}

/* A sorban látható rövid ételösszefoglaló: az ebéd, ha van, különben az első
   kiválasztott étkezés. Választás nélkül a hiányzó döntésre utal. */
function v2DaySummary(day) {
  if (day.order?.cancelDate) return 'Lemondva';
  const chosen = chosenMeals(day);
  const meal = chosen.find((c) => c.group === 'lunch') || chosen[0];
  if (meal) return meal.name;
  const hasOrder = (day.groups || []).some((g) => g.order && !g.order.cancelDate);
  return hasOrder ? 'Válaszd ki az ételt' : 'Nincs rendelés erre a napra';
}

/* A sorban megjelenő, leginkább releváns határidő: választás, ha még nincs
   étel; lemondás, ha már van; lemondott napnál a visszavonás. */
function v2RowDeadline(day, past) {
  if (past || !day.order || day.order.consumedDate) return null;
  const cancelled = !!day.order.cancelDate;
  const chosen = (day.groups || []).some((g) => g.order && !g.order.cancelDate && g.order.menuMeal?.chosen);
  if (cancelled) {
    return day.cancelDeadline
      ? { label: 'Visszavonás', iso: day.cancelDeadline, closed: day.cancelClosed } : null;
  }
  if (!chosen) {
    return day.selectDeadline
      ? { label: 'Választás', iso: day.selectDeadline, closed: day.selectClosed } : null;
  }
  return day.cancelDeadline
    ? { label: 'Lemondás', iso: day.cancelDeadline, closed: day.cancelClosed } : null;
}

/* Ugyanaz a letiltási logika, mint a nagy kártyán. */
function v2CancelReason(day) {
  if (!day.order) return 'Erre a napra nincs rendelés.';
  if (day.order.consumedDate) return 'Az ebéd már elfogyasztva.';
  if (state.offline) return 'Offline módban nem módosítható.';
  if (day.cancelClosed) return `A lemondási határidő lejárt (${fmtDeadline(day.cancelDeadline)}).`;
  if (state.busy) return 'Feldolgozás…';
  return '';
}

/* Nyitáskor (és hétenként egyszer) a mai, illetve a következő ételes nap
   nyitva indul, hogy az app megnyitása után egyből látszódjon az étel. */
function autoExpandV2(days, range, today, current) {
  if (autoExpandedRange === range.monday) return;
  autoExpandedRange = range.monday;
  const target = (current && days.find((d) => d.iso === today)) ||
    days.find((d) => d.iso > today) || days[0];
  // Csak akkor nyitjuk ki, ha tényleg dönteni kell. A kiválasztott nap
  // összecsukva is mutatja az ételt, így a hét egyben átlátható marad.
  if (target && v2DayStatus(target).cls === 'todo') expandedDays.add(target.iso);
}

function renderV2Strip(days, today) {
  const el = document.getElementById('week-strip');
  if (!el) return;
  if (!days.length) {
    el.hidden = true;
    el.innerHTML = '';
    return;
  }
  // A progress a mai és jövőbeli napokat számolja: a múlt hiányzó választása
  // már nem feladat, ne rontsa a "kész" arányt.
  const relevant = days.filter((d) => d.iso >= today);
  const counted = relevant.length ? relevant : days;
  const selected = counted.filter((d) => v2DayStatus(d).cls === 'ok').length;
  el.hidden = false;
  el.innerHTML = `
    <div class="strip-head">
      <span class="strip-title">Heti áttekintés</span>
      <span class="strip-progress">${selected}/${counted.length} kiválasztva</span>
    </div>
    <div class="strip-days" role="group" aria-label="A hét napjai">
      ${days.map((day) => {
        const d = new Date(day.iso + 'T12:00:00');
        const st = v2DayStatus(day);
        const isToday = day.iso === today;
        const past = day.iso < today;
        const label = d.toLocaleDateString('hu-HU', { month: 'long', day: 'numeric', weekday: 'long' });
        const statusText = past && st.cls === 'todo' ? 'nem választott' : st.label.toLowerCase();
        return `<button class="strip-day${isToday ? ' is-today' : ''}${past ? ' is-past' : ''}"
                        data-strip-day="${day.iso}"
                        ${isToday ? 'aria-current="date"' : ''}
                        aria-label="${esc(label)} – ${esc(statusText)}"
                        title="${esc(label)} – ${esc(statusText)}">
          <span class="strip-wd">${esc(WEEKDAY_SHORT[d.getDay()])}</span>
          <span class="strip-dot dot-${st.cls}" aria-hidden="true"></span>
          <span class="strip-date">${d.getDate()}</span>
        </button>`;
      }).join('')}
    </div>`;
}

function renderV2DayCard(day, today, showMonth = true) {
  const d = new Date(day.iso + 'T12:00:00');
  const dayNum = d.getDate();
  const weekday = ['Va', 'Hé', 'Ke', 'Sz', 'Cs', 'Pé', 'Sz'][d.getDay()];
  const month = d.toLocaleDateString('hu-HU', { month: 'long' });
  const isToday = day.iso === today;
  const past = day.iso < today;
  const st = v2DayStatus(day);
  const expanded = state.searchMode || expandedDays.has(day.iso);
  const cancelled = !!day.order?.cancelDate;
  const deadline = v2RowDeadline(day, past);
  const badgeText = past && st.cls === 'todo' ? 'Nem választott' : st.label;
  const badgeClass = st.cls === 'ok' ? 'ok' : st.cls === 'cancelled' ? 'cancelled' : 'none';
  const cancelReason = v2CancelReason(day);
  const confirming = pendingCancelKey === day.iso;

  const cancelIcon = cancelled
    ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7v6h6"/><path d="M3 13a9 9 0 1 0 3-7.7L3 8"/></svg>'
    : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>';

  const cancelButton = day.order ? `
    <button class="v2-cancel-icon${cancelled ? ' is-uncancel' : ''}"
            data-day="${day.dateKey}"
            data-action="${cancelled ? 'uncancel' : 'cancel'}"
            aria-label="${cancelled ? 'Lemondás visszavonása' : 'Ebéd lemondása'}"
            title="${esc(cancelReason || (cancelled ? 'Lemondás visszavonása' : 'Ebéd lemondása'))}"
            ${cancelReason ? 'disabled' : ''}>${cancelIcon}</button>` : '';

  return `
    <section class="day-card v2-day${isToday ? ' day-today' : ''}${past ? ' is-past' : ''}${!past && isUnselected(day) ? ' day-unselected' : ''}${expanded ? ' is-open' : ''}"
             data-date="${day.iso}">
      <div class="day-head v2-day-head">
        <button class="v2-day-toggle" data-day-toggle="${day.iso}" aria-expanded="${expanded}">
          <span class="day-num"><b>${dayNum}</b><small>${esc(weekday)}</small></span>
          <span class="v2-day-main">
            ${showMonth ? `<span class="day-title">${esc(month)}</span>` : ''}
            <span class="v2-day-summary${st.cls === 'todo' ? ' is-missing' : ''}${cancelled ? ' is-cancelled' : ''}">${isToday ? '<span class="today-tag">Ma</span> ' : ''}${esc(v2DaySummary(day))}</span>
            ${deadline ? `<span class="v2-row-deadline${deadline.closed ? ' expired' : ''}">${esc(deadline.label)}: ${esc(fmtDeadline(deadline.iso))}</span>` : ''}
          </span>
          <span class="day-badge ${badgeClass}">${esc(badgeText)}</span>
          <span class="v2-chevron" aria-hidden="true">
            <svg viewBox="0 0 24 24"><path d="M9 18l6-6-6-6"/></svg>
          </span>
        </button>
        ${cancelButton}
      </div>
      ${confirming && !cancelled ? `
        <div class="v2-confirm" role="group" aria-label="Lemondás megerősítése">
          <span>Biztosan lemondod ezt az ebédet?</span>
          <span class="v2-confirm-actions">
            <button class="btn danger small" data-cancel-confirm="${day.dateKey}">Igen, lemondom</button>
            <button class="btn ghost small" data-cancel-dismiss="${day.iso}">Mégse</button>
          </span>
        </div>` : ''}
      <div class="day-body"${expanded ? '' : ' hidden'}>
        ${deadlineChips(day)}
        ${(day.groups || []).map((group) => mealGroupBlock(day, group)).join('')}
      </div>
    </section>`;
}

function renderV2Week(days, range, today, current) {
  autoExpandV2(days, range, today, current);
  renderV2Strip(days, today);
  let prevMonth = '';
  const cards = days.map((day) => {
    const month = new Date(day.iso + 'T12:00:00').getMonth();
    const showMonth = month !== prevMonth;
    prevMonth = month;
    return renderV2DayCard(day, today, showMonth);
  }).join('');
  DAYS_EL.innerHTML = `
    <section class="week-group${current ? ' week-current' : ''}" data-week-offset="${state.weekOffset}">
      <div class="week-days v2-days">
        ${cards}
      </div>
    </section>`;
}

function toggleV2Day(iso) {
  if (expandedDays.has(iso)) expandedDays.delete(iso);
  else expandedDays.add(iso);
  renderDays();
}

/* A csíkban egy napra koppintva kinyitjuk és odagörgetünk. */
function jumpToDay(iso) {
  expandedDays.add(iso);
  renderDays();
  requestAnimationFrame(() => {
    const el = DAYS_EL.querySelector(`.day-card[data-date="${iso}"]`);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
}

/* Nyitáskor az aznapi ebédre (ha nincs, a következő elérhető napra) ugrunk. */
function focusToday(days) {
  // A v2 kompakt hetében és a napi nézetben a mai nap görgetés nélkül is
  // látszik, így a fejléc és a navigáció nyitáskor a helyén marad.
  if (V2_MODE || isDayView()) return;
  if (state.autoScrolled || state.weekOffset !== 0) return;
  const today = todayIso();
  const target = days.find((d) => d.iso === today) || days.find((d) => d.iso > today);
  if (!target) return;
  state.autoScrolled = true;
  requestAnimationFrame(() => {
    const el = DAYS_EL.querySelector(`.day-card[data-date="${target.iso}"]`);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
}

/* Napi nézet: a fejléc a kiválasztott napot mutatja (Hétfő / 2026.12.14). */
function dayHeaderLabel(iso) {
  const d = new Date(iso + 'T12:00:00');
  const wd = d.toLocaleDateString('hu-HU', { weekday: 'long' });
  return {
    title: wd.charAt(0).toUpperCase() + wd.slice(1),
    date: `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`,
  };
}

function renderDays() {
  const days = collectDays();
  const range = state.weekRange || weekRangeForOffset(state.weekOffset);
  const dayMode = isDayView();
  const today = todayIso();
  let currentDay = null;

  // Napi nézetben a kiválasztott napot tartjuk meg, ha még a betöltött héten
  // van és van hozzá menü; különben a mai, a következő ételes, végül az
  // utolsó elérhető ételes napra állunk.
  if (dayMode && days.length) {
    currentDay = days.find((d) => d.iso === state.dayIso);
    if (!currentDay) {
      currentDay = days.find((d) => d.iso === today) || days.find((d) => d.iso > today) || days[days.length - 1];
      state.dayIso = currentDay.iso;
    }
  }

  const weekNumEl = document.getElementById('week-number');
  const weekDatesEl = document.getElementById('week-dates');
  if (dayMode) {
    const label = dayHeaderLabel(currentDay ? currentDay.iso : (state.dayIso || today));
    if (weekNumEl) weekNumEl.textContent = label.title;
    if (weekDatesEl) weekDatesEl.textContent = label.date;
  } else {
    if (weekNumEl) weekNumEl.textContent = `${range.week}. hét`;
    if (weekDatesEl) weekDatesEl.textContent = fmtWeekRange(range.monday, range.sunday);
  }

  // A nyilak aria-felirata is kövesse a nézetet (hét vagy nap).
  const navUnit = dayMode ? 'nap' : 'hét';
  for (const [id, dirLabel] of [['prev-week', 'Előző'], ['next-week', 'Következő']]) {
    const btn = document.getElementById(id);
    if (!btn) continue;
    btn.setAttribute('aria-label', `${dirLabel} ${navUnit}`);
    btn.setAttribute('title', `${dirLabel} ${navUnit}`);
  }

  if (!days.length) {
    if (V2_MODE) {
      const strip = document.getElementById('week-strip');
      if (strip) {
        strip.hidden = true;
        strip.innerHTML = '';
      }
    }
    DAYS_EL.innerHTML = '<p class="foot">Nincs menü ezen a héten.</p>';
    return;
  }

  const current = today >= range.monday && today <= range.sunday;
  if (V2_MODE) {
    renderV2Week(days, range, today, current);
    focusToday(days);
    return;
  }
  if (dayMode) {
    DAYS_EL.innerHTML = `
      <section class="week-group${current ? ' week-current' : ''}" data-week-offset="${state.weekOffset}">
        <div class="week-days day-mode">
          ${renderDayCard(currentDay, today)}
        </div>
      </section>`;
    return;
  }
  DAYS_EL.innerHTML = `
    <section class="week-group${current ? ' week-current' : ''}" data-week-offset="${state.weekOffset}">
      <div class="week-days">
        ${days.map((day) => renderDayCard(day, today)).join('')}
      </div>
    </section>`;
  focusToday(days);
}
/* ---------- diner (child) selector ---------- */
function dinerInitials(name) {
  return String(name || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
}

function renderDiners() {
  DINERS_EL.innerHTML = state.diners.map((d) => {
    const name = d.nickname || d.fullName || '?';
    const sub = [d.nickname ? d.fullName : '', d.institution?.name?.trim(), d.group]
      .filter(Boolean).join(' • ');
    const active = state.diner?.cardId === d.cardId ? ' active' : '';
    return `
      <button class="diner-option${active}" data-card="${esc(d.cardId)}" ${state.busy ? 'disabled' : ''}>
        <span class="diner-avatar">${esc(dinerInitials(d.fullName))}</span>
        <span class="diner-meta">
          <span class="diner-name">${esc(name)}</span>
          ${sub ? `<span class="diner-sub">${esc(sub)}</span>` : ''}
        </span>
        <span class="diner-arrow" aria-hidden="true">
          <svg viewBox="0 0 24 24"><path d="M9 18l6-6-6-6"/></svg>
        </span>
      </button>`;
  }).join('');
}

async function chooseDiner(cardId) {
  const me = state.diners.find((d) => d.cardId === cardId);
  if (!me) return;
  setActiveDiner(me);
  state.months = {};
  state.weekOffset = 0;
  state.weekRange = null;
  state.dayIso = null;
  state.data = null;
  state.dataNext = null;
  state.autoScrolled = false;
  resetV2Ui();
  showView('main');
  await loadWeek(0, false, { skipEmpty: true, dir: 1 });
}

/* Bejelentkezés / munkamenet indítása: szülőnél előbb étkezőt választunk.
   `keepActiveDiner`: cache-elt indulásnál a korábban kiválasztott gyermeknél
   maradunk (ha még létezik), és a meglévő hetet frissítjük a háttérben. */
async function startSession({ keepActiveDiner = false } = {}) {
  await fetchParentRole();
  const diners = await fetchDiners();
  if (!diners.length) throw new Error('Nem található étkező profil.');
  if (!keepActiveDiner) state.autoScrolled = false;
  sessionCache.save();

  const active = keepActiveDiner && state.diner
    ? diners.find((d) => d.cardId === state.diner.cardId)
    : null;

  if (state.isParent && !active) {
    state.diner = null;
    state.profile = null;
    DINER_ERROR_EL.hidden = true;
    renderDiners();
    showView('diner');
    return;
  }

  setActiveDiner(active || diners[0]);
  showView('main');
  await loadWeek(keepActiveDiner ? state.weekOffset : 0, keepActiveDiner, {
    skipEmpty: true,
    dir: 1,
    silent: keepActiveDiner,
  });
}


/* ---------- orchestration ---------- */
/* Folyamatban lévő hónap-kérések: így az előtöltés és a hétváltás ugyanazt a
   kérést használja, nem indít kettőt ugyanarra a hónapra. */
const monthPrefetch = new Map();

/* Egy már betöltött hónap-payload adatblokkjában (tipikusan az előző hónap
   válaszának `dataNext`-jében) megkeresi a kért hónap menüjét. A szerver a
   következő hónapot néha már a mostani válaszban elküldi; ilyenkor nincs
   szükség újabb orders kérésre. */
function cachedMonthChunk(key) {
  for (const payload of Object.values(state.months)) {
    for (const chunk of [payload?.data, payload?.dataNext]) {
      if (!chunk) continue;
      const hasMenu = (chunk.menu || []).some((m) =>
        dayIso(m.mealDate).slice(0, 7).replace('-', '') === key);
      if (hasMenu) return chunk;
    }
  }
  return null;
}

/* Egy hónap adatainak biztosítása. A hétváltásnál csak akkor kérünk újra,
   ha még nincs a memória-cache-ben (vagy módosítás után force=true). */
async function ensureMonthPayload(key, force = false) {
  if (!force && state.months[key]) return state.months[key];
  // A szomszédos hónap adata már itt lehet egy korábbi payload dataNext-jében:
  // ilyenkor hálózat nélkül kiszolgáljuk (ez teszi azonnalivá a hónaphatárt).
  if (!force) {
    const chunk = cachedMonthChunk(key);
    if (chunk) {
      const derived = { data: chunk, dataNext: null };
      state.months[key] = derived;
      return derived;
    }
  }
  if (force) {
    // A folyamatban lévő előtöltést megvárjuk, majd friss adatot kérünk.
    const pending = monthPrefetch.get(key);
    if (pending) {
      try { await pending; } catch (_) { /* a friss kérés úgyis felülírja */ }
    }
  } else {
    const pending = monthPrefetch.get(key);
    if (pending) return pending; // az előtöltés eredményét használjuk
  }
  const promise = fetchMonth(monthOffsetForKey(key)).then((payload) => {
    const normalized = { data: payload?.data || null, dataNext: payload?.dataNext || null };
    state.months[key] = normalized;
    return normalized;
  });
  monthPrefetch.set(key, promise);
  try {
    return await promise;
  } finally {
    if (monthPrefetch.get(key) === promise) monthPrefetch.delete(key);
  }
}

/* Egy hónap előtöltése a háttérben. Ha az adat egy korábbi válasz dataNext-
   jében már megvan, nincs hálózat; egyébként a teljes orders stratégiát
   lefuttatja, és az eredményt (akár "nincs még menü" fallbacket) cache-eli,
   hogy a hétváltás ne kérdezze le újra. */
function prefetchMonthPayload(key) {
  if (state.months[key] || monthPrefetch.has(key)) return;
  const chunk = cachedMonthChunk(key);
  if (chunk) {
    state.months[key] = { data: chunk, dataNext: null };
    return;
  }
  const promise = ensureMonthPayload(key);
  promise.catch(() => {});
}

/* A szomszédos hetek hónapjainak előtöltése a háttérben, hogy a hónaphatáron
   átnyúló hétre lépés ne várjon hálózatra. Csak a még nem cache-elt hónapokat
   kéri le, és a hibákat csendben elnyeli (a normál betöltés majd jelzi). */
function prefetchNeighborWeeks(offset) {
  if (state.offline || !navigator.onLine) return;
  const keys = new Set();
  for (const step of [-1, 1]) {
    for (const key of monthsForWeek(weekRangeForOffset(offset + step))) {
      if (!state.months[key] && !monthPrefetch.has(key)) keys.add(key);
    }
  }
  for (const key of keys) prefetchMonthPayload(key);
}

/* A hét napjaihoz szükséges hónapok válaszainak összefűzése. A hónaphatáron
   átnyúló hétnél így a két hónap menüje/rendelése is megjelenik. */
function mergeWeekData(payloads) {
  const menu = [], orders = [];
  const seenMenu = new Set(), seenOrder = new Set();
  let allergenes = {};
  const mealDict = {};
  for (const payload of payloads) {
    for (const chunk of [payload?.data, payload?.dataNext]) {
      if (!chunk) continue;
      if (!Object.keys(allergenes).length && chunk.allergenes) allergenes = chunk.allergenes;
      // a mealType -> étkezés leképezés hónaponként/ordersNextenként eltérhet
      Object.assign(mealDict, chunk.mealDict || {});
      for (const m of chunk.menu || []) {
        // a menü azonosítója (mező, étkezés) az igazi egyediség; a nap a helyi nap
        const key = (m.id || dayKey(m.mealDate)) + '|' + m.mealType;
        if (seenMenu.has(key)) continue;
        seenMenu.add(key);
        menu.push(m);
      }
      for (const o of chunk.orders || []) {
        const key = dayKey(o.orderDate || o.menuMeal?.mealDate) + '|' +
          (o.externalOrderId ?? o.orderVersion ?? '');
        if (seenOrder.has(key)) continue;
        seenOrder.add(key);
        orders.push(o);
      }
    }
  }
  return { menu, orders, allergenes, mealDict };
}

/* Egy megadott hétre betöltött (memória- vagy localStorage-) adatokból
   megmondja, van-e egyáltalán étel (menü) azon a héten. Az őszi/téli
   szünetek hetei üresek, ezeket a nyilakkal való navigáció átugorja. */
function weekHasMeals(range, payloads) {
  const data = mergeWeekData(payloads);
  return (data.menu || []).some((m) => {
    const iso = dayIso(m.mealDate); // helyi nap
    return iso >= range.monday && iso <= range.sunday;
  });
}

/* Egy hétre vonatkozó adatokból megmondja, van-e egyáltalán étel. Ugyanaz,
   mint a weekHasMeals, csak már összefűzött (keresett) adatokból. */
function dataHasMeals(range, data) {
  return (data?.menu || []).some((m) => {
    const iso = dayIso(m.mealDate);
    return iso >= range.monday && iso <= range.sunday;
  });
}

/* A localStorage-ba mentett havi válasz betöltése egy hónaphoz (offline
   esethez), ugyanabban a formában, ahogy az ensureMonthPayload visszaadja. */
function cachedPayloadForMonth(key) {
  const cached = loadMonthCache(key);
  return cached ? { data: cached.data || null, dataNext: cached.dataNext || null } : null;
}

/* Merre és meddig keressük a nem üres hetet (kb. egy év, előre/hátra). */
const WEEK_SKIP_LIMIT = 52;

/* Egy hét payloadjai (memória/API, hálózati hiba esetén localStorage). */
async function payloadsForWeek(range, force = false) {
  const payloads = [];
  for (const key of monthsForWeek(range)) {
    try {
      payloads.push(await ensureMonthPayload(key, force));
    } catch (_) {
      const cached = cachedPayloadForMonth(key);
      if (cached) payloads.push(cached);
    }
  }
  return payloads;
}

/* A megadott héttől a `dir` (-1 vagy +1) irányban az első olyan hét
   offsetje, amelyen van étel. Ha nincs ilyen (pl. nyár közepe), `null`-t ad,
   mert ilyenkor a hívó megtartja a legutolsó ételes hetet (nem ugrunk
   értelmetlenül egy évvel odébb). */
async function findMealWeek(startOffset, dir, force = false) {
  for (let step = 1; step <= WEEK_SKIP_LIMIT; step++) {
    const offset = startOffset + dir * step;
    const range = weekRangeForOffset(offset);
    const payloads = await payloadsForWeek(range, force);
    // hálózati hiba vagy üres válasz: ne ugorjunk tovább
    if (!payloads.length) return null;
    if (weekHasMeals(range, payloads)) return offset;
    // Ha a hét (utolsó) hónapjára a szerver egyáltalán nem adott adatot, akkor
    // a válasz csak egy korábbi hónap tartalmát ismétli: a további hetek sem
    // lesznek elérhetők, ezért ne pörgessünk végig hiába 52 hetet.
    const keys = monthsForWeek(range);
    const lastKey = keys[keys.length - 1];
    const hasMonthData = payloads.some((p) =>
      monthHasData(p?.data, lastKey) || monthHasData(p?.dataNext, lastKey));
    if (!hasMonthData) return null;
  }
  return null;
}

let weekLoadSeq = 0;

/* `dir`: a navigáció iránya (-1 = visszafelé, +1 = előre). Csak az üres hét
   átugrásához kell; ha nincs megadva, a korábbi weekOffsetből számoljuk. */
async function loadWeek(offset, force = false, { skipEmpty = false, dir = 0, silent = false } = {}) {
  const seq = ++weekLoadSeq;
  const fromOffset = state.weekOffset; // a jelenleg megjelenített hét
  const navDir = dir || (offset >= fromOffset ? 1 : -1);
  const targetRange = weekRangeForOffset(offset);

  if (!state.diner) return;
  if (force) state.months = {};

  setStatus(silent ? 'Frissítés…' : 'Betöltés…');
  const months = monthsForWeek(targetRange);
  const payloads = [];
  let lastErr = null;

  for (const key of months) {
    try {
      payloads.push(await ensureMonthPayload(key, force));
    } catch (e) {
      lastErr = e;
    }
  }

  // Közben másik hétre navigált a felhasználó: a régi választ eldobjuk.
  if (seq !== weekLoadSeq) return;

  // FONTOS: a weekOffset csak akkor íródik át, amikor a hét tényleg kirajzolásra
  // kerül. Különben egy nem elérhető (jövőbeli) hétre lépve a nyilak a "szellem"
  // offsetből számolnának, és a visszalépéshez két kattintás kellene.
  if (!payloads.length) {
    if (skipEmpty && state.data) {
      // Az étlap erre az időszakra még nem érhető el: maradunk a megjelenített
      // héten, és ugyanabba az irányba nem próbálkozunk újra.
      state.stayPinned = true;
      setStatus('');
      return;
    }
    state.weekOffset = offset;
    state.weekRange = targetRange;
    state.data = null;
    state.dataNext = null;
    setStatus('Hiba: ' + (lastErr?.message || 'Nem sikerült betölteni a menüt.'));
    renderDays();
    return;
  }

  const data = mergeWeekData(payloads);

  // Nyilakkal való navigációnál az üres (szünet) heteket teljesen átugorjuk.
  // Itt a ténylegesen megjelenítendő adatból döntünk (dataHasMeals), mert a
  // hónap-payload más hónapokat is tartalmaz, amiből félre lehetne vezetni.
  if (skipEmpty && !dataHasMeals(targetRange, data)) {
    const target = await findMealWeek(offset, navDir, force);
    if (seq !== weekLoadSeq) return;
    if (target !== null && target !== offset) {
      state.stayPinned = false; // ételes hétre érkeztünk
      // a továbblépés már nem ugrik (nincs skipEmpty), így nincs végtelen ciklus
      await loadWeek(target, force, { dir: navDir });
      return;
    }
    // Nincs a közelben ételes hét ebben az irányban (pl. a nyár elején, vagy
    // mert a további időszak étlapja még nem elérhető).
    // Ilyenkor nem lépünk sehova: az ételes hét marad a képernyőn, és a
    // további kattintásokra sem próbálkozunk újra (stayPinned), amíg a
    // felhasználó az ellenkező irányba nem indul.
    state.stayPinned = true;
    let keep = state.lastMealWeek;
    if (keep === null || keep === undefined || keep === offset) {
      keep = (await findMealWeek(0, 1, force)) ?? fromOffset; // a mai héttől előre az első ételes
      if (seq !== weekLoadSeq) return;
    }
    if (keep !== fromOffset) {
      await loadWeek(keep, force, { dir: navDir });
      return;
    }
    // Már a megfelelő hét van a képernyőn: nem mozdulunk.
    if (state.data) {
      setStatus('');
      return;
    }
    // Még nincs kirajzolt adat (pl. induláskor minden hét üres): az üres hét
    // adatait rajzoljuk ki, hogy ne maradjon üres a felület.
  }

  state.weekOffset = offset;
  state.weekRange = targetRange;
  state.autoScrolled = state.autoScrolled && offset === 0;
  state.data = data;
  state.dataNext = null;
  if (dataHasMeals(targetRange, data)) state.lastMealWeek = offset;
  renderDays();
  setStatus(lastErr ? 'Figyelem: ehhez a hétre csak részleges adat érhető el.' : '');
  prefetchNeighborWeeks(offset);
  maybeParseMonthsWithAI(months).catch(() => {});
}

async function withBusy(fn) {
  if (state.busy) return;
  if (state.refreshing) {
    setStatus('Frissítés folyamatban…');
    return;
  }
  if (state.offline || !navigator.onLine) {
    setOffline(true);
      setStatus('Offline módban nem lehet módosítani. Csatlakozz az internethez.');
    renderDays();
    return;
  }
  state.busy = true;
  renderDays(); // gombok letiltása
  try {
    await fn();
    await loadWeek(state.weekOffset, true); // friss orderVersion miatt mindig újra
    renderDays();
    setStatus('');
  } catch (e) {
    setStatus('Hiba: ' + e.message);
    renderDays();
  } finally {
    state.busy = false;
    renderDays();
  }
}

/* ---------- events ---------- */
document.getElementById('login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const errEl = document.getElementById('login-error');
  errEl.hidden = true;
  const btn = e.target.querySelector('button[type=submit]');
  btn.disabled = true;
  try {
    const d = unwrap(await api('/users/token', {
      method: 'POST', auth: false,
      body: {
        email: document.getElementById('login-email').value.trim(),
        password: document.getElementById('login-password').value,
      },
    }));
    if (!d?.access_token) throw new Error(d?.message || 'Sikertelen bejelentkezés.');
    store.access = d.access_token;
    store.refresh = d.refresh_token;
    await startSession();
  } catch (err) {
    if (!navigator.onLine) {
      errEl.textContent = 'Nincs internetkapcsolat. Az offline módhoz korábbi bejelentkezés szükséges.';
    } else if (err instanceof TypeError) {
      errEl.textContent = 'Hálózati hiba: a böngésző blokkolja a kérést. Valószínűleg file://-ként nyitottad az oldalt. Futtass szerverrel: python -m http.server -d c:\\prog\\zipm_clone\\webui 8000, majd nyisd: http://localhost:8000';
    } else {
      errEl.textContent = err.message;
    }
    errEl.hidden = false;
  } finally {
    btn.disabled = false;
  }
});

document.getElementById('logout-btn').addEventListener('click', logout);
document.getElementById('diner-logout').addEventListener('click', logout);

document.getElementById('switch-diner-btn').addEventListener('click', () => {
  if (!state.isParent) return;
  state.data = null;
  state.dataNext = null;
  state.months = {};
  state.weekOffset = 0;
  state.weekRange = null;
  state.dayIso = null;
  resetV2Ui();
  setStatus('');
  DINER_ERROR_EL.hidden = true;
  renderDiners();
  showView('diner');
});

DINERS_EL.addEventListener('click', async (e) => {
  const btn = e.target.closest('.diner-option');
  if (!btn || btn.disabled) return;
  DINER_ERROR_EL.hidden = true;
  state.busy = true;
  renderDiners();
  try {
    await chooseDiner(btn.dataset.card);
  } catch (err) {
    DINER_ERROR_EL.textContent = err.message;
    DINER_ERROR_EL.hidden = false;
  } finally {
    state.busy = false;
    if (!document.getElementById('diner-view').hidden) renderDiners();
  }
});

// A nyilakkal lépkedve az étel nélküli (szünet) heteket átugorjuk, hogy
// ne kelljen üres étlapokon keresztül görgetni.
/* Ha egy üres időszakban "megálltunk" az ételes héten, akkor a további
   kattintások ugyanabba az irányba nem csinálnak semmit; az ellenkező
   irányba indulva viszont újra keresünk ételes hetet. */
let pinDir = 0;

function navigateWeek(dir) {
  pendingCancelKey = null;
  if (state.stayPinned) {
    if (dir === pinDir) return Promise.resolve(); // ugyanabba az irányba már nincs mit tenni
    state.stayPinned = false;
  }
  pinDir = dir;
  return loadWeek(state.weekOffset + dir, false, { skipEmpty: true, dir });
}

/* Napi nézet: a nyilak és a swipe egy-egy napot lépnek. Az étel nélküli
   napokat (hétvége, szünet) átugorjuk; a hét határán átlépve a következő vagy
   előző ételes hét töltődik be, ugyanúgy, mint a heti nézetben. */
async function navigateDay(dir) {
  if (!state.diner) return;
  pendingCancelKey = null;
  state.stayPinned = false;

  const days = collectDays();
  const current = state.dayIso && days.some((d) => d.iso === state.dayIso)
    ? state.dayIso : null;
  // A héten belül a következő/előző ételes napot keressük, nem feltétlenül
  // a naptár szerinti következő napot (a hétvégén nincs menü). Visszafelé a
  // legközelebbi kisebb nap kell, ezért fordított sorrendben keressük.
  const target = current
    ? (dir > 0
      ? days.find((d) => d.iso > current)
      : [...days].reverse().find((d) => d.iso < current))
    : (dir > 0 ? days[0] : days[days.length - 1]);

  if (target) {
    state.dayIso = target.iso;
    renderDays();
    return;
  }

  // Nincs több ételes nap ebben a hétben: lépjünk a következő/előző ételes hétre.
  await loadWeek(state.weekOffset + dir, false, { skipEmpty: true, dir });
  const next = collectDays();
  if (next.length) {
    state.dayIso = dir > 0 ? next[0].iso : next[next.length - 1].iso;
    renderDays();
  }
}

/* A nyilak és a swipe közös belépője: a kiválasztott nézet szerint hetet vagy
   napot vált. */
function navigatePeriod(dir) {
  return isDayView() ? navigateDay(dir) : navigateWeek(dir);
}

document.getElementById('prev-week').addEventListener('click', () => navigatePeriod(-1));
document.getElementById('next-week').addEventListener('click', () => navigatePeriod(1));

/* ---------- mobil gesztus: hétváltás húzással ----------
   Balra húzás → következő hét, jobbra húzás → előző hét (Instagram-szerűen).
   Csak egyértelműen vízszintes mozdulatnál lépünk, a függőleges görgetést
   nem fogjuk el. A húzás alatt a tartalom kicsit követi az ujjat. */
const SWIPE_MIN_DX = 56;      // ennyi px húzás után váltunk hetet
const SWIPE_MIN_TOTAL = 24;   // ennél kisebb mozdulat soha nem vált hetet
const SWIPE_LOCK_DX = 10;     // ennyi px után dől el, hogy vízszintes-e a mozdulat
const SWIPE_MAX_TILT = 1.15;  // |dx| / |dy| arány a vízszintes felismeréshez
const SWIPE_MAX_SHIFT = 96;   // a húzás alatti maximális elmozdulás (px)
const SWIPE_SLIDE_MS = 260;

let swipeStart = null;
let swipeIsHorizontal = false;
let swipeSuppressClick = false;
let swipeSuppressTimer = 0;
let daysSnapTimer = 0;
let weekInTimer = 0;
let swipeRaf = 0;
let swipePendingShift = null;

/* A húzás alatti elmozdulást rAF-fal ütemezzük: touchmove akár 120 Hz-en is
   jöhet, fölösleges minden eseményre újraírt stílust kényszeríteni.
   A will-change osztály csak a gesztus idejére él, így nem foglal memóriát. */
function applyDaysShift(shift) {
  swipePendingShift = shift;
  if (swipeRaf) return;
  swipeRaf = requestAnimationFrame(() => {
    swipeRaf = 0;
    if (swipePendingShift === null) return;
    DAYS_EL.style.transform = `translate3d(${swipePendingShift}px, 0, 0)`;
    swipePendingShift = null;
  });
}

function clearSwipeShift() {
  if (swipeRaf) cancelAnimationFrame(swipeRaf);
  swipeRaf = 0;
  swipePendingShift = null;
  DAYS_EL.classList.remove('days-dragging');
}

function resetDaysTransform(animate = false) {
  clearSwipeShift();
  DAYS_EL.classList.toggle('days-snap', animate);
  DAYS_EL.style.transform = '';
  clearTimeout(daysSnapTimer);
  if (animate) {
    daysSnapTimer = setTimeout(() => DAYS_EL.classList.remove('days-snap'), 220);
  }
}

/* Az új hét tartalma oldalról úszik be (a húzás irányától függően). */
function animateWeekIn(dir) {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  DAYS_EL.classList.remove('week-in-next', 'week-in-prev');
  void DAYS_EL.offsetWidth; // az animáció újraindításához kell az újralayoutolás
  DAYS_EL.classList.add(dir > 0 ? 'week-in-next' : 'week-in-prev');
  clearTimeout(weekInTimer);
  weekInTimer = setTimeout(() => {
    DAYS_EL.classList.remove('week-in-next', 'week-in-prev');
  }, SWIPE_SLIDE_MS + 60);
}

function endWeekSwipe(e) {
  if (!swipeStart || !swipeIsHorizontal) {
    swipeStart = null;
    swipeIsHorizontal = false;
    return;
  }
  const t = e.changedTouches?.[0];
  const start = swipeStart;
  swipeStart = null;
  swipeIsHorizontal = false;
  if (!t) return;

  const dx = t.clientX - start.x;
  const dt = Math.max(1, Date.now() - start.t);
  const velocity = Math.abs(dx) / dt; // px / ms (gyors pöccintés is elég)
  const go = Math.abs(dx) >= SWIPE_MIN_TOTAL &&
    (Math.abs(dx) >= SWIPE_MIN_DX || velocity > 0.55);

  resetDaysTransform(true);
  if (!go) return;

  // A húzás végén keletkező kattintás ne válasszon ételt / ne mondjon le napot.
  swipeSuppressClick = true;
  clearTimeout(swipeSuppressTimer);
  swipeSuppressTimer = setTimeout(() => { swipeSuppressClick = false; }, 500);

  const dir = dx < 0 ? 1 : -1; // balra húzás → következő hét / nap
  Promise.resolve(navigatePeriod(dir)).then(() => {
    if (!state.stayPinned) animateWeekIn(dir);
  });
}

DAYS_EL.addEventListener('touchstart', (e) => {
  resetDaysTransform(false);
  if (e.touches.length !== 1 || state.busy) {
    swipeStart = null;
    swipeIsHorizontal = false;
    return;
  }
  const t = e.touches[0];
  swipeStart = { x: t.clientX, y: t.clientY, t: Date.now() };
  swipeIsHorizontal = false;
}, { passive: true });

DAYS_EL.addEventListener('touchmove', (e) => {
  if (!swipeStart || e.touches.length !== 1) return;
  const t = e.touches[0];
  const dx = t.clientX - swipeStart.x;
  const dy = t.clientY - swipeStart.y;

  if (!swipeIsHorizontal) {
    if (Math.abs(dx) < SWIPE_LOCK_DX && Math.abs(dy) < SWIPE_LOCK_DX) return;
    if (Math.abs(dx) <= Math.abs(dy) * SWIPE_MAX_TILT) {
      // függőleges görgetés: erre a gesztusra nem lépünk közbe
      swipeStart = null;
      return;
    }
    swipeIsHorizontal = true;
    DAYS_EL.classList.add('days-dragging');
  }

  if (e.cancelable) e.preventDefault();
  const shift = Math.max(-SWIPE_MAX_SHIFT, Math.min(SWIPE_MAX_SHIFT, dx * 0.55));
  applyDaysShift(shift);
}, { passive: false });

DAYS_EL.addEventListener('touchend', endWeekSwipe, { passive: true });
DAYS_EL.addEventListener('touchcancel', endWeekSwipe, { passive: true });

// A swipe-ot lezáró szintetikus kattintás elnyelése (capture fázisban).
DAYS_EL.addEventListener('click', (e) => {
  if (!swipeSuppressClick) return;
  swipeSuppressClick = false;
  e.preventDefault();
  e.stopPropagation();
}, true);

/* „Mai nap” gomb: visszaugrik az aktuális hétre, majd a mai (ha nincs, a
   következő ételes) napkártyára görget. */
async function jumpToToday() {
  if (!state.diner) return;
  pendingCancelKey = null;
  state.stayPinned = false;
  pinDir = 0;
  state.autoScrolled = false;
  state.dayIso = null;
  await loadWeek(0, false, { skipEmpty: true, dir: 1 });
  // Napi nézetben a loadWeek utáni render már a mai (vagy a következő ételes)
  // napot rajzolja ki; nincs görgetnivaló.
  if (isDayView()) return;
  const today = todayIso();
  const cards = Array.from(DAYS_EL.querySelectorAll('.day-card'));
  const target = cards.find((el) => el.dataset.date === today) ||
    cards.find((el) => el.dataset.date > today) ||
    cards[0];
  if (!target) return;
  const targetIso = target.dataset.date;
  if (V2_MODE && !expandedDays.has(targetIso)) {
    expandedDays.add(targetIso);
    renderDays();
  }
  state.autoScrolled = true;
  requestAnimationFrame(() => {
    const el = DAYS_EL.querySelector(`.day-card[data-date="${targetIso}"]`);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
}

document.getElementById('today-btn').addEventListener('click', jumpToToday);

/* V2: a fejléc alatti hét-csík napjaira koppintva kinyílik és odagörget
   a megfelelő napi sor. */
document.getElementById('week-strip')?.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-strip-day]');
  if (btn) jumpToDay(btn.dataset.stripDay);
});

/* Lemondás-akció a kompakt fejlécgombhoz és a v2 ikonhoz. Lemondásnál előbb
   megerősítést kérünk, hogy egy téves koppintás ne mondja le az ebédet. */
function handleCancelAction(btn) {
  const day = dayInfo(btn.dataset.day);
  if (btn.dataset.action === 'cancel') {
    pendingCancelKey = pendingCancelKey === day.iso ? null : day.iso;
    renderDays();
  } else {
    pendingCancelKey = null;
    withBusy(() => uncancelDay(day));
  }
}

DAYS_EL.addEventListener('click', (e) => {
  // Search módban a fogás-linkek nyitják az új lapot; a kártya nem választ.
  if (state.searchMode) {
    if (e.target.closest('.course-search')) {
      // Az alapértelmezett navigációt hagyjuk érvényesülni, utána kapcsolunk ki.
      setTimeout(() => setSearchMode(false), 0);
      return;
    }
    if (e.target.closest('.meal-choice')) return;
  }
  // V2: nap kinyitása / összecsukása.
  const toggle = e.target.closest('[data-day-toggle]');
  if (toggle) {
    toggleV2Day(toggle.dataset.dayToggle);
    return;
  }
  // Lemondás ikon a nap fejlécében (V1), illetve a v2 sorában.
  const headCancel = e.target.closest('.day-cancel-head');
  if (headCancel && !headCancel.disabled) {
    handleCancelAction(headCancel);
    return;
  }
  const cancelIcon = e.target.closest('.v2-cancel-icon');
  if (cancelIcon && !cancelIcon.disabled) {
    handleCancelAction(cancelIcon);
    return;
  }
  const confirmCancel = e.target.closest('[data-cancel-confirm]');
  if (confirmCancel) {
    const day = dayInfo(confirmCancel.dataset.cancelConfirm);
    pendingCancelKey = null;
    withBusy(() => cancelDay(day));
    return;
  }
  const dismissCancel = e.target.closest('[data-cancel-dismiss]');
  if (dismissCancel) {
    pendingCancelKey = null;
    renderDays();
    return;
  }
  const mealBtn = e.target.closest('.meal-choice');
  if (mealBtn && !mealBtn.disabled) {
    const day = dayInfo(mealBtn.dataset.day);
    // A kattintott étkezés (reggeli / ebéd / vacsora) rendelését használjuk,
    // mert a napon több rendelés is lehet (a choose-meal az orderId-t várja).
    const group = (day.groups || []).find((g) => g.key === mealBtn.dataset.group);
    withBusy(() => chooseMeal(day, group?.order || day.order, mealBtn.dataset.menu));
    return;
  }
});

/* ---------- online / offline ---------- */
async function handleOnline() {
  setOffline(false);
  if (!store.access) return;
  try {
    if (store.refresh) {
      const ok = await refreshTokens();
      if (!ok && !store.access) { logout(); return; }
    }
    if (state.diner) {
      await loadWeek(state.weekOffset, true, { skipEmpty: true, dir: 1 });
    } else {
      await startSession();
    }
  } catch (e) {
    setStatus('Hiba: ' + e.message);
    if (state.data) renderDays();
  }
}

/* ---------- fejlesztői demó (bejelentkezés és API nélkül) ----------
   Böngészőben:  ZiPMEALLite.demo({ breakfast: true, dinner: true })
   A megadott hétre hamis étlapot/rendeléseket tölt be, hogy a reggeli/vacsora
   megjelenítés kipróbálható legyen valódi fiók nélkül. */
function demoWeekRange(offset, withMeals) {
  const range = weekRangeForOffset(offset);
  const menu = [];
  const orders = [];
  if (!withMeals) return { menu, orders };

  const types = ['Ebéd A', 'Ebéd B'];
  if (state.demo?.breakfast) types.unshift('Reggeli');
  if (state.demo?.dinner) types.push('Vacsora');
  const demoMeals = {
    'Reggeli': 'Tea, Vajas kenyér, sajt',
    'Ebéd A': 'Húsleves, Rántott csirke, rizs, sütemény',
    'Ebéd B': 'Limonádé, Sajtos tészta, gyümölcs',
    'Vacsora': 'Tej, Sajtos omlett, kenyér',
  };

  const d = new Date(range.monday + 'T12:00:00');
  const end = new Date(range.sunday + 'T12:00:00');
  const deadline = new Date(Date.now() + 86400000).toISOString();
  let n = 0;
  while (d <= end) {
    // Fontos: a `d` a ciklus végén továbblép, ezért a napot ELŐRE rögzítjük,
    // különben minden menüelem az utolsó nap dátumát kapná meg.
    const day = new Date(d);
    // hétvégén nincs menü
    if (day.getDay() !== 0 && day.getDay() !== 6) {
      const key = localIso(day);
      // A valós API a helyi napot az ELŐZŐ nap 23:00 UTC-jeként jelöli
      // (pl. november 2. = "2026-11-01T23:00:00.000Z"), ezért a demó is így
      // adja: a dayIso() így a helyes helyi napot olvassa le belőle.
      const prev = new Date(day);
      prev.setDate(prev.getDate() - 1);
      const mealDate = localIso(prev) + 'T23:00:00.000Z';
      const orderDate = mealDate;
      for (const type of types) {
        const group = mealGroupOf(type);
        const variant = mealVariant(type);
        const label = mealDisplayType(group, type);
        const mealName = demoMeals[type] || `${label} mintaétel`;
        menu.push({
          id: `demo-${key}-${type}`,
          mealDate,
          mealType: type,
          mealName,
          energy: String(600 + (n++ % 250)),
          allergenes: '1,7,12',
        });
        orders.push({
          orderDate,
          selectMenuDeadline: deadline,
          cancelDeadline: deadline,
          cancelDate: null,
          // Demóban a mai és korábbi napok ebéd A rendelése már lecsippantott,
          // hogy a „hány órakor ettél” felirat kipróbálható legyen.
          consumedDate: group === 'lunch' && variant === 'A' && key <= todayIso()
            ? new Date(key + 'T12:15:00').toISOString()
            : null,
          quantity: 1,
          cardId: state.diner?.cardId,
          externalOrderId: `${key}${type}`,
          externalOrderTypeId: 1,
          version: 1,
          orderVersion: 1,
          institutionId: state.diner?.institutionId,
          menuMeal: {
            id: `demo-order-${key}-${type}`,
            mealDate,
            mealName,
            mealType: type,
            chosen: variant === 'A' || !variant,
          },
        });
      }
    }
    d.setDate(d.getDate() + 1);
  }
  return { menu, orders };
}

function demoMerge(payloads) {
  const data = mergeWeekData(payloads);
  data.mealDict = {
    Reggeli: 'breakfast', Tízórai: 'brunch', Ebéd: 'lunch', 'Ebéd A': 'lunch',
    'Ebéd B': 'lunch', Uzsonna: 'snack', Vacsora: 'dinner',
  };
  data.allergenes = {
    1: 'Glutén', 3: 'Tojás', 7: 'Tej', 10: 'Mustár', 12: 'Kén-dioxid',
  };
  return data;
}

const realLoadWeek = loadWeek;
let demoStatusTimer = 0;

async function demoLoadWeek(offset = 0, force = false, { skipEmpty = false } = {}) {
  const prevOffset = state.weekOffset;
  // Demóban minden 3. hét üres (pl. szünet), hogy az átugrás kipróbálható legyen.
  const withMeals = ((offset % 3) + 3) % 3 !== 1;
  state.weekOffset = offset;
  state.weekRange = weekRangeForOffset(offset);
  setStatus('Demó adatok, bejelentkezés nélkül.');
  clearTimeout(demoStatusTimer);
  demoStatusTimer = setTimeout(() => setStatus(''), 2500);
  const week = demoWeekRange(offset, withMeals);
  const data = demoMerge([{ data: { menu: week.menu, orders: week.orders }, dataNext: null }]);

  if (skipEmpty && !data.menu.length) {
    const dir = offset >= prevOffset ? 1 : -1;
    return demoLoadWeek(offset + dir, force, { skipEmpty });
  }
  state.data = data;
  renderDays();
}

window.ZiPMEALLite = {
  state,
  // belső segédfüggvények (teszteléshez / hibakereséshez)
  debug: {
    state,
    dayIso: (v) => dayIso(v),
    dayKey: (v) => dayKey(v),
    ymd: (i) => ymd(i),
    dayInfo: (k) => dayInfo(k),
    collectDays: () => collectDays(),
    // a kijelzett nap ellenőrzése: a menu/order helyi napja
    dayKeyFromMenu: (m) => dayKey(m.mealDate),
    dataHasMeals: (range, data) => dataHasMeals(range, data),
    weekHasMeals: (range, payloads) => weekHasMeals(range, payloads),
    loadWeek: (off, force, opts) => loadWeek(off, force, opts),
    findMealWeek: (off, dir, force) => findMealWeek(off, dir, force),
    payloadsForWeek: (range, force) => payloadsForWeek(range, force),
    weekRangeForOffset: (off) => weekRangeForOffset(off),
    monthsForWeek: (range) => monthsForWeek(range),
  },
  clearDemo() {
    state.data = null;
    showView('login');
    loadWeek = realLoadWeek;
  },
  demo({ breakfast = false, dinner = false, weekOffset = 0 } = {}) {
    state.demo = { breakfast, dinner };
    state.diner = state.diner || {
      cardId: 'DEMO', institutionId: 'DEMO', fullName: 'Demó Diák',
      group: '9.A', institutionName: 'Demó Iskola',
    };
    state.profile = state.profile || { fullName: 'Demó Diák', group: '9.A' };
    state.autoScrolled = false;
    loadWeek = demoLoadWeek;
    showView('main');
    document.getElementById('user-name').textContent = 'Demó Diák';
    return demoLoadWeek(weekOffset);
  },
};

/* ---------- init ---------- */
(async function init() {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }

  initSearchMode();

  window.addEventListener('offline', () => {
    setOffline(true);
    if (state.data) renderDays();
  });
  window.addEventListener('online', handleOnline);

  // Lejárt határidők frissítése a nyitva hagyott oldalon is.
  setInterval(() => {
    if (!document.getElementById('main-view').hidden && !state.busy) renderDays();
  }, 60000);

  const online = navigator.onLine;
  const hasSession = !!(store.access && store.refresh);

  // Cache-first indulás: ha korábban már be voltunk jelentkezve, azonnal a
  // mentett étlapot mutatjuk (main view, aktuális hét), nem a login képernyőt.
  if (hasSession) {
    state.refreshing = online;
    const restored = restoreCachedSession({ offline: !online });
    if (!restored) state.refreshing = false;
  }

  if (!online) {
    setOffline(true);
    return;
  }
  if (!hasSession) return;

  if (state.refreshing) {
    setStatus('Frissítés…');
    if (state.data) renderDays(); // a kártyák a frissítés alatt letiltva
  }

  try {
    const ok = await refreshTokens(); // induláskor frissít, ha lehet
    if (!ok && !store.access) { logout(); return; }
    // Cache-elt indulásnál marad a kiválasztott étkező és a heti nézet; a
    // háttérben force=true-val újratöltjük, és változás esetén újrarenderelünk.
    await startSession({ keepActiveDiner: state.refreshing });
  } catch (err) {
    // Csak hálózati hiba esetén használjuk a cache-elt munkamenetet;
    // lejárt/érvénytelen token után jelentkezni kell.
    if (isNetworkError(err) || !navigator.onLine) {
      if (!restoreCachedSession({ offline: true })) logout();
    } else {
      logout();
    }
  } finally {
    state.refreshing = false;
    if (state.data) renderDays();
    if (!state.offline) setStatus('');
  }
})();

