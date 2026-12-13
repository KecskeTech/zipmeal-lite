# API és dátumok

## API (`https://zipmeal.hu/api`)

- `POST /users/token` → `{access_token, refresh_token}`
- `POST /users/refresh-token` → új tokenpár (access ~4 óra, refresh ~31 nap)
- `GET /users/details`, `GET /users/diner-info`
- `POST /users/orders` `{cardId, startMonth: "YYYYMM", advance}`
- `POST /users/choose-meal`, `/users/cancel-meals`, `/users/add-meal`

## Dátum-csapda

`mealDate`/`orderDate` a helyi napot 23:00 UTC-kor jelöli: `2026-11-01T23:00Z`
= november 2. A napot a készülék helyi idejéből vedd (`dayIso`, `dayKey`).
Ne adj +1 napot a UTC dátumhoz: nyáron elcsúszik, rossz hétre kerül.

- `ymd(iso)` → UTC `YYYYMMDD`, csak tartalék.
- `dayIso(iso)` → helyi `YYYY-MM-DD`; `dayKey(iso)` → helyi `YYYYMMDD`.
- `apiDayKey(day, order)` a módosító body-ba a rendelés helyi napja. A régi UTC
  dátum 403-at adott.

## Ékezetek

A fájlok UTF-8-asak. Az ékezetes stringek logika részei (`mealVariant()` a
`"Ebéd A"` feliratot vágja), ne írd át ASCII-ra.
