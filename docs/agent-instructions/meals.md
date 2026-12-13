# Étkezés-csoportok

- `mealDict` a `mealType` → `breakfast | lunch | dinner (+brunch/snack)` map.
  `mergeWeekData()` gyűjti a hónapokból és `ordersNext`-ből.
- `MEAL_GROUPS` adja a sorrendet és a magyar feliratot.
- `mealGroupOf(mealType)` a `mealDict` alapján; tartalék a magyar név kezdete.
- `mealVariant(mealType)` → `"Ebéd A"` = `"A"`, `"Reggeli"` = `""`; ez megy a
  `choose-meal` `menu` mezőjébe (üresnél `"A"`).
- `dayInfo(key)` → `{dateKey, iso, order, groups:[{key,label,menus,order}]}`.
  A nap `order` az ebéd (lemondás), a csoport `order` a választás.
- A kártyán mindig van ebéd; reggeli/vacsora csak ha van menü/rendelés.
- Render: `renderDayCard()` → `mealGroupBlock()` → `mealCard()`.
