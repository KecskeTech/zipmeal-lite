// ZiPMEAL Lite – Docker/self-host szerver
// Statikus PWA + szerveroldali LLM parser fallback proxy.
// A publikus GitHub Pages build ezt nem használja; ott az ai-config.js
// parserFallback=false, és nincs /api/ai/parse végpont.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 8080);
const AI_BASE_URL = String(process.env.AI_BASE_URL || 'https://openrouter.ai/api/v1').replace(/\/+$/, '');
const AI_API_KEY = String(process.env.AI_API_KEY || '');
const AI_MODEL = String(process.env.AI_MODEL || '');
const AI_TIMEOUT_MS = Number(process.env.AI_TIMEOUT_MS || 60000);
const AI_MAX_MENUS = Number(process.env.AI_MAX_MENUS || 80);
const AI_MAX_TOKENS = Number(process.env.AI_MAX_TOKENS || 4000);
const AI_ENABLED = !!(AI_API_KEY && AI_MODEL);
const PROMPT_VERSION = 'menu-parser-v1';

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

const SYSTEM_PROMPT = `You are a strict parser for Hungarian school lunch menus.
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

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(body),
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

function aiFlags() {
  return {
    parserFallback: AI_ENABLED,
    endpoint: '/api/ai/parse',
    model: AI_ENABLED ? AI_MODEL : '',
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

const rateBuckets = new Map();
function allowRequest(ip) {
  const now = Date.now();
  const arr = (rateBuckets.get(ip) || []).filter((t) => now - t < 5 * 60 * 1000);
  if (arr.length >= 20) return false;
  arr.push(now);
  rateBuckets.set(ip, arr);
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

async function callModel(menus, withResponseFormat) {
  const body = {
    model: AI_MODEL,
    messages: [
      { role: 'system', content: SYSTEM_PROMPT },
      { role: 'user', content: JSON.stringify({ menus }) },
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
    return callModel(menus, false);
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

async function handleAiParse(req, res) {
  if (!AI_ENABLED) return sendJson(res, 503, { error: 'Az AI parser nincs beállítva.' });
  const ip = req.socket.remoteAddress || 'unknown';
  if (!allowRequest(ip)) return sendJson(res, 429, { error: 'Túl sok AI kérés, próbáld később.' });
  try {
    const body = await readJsonBody(req, 64 * 1024);
    const menus = cleanMenus(body.menus);
    const data = await callModel(menus, true);
    const items = data && Array.isArray(data.items) ? data.items : [];
    return sendJson(res, 200, { items });
  } catch (err) {
    const status = err && err.status ? err.status : 502;
    if (status >= 500) console.error('[ai/parse] ' + (err && err.message ? err.message : 'hiba'));
    return sendJson(res, status, { error: status === 502 ? 'Az AI feldolgozás nem sikerült.' : err.message });
  }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', 'http://localhost');
  const pathname = url.pathname;

  if (pathname === '/healthz') return sendJson(res, 200, { ok: true, ai: AI_ENABLED });

  if (pathname === '/ai-config.js' && req.method === 'GET') {
    const js = 'window.ZIPMEAL_AI = ' + JSON.stringify(aiFlags()) + ';\n';
    return sendText(res, 200, js, 'application/javascript; charset=utf-8');
  }

  if (pathname === '/api/ai/config' && req.method === 'GET') {
    return sendJson(res, 200, aiFlags());
  }

  if (pathname === '/api/ai/parse') {
    if (req.method !== 'POST') return sendJson(res, 405, { error: 'Csak POST.' });
    return handleAiParse(req, res);
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') return sendText(res, 405, 'Nem támogatott metódus.');
  return serveStatic(req, res, pathname);
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`ZiPMEAL Lite listening on :${PORT} (AI parser fallback: ${AI_ENABLED ? 'on' : 'off'})`);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 3000).unref();
  });
}
