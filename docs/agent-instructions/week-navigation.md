# Navigáció

- `state.weekOffset` (0 = aktuális hét); `weekRangeForOffset()` ad hétfő/vasárnapot.
- `loadWeek(offset, force, {skipEmpty, dir, silent})`: `ensureMonthPayload` →
  `mergeWeekData`; ha `skipEmpty` és nincs étel (`dataHasMeals`) →
  `findMealWeek(offset, dir)` (max 52 hét).
- Nyilak/swipe: `navigatePeriod(dir)`. Heti nézetben `navigateWeek`,
  napi nézetben (`zm_v1_layout = day`) `navigateDay`: héten belül a következő/
  előző ételes napra lép (hétvégét/szünetet átugorja), hét határán a következő
  ételes hétre. A napi fejléc napot mutat; `state.dayIso` a kirajzolt nap.
- Induláskor, étkezőváltáskor, „Ma” gombnál, online visszatérésnél és offline
  cache-ből is `skipEmpty: true, dir: 1` fut. Módosítás után nem ugrik.
- Ha a keresett irányban nincs ételes hét, `findMealWeek` `null`: nem lépünk,
  `stayPinned` miatt ugyanabba az irányba tovább sem próbálkozunk.
- `state.weekOffset` csak tényleges kirajzoláskor íródik át.
- Kirajzolás után `prefetchNeighborWeeks(offset)` előtölti a szomszéd hónapokat;
  `monthPrefetch` deduplikál, hibát elnyel, offline nem indul.
- Hónaphatáron a szerver `dataNext`-je gyakran már tartalmazza a következő
  hónapot; `cachedMonthChunk` átemeli, nem indul új kérés.
- Mobilon a `#days` vízszintes swipe: balra következő, jobbra előző. Csak
  egyértelműen vízszintesnél; a záró kattintást capture fázisban elnyeli.
  `prefers-reduced-motion` esetén nincs animáció.
- `weekLoadSeq` véd a versenyhelyzet ellen.
- „Ma” gomb (`jumpToToday()`): `loadWeek(0)`, majd mai/legközelebbi kártyára
  görget. Napi nézetben elég a render.

## Csapdák

- Napot mindig `dayIso`/`dayKey`-jel számolj, ne `ymd` + 1.
- Üres hét döntése a megjelenítendő `mergeWeekData` adatból (`dataHasMeals`).
- Átugrás iránya paraméter (`dir`), ne a már átírt `weekOffset`-ból.
- Demó-ciklusban a dátumot (`new Date(d)`) rögzítsd.
