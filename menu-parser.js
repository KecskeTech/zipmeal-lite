/* ZiPMEAL Lite – menü-parser
 *
 * Copyright (C) 2026 KecskeTech
 * AGPL-3.0 (lásd LICENSE)
 *
 * AI nélkül bontja a zipmeal `mealName` mezőjét fogásokra. A szótár a
 * tipikus magyar menzanevekre épül; a bővítéshez elég a tömböket szerkeszteni.
 * Böngészőben `window.ZiPMEALMenu`, Node-ban `module.exports` alatt érhető el.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ZiPMEALMenu = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const SOUP = [
    'leves', 'kremleves', 'husleves', 'gulyasleves', 'zoldsegleves',
    'gyumolcsleves', 'halaszle', 'hideg', 'gulyas', 'hamisgulyas',
  ];
  const MAIN = [
    'rantott', 'parolt', 'sult', 'fott', 'grillezett', 'rakott', 'toltott',
    'porkolt', 'paprikas', 'szelet', 'hus', 'hal', 'csirke', 'sertes', 'marha',
    'pulyka', 'tofu', 'sajt', 'teszta', 'fozelek', 'fasirt', 'spagetti',
    'penne', 'fusilli', 'makaroni', 'nudli', 'metelt', 'csusza', 'pizza',
    'rizseshus', 'gyros', 'vagdalt', 'tokany', 'ragu', 'brassoi', 'virsli',
    'tojas', 'panirozott', 'pasztortarhonya', 'szekelykaposzta', 'chilis',
  ];
  const SIDE = [
    'rizs', 'burgonya', 'nokedli', 'galuska', 'koret', 'salata', 'zoldseg',
    'tartar', 'savanyu', 'kenyer', 'tarhonya', 'bulgur', 'rizibizi',
    'kenyerkocka', 'coleslaw', 'uborka', 'remoulade', 'kukorica', 'karotta',
    'dara', 'krokett',
  ];
  // Főétel-jelölők: ha van ilyen, a köret-szó ellenére is főétel.
  const MAIN_STRONG = [
    'hus', 'hal', 'csirke', 'sertes', 'marha', 'pulyka', 'tofu', 'sajt',
    'teszta', 'fozelek', 'fasirt', 'spagetti', 'penne', 'fusilli', 'makaroni',
    'nudli', 'metelt', 'csusza', 'pizza', 'rizseshus', 'gyros', 'vagdalt',
    'tokany', 'ragu', 'brassoi', 'virsli', 'tojas', 'pasztortarhonya',
    'szekelykaposzta', 'chilis', 'rakott', 'toltott', 'porkolt', 'paprikas',
    'szelet', 'rantott', 'panirozott', 'grillezett',
  ];
  // Erős desszertjelölők: a főétel-előtt is desszertnek számítanak.
  const DESSERT_STRONG = [
    'desszert', 'suti', 'torta', 'repatorta', 'pite', 'puding', 'fagylalt',
    'keksz', 'muffin', 'palacsinta', 'retes', 'sutemeny', 'edesseg', 'guba',
    'bukta', 'kalacs', 'batyu', 'aranygaluska', 'kokuszgolyo',
    'gesztenyerud', 'szaloncukor',
  ];
  // Gyenge jelölők: csak akkor desszert, ha nincs főétel/side jelölő.
  const DESSERT_WEAK = [
    'gyumolcs', 'turo', 'narancs', 'mandarin', 'banan', 'alma', 'szolo',
    'szilva', 'meggy', 'cseresznye', 'eper', 'barack', 'gomboc', 'porcukor',
  ];
  const DRINK_PARTS = [
    'limonade', 'udito', 'gyumolcsle', 'szorp', 'ital', 'gyumolcstea',
  ];
  const DRINK_WORDS = ['tea', 'kave', 'viz', 'tej'];
  const MERGE_QUALIFIERS = ['karajbol'];

  function fold(value) {
    return String(value == null ? '' : value)
      .toLocaleLowerCase('hu-HU')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function words(value) {
    return fold(value).split(/[^a-z0-9]+/).filter(Boolean);
  }

  function includesAny(folded, needles) {
    return needles.some((needle) => folded.includes(needle));
  }

  function hasWord(folded, list) {
    const set = new Set(words(folded));
    return list.some((word) => set.has(word));
  }

  function isDrink(text) {
    const folded = fold(text);
    // Egész szóként nézzük, hogy a „gyümölcsleves” ne legyen gyümölcslé.
    if (hasWord(folded, DRINK_PARTS)) return true;
    // A rövid szavakat is egész szóként nézzük, hogy a „tejföl” ne legyen ital.
    return hasWord(folded, DRINK_WORDS);
  }

  function isSoupGarnish(folded) {
    return folded === 'leves gyongy' || folded.includes('levesgyongy');
  }

  function isSideTopping(folded) {
    return folded === 'sajt szorat';
  }

  function isBreadName(folded) {
    return folded.includes('kenyer') && !folded.includes('kenyerkocka');
  }

  function classify(text, index, total) {
    const folded = fold(text);
    if (isDrink(text)) return 'drink';
    // A „Leves gyöngy” levesbetét, nem leves; a „Sajt szórat” pedig feltét.
    if (isSoupGarnish(folded) || isSideTopping(folded)) return 'side';
    if (includesAny(folded, SOUP)) return 'soup';
    if (hasWord(folded, DESSERT_STRONG) || folded.includes('turo rudi')) return 'dessert';
    // A „Párolt rizs”, „Főtt burgonya” köret, nem főétel, hiába főzési mód.
    if (includesAny(folded, SIDE) && !includesAny(folded, MAIN_STRONG)) return 'side';
    if (includesAny(folded, MAIN)) return 'main';
    if (includesAny(folded, SIDE)) return 'side';
    if (hasWord(folded, DESSERT_WEAK) || folded.includes('ontet')) return 'dessert';
    return 'other';
  }

  function splitCourses(mealName) {
    const parts = String(mealName == null ? '' : mealName)
      .split(/[,;\n]|\s+\/\s+/)
      .map((part) => part.replace(/\s+/g, ' ').trim())
      .filter(Boolean);
    // A „Párolt sertésszelet, karajból” típusú toldalékot az előző fogáshoz
    // csatoljuk, ne legyen belőle külön kereshető „karajból” link.
    return parts.reduce((out, part) => {
      if (MERGE_QUALIFIERS.includes(fold(part)) && out.length) {
        out[out.length - 1] += ', ' + part;
      } else {
        out.push(part);
      }
      return out;
    }, []);
  }

  function buildSearchItems(courses) {
    const items = [];
    let i = 0;
    while (i < courses.length) {
      const course = courses[i];
      if (course.type !== 'main') {
        items.push({ type: course.type, text: course.text, searchable: course.searchable });
        i += 1;
        continue;
      }
      // A főételhez hozzávesszük a mögötte álló köreteket/feltéteket, de a
      // kenyeret és a levesbetétet nem, és a desszertnél/italnál megállunk.
      const texts = [course.text];
      let j = i + 1;
      while (j < courses.length) {
        const next = courses[j];
        if (next.type !== 'side' && next.type !== 'other') break;
        const folded = fold(next.text);
        if (isBreadName(folded) || isSoupGarnish(folded)) break;
        texts.push(next.text);
        j += 1;
      }
      items.push({ type: 'main', text: texts.join(', '), searchable: true });
      i = j;
    }
    return items;
  }

  function parseMenu(mealName) {
    const parts = splitCourses(mealName);
    const courses = parts.map((text, index) => {
      const type = classify(text, index, parts.length);
      return { type, text, searchable: type !== 'drink' };
    });

    // Ha nincs főétel, a leghosszabb ismeretlen (other) szegmens legyen az.
    // Köretet/desszertet nem minősítünk át főétellé.
    if (!courses.some((course) => course.type === 'main')) {
      let candidate = null;
      for (const course of courses) {
        if (course.type !== 'other') continue;
        if (!candidate || course.text.length > candidate.text.length) candidate = course;
      }
      if (candidate) candidate.type = 'main';
    }

    return {
      courses,
      searchItems: buildSearchItems(courses),
      searchableText: courses
        .filter((course) => course.searchable)
        .map((course) => course.text)
        .join(', '),
    };
  }

  return { parseMenu, buildSearchItems };
});
