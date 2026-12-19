// Offline stand-in for map services used by the Worker /maps/* proxy (via
// MAPS_STUB_URL) and legacy Photon/OSRM endpoints, for emulators or CI
// machines without internet:
//
//   npm run dev:map                                    (port 8098)
//   MAPS_STUB_URL=http://127.0.0.1:8098 npm run dev:api
//   adb reverse tcp:8098 tcp:8098 && adb reverse tcp:8099 tcp:8099
//   EXPO_PUBLIC_PHOTON_API=http://127.0.0.1:8098/api/ \
//   EXPO_PUBLIC_ROUTING_API=http://127.0.0.1:8098/routed-foot/route/v1/driving/ \
//   EXPO_PUBLIC_VRHUB_API=http://127.0.0.1:8099 npx expo start
//
// Answers in Worker proxy (/maps/search, /maps/reverse, /maps/route) as well
// as Photon (/api/) and OSRM (/routed-foot/route/v1/driving/...) shapes.
import { createServer } from 'node:http';

const PLACES = [
  { name: 'Shaniwar Wada', city: 'Pune', state: 'Maharashtra', lat: 18.5196, lon: 73.8553 },
  { name: 'Dagdusheth Halwai Ganpati', city: 'Pune', state: 'Maharashtra', lat: 18.5161, lon: 73.8567 },
  { name: 'Saras Baug', city: 'Pune', state: 'Maharashtra', lat: 18.5008, lon: 73.8516 },
  { name: 'Shrirampur Sangh Bhavan', city: 'Shrirampur', state: 'Maharashtra', lat: 19.6215, lon: 74.6669 },
  { name: 'Rahata', city: 'Rahata', state: 'Maharashtra', lat: 19.7094, lon: 74.4801 },
  { name: 'Nashik', city: 'Nashik', state: 'Maharashtra', lat: 19.9975, lon: 73.7898 },
];

const send = (res, status, data) => {
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  });
  res.end(JSON.stringify(data));
};

function haversineMeters(a, b) {
  const toRad = value => (value * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.min(1, Math.sqrt(h)));
}

// Distance between two pins, ~1.35× straight-line to mimic a walking path.
function routeBetween(a, b) {
  const straight = haversineMeters(a, b);
  const meters = Math.max(5, Math.round(straight * 1.35));
  const steps = 8;
  const line = [];
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const bend = Math.sin(t * Math.PI) * 0.0016;
    line.push([a.lon + (b.lon - a.lon) * t + bend, a.lat + (b.lat - a.lat) * t]);
  }
  return { meters, line };
}

function matchPlaces(q) {
  const query = (q || '').toLowerCase().trim();
  if (query.length < 2) return [];
  const words = query.split(/\s+/);
  return PLACES.filter(place =>
    words.every(word => (place.name + ' ' + place.city + ' ' + place.state).toLowerCase().includes(word)));
}

function formatStubPlace(place) {
  const subtitle = place.name.toLowerCase() === place.city.toLowerCase()
    ? place.state
    : `${place.city}, ${place.state}`;
  return {
    title: place.name,
    subtitle,
    fullLabel: `${place.name}, ${subtitle}`,
    lat: place.lat,
    lng: place.lon,
    source: 'stub',
  };
}

function isValidCoord(lat, lng) {
  return Number.isFinite(lat) && Number.isFinite(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
}

const port = Number(process.env.PORT || 8098);

createServer(async (req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1:' + port);
  console.log(new Date().toISOString().slice(11, 19), req.method, url.pathname + url.search);

  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    });
    res.end();
    return;
  }

  // Worker proxy stub: GET /maps/search
  if (url.pathname === '/maps/search' && req.method === 'GET') {
    const matches = matchPlaces(url.searchParams.get('q'));
    return send(res, 200, { places: matches.map(formatStubPlace) });
  }

  // Worker proxy stub: GET /maps/reverse
  if (url.pathname === '/maps/reverse' && req.method === 'GET') {
    const rawLat = url.searchParams.get('lat');
    const rawLon = url.searchParams.get('lon');
    const lat = rawLat && rawLat.trim() ? Number(rawLat) : NaN;
    const lon = rawLon && rawLon.trim() ? Number(rawLon) : NaN;
    if (!isValidCoord(lat, lon)) return send(res, 400, { error: 'Enter valid coordinates.' });
    let nearest = null;
    let bestDist = Infinity;
    for (const place of PLACES) {
      const dist = haversineMeters({ lat, lon }, place);
      if (dist < bestDist) {
        bestDist = dist;
        nearest = place;
      }
    }
    if (nearest && bestDist <= 20000) {
      return send(res, 200, { ...formatStubPlace(nearest), lat, lng: lon });
    }
    return send(res, 200, {
      title: 'Pinned location',
      subtitle: `${lat.toFixed(5)}, ${lon.toFixed(5)}`,
      fullLabel: `Pinned location (${lat.toFixed(4)}, ${lon.toFixed(4)})`,
      lat,
      lng: lon,
      source: 'stub',
    });
  }

  // Worker proxy stub: POST /maps/route
  if (url.pathname === '/maps/route' && req.method === 'POST') {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    let body;
    try { body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); }
    catch { return send(res, 400, { error: 'Invalid request.' }); }
    const from = body?.from;
    const to = body?.to;
    if (!Array.isArray(from) || from.length !== 2 || !Array.isArray(to) || to.length !== 2
      || !isValidCoord(Number(from[0]), Number(from[1])) || !isValidCoord(Number(to[0]), Number(to[1]))) {
      return send(res, 400, { error: 'Choose valid start and end coordinates.' });
    }
    const { meters, line } = routeBetween(
      { lat: Number(from[0]), lon: Number(from[1]) },
      { lat: Number(to[0]), lon: Number(to[1]) },
    );
    const kmNum = Math.max(0.05, meters / 1000);
    return send(res, 200, {
      km: kmNum.toFixed(2),
      durationMin: Math.max(1, Math.round(kmNum * 14)),
      line: line.map(([lon, lat]) => [lat, lon]),
      estimated: false,
      provider: 'stub',
    });
  }

  // Legacy Photon shape: GET /api/
  if (url.pathname === '/api/') {
    const matches = matchPlaces(url.searchParams.get('q'));
    return send(res, 200, {
      features: matches.map(place => ({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [place.lon, place.lat] },
        properties: {
          name: place.name, city: place.city, state: place.state,
          country: 'India', countrycode: 'IN',
        },
      })),
    });
  }

  // Legacy OSRM shape: GET /routed-foot/route/v1/<profile>/<coords> (and routed-car)
  const route = /^\/routed-(?:foot|car)\/route\/v1\/[^/]+\/([^?]+)/.exec(url.pathname);
  if (route) {
    const pair = route[1].split(';').map(item => item.split(',').map(Number));
    if (pair.length !== 2 || pair.some(point => point.length !== 2 || point.some(n => !Number.isFinite(n)))) {
      return send(res, 400, { code: 'InvalidQuery' });
    }
    const [[x1, y1], [x2, y2]] = pair;
    const { meters, line } = routeBetween({ lat: y1, lon: x1 }, { lat: y2, lon: x2 });
    return send(res, 200, {
      code: 'Ok',
      routes: [{ distance: meters, duration: Math.round(meters / 1.33), geometry: { coordinates: line } }],
      waypoints: [{ distance: 0 }, { distance: 0 }],
    });
  }

  send(res, 404, { code: 'NotFound' });
}).listen(port, '127.0.0.1', () => {
  console.log('Map stub on http://127.0.0.1:' + port + ' (/maps/* + Photon + OSRM shapes)');
});
