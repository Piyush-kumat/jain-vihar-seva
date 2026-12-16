// Public feed bridge (read-only, no secrets).
//
// Optional path to the JVS backend: the Expo client fetches a public,
// unauthenticated snapshot from GET {EXPO_PUBLIC_API_URL}/api/public so the app
// can show upcoming Vihars and announcements before a user logs in.
//
// Enable it by setting EXPO_PUBLIC_API_URL in .env (for example
// EXPO_PUBLIC_API_URL=https://api.example.org). Expo inlines EXPO_PUBLIC_*
// values into the JS bundle at build time, so this value is PUBLIC - never put
// API keys, tokens or credentials in it. This request sends no auth header and
// no cookies.
//
// The response is treated as untrusted: every field is checked and coerced, and
// malformed entries are dropped instead of crashing the UI.

const REQUEST_TIMEOUT_MS = 8000;
const MAX_VIHARS = 200;
const MAX_NOTIFICATIONS = 200;

const apiBaseUrl = String(process.env.EXPO_PUBLIC_API_URL || '')
  .trim()
  .replace(/\/+$/, '');

// False keeps the app in Demo Mode (local seed data only).
export const publicFeedEnabled = apiBaseUrl.length > 0;

function asText(value) {
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return '';
}

function asDistanceKm(value) {
  const km = typeof value === 'number' ? value : Number.parseFloat(value);
  return Number.isFinite(km) && km >= 0 ? km : null;
}

function abortError() {
  const error = new Error('Public feed request was aborted.');
  error.name = 'AbortError';
  return error;
}

function normalizeVihar(entry) {
  if (!entry || typeof entry !== 'object') return null;
  const id = asText(entry.id);
  const title = asText(entry.title);
  if (!id || !title) return null;
  return {
    id,
    title,
    startCity: asText(entry.startCity),
    destination: asText(entry.destination),
    startDate: asText(entry.startDate),
    endDate: asText(entry.endDate),
    status: asText(entry.status),
    approvalStatus: asText(entry.approvalStatus),
    distanceKm: asDistanceKm(entry.distanceKm),
  };
}

function normalizeNotification(entry) {
  if (!entry || typeof entry !== 'object') return null;
  const id = asText(entry.id);
  const title = asText(entry.title);
  if (!id || !title) return null;
  return {
    id,
    title,
    body: asText(entry.body),
    createdAt: asText(entry.createdAt),
  };
}

function normalizeList(list, normalizeEntry, limit) {
  if (!Array.isArray(list)) return [];
  const result = [];
  for (const entry of list) {
    if (result.length >= limit) break;
    const item = normalizeEntry(entry);
    if (item) result.push(item);
  }
  return result;
}

function normalizeFeed(payload) {
  const source = payload && typeof payload === 'object' ? payload : {};
  return {
    vihars: normalizeList(source.vihars, normalizeVihar, MAX_VIHARS),
    notifications: normalizeList(source.notifications, normalizeNotification, MAX_NOTIFICATIONS),
  };
}

/**
 * Fetch the public feed.
 *
 * @param {{ signal?: AbortSignal }} [options] optional caller abort signal
 * @returns {Promise<{ vihars: Array<object>, notifications: Array<object> }>}
 * @throws {Error} when the feed is not configured, times out, fails, or returns
 *   invalid JSON. Callers should gate on publicFeedEnabled first.
 */
export async function fetchPublicFeed({ signal } = {}) {
  if (!publicFeedEnabled) {
    throw new Error('Public feed is not configured: set EXPO_PUBLIC_API_URL.');
  }
  if (signal && signal.aborted) throw abortError();

  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, REQUEST_TIMEOUT_MS);

  const onAbort = () => controller.abort();
  if (signal && typeof signal.addEventListener === 'function') {
    signal.addEventListener('abort', onAbort);
  }

  try {
    const response = await fetch(`${apiBaseUrl}/api/public`, {
      method: 'GET',
      credentials: 'omit',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });

    if (!response.ok) {
      throw new Error(`Public feed request failed (HTTP ${response.status}).`);
    }

    let payload;
    try {
      payload = await response.json();
    } catch {
      throw new Error('Public feed returned invalid JSON.');
    }

    return normalizeFeed(payload);
  } catch (error) {
    if (timedOut) {
      throw new Error(`Public feed request timed out after ${REQUEST_TIMEOUT_MS}ms.`);
    }
    throw error;
  } finally {
    clearTimeout(timer);
    if (signal && typeof signal.removeEventListener === 'function') {
      signal.removeEventListener('abort', onAbort);
    }
  }
}
