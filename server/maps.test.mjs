import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseSync, traverse } from '@babel/core';
import {
  isValidPoint,
  isValidPinPair,
  formatCoordPair,
  haversineKm,
  estimateWalkingKm,
  parseDirectLocationInput,
  searchPlaces,
  reverseGeocode,
  resolveGoogleMapsUrl,
  fetchWalkingRoute,
  clearRouteCache,
  buildGoogleMapsDirectionsUrl,
  buildViharGoogleMapsUrl,
  buildGoogleMapsSearchUrl,
} from '../src/data/maps.mjs';

test('isValidPoint and isValidPinPair validate coordinate shapes and bounds', () => {
  assert.equal(isValidPoint([18.5204, 73.8567]), true);
  assert.equal(isValidPoint([-90, -180]), true);
  assert.equal(isValidPoint([90, 180]), true);
  assert.equal(isValidPoint([0, 0]), true);

  assert.equal(isValidPoint([90.001, 73.8]), false);
  assert.equal(isValidPoint([-91, 73.8]), false);
  assert.equal(isValidPoint([18.5, 180.001]), false);
  assert.equal(isValidPoint([18.5, -181]), false);
  assert.equal(isValidPoint([NaN, 73.8]), false);
  assert.equal(isValidPoint([18.5, Infinity]), false);
  assert.equal(isValidPoint(['18.5', '73.8']), false);
  assert.equal(isValidPoint([18.5]), false);
  assert.equal(isValidPoint([18.5, 73.8, 0]), false);
  assert.equal(isValidPoint(null), false);
  assert.equal(isValidPoint({ lat: 18.5, lng: 73.8 }), false);

  assert.equal(isValidPinPair([[18.5204, 73.8567], [18.5008, 73.8516]]), true);
  assert.equal(isValidPinPair([[18.5204, 73.8567]]), false);
  assert.equal(isValidPinPair([[18.5204, 73.8567], null]), false);
  assert.equal(isValidPinPair([[95, 73.8567], [18.5008, 73.8516]]), false);
  assert.equal(isValidPinPair(null), false);
});

test('formatCoordPair formats to 6 decimals with unencoded comma', () => {
  assert.equal(formatCoordPair([18.5204, 73.8567]), '18.520400,73.856700');
  assert.equal(formatCoordPair([-33.8688197, 151.2092956]), '-33.868820,151.209296');
  assert.equal(formatCoordPair([-0, -0]), '0.000000,0.000000');
  assert.equal(formatCoordPair(null), '');
});

test('haversineKm and estimateWalkingKm compute accurate distances and minimum floor', () => {
  const pune = [18.5204, 73.8567];
  const mumbai = [19.076, 72.8777];
  const shaniwar = [18.5196, 73.8553];
  const sarasBaug = [18.5008, 73.8516];

  assert.equal(haversineKm(pune, pune), 0);
  const puneMumbai = haversineKm(pune, mumbai);
  assert.ok(puneMumbai > 118 && puneMumbai < 122, `expected ~120km, got ${puneMumbai}`);
  assert.ok(Math.abs(puneMumbai - haversineKm(mumbai, pune)) < 1e-9);
  assert.equal(haversineKm(null, pune), 0);

  // Same point and tiny distances clamp to "0.05"
  assert.equal(estimateWalkingKm(pune, pune), '0.05');
  assert.equal(estimateWalkingKm([18.52, 73.85], [18.52005, 73.85005]), '0.05');

  // Walking estimate is 1.25x straight-line fixed to 2 decimals
  const expected = Math.max(0.05, haversineKm(shaniwar, sarasBaug) * 1.25).toFixed(2);
  assert.equal(estimateWalkingKm(shaniwar, sarasBaug), expected);
  assert.match(expected, /^\d+\.\d{2}$/);
});

test('parseDirectLocationInput parses raw coordinates and rejects out-of-bounds values', () => {
  assert.deepEqual(parseDirectLocationInput('18.5204, 73.8567'), {
    type: 'coords', lat: 18.5204, lng: 73.8567,
  });
  assert.deepEqual(parseDirectLocationInput('18.5204,73.8567'), {
    type: 'coords', lat: 18.5204, lng: 73.8567,
  });
  assert.deepEqual(parseDirectLocationInput('  18.5204   73.8567  '), {
    type: 'coords', lat: 18.5204, lng: 73.8567,
  });
  assert.deepEqual(parseDirectLocationInput('-33.8688, 151.2093'), {
    type: 'coords', lat: -33.8688, lng: 151.2093,
  });

  // Out of bounds
  assert.equal(parseDirectLocationInput('91.0, 73.8567'), null);
  assert.equal(parseDirectLocationInput('18.5204, 181.2'), null);
  assert.equal(parseDirectLocationInput('-95, 20'), null);
});

test('parseDirectLocationInput parses Google Maps URLs with inline coords', () => {
  // !3d!4d takes priority over /@lat,lng and extracts /maps/place/<Name>/
  const placeUrl =
    'https://www.google.com/maps/place/Shaniwar+Wada/@18.520000,73.856000,17z/data=!3m1!4b1!4m6!3m5!1s0x3bc2c065144d8edf:0x3703b8095866c54b!8m2!3d18.5194647!4d73.8553175';
  assert.deepEqual(parseDirectLocationInput(placeUrl), {
    type: 'coords',
    lat: 18.5194647,
    lng: 73.8553175,
    label: 'Shaniwar Wada',
  });

  // /@lat,lng with place label
  const atPlaceUrl = 'https://www.google.com/maps/place/Saras%20Baug/@18.5008,73.8516,16z';
  assert.deepEqual(parseDirectLocationInput(atPlaceUrl), {
    type: 'coords',
    lat: 18.5008,
    lng: 73.8516,
    label: 'Saras Baug',
  });

  // /@lat,lng without place label
  const atOnlyUrl = 'https://www.google.com/maps/@19.6215,74.6669,15z';
  assert.deepEqual(parseDirectLocationInput(atOnlyUrl), {
    type: 'coords',
    lat: 19.6215,
    lng: 74.6669,
    label: undefined,
  });

  // Query parameter variants: q, query, ll, destination
  assert.deepEqual(parseDirectLocationInput('https://maps.google.com/?q=18.5204,73.8567'), {
    type: 'coords', lat: 18.5204, lng: 73.8567, label: undefined,
  });
  assert.deepEqual(
    parseDirectLocationInput('https://maps.google.com/?q=18.5204,73.8567(Shaniwar+Wada)'),
    { type: 'coords', lat: 18.5204, lng: 73.8567, label: 'Shaniwar Wada' },
  );
  assert.deepEqual(
    parseDirectLocationInput('https://maps.google.com/?q=loc:18.5204,73.8567(Shaniwar+Wada)'),
    { type: 'coords', lat: 18.5204, lng: 73.8567, label: 'Shaniwar Wada' },
  );
  assert.deepEqual(
    parseDirectLocationInput('https://maps.google.com/?q=loc:18.5204,73.8567(Shaniwar Wada)'),
    { type: 'coords', lat: 18.5204, lng: 73.8567, label: 'Shaniwar Wada' },
  );
  assert.deepEqual(
    parseDirectLocationInput('https://maps.google.com/?q=loc:18.5204,73.8567+(Saras+Baug)'),
    { type: 'coords', lat: 18.5204, lng: 73.8567, label: 'Saras Baug' },
  );
  assert.deepEqual(
    parseDirectLocationInput('https://maps.google.com/?q=loc%3A18.5204%2C73.8567%28Saras%20Baug%29&z=16'),
    { type: 'coords', lat: 18.5204, lng: 73.8567, label: 'Saras Baug' },
  );
  assert.deepEqual(
    parseDirectLocationInput('https://maps.google.com/?q=loc:18.5204,73.8567'),
    { type: 'coords', lat: 18.5204, lng: 73.8567, label: undefined },
  );
  assert.deepEqual(
    parseDirectLocationInput('https://maps.google.com/?q=18.5204,73.8567+(Label)'),
    { type: 'coords', lat: 18.5204, lng: 73.8567, label: 'Label' },
  );
  assert.deepEqual(
    parseDirectLocationInput('https://maps.google.com/?q=18.5204,73.8567%28Label%29'),
    { type: 'coords', lat: 18.5204, lng: 73.8567, label: 'Label' },
  );
  assert.deepEqual(
    parseDirectLocationInput('https://www.google.com/maps/search/?api=1&query=18.5204%2C73.8567'),
    { type: 'coords', lat: 18.5204, lng: 73.8567, label: undefined },
  );
  assert.deepEqual(
    parseDirectLocationInput('https://maps.google.co.in/?ll=19.9975,73.7898&z=14'),
    { type: 'coords', lat: 19.9975, lng: 73.7898, label: undefined },
  );
  assert.deepEqual(
    parseDirectLocationInput(
      'https://www.google.co.in/maps/dir/?api=1&destination=18.5161,73.8567&travelmode=walking',
    ),
    { type: 'coords', lat: 18.5161, lng: 73.8567, label: undefined },
  );
});

test('parseDirectLocationInput detects Google Maps short/share URLs and rejects plain text/other URLs', () => {
  assert.deepEqual(parseDirectLocationInput('https://maps.app.goo.gl/abc123XYZ'), {
    type: 'google_url',
    url: 'https://maps.app.goo.gl/abc123XYZ',
  });
  assert.deepEqual(parseDirectLocationInput('https://goo.gl/maps/xyz789'), {
    type: 'google_url',
    url: 'https://goo.gl/maps/xyz789',
  });
  assert.deepEqual(parseDirectLocationInput('https://www.goo.gl/maps/xyz789'), {
    type: 'google_url',
    url: 'https://www.goo.gl/maps/xyz789',
  });
  assert.deepEqual(parseDirectLocationInput('https://maps.google.com/?cid=1234567890'), {
    type: 'google_url',
    url: 'https://maps.google.com/?cid=1234567890',
  });
  assert.deepEqual(parseDirectLocationInput('https://maps.google.co.in/?cid=1234567890'), {
    type: 'google_url',
    url: 'https://maps.google.co.in/?cid=1234567890',
  });
  assert.deepEqual(parseDirectLocationInput('https://www.google.com/maps/place/Shaniwar+Wada'), {
    type: 'google_url',
    url: 'https://www.google.com/maps/place/Shaniwar+Wada',
  });
  assert.deepEqual(parseDirectLocationInput('https://m.google.com/maps/place/Shaniwar+Wada'), {
    type: 'google_url',
    url: 'https://m.google.com/maps/place/Shaniwar+Wada',
  });
  assert.deepEqual(
    parseDirectLocationInput('https://google.co.in/maps/search/?api=1&query=Shaniwar+Wada'),
    {
      type: 'google_url',
      url: 'https://google.co.in/maps/search/?api=1&query=Shaniwar+Wada',
    },
  );
  assert.deepEqual(
    parseDirectLocationInput('https://m.google.co.in/maps/search/?api=1&query=Shaniwar+Wada'),
    {
      type: 'google_url',
      url: 'https://m.google.co.in/maps/search/?api=1&query=Shaniwar+Wada',
    },
  );
  assert.deepEqual(
    parseDirectLocationInput(
      'https://consent.google.com/m?continue=https%3A%2F%2Fwww.google.com%2Fmaps%2Fplace%2FSaras%2BBaug',
    ),
    {
      type: 'google_url',
      url: 'https://consent.google.com/m?continue=https%3A%2F%2Fwww.google.com%2Fmaps%2Fplace%2FSaras%2BBaug',
    },
  );
  // Multi-line Android share text
  assert.deepEqual(
    parseDirectLocationInput('Shaniwar Wada\nhttps://maps.app.goo.gl/shareLink42'),
    {
      type: 'google_url',
      url: 'https://maps.app.goo.gl/shareLink42',
    },
  );

  // Non-matching inputs & hosts/paths outside backend allowlist
  assert.equal(parseDirectLocationInput('Shaniwar Wada, Pune'), null);
  assert.equal(parseDirectLocationInput('https://example.com/maps/@18.52,73.85'), null);
  assert.equal(parseDirectLocationInput('https://maps.google.com.evil.com/?q=18.5,73.8'), null);
  assert.equal(parseDirectLocationInput('https://www.google.com/search?q=Pune'), null);
  assert.equal(parseDirectLocationInput('https://www.google.com/search?q=18.52,73.85'), null);
  assert.equal(parseDirectLocationInput('https://maps.google.co.uk/?q=18.52,73.85'), null);
  assert.equal(parseDirectLocationInput('https://www.google.de/maps/@18.52,73.85,15z'), null);
  assert.equal(parseDirectLocationInput('https://goo.gl/other/xyz789'), null);
  assert.equal(parseDirectLocationInput('https://consent.google.com/other?continue=https%3A%2F%2Fmaps.google.com'), null);
  assert.equal(parseDirectLocationInput('https://consent.google.com/malicious'), null);
  assert.equal(parseDirectLocationInput(''), null);
  assert.equal(parseDirectLocationInput(null), null);
});

test('buildGoogleMapsSearchUrl formats coordinates, queries, leading + coords, and empty inputs', () => {
  assert.equal(
    buildGoogleMapsSearchUrl('Shaniwar Wada', [18.5196, 73.8553]),
    'https://www.google.com/maps/search/?api=1&query=18.519600,73.855300',
  );
  assert.equal(
    buildGoogleMapsSearchUrl('Shaniwar Wada, Pune'),
    'https://www.google.com/maps/search/?api=1&query=Shaniwar%20Wada%2C%20Pune',
  );
  // Leading + is stripped from valid coordinate strings; invalid coords are percent-encoded
  assert.equal(
    buildGoogleMapsSearchUrl('+18.52,+73.85'),
    'https://www.google.com/maps/search/?api=1&query=18.52,73.85',
  );
  assert.equal(
    buildGoogleMapsSearchUrl('-18.52,+73.85'),
    'https://www.google.com/maps/search/?api=1&query=-18.52,73.85',
  );
  assert.equal(
    buildGoogleMapsSearchUrl('+95.0,+73.85'),
    'https://www.google.com/maps/search/?api=1&query=%2B95.0%2C%2B73.85',
  );
  assert.equal(
    buildGoogleMapsSearchUrl('18.52,200.0'),
    'https://www.google.com/maps/search/?api=1&query=18.52%2C200.0',
  );
  assert.equal(buildGoogleMapsSearchUrl('', null), 'https://www.google.com/maps/');
});

test('buildGoogleMapsDirectionsUrl handles pinned, unpinned, same-point, single-point, and waypoints', () => {
  // Pinned endpoints: exact 6-decimal coords with unencoded commas
  assert.equal(
    buildGoogleMapsDirectionsUrl({
      pins: [[18.5196, 73.8553], [18.5008, 73.8516]],
      from: 'Shaniwar Wada',
      to: 'Saras Baug',
    }),
    'https://www.google.com/maps/dir/?api=1&origin=18.519600,73.855300&destination=18.500800,73.851600&travelmode=walking',
  );

  // Unpinned text endpoints
  assert.equal(
    buildGoogleMapsDirectionsUrl({ from: 'Shaniwar Wada, Pune', to: 'Saras Baug, Pune' }),
    'https://www.google.com/maps/dir/?api=1&origin=Shaniwar%20Wada%2C%20Pune&destination=Saras%20Baug%2C%20Pune&travelmode=walking',
  );

  // Single endpoint -> search URL
  assert.equal(
    buildGoogleMapsDirectionsUrl({ from: 'Shrirampur', to: '' }),
    'https://www.google.com/maps/search/?api=1&query=Shrirampur',
  );
  assert.equal(
    buildGoogleMapsDirectionsUrl({ pins: [null, [18.5008, 73.8516]], from: '', to: 'Saras Baug' }),
    'https://www.google.com/maps/search/?api=1&query=18.500800,73.851600',
  );

  // Same origin & destination without distinct pins -> search URL
  assert.equal(
    buildGoogleMapsDirectionsUrl({ from: 'Pune', to: '  pune  ' }),
    'https://www.google.com/maps/search/?api=1&query=Pune',
  );
  assert.equal(
    buildGoogleMapsDirectionsUrl({
      pins: [[18.5204, 73.8567], [18.5204, 73.8567]],
      from: 'A',
      to: 'B',
    }),
    'https://www.google.com/maps/search/?api=1&query=18.520400,73.856700',
  );

  // Same text names WITH distinct pins -> walking directions
  assert.equal(
    buildGoogleMapsDirectionsUrl({
      pins: [[18.52, 73.85], [18.5, 73.85]],
      from: 'Pune',
      to: 'Pune',
    }),
    'https://www.google.com/maps/dir/?api=1&origin=18.520000,73.850000&destination=18.500000,73.850000&travelmode=walking',
  );

  // Leading + normalized out of coordinate endpoints & waypoints; same-endpoint check matches normalized coords
  assert.equal(
    buildGoogleMapsDirectionsUrl({
      from: '+18.52,+73.85',
      to: '-18.50,+73.85',
      waypoints: ['+18.51,+73.85'],
    }),
    'https://www.google.com/maps/dir/?api=1&origin=18.52,73.85&destination=-18.50,73.85&travelmode=walking&waypoints=18.51,73.85',
  );
  assert.equal(
    buildGoogleMapsDirectionsUrl({
      from: '+18.52,+73.85',
      to: '18.52,73.85',
    }),
    'https://www.google.com/maps/search/?api=1&query=18.52,73.85',
  );

  // Waypoints joined by %7C (no raw |), keeping commas in coords unencoded, capped at 9
  const manyWaypoints = Array.from({ length: 12 }, (_, idx) => [18.5 + idx * 0.01, 73.8 + idx * 0.01]);
  const urlWithMany = buildGoogleMapsDirectionsUrl({
    pins: [[18.49, 73.79], [18.7, 74.0]],
    waypoints: manyWaypoints,
  });
  const wpParam = urlWithMany.split('&waypoints=')[1];
  const wpItems = wpParam.split('%7C');
  assert.equal(wpItems.length, 9);
  assert.equal(wpItems[0], '18.500000,73.800000');
  assert.equal(wpItems[8], '18.580000,73.880000');
  assert.ok(!wpParam.includes('|'));
  assert.ok(!wpParam.includes('%2C'));

  // Mixed coord & text waypoints
  assert.equal(
    buildGoogleMapsDirectionsUrl({
      from: 'Pune',
      to: 'Nashik',
      waypoints: [[18.7606, 73.8636], 'Narayangaon, MH'],
    }),
    'https://www.google.com/maps/dir/?api=1&origin=Pune&destination=Nashik&travelmode=walking&waypoints=18.760600,73.863600%7CNarayangaon%2C%20MH',
  );

  // Empty inputs
  assert.equal(buildGoogleMapsDirectionsUrl({}), 'https://www.google.com/maps/');
});

test('buildViharGoogleMapsUrl handles single-day, multi-day, and empty routeSegments', () => {
  // Single-day pinned Vihar
  assert.equal(
    buildViharGoogleMapsUrl({
      startCity: 'Pune',
      destination: 'Saras Baug',
      routeSegments: [
        { day: 1, from: 'Shaniwar Wada', to: 'Saras Baug', pins: [[18.5196, 73.8553], [18.5008, 73.8516]] },
      ],
    }),
    'https://www.google.com/maps/dir/?api=1&origin=18.519600,73.855300&destination=18.500800,73.851600&travelmode=walking',
  );

  // Multi-day Vihar with pinned and unpinned segments
  assert.equal(
    buildViharGoogleMapsUrl({
      startCity: 'Pune',
      destination: 'Nashik',
      routeSegments: [
        { day: 1, from: 'Pune', to: 'Chakan', pins: [[18.5204, 73.8567], [18.7606, 73.8636]] },
        { day: 2, from: 'Chakan', to: 'Narayangaon' },
        { day: 3, from: 'Narayangaon', to: 'Nashik', pins: [[19.1197, 73.9737], [19.9975, 73.7898]] },
      ],
    }),
    'https://www.google.com/maps/dir/?api=1&origin=18.520400,73.856700&destination=19.997500,73.789800&travelmode=walking&waypoints=18.760600,73.863600%7C19.119700,73.973700',
  );

  // Empty routeSegments falls back to startCity -> destination
  assert.equal(
    buildViharGoogleMapsUrl({
      startCity: 'Shrirampur',
      destination: 'Rahata',
      routeSegments: [],
    }),
    'https://www.google.com/maps/dir/?api=1&origin=Shrirampur&destination=Rahata&travelmode=walking',
  );

  // Null/empty vihar
  assert.equal(buildViharGoogleMapsUrl(null), 'https://www.google.com/maps/');
});

test('HTTP helpers pass auth headers, cache routes (LRU 100), and fall back cleanly on failure', async (t) => {
  const originalFetch = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = originalFetch;
    clearRouteCache();
  });

  const authHeaders = () => ({ Authorization: 'Bearer test-token' });
  const apiBase = 'https://api.example.test/';
  const calls = [];

  globalThis.fetch = async (url, init) => {
    calls.push({ url, init });
    if (url.includes('/maps/search')) {
      return new Response(
        JSON.stringify({
          places: [{ title: 'Shaniwar Wada', subtitle: 'Pune', lat: 18.5196, lng: 73.8553 }],
        }),
        { status: 200 },
      );
    }
    if (url.includes('/maps/reverse')) {
      if (url.includes('lat=19.')) {
        return new Response(
          JSON.stringify({
            title: 'Shrirampur Sangh Bhavan',
            subtitle: 'Shrirampur, Maharashtra',
            fullLabel: 'Shrirampur Sangh Bhavan, Shrirampur, Maharashtra',
            lat: 19.6215,
            lng: 74.6669,
            source: 'nominatim',
          }),
          { status: 200 },
        );
      }
      throw new Error('offline');
    }
    if (url.includes('/maps/resolve-url')) {
      return new Response(
        JSON.stringify({
          title: 'Saras Baug',
          subtitle: 'Pune, Maharashtra',
          fullLabel: 'Saras Baug, Pune, Maharashtra',
          lat: 18.5008,
          lng: 73.8516,
          source: 'google_maps_link',
        }),
        { status: 200 },
      );
    }
    if (url.includes('/maps/route')) {
      const body = JSON.parse(init.body);
      if (body.from[0] < 0) {
        return new Response(JSON.stringify({ error: 'upstream_down' }), { status: 502 });
      }
      return new Response(
        JSON.stringify({
          km: '2.45',
          durationMin: 32,
          line: [body.from, body.to],
          estimated: false,
          provider: 'osrm',
        }),
        { status: 200 },
      );
    }
    return new Response('{}', { status: 404 });
  };

  // searchPlaces
  const searchRes = await searchPlaces('Shaniwar Wada', {
    apiBase,
    authHeaders,
    lat: 18.52,
    lon: 73.85,
  });
  assert.equal(searchRes.places.length, 1);
  assert.deepEqual(searchRes.places[0].point, [18.5196, 73.8553]);
  assert.equal(calls[0].init.headers.Authorization, 'Bearer test-token');
  assert.ok(calls[0].url.startsWith('https://api.example.test/maps/search?q=Shaniwar%20Wada&lat=18.52&lon=73.85'));

  // reverseGeocode parses direct backend response and falls back on network error
  const revOk = await reverseGeocode(19.6215, 74.6669, { apiBase, authHeaders });
  assert.equal(revOk.title, 'Shrirampur Sangh Bhavan');
  assert.equal(revOk.source, 'nominatim');
  assert.deepEqual(revOk.point, [19.6215, 74.6669]);

  const revRes = await reverseGeocode(18.5204, 73.8567, { apiBase, authHeaders });
  assert.equal(revRes.title, 'Pinned location');
  assert.equal(revRes.subtitle, '18.520400,73.856700');
  assert.equal(revRes.lat, 18.5204);
  assert.equal(revRes.lng, 73.8567);
  assert.equal(revRes.source, 'coords');

  // resolveGoogleMapsUrl
  const resolved = await resolveGoogleMapsUrl('https://maps.app.goo.gl/abc', {
    apiBase,
    authHeaders,
  });
  assert.equal(resolved.place.title, 'Saras Baug');
  assert.deepEqual(resolved.place.point, [18.5008, 73.8516]);

  // fetchWalkingRoute caches server results and falls back to client estimate on error
  clearRouteCache();
  const routeCallsBefore = calls.length;
  const r1 = await fetchWalkingRoute([18.5196, 73.8553], [18.5008, 73.8516], {
    apiBase,
    authHeaders,
  });
  assert.equal(r1.km, '2.45');
  assert.equal(r1.durationMin, 32);
  assert.equal(r1.estimated, false);
  assert.equal(r1.provider, 'osrm');
  assert.equal(calls.length, routeCallsBefore + 1);

  // Second call hits cache (no extra fetch)
  const r1Cached = await fetchWalkingRoute([18.5196, 73.8553], [18.5008, 73.8516], {
    apiBase,
    authHeaders,
  });
  assert.deepEqual(r1Cached, r1);
  assert.equal(calls.length, routeCallsBefore + 1);

  // LRU cache evicts least-recently-used entry beyond 100 entries
  clearRouteCache();
  const lruStart = calls.length;
  const p0 = [18.0, 73.0];
  const p1 = [18.001, 73.0];
  await fetchWalkingRoute(p0, [18.5, 73.5], { apiBase, authHeaders });
  await fetchWalkingRoute(p1, [18.5, 73.5], { apiBase, authHeaders });
  // Touch p0 so p1 becomes the oldest entry
  await fetchWalkingRoute(p0, [18.5, 73.5], { apiBase, authHeaders });
  assert.equal(calls.length, lruStart + 2);
  for (let i = 2; i <= 100; i += 1) {
    await fetchWalkingRoute([18.0 + i * 0.001, 73.0], [18.5, 73.5], { apiBase, authHeaders });
  }
  assert.equal(calls.length, lruStart + 101);
  // p0 should still be cached, p1 should have been evicted
  await fetchWalkingRoute(p0, [18.5, 73.5], { apiBase, authHeaders });
  assert.equal(calls.length, lruStart + 101);
  await fetchWalkingRoute(p1, [18.5, 73.5], { apiBase, authHeaders });
  assert.equal(calls.length, lruStart + 102);

  // Server 502 falls back to client-side estimate
  const fallback = await fetchWalkingRoute([-10, 70], [-10.02, 70.02], {
    apiBase,
    authHeaders,
  });
  assert.equal(fallback.estimated, true);
  assert.equal(fallback.provider, 'estimate');
  assert.equal(fallback.km, estimateWalkingKm([-10, 70], [-10.02, 70.02]));
  assert.equal(fallback.durationMin, Math.max(1, Math.round(Number(fallback.km) * 14)));
  assert.deepEqual(fallback.line, [[-10, 70], [-10.02, 70.02]]);

  // Aborted request returns null without falling back
  const abortCtrl = new AbortController();
  abortCtrl.abort();
  const aborted = await fetchWalkingRoute([19.0, 73.0], [19.1, 73.1], {
    apiBase,
    authHeaders,
    signal: abortCtrl.signal,
  });
  assert.equal(aborted, null);
});

test('src/services/maps.js parses cleanly with no undeclared references and exports full API', () => {
  const filename = 'src/services/maps.js';
  const source = readFileSync(filename, 'utf8');
  const tree = parseSync(source, {
    filename,
    configFile: false,
    babelrc: false,
    parserOpts: { plugins: ['jsx'] },
  });
  const exported = new Set();
  traverse(tree, {
    Program(path) {
      assert.deepEqual(
        Object.keys(path.scope.globals).filter((k) => !(k in globalThis) && k !== '__DEV__'),
        [],
      );
    },
    ExportNamedDeclaration(path) {
      for (const spec of path.node.specifiers || []) {
        if (spec.exported?.name) exported.add(spec.exported.name);
      }
      if (path.node.declaration?.id?.name) {
        exported.add(path.node.declaration.id.name);
      }
    },
  });

  for (const name of [
    'isValidPoint',
    'isValidPinPair',
    'formatCoordPair',
    'haversineKm',
    'estimateWalkingKm',
    'parseDirectLocationInput',
    'searchPlaces',
    'reverseGeocode',
    'resolveGoogleMapsUrl',
    'fetchWalkingRoute',
    'buildGoogleMapsDirectionsUrl',
    'buildViharGoogleMapsUrl',
    'buildGoogleMapsSearchUrl',
    'openGoogleMapsUrl',
    'openWalkingDirections',
    'openViharInGoogleMaps',
  ]) {
    assert.ok(exported.has(name), `missing export ${name} from ${filename}`);
  }
});
