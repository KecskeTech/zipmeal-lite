# UI és kódstílus

- Nézetek: `showView('login' | 'diner' | 'main')`.
- `.day-card` határozottabb háttér/árnyék, mint `.week-group`; ne világosítsd vissza.
- Topbar csak a felhasználónevet mutatja; iskola/osztály nem.
- Login: `.login-features`, `.login-disclaimer`, `.login-vibecoded`.
- Toast: `setStatus()`; gombok tiltása `state.busy`/határidő alapján.
- Mobilon a hét/nap nyilak fixen a képernyő szélén, függőlegesen középen.
- Napi nézet: egy napkártya, menükártyák alul-felül, fix magasság, középre
  igazított tartalom; desktopon ne kelljen görgetni egy naphoz.

## Téma

- Sötét az alap (`data-theme="dark"`), világos `data-theme="light"`.
- Színek a `:root` tokenjeiből; világos felülírás `:root[data-theme="light"]`.
  Ne hardcode-olj világos színt; használd a tokent.
- A választást a fejléc inline szkriptje olvassa CSS előtt (`zm_theme`), nincs
  villanás. `initTheme()`/`setTheme()` a meta `theme-color`-t és a gombot kezeli.
- `#theme-toggle` fixen jobb alsó sarokban, minden nézetben.

## Stílus

- Vanilla JS, 2 szóköz, egyszerű idézőjel, pontosvessző, `const/let`, `?.`.
- Rövid magyar kommentek.
- Minden látható szöveg magyar, ékezetekkel.
