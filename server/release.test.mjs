import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import configure from '../app.config.js';
import { computeNextRelease, computeVersionCode } from '../scripts/prepare-release-version.mjs';

const require = createRequire(import.meta.url);
const withAndroidReleaseTuning = require('../plugins/withAndroidReleaseTuning.js');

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

test('auto-versioning increments patch from highest git tag without colliding', () => {
  const next = computeNextRelease({
    appVersion: '1.7.0',
    appVersionCode: 8,
    existingTags: ['v1.0.0', 'v1.6.0', 'v1.7.0'],
  });
  assert.equal(next.version, '1.7.1');
  assert.equal(next.tag, 'v1.7.1');
  assert.equal(next.versionCode, 107001);
  assert.equal(next.previousTag, 'v1.7.0');

  const second = computeNextRelease({
    appVersion: '1.7.0',
    appVersionCode: 8,
    existingTags: ['v1.7.0', 'v1.7.1'],
  });
  assert.equal(second.version, '1.7.2');
  assert.equal(second.versionCode, 107002);
  assert.ok(second.versionCode > next.versionCode);
});

test('auto-versioning honors manual higher app.json bump and explicit requests', () => {
  const bumped = computeNextRelease({
    appVersion: '1.8.0',
    appVersionCode: 9,
    existingTags: ['v1.7.0', 'v1.7.1'],
  });
  assert.equal(bumped.version, '1.8.0');
  assert.equal(bumped.tag, 'v1.8.0');
  assert.equal(bumped.versionCode, 108000);
  assert.ok(bumped.versionCode > computeVersionCode('1.7.1', 8));

  const explicit = computeNextRelease({
    appVersion: '1.7.0',
    appVersionCode: 8,
    existingTags: ['v1.7.0', 'v1.7.1'],
    requestedVersion: '2.0.0',
  });
  assert.equal(explicit.version, '2.0.0');
  assert.equal(explicit.tag, 'v2.0.0');
  assert.equal(explicit.versionCode, 200000);

  assert.throws(
    () =>
      computeNextRelease({
        appVersion: '1.7.0',
        appVersionCode: 8,
        existingTags: ['v1.7.0'],
        requestedVersion: '1.7.0',
      }),
    /already exists/,
  );
});

test('android release plugin strips debug signing only in buildTypes.release', () => {
  const sampleGradle = `
android {
    buildTypes {
        debug {
            signingConfig signingConfigs.debug
        }
        release {
            signingConfig signingConfigs.debug
            minifyEnabled enableMinifyInReleaseBuilds
        }
    }
}
`;
  const once = withAndroidReleaseTuning.stripDebugSigningFromRelease(sampleGradle);
  assert.match(once, /debug \{\n\s+signingConfig signingConfigs\.debug/);
  assert.match(once, /release \{\n\s+signingConfig null/);
  // Idempotent on second run
  assert.equal(withAndroidReleaseTuning.stripDebugSigningFromRelease(once), once);
});
