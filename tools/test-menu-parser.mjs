import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
const { parseMenu } = require('../menu-parser.js');
const here = dirname(fileURLToPath(import.meta.url));
const fixtures = JSON.parse(readFileSync(join(here, 'menu-parser-fixtures.json'), 'utf8'));
const samples = JSON.parse(readFileSync(join(here, 'menu-samples.json'), 'utf8'));

let failed = 0;
for (const fixture of fixtures) {
  const result = parseMenu(fixture.input);
  try {
    assert.deepEqual(result.courses.map((course) => course.type), fixture.types);
    assert.equal(result.searchableText, fixture.searchableText);
    if (fixture.searchTexts) {
      assert.deepEqual(result.searchItems.filter((item) => item.searchable).map((item) => item.text), fixture.searchTexts);
    }
    console.log('ok  ' + fixture.name);
  } catch (err) {
    failed++;
    console.error('FAIL ' + fixture.name);
    console.error('  input: ' + JSON.stringify(fixture.input));
    console.error('  got:   ' + JSON.stringify(result));
    console.error('  want:  ' + JSON.stringify({ types: fixture.types, searchableText: fixture.searchableText }));
  }
}

for (const name of samples) {
  const result = parseMenu(name);
  if (!result.courses.length || result.courses.some((course) => !course.text)) {
    failed++;
    console.error('FAIL minta: ' + JSON.stringify(name));
  }
}

if (failed) {
  console.error(`\n${failed} teszt sikertelen.`);
  process.exit(1);
}
console.log(`\n${fixtures.length} parser teszt és ${samples.length} valós minta sikeres.`);
