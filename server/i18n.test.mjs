import test from 'node:test';
import assert from 'node:assert/strict';
import { STRINGS, translatePlural, translateServerError } from '../src/i18n.js';

const fields = text => (text.match(/\{\w+\}/g) || []).sort();
const hasEmoji = text => /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(text);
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

test('no locale string contains emojis', () => {
  for (const [locale, entries] of Object.entries(STRINGS)) {
    for (const [key, text] of Object.entries(entries)) {
      assert.equal(hasEmoji(text), false, `${locale}.${key} contains emoji`);
    }
  }
});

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

test('sadhu, sadhvi and start-slot server errors translate cleanly into Hindi and Marathi', () => {
  const cases = [
    ['Check the Sadhu name.', 'val_sadhu_name'],
    ['Enter the number of Sadhus (1–500).', 'val_sadhu_count'],
    ['Check the Sadhvi name.', 'val_sadhvi_name'],
    ['Enter the number of Sadhvis (1–500).', 'val_sadhvi_count'],
    ['Choose Morning, Afternoon or Evening for Vihar start time.', 'val_start_slot'],
  ];
  for (const locale of ['hi', 'mr']) {
    for (const [message, key] of cases) {
      assert.equal(translateServerError(locale, message), STRINGS[locale][key]);
    }
  }
});

test('sadhu_count_value and sadhvi_count_value pluralise cleanly across locales', () => {
  assert.equal(translatePlural('en', 'sadhu_count_value', 1), '1 Sadhu');
  assert.equal(translatePlural('en', 'sadhu_count_value', 5), '5 Sadhus');
  assert.equal(translatePlural('hi', 'sadhu_count_value', 1), '1 साधु');
  assert.equal(translatePlural('hi', 'sadhu_count_value', 5), '5 साधु');
  assert.equal(translatePlural('mr', 'sadhu_count_value', 1), '1 साधू');
  assert.equal(translatePlural('mr', 'sadhu_count_value', 5), '5 साधू');

  assert.equal(translatePlural('en', 'sadhvi_count_value', 1), '1 Sadhvi');
  assert.equal(translatePlural('en', 'sadhvi_count_value', 5), '5 Sadhvis');
  assert.equal(translatePlural('hi', 'sadhvi_count_value', 1), '1 साध्वी');
  assert.equal(translatePlural('hi', 'sadhvi_count_value', 5), '5 साध्वी');
  assert.equal(translatePlural('mr', 'sadhvi_count_value', 1), '1 साध्वी');
  assert.equal(translatePlural('mr', 'sadhvi_count_value', 5), '5 साध्वी');
});

test('sadhu and sadhvi strings remain strictly separated', () => {
  for (const [locale, entries] of Object.entries(STRINGS)) {
    for (const [key, text] of Object.entries(entries)) {
      if (/(?:sadhu|sadhvi)/i.test(key) && key !== 'val_sadhu_or_sadhvi') {
        assert.equal(text.includes('/'), false, `${locale}.${key} should not merge Sadhu and Sadhvi: ${text}`);
      }
    }
  }
});

test('completion, saint photo, and category server errors translate cleanly into Hindi and Marathi', () => {
  const cases = [
    ['Only admins can mark a Vihar completed.', 'srv_admins_complete_only'],
    ['Only admins can edit saints.', 'srv_admins_saint_edit_only'],
    ['Only admins can update saint photos.', 'srv_admins_saint_photo_only'],
    ['Choose Sadhu Ji or Sadhvi Ji.', 'srv_saint_category_required'],
    ['This Vihar is already completed.', 'srv_vihar_already_completed'],
  ];
  for (const locale of ['hi', 'mr']) {
    for (const [message, key] of cases) {
      assert.equal(translateServerError(locale, message), STRINGS[locale][key]);
    }
  }
});
