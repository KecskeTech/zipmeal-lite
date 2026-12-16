# ZiPMEAL Lite

Nem hivatalos, mobilbarát webes ebédválasztó a ZiPMEAL API-hoz. Alapból egyetlen
statikus webalkalmazás; a Docker/self-host változat opcionális Node backendet ad
az AI funkciókhoz.

Az alkalmazás vibe codeolva van. A promptokat ember írja, minden mást az AI.

## Élő oldal

https://ziplite.kecske.win/ (landing)

Alkalmazás: https://ziplite.kecske.win/app

## Funkciók

- Bejelentkezés ZiPMEAL-fiókkal. A jelszó kizárólag a ZiPMEAL szervereire megy, a
  bejelentkezés csak a saját eszközön, a böngésző tárolójában marad meg. Erre a
  login képernyő alján egy rövid figyelmeztetés is felhívja a figyelmet.
- Minden betöltéskor a mai napra ugrik (nem úgy mint az eredeti zipmeal)
- Az étel nélküli hetek át vannak ugorva
- Reggeli, ebéd és vacsora. Az orders válasz `mealDict` mezője alapján a napkártya
  minden olyan étkezést megjelenít, amelyre az adott napon van menü.
- Étel kiválasztása, lemondása és a lemondás visszavonása.
- A választási (`selectMenuDeadline`) és lemondási (`cancelDeadline`) határidő külön
  jelenik meg. A lejárt határidő után az érintett gombok szürkék és letiltottak.
- Kiírja, hogy mikor csippantottad le az ebéd kártyádat. Az adat az
  orders válasz `consumedDate` mezőjéből jön, ugyanúgy, ahogy az eredeti kliensnél.
- Cache-elt indulás. Ha korábban már be voltál jelentkezve, az app a mentett
  étlapot azonnal megjeleníti, és a háttérben frissít. A "Frissítés…" jelzés alul látszik.
  Ha közben változott a menü, automatikusan az új étlap jelenik meg.
- Szülői fióknál belépés után kiválasztható a gyermek, és később is váltható.
- Sötét téma az alapértelmezett. A jobb alsó sarokban lévő gombbal állítható világosra.
- Telepíthető PWA.
- Modern felület: kísérleti `/v2` nézet heti csíkkal, összecsukható napokkal és sorba tett lemondásikonnal; a beállításokban váltható.
- Offline a korábban betöltött étlap és a választások láthatók; módosítás offline
  nem lehetséges. A service worker az app shellt, az étlapot pedig a `localStorage`
  cache-eli.
- Keresés mód: a topbar nagyító gombjára a menü fogásai külön Google Képes
  linkké válnak. A levesre, a második fogásra vagy a desszertre kattintva új lapon
  nyílik a keresés. A főétel a köretekkel és feltétekkel együtt, vesszővel
  elválasztva kerül a keresésbe; a kenyér és a levesbetét nem. Az italok nem
  kereshetők, és a mód egy kattintás után kikapcsol. A fogásokat AI nélküli,
  szótár alapú parser bontja (`menu-parser.js`); a `v2` nézetben keresés módban
  minden nap kinyílik. A parser valós menümintákon is tesztelhető:
  `node tools/test-menu-parser.mjs` (a minta: `tools/menu-samples.json`).
- AI (csak Docker/self-host): külön kapcsolható LLM parser fallback és AI
  ételválasztás. Az AI funkciók **csak a dockeres változatban érhetőek el**, a
  nyilvánoson nem.

## Telepítés

Bejelentkezés után az oldal tetején található letöltés gombbal
lehet letölteni az alkalmazást.

## Self Host, AI Funkciók

Az AI funkciók **csak a Docker/self-host változatban** érhetőek el, a nyilvános
oldalon nem. A `server.mjs` szolgálja ki a statikus appot és az AI proxyt; a
provider kulcs és az AI jelszó csak szerveroldalon, envben van.

- **LLM parser fallback** (`AI_PARSER_ENABLED`): a `menu-parser.js` az elsődleges;
  csak a `other` szegmenst tartalmazó menüneveket küldi az LLM-nek, általában
  havonta egy batch-ben. Az eredményt JSON- és szöveg-ellenőrzés után a
  `zm_ai_parse_v1` cache tárolja; hiba vagy offline esetén marad a szabályparser.
- **AI ételválasztás** (`AI_SELECT_ENABLED`): max. 31 napra javasol, az elmúlt
  90 nap ebédjei alapján. Elsődlegesen ebédet választ; reggelit/vacsorát csak több
  menü esetén. A javaslatot naponként át kell nézni, és csak a jóváhagyott napok
  kerülnek be. Nincs automatikus hétalkalmazás.

Az AI végpontokat `AI_ACCESS_PASSWORD` védi: a jelszóból rövid élettartamú,
HttpOnly session cookie lesz, nem kerül localStorage-ba. A Zipmeal token nem megy
a Lite szerverre. Ha az AI aktív, de a jelszó hiányzik, fail closed.

```bash
cp .env.example .env
docker compose up -d --build
# vagy GHCR image:
docker run -d -p 8080:8080 --env-file .env ghcr.io/kecsketech/zipmeal-lite:latest
```

`docker-compose.yml`:

```yaml
services:
  zipmeal-lite:
    build: .
    image: ghcr.io/kecsketech/zipmeal-lite:latest
    ports:
      - "8080:8080"
    env_file:
      - .env
    restart: unless-stopped
    read_only: true
    tmpfs:
      - /tmp
    cap_drop:
      - ALL
    security_opt:
      - no-new-privileges:true
```

Fontosabb env változók:

| Változó | Leírás |
| --- | --- |
| `AI_BASE_URL` | OpenAI-kompatibilis base URL (pl. Google AI Studio: `https://generativelanguage.googleapis.com/v1beta/openai`) |
| `AI_API_KEY` | szerveroldali kulcs; soha ne kerüljön a repóba |
| `AI_ACCESS_PASSWORD` | AI belépési jelszó; ebből lesz a HttpOnly session cookie |
| `AI_PARSER_ENABLED` | `true` → LLM parser fallback be |
| `AI_PARSER_MODEL` | a parser fallback modellje |
| `AI_SELECT_ENABLED` | `true` → AI ételválasztás be |
| `AI_SELECT_MODEL` | az ételválasztás modellje |
| `AI_MAX_MENUS`, `AI_MAX_TOKENS`, `AI_TIMEOUT_MS` | limitek |
| `AI_SESSION_TTL_MIN` | AI session élettartama percben |
| `AI_LOGIN_RATE_LIMIT` | AI jelszó-próbák / 5 perc / IP |
| `AI_DAILY_REQUEST_LIMIT` | napi AI kérési limit |
| `AI_ALLOWED_CIDRS` | opcionális IP/CIDR allowlist az AI végpontokhoz |
| `COOKIE_SECURE` | HTTPS mögött `true`; saját HTTP LAN-on `false` |

A `.env` gitignore-olt; a `.env.example` csak placeholder. Publikus hoston a
proxyt ne tedd ki védelem nélkül: az AI session és a rate limit véd, de a
provider kulcsot és az AI jelszót tartsd titokban. A session- és a parser/select
tesztekhez:

```bash
node tools/test-server-ai.mjs
```

## Fejlesztői demó API és fiók nélkül

A böngésző konzoljából hamis étlap tölthető be, hogy kipróbálható legyen a reggeli
és vacsora megjelenítése, valamint a szüneti hetek átugrása:

```js
ZiPMEALLite.demo({ breakfast: true, dinner: true }) // van reggeli és vacsora is
ZiPMEALLite.demo({ breakfast: false, dinner: false }) // csak ebéd
ZiPMEALLite.clearDemo() // vissza a login képernyőre
```

A demó minden harmadik hetet üresnek jelöl, így a nyilakkal való átugrás is
kipróbálható.

## Vibe coding

Ez 99%-ban AI agentekkel készült (kivétel ez a readme). A kód
ennek megfelelően egyszerű, olvasható és könnyen módosítható.

## Licenc

A projekt GNU Affero General Public License v3.0 alatt érhető el. A teljes
licencszöveg a [LICENSE](LICENSE) fájlban található.

Copyright (C) 2026 KecskeTech

Ez a program szabad szoftver: terjeszthető és/vagy módosítható a Free Software
Foundation által kiadott GNU Affero General Public License feltételei szerint,
akár a licenc 3. verziója, akár (választásod szerint) egy későbbi verzió alapján.

## Megjegyzés

Az alkalmazás a `zipmeal.hu` nyilvános API-ját használja a felhasználó saját
bejelentkezési adataival. A belépési tokeneket kizárólag a böngésző
`localStorage`-a tárolja, a repóban nem szerepelnek. A kijelentkezés törli a
helyben cache-elt étlap-adatokat is.
