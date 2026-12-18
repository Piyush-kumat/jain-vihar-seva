// Offline stand-in for the two public map services the app talks to, for
// emulators or CI machines without internet:
//
//   npm run dev:map          (port 8098)
//   adb reverse tcp:8098 tcp:8098
//   EXPO_PUBLIC_PHOTON_API=http://127.0.0.1:8098/api/ \
//   EXPO_PUBLIC_ROUTING_API=http://127.0.0.1:8098/routed-foot/route/v1/ \
//   EXPO_PUBLIC_VRHUB_API=http://127.0.0.1:8099 npx expo start
//
// Answers in the same shapes as Photon (place suggestions) and OSRM (walking
// route + geometry), so the app's real parsing and distance logic run.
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
  res.writeHead(status, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
  res.end(JSON.stringify(data));
};

// Distance between two pins, ~1.35× straight-line to mimic a walking path.
function routeBetween(a, b) {
  const toRad = value => (value * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2;
  const straight = 2 * 6371000 * Math.asin(Math.sqrt(h));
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

createServer((req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1:8098');
  console.log(new Date().toISOString().slice(11, 19), req.method, url.pathname + url.search);
  if (url.pathname === '/api/') {
    const q = (url.searchParams.get('q') || '').toLowerCase().trim();
    if (q.length < 2) return send(res, 200, { features: [] });
    const words = q.split(/\s+/);
    const matches = PLACES.filter(place =>
      words.every(word => (place.name + ' ' + place.city + ' ' + place.state).toLowerCase().includes(word)));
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
  const route = /^\/routed-foot\/route\/v1\/[^/]+\/([^?]+)/.exec(url.pathname);
  if (route) {
    const pair = route[1].split(';').map(pair => pair.split(',').map(Number));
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
}).listen(8098, '127.0.0.1', () => {
  console.log('Map stub on http://127.0.0.1:8098 (Photon + OSRM shapes)');
});