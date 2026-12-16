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
- Havi étlap lekérdezése egy hétre bontva. A felső nyilakkal hétre előre és hátra
  lehet lépni, a hónaphatáron átnyúló heteket is kezeli. Minden hét sorszámot és
  dátumtartományt kap.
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
- Sötét téma alapértelmezésként. A jobb alsó sarokban lévő gombbal világosra
  váltható, és a választás megmarad a böngészőben.
- Telepíthető PWA.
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
  ételválasztás. A publikus GitHub Pages buildben egyik sem érhető el.

## Telepítés

Bejelentkezés után az oldal tetején található letöltés gombbal
lehet letölteni az alkalmazást.

## Étkezés-típusok

Az orders válasz `mealDict` mezője képezi le a `mealType`-ot étkezésre:

```json
{ "Reggeli": "breakfast", "Ebéd": "lunch", "Ebéd A": "lunch",
  "Ebéd B": "lunch", "Vacsora": "dinner" }
```

A napkártyán a blokkok sorrendje reggeli, ebéd, vacsora. Egy blokk csak akkor
jelenik meg, ha az adott napra van hozzá menü vagy rendelés az orders válaszban,
így a reggeli és vacsora nélküli napokon a kártya csak az ebédet mutatja. A `menu`
mezőből csak a választási betűt küldjük a `choose-meal` kérésben, tehát a `mealType`
"Ebéd A" értékéből "A" lesz. Reggeli és vacsora esetén ez üres, és a kód ilyenkor
"A"-t küld.

## Docker / self-host és AI

A publikus GitHub Pages buildben **nincs** AI: az `ai-config.js` minden AI flaget
kikapcsol, és nincs `/api/ai/*` végpont. A Dockeres (self-host) változatban a
`server.mjs` szolgálja ki a statikus appot és az AI proxyt. A provider kulcs és az
AI jelszó csak szerveroldalon, env változóban van.

Az AI két, egymástól függetlenül kapcsolható funkció:

- **LLM parser fallback** (`AI_PARSER_ENABLED`): a basic `menu-parser.js` az
  elsődleges. Csak azokat a menüneveket küldi el az LLM-nek, amelyekben a basic
  parser `other` szegmenst talált; egy hónapra jellemzően egyetlen batch-kérés
  megy ki. A választ szigorú JSON-séma és szöveg-egyezés ellenőrzi, majd
  localStorage-ba cache-elődik (`zm_ai_parse_v1`). Hiba, hiányzó kulcs vagy
  offline esetén marad a szabályparser.
- **AI ételválasztás** (`AI_SELECT_ENABLED`): a felhasználó kérése alapján a
  következő legfeljebb 31 naphoz javasol ételt. Az előzmény az elmúlt 90 nap
  kiválasztott ebédje. Elsődlegesen ebédet választ; reggelit/vacsorát csak akkor,
  ha arra több menü van. A javaslatot naponként át kell nézni, másik étel is
  választható, és csak a jóváhagyott napok kerülnek kiválasztásra. Nincs egész
  hetes automatikus alkalmazás.

Az AI végpontok `AI_ACCESS_PASSWORD`-del védettek. A jelszót a felhasználó egyszer
beírja a beállításokban; a szerver rövid élettartamú, HttpOnly session cookie-t ad.
A jelszó nem kerül localStorage-ba, és a Zipmeal access token soha nem megy a Lite
szerverre. Ha bármelyik AI funkció be van kapcsolva, de az `AI_ACCESS_PASSWORD`
hiányzik, az AI fail closed módon kikapcsol.

Képgenerálás nincs a ZiPMEAL Lite-ban.

```bash
cp .env.example .env
# .env: AI_BASE_URL, AI_API_KEY, AI_ACCESS_PASSWORD,
#       AI_PARSER_ENABLED / AI_PARSER_MODEL,
#       AI_SELECT_ENABLED / AI_SELECT_MODEL
docker compose up -d --build
# vagy GHCR image:
docker run -d -p 8080:8080 --env-file .env ghcr.io/kecsketech/zipmeal-lite:latest
```

Fontosabb env változók:

| Változó | Leírás |
| --- | --- |
| `AI_BASE_URL` | OpenAI-kompatibilis base URL (OpenRouter: `https://openrouter.ai/api/v1`) |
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

## Modern felület

A kísérleti, átdolgozott heti nézet a `/v2` címen érhető el
(`https://ziplite.kecske.win/v2`). Ugyanaz az `app.js` és cache-logika fut,
mint az éles nézetben. A `v2.html` `data-v2="1"` attribútuma kapcsolja be a
fejléc alatti heti csíkot, az összecsukható napokat és a sorba tett lemondásikont.
A topbar fogaskereke nyitja a beállításokat, ahol a Hagyományos és a Modern
felület egy sorban váltható. A hagyományos nézetnél külön kapcsoló dönti el,
hogy heti vagy napi bontásban jelenjen meg az étlap; ez a váltó Modern nézetben
szürkítve jelenik meg, mert csak a hagyományos felületre vonatkozik. Az éles
főoldalt ez nem érinti. A v2 `noindex`, így nem kerül a keresőbe.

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

## Helyi futtatás

A `file://` megnyitás nem működik az API CORS- és hálózati viselkedése miatt.
Indíts statikus szervert:

```powershell
python -m http.server -d . 8000
```

Utána nyisd meg a http://localhost:8000 címet.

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
