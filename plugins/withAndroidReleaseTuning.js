const { withAppBuildGradle, withGradleProperties } = require('expo/config-plugins');

const BASE_GRADLE_PROPERTIES = [
  ['android.enableMinifyInReleaseBuilds', 'true'],
  ['android.enableShrinkResourcesInReleaseBuilds', 'true'],
  ['expo.gif.enabled', 'false'],
  ['expo.webp.enabled', 'false'],
];

const SLIM_APK_GRADLE_PROPERTIES = [
  ['reactNativeArchitectures', 'armeabi-v7a,arm64-v8a'],
  ['expo.useLegacyPackaging', 'true'],
];

const RESOURCE_CONFIGS_STATEMENT = 'resourceConfigurations += ["en", "hi", "mr"]';

function upsertGradleProperty(items, key, value) {
  let found = false;
  for (const item of items) {
    if (item && item.type === 'property' && item.key === key) {
      item.value = value;
      found = true;
    }
  }
  if (!found) {
    items.push({ type: 'property', key, value });
  }
}

function findBlockEnd(contents, openBraceIndex) {
  let depth = 0;
  let inSingle = false;
  let inDouble = false;
  let inLineComment = false;
  let inBlockComment = false;

  for (let i = openBraceIndex; i < contents.length; i++) {
    const ch = contents[i];
    const next = contents[i + 1];

    if (inLineComment) {
      if (ch === '\n') inLineComment = false;
      continue;
    }
    if (inBlockComment) {
      if (ch === '*' && next === '/') {
        inBlockComment = false;
        i++;
      }
      continue;
    }
    if (inSingle) {
      if (ch === '\\') {
        i++;
        continue;
      }
      if (ch === "'") inSingle = false;
      continue;
    }
    if (inDouble) {
      if (ch === '\\') {
        i++;
        continue;
      }
      if (ch === '"') inDouble = false;
      continue;
    }

    if (ch === '/' && next === '/') {
      inLineComment = true;
      i++;
      continue;
    }
    if (ch === '/' && next === '*') {
      inBlockComment = true;
      i++;
      continue;
    }
    if (ch === "'") {
      inSingle = true;
      continue;
    }
    if (ch === '"') {
      inDouble = true;
      continue;
    }
    if (ch === '{') {
      depth++;
    } else if (ch === '}') {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function addResourceConfigurations(contents) {
  const match = /^([ \t]*)defaultConfig\s*\{/m.exec(contents);
  if (!match) return contents;

  const blockIndent = match[1];
  const openBraceIndex = match.index + match[0].length - 1;
  const closeBraceIndex = findBlockEnd(contents, openBraceIndex);
  if (closeBraceIndex === -1) return contents;

  const blockBody = contents.slice(openBraceIndex + 1, closeBraceIndex);
  if (/^\s*resourceConfigurations\b/m.test(blockBody)) {
    return contents;
  }

  const innerIndentMatch = /\n([ \t]+)\S/.exec(blockBody);
  const innerIndent = innerIndentMatch ? innerIndentMatch[1] : `${blockIndent}    `;
  const lineStart = contents.lastIndexOf('\n', closeBraceIndex) + 1;

  if (lineStart <= openBraceIndex) {
    const insertion = `\n${innerIndent}${RESOURCE_CONFIGS_STATEMENT}\n${blockIndent}`;
    return contents.slice(0, closeBraceIndex) + insertion + contents.slice(closeBraceIndex);
  }

  const insertion = `${innerIndent}${RESOURCE_CONFIGS_STATEMENT}\n`;
  return contents.slice(0, lineStart) + insertion + contents.slice(lineStart);
}

module.exports = function withAndroidReleaseTuning(config) {
  config = withGradleProperties(config, modConfig => {
    for (const [key, value] of BASE_GRADLE_PROPERTIES) {
      upsertGradleProperty(modConfig.modResults, key, value);
    }
    if (process.env.VRHUB_APK_SLIM === '1') {
      for (const [key, value] of SLIM_APK_GRADLE_PROPERTIES) {
        upsertGradleProperty(modConfig.modResults, key, value);
      }
    }
    return modConfig;
  });

  config = withAppBuildGradle(config, modConfig => {
    if (modConfig.modResults.language !== 'groovy') {
      return modConfig;
    }
    modConfig.modResults.contents = addResourceConfigurations(modConfig.modResults.contents);
    return modConfig;
  });

  return config;
};
