# app.js térkép

Célzott olvasáshoz. Sor helyett függvény/szekció; a sorokat `tools/map.sh` adja.

| Téma | Hol |
| --- | --- |
| Téma, tokenek, cache | `applyTheme`/`initTheme`, `store`, `cache`, `sessionCache` |
| Beállítások, V1/V2, heti/napi | `initSettingsMenu`, `syncLayoutSetting`, `initLayoutSetting`, `v1Layout`, `isDayView` |
| Keresés mód, parser | `setSearchMode`, `initSearchMode`, `searchMealCard`, `mealSearchCourses`, `menu-parser.js` |
| LLM fallback | `maybeParseMonthsWithAI`, `mealSearchCourses` cache-ág, `llm-parser.js` |
| AI ételválasztás | `ai-select.js`: auth UI, `aiBuildContext`, `aiRequest`, `aiRenderResults`, `aiApply` |
| Állapot, dátumok | `state`, `weekRangeForOffset`, `dayIso`, `dayKey`, `dayInfo`, `weekInfo` |
| API, hónap betöltés | `api`, `fetchMonth`, `ensureMonthPayload`, `mergeWeekData`, `loadWeek`, `payloadsForWeek`, `findMealWeek` |
| Render V1 | `renderDays`, `renderDayCard`, `mealGroupBlock`, `mealCard`, `dayBadge`, `deadlineChips` |
| Render V2 | `renderV2Week`, `renderV2Strip`, `renderV2DayCard`, `toggleV2Day`, `autoExpandV2` |
| Navigáció, swipe | `navigateWeek`, `navigateDay`, `navigatePeriod`, `jumpToToday`, `endWeekSwipe`, touch handlerek |
| Módosítás | `chooseMeal`, `cancelDay`, `uncancelDay`, `withBusy` |
| Session, demó | `startSession`, `restoreCachedSession`, `logout`, `ZiPMEALLite.demo` |
