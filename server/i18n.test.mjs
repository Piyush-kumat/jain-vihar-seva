import test from 'node:test';
import assert from 'node:assert/strict';
import { STRINGS } from '../src/i18n.js';

const fields = text => (text.match(/\{\w+\}/g) || []).sort();
for (const locale of ['hi', 'mr']) {
  test(locale + ' has every English message and interpolation field', () => {
    const entries = STRINGS[locale];
    assert.deepEqual(Object.keys(entries).sort(), Object.keys(STRINGS.en).sort());
    for (const [key, text] of Object.entries(STRINGS.en)) {
      assert.ok(entries[key].trim(), key);
      assert.deepEqual(fields(entries[key]), fields(text), key);
    }
  });
}
