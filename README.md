# ZiPMEAL Lite

Nem hivatalos, mobilbarát webes ebédválasztó a ZiPMEAL API-hoz. Egyetlen statikus
webalkalmazás, backend nélkül.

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
- Telepíthető PWA. Offline módban a korábban betöltött étlap a böngésző
  `localStorage` cache-éből jelenik meg. Módosítás offline nem lehetséges.

## Telepítés

Bejelentkezés után az oldal tetején található letöltés gombbal
lehet letölteni az alkalmazást.

## Offline működés

A service worker az app shellt, vagyis a HTML-, CSS- és JS-fájlokat cache-eli, az
étlap-adatokat pedig az alkalmazás étkezőnként és hónaponként a `localStorage`-ba
menti. Internet nélkül a korábban betöltött hetek étlapja és a választások láthatók.
A választó- és lemondásgombok ilyenkor le vannak tiltva, és egy figyelmeztető sáv
jelzi az offline állapotot.

## SEO-aloldalak

SEO oldalak, hogy minél több ember találja meg a googlen ezt a projektet:
`zipmeal-bejelentkezes.html`, `zipmeal-etlap.html`, `zipmeal-zalaegerszeg.html`,
`zipmeal-kaposvar.html` és `zipmeal-web.html`. A fájlok `.html` végződésűek, a
kanonikus URL viszont kiterjesztés nélküli, például `/zipmeal-etlap`, mert a GitHub
Pages ezt is kiszolgálja. Az oldalakon valódi tartalom van.
Szerepelnek a `sitemap.xml`-ben, és a főoldalról is linkeljük őket. Új aloldalnál a
`sitemap.xml`-t és a `sw.js` `SHELL` listáját is frissíteni kell.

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

## Keresés mód

A topbar nagyító gombja keresés módot kapcsol be. Ilyenkor a menü fogásai külön
linkké válnak: a levesre, a második fogásra vagy a desszertre kattintva új lapon
megnyílik a Google Képek keresés az adott fogásra. A főétel a köretekkel és
feltétekkel együtt, vesszővel elválasztva kerül a keresésbe (pl. „Rántott sajt,
Petrezselymes rizs, Tartármártás”); a kenyér és a levesbetét nem kerül a
főétel-keresésbe. Az italok (limonádé, üdítő,
tea, stb.) nem kereshetők, és a mód egy kattintás után automatikusan kikapcsol.
A fogásokat AI nélküli, szótár alapú parser bontja (`menu-parser.js`); a `v2`
nézetben keresés módban minden nap kinyílik. A parser valós menümintákon is
tesztelhető: `node tools/test-menu-parser.mjs` (a minta: `tools/menu-samples.json`).

## Docker / self-host és LLM parser fallback

A publikus GitHub Pages buildben **nincs** LLM fallback: az `ai-config.js`
`parserFallback: false`, és nincs `/api/ai/parse` végpont. A Dockeres
(self-host) változatban a `server.mjs` szolgálja ki a statikus appot és az AI
proxyt; a kulcs csak szerveroldalon, env változóban van.

A basic `menu-parser.js` az elsődleges. Csak azokat a menüneveket küldi el az
LLM-nek, amelyekben a basic parser `other` szegmenst talált; egy hónapra
jellemzően egyetlen batch-kérés megy ki. A választ szigorú JSON-séma és
szöveg-egyezés ellenőrzi, majd localStorage-ba cache-elődik
(`zm_ai_parse_v1`). Hiba, hiányzó kulcs vagy offline esetén marad a
szabályparser.

```bash
cp .env.example .env
# .env: AI_BASE_URL, AI_API_KEY, AI_MODEL
docker compose up -d --build
# vagy GHCR image:
docker run -d -p 8080:8080 --env-file .env ghcr.io/kecsketech/zipmeal-lite:latest
```

Fontosabb env változók:

| Változó | Leírás |
| --- | --- |
| `AI_BASE_URL` | OpenAI-kompatibilis base URL (OpenRouter: `https://openrouter.ai/api/v1`) |
| `AI_API_KEY` | szerveroldali kulcs; soha ne kerüljön a repóba |
| `AI_MODEL` | kötelező a fallbackhez; nincs beégetett `openrouter/auto` |
| `AI_MAX_MENUS`, `AI_MAX_TOKENS`, `AI_TIMEOUT_MS` | limitek |

A `.env` gitignore-olt; a `.env.example` csak placeholder. Publikus hoston a
proxyt ne tedd ki védelem nélkül: a `server.mjs` rate limitet ad, de a
publikus instance-hez külön auth/Cloudflare Tunnel kell.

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
