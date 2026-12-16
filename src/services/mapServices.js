const PHOTON_URL = 'https://photon.komoot.io/api/';
const FOOT_ROUTING_URL = 'https://routing.openstreetmap.de/routed-foot/route/v1/driving/';
const REQUEST_TIMEOUT_MS = 12000;

function isWithinIndia(latitude, longitude) {
  return latitude >= 6 && latitude <= 37.5 && longitude >= 68 && longitude <= 98;
}

function requestWithTimeout(url) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  return fetch(url, { signal: controller.signal }).finally(() => clearTimeout(timeout));
}

function formatPlace(feature) {
  const properties = feature.properties || {};
  const parts = [
    properties.name,
    properties.street,
    properties.city || properties.town || properties.village,
    properties.state,
    properties.country,
  ].filter(Boolean);
  return [...new Set(parts)].join(', ');
}

export async function searchPlaces(query) {
  const url = new URL(PHOTON_URL);
  url.searchParams.set('q', query.trim());
  url.searchParams.set('limit', '6');
  url.searchParams.set('lat', '19.7515');
  url.searchParams.set('lon', '75.7139');
  url.searchParams.set('lang', 'en');

  const response = await requestWithTimeout(url.toString());
  if (!response.ok) throw new Error('Place search is temporarily unavailable. Try again or pin the map.');

  const payload = await response.json();
  if (!Array.isArray(payload.features)) {
    throw new Error('Place search returned an invalid response. Try again or pin the map.');
  }

  return payload.features
    .filter((feature) => {
      const [longitude, latitude] = feature.geometry?.coordinates || [];
      return Number.isFinite(latitude) && Number.isFinite(longitude) &&
        isWithinIndia(latitude, longitude) && formatPlace(feature);
    })
    .map((feature, index) => {
      const [longitude, latitude] = feature.geometry.coordinates;
      return {
        id: `${longitude}-${latitude}-${index}`,
        name: formatPlace(feature),
        latitude,
        longitude,
      };
    });
}

export async function getWalkingDistanceKm(start, destination) {
  const coordinates = [start, destination].map((point) => {
    if (!Number.isFinite(point?.latitude) || !Number.isFinite(point?.longitude)) {
      throw new Error('Choose both places from search results or pin them on the map.');
    }
    return `${point.longitude},${point.latitude}`;
  });
  const url = `${FOOT_ROUTING_URL}${coordinates.join(';')}?overview=false`;

  const response = await requestWithTimeout(url);
  if (!response.ok) throw new Error('Walking-route estimate is unavailable. You can enter the distance manually.');

  const payload = await response.json();
  const meters = payload.routes?.[0]?.distance;
  if (!Number.isFinite(meters) || meters <= 0) {
    throw new Error(payload.message || 'No walking route found. You can enter the distance manually.');
  }

  return Math.round((meters / 1000) * 10) / 10;
}
