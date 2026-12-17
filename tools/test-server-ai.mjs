// ZiPMEAL Lite – AI szerver integrációs teszt (mock providerrel)
// Futtatás: node tools/test-server-ai.mjs
import http from 'node:http';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PASSWORD = 'test-ai-password';
const API_KEY = 'test-provider-key';

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function freePort() {
  const srv = http.createServer();
  srv.listen(0, '127.0.0.1');
  await once(srv, 'listening');
  const port = srv.address().port;
  await new Promise((resolve) => srv.close(resolve));
  return port;
}

async function waitFor(url, child, timeoutMs = 10000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (child.exitCode !== null) throw new Error('A szerver idő előtt leállt.');
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch (_) { /* még indul */ }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error('A szerver nem indult el: ' + url);
}

async function startServer(port, env) {
  const child = spawn(process.execPath, ['server.mjs'], {
    cwd: ROOT,
    env: { ...process.env, ...env, PORT: String(port) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let stderr = '';
  child.stderr.on('data', (chunk) => { stderr += chunk.toString(); });
  try {
    await waitFor(`http://127.0.0.1:${port}/healthz`, child);
  } catch (err) {
    child.kill('SIGTERM');
    throw new Error(err.message + (stderr ? '\n' + stderr : ''));
  }
  return child;
}

async function stopServer(child) {
  if (!child || child.exitCode !== null) return;
  child.kill('SIGTERM');
  await Promise.race([
    once(child, 'exit').catch(() => {}),
    new Promise((resolve) => setTimeout(resolve, 2000)),
  ]);
}

async function startMockProvider() {
  const server = http.createServer(async (req, res) => {
    if (req.method !== 'POST' || req.url !== '/v1/chat/completions') {
      res.writeHead(404).end();
      return;
    }
    let raw = '';
    for await (const chunk of req) raw += chunk;
    const body = JSON.parse(raw || '{}');
    const user = JSON.parse(body.messages?.find((m) => m.role === 'user')?.content || '{}');
    let answer;
    if (body.model === 'test-parser') {
      const menu = user.menus?.[0] || 'Leves, Rizs';
      answer = {
        items: [{
          menu,
          courses: [
            { type: 'soup', text: menu.split(',')[0].trim() },
            { type: 'side', text: menu.split(',')[1]?.trim() || 'Rizs' },
          ],
        }],
      };
    } else {
      const candidate = user.candidates?.[0];
      answer = {
        days: candidate ? [{
          date: candidate.date,
          group: candidate.group,
          letter: candidate.letter,
        }] : [],
      };
    }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      choices: [{ message: { content: JSON.stringify(answer) } }],
    }));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return { server, port: server.address().port };
}

async function stopMockProvider(provider) {
  if (!provider) return;
  await new Promise((resolve) => provider.server.close(resolve));
}

async function postJson(url, body, headers = {}) {
  return fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
}

async function main() {
  const provider = await startMockProvider();
  const appPort = await freePort();
  const base = `http://127.0.0.1:${appPort}`;
  const child = await startServer(appPort, {
    AI_BASE_URL: `http://127.0.0.1:${provider.port}/v1`,
    AI_API_KEY: API_KEY,
    AI_ACCESS_PASSWORD: PASSWORD,
    AI_PARSER_ENABLED: 'true',
    AI_PARSER_MODEL: 'test-parser',
    AI_SELECT_ENABLED: 'true',
    AI_SELECT_MODEL: 'test-select',
    AI_DAILY_REQUEST_LIMIT: '100',
    COOKIE_SECURE: 'false',
  });

  try {
    const configRes = await fetch(base + '/ai-config.js');
    const configText = await configRes.text();
    assert(configText.includes('"parserFallback":true'), 'A parser fallback nincs bekapcsolva.');
    assert(configText.includes('"autoSelect":true'), 'Az AI select nincs bekapcsolva.');
    assert(configText.includes('"authRequired":true'), 'Az AI auth nincs bekapcsolva.');
    assert(configText.includes('"selectDays":62'), 'Az AI select napablak nem 62.');
    assert(!configText.includes(API_KEY), 'A provider kulcs kiszivárgott az ai-config.js-be.');
    assert(!configText.includes(PASSWORD), 'Az AI jelszó kiszivárgott az ai-config.js-be.');

    const unauthParse = await postJson(base + '/api/ai/parse', { menus: ['Leves, Rizs'] });
    assert(unauthParse.status === 401, 'Session nélkül a parse nem 401 volt.');

    const badLogin = await postJson(base + '/api/ai/session', { password: 'rossz' });
    assert(badLogin.status === 401, 'Rossz jelszóval a login nem 401 volt.');

    const login = await postJson(base + '/api/ai/session', { password: PASSWORD });
    assert(login.status === 200, 'Jó jelszóval a login nem 200 volt.');
    const setCookie = login.headers.get('set-cookie') || '';
    const cookie = setCookie.split(';')[0];
    assert(cookie.startsWith('zm_ai_session='), 'Nem jött session cookie.');
    assert(/HttpOnly/i.test(setCookie), 'A session cookie nem HttpOnly.');
    assert(/SameSite=Strict/i.test(setCookie), 'A session cookie nem SameSite=Strict.');

    const session = await fetch(base + '/api/ai/session', { headers: { Cookie: cookie } }).then((r) => r.json());
    assert(session.authenticated === true, 'A session nem hitelesített.');

    const parse = await postJson(base + '/api/ai/parse', { menus: ['Leves, Rizs'] }, { Cookie: cookie });
    assert(parse.status === 200, 'A parser kérés nem 200 volt.');
    const parseData = await parse.json();
    assert(parseData.items?.[0]?.menu === 'Leves, Rizs', 'A parser válasz hibás.');

    const today = new Date().toISOString().slice(0, 10);
    const select = await postJson(base + '/api/ai/select', {
      history: [{ date: '2026-01-01', group: 'lunch', mealName: 'Leves, Rizs' }],
      candidates: [{
        date: today,
        group: 'lunch',
        letter: 'A',
        mealName: 'Leves, Rizs',
        energy: '600',
        allergenes: '1',
      }],
      prompt: 'Teszt',
    }, { Cookie: cookie });
    assert(select.status === 200, 'Az AI select nem 200 volt.');
    const selectData = await select.json();
    assert(selectData.days?.[0]?.letter === 'A', 'Az AI select válasz hibás.');
    assert(!('reason' in (selectData.days?.[0] || {})), 'Az AI select indoklást adott vissza.');

    const futureDate = new Date(Date.now() + 45 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const futureSelect = await postJson(base + '/api/ai/select', {
      history: [],
      candidates: [{
        date: futureDate,
        group: 'lunch',
        letter: 'A',
        mealName: 'Leves, Rizs',
      }],
      prompt: '',
    }, { Cookie: cookie });
    assert(futureSelect.status === 200, 'A 45 napos AI select nem 200 volt.');
    const futureData = await futureSelect.json();
    assert(futureData.days?.[0]?.letter === 'A', 'A 45 napos jelölt kimaradt.');

    const logout = await fetch(base + '/api/ai/session', { method: 'DELETE', headers: { Cookie: cookie } });
    assert(logout.status === 200, 'A logout nem 200 volt.');
    const afterLogout = await postJson(base + '/api/ai/parse', { menus: ['Leves, Rizs'] }, { Cookie: cookie });
    assert(afterLogout.status === 401, 'Logout után a parse nem 401 volt.');
  } finally {
    await stopServer(child);
  }

  const failPort = await freePort();
  const failBase = `http://127.0.0.1:${failPort}`;
  const failChild = await startServer(failPort, {
    AI_BASE_URL: `http://127.0.0.1:${provider.port}/v1`,
    AI_API_KEY: API_KEY,
    AI_ACCESS_PASSWORD: '',
    AI_PARSER_ENABLED: 'true',
    AI_PARSER_MODEL: 'test-parser',
    AI_SELECT_ENABLED: 'true',
    AI_SELECT_MODEL: 'test-select',
    COOKIE_SECURE: 'false',
  });
  try {
    const failConfig = await fetch(failBase + '/api/ai/config').then((r) => r.json());
    assert(failConfig.parserFallback === false, 'Jelszó nélkül a parser nem fail closed.');
    assert(failConfig.autoSelect === false, 'Jelszó nélkül a select nem fail closed.');
    const failParse = await postJson(failBase + '/api/ai/parse', { menus: ['Leves, Rizs'] });
    assert(failParse.status === 503, 'Jelszó nélkül a parse nem 503 volt.');
  } finally {
    await stopServer(failChild);
    await stopMockProvider(provider);
  }

  console.log('AI szerver tesztek: OK');
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
