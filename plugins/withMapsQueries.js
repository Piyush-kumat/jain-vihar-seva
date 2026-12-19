const { withAndroidManifest } = require('expo/config-plugins');

const MAPS_PACKAGE = 'com.google.android.apps.maps';
const VIEW_ACTION = 'android.intent.action.VIEW';
const BROWSABLE_CATEGORY = 'android.intent.category.BROWSABLE';

const REQUIRED_INTENTS = [
  { scheme: 'https', browsable: true },
  { scheme: 'http', browsable: true },
  { scheme: 'geo', browsable: false },
  { scheme: 'google.navigation', browsable: false },
];

function hasPackageQuery(queries, pkgName) {
  return (queries.package || []).some(p => p?.$?.['android:name'] === pkgName);
}

function hasIntentQuery(queries, { scheme, browsable }) {
  return (queries.intent || []).some(intent => {
    const actions = (intent.action || []).map(a => a?.$?.['android:name']);
    const categories = (intent.category || []).map(c => c?.$?.['android:name']);
    const schemes = (intent.data || []).map(d => d?.$?.['android:scheme']);
    if (!actions.includes(VIEW_ACTION) || !schemes.includes(scheme)) return false;
    if (browsable && !categories.includes(BROWSABLE_CATEGORY)) return false;
    return true;
  });
}

module.exports = function withMapsQueries(config) {
  return withAndroidManifest(config, modConfig => {
    const manifest = modConfig.modResults.manifest;
    if (!Array.isArray(manifest.queries) || manifest.queries.length === 0) {
      manifest.queries = [{}];
    }
    const queries = manifest.queries[0];

    if (!hasPackageQuery(queries, MAPS_PACKAGE)) {
      queries.package = queries.package || [];
      queries.package.push({ $: { 'android:name': MAPS_PACKAGE } });
    }

    queries.intent = queries.intent || [];
    for (const spec of REQUIRED_INTENTS) {
      if (hasIntentQuery(queries, spec)) continue;
      const entry = {
        action: [{ $: { 'android:name': VIEW_ACTION } }],
        data: [{ $: { 'android:scheme': spec.scheme } }],
      };
      if (spec.browsable) {
        entry.category = [{ $: { 'android:name': BROWSABLE_CATEGORY } }];
      }
      queries.intent.push(entry);
    }

    return modConfig;
  });
};
