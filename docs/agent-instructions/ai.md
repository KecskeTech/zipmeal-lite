# AI (Docker / self-host)

## Hatókör
- Publikus GitHub Pages: **nincs** AI. Az `ai-config.js` minden AI flaget kikapcsol; nincs `/api/ai/*`.
- Docker (`server.mjs`): két külön funkció, külön env kapcsolóval.
  - `AI_PARSER_ENABLED` + `AI_PARSER_MODEL`: LLM parser fallback.
  - `AI_SELECT_ENABLED` + `AI_SELECT_MODEL`: AI ételválasztás.
  - `AI_SELECT_DAYS`: a jelöltablak hossza napban (alap: 62).
- Minden AI funkcióhoz kötelező az `AI_ACCESS_PASSWORD`. Ha hiányzik, a szerver fail closed: a flag `false`, az endpoint `503`.
- Képgenerálás nincs.

## Session auth
- `POST /api/ai/session` `{password}` → rövid élettartamú, HttpOnly, SameSite=Strict cookie.
- `GET /api/ai/session` → állapot.
- `DELETE /api/ai/session` → kijelentkezés.
- A jelszó nem kerül localStorage-ba. A kliens csak a cookie-t használja.
- A ZipMEAL access token nem megy a Lite szerverre.

## Parser fallback
1. `loadWeek()` után `maybeParseMonthsWithAI(months)` lefut, ha van érvényes AI session.
2. A `llm-parser.js` az adott hónapok menüiből egyedi neveket gyűjt.
3. Csak azok a nevek mennek ki, amelyekben a `menu-parser.js` `other` szegmenst talált, és nincsenek cache-ben.
4. Egy batch = max 80 menü; jellemzően egy hónapra egy kérés.
5. A válasz validálása: engedélyezett típusok, szöveg-egyezés az eredeti menüvel.
6. Cache: `localStorage` `zm_ai_parse_v1`, kulcs `menu-parser-v1|<AI_PARSER_MODEL>|<menünév>`.
7. Ha a válasz megérkezik és search mód aktív, `renderDays()` újrarajzol.

## AI ételválasztás
- Kliens: `ai-select.js`, topbar AI gomb + beállítások AI szekció + modális review.
- Előzmény: elmúlt 90 nap kiválasztott menüi.
- Jelöltek: következő max 62 nap (`AI_SELECT_DAYS`), elsődlegesen ebéd; reggeli/vacsora csak több menü esetén.
- Csak olyan nap kerül be, ahol van rendelés, nincs lemondva, nincs már kiválasztva, és a választási határidő nyitva van.
- A kérés nem tartalmaz nevet, kártyaszámot, institutionId-t vagy ZipMEAL tokent.
- A válasz: naponként egy `{date, group, letter}`; a szerver a jelöltlistához validál. Indoklás nincs.
- A kliens naponként A/B kártyákkal review-ol; az AI választása ki van jelölve, kattintással másik étel vagy kihagyás választható. A „Kiválasztom” a kijelölt napokra hívja a meglévő `chooseMeal`-t.
- Nincs egész hetes auto-apply.

## Szerver
- `POST /api/ai/parse`: `{"menus":["..."]}`.
- `POST /api/ai/select`: `{"history":[...],"candidates":[...],"prompt":"..."}`.
- A szerver a `AI_BASE_URL` + `/chat/completions` végpontot hívja, `temperature: 0`, `response_format: json_object`.
- Parser: `PARSER_SYSTEM_PROMPT`; select: `SELECT_SYSTEM_PROMPT`.
- A kulcs csak env-ben van; a kliens nem látja.
- Rate limit: 20 AI kérés / 5 perc / IP + napi limit. Login: `AI_LOGIN_RATE_LIMIT` / 5 perc / IP.
- Opcionális `AI_ALLOWED_CIDRS` allowlist.
- `GET /ai-config.js` és `GET /api/ai/config` a flageket adja vissza, secret nélkül.

## Hibakezelés
- Nincs jelszó/session: 401; a kliens auth panelt mutat.
- Rossz jelszó: 401; login rate limit: 429.
- Nincs kulcs/offline/429/rossz JSON: marad a szabályparser vagy hibasáv.
- Nincs automatikus retry-vihar; a következő hónapbetöltés újrapróbálhatja a még nem cache-elt neveket.
