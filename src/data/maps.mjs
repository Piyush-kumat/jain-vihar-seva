// Pure map geometry, Google Maps URL parsing/building, and backend maps API
// helpers. Zero React Native imports so both Metro (mobile) and Node tests can
// import this module directly.

const GOOGLE_TLD = '(?:com|co\\.in)';
const GOOGLE_MAPS_HOST_RE = new RegExp(
  `^https?:\\/\\/(?:maps\\.app\\.goo\\.gl\\/|(?:www\\.)?goo\\.gl\\/maps(?:\\/|\\?|$)|maps\\.google\\.${GOOGLE_TLD}(?:\\/|\\?|$)|(?:www\\.|m\\.)?google\\.${GOOGLE_TLD}\\/maps(?:\\/|\\?|$)|consent\\.google\\.com\\/m(?:\\/|\\?|$))`,
  'i',
);

const RAW_COORDS_RE =
  /^\s*([+-]?\d{1,2}(?:\.\d+)?)\s*(?:,\s*|\s+)([+-]?\d{1,3}(?:\.\d+)?)\s*$/;

const RAW_COORD_PAIR_PARAM_RE = /^([+-]?\d+(?:\.\d+)?),([+-]?\d+(?:\.\d+)?)$/;

const ROUTE_CACHE_MAX = 100;
const routeCache = new Map();

export function isValidPoint(p) {
  return (
    Array.isArray(p) &&
    p.length === 2 &&
    Number.isFinite(p[0]) &&
    Number.isFinite(p[1]) &&
    Math.abs(p[0]) <= 90 &&
    Math.abs(p[1]) <= 180
  );
}

export function isValidPinPair(pins) {
  return (
    Array.isArray(pins) &&
    pins.length === 2 &&
    isValidPoint(pins[0]) &&
    isValidPoint(pins[1])
  );
}

export function formatCoordPair(point) {
  if (!isValidPoint(point)) return '';
  const lat = point[0] === 0 ? 0 : point[0];
  const lng = point[1] === 0 ? 0 : point[1];
  return `${lat.toFixed(6)},${lng.toFixed(6)}`;
}

export function haversineKm(a, b) {
  if (!isValidPoint(a) || !isValidPoint(b)) return 0;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(b[0] - a[0]);
  const dLng = toRad(b[1] - a[1]);
  const lat1 = toRad(a[0]);
  const lat2 = toRad(b[0]);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h = sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLng * sinLng;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function estimateWalkingKm(a, b) {
  return Math.max(0.05, haversineKm(a, b) * 1.25).toFixed(2);
}

function safeDecodeLabel(raw) {
  if (!raw) return undefined;
  const replaced = String(raw).replace(/\+/g, ' ');
  try {
    const decoded = decodeURIComponent(replaced).trim();
    return decoded || undefined;
  } catch {
    const trimmed = replaced.trim();
    return trimmed || undefined;
  }
}

function extractGoogleMapsUrl(raw) {
  const urlMatch = raw.match(/https?:\/\/(?:\([^)\r\n]*\)|\S)+/i);
  if (urlMatch) {
    const candidate = urlMatch[0];
    return GOOGLE_MAPS_HOST_RE.test(candidate) ? candidate : null;
  }
  if (!/\s/.test(raw) && GOOGLE_MAPS_HOST_RE.test('https://' + raw)) {
    return 'https://' + raw;
  }
  return null;
}

function extractPlaceLabelFromUrl(url) {
  const placeMatch = url.match(/\/maps\/place\/([^/?#]+)/i);
  if (placeMatch) return safeDecodeLabel(placeMatch[1]);
  const parenMatch = url.match(
    /[?&](?:q|query|ll|destination)=(?:loc(?::|%3A)(?:\+|%20|\s)*)?[+-]?\d+(?:\.\d+)?(?:,|%2C)(?:\+|%20|\s)*[+-]?\d+(?:\.\d+)?(?:\+|%20|\s)*(?:\(|%28)([^)&#]+)(?:\)|%29)/i,
  );
  if (parenMatch) return safeDecodeLabel(parenMatch[1]);
  return undefined;
}

export function parseDirectLocationInput(text) {
  if (typeof text !== 'string') return null;
  const raw = text.trim();
  if (!raw) return null;

  // 1. Raw "lat, lng" or "lat lng"
  const rawCoords = RAW_COORDS_RE.exec(raw);
  if (rawCoords) {
    const lat = Number(rawCoords[1]);
    const lng = Number(rawCoords[2]);
    if (isValidPoint([lat, lng])) {
      return { type: 'coords', lat, lng };
    }
    return null;
  }

  // 2. Google Maps URL (with or without inline coordinates)
  const url = extractGoogleMapsUrl(raw);
  if (!url) return null;

  const label = extractPlaceLabelFromUrl(url);

  // 2a. Exact pin coordinates: !3d<lat>!4d<lng> (takes priority over camera /@lat,lng)
  const bangMatches = [
    ...url.matchAll(/(?:!|%21)3d([+-]?\d+(?:\.\d+)?)(?:!|%21)4d([+-]?\d+(?:\.\d+)?)/gi),
  ];
  for (let i = bangMatches.length - 1; i >= 0; i -= 1) {
    const lat = Number(bangMatches[i][1]);
    const lng = Number(bangMatches[i][2]);
    if (isValidPoint([lat, lng])) {
      return { type: 'coords', lat, lng, label };
    }
  }

  // 2b. Viewport/place coordinates: /@<lat>,<lng>
  const atMatch = url.match(/\/@([+-]?\d+(?:\.\d+)?)(?:,|%2C)([+-]?\d+(?:\.\d+)?)/i);
  if (atMatch) {
    const lat = Number(atMatch[1]);
    const lng = Number(atMatch[2]);
    if (isValidPoint([lat, lng])) {
      return { type: 'coords', lat, lng, label };
    }
  }

  // 2c. Query parameter coordinates: ?q= / ?query= / ?ll= / ?destination=
  const queryMatch = url.match(
    /[?&](?:q|query|ll|destination)=(?:loc(?::|%3A)(?:\+|%20|\s)*)?([+-]?\d+(?:\.\d+)?)(?:,|%2C)(?:\+|%20|\s)*([+-]?\d+(?:\.\d+)?)(?:\+|%20|\s)*(?:$|[&#()]|%28)/i,
  );
  if (queryMatch) {
    const lat = Number(queryMatch[1]);
    const lng = Number(queryMatch[2]);
    if (isValidPoint([lat, lng])) {
      return { type: 'coords', lat, lng, label };
    }
  }

  // 3. Google Maps short/share link without inline coordinates
  return { type: 'google_url', url };
}

function normalizeCoordPairParam(value) {
  const match = RAW_COORD_PAIR_PARAM_RE.exec(value);
  if (!match) return '';
  const lat = Number(match[1]);
  const lng = Number(match[2]);
  if (!isValidPoint([lat, lng])) return '';
  return `${match[1].replace(/^\+/, '')},${match[2].replace(/^\+/, '')}`;
}

function encodeMapsEndpoint(value) {
  if (isValidPoint(value)) return formatCoordPair(value);
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (!trimmed) return '';
  const coordPair = normalizeCoordPairParam(trimmed);
  if (coordPair) return coordPair;
  return encodeURIComponent(trimmed);
}

function normalizeEndpoint(pin, text) {
  if (isValidPoint(pin)) {
    const pair = formatCoordPair(pin);
    return { raw: pair, encoded: pair, isCoord: true };
  }
  const trimmed = typeof text === 'string' ? text.trim() : '';
  if (!trimmed) return { raw: '', encoded: '', isCoord: false };
  const coordPair = normalizeCoordPairParam(trimmed);
  if (coordPair) {
    return { raw: coordPair, encoded: coordPair, isCoord: true };
  }
  return {
    raw: trimmed,
    encoded: encodeURIComponent(trimmed),
    isCoord: false,
  };
}

export function buildGoogleMapsSearchUrl(query, point) {
  const encoded = isValidPoint(point)
    ? formatCoordPair(point)
    : encodeMapsEndpoint(query);
  if (!encoded) return 'https://www.google.com/maps/';
  return `https://www.google.com/maps/search/?api=1&query=${encoded}`;
}

export function buildGoogleMapsDirectionsUrl({ pins, from, to, waypoints } = {}) {
  const originPin = Array.isArray(pins) && isValidPoint(pins[0]) ? pins[0] : null;
  const destPin = Array.isArray(pins) && isValidPoint(pins[1]) ? pins[1] : null;
  const origin = normalizeEndpoint(originPin, from);
  const destination = normalizeEndpoint(destPin, to);

  const cleanedWaypoints = [];
  if (Array.isArray(waypoints)) {
    for (const wp of waypoints) {
      const encoded = encodeMapsEndpoint(wp);
      if (!encoded) continue;
      if (cleanedWaypoints[cleanedWaypoints.length - 1] === encoded) continue;
      cleanedWaypoints.push(encoded);
      if (cleanedWaypoints.length >= 9) break;
    }
  }

  if (!origin.encoded && !destination.encoded) {
    return 'https://www.google.com/maps/';
  }

  if (!origin.encoded || !destination.encoded) {
    const single = origin.encoded || destination.encoded;
    return `https://www.google.com/maps/search/?api=1&query=${single}`;
  }

  const sameEndpoint = origin.raw.toLowerCase() === destination.raw.toLowerCase();
  if (sameEndpoint && cleanedWaypoints.length === 0) {
    return `https://www.google.com/maps/search/?api=1&query=${origin.encoded}`;
  }

  let url =
    `https://www.google.com/maps/dir/?api=1` +
    `&origin=${origin.encoded}` +
    `&destination=${destination.encoded}` +
    `&travelmode=walking`;
  if (cleanedWaypoints.length > 0) {
    url += `&waypoints=${cleanedWaypoints.join('%7C')}`;
  }
  return url;
}

export function extractViharRouteParts(vihar) {
  if (!vihar || typeof vihar !== 'object') {
    return {
      originPin: null,
      destPin: null,
      from: '',
      to: '',
      waypoints: [],
    };
  }
  const rawSegments = Array.isArray(vihar.routeSegments)
    ? vihar.routeSegments.filter(Boolean)
    : [];
  const segments =
    rawSegments.length > 1 && rawSegments.every((s) => Number.isFinite(Number(s.day)))
      ? [...rawSegments].sort((a, b) => Number(a.day) - Number(b.day))
      : rawSegments;

  if (segments.length === 0) {
    return {
      originPin: null,
      destPin: null,
      from: typeof vihar.startCity === 'string' ? vihar.startCity.trim() : '',
      to: typeof vihar.destination === 'string' ? vihar.destination.trim() : '',
      waypoints: [],
    };
  }

  const first = segments[0];
  const last = segments[segments.length - 1];
  const originPin = Array.isArray(first.pins) && isValidPoint(first.pins[0]) ? first.pins[0] : null;
  const destPin = Array.isArray(last.pins) && isValidPoint(last.pins[1]) ? last.pins[1] : null;
  const from =
    (typeof first.from === 'string' && first.from.trim()) ||
    (typeof vihar.startCity === 'string' ? vihar.startCity.trim() : '');
  const to =
    (typeof last.to === 'string' && last.to.trim()) ||
    (typeof vihar.destination === 'string' ? vihar.destination.trim() : '');

  const waypoints = [];
  for (let i = 0; i < segments.length - 1; i += 1) {
    const curr = segments[i];
    const next = segments[i + 1];
    if (Array.isArray(curr.pins) && isValidPoint(curr.pins[1])) {
      waypoints.push(curr.pins[1]);
    } else if (Array.isArray(next.pins) && isValidPoint(next.pins[0])) {
      waypoints.push(next.pins[0]);
    } else if (typeof curr.to === 'string' && curr.to.trim()) {
      waypoints.push(curr.to.trim());
    } else if (typeof next.from === 'string' && next.from.trim()) {
      waypoints.push(next.from.trim());
    }
  }

  return { originPin, destPin, from, to, waypoints };
}

export function buildViharGoogleMapsUrl(vihar) {
  const { originPin, destPin, from, to, waypoints } = extractViharRouteParts(vihar);
  return buildGoogleMapsDirectionsUrl({
    pins: [originPin, destPin],
    from,
    to,
    waypoints,
  });
}

function resolveHeaders(authHeaders, extra = {}) {
  const base = typeof authHeaders === 'function' ? authHeaders() : authHeaders;
  return { ...(base && typeof base === 'object' ? base : {}), ...extra };
}

function normalizeApiBase(apiBase) {
  return typeof apiBase === 'string' ? apiBase.trim().replace(/\/+$/, '') : '';
}

function normalizePlace(p) {
  if (!p || typeof p !== 'object') return null;
  const lat = Number.isFinite(p.lat)
    ? p.lat
    : isValidPoint(p.point)
      ? p.point[0]
      : NaN;
  const lng = Number.isFinite(p.lng)
    ? p.lng
    : Number.isFinite(p.lon)
      ? p.lon
      : isValidPoint(p.point)
        ? p.point[1]
        : NaN;
  if (!isValidPoint([lat, lng])) return null;
  const point = [lat, lng];
  const title = String(p.title || p.name || p.fullLabel || formatCoordPair(point)).trim();
  const subtitle = p.subtitle ? String(p.subtitle).trim() : '';
  const fullLabel = String(p.fullLabel || [title, subtitle].filter(Boolean).join(', ')).trim();
  return { ...p, title, subtitle, fullLabel, lat, lng, point };
}

function coordsFallbackPlace(lat, lng) {
  const coords = formatCoordPair([lat, lng]);
  return {
    title: 'Pinned location',
    subtitle: coords,
    fullLabel: coords ? `Pinned location (${coords})` : 'Pinned location',
    lat,
    lng,
    point: [lat, lng],
    source: 'coords',
  };
}

async function fetchJson(url, { method = 'GET', headers = {}, body, signal, timeoutMs = 12000 } = {}) {
  const controller = new AbortController();
  let timedOut = false;
  let externallyAborted = false;
  const onExternalAbort = () => {
    externallyAborted = true;
    controller.abort();
  };
  if (signal) {
    if (signal.aborted) {
      externallyAborted = true;
      controller.abort();
    } else if (typeof signal.addEventListener === 'function') {
      signal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  try {
    const res = await fetch(url, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
    const text = await res.text().catch(() => '');
    let data = {};
    if (text) {
      try {
        const parsed = JSON.parse(text);
        if (parsed && typeof parsed === 'object') data = parsed;
      } catch {
        /* non-JSON response */
      }
    }
    return { ok: res.ok, status: res.status, data, aborted: false, timedOut: false };
  } catch (err) {
    const aborted = externallyAborted || Boolean(signal?.aborted);
    return {
      ok: false,
      status: 0,
      data: {},
      aborted,
      timedOut: !aborted && timedOut,
      error: timedOut ? 'timeout' : aborted ? 'aborted' : err?.message || 'network_error',
    };
  } finally {
    clearTimeout(timer);
    if (signal && typeof signal.removeEventListener === 'function') {
      signal.removeEventListener('abort', onExternalAbort);
    }
  }
}

export async function searchPlaces(query, { apiBase, authHeaders, lat, lon, signal } = {}) {
  const q = String(query || '').trim();
  if (!q) return { places: [] };
  const base = normalizeApiBase(apiBase);
  if (!base) return { places: [], error: 'Missing API base URL.' };

  let url = `${base}/maps/search?q=${encodeURIComponent(q)}`;
  if (Number.isFinite(lat)) url += `&lat=${encodeURIComponent(String(lat))}`;
  if (Number.isFinite(lon)) url += `&lon=${encodeURIComponent(String(lon))}`;

  const res = await fetchJson(url, {
    method: 'GET',
    headers: resolveHeaders(authHeaders),
    signal,
    timeoutMs: 12000,
  });

  if (res.aborted) return { places: [], aborted: true };
  if (!res.ok) {
    return {
      places: [],
      error: res.data?.error || res.error || 'Place search failed.',
    };
  }

  const rawPlaces = Array.isArray(res.data?.places)
    ? res.data.places
    : Array.isArray(res.data)
      ? res.data
      : [];
  const places = rawPlaces.map(normalizePlace).filter(Boolean);
  return { places };
}

export async function reverseGeocode(lat, lng, { apiBase, authHeaders, signal } = {}) {
  const latNum = Number(lat);
  const lngNum = Number(lng);
  if (!isValidPoint([latNum, lngNum])) return null;

  const fallback = coordsFallbackPlace(latNum, lngNum);
  const base = normalizeApiBase(apiBase);
  if (!base) return fallback;

  const url = `${base}/maps/reverse?lat=${encodeURIComponent(String(latNum))}&lon=${encodeURIComponent(String(lngNum))}`;
  const res = await fetchJson(url, {
    method: 'GET',
    headers: resolveHeaders(authHeaders),
    signal,
    timeoutMs: 12000,
  });

  if (res.aborted) return null;
  if (res.ok && res.data && typeof res.data === 'object') {
    const raw =
      res.data.place && typeof res.data.place === 'object' ? res.data.place : res.data;
    if (raw && (raw.title || raw.fullLabel || raw.name)) {
      const normalized = normalizePlace({ lat: latNum, lng: lngNum, ...raw });
      if (normalized) return normalized;
    }
  }
  return fallback;
}

export async function resolveGoogleMapsUrl(url, { apiBase, authHeaders, signal } = {}) {
  const target = String(url || '').trim();
  if (!target) return { place: null, error: 'Missing Google Maps URL.' };
  const base = normalizeApiBase(apiBase);
  if (!base) return { place: null, error: 'Missing API base URL.' };

  const res = await fetchJson(`${base}/maps/resolve-url`, {
    method: 'POST',
    headers: resolveHeaders(authHeaders, { 'Content-Type': 'application/json' }),
    body: { url: target },
    signal,
    timeoutMs: 12000,
  });

  if (res.aborted) return { place: null, aborted: true };
  if (!res.ok) {
    return {
      place: null,
      error: res.data?.error || res.error || 'Could not resolve Google Maps link.',
    };
  }

  const raw =
    res.data?.place && typeof res.data.place === 'object' ? res.data.place : res.data;
  const place = normalizePlace(raw);
  if (!place) {
    return {
      place: null,
      error: res.data?.error || 'Could not find coordinates in that Google Maps link.',
    };
  }
  return { place };
}

function getCachedRoute(key) {
  if (!routeCache.has(key)) return null;
  const value = routeCache.get(key);
  routeCache.delete(key);
  routeCache.set(key, value);
  return value;
}

function setCachedRoute(key, value) {
  if (routeCache.has(key)) {
    routeCache.delete(key);
  } else if (routeCache.size >= ROUTE_CACHE_MAX) {
    routeCache.delete(routeCache.keys().next().value);
  }
  routeCache.set(key, value);
}

export function clearRouteCache() {
  routeCache.clear();
}

function buildEstimatedRoute(fromPoint, toPoint) {
  const km = estimateWalkingKm(fromPoint, toPoint);
  return {
    km,
    durationMin: Math.max(1, Math.round(Number(km) * 14)),
    line: [fromPoint, toPoint],
    estimated: true,
    provider: 'estimate',
  };
}

export async function fetchWalkingRoute(fromPoint, toPoint, { apiBase, authHeaders, signal } = {}) {
  if (!isValidPoint(fromPoint) || !isValidPoint(toPoint)) return null;
  if (signal?.aborted) return null;

  const cacheKey = `${formatCoordPair(fromPoint)}->${formatCoordPair(toPoint)}`;
  const cached = getCachedRoute(cacheKey);
  if (cached) return cached;

  const base = normalizeApiBase(apiBase);
  if (!base) return buildEstimatedRoute(fromPoint, toPoint);

  const res = await fetchJson(`${base}/maps/route`, {
    method: 'POST',
    headers: resolveHeaders(authHeaders, { 'Content-Type': 'application/json' }),
    body: { from: fromPoint, to: toPoint },
    signal,
    timeoutMs: 15000,
  });

  if (res.aborted) return null;

  if (res.ok && res.data && typeof res.data === 'object') {
    const rawKm =
      res.data.km !== undefined
        ? Number(res.data.km)
        : Number.isFinite(res.data.distanceMeters)
          ? res.data.distanceMeters / 1000
          : Number.isFinite(res.data.distance)
            ? res.data.distance / 1000
            : NaN;
    const rawLine =
      Array.isArray(res.data.line) &&
      res.data.line.length >= 2 &&
      res.data.line.every(isValidPoint)
        ? res.data.line
        : null;

    if (Number.isFinite(rawKm) && rawKm > 0 && rawLine) {
      const km = Math.max(0.01, rawKm).toFixed(2);
      const durationMin =
        Number.isFinite(Number(res.data.durationMin)) && Number(res.data.durationMin) > 0
          ? Math.round(Number(res.data.durationMin))
          : Number.isFinite(Number(res.data.durationSec)) && Number(res.data.durationSec) > 0
            ? Math.max(1, Math.round(Number(res.data.durationSec) / 60))
            : Math.max(1, Math.round(Number(km) * 14));
      const estimated = Boolean(res.data.estimated);
      const provider = String(res.data.provider || (estimated ? 'estimate' : 'server'));
      const route = { km, durationMin, line: rawLine, estimated, provider };
      if (!estimated) setCachedRoute(cacheKey, route);
      return route;
    }
  }

  return buildEstimatedRoute(fromPoint, toPoint);
}
