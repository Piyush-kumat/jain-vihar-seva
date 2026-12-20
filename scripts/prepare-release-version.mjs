#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SEMVER_RE = /^v?(\d+)\.(\d+)\.(\d+)$/;

export function parseSemver(raw) {
  const match = SEMVER_RE.exec(String(raw ?? '').trim());
  if (!match) return null;
  return {
    major: Number.parseInt(match[1], 10),
    minor: Number.parseInt(match[2], 10),
    patch: Number.parseInt(match[3], 10),
  };
}

export function formatSemver({ major, minor, patch }) {
  return `${major}.${minor}.${patch}`;
}

export function compareSemver(a, b) {
  if (a.major !== b.major) return a.major > b.major ? 1 : -1;
  if (a.minor !== b.minor) return a.minor > b.minor ? 1 : -1;
  if (a.patch !== b.patch) return a.patch > b.patch ? 1 : -1;
  return 0;
}

export function computeVersionCode(version, minVersionCode = 1) {
  const parsed = typeof version === 'string' ? parseSemver(version) : version;
  if (!parsed) throw new Error(`Invalid semver version: ${version}`);
  // Strictly monotonic across patch (0..999), minor (0..99), and major bumps,
  // and well above legacy single-digit versionCodes (v1.7.0 used 8).
  const derived = parsed.major * 100000 + parsed.minor * 1000 + parsed.patch;
  return Math.max(Number(minVersionCode) || 1, derived);
}

export function computeNextRelease({
  appVersion,
  appVersionCode = 1,
  existingTags = [],
  requestedVersion = '',
}) {
  const tagSet = new Set(existingTags.map(t => String(t).trim()).filter(Boolean));

  let highestTag = null;
  for (const raw of tagSet) {
    if (!raw.startsWith('v')) continue;
    const parsed = parseSemver(raw);
    if (!parsed) continue;
    if (!highestTag || compareSemver(parsed, highestTag.parsed) > 0) {
      highestTag = { raw, parsed };
    }
  }

  const trimmedRequest = String(requestedVersion ?? '').trim();
  if (trimmedRequest) {
    const parsedReq = parseSemver(trimmedRequest);
    if (!parsedReq) {
      throw new Error(`Invalid requested version "${trimmedRequest}". Expected X.Y.Z (e.g. 1.8.0).`);
    }
    const version = formatSemver(parsedReq);
    const tag = `v${version}`;
    if (tagSet.has(tag)) {
      throw new Error(`Release tag ${tag} already exists. Choose a higher version or leave blank to auto-increment.`);
    }
    return {
      version,
      tag,
      versionCode: computeVersionCode(parsedReq, appVersionCode),
      previousTag: highestTag?.raw ?? null,
    };
  }

  const appParsed = parseSemver(appVersion) ?? { major: 1, minor: 0, patch: 0 };
  let chosen;
  if (!highestTag || (compareSemver(appParsed, highestTag.parsed) > 0 && !tagSet.has(`v${formatSemver(appParsed)}`))) {
    chosen = appParsed;
  } else {
    chosen = {
      major: highestTag.parsed.major,
      minor: highestTag.parsed.minor,
      patch: highestTag.parsed.patch + 1,
    };
    while (tagSet.has(`v${formatSemver(chosen)}`)) {
      chosen.patch += 1;
    }
  }

  const version = formatSemver(chosen);
  return {
    version,
    tag: `v${version}`,
    versionCode: computeVersionCode(chosen, appVersionCode),
    previousTag: highestTag?.raw ?? null,
  };
}

function readGitTags(cwd) {
  const out = execFileSync('git', ['tag', '-l', 'v*'], { cwd, encoding: 'utf8' });
  return out.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
}

function applyVersionToWorkspace(repoRoot, { version, versionCode }) {
  const appJsonPath = path.join(repoRoot, 'app.json');
  const pkgJsonPath = path.join(repoRoot, 'package.json');

  const appJson = JSON.parse(fs.readFileSync(appJsonPath, 'utf8'));
  appJson.expo.version = version;
  appJson.expo.android = { ...(appJson.expo.android || {}), versionCode };
  appJson.expo.ios = { ...(appJson.expo.ios || {}), buildNumber: String(versionCode) };
  fs.writeFileSync(appJsonPath, `${JSON.stringify(appJson, null, 2)}\n`);

  const pkgJson = JSON.parse(fs.readFileSync(pkgJsonPath, 'utf8'));
  pkgJson.version = version;
  fs.writeFileSync(pkgJsonPath, `${JSON.stringify(pkgJson, null, 2)}\n`);
}

function runCli() {
  const args = process.argv.slice(2);
  let shouldWrite = false;
  let requestedVersion = '';
  let githubOutputPath = '';

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--write') {
      shouldWrite = true;
    } else if (arg === '--requested') {
      requestedVersion = args[++i] ?? '';
    } else if (arg === '--github-output') {
      githubOutputPath = args[++i] ?? '';
    }
  }

  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const appJson = JSON.parse(fs.readFileSync(path.join(repoRoot, 'app.json'), 'utf8'));
  const existingTags = readGitTags(repoRoot);

  const release = computeNextRelease({
    appVersion: appJson?.expo?.version,
    appVersionCode: appJson?.expo?.android?.versionCode ?? 1,
    existingTags,
    requestedVersion,
  });

  if (shouldWrite) {
    applyVersionToWorkspace(repoRoot, release);
  }

  if (githubOutputPath) {
    const lines = [
      `version=${release.version}`,
      `tag=${release.tag}`,
      `version_code=${release.versionCode}`,
      `previous_tag=${release.previousTag ?? ''}`,
    ].join('\n');
    fs.appendFileSync(githubOutputPath, `${lines}\n`);
  }

  console.log(
    `Prepared release ${release.tag} (versionCode ${release.versionCode}, previous ${release.previousTag ?? 'none'})`,
  );
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  runCli();
}
