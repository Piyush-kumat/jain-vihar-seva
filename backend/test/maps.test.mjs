import { DatabaseSync } from 'node:sqlite';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.mjs';
import { day } from '../src/rules.mjs';
import { USER_AGENT, cleanPlaceLabel, decodePolyline6, haversineKm, simplifyLine } from '../src/maps.mjs';

const MIGRATIONS_DIR = new URL('../migrations/', import.meta.url);
const ALL_MIGRATIONS = readdirSync(MIGRATIONS_DIR)
  .filter(file => file.endsWith('.sql'))
  .sort()
  .map(file => file.slice(0, -4));

function createHarness(t, { includeGeoCache = true } = {}) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const migrations = includeGeoCache ? ALL_MIGRATIONS : ALL_MIGRATIONS.filter(m => m !== '0006_geo_cache');
  for (const name of migrations) {
    db.exec(readFileSync(new URL(name + '.sql', MIGRATIONS_DIR), 'utf8'));
  }
  const BETTER_AUTH_SECRET = crypto.randomUUID();
  const DB = {
    exec: sql => db.exec(sql),
    dump() {},
    prepare(query) {
      const stmt = db.prepare(query);
      let args = [];
      return {
        bind(...values) { args = values; return this; },
        first: () => stmt.get(...args),
        run: () => stmt.run(...args),
        all: () => ({ results: stmt.all(...args), meta: { changes: 1 } }),
      };
    },
    batch(stmts) {
      db.exec('BEGIN');
      try { const rows = stmts.map(x => x.all()); db.exec('COMMIT'); return rows; }
      catch (e) { db.exec('ROLLBACK'); throw e; }
    },
  };

  async function req(path, { method, body, token, env = {}, headers = {} } = {}) {
    const m = method || (body !== undefined ? 'POST' : 'GET');
    const request = new Request('https://local' + path, {
      method: m,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      headers: {
        ...(token ? { Authorization: 'Bearer ' + token } : {}),
        ...headers,
      },
    });
    const res = await worker.fetch(request, { DB, BETTER_AUTH_SECRET, ...env });
    const data = await res.json();
    return { status: res.status, data, res };
  }

  async function signup(mobile = '9000000101', makeAdmin = false) {
    const { status, data } = await req('/signup', {
      body: { name: 'Sevak', mobile, city: 'Pune', state: 'Maharashtra', password: 'Password1!' },
    });
    assert.equal(status, 200, data.error || '');
    if (makeAdmin) {
      db.prepare("UPDATE users SET role='super_admin' WHERE id=?").run(data.currentUserId);
    }
    return data;
  }

  return { db, DB, BETTER_AUTH_SECRET, req, signup };
}

function mockFetch(t, handler) {
  const original = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (input, init = {}) => {
    const url = typeof input === 'string' ? input : input.url;
    calls.push({ url, init });
    return handler(url, init, calls);
  };
  t.after(() => { globalThis.fetch = original; });
  return calls;
}

function jsonResponse(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
}

function encodePolyline6(points) {
  const encodeSigned = value => {
    let v = value < 0 ? ~(value << 1) : (value << 1);
    let out = '';
    while (v >= 0x20) {
      out += String.fromCharCode((0x20 | (v & 0x1f)) + 63);
      v >>= 5;
    }
    out += String.fromCharCode(v + 63);
    return out;
  };
  let prevLat = 0;
  let prevLng = 0;
  let encoded = '';
  for (const [lat, lng] of points) {
    const iLat = Math.round(lat * 1e6);
    const iLng = Math.round(lng * 1e6);
    encoded += encodeSigned(iLat - prevLat) + encodeSigned(iLng - prevLng);
    prevLat = iLat;
    prevLng = iLng;
  }
  return encoded;
}

test('helper functions: cleanPlaceLabel, haversineKm, decodePolyline6, simplifyLine', () => {
  assert.equal(cleanPlaceLabel(['Pune', 'pune', 'Maharashtra', 'Pune']), 'Pune, Maharashtra');
  const longLabel = cleanPlaceLabel([
    'Shri Shwetambar Murtipujak Jain Derasar Temple',
    'Mahatma Gandhi Road',
    'Shaniwar Peth',
    'Pune City',
    'Maharashtra',
    'India',
  ], 95);
  assert.ok(longLabel.length <= 95, 'expected <= 95, got ' + longLabel.length);
  assert.ok(!longLabel.endsWith(','));
  assert.equal(longLabel, 'Shri Shwetambar Murtipujak Jain Derasar Temple, Mahatma Gandhi Road, Shaniwar Peth, Pune City');

  const noCommaLong = cleanPlaceLabel(['word '.repeat(30)], 95);
  assert.ok(noCommaLong.length <= 95);
  assert.ok(!noCommaLong.endsWith(' '));

  const dist = haversineKm([18.5196, 73.8553], [18.5161, 73.8567]);
  assert.ok(dist > 0.3 && dist < 0.6);

  const pts = [[18.5196, 73.8553], [18.5180, 73.8560], [18.5161, 73.8567]];
  const decoded = decodePolyline6(encodePolyline6(pts));
  assert.equal(decoded.length, 3);
  assert.ok(Math.abs(decoded[0][0] - 18.5196) < 1e-5);
  assert.ok(Math.abs(decoded[2][1] - 73.8567) < 1e-5);

  const many = Array.from({ length: 250 }, (_, i) => [18.5 + i * 0.001, 73.8 + i * 0.001]);
  const simplified = simplifyLine(many, 160);
  assert.equal(simplified.length, 160);
  assert.deepEqual(simplified[0], many[0]);
  assert.deepEqual(simplified[159], many[249]);
});

test('/maps/* requires authentication and enforces HTTP methods', async t => {
  const { req, signup } = createHarness(t);

  for (const [path, method, body] of [
    ['/maps/search?q=Pune', 'GET', undefined],
    ['/maps/reverse?lat=18.52&lon=73.85', 'GET', undefined],
    ['/maps/resolve-url', 'POST', { url: '18.52, 73.85' }],
    ['/maps/route', 'POST', { from: [18.52, 73.85], to: [18.53, 73.86] }],
  ]) {
    const res = await req(path, { method, body });
    assert.equal(res.status, 401, `${method} ${path} should require auth`);
  }

  const user = await signup();
  const m1 = await req('/maps/search?q=Pune', { method: 'POST', body: {}, token: user.token });
  assert.equal(m1.status, 405);
  assert.equal(m1.data.error, 'Method not allowed.');
  assert.equal(m1.res.headers.get('allow'), 'GET');

  const m2 = await req('/maps/reverse?lat=18.52&lon=73.85', { method: 'POST', body: {}, token: user.token });
  assert.equal(m2.status, 405);
  assert.equal(m2.res.headers.get('allow'), 'GET');

  const m3 = await req('/maps/resolve-url', { method: 'GET', token: user.token });
  assert.equal(m3.status, 405);
  assert.equal(m3.res.headers.get('allow'), 'POST');

  const m4 = await req('/maps/route', { method: 'GET', token: user.token });
  assert.equal(m4.status, 405);
  assert.equal(m4.res.headers.get('allow'), 'POST');

  // 405 is checked BEFORE auth and body parsing
  const unauthWrongMethod = await req('/maps/search?q=Pune', { method: 'POST', body: {} });
  assert.equal(unauthWrongMethod.status, 405);
  assert.equal(unauthWrongMethod.res.headers.get('allow'), 'GET');
});

test('/maps/search: Nominatim, Photon fallback, Open-Meteo fallback, Sangh boost, cache, dedup & truncation', async t => {
  const { req, signup } = createHarness(t);
  const admin = await signup('9000000102', true);

  // Short query returns empty without calling fetch
  const shortCalls = mockFetch(t, () => { throw new Error('Should not fetch for 1-char query'); });
  const shortRes = await req('/maps/search?q=a', { token: admin.token });
  assert.equal(shortRes.status, 200);
  assert.deepEqual(shortRes.data, { places: [] });
  assert.equal(shortCalls.length, 0);

  // Seed approved Vihar with pinned stops to test local Sangh boost (both start_city day-1 pins[0] and to_city pins[1])
  const viharRes = await req('/vihars', {
    token: admin.token,
    body: {
      title: 'Pune Morning Vihar',
      schedule: '6:00 AM',
      startDate: day(),
      endDate: day(),
      sanghId: 'SANGH001',
      startCity: 'Pune Sangh Bhavan, Pune',
      routeSegments: [{
        to: 'Pune Jain Derasar, Pune',
        km: 2.5,
        pins: [[18.5200, 73.8550], [18.5300, 73.8650]],
      }],
    },
  });
  assert.equal(viharRes.status, 200);

  // 1. Nominatim returns >= 3 results (including duplicate within 500m & very long label > 95 chars)
  const longName = 'Shri Digambar Jain Atishay Kshetra Temple Complex Near Old Market Chowk Main Road Historic District';
  const calls1 = mockFetch(t, (url, init) => {
    assert.ok(url.startsWith('https://nominatim.openstreetmap.org/search?'), 'Unexpected URL: ' + url);
    assert.equal(init.headers['User-Agent'], USER_AGENT);
    return jsonResponse([
      // Duplicate of local Sangh stop within 500m (should be deduplicated in favor of Sangh stop)
      {
        lat: '18.5201', lon: '73.8551', name: 'Pune Sangh Bhavan',
        address: { city: 'Pune', state: 'Maharashtra' },
      },
      {
        lat: '18.5196', lon: '73.8553', name: 'Shaniwar Wada',
        address: { suburb: 'Shaniwar Peth', city: 'Pune', state: 'Maharashtra' },
      },
      // Duplicate of Shaniwar Wada within 100m
      {
        lat: '18.5197', lon: '73.8554', name: 'Shaniwar  Wada!',
        address: { suburb: 'Shaniwar Peth', city: 'Pune', state: 'Maharashtra' },
      },
      {
        lat: '18.5008', lon: '73.8516', name: longName,
        address: { suburb: 'Swargate', city: 'Pune', state: 'Maharashtra' },
      },
      {
        lat: '18.5522', lon: '73.9015', name: 'Aga Khan Palace',
        address: { suburb: 'Yerwada', city: 'Pune', state: 'Maharashtra' },
      },
      {
        lat: '18.5161', lon: '73.8567', name: 'Dagdusheth Temple',
        address: { city: 'Pune', state: 'Maharashtra' },
      },
      {
        lat: '18.5314', lon: '73.8446', name: 'Shivajinagar',
        address: { city: 'Pune', state: 'Maharashtra' },
      },
    ]);
  });

  const search1 = await req('/maps/search?q=Pune', { token: admin.token });
  assert.equal(search1.status, 200);
  assert.equal(calls1.length, 1, 'Should only call Nominatim when >= 3 unique results');
  assert.equal(search1.data.places.length, 6, 'Should cap at 6 results');
  // Top 2 are local Sangh stops!
  assert.equal(search1.data.places[0].source, 'sangh');
  assert.equal(search1.data.places[1].source, 'sangh');
  assert.equal(search1.data.places[0].title, 'Pune Sangh Bhavan');
  assert.equal(search1.data.places[1].title, 'Pune Jain Derasar');
  // Duplicate Shaniwar Wada collapsed
  assert.equal(search1.data.places.filter(p => p.title.toLowerCase().includes('shaniwar')).length, 1);
  // Every fullLabel <= 95 chars
  for (const p of search1.data.places) {
    assert.ok(p.fullLabel.length <= 95, `fullLabel too long (${p.fullLabel.length}): ${p.fullLabel}`);
  }

  // 2. D1 cache hit for identical search (zero upstream fetch calls)
  const calls2 = mockFetch(t, () => { throw new Error('Expected D1 geo_cache hit'); });
  const searchCached = await req('/maps/search?q=pune', { token: admin.token });
  assert.equal(searchCached.status, 200);
  assert.equal(calls2.length, 0);
  assert.deepEqual(searchCached.data.places, search1.data.places);

  // 3. Photon fallback on Nominatim failure
  const calls3 = mockFetch(t, (url, init) => {
    assert.equal(init.headers['User-Agent'], USER_AGENT);
    if (url.includes('nominatim.openstreetmap.org')) {
      return jsonResponse({ error: 'rate limited' }, 429);
    }
    if (url.includes('photon.komoot.io')) {
      return jsonResponse({
        features: [{
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [74.6669, 19.6215] },
          properties: { name: 'Shrirampur Bus Stand', city: 'Shrirampur', state: 'Maharashtra', countrycode: 'IN' },
        }],
      });
    }
    throw new Error('Unexpected URL: ' + url);
  });
  const photonRes = await req('/maps/search?q=Shrirampur', { token: admin.token });
  assert.equal(photonRes.status, 200);
  assert.equal(calls3.length, 2);
  assert.equal(photonRes.data.places.length, 1);
  assert.equal(photonRes.data.places[0].source, 'photon');
  assert.equal(photonRes.data.places[0].title, 'Shrirampur Bus Stand');

  // 4. Open-Meteo fallback when Nominatim and Photon both return 0 results
  const calls4 = mockFetch(t, url => {
    if (url.includes('nominatim.openstreetmap.org')) return jsonResponse([]);
    if (url.includes('photon.komoot.io')) return jsonResponse({ features: [] });
    if (url.includes('geocoding-api.open-meteo.com')) {
      return jsonResponse({
        results: [{
          name: 'Palitana',
          latitude: 21.5222,
          longitude: 71.8279,
          admin2: 'Bhavnagar',
          admin1: 'Gujarat',
        }],
      });
    }
    throw new Error('Unexpected URL: ' + url);
  });
  const meteoRes = await req('/maps/search?q=Palitana', { token: admin.token });
  assert.equal(meteoRes.status, 200);
  assert.equal(calls4.length, 3);
  assert.equal(meteoRes.data.places.length, 1);
  assert.equal(meteoRes.data.places[0].source, 'open_meteo');
  assert.equal(meteoRes.data.places[0].fullLabel, 'Palitana, Bhavnagar, Gujarat');
});

test('/maps/search works gracefully without geo_cache table (legacy DB setup)', async t => {
  const { req, signup } = createHarness(t, { includeGeoCache: false });
  const user = await signup('9000000103');
  mockFetch(t, url => {
    if (url.includes('nominatim.openstreetmap.org')) {
      return jsonResponse([
        { lat: '19.9975', lon: '73.7898', name: 'Nashik', address: { state: 'Maharashtra' } },
        { lat: '19.9600', lon: '73.7500', name: 'Nashik Road', address: { city: 'Nashik', state: 'Maharashtra' } },
        { lat: '20.0100', lon: '73.7900', name: 'Panchavati', address: { city: 'Nashik', state: 'Maharashtra' } },
      ]);
    }
    return jsonResponse({ features: [] });
  });
  const res = await req('/maps/search?q=Nashik', { token: user.token });
  assert.equal(res.status, 200);
  assert.equal(res.data.places.length, 3);
});

test('/maps/reverse: validation, Nominatim, cache hit, and coords fallback', async t => {
  const { req, signup } = createHarness(t);
  const user = await signup('9000000104');

  // Invalid coordinates
  assert.equal((await req('/maps/reverse?lat=99&lon=73.85', { token: user.token })).status, 400);
  assert.equal((await req('/maps/reverse?lat=&lon=73.85', { token: user.token })).status, 400);
  assert.equal((await req('/maps/reverse?lat=18.5&lon=abc', { token: user.token })).status, 400);

  // Nominatim reverse
  const calls1 = mockFetch(t, (url, init) => {
    assert.ok(url.includes('nominatim.openstreetmap.org/reverse'));
    assert.equal(init.headers['User-Agent'], USER_AGENT);
    return jsonResponse({
      lat: '18.5196',
      lon: '73.8553',
      name: 'Shaniwar Wada',
      address: { suburb: 'Shaniwar Peth', city: 'Pune', state: 'Maharashtra' },
    });
  });
  const rev1 = await req('/maps/reverse?lat=18.51962&lon=73.85531', { token: user.token });
  assert.equal(rev1.status, 200);
  assert.equal(calls1.length, 1);
  assert.equal(rev1.data.title, 'Shaniwar Wada');
  assert.equal(rev1.data.source, 'nominatim');
  assert.equal(rev1.data.lat, 18.51962);
  assert.equal(rev1.data.lng, 73.85531);

  // Cache hit on 4-decimal rounded coords (18.5196, 73.8553)
  const calls2 = mockFetch(t, () => { throw new Error('Expected reverse cache hit'); });
  const revCached = await req('/maps/reverse?lat=18.51964&lon=73.85534', { token: user.token });
  assert.equal(revCached.status, 200);
  assert.equal(calls2.length, 0);
  assert.equal(revCached.data.title, 'Shaniwar Wada');
  assert.equal(revCached.data.lat, 18.51964);

  // Fallback to coords when all providers fail
  const calls3 = mockFetch(t, () => jsonResponse({ error: 'unavailable' }, 503));
  const revFallback = await req('/maps/reverse?lat=19.12346&lon=74.54321', { token: user.token });
  assert.equal(revFallback.status, 200);
  assert.equal(calls3.length, 2); // Nominatim + Photon
  assert.equal(revFallback.data.title, 'Pinned location');
  assert.equal(revFallback.data.subtitle, '19.12346, 74.54321');
  assert.equal(revFallback.data.fullLabel, 'Pinned location (19.1235, 74.5432)');
  assert.equal(revFallback.data.source, 'coords');

  // Urban Nominatim reverse geocode prioritizes suburb over city when name is empty
  const urbanCalls = mockFetch(t, url => {
    assert.ok(url.includes('nominatim.openstreetmap.org/reverse'));
    return jsonResponse({
      lat: '18.5018',
      lon: '73.8636',
      name: '',
      address: {
        road: 'Satara Road',
        suburb: 'Swargate',
        city: 'Pune',
        state_district: 'Pune',
        state: 'Maharashtra',
      },
    });
  });
  const urbanRev = await req('/maps/reverse?lat=18.5018&lon=73.8636', { token: user.token });
  assert.equal(urbanRev.status, 200);
  assert.equal(urbanCalls.length, 1);
  assert.equal(urbanRev.data.title, 'Swargate');
  assert.equal(urbanRev.data.subtitle, 'Satara Road, Pune, Maharashtra');
  assert.equal(urbanRev.data.fullLabel, 'Swargate, Satara Road, Pune, Maharashtra');
});

test('/maps/resolve-url: raw coords, !3d/!4d, @lat,lng, redirect chain, consent unwrap, and SSRF blocks', async t => {
  const { req, signup } = createHarness(t);
  const user = await signup('9000000105');

  // 1. Raw coordinates input
  mockFetch(t, url => {
    if (url.includes('nominatim.openstreetmap.org/reverse')) {
      return jsonResponse({
        lat: '18.5204', lon: '73.8567', name: 'Pune Station',
        address: { city: 'Pune', state: 'Maharashtra' },
      });
    }
    return jsonResponse({}, 404);
  });
  const rawRes = await req('/maps/resolve-url', {
    token: user.token,
    body: { url: '18.5204, 73.8567' },
  });
  assert.equal(rawRes.status, 200);
  assert.equal(rawRes.data.lat, 18.5204);
  assert.equal(rawRes.data.lng, 73.8567);
  assert.equal(rawRes.data.title, 'Pune Station');
  assert.equal(rawRes.data.source, 'google_maps_link');

  // 2. !3d/!4d prioritized over /@lat,lng (no network calls needed when place name present)
  const bangCalls = mockFetch(t, () => { throw new Error('Should not fetch when URL already has coords & place name'); });
  const bangRes = await req('/maps/resolve-url', {
    token: user.token,
    body: {
      url: 'https://www.google.com/maps/place/Shaniwar+Wada/@18.5200,73.8500,17z/data=!3m1!4b1!8m2!3d18.51957!4d73.85535',
    },
  });
  assert.equal(bangRes.status, 200);
  assert.equal(bangCalls.length, 0);
  assert.equal(bangRes.data.lat, 18.51957);
  assert.equal(bangRes.data.lng, 73.85535);
  assert.equal(bangRes.data.title, 'Shaniwar Wada');
  assert.equal(bangRes.data.source, 'google_maps_link');

  // 3. /@lat,lng URL without place name triggers reverse geocode
  mockFetch(t, url => {
    if (url.includes('nominatim.openstreetmap.org/reverse')) {
      return jsonResponse({
        lat: '19.6215', lon: '74.6669', name: 'Shrirampur',
        address: { state: 'Maharashtra' },
      });
    }
    return jsonResponse({}, 404);
  });
  const atRes = await req('/maps/resolve-url', {
    token: user.token,
    body: { url: 'https://www.google.com/maps/@19.6215,74.6669,15z' },
  });
  assert.equal(atRes.status, 200);
  assert.equal(atRes.data.lat, 19.6215);
  assert.equal(atRes.data.lng, 74.6669);
  assert.equal(atRes.data.title, 'Shrirampur');
  assert.equal(atRes.data.source, 'google_maps_link');

  // 4. Short redirect chain (maps.app.goo.gl -> consent.google.com -> www.google.com/maps/place/...)
  const redirectCalls = mockFetch(t, (url, init) => {
    if (url === 'https://maps.app.goo.gl/short123') {
      assert.equal(init.redirect, 'manual');
      return new Response(null, {
        status: 302,
        headers: {
          Location: 'https://consent.google.com/m?continue=' + encodeURIComponent(
            'https://www.google.com/maps/place/Saras+Baug/@18.5008,73.8516,17z/data=!8m2!3d18.50085!4d73.85165',
          ),
        },
      });
    }
    throw new Error('Unexpected fetch: ' + url);
  });
  const shortRedirectRes = await req('/maps/resolve-url', {
    token: user.token,
    body: { url: 'https://maps.app.goo.gl/short123' },
  });
  assert.equal(shortRedirectRes.status, 200);
  assert.equal(redirectCalls.length, 1);
  assert.equal(shortRedirectRes.data.title, 'Saras Baug');
  assert.equal(shortRedirectRes.data.lat, 18.50085);
  assert.equal(shortRedirectRes.data.lng, 73.85165);
  assert.equal(shortRedirectRes.data.source, 'google_maps_link');

  // 5. Direct consent.google.com unwrap
  const consentCalls = mockFetch(t, () => { throw new Error('Direct consent unwrap with coords should not fetch'); });
  const consentRes = await req('/maps/resolve-url', {
    token: user.token,
    body: {
      url: 'https://consent.google.com/m?continue=' + encodeURIComponent(
        'https://maps.google.co.in/maps/place/Palitana+Temples/@21.5011,71.8123,16z',
      ),
    },
  });
  assert.equal(consentRes.status, 200);
  assert.equal(consentCalls.length, 0);
  assert.equal(consentRes.data.title, 'Palitana Temples');
  assert.equal(consentRes.data.lat, 21.5011);
  assert.equal(consentRes.data.lng, 71.8123);

  // 6. SSRF blocks (evil host, localhost, subdomain spoofing, bad consent continue, redirect to non-Google host)
  const ssrfCalls = mockFetch(t, url => {
    if (url === 'https://maps.app.goo.gl/evil-hop') {
      return new Response(null, { status: 302, headers: { Location: 'https://evil.example.com/steal' } });
    }
    if (url === 'https://maps.app.goo.gl/localhost-hop') {
      return new Response(null, { status: 302, headers: { Location: 'http://127.0.0.1/internal' } });
    }
    throw new Error('SSRF target MUST NEVER be fetched: ' + url);
  });

  for (const blocked of [
    'https://evil.example.com/maps/@18.52,73.85',
    'http://127.0.0.1/health',
    'http://127.0.0.1:8099/health',
    'https://maps.google.com.evil.example.com/@18.52,73.85',
    'https://consent.google.com/m?continue=https%3A%2F%2Fevil.example.com%2F',
    'https://maps.app.goo.gl/evil-hop',
    'https://maps.app.goo.gl/localhost-hop',
  ]) {
    const blockedRes = await req('/maps/resolve-url', { token: user.token, body: { url: blocked } });
    assert.equal(blockedRes.status, 400, `Expected 400 SSRF block for ${blocked}`);
    assert.equal(blockedRes.data.error, 'Paste a valid Google Maps link or coordinates.');
  }
  assert.equal(ssrfCalls.length, 2, 'Only the two allowlisted shortener URLs should have been fetched');
});

test('/maps/route: Valhalla polyline6, OSRM fallback (>90km & failure), estimate fallback, and D1 cache hit', async t => {
  const { req, signup } = createHarness(t);
  const user = await signup('9000000106');

  // Invalid coordinates
  assert.equal((await req('/maps/route', { token: user.token, body: { from: [95, 73], to: [18.5, 73.8] } })).status, 400);
  assert.equal((await req('/maps/route', { token: user.token, body: { from: 'bad', to: [18.5, 73.8] } })).status, 400);

  // 1. Valhalla pedestrian route with > 160 points (simplified to <= 160)
  const densePoints = Array.from({ length: 220 }, (_, i) => [
    18.5196 + (i / 219) * (18.5008 - 18.5196),
    73.8553 + (i / 219) * (73.8516 - 73.8553),
  ]);
  const encoded6 = encodePolyline6(densePoints);

  const valCalls = mockFetch(t, (url, init) => {
    assert.equal(url, 'https://valhalla1.openstreetmap.de/route');
    assert.equal(init.headers['User-Agent'], USER_AGENT);
    const body = JSON.parse(init.body);
    assert.equal(body.costing, 'pedestrian');
    assert.equal(body.units, 'kilometers');
    assert.equal(body.locations[0].radius, 500);
    return jsonResponse({
      trip: {
        summary: { length: 2.46, time: 1800 },
        legs: [{ shape: encoded6 }],
      },
    });
  });

  const valRes = await req('/maps/route', {
    token: user.token,
    body: { from: [18.5196, 73.8553], to: [18.5008, 73.8516] },
  });
  assert.equal(valRes.status, 200);
  assert.equal(valCalls.length, 1);
  assert.equal(valRes.data.provider, 'valhalla');
  assert.equal(valRes.data.estimated, false);
  assert.equal(valRes.data.km, '2.46');
  assert.equal(valRes.data.durationMin, 30);
  assert.equal(valRes.data.line.length, 160);

  // 2. D1 cache hit for same route (zero fetch calls)
  const cacheCalls = mockFetch(t, () => { throw new Error('Expected route D1 cache hit'); });
  const cachedRoute = await req('/maps/route', {
    token: user.token,
    body: { from: [18.519601, 73.855301], to: [18.500801, 73.851601] },
  });
  assert.equal(cachedRoute.status, 200);
  assert.equal(cacheCalls.length, 0);
  assert.deepEqual(cachedRoute.data, valRes.data);

  // 3. OSRM road fallback when > 90km (Valhalla skipped; accepts waypoint snap up to 2000m)
  const longCalls = mockFetch(t, (url, init) => {
    assert.ok(url.startsWith('https://routing.openstreetmap.de/routed-car/route/v1/driving/'), 'Expected OSRM directly for >90km: ' + url);
    assert.equal(init.headers['User-Agent'], USER_AGENT);
    return jsonResponse({
      code: 'Ok',
      routes: [{
        distance: 148200,
        duration: 9000,
        geometry: {
          coordinates: [[73.8567, 18.5204], [73.4000, 18.8000], [72.8777, 19.0760]],
        },
      }],
      waypoints: [{ distance: 1200 }, { distance: 1850 }], // <= 2000m accepted!
    });
  });
  const longRes = await req('/maps/route', {
    token: user.token,
    body: { from: [18.5204, 73.8567], to: [19.0760, 72.8777] }, // Pune -> Mumbai (~118km)
  });
  assert.equal(longRes.status, 200);
  assert.equal(longCalls.length, 1);
  assert.equal(longRes.data.provider, 'osrm');
  assert.equal(longRes.data.estimated, false);
  assert.equal(longRes.data.km, '148.20');
  assert.deepEqual(longRes.data.line[0], [18.5204, 73.8567]);

  // 4. OSRM fallback when Valhalla fails on a short route
  const failOverCalls = mockFetch(t, url => {
    if (url.includes('valhalla1.openstreetmap.de')) return jsonResponse({ error: 'down' }, 503);
    if (url.includes('routing.openstreetmap.de')) {
      return jsonResponse({
        code: 'Ok',
        routes: [{
          distance: 5400,
          duration: 600,
          geometry: { coordinates: [[74.6669, 19.6215], [74.6400, 19.6500]] },
        }],
        waypoints: [{ distance: 450 }, { distance: 900 }],
      });
    }
    throw new Error('Unexpected URL: ' + url);
  });
  const failOverRes = await req('/maps/route', {
    token: user.token,
    body: { from: [19.6215, 74.6669], to: [19.6500, 74.6400] },
  });
  assert.equal(failOverRes.status, 200);
  assert.equal(failOverCalls.length, 2);
  assert.equal(failOverRes.data.provider, 'osrm');
  assert.equal(failOverRes.data.km, '5.40');

  // 5. Guaranteed Haversine x 1.25 walking estimate fallback when all upstreams fail
  const estCalls = mockFetch(t, () => jsonResponse({ error: 'offline' }, 503));
  const from = [19.7094, 74.4801];
  const to = [19.7600, 74.4700];
  const estRes = await req('/maps/route', { token: user.token, body: { from, to } });
  assert.equal(estRes.status, 200);
  assert.equal(estCalls.length, 2);
  assert.equal(estRes.data.provider, 'estimate');
  assert.equal(estRes.data.estimated, true);
  assert.deepEqual(estRes.data.line, [from, to]);
  const expectedKm = Math.max(0.05, haversineKm(from, to) * 1.25).toFixed(2);
  assert.equal(estRes.data.km, expectedKm);
  assert.equal(estRes.data.durationMin, Math.max(1, Math.round(Number(expectedKm) * 14)));
});

test('/maps/*: MAPS_STUB_URL, GOOGLE_MAPS_API_KEY, expired cache refresh, place-name URL & rate limiting', async t => {
  const { db, req, signup } = createHarness(t);
  const user = await signup('9000000107');

  // 1. MAPS_STUB_URL routing for search, reverse, route
  const stubCalls = mockFetch(t, url => {
    if (url.startsWith('http://stub.local/maps/search')) {
      return jsonResponse({
        places: [{ title: 'Shaniwar Wada', subtitle: 'Pune, Maharashtra', fullLabel: 'Shaniwar Wada, Pune, Maharashtra', lat: 18.5196, lng: 73.8553, source: 'stub' }],
      });
    }
    if (url.startsWith('http://stub.local/maps/reverse')) {
      return jsonResponse({
        title: 'Saras Baug', subtitle: 'Pune, Maharashtra', fullLabel: 'Saras Baug, Pune, Maharashtra', lat: 18.5008, lng: 73.8516, source: 'stub',
      });
    }
    if (url === 'http://stub.local/maps/route') {
      return jsonResponse({
        km: '1.80', durationMin: 25, line: [[18.5196, 73.8553], [18.5008, 73.8516]], estimated: false, provider: 'stub',
      });
    }
    throw new Error('Unexpected URL in stub mode: ' + url);
  });

  const stubEnv = { MAPS_STUB_URL: 'http://stub.local/' };
  const sRes = await req('/maps/search?q=Shaniwar', { token: user.token, env: stubEnv });
  assert.equal(sRes.status, 200);
  assert.equal(sRes.data.places[0].source, 'stub');

  const rRes = await req('/maps/reverse?lat=18.5008&lon=73.8516', { token: user.token, env: stubEnv });
  assert.equal(rRes.status, 200);
  assert.equal(rRes.data.source, 'stub');

  const rtRes = await req('/maps/route', {
    token: user.token,
    env: stubEnv,
    body: { from: [18.5196, 73.8553], to: [18.5008, 73.8516] },
  });
  assert.equal(rtRes.status, 200);
  assert.equal(rtRes.data.provider, 'stub');
  assert.equal(stubCalls.length, 3);

  // 2. Expired geo_cache entry is ignored & pruned
  db.prepare('UPDATE geo_cache SET expires_at = ?').run(Date.now() - 1000);
  const refreshCalls = mockFetch(t, url => {
    if (url.startsWith('http://stub.local/maps/search')) {
      return jsonResponse({
        places: [{ title: 'Shaniwar Wada Refreshed', subtitle: 'Pune', fullLabel: 'Shaniwar Wada Refreshed, Pune', lat: 18.5196, lng: 73.8553, source: 'stub' }],
      });
    }
    throw new Error('Unexpected URL: ' + url);
  });
  const refreshed = await req('/maps/search?q=Shaniwar', { token: user.token, env: stubEnv });
  assert.equal(refreshed.status, 200);
  assert.equal(refreshCalls.length, 1);
  assert.equal(refreshed.data.places[0].title, 'Shaniwar Wada Refreshed');

  // 3. GOOGLE_MAPS_API_KEY Places Text Search New API
  const googleCalls = mockFetch(t, (url, init) => {
    assert.equal(url, 'https://places.googleapis.com/v1/places:searchText');
    assert.equal(init.headers['X-Goog-Api-Key'], 'test-gkey');
    assert.equal(init.headers['X-Goog-FieldMask'], 'places.displayName,places.formattedAddress,places.shortFormattedAddress,places.location');
    const body = JSON.parse(init.body);
    assert.equal(body.regionCode, 'IN');
    return jsonResponse({
      places: [
        { displayName: { text: 'Place 1' }, shortFormattedAddress: 'Pune, Maharashtra', location: { latitude: 18.51, longitude: 73.85 } },
        { displayName: { text: 'Place 2' }, shortFormattedAddress: 'Pune, Maharashtra', location: { latitude: 18.52, longitude: 73.86 } },
        { displayName: { text: 'Place 3' }, shortFormattedAddress: 'Pune, Maharashtra', location: { latitude: 18.53, longitude: 73.87 } },
      ],
    });
  });
  const gRes = await req('/maps/search?q=Jain+Temple', { token: user.token, env: { GOOGLE_MAPS_API_KEY: 'test-gkey' } });
  assert.equal(gRes.status, 200);
  assert.equal(googleCalls.length, 1);
  assert.equal(gRes.data.places.length, 3);
  assert.equal(gRes.data.places[0].source, 'google');

  // 4. Place-name-only Google Maps URL resolves via search, and unresolvable returns 422
  mockFetch(t, url => {
    if (url.includes('www.google.com/maps/search')) return new Response('<html></html>', { status: 200 });
    if (url.includes('nominatim.openstreetmap.org/search')) {
      if (url.includes('NoSuchPlaceXYZ')) return jsonResponse([]);
      return jsonResponse([
        { lat: '18.5161', lon: '73.8567', name: 'Dagdusheth', address: { city: 'Pune', state: 'Maharashtra' } },
        { lat: '18.5170', lon: '73.8570', name: 'Dagdusheth Road', address: { city: 'Pune', state: 'Maharashtra' } },
        { lat: '18.5180', lon: '73.8580', name: 'Dagdusheth Chowk', address: { city: 'Pune', state: 'Maharashtra' } },
      ]);
    }
    return jsonResponse({ features: [], results: [] });
  });
  const nameOnly = await req('/maps/resolve-url', {
    token: user.token,
    body: { url: 'https://www.google.com/maps/search/?api=1&query=Dagdusheth+Pune' },
  });
  assert.equal(nameOnly.status, 200);
  assert.equal(nameOnly.data.source, 'google_maps_link');
  assert.equal(nameOnly.data.title, 'Dagdusheth');

  const unresolvable = await req('/maps/resolve-url', {
    token: user.token,
    body: { url: 'https://www.google.com/maps/search/?api=1&query=NoSuchPlaceXYZ' },
  });
  assert.equal(unresolvable.status, 422);

  // 5. Rate limit enforcement (120/min per user, 600/min per IP)
  const user2 = await signup('9000000108');
  db.prepare('UPDATE request_limits SET hits = 120').run();
  const limited = await req('/maps/search?q=a', { token: user.token });
  assert.equal(limited.status, 429);

  // Another user sharing the same IP still succeeds under the 600/min IP cap
  const sharedIpOk = await req('/maps/search?q=a', { token: user2.token });
  assert.equal(sharedIpOk.status, 200);

  // Hitting the 600/min IP cap blocks subsequent requests on that IP
  db.prepare('UPDATE request_limits SET hits = 600').run();
  const ipLimited = await req('/maps/search?q=a', { token: user2.token });
  assert.equal(ipLimited.status, 429);
});

test('/maps/resolve-url: strict host+path allowlist, HTTP->HTTPS upgrade, coords+label, Plus Codes & malformed %', async t => {
  const { req, signup } = createHarness(t);
  const user = await signup('9000000109');

  // 1. Reject non-maps paths on google.com / google.co.in / goo.gl and non-/m(l) paths on consent.google.com
  const noFetch = mockFetch(t, url => { throw new Error('Blocked URL must never be fetched: ' + url); });
  for (const blocked of [
    'https://www.google.com/search?q=Pune',
    'https://google.com/search?q=Pune',
    'https://m.google.com/search?q=Pune',
    'https://www.google.co.in/search?q=Pune',
    'https://google.co.in/search?q=Pune',
    'https://m.google.co.in/search?q=Pune',
    'https://goo.gl/not-maps',
    'https://www.goo.gl/not-maps',
    'https://consent.google.com/other?continue=https%3A%2F%2Fmaps.google.com%2F%3Fq%3D18.52,73.85',
  ]) {
    const res = await req('/maps/resolve-url', { token: user.token, body: { url: blocked } });
    assert.equal(res.status, 400, `Expected 400 for non-maps path ${blocked}`);
  }
  assert.equal(noFetch.length, 0);

  // 2. http://maps.app.goo.gl/... upgrades to https:// before fetching
  const upgradeCalls = mockFetch(t, (url, init) => {
    assert.equal(url, 'https://maps.app.goo.gl/upgrade123', 'Expected HTTP->HTTPS upgrade');
    assert.equal(init.redirect, 'manual');
    return new Response(null, {
      status: 302,
      headers: {
        Location: 'http://m.google.com/maps/place/Saras+Baug/@18.5008,73.8516,17z/data=!8m2!3d18.50085!4d73.85165',
      },
    });
  });
  const upgraded = await req('/maps/resolve-url', {
    token: user.token,
    body: { url: 'http://maps.app.goo.gl/upgrade123' },
  });
  assert.equal(upgraded.status, 200);
  assert.equal(upgradeCalls.length, 1);
  assert.equal(upgraded.data.title, 'Saras Baug');
  assert.equal(upgraded.data.lat, 18.50085);
  assert.equal(upgraded.data.lng, 73.85165);

  // 3. consent.google.com/ml and www.goo.gl/maps/... are allowed
  const consentMlCalls = mockFetch(t, url => {
    if (url === 'https://www.goo.gl/maps/abc123') {
      return new Response(null, {
        status: 302,
        headers: {
          Location: 'https://consent.google.com/ml?continue=' + encodeURIComponent(
            'https://m.google.co.in/maps/place/Dagdusheth/@18.5161,73.8567,17z',
          ),
        },
      });
    }
    throw new Error('Unexpected fetch: ' + url);
  });
  const consentMlRes = await req('/maps/resolve-url', {
    token: user.token,
    body: { url: 'https://www.goo.gl/maps/abc123' },
  });
  assert.equal(consentMlRes.status, 200);
  assert.equal(consentMlCalls.length, 1);
  assert.equal(consentMlRes.data.title, 'Dagdusheth');
  assert.equal(consentMlRes.data.lat, 18.5161);
  assert.equal(consentMlRes.data.lng, 73.8567);

  // 4. q=18.5204,73.8567(Shaniwar+Wada), q=loc:18.5204,73.8567(Temple), daddr=..., and encoded %213d/%214d with stray %
  const directCalls = mockFetch(t, () => { throw new Error('Should not fetch when coords and label are in URL'); });

  const qParen = await req('/maps/resolve-url', {
    token: user.token,
    body: { url: 'https://maps.google.com/?q=18.5204,73.8567(Shaniwar+Wada)' },
  });
  assert.equal(qParen.status, 200);
  assert.equal(qParen.data.lat, 18.5204);
  assert.equal(qParen.data.lng, 73.8567);
  assert.equal(qParen.data.title, 'Shaniwar Wada');
  assert.equal(qParen.data.fullLabel, 'Shaniwar Wada');

  const qLocParen = await req('/maps/resolve-url', {
    token: user.token,
    body: { url: 'https://maps.google.com/?q=loc:18.5204,73.8567(Temple)' },
  });
  assert.equal(qLocParen.status, 200);
  assert.equal(qLocParen.data.lat, 18.5204);
  assert.equal(qLocParen.data.lng, 73.8567);
  assert.equal(qLocParen.data.title, 'Temple');
  assert.equal(qLocParen.data.fullLabel, 'Temple');

  const daddrParen = await req('/maps/resolve-url', {
    token: user.token,
    body: { url: 'https://maps.google.com/?daddr=18.5204,73.8567(Jain+Derasar)' },
  });
  assert.equal(daddrParen.status, 200);
  assert.equal(daddrParen.data.lat, 18.5204);
  assert.equal(daddrParen.data.lng, 73.8567);
  assert.equal(daddrParen.data.title, 'Jain Derasar');

  const malformedPct = await req('/maps/resolve-url', {
    token: user.token,
    body: {
      url: 'https://www.google.com/maps/place/Shaniwar+Wada/@18.5200,73.8500,17z/data=!3m1%ZZ!8m2%213d18.51957%214d73.85535',
    },
  });
  assert.equal(malformedPct.status, 200);
  assert.equal(malformedPct.data.lat, 18.51957);
  assert.equal(malformedPct.data.lng, 73.85535);
  assert.equal(malformedPct.data.title, 'Shaniwar Wada');
  assert.equal(directCalls.length, 0);

  // 5. Raw-coord query string without label (loc:lat,lng) is never treated as a plain placeName
  const locOnlyCalls = mockFetch(t, url => {
    if (url.includes('nominatim.openstreetmap.org/reverse')) {
      return jsonResponse({
        lat: '18.5204',
        lon: '73.8567',
        name: '',
        address: { suburb: 'Shivajinagar', city: 'Pune', state: 'Maharashtra' },
      });
    }
    throw new Error('Unexpected fetch: ' + url);
  });
  const qLocOnly = await req('/maps/resolve-url', {
    token: user.token,
    body: { url: 'https://maps.google.com/?q=loc:18.5204,73.8567' },
  });
  assert.equal(qLocOnly.status, 200);
  assert.equal(locOnlyCalls.length, 1);
  assert.equal(qLocOnly.data.title, 'Shivajinagar');
  assert.equal(qLocOnly.data.lat, 18.5204);
  assert.equal(qLocOnly.data.lng, 73.8567);

  // 6. Google Maps Plus Codes (?q=GVC4%2B26+Pune) preserve '+' instead of turning it into a space
  let capturedQuery = null;
  mockFetch(t, url => {
    if (url.startsWith('https://maps.google.com/')) {
      return new Response('<html></html>', { status: 200 });
    }
    if (url.includes('nominatim.openstreetmap.org/search')) {
      capturedQuery = new URL(url).searchParams.get('q');
      return jsonResponse([
        { lat: '18.5201', lon: '73.8556', name: 'Shaniwar Wada', address: { suburb: 'Shaniwar Peth', city: 'Pune', state: 'Maharashtra' } },
        { lat: '18.5205', lon: '73.8560', name: 'Kasba Peth', address: { city: 'Pune', state: 'Maharashtra' } },
        { lat: '18.5210', lon: '73.8565', name: 'Budhwar Peth', address: { city: 'Pune', state: 'Maharashtra' } },
      ]);
    }
    return jsonResponse({ features: [], results: [] });
  });
  const plusCodeRes = await req('/maps/resolve-url', {
    token: user.token,
    body: { url: 'https://maps.google.com/?q=GVC4%2B26+Pune' },
  });
  assert.equal(plusCodeRes.status, 200);
  assert.equal(capturedQuery, 'GVC4+26 Pune');
  assert.equal(plusCodeRes.data.title, 'Shaniwar Wada');
  assert.equal(plusCodeRes.data.source, 'google_maps_link');
});

test('/maps/search local Sangh punctuation pre-filter and /maps/route identical-point & polyline6 hygiene', async t => {
  const { req, signup } = createHarness(t);
  const admin = await signup('9000000110', true);

  // Seed approved Vihar for local Sangh punctuation/token pre-filter test
  const viharRes = await req('/vihars', {
    token: admin.token,
    body: {
      title: 'Pune Derasar Vihar',
      schedule: '6:00 AM',
      startDate: day(),
      endDate: day(),
      sanghId: 'SANGH001',
      startCity: 'Swargate Sangh Bhavan, Pune',
      routeSegments: [{
        to: 'Katraj Jain Derasar, Pune',
        km: 4.5,
        pins: [[18.5018, 73.8636], [18.4575, 73.8677]],
      }],
    },
  });
  assert.equal(viharRes.status, 200);

  // Query with punctuation/commas and short token still matches local Sangh stop
  mockFetch(t, url => {
    if (url.includes('nominatim.openstreetmap.org')) return jsonResponse([]);
    if (url.includes('photon.komoot.io')) return jsonResponse({ features: [] });
    if (url.includes('geocoding-api.open-meteo.com')) return jsonResponse({ results: [] });
    throw new Error('Unexpected URL: ' + url);
  });
  const punctRes = await req('/maps/search?q=Katraj,%20Derasar', { token: admin.token });
  assert.equal(punctRes.status, 200);
  assert.equal(punctRes.data.places.length, 1);
  assert.equal(punctRes.data.places[0].source, 'sangh');
  assert.equal(punctRes.data.places[0].title, 'Katraj Jain Derasar');

  // Identical (or within 0.00001 deg) route short-circuits cleanly with zero upstream calls
  const zeroCalls = mockFetch(t, () => { throw new Error('Should not call upstream for identical endpoints'); });
  const sameFrom = [18.5204, 73.8567];
  const sameTo = [18.520405, 73.856705];
  const sameRes = await req('/maps/route', { token: admin.token, body: { from: sameFrom, to: sameTo } });
  assert.equal(sameRes.status, 200);
  assert.equal(zeroCalls.length, 0);
  assert.deepEqual(sameRes.data, {
    km: '0.05',
    durationMin: 1,
    line: [sameFrom, sameTo],
    estimated: true,
    provider: 'estimate',
  });

  // Polyline6 points are filtered through isValidPoint (out-of-range coordinates dropped)
  const mixedEncoded = encodePolyline6([[18.5196, 73.8553], [120.5, 73.8560], [18.5008, 73.8516]]);
  const polyCalls = mockFetch(t, url => {
    if (url === 'https://valhalla1.openstreetmap.de/route') {
      return jsonResponse({
        trip: {
          summary: { length: 2.1, time: 1500 },
          legs: [{ shape: mixedEncoded }],
        },
      });
    }
    throw new Error('Unexpected URL: ' + url);
  });
  const polyRes = await req('/maps/route', {
    token: admin.token,
    body: { from: [18.5196, 73.8553], to: [18.5008, 73.8516] },
  });
  assert.equal(polyRes.status, 200);
  assert.equal(polyCalls.length, 1);
  assert.equal(polyRes.data.provider, 'valhalla');
  assert.equal(polyRes.data.line.length, 2);
  assert.ok(polyRes.data.line.every(([lat, lng]) => lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180));
});

