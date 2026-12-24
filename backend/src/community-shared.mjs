import { check, field, optionalText } from './rules.mjs';

export const ANDROID_PACKAGE = 'com.piyushkumat.jainviharseva';
export const ANDROID_SHA256 =
  'F4:29:F0:0C:AC:86:E2:47:A3:F6:76:B7:1B:D1:A8:62:D4:63:C6:1C:FF:15:32:CE:DB:3E:A6:8B:11:D9:9F:E6';
export const APK_RELEASE_URL = 'https://github.com/Piyush-kumat/jain-vihar-seva/releases/latest';

export const ASSET_LINKS = [
  {
    relation: ['delegate_permission/common.handle_all_urls'],
    target: {
      namespace: 'android_app',
      package_name: ANDROID_PACKAGE,
      sha256_cert_fingerprints: [ANDROID_SHA256],
    },
  },
];

export const SAINT_CATEGORIES = ['sadhu', 'sadhvi'];

export function validateSaintCategory(value) {
  if (value === undefined || value === null || value === '') return 'sadhu';
  check(typeof value === 'string', 'Choose Sadhu Ji or Sadhvi Ji.');
  const normalized = value.trim().toLowerCase();
  check(SAINT_CATEGORIES.includes(normalized), 'Choose Sadhu Ji or Sadhvi Ji.');
  return normalized;
}

export function saintProfileFields(body, orderAndCityLimit = 100) {
  return {
    name: field(body.name, 'the saint name', 150),
    category: validateSaintCategory(body.category),
    order: optionalText(body.order, 'the order', orderAndCityLimit),
    city: optionalText(body.city, 'the city', orderAndCityLimit),
    note: optionalText(body.note, 'the note', 1500),
  };
}

/**
 * Validates and decodes an image data URL (JPEG, PNG, WebP).
 * - minBytes defaults to 256 (avatars/saints); vihar group photos may pass 1025.
 * - maxBytes defaults to 850_000 (saints/vihars); avatars pass 512_000.
 */
export function parseImageDataUrl(dataUrl, maxBytes = 850_000, minBytes = 256) {
  check(typeof dataUrl === 'string', 'Choose a JPEG, PNG or WebP photo.');
  const match = /^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  check(match, 'Choose a JPEG, PNG or WebP photo.');
  const mime = match[1] === 'jpg' ? 'image/jpeg' : 'image/' + match[1];
  const b64 = match[2];
  const estimatedMaxBytes = Math.ceil((b64.length * 3) / 4);
  check(estimatedMaxBytes <= maxBytes + 3, 'That photo is too large. Try a smaller one.', 413);
  let bytes;
  try {
    bytes = Uint8Array.from(atob(b64), ch => ch.charCodeAt(0));
  } catch {
    check(false, 'Choose a valid photo.');
  }
  check(bytes.length >= minBytes, 'Choose a valid photo.');
  check(bytes.length <= maxBytes, 'That photo is too large. Try a smaller one.', 413);
  return { mime, bytes };
}

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const SLOT_LABELS = {
  morning: 'Morning',
  afternoon: 'Afternoon',
  evening: 'Evening',
};

const STATUS_LABELS = {
  active: 'Active',
  planned: 'Planned',
  completed: 'Completed',
};

function formatSaintLine(label, name, count) {
  const cleanName = typeof name === 'string' ? name.trim() : '';
  const hasCount = Number.isInteger(count) && count > 0;
  if (!cleanName && !hasCount) return '';
  if (cleanName && hasCount) return `${label}: ${cleanName} (${count})`;
  if (cleanName) return `${label}: ${cleanName}`;
  return `${label}: ${count}`;
}

export function renderPublicViharHtml(vihar, origin = 'https://vihar-hub.app') {
  const encodedId = encodeURIComponent(vihar.id);
  const schemeUrl = `jainviharseva://vihar/${encodedId}`;
  const intentUrl = `intent://vihar/${encodedId}#Intent;scheme=jainviharseva;package=${ANDROID_PACKAGE};end`;
  const canonicalOrigin = String(origin || '').replace(/\/+$/, '');
  const canonicalUrl = `${canonicalOrigin}/v/${encodedId}`;

  const routeText = `${vihar.startCity} → ${vihar.destination}`;
  const distanceText =
    typeof vihar.distanceKm === 'number' && vihar.distanceKm > 0
      ? `${Number(vihar.distanceKm.toFixed(2))} km`
      : '';
  const dateText =
    vihar.startDate === vihar.endDate
      ? vihar.startDate
      : `${vihar.startDate} to ${vihar.endDate}`;
  const slotLabel = SLOT_LABELS[vihar.startSlot] || '';
  const statusLabel = STATUS_LABELS[vihar.status] || 'Planned';
  const sadhuLine = formatSaintLine('Sadhu Ji', vihar.sadhuName, vihar.sadhuCount);
  const sadhviLine = formatSaintLine('Sadhvi Ji', vihar.sadhviName, vihar.sadhviCount);
  const sanghText = typeof vihar.sanghName === 'string' ? vihar.sanghName.trim() : '';

  const descParts = [
    distanceText ? `${routeText} (${distanceText})` : routeText,
    slotLabel ? `${dateText} · ${slotLabel}` : dateText,
    sadhuLine,
    sadhviLine,
    sanghText,
  ].filter(Boolean);
  const ogTitle = `${vihar.title} · Vihar Hub`;
  const ogDescription = descParts.join(' · ');

  const detailRows = [
    ['Route', distanceText ? `${routeText} · ${distanceText}` : routeText],
    ['Dates & Session', slotLabel ? `${dateText} · ${slotLabel}` : dateText],
    sadhuLine ? ['Sadhu Ji', sadhuLine.replace(/^Sadhu Ji:\s*/, '')] : null,
    sadhviLine ? ['Sadhvi Ji', sadhviLine.replace(/^Sadhvi Ji:\s*/, '')] : null,
    sanghText ? ['Sangh', sanghText] : null,
  ].filter(Boolean);

  const rowsHtml = detailRows
    .map(
      ([label, val]) =>
        `<div class="row"><div class="label">${escapeHtml(label)}</div><div class="value">${escapeHtml(val)}</div></div>`,
    )
    .join('');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(ogTitle)}</title>
  <meta name="description" content="${escapeHtml(ogDescription)}">
  <meta property="og:title" content="${escapeHtml(ogTitle)}">
  <meta property="og:description" content="${escapeHtml(ogDescription)}">
  <meta property="og:type" content="website">
  <meta property="og:url" content="${escapeHtml(canonicalUrl)}">
  <meta property="og:site_name" content="Vihar Hub">
  <meta name="theme-color" content="#C85A17">
  <style>
    :root { color-scheme: light; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      min-height: 100vh;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background: linear-gradient(160deg, #FDF6EC 0%, #F7E8D2 100%);
      color: #241914;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 20px;
    }
    .card {
      width: 100%;
      max-width: 480px;
      background: #FFFDF9;
      border: 1px solid #ECD8BE;
      border-radius: 20px;
      padding: 24px;
      box-shadow: 0 14px 40px rgba(96, 48, 12, 0.12);
    }
    .brand {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      margin-bottom: 16px;
    }
    .brand-name {
      font-size: 13px;
      font-weight: 700;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: #B45309;
    }
    .status {
      display: inline-block;
      padding: 4px 10px;
      border-radius: 999px;
      font-size: 12px;
      font-weight: 600;
      background: #FEF3C7;
      color: #92400E;
    }
    .status-active { background: #DCFCE7; color: #166534; }
    .status-completed { background: #E7E5E4; color: #44403C; }
    h1 {
      margin: 0 0 18px;
      font-size: 24px;
      line-height: 1.25;
      color: #1F1611;
    }
    .details {
      border-top: 1px solid #F1E3CE;
      border-bottom: 1px solid #F1E3CE;
      padding: 12px 0;
      margin-bottom: 20px;
    }
    .row {
      padding: 8px 0;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .label {
      font-size: 12px;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: #8C6D52;
    }
    .value {
      font-size: 15px;
      font-weight: 500;
      color: #241914;
      word-break: break-word;
    }
    .actions {
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .btn {
      display: block;
      width: 100%;
      text-align: center;
      text-decoration: none;
      padding: 14px 18px;
      border-radius: 12px;
      font-size: 15px;
      font-weight: 600;
    }
    .btn-primary {
      background: #C85A17;
      color: #FFFFFF;
    }
    .btn-secondary {
      background: #F5E8D6;
      color: #5C3415;
    }
    .alt-link {
      text-align: center;
      font-size: 13px;
      color: #7A5B42;
      margin-top: 6px;
    }
    .alt-link a {
      color: #B45309;
      text-decoration: underline;
    }
  </style>
</head>
<body>
  <main class="card">
    <div class="brand">
      <span class="brand-name">Vihar Hub</span>
      <span class="status status-${escapeHtml(vihar.status)}">${escapeHtml(statusLabel)}</span>
    </div>
    <h1>${escapeHtml(vihar.title)}</h1>
    <div class="details">${rowsHtml}</div>
    <div class="actions">
      <a id="open-app-btn" class="btn btn-primary" href="${escapeHtml(intentUrl)}" data-intent-url="${escapeHtml(intentUrl)}" data-scheme-url="${escapeHtml(schemeUrl)}">Open in Vihar Hub App</a>
      <a class="btn btn-secondary" href="${escapeHtml(APK_RELEASE_URL)}" rel="noopener noreferrer">Download Android APK</a>
    </div>
    <p class="alt-link">App installed? <a href="${escapeHtml(schemeUrl)}">Open directly</a></p>
  </main>
  <script>
    (function () {
      var ua = navigator.userAgent || '';
      var isAndroid = /Android/i.test(ua);
      var isIOS = /iPhone|iPad|iPod/i.test(ua);
      var btn = document.getElementById('open-app-btn');
      if (!btn) return;
      var intentUrl = btn.getAttribute('data-intent-url');
      var schemeUrl = btn.getAttribute('data-scheme-url');
      if (isAndroid && intentUrl) {
        btn.setAttribute('href', intentUrl);
        setTimeout(function () { window.location.href = intentUrl; }, 120);
      } else if (isIOS && schemeUrl) {
        btn.setAttribute('href', schemeUrl);
        setTimeout(function () { window.location.href = schemeUrl; }, 120);
      }
    })();
  </script>
</body>
</html>`;
}

export function renderNotFoundViharHtml() {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Vihar Not Found · Vihar Hub</title>
  <meta name="robots" content="noindex">
  <meta name="theme-color" content="#C85A17">
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      min-height: 100vh;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background: linear-gradient(160deg, #FDF6EC 0%, #F7E8D2 100%);
      color: #241914;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 20px;
    }
    .card {
      width: 100%;
      max-width: 440px;
      background: #FFFDF9;
      border: 1px solid #ECD8BE;
      border-radius: 20px;
      padding: 24px;
      text-align: center;
      box-shadow: 0 14px 40px rgba(96, 48, 12, 0.12);
    }
    .brand { font-size: 13px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; color: #B45309; }
    h1 { margin: 12px 0 8px; font-size: 22px; }
    p { margin: 0 0 20px; color: #6B5340; font-size: 15px; line-height: 1.5; }
    .btn {
      display: inline-block;
      text-decoration: none;
      padding: 12px 20px;
      border-radius: 12px;
      font-size: 15px;
      font-weight: 600;
      background: #C85A17;
      color: #FFFFFF;
    }
  </style>
</head>
<body>
  <main class="card">
    <div class="brand">Vihar Hub</div>
    <h1>Vihar not found</h1>
    <p>This Vihar link may have been removed or is no longer available.</p>
    <a class="btn" href="${escapeHtml(APK_RELEASE_URL)}" rel="noopener noreferrer">Download Android APK</a>
  </main>
</body>
</html>`;
}
