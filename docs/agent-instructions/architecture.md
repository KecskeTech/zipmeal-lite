# Architektúra, állapot, cache

Statikus PWA, nincs build. `index.html` landing (indexelhető), `app.html` maga az
app (`noindex`), `styles.css` + `app.js` (vanilla JS, globális függvények) + `sw.js`. GitHub Pages, `CNAME`:
`ziplite.kecske.win`.

## Fájlok

| Fájl | Szerep |
| --- | --- |
| `app.js` | API, tokenek, heti/napi nézet, render, demó |
| `menu-parser.js` | AI nélküli menüparser: fogások (leves/főétel/köret/desszert/ital) |
| `llm-parser.js` | Docker-only LLM fallback kliens: csak `other` menük batch-kérése + cache |
| `ai-select.js` | Docker-only AI ételválasztás: auth UI, 90 nap előzmény, 62 nap jelölt, review, apply |
| `ai-config.js` | AI flagek; publikuson minden `false`, a Docker szerver dinamikusan írja |
| `server.mjs` | Docker/self-host: statikus kiszolgálás, `/ai-config.js`, `/api/ai/session`, `/api/ai/parse`, `/api/ai/select` |
| `Dockerfile`, `docker-compose.yml`, `.env.example` | self-host image, compose, env minta |
| `index.html` | statikus landing, CTA az appra |
| `app.html` | login, étkezőválasztó, fő nézet (`noindex`) |
| `styles.css` | design tokenek (`:root`), világos téma `:root[data-theme="light"]` |
| `zipmeal-*.html` | statikus SEO-aloldalak, nem appnézetek |
| `sw.js` | app shell cache; API-t nem cache-el. HTML/CSS/JS változás → `CACHE` verzió |
| `sitemap.xml` | főoldal + SEO-aloldalak |
| `CNAME`, `LICENSE` | domain, AGPL-3.0 (fejlécet ne töröld) |

## Állapot & tárolás

`state`: `diner, profile, diners, isParent, data, dataNext, months, weekOffset,
weekRange, dayIso, busy, refreshing, offline, searchMode, autoScrolled,
lastMealWeek, stayPinned, demo`.

- Tokenek: `localStorage` `zm_access`, `zm_refresh`.
- Téma: `zm_theme` (`dark` alap).
- Hagyományos nézet: `zm_v1_layout` (`week` / `day`); `isDayView()` dönt.
- Offline cache: `zm_cache_v1_*` (`month_<cardId>_<YYYYMM>`, `session`).
  A cache-elt `data` a `mergeWeekData()` kimenete.
- Indulás: token + session esetén `restoreCachedSession()` azonnal renderel
  `loadCachedWeek()`-kel, háttérben `startSession({keepActiveDiner:true})` frissít.
- `logout()` tokeneket és cache-et töröl, login nézetre vált.
- LLM parser cache: `zm_ai_parse_v1`; kulcs `promptVerzió|AI_PARSER_MODEL|menünév`. Csak Dockerben, érvényes AI session mellett aktív.
- AI session: HttpOnly `zm_ai_session` cookie; a jelszó nem kerül localStorage-ba.
- AI select állapot: `ai-select.js` memóriában (jelöltek, javaslatok); alkalmazás a meglévő `chooseMeal`-lel történik.

## Deploy

`main` push → GitHub Actions / Pages.
