/* ZiPMEAL Lite – LLM parser fallback (csak Docker / self-host)
 *
 * A szabályalapú menu-parser.js az elsődleges. Ez a modul csak azokat a
 * menüneveket küldi el a szerveroldali /api/ai/parse végpontnak, amelyekben a
 * basic parser `other` szegmenst talált. Egy hónapra jellemzően egyetlen
 * batch-kérés megy ki; az eredményt localStorage-ban cache-eljük.
 *
 * A végpont AI_ACCESS_PASSWORD-del védett: session nélkül ez a modul nem hív.
 */
(function (root) {
  'use strict';

  const CACHE_KEY = 'zm_ai_parse_v1';
  const PROMPT_VERSION = 'menu-parser-v1';
  const MAX_BATCH = 80;
  const TYPES = new Set(['soup', 'main', 'side', 'dessert', 'drink', 'other']);
  const inflight = new Map();
  const failedBatches = new Set();

  function config() {
    return root.ZIPMEAL_AI || {};
  }

  function enabled() {
    const c = config();
    return !!(c.parserFallback && typeof root.fetch === 'function' &&
      (!c.authRequired || c.authenticated));
  }

  function modelName() {
    return String(config().parserModel || config().model || '');
  }

  function cacheKey(menu) {
    return PROMPT_VERSION + '|' + modelName() + '|' + menu;
  }

  function normalizeText(value) {
    return String(value == null ? '' : value)
      .replace(/\s+/g, ' ')
      .replace(/\s*,\s*/g, ', ')
      .trim();
  }

  function loadCache() {
    try {
      const raw = root.localStorage && root.localStorage.getItem(CACHE_KEY);
      const parsed = raw ? JSON.parse(raw) : null;
      if (parsed && typeof parsed === 'object' && parsed.entries && typeof parsed.entries === 'object') {
        return parsed;
      }
    } catch (_) { /* privát mód / sérült cache */ }
    return { entries: {} };
  }

  function saveCache(cache) {
    try {
      const cutoff = Date.now() - 180 * 24 * 60 * 60 * 1000;
      for (const [key, entry] of Object.entries(cache.entries)) {
        if (!entry || !Array.isArray(entry.courses) || (entry.at && entry.at < cutoff)) {
          delete cache.entries[key];
        }
      }
      root.localStorage && root.localStorage.setItem(CACHE_KEY, JSON.stringify(cache));
    } catch (_) { /* localStorage nem elérhető: marad a memória */ }
  }

  function validCourses(original, courses) {
    if (!Array.isArray(courses) || !courses.length) return false;
    const cleaned = [];
    for (const course of courses) {
      if (!course || !TYPES.has(course.type) || typeof course.text !== 'string') return false;
      const text = normalizeText(course.text);
      if (!text) return false;
      cleaned.push({ type: course.type, text });
    }
    // Az LLM nem találhat ki és nem hagyhat el szöveget.
    return normalizeText(cleaned.map((course) => course.text).join(', ')) === normalizeText(original);
  }

  function buildResult(courses) {
    if (!root.ZiPMEALMenu || typeof root.ZiPMEALMenu.buildSearchItems !== 'function') return null;
    return {
      courses,
      searchItems: root.ZiPMEALMenu.buildSearchItems(courses),
    };
  }

  function getMenu(menuName) {
    const name = String(menuName || '').trim();
    if (!name) return null;
    const cache = loadCache();
    const entry = cache.entries[cacheKey(name)];
    if (!entry || !Array.isArray(entry.courses)) return null;
    return buildResult(entry.courses);
  }

  function needsFallback(menuName) {
    if (!root.ZiPMEALMenu || typeof root.ZiPMEALMenu.parseMenu !== 'function') return false;
    try {
      return root.ZiPMEALMenu.parseMenu(menuName).courses.some((course) => course.type === 'other');
    } catch (_) {
      return false;
    }
  }

  async function requestBatch(menus) {
    const c = config();
    const res = await root.fetch(c.parserEndpoint || '/api/ai/parse', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ menus }),
    });
    if (res.status === 401) {
      c.authenticated = false;
      const err = new Error('AI jelszó szükséges.');
      err.aiAuthRequired = true;
      throw err;
    }
    if (!res.ok) throw new Error('AI parse HTTP ' + res.status);
    const data = await res.json();
    const items = Array.isArray(data && data.items) ? data.items : [];
    const byNormalized = new Map(menus.map((menu) => [normalizeText(menu), menu]));
    const cache = loadCache();
    const accepted = [];
    for (const item of items) {
      if (!item || typeof item.menu !== 'string') continue;
      const menu = byNormalized.get(normalizeText(item.menu));
      if (!menu || accepted.includes(menu)) continue;
      if (!validCourses(menu, item.courses)) continue;
      const courses = item.courses.map((course) => ({
        type: course.type,
        text: normalizeText(course.text),
      }));
      cache.entries[cacheKey(menu)] = { courses, at: Date.now() };
      accepted.push(menu);
    }
    if (accepted.length) saveCache(cache);
    return accepted;
  }

  /* A megadott menünevek közül csak a basic parser által nem ismert, még nem
     cache-elt neveket küldi el. Több hívás ugyanarra a batchre deduplikált. */
  async function ensureParsed(menuNames) {
    if (!enabled() || (root.navigator && root.navigator.onLine === false)) return false;
    const unique = [...new Set((menuNames || []).map((name) => String(name || '').trim()).filter(Boolean))];
    const pending = unique.filter((name) => !getMenu(name) && needsFallback(name));
    if (!pending.length) return false;

    let changed = false;
    for (let i = 0; i < pending.length; i += MAX_BATCH) {
      const batch = pending.slice(i, i + MAX_BATCH);
      const key = batch.join('\n');
      if (failedBatches.has(key)) continue;
      let promise = inflight.get(key);
      if (!promise) {
        promise = requestBatch(batch).finally(() => inflight.delete(key));
        inflight.set(key, promise);
      }
      try {
        const accepted = await promise;
        if (accepted.length) changed = true;
        else failedBatches.add(key);
      } catch (_) {
        // Hiba esetén marad a szabályparser; ebben a munkamenetben nem próbáljuk újra.
        failedBatches.add(key);
      }
    }
    return changed;
  }

  function clearCache() {
    try { root.localStorage && root.localStorage.removeItem(CACHE_KEY); } catch (_) { /* ignore */ }
  }

  function resetFailures() {
    failedBatches.clear();
  }

  root.ZiPMEALAI = {
    enabled,
    ensureParsed,
    getMenu,
    clearCache,
    resetFailures,
    // teszteléshez / hibakereséshez
    _debug: { normalizeText, validCourses, cacheKey, PROMPT_VERSION },
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
