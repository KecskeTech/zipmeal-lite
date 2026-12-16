# ZiPMEAL Lite

Statikus PWA (vanilla JS, build nélkül) a zipmeal.hu klienshez; GitHub Pages:
`https://ziplite.kecske.win/`.

## Quick Reference

- **Build:** nincs statikus build; a Docker/self-host AI külön opcionális Node backend
- **Deploy:** `main` push → GitHub Actions / Pages
- **Futtatás:** statikus szerverrel (`python3 -m http.server`), vagy Dockerben (`docker compose up`)
- **Nyelv:** minden látható szöveg és komment magyar, ékezetekkel

## Kódolvasás

Előbb [app-map](docs/agent-instructions/app-map.md), majd célzott `grep`/`Read`
offset. Ne olvasd végig az `app.js`-t. Sorokhoz: `tools/map.sh`.

## Részletes útmutatók

- [Architektúra, állapot, cache](docs/agent-instructions/architecture.md)
- [API és dátumkezelés](docs/agent-instructions/api-and-dates.md)
- [Étkezés-csoportok](docs/agent-instructions/meals.md)
- [Navigáció és csapdák](docs/agent-instructions/week-navigation.md)
- [UI és kódstílus](docs/agent-instructions/ui-and-style.md)
- [Demó és tesztelés](docs/agent-instructions/testing-demo.md)
- [AI, Docker és session auth](docs/agent-instructions/ai.md)
- [Terminál-szabályok](docs/agent-instructions/terminal-windows.md)

## Mindig érvényes

- Új build eszközt, frameworköt, vagy függőséget csak akkor vezess be, ha feltétlenül szükséges, vagy nagyon megkönnyíti a dolgokat. Ha be szeretnél vezetni egy új ilyet, akkor előtte kérdezd meg a felhasználót, hogy ez mehet-e, illetve írd meg neki hogy miért kellene éppen azt bevezetni, és hogy mik a többi opciók.
- Ha HTML/CSS/JS változik, emeld a `sw.js` `CACHE` verzióját.
- Források UTF-8, LF.
