/* ZiPMEAL Lite – AI ételválasztás (csak Docker / self-host)
 *
 * A publikus GitHub Pages buildben az ai-config.js autoSelect=false, ezért ez a
 * modul nem épít UI-t és nem hív végpontot. A Docker szerveren a választás
 * előtt AI_ACCESS_PASSWORD-del kell feloldani a session cookie-t.
 */
(function (root) {
  'use strict';

  const aiCfg = () => root.ZIPMEAL_AI || {};
  const aiState = {
    candidates: [],
    results: [],
    modalOpen: false,
    busy: false,
  };
  const ui = {};

  function aiAuthenticated() {
    const c = aiCfg();
    return !c.authRequired || !!c.authenticated;
  }

  function aiEnabled() {
    const c = aiCfg();
    return !!(c.parserFallback || c.autoSelect);
  }

  function aiErrorText(err) {
    return err && err.message ? err.message : 'Váratlan AI hiba.';
  }

  function aiHandleUnauthorized() {
    aiCfg().authenticated = false;
    aiSyncAuthUi();
    if (aiState.modalOpen) aiShowPanel('auth');
  }

  async function aiFetchJson(path, options = {}) {
    const res = await root.fetch(path, {
      credentials: 'same-origin',
      ...options,
    });
    let data = null;
    try { data = await res.json(); } catch (_) { /* üres vagy nem JSON */ }
    if (!res.ok) {
      if (res.status === 401) aiHandleUnauthorized();
      const err = new Error((data && data.error) || ('AI HTTP ' + res.status));
      err.status = res.status;
      throw err;
    }
    return data || {};
  }

  function aiMonthKey(iso) {
    return iso.slice(0, 7).replace('-', '');
  }

  function aiDateAdd(iso, days) {
    const d = new Date(iso + 'T12:00:00');
    d.setDate(d.getDate() + days);
    return localIso(d);
  }

  function aiMonthKeys(startIso, endIso) {
    const out = [];
    const d = new Date(startIso.slice(0, 7) + '-01T12:00:00');
    const end = new Date(endIso.slice(0, 7) + '-01T12:00:00');
    while (d <= end) {
      const key = aiMonthKey(localIso(d));
      if (!out.includes(key)) out.push(key);
      d.setMonth(d.getMonth() + 1);
    }
    return out;
  }

  function aiDateLabel(iso) {
    const d = new Date(iso + 'T12:00:00');
    return d.toLocaleDateString('hu-HU', { weekday: 'long', month: 'long', day: 'numeric' });
  }

  function aiGroupLabel(group) {
    return group === 'breakfast' ? 'Reggeli' : group === 'dinner' ? 'Vacsora' : 'Ebéd';
  }

  function aiSetError(el, message) {
    if (!el) return;
    el.textContent = message || '';
    el.hidden = !message;
  }

  function aiSetSettingsError(message) {
    aiSetError(ui.settingsError, message);
  }

  function aiSetModalError(message) {
    aiSetError(ui.modalError, message);
  }

  function aiSetRequestError(message) {
    aiSetError(ui.requestError, message);
  }

  function aiSetApplyError(message) {
    aiSetError(ui.applyError, message);
  }

  function aiSyncAuthUi() {
    const c = aiCfg();
    if (!ui.settings) return;
    ui.settings.hidden = !aiEnabled();
    if (ui.aiBtn) ui.aiBtn.hidden = !c.autoSelect;
    if (!aiEnabled()) return;

    const status = [];
    if (c.parserFallback) status.push('parser fallback be');
    if (c.autoSelect) status.push('ételválasztás be');
    ui.status.textContent = status.join(' · ') + (c.authRequired
      ? (aiAuthenticated() ? ' · feloldva' : ' · jelszó szükséges')
      : '');

    const needsLogin = !!c.authRequired && !aiAuthenticated();
    ui.settingsForm.hidden = !needsLogin;
    ui.settingsActions.hidden = !c.authRequired || needsLogin;
    const models = [];
    if (c.parserModel) models.push('parser: ' + c.parserModel);
    if (c.selectModel) models.push('választás: ' + c.selectModel);
    ui.note.textContent = (models.length ? models.join(' · ') + '. ' : '') +
      'Az AI jelszó nem kerül a böngésző tárolójába.';
  }

  async function aiRefreshSession() {
    const c = aiCfg();
    if (!c.authRequired) return;
    try {
      const data = await aiFetchJson(c.sessionEndpoint || '/api/ai/session', { method: 'GET' });
      c.authenticated = !!data.authenticated;
      aiSyncAuthUi();
      if (c.authenticated) {
        root.ZiPMEALAI?.resetFailures?.();
        if (typeof maybeParseMonthsWithAI === 'function' && state.months) {
          maybeParseMonthsWithAI(Object.keys(state.months)).catch(() => {});
        }
      }
    } catch (_) {
      c.authenticated = false;
      aiSyncAuthUi();
    }
  }

  async function aiUnlock(password, errorEl) {
    aiSetError(errorEl, '');
    const value = String(password || '');
    if (!value) {
      aiSetError(errorEl, 'Add meg az AI jelszót.');
      return false;
    }
    try {
      await aiFetchJson(aiCfg().sessionEndpoint || '/api/ai/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: value }),
      });
      aiCfg().authenticated = true;
      if (ui.settingsPassword) ui.settingsPassword.value = '';
      if (ui.modalPassword) ui.modalPassword.value = '';
      aiSyncAuthUi();
      if (aiState.modalOpen) aiShowPanel('request');
      root.ZiPMEALAI?.resetFailures?.();
      if (typeof maybeParseMonthsWithAI === 'function' && state.months) {
        maybeParseMonthsWithAI(Object.keys(state.months)).catch(() => {});
      }
      return true;
    } catch (err) {
      aiSetError(errorEl, aiErrorText(err));
      return false;
    }
  }

  async function aiLock() {
    aiSetSettingsError('');
    try {
      await aiFetchJson(aiCfg().sessionEndpoint || '/api/ai/session', { method: 'DELETE' });
    } catch (_) { /* a helyi állapotot akkor is lezárjuk */ }
    aiCfg().authenticated = false;
    aiSyncAuthUi();
    if (aiState.modalOpen) aiShowPanel('auth');
  }

  function aiBuildSettings() {
    const menu = document.getElementById('settings-menu');
    if (!menu || menu.querySelector('[data-ai-settings]')) return;
    const section = document.createElement('section');
    section.className = 'settings-group ai-settings';
    section.setAttribute('data-ai-settings', '');
    section.hidden = true;
    section.innerHTML = `
      <div class="settings-group-title">AI</div>
      <div class="ai-status" data-ai-status></div>
      <form class="ai-auth-form" data-ai-settings-form>
        <input type="text" name="ai-user" autocomplete="username" value="ai-access" hidden>
        <label class="ai-field-label" for="ai-settings-password">AI hozzáférési jelszó</label>
        <input id="ai-settings-password" class="ai-input" data-ai-settings-password
               type="password" autocomplete="current-password" maxlength="256">
        <button class="btn small" type="submit">Feloldás</button>
      </form>
      <div class="ai-auth-actions" data-ai-settings-actions hidden>
        <button class="btn ghost small" type="button" data-ai-lock>AI kizárása</button>
      </div>
      <p class="settings-note" data-ai-note></p>
      <p class="ai-error" data-ai-settings-error hidden></p>`;
    menu.appendChild(section);

    ui.settings = section;
    ui.status = section.querySelector('[data-ai-status]');
    ui.note = section.querySelector('[data-ai-note]');
    ui.settingsForm = section.querySelector('[data-ai-settings-form]');
    ui.settingsPassword = section.querySelector('[data-ai-settings-password]');
    ui.settingsActions = section.querySelector('[data-ai-settings-actions]');
    ui.settingsError = section.querySelector('[data-ai-settings-error]');

    ui.settingsForm.addEventListener('submit', (e) => {
      e.preventDefault();
      aiUnlock(ui.settingsPassword.value, ui.settingsError);
    });
    ui.settingsActions.querySelector('[data-ai-lock]').addEventListener('click', aiLock);
  }

  function aiBuildTopbar() {
    if (ui.aiBtn) return;
    const search = document.getElementById('search-mode-btn');
    if (!search) return;
    const btn = document.createElement('button');
    btn.id = 'ai-select-btn';
    btn.className = 'btn ghost small icon-only';
    btn.type = 'button';
    btn.hidden = true;
    btn.setAttribute('aria-label', 'AI ételválasztás');
    btn.setAttribute('title', 'AI ételválasztás');
    btn.innerHTML = '<svg class="btn-icon" viewBox="0 0 24 24" aria-hidden="true">' +
      '<path d="M12 3l1.7 5.3L19 10l-5.3 1.7L12 17l-1.7-5.3L5 10l5.3-1.7z"/>' +
      '<path d="M19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z"/></svg>';
    btn.addEventListener('click', aiOpenDialog);
    search.after(btn);
    ui.aiBtn = btn;
  }

  function aiBuildDialog() {
    if (ui.modal) return;
    const modal = document.createElement('div');
    modal.className = 'ai-modal';
    modal.hidden = true;
    modal.innerHTML = `
      <div class="ai-modal-backdrop" data-ai-close></div>
      <div class="ai-modal-card" role="dialog" aria-modal="true" aria-labelledby="ai-modal-title">
        <header class="ai-modal-head">
          <h2 id="ai-modal-title">AI ételválasztás</h2>
          <button class="btn ghost small icon-only" type="button" data-ai-close
                  aria-label="Bezárás" title="Bezárás">×</button>
        </header>
        <div class="ai-modal-body">
          <section class="ai-panel" data-ai-panel="auth" hidden>
            <p class="ai-copy">Az AI használatához add meg a szerveren beállított AI hozzáférési jelszót.</p>
            <form class="ai-auth-form" data-ai-modal-form>
              <input type="text" name="ai-user" autocomplete="username" value="ai-access" hidden>
              <label class="ai-field-label" for="ai-modal-password">AI hozzáférési jelszó</label>
              <input id="ai-modal-password" class="ai-input" data-ai-modal-password
                     type="password" autocomplete="current-password" maxlength="256">
              <button class="btn small" type="submit">Feloldás</button>
            </form>
            <p class="ai-error" data-ai-modal-error hidden></p>
          </section>
          <section class="ai-panel" data-ai-panel="request" hidden>
            <p class="ai-copy">Az AI csak az étlapokat és a kiválasztott előzményeket látja. A neved, a kártyaszámod és az iskola adatai nem mennek ki.</p>
            <label class="ai-field-label" for="ai-prompt">Milyen szempont szerint válasszon? (nem kötelező)</label>
            <textarea id="ai-prompt" class="ai-input ai-textarea" data-ai-prompt
                      maxlength="500" rows="3"
                      placeholder="Például: ne legyen csípős, legyen több zöldség"></textarea>
            <div class="ai-actions">
              <button class="btn small" type="button" data-ai-generate>Javaslat kérése</button>
            </div>
            <p class="ai-error" data-ai-request-error hidden></p>
          </section>
          <section class="ai-panel" data-ai-panel="result" hidden>
            <p class="ai-copy">Kattints arra a menüre, amelyiket kéred; az AI választása előre ki van jelölve. A kijelölés ismételt kattintással törölhető, így kihagyhatod a napot. Csak a kijelölt napok kerülnek kiválasztásra.</p>
            <div class="ai-results" data-ai-results></div>
            <div class="ai-actions">
              <button class="btn ghost small" type="button" data-ai-back>Vissza</button>
              <button class="btn small" type="button" data-ai-apply>Kiválasztom</button>
            </div>
            <p class="ai-error" data-ai-apply-error hidden></p>
          </section>
        </div>
      </div>`;
    document.body.appendChild(modal);

    ui.modal = modal;
    ui.panels = Array.from(modal.querySelectorAll('[data-ai-panel]'));
    ui.modalForm = modal.querySelector('[data-ai-modal-form]');
    ui.modalPassword = modal.querySelector('[data-ai-modal-password]');
    ui.modalError = modal.querySelector('[data-ai-modal-error]');
    ui.prompt = modal.querySelector('[data-ai-prompt]');
    ui.results = modal.querySelector('[data-ai-results]');
    ui.requestError = modal.querySelector('[data-ai-request-error]');
    ui.applyError = modal.querySelector('[data-ai-apply-error]');
    ui.generateBtn = modal.querySelector('[data-ai-generate]');
    ui.applyBtn = modal.querySelector('[data-ai-apply]');

    modal.querySelectorAll('[data-ai-close]').forEach((el) => {
      el.addEventListener('click', aiCloseDialog);
    });
    ui.modalForm.addEventListener('submit', (e) => {
      e.preventDefault();
      aiUnlock(ui.modalPassword.value, ui.modalError);
    });
    ui.generateBtn.addEventListener('click', aiRequest);
    ui.applyBtn.addEventListener('click', aiApply);
    ui.results.addEventListener('click', aiChoiceClick);
    modal.querySelector('[data-ai-back]').addEventListener('click', () => aiShowPanel('request'));
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && aiState.modalOpen) aiCloseDialog();
    });
  }

  function aiShowPanel(name) {
    if (!ui.modal) return;
    ui.panels.forEach((panel) => {
      panel.hidden = panel.dataset.aiPanel !== name;
    });
    aiSetModalError('');
    aiSetRequestError('');
    aiSetApplyError('');
    if (name === 'auth') {
      aiSetRequestError('');
      ui.modalPassword?.focus();
    } else if (name === 'request') {
      ui.prompt?.focus();
    }
  }

  function aiOpenDialog() {
    if (!aiEnabled()) return;
    aiBuildDialog();
    aiState.modalOpen = true;
    ui.modal.hidden = false;
    document.body.classList.add('ai-modal-open');
    aiShowPanel(aiAuthenticated() ? (aiState.results.length ? 'result' : 'request') : 'auth');
  }

  function aiCloseDialog() {
    if (!ui.modal) return;
    aiState.modalOpen = false;
    ui.modal.hidden = true;
    document.body.classList.remove('ai-modal-open');
  }

  function aiCandidateKey(candidate) {
    return candidate.date + '|' + candidate.group + '|' + candidate.letter;
  }

  async function aiBuildContext() {
    const today = todayIso();
    const selectDays = Math.max(1, Number(aiCfg().selectDays) || 62);
    const historyStart = aiDateAdd(today, -90);
    const candidateEnd = aiDateAdd(today, selectDays);
    const keys = aiMonthKeys(historyStart, candidateEnd);
    const payloads = [];
    for (const key of keys) {
      try {
        payloads.push(await ensureMonthPayload(key));
      } catch (_) {
        const cached = cachedPayloadForMonth(key);
        if (cached) payloads.push(cached);
      }
    }
    if (!payloads.length) throw new Error('Nem sikerült betölteni az étlapokat.');
    const data = mergeWeekData(payloads);

    const history = [];
    const seenHistory = new Set();
    for (const order of data.orders || []) {
      const iso = dayIso(order.orderDate || order.menuMeal?.mealDate);
      if (!iso || iso < historyStart || iso > today) continue;
      if (!order.menuMeal?.chosen) continue;
      const mealName = String(order.menuMeal?.mealName || '').replace(/\s+/g, ' ').trim();
      if (!mealName) continue;
      const group = mealGroupOf(order.menuMeal?.mealType, data);
      const key = iso + '|' + group;
      if (seenHistory.has(key)) continue;
      seenHistory.add(key);
      history.push({ date: iso, group, mealName: mealName.slice(0, 300) });
    }
    history.sort((a, b) => a.date.localeCompare(b.date));

    const candidates = [];
    const seenCandidates = new Set();
    let dayCount = 0;
    for (let d = new Date(today + 'T12:00:00'); localIso(d) <= candidateEnd; d.setDate(d.getDate() + 1)) {
      if (dayCount >= selectDays) break;
      const iso = localIso(d);
      const day = dayInfo(iso.replace(/-/g, ''), data);
      const groups = day.groups || [];
      const lunch = groups.find((g) => g.key === 'lunch');
      let usable = lunch ? [lunch] : groups.filter((g) => g.key === 'breakfast' || g.key === 'dinner');
      usable = usable.filter((g) => {
        if (!g.order || g.order.cancelDate || g.order.menuMeal?.chosen) return false;
        if (g.order.consumedDate) return false;
        if (isDeadlinePassed(g.order.selectMenuDeadline)) return false;
        if (g.key !== 'lunch' && (g.menus || []).length < 2) return false;
        return true;
      });
      if (!usable.length) continue;
      let added = false;
      for (const group of usable) {
        for (const meal of group.menus || []) {
          const letter = mealVariant(meal.mealType, data) || 'A';
          const candidate = {
            date: iso,
            group: group.key,
            letter,
            mealName: String(meal.mealName || '').trim().slice(0, 300),
            energy: meal.energy == null ? '' : String(meal.energy),
            allergenes: meal.allergenes == null ? '' : String(meal.allergenes),
            label: mealDisplayType(group.key, meal.mealType, data),
            day,
            groupRef: group,
          };
          if (!candidate.mealName) continue;
          const key = aiCandidateKey(candidate);
          if (seenCandidates.has(key)) continue;
          seenCandidates.add(key);
          candidates.push(candidate);
          added = true;
        }
      }
      if (added) dayCount += 1;
    }
    return { history, candidates };
  }

  function aiPublicCandidate(candidate) {
    return {
      date: candidate.date,
      group: candidate.group,
      letter: candidate.letter,
      mealName: candidate.mealName,
      energy: candidate.energy,
      allergenes: candidate.allergenes,
    };
  }

  async function aiRequest() {
    if (aiState.busy) return;
    if (!aiAuthenticated()) {
      aiShowPanel('auth');
      return;
    }
    if (state.offline || !root.navigator.onLine) {
      aiSetRequestError('Offline módban az AI nem érhető el.');
      return;
    }
    aiSetRequestError('');
    aiSetApplyError('');
    aiState.busy = true;
    ui.generateBtn.disabled = true;
    ui.generateBtn.textContent = 'Előkészítés…';
    try {
      const context = await aiBuildContext();
      if (!context.candidates.length) {
        throw new Error('Nincs olyan nap, amelyre AI-val választható menü lenne.');
      }
      ui.generateBtn.textContent = 'AI gondolkodik…';
      const data = await aiFetchJson(aiCfg().selectEndpoint || '/api/ai/select', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          history: context.history,
          candidates: context.candidates.map(aiPublicCandidate),
          prompt: ui.prompt.value.trim(),
        }),
      });
      aiState.candidates = context.candidates;
      aiState.results = Array.isArray(data.days) ? data.days : [];
      aiRenderResults();
      aiShowPanel('result');
    } catch (err) {
      aiSetRequestError(aiErrorText(err));
      if (err && err.status === 401) aiShowPanel('auth');
    } finally {
      aiState.busy = false;
      ui.generateBtn.disabled = false;
      ui.generateBtn.textContent = 'Javaslat kérése';
    }
  }

  function aiChoiceClick(e) {
    const btn = e.target.closest('[data-ai-choice]');
    if (!btn || !ui.results.contains(btn)) return;
    const row = btn.closest('[data-ai-row]');
    if (!row) return;
    const letter = btn.dataset.aiChoice || '';
    const next = row.dataset.selected === letter ? '' : letter;
    row.dataset.selected = next;
    row.querySelectorAll('[data-ai-choice]').forEach((choice) => {
      const selected = choice.dataset.aiChoice === next;
      choice.classList.toggle('selected', selected);
      choice.setAttribute('aria-pressed', selected ? 'true' : 'false');
    });
    aiSetApplyError('');
  }

  function aiRenderResults() {
    ui.results.innerHTML = '';
    if (!aiState.candidates.length) {
      const empty = document.createElement('p');
      empty.className = 'ai-copy';
      empty.textContent = 'Nincs választható menü.';
      ui.results.appendChild(empty);
      ui.applyBtn.disabled = true;
      return;
    }
    const resultsByDate = new Map(aiState.results.map((day) => [day.date, day]));
    const byDate = new Map();
    for (const candidate of aiState.candidates) {
      if (!byDate.has(candidate.date)) byDate.set(candidate.date, []);
      byDate.get(candidate.date).push(candidate);
    }

    for (const [date, candidates] of byDate) {
      const rec = resultsByDate.get(date);
      const selectedLetter = rec ? rec.letter : '';
      const row = document.createElement('div');
      row.className = 'ai-result-row';
      row.dataset.aiRow = '';
      row.dataset.date = date;
      row.dataset.group = candidates[0].group;
      row.dataset.selected = selectedLetter;

      const head = document.createElement('div');
      head.className = 'ai-result-head';
      const dateEl = document.createElement('span');
      dateEl.className = 'ai-result-date';
      dateEl.textContent = aiDateLabel(date);
      const groupEl = document.createElement('span');
      groupEl.className = 'ai-result-group';
      groupEl.textContent = aiGroupLabel(candidates[0].group);
      head.append(dateEl, groupEl);

      const choices = document.createElement('div');
      choices.className = 'ai-result-choices';
      for (const candidate of candidates) {
        const selected = candidate.letter === selectedLetter;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'meal-choice ai-result-choice' + (selected ? ' selected' : '');
        btn.dataset.aiChoice = candidate.letter;
        btn.setAttribute('aria-pressed', selected ? 'true' : 'false');
        btn.setAttribute('aria-label', candidate.label + ': ' + candidate.mealName);

        const tag = document.createElement('span');
        tag.className = 'meal-tag meal-tag-' + candidate.group;
        tag.textContent = candidate.letter || candidate.label;
        const name = document.createElement('div');
        name.className = 'meal-name';
        name.textContent = candidate.mealName;
        btn.append(tag, name);

        if (candidate.energy) {
          const meta = document.createElement('div');
          meta.className = 'meal-meta';
          meta.textContent = candidate.energy + ' kcal';
          btn.appendChild(meta);
        }
        choices.appendChild(btn);
      }

      row.append(head, choices);
      ui.results.appendChild(row);
    }

    ui.applyBtn.disabled = !aiState.results.length;
  }

  async function aiApply() {
    if (aiState.busy || state.busy) return;
    const rows = Array.from(ui.results.querySelectorAll('[data-ai-row]'));
    const picks = [];
    for (const row of rows) {
      const letter = row.dataset.selected || '';
      if (!letter) continue;
      const candidate = aiState.candidates.find((c) =>
        c.date === row.dataset.date && c.group === row.dataset.group && c.letter === letter);
      if (candidate) picks.push(candidate);
    }
    if (!picks.length) {
      aiSetApplyError('Válassz ki legalább egy napot.');
      return;
    }
    aiSetApplyError('');
    aiCloseDialog();
    aiState.busy = true;
    state.busy = true;
    renderDays();
    try {
      for (const candidate of picks) {
        await chooseMeal(candidate.day, candidate.groupRef, candidate.letter);
      }
      await loadWeek(state.weekOffset, true);
      aiState.results = [];
      aiState.candidates = [];
      setStatus('AI javaslatok kiválasztva.');
    } catch (err) {
      setStatus('Hiba: ' + aiErrorText(err));
    } finally {
      aiState.busy = false;
      state.busy = false;
      renderDays();
    }
  }

  function aiInit() {
    if (!aiEnabled()) return;
    aiBuildSettings();
    aiBuildTopbar();
    aiBuildDialog();
    aiSyncAuthUi();
    if (aiCfg().authRequired) aiRefreshSession();
  }

  root.ZiPMEALSelect = {
    open: aiOpenDialog,
    lock: aiLock,
    _debug: { aiBuildContext, aiPublicCandidate },
  };

  aiInit();
})(typeof globalThis !== 'undefined' ? globalThis : this);
