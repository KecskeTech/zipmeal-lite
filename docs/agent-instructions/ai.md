# AI parser fallback (Docker / self-host)

## Hatókör
- Publikus GitHub Pages: **nincs** AI fallback. Az `ai-config.js` `parserFallback: false`; nincs `/api/ai/parse`.
- Docker (`server.mjs`): ha `AI_API_KEY` és `AI_MODEL` be van állítva, a szerver a `/ai-config.js`-t `parserFallback: true`-val adja ki.

## Folyamat
1. `loadWeek()` után `maybeParseMonthsWithAI(months)` lefut.
2. A `llm-parser.js` az adott hónapok menüiből egyedi neveket gyűjt.
3. Csak azok a nevek mennek ki, amelyekben a `menu-parser.js` `other` szegmenst talált, és nincsenek cache-ben.
4. Egy batch = max 80 menü; jellemzően egy hónapra egy kérés.
5. A válasz validálása: engedélyezett típusok, szöveg-egyezés az eredeti menüvel.
6. Cache: `localStorage` `zm_ai_parse_v1`, kulcs `menu-parser-v1|<model>|<menünév>`.
7. Ha a válasz megérkezik és search mód aktív, `renderDays()` újrarajzol.

## Szerver
- `POST /api/ai/parse` body: `{"menus":["..."]}`.
- A szerver a `AI_BASE_URL` + `/chat/completions` végpontot hívja `AI_MODEL`-lel, `temperature: 0`, `response_format: json_object`.
- `AI_BASE_URL` példa: `https://openrouter.ai/api/v1`.
- A kulcs csak env-ben van; a kliens nem látja.
- Rate limit: 20 kérés / 5 perc / IP.
- `GET /ai-config.js` és `GET /api/ai/config` a flageket adja vissza, secret nélkül.

## Hibakezelés
- Nincs kulcs/offline/429/rossz JSON → marad a szabályparser.
- Nincs automatikus retry-vihar; a következő hónapbetöltés újrapróbálhatja a még nem cache-elt neveket.
