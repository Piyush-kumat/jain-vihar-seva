import test from 'node:test';
import assert from 'node:assert/strict';
import configure from '../app.config.js';

test('store builds require an explicit HTTPS service origin', t => {
  const env = { ...process.env, EAS_BUILD_PROFILE: 'production' };
  const original = process.env;
  t.after(() => { process.env = original; });
  process.env = env;
  const config = { name: 'Vihar Hub' };
  for (const value of ['', 'http://127.0.0.1:8097', 'https://localhost', 'https://192.168.1.1', 'https://service.example.org/path']) {
    env.EXPO_PUBLIC_VRHUB_API = value;
    assert.throws(() => configure({ config }), /EXPO_PUBLIC_VRHUB_API/);
  }
  env.EXPO_PUBLIC_VRHUB_API = 'https://service.example.org';
  assert.equal(configure({ config }), config);
});
