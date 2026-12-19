import test from 'node:test';
import assert from 'node:assert/strict';
import { STRINGS, translateServerError } from '../src/i18n.js';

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

test('profile server errors translate cleanly into Hindi and Marathi', () => {
  const cases = [
    ['That mobile number is already used by another account.', 'srv_number_taken'],
    ['Your current password is incorrect.', 'srv_current_password_wrong'],
    ['Enter your current password to save this change.', 'srv_current_password_required'],
    ['Too many attempts. Wait one minute.', 'srv_too_many_attempts'],
  ];
  for (const locale of ['hi', 'mr']) {
    for (const [message, key] of cases) {
      assert.equal(translateServerError(locale, message), STRINGS[locale][key]);
    }
  }
});

test('withdraw and participant removal server errors translate cleanly into Hindi and Marathi', () => {
  const cases = [
    ['You are not registered for this Vihar.', 'srv_not_registered'],
    ['This member is not registered for this Vihar.', 'srv_member_not_registered'],
    ['The organiser cannot withdraw from their own Vihar.', 'srv_organiser_withdraw'],
    ['The organiser cannot be removed from their own Vihar.', 'srv_organiser_remove'],
    ['You cannot withdraw after your attendance is verified.', 'srv_verified_withdraw'],
    ['Only admins can remove participants.', 'srv_admins_remove_only'],
  ];
  for (const locale of ['hi', 'mr']) {
    for (const [message, key] of cases) {
      assert.equal(translateServerError(locale, message), STRINGS[locale][key]);
    }
  }
});
