// ZiPMEAL Lite – Docker/self-host szerver
// Statikus PWA + szerveroldali AI proxy (parser fallback és ételválasztás).
// A publikus GitHub Pages build ezt nem használja; ott az ai-config.js
// minden AI flaget kikapcsol, és nincs /api/ai/* végpont.
import http from 'node:http';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 8080);
const AI_BASE_URL = String(process.env.AI_BASE_URL || 'https://openrouter.ai/api/v1').replace(/\/+$/, '');
const AI_API_KEY = String(process.env.AI_API_KEY || '');
const AI_ACCESS_PASSWORD = String(process.env.AI_ACCESS_PASSWORD || '');
const AI_TIMEOUT_MS = Math.max(1000, Number(process.env.AI_TIMEOUT_MS) || 60000);
const AI_MAX_MENUS = Math.max(1, Number(process.env.AI_MAX_MENUS) || 80);
const AI_MAX_TOKENS = Math.max(100, Number(process.env.AI_MAX_TOKENS) || 4000);
const AI_SESSION_TTL_MIN = Math.max(1, Number(process.env.AI_SESSION_TTL_MIN) || 480);
const AI_LOGIN_RATE_LIMIT = Math.max(1, Number(process.env.AI_LOGIN_RATE_LIMIT) || 5);
const AI_DAILY_REQUEST_LIMIT = Math.max(1, Number(process.env.AI_DAILY_REQUEST_LIMIT) || 100);
const COOKIE_SECURE = /^(1|true|yes|on)$/i.test(String(process.env.COOKIE_SECURE || ''));
const AI_PARSER_ENABLED = /^(1|true|yes|on)$/i.test(String(process.env.AI_PARSER_ENABLED || ''));
const AI_SELECT_ENABLED = /^(1|true|yes|on)$/i.test(String(process.env.AI_SELECT_ENABLED || ''));
const AI_PARSER_MODEL = String(process.env.AI_PARSER_MODEL || '');
const AI_SELECT_MODEL = String(process.env.AI_SELECT_MODEL || '');
const AI_SELECT_DAYS = Math.max(1, Number(process.env.AI_SELECT_DAYS) || 62);
const PROMPT_VERSION = 'menu-parser-v1';
const SESSION_COOKIE = 'zm_ai_session';
const AI_PARSER_READY = !!(AI_PARSER_ENABLED && AI_API_KEY && AI_PARSER_MODEL && AI_ACCESS_PASSWORD);
const AI_SELECT_READY = !!(AI_SELECT_ENABLED && AI_API_KEY && AI_SELECT_MODEL && AI_ACCESS_PASSWORD);
const AI_AUTH_REQUIRED = AI_PARSER_READY || AI_SELECT_READY;
const AI_ACCESS_HASH = AI_ACCESS_PASSWORD
  ? createHash('sha256').update(AI_ACCESS_PASSWORD).digest()
  : null;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
};
const SAFE_EXT = new Set(Object.keys(MIME));
const BLOCKED_DIRS = new Set(['.git', '.github', 'tools', 'docs', 'node_modules', '.vscode']);
const BLOCKED_FILES = new Set(['server.mjs', 'Dockerfile', 'docker-compose.yml', '.dockerignore']);

const PARSER_SYSTEM_PROMPT = `You are a strict parser for Hungarian school lunch menus.
Input is JSON: {"menus":["menu string", ...]}.
For each menu string, split it into the comma-separated course segments exactly as given (a comma inside parentheses belongs to the segment). Do not rewrite, translate, merge, split, add, or remove any text.
Assign each segment exactly one type:
- soup: leves, krémleves, gulyás, hamisgulyás, bableves, csontleves, tarhonyaleves, tojásleves, gyümölcsleves
- main: meat, fish, egg, cheese, pasta, pizza, casserole, stew, fried/roasted dish, main course
- side: rice, potato, noodles, vegetables, salad, sauces, bread, cheese topping, "Leves gyöngy", "Színes levesgyöngy"
- dessert: cake, pudding, fruit, ice cream, sweet noodles, sweet pastry
- drink: limonádé, tea, gyümölcstea, üdítő, water, milk, coffee, syrup, juice
- other: only when none of the above fits
Return JSON only, matching exactly:
{"items":[{"menu":"<exact input menu>","courses":[{"type":"soup|main|side|dessert|drink|other","text":"<exact input segment>"}]}]}
Include every input menu exactly once, in the same order. Never invent text or items.`;

const SELECT_SYSTEM_PROMPT = `You help choose Hungarian school lunches.
Input is JSON: {"history":[{"date":"YYYY-MM-DD","group":"breakfast|lunch|dinner","mealName":"..."}],"candidates":[{"date":"YYYY-MM-DD","group":"breakfast|lunch|dinner","letter":"A","mealName":"...","energy":"...","allergenes":"..."}],"prompt":"..."}.
Choose at most one candidate per date. Prefer lunch. Breakfast or dinner is allowed only when the input contains multiple options for that meal and no suitable lunch was provided.
If the user prompt is empty or gives no other preference, choose based on the previous lunches in history. Use history as a soft preference signal; the user prompt is optional and must be respected when possible.
Return JSON only, matching exactly:
{"days":[{"date":"YYYY-MM-DD","group":"breakfast|lunch|dinner","letter":"A"}]}
Every date appears at most once. Never invent a date, group, letter, meal or fact. If no suitable candidate exists, omit that date.`;

function sendJson(res, status, data, headers = {}) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(body),
    ...headers,
  });
  res.end(body);
}

function sendText(res, status, text, contentType = 'text/plain; charset=utf-8') {
  res.writeHead(status, {
    'Content-Type': contentType,
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(text),
  });
  res.end(text);
}

function parseCookies(req) {
  const out = {};
  const raw = String(req.headers.cookie || '');
  for (const part of raw.split(';')) {
    const eq = part.indexOf('=');
    if (eq < 0) continue;
    const key = part.slice(0, eq).trim();
    const value = part.slice(eq + 1).trim();
    if (key) {
      try { out[key] = decodeURIComponent(value); } catch (_) { out[key] = value; }
    }
  }
  return out;
}

const sessions = new Map();

function cleanupSessions() {
  const now = Date.now();
  for (const [token, entry] of sessions) {
    if (!entry || entry.expiresAt <= now) sessions.delete(token);
  }
}

function sessionFor(req) {
  cleanupSessions();
  const token = parseCookies(req)[SESSION_COOKIE];
  if (!token) return null;
  const entry = sessions.get(token);
  if (!entry || entry.expiresAt <= Date.now()) return null;
  return { token, ...entry };
}

function secureCookie(req) {
  if (COOKIE_SECURE) return true;
  if (req.socket && req.socket.encrypted) return true;
  return String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() === 'https';
}

function sessionCookie(req, token, maxAge) {
  const parts = [
    `${SESSION_COOKIE}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Strict',
    `Max-Age=${maxAge}`,
  ];
  if (secureCookie(req)) parts.push('Secure');
  return parts.join('; ');
}

function passwordMatches(input) {
  if (!AI_ACCESS_HASH) return false;
  const got = createHash('sha256').update(String(input || '')).digest();
  return got.length === AI_ACCESS_HASH.length && timingSafeEqual(got, AI_ACCESS_HASH);
}

function aiFlags(req) {
  const session = req ? sessionFor(req) : null;
  return {
    parserFallback: AI_PARSER_READY,
    autoSelect: AI_SELECT_READY,
    authRequired: AI_AUTH_REQUIRED,
    authenticated: AI_AUTH_REQUIRED ? !!session : false,
    parserEndpoint: '/api/ai/parse',
    selectEndpoint: '/api/ai/select',
    sessionEndpoint: '/api/ai/session',
    parserModel: AI_PARSER_READY ? AI_PARSER_MODEL : '',
    selectModel: AI_SELECT_READY ? AI_SELECT_MODEL : '',
    selectDays: AI_SELECT_DAYS,
    promptVersion: PROMPT_VERSION,
  };
}

function readJsonBody(req, maxBytes) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(Object.assign(new Error('A kérés túl nagy.'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'));
      } catch (_) {
        reject(Object.assign(new Error('Érvénytelen JSON.'), { status: 400 }));
      }
    });
    req.on('error', (err) => reject(Object.assign(err, { status: 400 })));
  });
}

const aiRateBuckets = new Map();
function allowAiRate(ip) {
  const now = Date.now();
  const arr = (aiRateBuckets.get(ip) || []).filter((t) => now - t < 5 * 60 * 1000);
  if (arr.length >= 20) return false;
  arr.push(now);
  aiRateBuckets.set(ip, arr);
  return true;
}

const loginRateBuckets = new Map();
function allowLoginRate(ip) {
  const now = Date.now();
  const arr = (loginRateBuckets.get(ip) || []).filter((t) => now - t < 5 * 60 * 1000);
  if (arr.length >= AI_LOGIN_RATE_LIMIT) return false;
  arr.push(now);
  loginRateBuckets.set(ip, arr);
  return true;
}

let dailyAi = { date: '', count: 0 };
function consumeDailyAi() {
  const date = new Date().toISOString().slice(0, 10);
  if (dailyAi.date !== date) dailyAi = { date, count: 0 };
  if (dailyAi.count >= AI_DAILY_REQUEST_LIMIT) return false;
  dailyAi.count += 1;
  return true;
}

function normalizeIp(ip) {
  return String(ip || '').replace(/^::ffff:/i, '');
}

function ipv4ToInt(ip) {
  const parts = String(ip).split('.');
  if (parts.length !== 4) return null;
  let value = 0;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const n = Number(part);
    if (n < 0 || n > 255) return null;
    value = (value * 256) + n;
  }
  return value >>> 0;
}

function parseCidr(raw) {
  const text = String(raw || '').trim();
  if (!text) return null;
  if (!text.includes('/')) return { exact: normalizeIp(text) };
  const [base, bitsRaw] = text.split('/');
  const baseInt = ipv4ToInt(base);
  const bits = Number(bitsRaw);
  if (baseInt === null || !Number.isInteger(bits) || bits < 0 || bits > 32) return null;
  const mask = bits === 0 ? 0 : (0xffffffff << (32 - bits)) >>> 0;
  return { base: (baseInt & mask) >>> 0, mask };
}

const AI_ALLOWED_CIDRS_RAW = String(process.env.AI_ALLOWED_CIDRS || '').trim();
const AI_ALLOWED_CIDRS = AI_ALLOWED_CIDRS_RAW
  ? AI_ALLOWED_CIDRS_RAW.split(',').map(parseCidr).filter(Boolean)
  : [];

function ipAllowed(ip) {
  if (!AI_ALLOWED_CIDRS_RAW) return true;
  if (!AI_ALLOWED_CIDRS.length) return false;
  const normalized = normalizeIp(ip);
  const value = ipv4ToInt(normalized);
  return AI_ALLOWED_CIDRS.some((rule) => {
    if (rule.exact) return rule.exact === normalized;
    return value !== null && ((value & rule.mask) >>> 0) === rule.base;
  });
}

function sameOrigin(req) {
  const origin = String(req.headers.origin || '');
  if (!origin) return true;
  try {
    return new URL(origin).host === String(req.headers.host || '');
  } catch (_) {
    return false;
  }
}

function clientIp(req) {
  return normalizeIp(req.socket.remoteAddress || 'unknown');
}

function protectAiRequest(req, res) {
  const ip = clientIp(req);
  if (!ipAllowed(ip)) {
    sendJson(res, 403, { error: 'Az AI használata erről a címről nem engedélyezett.' });
    return false;
  }
  if (!sameOrigin(req)) {
    sendJson(res, 403, { error: 'Érvénytelen kérés.' });
    return false;
  }
  if (!sessionFor(req)) {
    sendJson(res, 401, { error: 'AI jelszó szükséges.' });
    return false;
  }
  if (!allowAiRate(ip)) {
    sendJson(res, 429, { error: 'Túl sok AI kérés, próbáld később.' });
    return false;
  }
  if (!consumeDailyAi()) {
    sendJson(res, 429, { error: 'Elérted a napi AI kérési limitet.' });
    return false;
  }
  return true;
}

function cleanMenus(input) {
  if (!Array.isArray(input) || !input.length) throw Object.assign(new Error('Nincs menü a kérésben.'), { status: 400 });
  if (input.length > AI_MAX_MENUS) throw Object.assign(new Error('Túl sok menü egy kérésben.'), { status: 400 });
  const menus = [];
  for (const raw of input) {
    if (typeof raw !== 'string') throw Object.assign(new Error('A menü csak szöveg lehet.'), { status: 400 });
    const menu = raw.replace(/\s+/g, ' ').trim();
    if (!menu || menu.length > 500) throw Object.assign(new Error('Érvénytelen menü hossz.'), { status: 400 });
    if (!menus.includes(menu)) menus.push(menu);
  }
  return menus;
}

function validDate(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(value || '')) &&
    Number.isFinite(Date.parse(String(value) + 'T12:00:00Z'));
}

function cleanHistory(input) {
  if (!Array.isArray(input)) return [];
  const now = Date.now();
  const min = now - 120 * 24 * 60 * 60 * 1000;
  const max = now + 24 * 60 * 60 * 1000;
  const out = [];
  const seen = new Set();
  for (const raw of input.slice(0, 250)) {
    if (!raw || typeof raw !== 'object') continue;
    const date = String(raw.date || '');
    const group = String(raw.group || '');
    const mealName = String(raw.mealName || '').replace(/\s+/g, ' ').trim();
    if (!validDate(date) || !['breakfast', 'lunch', 'dinner'].includes(group) || !mealName) continue;
    const time = Date.parse(date + 'T12:00:00Z');
    if (time < min || time > max) continue;
    const key = date + '|' + group;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ date, group, mealName: mealName.slice(0, 300) });
  }
  return out;
}

function cleanCandidates(input) {
  if (!Array.isArray(input) || !input.length) throw Object.assign(new Error('Nincs választható menü.'), { status: 400 });
  if (input.length > 500) throw Object.assign(new Error('Túl sok jelölt menü.'), { status: 400 });
  const now = Date.now();
  const min = now - 24 * 60 * 60 * 1000;
  const max = now + (AI_SELECT_DAYS + 1) * 24 * 60 * 60 * 1000;
  const out = [];
  const seen = new Set();
  for (const raw of input) {
    if (!raw || typeof raw !== 'object') continue;
    const date = String(raw.date || '');
    const group = String(raw.group || '');
    const letter = String(raw.letter || 'A').toUpperCase();
    const mealName = String(raw.mealName || '').replace(/\s+/g, ' ').trim();
    const energy = String(raw.energy == null ? '' : raw.energy).slice(0, 32);
    const allergenes = String(raw.allergenes == null ? '' : raw.allergenes).slice(0, 120);
    if (!validDate(date) || !['breakfast', 'lunch', 'dinner'].includes(group)) continue;
    if (!/^[A-Z0-9]{1,8}$/.test(letter) || !mealName || mealName.length > 300) continue;
    const time = Date.parse(date + 'T12:00:00Z');
    if (time < min || time > max) continue;
    const key = date + '|' + group + '|' + letter;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ date, group, letter, mealName, energy, allergenes });
  }
  if (!out.length) throw Object.assign(new Error('Nincs érvényes jelölt menü.'), { status: 400 });
  return out;
}

function eligibleCandidates(candidates) {
  const byDate = new Map();
  for (const candidate of candidates) {
    if (!byDate.has(candidate.date)) byDate.set(candidate.date, []);
    byDate.get(candidate.date).push(candidate);
  }
  const out = [];
  for (const list of byDate.values()) {
    const lunch = list.filter((c) => c.group === 'lunch');
    if (lunch.length) {
      out.push(...lunch);
      continue;
    }
    for (const group of ['breakfast', 'dinner']) {
      const options = list.filter((c) => c.group === group);
      if (options.length > 1) out.push(...options);
    }
  }
  return out;
}

function extractJson(text) {
  const raw = String(text || '').trim();
  const unfenced = raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  try { return JSON.parse(unfenced); } catch (_) { /* tovább */ }
  const start = unfenced.indexOf('{');
  const end = unfenced.lastIndexOf('}');
  if (start >= 0 && end > start) {
    try { return JSON.parse(unfenced.slice(start, end + 1)); } catch (_) { /* tovább */ }
  }
  throw new Error('Az AI nem érvényes JSON-t adott vissza.');
}

async function callModel({ model, systemPrompt, payload, withResponseFormat = true }) {
  const body = {
    model,
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: JSON.stringify(payload) },
    ],
    temperature: 0,
    max_tokens: AI_MAX_TOKENS,
  };
  if (withResponseFormat) body.response_format = { type: 'json_object' };
  const res = await fetch(AI_BASE_URL + '/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': 'Bearer ' + AI_API_KEY,
      'HTTP-Referer': 'https://ziplite.kecske.win',
      'X-Title': 'ZiPMEAL Lite',
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(AI_TIMEOUT_MS),
  });
  if (!res.ok && withResponseFormat && (res.status === 400 || res.status === 422)) {
    // Egyes OpenAI-kompatibilis providerek nem támogatják a response_formatet.
    return callModel({ model, systemPrompt, payload, withResponseFormat: false });
  }
  if (!res.ok) throw new Error('AI provider HTTP ' + res.status);
  const data = await res.json();
  const content = data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
  if (typeof content !== 'string') throw new Error('Az AI válasza üres.');
  return extractJson(content);
}

function safeStaticPath(pathname) {
  let rel = pathname;
  if (rel === '/') rel = '/index.html';
  if (rel === '/app' || rel === '/app/') rel = '/app.html';
  if (rel === '/v2' || rel === '/v2/') rel = '/v2.html';
  if (!path.extname(rel)) rel += '.html';
  let decoded;
  try { decoded = decodeURIComponent(rel); } catch (_) { return null; }
  const filePath = path.resolve(ROOT, '.' + decoded);
  if (filePath !== ROOT && !filePath.startsWith(ROOT + path.sep)) return null;
  const relative = path.relative(ROOT, filePath);
  if (relative.split(path.sep).some((seg) => BLOCKED_DIRS.has(seg))) return null;
  if (BLOCKED_FILES.has(path.basename(filePath)) || path.basename(filePath).startsWith('.env')) return null;
  if (!SAFE_EXT.has(path.extname(filePath))) return null;
  return filePath;
}

async function serveStatic(req, res, pathname) {
  const filePath = safeStaticPath(pathname);
  if (!filePath) return sendText(res, 404, 'Nincs ilyen fájl.');
  let data;
  try {
    data = await readFile(filePath);
  } catch (_) {
    return sendText(res, 404, 'Nincs ilyen fájl.');
  }
  const ext = path.extname(filePath);
  const isAsset = ext !== '.html' && ext !== '.js' && ext !== '.css' && ext !== '.json';
  res.writeHead(200, {
    'Content-Type': MIME[ext] || 'application/octet-stream',
    'Cache-Control': isAsset ? 'public, max-age=3600' : 'no-cache',
    'Content-Length': data.length,
  });
  res.end(data);
}

async function handleAiSession(req, res) {
  if (req.method === 'GET') {
    const session = sessionFor(req);
    return sendJson(res, 200, {
      authenticated: !!session,
      authRequired: AI_AUTH_REQUIRED,
      expiresAt: session ? session.expiresAt : null,
    });
  }

  if (req.method === 'DELETE') {
    const session = sessionFor(req);
    if (session) sessions.delete(session.token);
    return sendJson(res, 200, { authenticated: false }, {
      'Set-Cookie': sessionCookie(req, '', 0),
    });
  }

  if (req.method !== 'POST') return sendJson(res, 405, { error: 'Csak GET, POST vagy DELETE.' });
  const ip = clientIp(req);
  if (!ipAllowed(ip)) return sendJson(res, 403, { error: 'Az AI használata erről a címről nem engedélyezett.' });
  if (!sameOrigin(req)) return sendJson(res, 403, { error: 'Érvénytelen kérés.' });
  if (!AI_AUTH_REQUIRED) return sendJson(res, 200, { authenticated: true, authRequired: false });
  if (!allowLoginRate(ip)) return sendJson(res, 429, { error: 'Túl sok AI belépési kísérlet, próbáld később.' });

  try {
    const body = await readJsonBody(req, 4096);
    if (!passwordMatches(body.password)) {
      return sendJson(res, 401, { error: 'Hibás AI jelszó.' });
    }
    const token = randomBytes(32).toString('base64url');
    const ttlMs = Math.max(1, AI_SESSION_TTL_MIN) * 60 * 1000;
    const expiresAt = Date.now() + ttlMs;
    sessions.set(token, { expiresAt });
    return sendJson(res, 200, { authenticated: true, expiresAt }, {
      'Set-Cookie': sessionCookie(req, token, Math.floor(ttlMs / 1000)),
    });
  } catch (err) {
    const status = err && err.status ? err.status : 400;
    return sendJson(res, status, { error: err.message || 'Érvénytelen kérés.' });
  }
}

async function handleAiParse(req, res) {
  if (!AI_PARSER_READY) return sendJson(res, 503, { error: 'Az AI parser nincs beállítva.' });
  if (!protectAiRequest(req, res)) return;
  try {
    const body = await readJsonBody(req, 64 * 1024);
    const menus = cleanMenus(body.menus);
    const data = await callModel({
      model: AI_PARSER_MODEL,
      systemPrompt: PARSER_SYSTEM_PROMPT,
      payload: { menus },
    });
    const items = data && Array.isArray(data.items) ? data.items : [];
    return sendJson(res, 200, { items });
  } catch (err) {
    const status = err && err.status ? err.status : 502;
    if (status >= 500) console.error('[ai/parse] ' + (err && err.message ? err.message : 'hiba'));
    return sendJson(res, status, { error: status === 502 ? 'Az AI feldolgozás nem sikerült.' : err.message });
  }
}

async function handleAiSelect(req, res) {
  if (!AI_SELECT_READY) return sendJson(res, 503, { error: 'Az AI ételválasztás nincs beállítva.' });
  if (!protectAiRequest(req, res)) return;
  try {
    const body = await readJsonBody(req, 256 * 1024);
    const history = cleanHistory(body.history);
    const candidates = eligibleCandidates(cleanCandidates(body.candidates));
    if (!candidates.length) return sendJson(res, 400, { error: 'Nincs AI-val választható menü.' });
    const prompt = String(body.prompt || '').replace(/\s+/g, ' ').trim().slice(0, 1000);
    const payload = {
      history,
      candidates,
      prompt,
    };
    const data = await callModel({
      model: AI_SELECT_MODEL,
      systemPrompt: SELECT_SYSTEM_PROMPT,
      payload,
    });
    const valid = new Map(candidates.map((c) => [c.date + '|' + c.group + '|' + c.letter, c]));
    const seenDates = new Set();
    const days = [];
    const rawDays = data && Array.isArray(data.days) ? data.days : [];
    for (const raw of rawDays) {
      if (!raw || typeof raw !== 'object') continue;
      const date = String(raw.date || '');
      const group = String(raw.group || '');
      const letter = String(raw.letter || '').toUpperCase();
      const key = date + '|' + group + '|' + letter;
      if (seenDates.has(date) || !valid.has(key)) continue;
      seenDates.add(date);
      days.push({
        date,
        group,
        letter,
      });
    }
    return sendJson(res, 200, { days });
  } catch (err) {
    const status = err && err.status ? err.status : 502;
    if (status >= 500) console.error('[ai/select] ' + (err && err.message ? err.message : 'hiba'));
    return sendJson(res, status, { error: status === 502 ? 'Az AI ételválasztás nem sikerült.' : err.message });
  }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', 'http://localhost');
  const pathname = url.pathname;

  if (pathname === '/healthz') {
    return sendJson(res, 200, {
      ok: true,
      ai: AI_PARSER_READY,
      aiSelect: AI_SELECT_READY,
    });
  }

  if (pathname === '/ai-config.js' && req.method === 'GET') {
    const js = 'window.ZIPMEAL_AI = ' + JSON.stringify(aiFlags(req)) + ';\n';
    return sendText(res, 200, js, 'application/javascript; charset=utf-8');
  }

  if (pathname === '/api/ai/config' && req.method === 'GET') {
    return sendJson(res, 200, aiFlags(req));
  }

  if (pathname === '/api/ai/session') {
    return handleAiSession(req, res);
  }

  if (pathname === '/api/ai/parse') {
    if (req.method !== 'POST') return sendJson(res, 405, { error: 'Csak POST.' });
    return handleAiParse(req, res);
  }

  if (pathname === '/api/ai/select') {
    if (req.method !== 'POST') return sendJson(res, 405, { error: 'Csak POST.' });
    return handleAiSelect(req, res);
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') return sendText(res, 405, 'Nem támogatott metódus.');
  return serveStatic(req, res, pathname);
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`ZiPMEAL Lite listening on :${PORT} (AI parser: ${AI_PARSER_READY ? 'on' : 'off'}, AI select: ${AI_SELECT_READY ? 'on' : 'off'})`);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 3000).unref();
  });
}
