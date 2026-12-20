import { digest } from './auth.mjs';
import { check } from './rules.mjs';

export const USER_AGENT = 'ViharHub/1.4 (https://github.com/Piyush-kumat/jain-vihar-seva)';

const SEARCH_CACHE_TTL_MS = 14 * 86400 * 1000;
const REVERSE_CACHE_TTL_MS = 30 * 86400 * 1000;
const ROUTE_CACHE_TTL_MS = 30 * 86400 * 1000;
const USER_RATE_LIMIT_PER_MIN = 120;
const IP_RATE_LIMIT_PER_MIN = 600;
const DEFAULT_TIMEOUT_MS = 8000;
const MAX_ROUTE_POINTS = 160;
const MAX_REDIRECT_HOPS = 5;

const INVALID_MAPS_LINK_MSG = 'Paste a valid Google Maps link or coordinates.';

const ALLOWED_MAPS_HOSTS = new Set([
  'maps.app.goo.gl',
  'goo.gl',
  'www.goo.gl',
  'maps.google.com',
  'maps.google.co.in',
  'www.google.com',
  'google.com',
  'm.google.com',
  'www.google.co.in',
  'google.co.in',
  'm.google.co.in',
  'consent.google.com',
]);

const MAPS_PATH_REQUIRED_HOSTS = new Set([
  'www.google.com',
  'google.com',
  'm.google.com',
  'www.google.co.in',
  'google.co.in',
  'm.google.co.in',
  'goo.gl',
  'www.goo.gl',
]);

function isValidCoord(lat, lng) {
  return typeof lat === 'number' && typeof lng === 'number'
    && Number.isFinite(lat) && Number.isFinite(lng)
    && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
}

function isValidPoint(point) {
  return Array.isArray(point) && point.length === 2 && isValidCoord(point[0], point[1]);
}

function parseStrictNumber(raw) {
  if (typeof raw === 'number') return raw;
  if (typeof raw !== 'string' || !raw.trim()) return NaN;
  return Number(raw.trim());
}

export function cleanPlaceLabel(parts, maxLen = 95) {
  const items = Array.isArray(parts) ? parts : [parts];
  const seen = new Set();
  const segments = [];
  for (const raw of items) {
    if (typeof raw !== 'string') continue;
    for (const piece of raw.split(',')) {
      const cleaned = piece.replace(/\s+/g, ' ').trim();
      if (!cleaned) continue;
      const key = cleaned.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      segments.push(cleaned);
    }
  }
  const joined = segments.join(', ');
  if (joined.length <= maxLen) return joined;
  const window = joined.slice(0, maxLen + 1);
  const lastComma = window.lastIndexOf(',');
  if (lastComma >= Math.min(20, Math.floor(maxLen * 0.4))) {
    return joined.slice(0, lastComma).trim();
  }
  const lastSpace = window.lastIndexOf(' ');
  if (lastSpace > 0) {
    return joined.slice(0, lastSpace).replace(/[,\s]+$/, '').trim();
  }
  return joined.slice(0, maxLen).replace(/[,\s]+$/, '').trim();
}

export function haversineKm(a, b) {
  const toRad = deg => (deg * Math.PI) / 180;
  const dLat = toRad(b[0] - a[0]);
  const dLng = toRad(b[1] - a[1]);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h = sinLat * sinLat + Math.cos(toRad(a[0])) * Math.cos(toRad(b[0])) * sinLng * sinLng;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function decodePolyline(encoded, precision = 6) {
  if (typeof encoded !== 'string' || !encoded.length) return [];
  const factor = 10 ** precision;
  const points = [];
  let index = 0;
  let lat = 0;
  let lng = 0;
  while (index < encoded.length) {
    let shift = 0;
    let result = 0;
    let byte;
    do {
      if (index >= encoded.length) return points;
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);
    lat += (result & 1) ? -(result >>> 1) - 1 : (result >>> 1);

    shift = 0;
    result = 0;
    do {
      if (index >= encoded.length) return points;
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);
    lng += (result & 1) ? -(result >>> 1) - 1 : (result >>> 1);

    points.push([Number((lat / factor).toFixed(6)), Number((lng / factor).toFixed(6))]);
  }
  return points;
}

export const decodePolyline6 = encoded => decodePolyline(encoded, 6);

export function simplifyLine(points, maxPoints = MAX_ROUTE_POINTS) {
  if (!Array.isArray(points) || points.length <= maxPoints) return points || [];
  if (maxPoints < 2) return points.slice(0, maxPoints);
  const out = [];
  const step = (points.length - 1) / (maxPoints - 1);
  for (let i = 0; i < maxPoints - 1; i++) {
    out.push(points[Math.round(i * step)]);
  }
  out.push(points[points.length - 1]);
  return out;
}

async function fetchWithTimeout(url, options = {}, timeoutMs = DEFAULT_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function cacheGet(sql, key) {
  try {
    const now = Date.now();
    const row = await sql('SELECT payload, expires_at FROM geo_cache WHERE cache_key=?', key).first();
    if (!row) return null;
    if (Number(row.expires_at) <= now) {
      try { await sql('DELETE FROM geo_cache WHERE cache_key=? AND expires_at<=?', key, now).run(); } catch {}
      return null;
    }
    return JSON.parse(row.payload);
  } catch {
    return null;
  }
}

async function cachePut(db, sql, key, value, ttlMs) {
  try {
    const now = Date.now();
    await db.batch([
      sql(
        `INSERT INTO geo_cache(cache_key, payload, expires_at) VALUES(?, ?, ?)
         ON CONFLICT(cache_key) DO UPDATE SET payload=excluded.payload, expires_at=excluded.expires_at`,
        key,
        JSON.stringify(value),
        now + ttlMs,
      ),
      sql('DELETE FROM geo_cache WHERE expires_at<=?', now),
    ]);
  } catch {
    // Gracefully ignore missing geo_cache table in legacy test setups.
  }
}

export async function enforceRateLimit(db, sql, actorId, ip) {
  const now = Date.now();
  const minute = Math.floor(now / 60000);
  const [userBucket, ipBucket] = await Promise.all([
    digest('maps:user:' + actorId + ':' + minute),
    digest('maps:ip:' + ip + ':' + minute),
  ]);
  const expires = now + 120000;
  const counts = await db.batch([
    sql(
      'INSERT INTO request_limits(bucket, hits, expires) VALUES(?, 1, ?) ON CONFLICT(bucket) DO UPDATE SET hits=hits+1 RETURNING hits',
      userBucket,
      expires,
    ),
    sql(
      'INSERT INTO request_limits(bucket, hits, expires) VALUES(?, 1, ?) ON CONFLICT(bucket) DO UPDATE SET hits=hits+1 RETURNING hits',
      ipBucket,
      expires,
    ),
    sql('DELETE FROM request_limits WHERE expires<=?', now),
  ]);
  const userHits = counts[0]?.results?.[0]?.hits ?? 1;
  const ipHits = counts[1]?.results?.[0]?.hits ?? 1;
  check(
    userHits <= USER_RATE_LIMIT_PER_MIN && ipHits <= IP_RATE_LIMIT_PER_MIN,
    'Too many map requests. Wait one minute.',
    429,
  );
}

function normalizeTitleKey(title) {
  return String(title || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function normalizePlace(raw, fallbackSource = 'unknown') {
  if (!raw || typeof raw !== 'object') return null;
  const lat = Number(raw.lat);
  const lng = Number(raw.lng);
  if (!isValidCoord(lat, lng)) return null;
  const title = cleanPlaceLabel([raw.title], 95);
  if (!title) return null;
  const subtitle = cleanPlaceLabel([raw.subtitle || ''], 95);
  const fullLabel = cleanPlaceLabel([raw.fullLabel || title, raw.fullLabel ? '' : subtitle], 95);
  return {
    title,
    subtitle,
    fullLabel: fullLabel || title,
    lat,
    lng,
    source: typeof raw.source === 'string' && raw.source ? raw.source : fallbackSource,
  };
}

function deduplicatePlaces(places, maxCount = 6) {
  const out = [];
  for (const item of places) {
    const place = normalizePlace(item, item?.source);
    if (!place) continue;
    const key = normalizeTitleKey(place.title);
    if (!key) continue;
    const duplicate = out.some(existing =>
      normalizeTitleKey(existing.title) === key &&
      haversineKm([existing.lat, existing.lng], [place.lat, place.lng]) <= 0.5,
    );
    if (!duplicate) {
      out.push(place);
      if (out.length >= maxCount) break;
    }
  }
  return out;
}

function formatNominatimPlace(item, source = 'nominatim') {
  if (!item || typeof item !== 'object' || item.error) return null;
  const lat = Number(item.lat);
  const lng = Number(item.lon);
  if (!isValidCoord(lat, lng)) return null;
  const a = item.address && typeof item.address === 'object' ? item.address : {};
  const displayParts = typeof item.display_name === 'string'
    ? item.display_name.split(',').map(s => s.trim()).filter(Boolean)
    : [];
  const primary = (typeof item.name === 'string' && item.name.trim())
    || a.amenity || a.building || a.tourism || a.historic || a.leisure || a.place_of_worship
    || a.suburb || a.neighbourhood || a.road || a.village || a.town || a.city
    || displayParts[0] || '';
  const title = cleanPlaceLabel([primary], 95);
  if (!title) return null;
  const rawSub = Object.keys(a).length
    ? [a.road, a.neighbourhood, a.suburb, a.village, a.town, a.city, a.state_district || a.county, a.state]
    : displayParts.slice(1).filter(p => p.toLowerCase() !== 'india' && !/^\d{6}$/.test(p));
  const subParts = rawSub.filter(p => typeof p === 'string' && p.trim() && p.trim().toLowerCase() !== title.toLowerCase());
  const subtitle = cleanPlaceLabel(subParts, 95);
  const fullLabel = cleanPlaceLabel([title, subtitle], 95);
  return { title, subtitle, fullLabel, lat, lng, source };
}

function formatPhotonFeature(feature, source = 'photon') {
  const coords = feature?.geometry?.coordinates;
  if (!Array.isArray(coords) || coords.length < 2) return null;
  const lng = Number(coords[0]);
  const lat = Number(coords[1]);
  if (!isValidCoord(lat, lng)) return null;
  const p = feature.properties && typeof feature.properties === 'object' ? feature.properties : {};
  const primary = p.name || p.street || p.locality || p.district || p.city || p.state || '';
  const title = cleanPlaceLabel([primary], 95);
  if (!title) return null;
  const subParts = [p.street, p.locality, p.district, p.city, p.county, p.state]
    .filter(x => typeof x === 'string' && x.trim() && x.trim().toLowerCase() !== title.toLowerCase());
  const subtitle = cleanPlaceLabel(subParts, 95);
  const fullLabel = cleanPlaceLabel([title, subtitle], 95);
  return { title, subtitle, fullLabel, lat, lng, source, _in: p.countrycode === 'IN' };
}

function formatGooglePlace(p) {
  const lat = Number(p?.location?.latitude);
  const lng = Number(p?.location?.longitude);
  if (!isValidCoord(lat, lng)) return null;
  const addr = p.shortFormattedAddress || p.formattedAddress || '';
  const primary = p.displayName?.text || addr.split(',')[0] || '';
  const title = cleanPlaceLabel([primary], 95);
  if (!title) return null;
  const addrParts = addr.split(',')
    .map(s => s.trim())
    .filter(s => s && s.toLowerCase() !== title.toLowerCase() && s.toLowerCase() !== 'india');
  const subtitle = cleanPlaceLabel(addrParts, 95);
  const fullLabel = cleanPlaceLabel([title, subtitle], 95);
  return { title, subtitle, fullLabel, lat, lng, source: 'google' };
}

function formatOpenMeteoResult(r) {
  const lat = Number(r?.latitude);
  const lng = Number(r?.longitude);
  if (!isValidCoord(lat, lng)) return null;
  const title = cleanPlaceLabel([r?.name], 95);
  if (!title) return null;
  const subParts = [r.admin3, r.admin2, r.admin1]
    .filter(x => typeof x === 'string' && x.trim() && x.trim().toLowerCase() !== title.toLowerCase());
  const subtitle = cleanPlaceLabel(subParts, 95);
  const fullLabel = cleanPlaceLabel([title, subtitle], 95);
  return { title, subtitle, fullLabel, lat, lng, source: 'open_meteo' };
}

function makeLocalSanghPlace(rawLabel, pin) {
  if (!isValidPoint(pin)) return null;
  const parts = String(rawLabel || '').split(',').map(s => s.trim()).filter(Boolean);
  const title = cleanPlaceLabel([parts[0] || rawLabel], 95);
  if (!title) return null;
  const rest = cleanPlaceLabel(parts.slice(1), 95);
  const fullLabel = cleanPlaceLabel([title, rest], 95);
  return {
    title,
    subtitle: rest || 'Sangh stop',
    fullLabel,
    lat: Number(pin[0]),
    lng: Number(pin[1]),
    source: 'sangh',
  };
}

function prepareLocalSanghQuery(sql, query) {
  const words = String(query || '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  if (!words.length) return null;
  const prefilterCandidates = words.filter(w => w.length >= 2);
  if (!prefilterCandidates.length) return null;
  const topTokens = [...new Set(prefilterCandidates)]
    .sort((a, b) => b.length - a.length)
    .slice(0, 2);
  const toCond = topTokens.map(() => 'lower(r.to_city) LIKE ?').join(' AND ');
  const startCond = topTokens.map(() => 'lower(v.start_city) LIKE ?').join(' AND ');
  const likeParams = topTokens.map(t => `%${t}%`);
  const stmt = sql(
    `SELECT r.day_number AS dayNumber, r.to_city AS toCity, r.pins AS pins, v.start_city AS startCity
     FROM routes r
     JOIN vihars v ON v.id = r.vihar_id
     WHERE v.approval_status = 'approved'
       AND v.status != 'cancelled'
       AND r.pins IS NOT NULL
       AND (
         (${toCond})
         OR (r.day_number = 1 AND (${startCond}))
       )
     ORDER BY v.start_date DESC, r.day_number ASC
     LIMIT 40`,
    ...likeParams,
    ...likeParams,
  );
  return { stmt, words };
}

function parseLocalSanghRows(rows, words) {
  const candidates = [];
  for (const row of rows) {
    let pins;
    try { pins = JSON.parse(row.pins); } catch { continue; }
    if (!Array.isArray(pins) || pins.length !== 2) continue;

    if (row.dayNumber === 1 && typeof row.startCity === 'string') {
      const lowerStart = row.startCity.toLowerCase();
      if (words.every(w => lowerStart.includes(w))) {
        const place = makeLocalSanghPlace(row.startCity, pins[0]);
        if (place) candidates.push(place);
      }
    }
    if (typeof row.toCity === 'string') {
      const lowerTo = row.toCity.toLowerCase();
      if (words.every(w => lowerTo.includes(w))) {
        const place = makeLocalSanghPlace(row.toCity, pins[1]);
        if (place) candidates.push(place);
      }
    }
  }
  return deduplicatePlaces(candidates, 2);
}

async function readLocalAndSearchCache(db, sql, query, cacheKey) {
  const prepared = prepareLocalSanghQuery(sql, query);
  const now = Date.now();
  let localRows = [];
  let cacheRow = null;

  if (prepared) {
    try {
      const cacheStmt = sql('SELECT payload, expires_at FROM geo_cache WHERE cache_key=?', cacheKey);
      const [localRes, cacheRes] = await db.batch([prepared.stmt, cacheStmt]);
      localRows = localRes?.results || [];
      cacheRow = cacheRes?.results?.[0] || null;
    } catch {
      // Fallback gracefully when geo_cache table is absent in legacy test setups.
      try { localRows = (await prepared.stmt.all()).results || []; } catch { localRows = []; }
      cacheRow = null;
    }
  } else {
    try {
      cacheRow = await sql('SELECT payload, expires_at FROM geo_cache WHERE cache_key=?', cacheKey).first();
    } catch {
      cacheRow = null;
    }
  }

  const localStops = prepared ? parseLocalSanghRows(localRows, prepared.words) : [];
  let upstream = null;
  if (cacheRow) {
    if (Number(cacheRow.expires_at) <= now) {
      try { await sql('DELETE FROM geo_cache WHERE cache_key=? AND expires_at<=?', cacheKey, now).run(); } catch {}
    } else {
      try { upstream = JSON.parse(cacheRow.payload); } catch { upstream = null; }
    }
  }
  return { localStops, upstream };
}

function stripTrailingSlash(url) {
  return String(url || '').replace(/\/+$/, '');
}

async function searchUpstreamPlaces(env, query, biasLat, biasLon) {
  const hasBias = isValidCoord(biasLat, biasLon);

  if (env?.MAPS_STUB_URL) {
    try {
      const qs = new URLSearchParams({ q: query });
      if (hasBias) {
        qs.set('lat', String(biasLat));
        qs.set('lon', String(biasLon));
      }
      const res = await fetchWithTimeout(`${stripTrailingSlash(env.MAPS_STUB_URL)}/maps/search?${qs.toString()}`, {
        headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
      });
      if (res.ok) {
        const data = await res.json();
        return deduplicatePlaces(Array.isArray(data?.places) ? data.places : [], 6);
      }
    } catch {
      // Fall through if stub is unavailable.
    }
  }

  const collected = [];

  // 1. Optional Google Places API (New) Text Search
  if (env?.GOOGLE_MAPS_API_KEY) {
    try {
      const payload = {
        textQuery: query,
        regionCode: 'IN',
        languageCode: 'en',
        maxResultCount: 6,
        ...(hasBias ? {
          locationBias: { circle: { center: { latitude: biasLat, longitude: biasLon }, radius: 50000 } },
        } : {}),
      };
      const res = await fetchWithTimeout('https://places.googleapis.com/v1/places:searchText', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': env.GOOGLE_MAPS_API_KEY,
          'X-Goog-FieldMask': 'places.displayName,places.formattedAddress,places.shortFormattedAddress,places.location',
        },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        const data = await res.json();
        for (const p of data?.places || []) {
          const formatted = formatGooglePlace(p);
          if (formatted) collected.push(formatted);
        }
      }
    } catch {
      // Fall through to open geocoders.
    }
  }

  // 2. Nominatim
  let nominatimFailed = false;
  if (deduplicatePlaces(collected, 6).length < 3) {
    try {
      const nomUrl = 'https://nominatim.openstreetmap.org/search?format=jsonv2&countrycodes=in&addressdetails=1&accept-language=en&limit=6&q='
        + encodeURIComponent(query);
      const res = await fetchWithTimeout(nomUrl, {
        headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
      });
      if (!res.ok) {
        nominatimFailed = true;
      } else {
        const data = await res.json();
        if (Array.isArray(data)) {
          for (const item of data) {
            const formatted = formatNominatimPlace(item, 'nominatim');
            if (formatted) collected.push(formatted);
          }
        }
      }
    } catch {
      nominatimFailed = true;
    }
  }

  // 3. Photon fallback when < 3 results or Nominatim fails
  if (nominatimFailed || deduplicatePlaces(collected, 6).length < 3) {
    try {
      const pLat = hasBias ? biasLat : 19;
      const pLon = hasBias ? biasLon : 74;
      const photonUrl = `https://photon.komoot.io/api/?limit=8&bbox=68.1,6.7,97.4,35.7&lat=${encodeURIComponent(pLat)}&lon=${encodeURIComponent(pLon)}&q=${encodeURIComponent(query)}`;
      const res = await fetchWithTimeout(photonUrl, {
        headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
      });
      if (res.ok) {
        const data = await res.json();
        const features = (data?.features || [])
          .map(f => formatPhotonFeature(f, 'photon'))
          .filter(Boolean)
          .sort((a, b) => Number(b._in) - Number(a._in));
        for (const { _in, ...place } of features) collected.push(place);
      }
    } catch {
      // Fall through to Open-Meteo.
    }
  }

  // 4. Open-Meteo fallback when still 0 results
  if (deduplicatePlaces(collected, 6).length === 0) {
    try {
      const meteoUrl = 'https://geocoding-api.open-meteo.com/v1/search?countryCode=IN&count=6&language=en&name='
        + encodeURIComponent(query);
      const res = await fetchWithTimeout(meteoUrl, {
        headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
      });
      if (res.ok) {
        const data = await res.json();
        for (const r of data?.results || []) {
          const formatted = formatOpenMeteoResult(r);
          if (formatted) collected.push(formatted);
        }
      }
    } catch {
      // No upstream results available.
    }
  }

  return deduplicatePlaces(collected, 6);
}

export async function searchPlaces(db, sql, env, query, biasLat = NaN, biasLon = NaN) {
  const trimmed = String(query || '').trim();
  if (trimmed.length < 2) return [];
  check(trimmed.length <= 200, 'Search query is too long.');

  const hasBias = isValidCoord(biasLat, biasLon);
  const cacheKey = 'search:v1:' + trimmed.toLowerCase().replace(/\s+/g, ' ')
    + (hasBias ? `:${biasLat.toFixed(1)},${biasLon.toFixed(1)}` : '');

  const { localStops, upstream: cached } = await readLocalAndSearchCache(db, sql, trimmed, cacheKey);
  let upstream = cached;
  if (!Array.isArray(upstream)) {
    upstream = await searchUpstreamPlaces(env, trimmed, biasLat, biasLon);
    if (upstream.length > 0) {
      await cachePut(db, sql, cacheKey, upstream, SEARCH_CACHE_TTL_MS);
    }
  }

  return deduplicatePlaces([...localStops, ...upstream], 6);
}

function makeCoordsFallback(lat, lng) {
  return {
    title: 'Pinned location',
    subtitle: `${lat.toFixed(5)}, ${lng.toFixed(5)}`,
    fullLabel: `Pinned location (${lat.toFixed(4)}, ${lng.toFixed(4)})`,
    lat,
    lng,
    source: 'coords',
  };
}

function formatGoogleGeocodeResult(result, lat, lng) {
  if (!result || typeof result !== 'object') return null;
  const formatted = typeof result.formatted_address === 'string' ? result.formatted_address : '';
  const comps = Array.isArray(result.address_components) ? result.address_components : [];
  const pick = type => comps.find(c => Array.isArray(c.types) && c.types.includes(type))?.long_name;
  const primary = pick('point_of_interest') || pick('establishment') || pick('premise')
    || pick('route') || pick('sublocality_level_1') || pick('sublocality')
    || pick('locality') || formatted.split(',')[0] || '';
  const title = cleanPlaceLabel([primary], 95);
  if (!title) return null;
  const subParts = comps.length
    ? [pick('route'), pick('sublocality_level_1'), pick('sublocality'), pick('locality'), pick('administrative_area_level_2'), pick('administrative_area_level_1')]
    : formatted.split(',').slice(1).filter(p => p.trim().toLowerCase() !== 'india');
  const filteredSub = subParts.filter(p => typeof p === 'string' && p.trim() && p.trim().toLowerCase() !== title.toLowerCase());
  const subtitle = cleanPlaceLabel(filteredSub, 95);
  const fullLabel = cleanPlaceLabel([title, subtitle], 95);
  return { title, subtitle, fullLabel, lat, lng, source: 'google' };
}

export async function reverseGeocode(db, sql, env, lat, lng) {
  const cacheKey = `reverse:v1:${lat.toFixed(4)},${lng.toFixed(4)}`;
  const cached = await cacheGet(sql, cacheKey);
  if (cached && cached.title) {
    return { ...cached, lat, lng };
  }

  let resolved = null;

  // 1. Optional local stub
  if (env?.MAPS_STUB_URL) {
    try {
      const res = await fetchWithTimeout(
        `${stripTrailingSlash(env.MAPS_STUB_URL)}/maps/reverse?lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lng)}`,
        { headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' } },
      );
      if (res.ok) {
        const data = await res.json();
        resolved = normalizePlace({ ...data, lat, lng }, 'stub');
      }
    } catch {
      // Fall through.
    }
  }

  // 2. Optional Google Geocoding API
  if (!resolved && env?.GOOGLE_MAPS_API_KEY) {
    try {
      const url = `https://maps.googleapis.com/maps/api/geocode/json?latlng=${encodeURIComponent(lat)},${encodeURIComponent(lng)}&language=en&key=${encodeURIComponent(env.GOOGLE_MAPS_API_KEY)}`;
      const res = await fetchWithTimeout(url, { headers: { Accept: 'application/json' } });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data?.results) && data.results.length > 0) {
          resolved = formatGoogleGeocodeResult(data.results[0], lat, lng);
        }
      }
    } catch {
      // Fall through.
    }
  }

  // 3. Nominatim /reverse
  if (!resolved) {
    try {
      const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&addressdetails=1&accept-language=en&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lng)}`;
      const res = await fetchWithTimeout(url, {
        headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
      });
      if (res.ok) {
        const data = await res.json();
        const formatted = formatNominatimPlace(data, 'nominatim');
        if (formatted) resolved = { ...formatted, lat, lng };
      }
    } catch {
      // Fall through.
    }
  }

  // 4. Photon /reverse
  if (!resolved) {
    try {
      const url = `https://photon.komoot.io/reverse?lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lng)}`;
      const res = await fetchWithTimeout(url, {
        headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
      });
      if (res.ok) {
        const data = await res.json();
        const first = formatPhotonFeature(data?.features?.[0], 'photon');
        if (first) {
          const { _in, ...place } = first;
          resolved = { ...place, lat, lng };
        }
      }
    } catch {
      // Fall through to coordinate fallback.
    }
  }

  if (resolved) {
    await cachePut(db, sql, cacheKey, resolved, REVERSE_CACHE_TTL_MS);
    return resolved;
  }

  return makeCoordsFallback(lat, lng);
}

function validateAllowedMapsUrl(rawUrl, base) {
  let parsed;
  try {
    parsed = base ? new URL(rawUrl, base) : new URL(rawUrl);
  } catch {
    check(false, INVALID_MAPS_LINK_MSG, 400);
  }
  const host = parsed.hostname.toLowerCase();
  const protocolOk = parsed.protocol === 'https:' || parsed.protocol === 'http:';
  const hostOk = ALLOWED_MAPS_HOSTS.has(host);
  const noCreds = !parsed.username && !parsed.password;
  const defaultPort = !parsed.port;
  check(protocolOk && hostOk && noCreds && defaultPort, INVALID_MAPS_LINK_MSG, 400);

  if (MAPS_PATH_REQUIRED_HOSTS.has(host)) {
    check(/^\/maps(?:\/|$)/i.test(parsed.pathname), INVALID_MAPS_LINK_MSG, 400);
  } else if (host === 'consent.google.com') {
    check(/^\/ml?(?:\/|$)/i.test(parsed.pathname), INVALID_MAPS_LINK_MSG, 400);
  }

  if (parsed.protocol === 'http:') {
    parsed.protocol = 'https:';
  }
  return parsed;
}

function safeDecodeURIComponent(str) {
  try {
    return decodeURIComponent(str);
  } catch {
    return str;
  }
}

const COORDS_WITH_LABEL_RE = /^\s*(?:loc:\s*)?([+-]?\d+(?:\.\d+)?)\s*,\s*([+-]?\d+(?:\.\d+)?)(?:\s*\(([^)]*)\))?\s*$/i;

function parseCoordsWithLabel(text) {
  const match = COORDS_WITH_LABEL_RE.exec(String(text || ''));
  if (!match) return null;
  const lat = Number(match[1]);
  const lng = Number(match[2]);
  if (!isValidCoord(lat, lng)) return null;
  const label = typeof match[3] === 'string' ? match[3].trim() : '';
  return { lat, lng, label: label || null };
}

function parseRawCoordsString(text) {
  const match = /^\s*(?:loc:\s*)?([+-]?\d+(?:\.\d+)?)\s*,\s*([+-]?\d+(?:\.\d+)?)\s*$/i.exec(String(text || ''));
  if (!match) return null;
  const lat = Number(match[1]);
  const lng = Number(match[2]);
  if (!isValidCoord(lat, lng)) return null;
  return { lat, lng };
}

function isCleanPlaceName(name) {
  if (typeof name !== 'string') return false;
  const trimmed = name.trim();
  if (trimmed.length < 2) return false;
  if (COORDS_WITH_LABEL_RE.test(trimmed)) return false;
  // Reject DMS coordinate strings like 18°31'10.6"N 73°51'19.1"E
  if (/^\d{1,3}°/.test(trimmed)) return false;
  return true;
}

function extractFromGoogleMapsUrl(parsedUrl) {
  const href = parsedUrl.href;
  const decodedHref = safeDecodeURIComponent(href);

  // 1. Extract coordinates with priority: !3d/!4d > /@lat,lng > query params
  let coords = null;
  let coordLabel = null;

  const bangPattern = /(?:!|%21)3d([+-]?\d+(?:\.\d+)?)(?:!|%21)4d([+-]?\d+(?:\.\d+)?)/gi;
  const bangMatches = [
    ...href.matchAll(bangPattern),
    ...(decodedHref !== href ? [...decodedHref.matchAll(bangPattern)] : []),
  ];
  for (let i = bangMatches.length - 1; i >= 0; i--) {
    const lat = Number(bangMatches[i][1]);
    const lng = Number(bangMatches[i][2]);
    if (isValidCoord(lat, lng)) {
      coords = { lat, lng };
      break;
    }
  }

  if (!coords) {
    const atPattern = /\/@([+-]?\d+(?:\.\d+)?),([+-]?\d+(?:\.\d+)?)/;
    const atMatch = atPattern.exec(href) || atPattern.exec(decodedHref);
    if (atMatch) {
      const lat = Number(atMatch[1]);
      const lng = Number(atMatch[2]);
      if (isValidCoord(lat, lng)) coords = { lat, lng };
    }
  }

  if (!coords) {
    for (const key of ['q', 'query', 'll', 'destination', 'daddr', 'saddr']) {
      const val = parsedUrl.searchParams.get(key);
      const parsed = val ? parseCoordsWithLabel(val) : null;
      if (parsed) {
        coords = { lat: parsed.lat, lng: parsed.lng };
        if (parsed.label && isCleanPlaceName(parsed.label)) {
          coordLabel = parsed.label;
        }
        break;
      }
    }
  }

  // 2. Extract place name from /maps/place/([^/]+)/ or query params (preserving Plus Code '+')
  let placeName = null;
  const placePathMatch = /\/maps\/place\/([^/]+)/.exec(parsedUrl.pathname);
  if (placePathMatch && placePathMatch[1]) {
    const candidate = safeDecodeURIComponent(placePathMatch[1].replace(/\+/g, ' ')).trim();
    const pathCoords = parseCoordsWithLabel(candidate);
    if (pathCoords) {
      if (!coords) coords = { lat: pathCoords.lat, lng: pathCoords.lng };
      if (pathCoords.label && isCleanPlaceName(pathCoords.label)) placeName = pathCoords.label;
    } else if (isCleanPlaceName(candidate)) {
      placeName = candidate;
    }
  }
  if (!placeName && coordLabel) {
    placeName = coordLabel;
  }
  if (!placeName) {
    for (const key of ['q', 'query', 'destination', 'daddr']) {
      const val = parsedUrl.searchParams.get(key);
      if (!val) continue;
      const candidate = val.trim();
      const parsed = parseCoordsWithLabel(candidate);
      if (parsed) {
        if (parsed.label && isCleanPlaceName(parsed.label)) {
          placeName = parsed.label;
          break;
        }
        continue;
      }
      if (isCleanPlaceName(candidate)) {
        placeName = candidate;
        break;
      }
    }
  }

  return { coords, placeName };
}

function parseInputUrl(raw) {
  try {
    return validateAllowedMapsUrl(raw);
  } catch (err) {
    // Allow Android Google Maps share text like "Shaniwar Wada https://maps.app.goo.gl/xyz"
    // ONLY if there is a single embedded URL and it passes the strict allowlist.
    const matches = raw.match(/https?:\/\/\S+/gi);
    if (matches && matches.length === 1 && matches[0] !== raw) {
      return validateAllowedMapsUrl(matches[0]);
    }
    throw err;
  }
}

export async function resolveGoogleMapsUrl(db, sql, env, rawInput) {
  check(typeof rawInput === 'string' && rawInput.trim().length > 0 && rawInput.trim().length <= 2048, INVALID_MAPS_LINK_MSG, 400);
  const trimmed = rawInput.trim();

  // Direct raw "lat, lng" coordinate input
  const rawCoords = parseRawCoordsString(trimmed);
  if (rawCoords) {
    const rev = await reverseGeocode(db, sql, env, rawCoords.lat, rawCoords.lng);
    return {
      title: rev.title,
      subtitle: rev.subtitle,
      fullLabel: rev.fullLabel,
      lat: rawCoords.lat,
      lng: rawCoords.lng,
      source: 'google_maps_link',
    };
  }

  let currentUrl = parseInputUrl(trimmed);
  let extracted = { coords: null, placeName: null };
  let networkHops = 0;

  for (let step = 0; step < MAX_REDIRECT_HOPS + 3; step++) {
    currentUrl = validateAllowedMapsUrl(currentUrl.href);

    // Unwrap consent.google.com?continue=...
    if (currentUrl.hostname.toLowerCase() === 'consent.google.com') {
      const cont = currentUrl.searchParams.get('continue');
      check(typeof cont === 'string' && cont.trim().length > 0, INVALID_MAPS_LINK_MSG, 400);
      currentUrl = validateAllowedMapsUrl(cont);
      continue;
    }

    extracted = extractFromGoogleMapsUrl(currentUrl);
    if (extracted.coords) break;

    if (networkHops >= MAX_REDIRECT_HOPS) break;
    networkHops += 1;

    let res;
    try {
      res = await fetchWithTimeout(currentUrl.href, {
        method: 'GET',
        redirect: 'manual',
        headers: { 'User-Agent': USER_AGENT },
      });
    } catch {
      break;
    }

    const location = res.headers.get('location');
    try { res.body?.cancel?.(); } catch {}

    if (res.status >= 300 && res.status < 400 && location) {
      // Validate EVERY redirect hop against the strict SSRF allowlist.
      currentUrl = validateAllowedMapsUrl(location, currentUrl);
      continue;
    }
    break;
  }

  // Final consent unwrap check if the last redirect landed on consent.google.com
  if (currentUrl.hostname.toLowerCase() === 'consent.google.com') {
    const cont = currentUrl.searchParams.get('continue');
    check(typeof cont === 'string' && cont.trim().length > 0, INVALID_MAPS_LINK_MSG, 400);
    currentUrl = validateAllowedMapsUrl(cont);
  }

  extracted = extractFromGoogleMapsUrl(currentUrl);

  if (extracted.coords) {
    const { lat, lng } = extracted.coords;
    if (extracted.placeName) {
      const parts = extracted.placeName.split(',').map(s => s.trim()).filter(Boolean);
      const title = cleanPlaceLabel([parts[0] || extracted.placeName], 95);
      const rest = cleanPlaceLabel(parts.slice(1), 95);
      const fullLabel = cleanPlaceLabel([extracted.placeName], 95);
      return {
        title,
        subtitle: rest || `${lat.toFixed(5)}, ${lng.toFixed(5)}`,
        fullLabel,
        lat,
        lng,
        source: 'google_maps_link',
      };
    }
    const rev = await reverseGeocode(db, sql, env, lat, lng);
    return {
      title: rev.title,
      subtitle: rev.subtitle,
      fullLabel: rev.fullLabel,
      lat,
      lng,
      source: 'google_maps_link',
    };
  }

  if (extracted.placeName) {
    const places = await searchPlaces(db, sql, env, extracted.placeName);
    if (places.length > 0) {
      return { ...places[0], source: 'google_maps_link' };
    }
    check(false, 'Could not find a location for this Google Maps link.', 422);
  }

  check(false, 'Could not extract a location from this Google Maps link.', 422);
}

function makeRouteEstimate(from, to) {
  const kmNum = Math.max(0.05, haversineKm(from, to) * 1.25);
  return {
    km: kmNum.toFixed(2),
    durationMin: Math.max(1, Math.round(kmNum * 14)),
    line: [from, to],
    estimated: true,
    provider: 'estimate',
  };
}

function normalizeRouteResponse(raw, fallbackProvider) {
  if (!raw || typeof raw !== 'object') return null;
  const kmNum = Number(raw.km);
  const durationMin = Number(raw.durationMin);
  if (!Number.isFinite(kmNum) || kmNum <= 0) return null;
  if (!Array.isArray(raw.line) || raw.line.length < 2 || !raw.line.every(isValidPoint)) return null;
  return {
    km: Math.max(0.05, kmNum).toFixed(2),
    durationMin: Number.isFinite(durationMin) && durationMin > 0
      ? Math.max(1, Math.round(durationMin))
      : Math.max(1, Math.round(kmNum * 14)),
    line: simplifyLine(raw.line, MAX_ROUTE_POINTS),
    estimated: Boolean(raw.estimated),
    provider: typeof raw.provider === 'string' && raw.provider ? raw.provider : fallbackProvider,
  };
}

export async function computeRoute(db, sql, env, from, to) {
  if (Math.abs(from[0] - to[0]) <= 0.00001 && Math.abs(from[1] - to[1]) <= 0.00001) {
    return {
      km: '0.05',
      durationMin: 1,
      line: [from, to],
      estimated: true,
      provider: 'estimate',
    };
  }

  const cacheKey = `route:v1:${from[0].toFixed(5)},${from[1].toFixed(5)}->${to[0].toFixed(5)},${to[1].toFixed(5)}`;
  const cached = await cacheGet(sql, cacheKey);
  if (cached && cached.km && Array.isArray(cached.line) && cached.line.length >= 2) {
    return cached;
  }

  let result = null;

  // 1. Optional local stub
  if (env?.MAPS_STUB_URL) {
    try {
      const res = await fetchWithTimeout(`${stripTrailingSlash(env.MAPS_STUB_URL)}/maps/route`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'User-Agent': USER_AGENT, Accept: 'application/json' },
        body: JSON.stringify({ from, to }),
      });
      if (res.ok) {
        result = normalizeRouteResponse(await res.json(), 'stub');
      }
    } catch {
      // Fall through.
    }
  }

  // 2. Optional Google Routes API (WALK)
  if (!result && env?.GOOGLE_MAPS_API_KEY) {
    try {
      const res = await fetchWithTimeout('https://routes.googleapis.com/directions/v2:computeRoutes', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': env.GOOGLE_MAPS_API_KEY,
          'X-Goog-FieldMask': 'routes.distanceMeters,routes.duration,routes.polyline.encodedPolyline',
        },
        body: JSON.stringify({
          origin: { location: { latLng: { latitude: from[0], longitude: from[1] } } },
          destination: { location: { latLng: { latitude: to[0], longitude: to[1] } } },
          travelMode: 'WALK',
          units: 'METRIC',
        }),
      });
      if (res.ok) {
        const data = await res.json();
        const route = data?.routes?.[0];
        const meters = Number(route?.distanceMeters);
        const encoded = route?.polyline?.encodedPolyline;
        const decoded = encoded ? decodePolyline(encoded, 5).filter(isValidPoint) : [];
        if (Number.isFinite(meters) && meters >= 5 && decoded.length >= 2) {
          const kmNum = meters / 1000;
          const durSec = parseInt(String(route?.duration || '0'), 10);
          result = {
            km: Math.max(0.05, kmNum).toFixed(2),
            durationMin: Math.max(1, Math.round((Number.isFinite(durSec) && durSec > 0 ? durSec : kmNum * 840) / 60)),
            line: simplifyLine(decoded, MAX_ROUTE_POINTS),
            estimated: false,
            provider: 'google',
          };
        }
      }
    } catch {
      // Fall through.
    }
  }

  // 3. Valhalla FOSSGIS pedestrian (when straight-line distance <= 90 km)
  if (!result && haversineKm(from, to) <= 90) {
    try {
      const res = await fetchWithTimeout('https://valhalla1.openstreetmap.de/route', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'User-Agent': USER_AGENT, Accept: 'application/json' },
        body: JSON.stringify({
          locations: [
            { lat: from[0], lon: from[1], radius: 500 },
            { lat: to[0], lon: to[1], radius: 500 },
          ],
          costing: 'pedestrian',
          units: 'kilometers',
        }),
      });
      if (res.ok) {
        const data = await res.json();
        const leg = data?.trip?.legs?.[0];
        const summary = data?.trip?.summary || leg?.summary;
        const lengthKm = Number(summary?.length);
        const timeSec = Number(summary?.time);
        const decoded = leg?.shape ? decodePolyline6(leg.shape).filter(isValidPoint) : [];
        if (Number.isFinite(lengthKm) && lengthKm > 0 && decoded.length >= 2) {
          result = {
            km: Math.max(0.05, lengthKm).toFixed(2),
            durationMin: Math.max(1, Math.round((Number.isFinite(timeSec) && timeSec > 0 ? timeSec : lengthKm * 840) / 60)),
            line: simplifyLine(decoded, MAX_ROUTE_POINTS),
            estimated: false,
            provider: 'valhalla',
          };
        }
      }
    } catch {
      // Fall through to OSRM.
    }
  }

  // 4. FOSSGIS OSRM road fallback (accept waypoint snap up to 2000m)
  if (!result) {
    try {
      const osrmUrl = `https://routing.openstreetmap.de/routed-car/route/v1/driving/${from[1]},${from[0]};${to[1]},${to[0]}?overview=simplified&geometries=geojson&radiuses=1500;1500`;
      const res = await fetchWithTimeout(osrmUrl, {
        headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
      });
      if (res.ok) {
        const data = await res.json();
        const route = data?.routes?.[0];
        const waypointsOk = !Array.isArray(data?.waypoints) || data.waypoints.every(w => !(Number(w?.distance) > 2000));
        const coords = Array.isArray(route?.geometry?.coordinates)
          ? route.geometry.coordinates.map(([lng, lat]) => [Number(lat), Number(lng)]).filter(isValidPoint)
          : [];
        if (waypointsOk && Number.isFinite(route?.distance) && route.distance >= 5 && coords.length >= 2) {
          const kmNum = route.distance / 1000;
          result = {
            km: Math.max(0.05, kmNum).toFixed(2),
            durationMin: Math.max(1, Math.round(kmNum * 14)),
            line: simplifyLine(coords, MAX_ROUTE_POINTS),
            estimated: false,
            provider: 'osrm',
          };
        }
      }
    } catch {
      // Fall through to guaranteed walking estimate.
    }
  }

  if (result) {
    if (!result.estimated) {
      await cachePut(db, sql, cacheKey, result, ROUTE_CACHE_TTL_MS);
    }
    return result;
  }

  // 5. Guaranteed Haversine x 1.25 walking estimate fallback
  return makeRouteEstimate(from, to);
}

export async function handleMaps({ request, path, body, db, sql, env, actor, json }) {
  const ip = request.headers.get('CF-Connecting-IP') || 'local';
  await enforceRateLimit(db, sql, actor.id, ip);

  if (path === '/maps/search') {
    const url = new URL(request.url);
    const q = (url.searchParams.get('q') || '').trim();
    if (q.length < 2) return json({ places: [] });
    const lat = parseStrictNumber(url.searchParams.get('lat'));
    const lon = parseStrictNumber(url.searchParams.get('lon'));
    const places = await searchPlaces(db, sql, env, q, lat, lon);
    return json({ places });
  }

  if (path === '/maps/reverse') {
    const url = new URL(request.url);
    const lat = parseStrictNumber(url.searchParams.get('lat'));
    const lon = parseStrictNumber(url.searchParams.get('lon'));
    check(isValidCoord(lat, lon), 'Enter valid coordinates.', 400);
    const place = await reverseGeocode(db, sql, env, lat, lon);
    return json(place);
  }

  if (path === '/maps/resolve-url') {
    const place = await resolveGoogleMapsUrl(db, sql, env, body?.url);
    return json(place);
  }

  if (path === '/maps/route') {
    check(isValidPoint(body?.from) && isValidPoint(body?.to), 'Choose valid start and end coordinates.', 400);
    const route = await computeRoute(db, sql, env, body.from, body.to);
    return json(route);
  }

  check(false, 'Not found.', 404);
}

export { isValidCoord, isValidPoint, parseStrictNumber };
