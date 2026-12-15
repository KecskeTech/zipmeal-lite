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
    'gyumolcsleves', 'halaszle', 'hideg',
  ];
  const MAIN = [
    'rantott', 'parolt', 'sult', 'fott', 'grillezett', 'rakott', 'toltott',
    'porkolt', 'paprikas', 'szelet', 'hus', 'hal', 'csirke', 'sertes', 'marha',
    'pulyka', 'tofu', 'sajt', 'teszta', 'fozelek', 'fasirt',
  ];
  const SIDE = [
    'rizs', 'burgonya', 'nokedli', 'galuska', 'koret', 'salata', 'zoldseg',
    'tartar', 'savanyu',
  ];
  // Erős desszertjelölők: a főétel-előtt is desszertnek számítanak.
  const DESSERT_STRONG = [
    'desszert', 'suti', 'torta', 'pite', 'puding', 'fagylalt', 'keksz',
    'muffin', 'palacsinta', 'retes', 'sutemeny', 'edesseg',
  ];
  // Gyenge jelölők: csak akkor desszert, ha nincs főétel/side jelölő.
  const DESSERT_WEAK = ['gyumolcs', 'turo'];
  const DRINK_PARTS = ['limonade', 'udito', 'gyumolcsle', 'szorp', 'ital'];
  const DRINK_WORDS = ['tea', 'kave', 'viz', 'tej'];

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

  function classify(text, index, total) {
    const folded = fold(text);
    if (isDrink(text)) return 'drink';
    if (includesAny(folded, SOUP)) return 'soup';
    if (includesAny(folded, DESSERT_STRONG)) return 'dessert';
    if (includesAny(folded, MAIN)) return 'main';
    if (includesAny(folded, SIDE)) return 'side';
    if (includesAny(folded, DESSERT_WEAK)) return 'dessert';
    return 'other';
  }

  function splitCourses(mealName) {
    return String(mealName == null ? '' : mealName)
      .split(/[,;\n]|\s+\/\s+/)
      .map((part) => part.replace(/\s+/g, ' ').trim())
      .filter(Boolean);
  }

  function parseMenu(mealName) {
    const parts = splitCourses(mealName);
    const courses = parts.map((text, index) => {
      const type = classify(text, index, parts.length);
      return { type, text, searchable: type !== 'drink' };
    });

    // Ha nincs főétel, a leghosszabb nem leves/desszert/ital szegmens legyen az.
    if (!courses.some((course) => course.type === 'main')) {
      let candidate = null;
      for (const course of courses) {
        if (course.type === 'soup' || course.type === 'dessert' || course.type === 'drink') continue;
        if (!candidate || course.text.length > candidate.text.length) candidate = course;
      }
      if (candidate) candidate.type = 'main';
    }

    return {
      courses,
      searchableText: courses
        .filter((course) => course.searchable)
        .map((course) => course.text)
        .join(', '),
    };
  }

  return { parseMenu };
});
