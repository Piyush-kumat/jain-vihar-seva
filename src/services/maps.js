// Shared client maps service: re-exports all pure geo, URL, and backend map
// helpers from src/data/maps.mjs and adds cross-platform native map launchers.
import { Linking, Platform } from 'react-native';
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
  buildGoogleMapsDirectionsUrl,
  buildViharGoogleMapsUrl,
  buildGoogleMapsSearchUrl,
  extractViharRouteParts,
} from '../data/maps.mjs';

export {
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
  buildGoogleMapsDirectionsUrl,
  buildViharGoogleMapsUrl,
  buildGoogleMapsSearchUrl,
};

function formatNativeParam(point, label) {
  if (isValidPoint(point)) return formatCoordPair(point);
  const trimmed = typeof label === 'string' ? label.trim() : '';
  return trimmed ? encodeURIComponent(trimmed) : '';
}

function encodeGeoLabel(label) {
  return encodeURIComponent(label).replace(
    /[()]/g,
    (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase(),
  );
}

function buildAndroidGeoFallbackUrl(destPoint, destLabel) {
  const label = typeof destLabel === 'string' ? destLabel.trim() : '';
  if (isValidPoint(destPoint)) {
    const coords = formatCoordPair(destPoint);
    const suffix = label ? `(${encodeGeoLabel(label)})` : '';
    return `geo:${coords}?q=${coords}${suffix}`;
  }
  if (label) {
    return `geo:0,0?q=${encodeURIComponent(label)}`;
  }
  return '';
}

function buildIosGoogleMapsAppUrl({ originPoint, originLabel, destPoint, destLabel }) {
  const origin = formatNativeParam(originPoint, originLabel);
  const dest = formatNativeParam(destPoint, destLabel);
  if (origin && dest && origin.toLowerCase() !== dest.toLowerCase()) {
    return `comgooglemaps://?saddr=${origin}&daddr=${dest}&directionsmode=walking`;
  }
  const single = dest || origin;
  if (single) {
    return `comgooglemaps://?q=${single}`;
  }
  return '';
}

function buildAppleMapsFallbackUrl({ originPoint, originLabel, destPoint, destLabel }) {
  const origin = formatNativeParam(originPoint, originLabel);
  const dest = formatNativeParam(destPoint, destLabel);
  if (origin && dest && origin.toLowerCase() !== dest.toLowerCase()) {
    return `https://maps.apple.com/?saddr=${origin}&daddr=${dest}&dirflg=w`;
  }
  if (isValidPoint(destPoint)) {
    const coords = formatCoordPair(destPoint);
    const label = typeof destLabel === 'string' && destLabel.trim() ? destLabel.trim() : coords;
    return `https://maps.apple.com/?ll=${coords}&q=${encodeURIComponent(label)}`;
  }
  const single = dest || origin;
  if (single) {
    return `https://maps.apple.com/?q=${single}`;
  }
  return '';
}

async function tryOpenUrl(targetUrl) {
  if (!targetUrl) return { ok: false, error: 'empty_url' };
  try {
    await Linking.openURL(targetUrl);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err?.message || 'open_failed' };
  }
}

export async function openGoogleMapsUrl({
  url,
  destPoint,
  destLabel,
  originPoint,
  originLabel,
  hasWaypoints,
} = {}) {
  try {
    const webUrl =
      typeof url === 'string' && url.trim()
        ? url.trim()
        : buildGoogleMapsSearchUrl(destLabel, destPoint);

    if (Platform.OS === 'android') {
      const primary = await tryOpenUrl(webUrl);
      if (primary.ok) return primary;
      const geoUrl = buildAndroidGeoFallbackUrl(destPoint, destLabel);
      if (geoUrl) {
        return await tryOpenUrl(geoUrl);
      }
      return primary;
    }

    if (Platform.OS === 'ios') {
      const routeHasWaypoints = Boolean(hasWaypoints) || /[?&]waypoints=/i.test(webUrl);
      const tryIosGoogleApp = async () => {
        const iosAppUrl = buildIosGoogleMapsAppUrl({
          originPoint,
          originLabel,
          destPoint,
          destLabel,
        });
        if (!iosAppUrl) return { ok: false, error: 'empty_url' };
        const canOpenGoogle = await Linking.canOpenURL('comgooglemaps://').catch(() => false);
        if (!canOpenGoogle) return { ok: false, error: 'cannot_open' };
        return tryOpenUrl(iosAppUrl);
      };

      let primaryFailure;
      if (routeHasWaypoints) {
        const webRes = await tryOpenUrl(webUrl);
        if (webRes.ok) return webRes;
        primaryFailure = webRes;

        const appRes = await tryIosGoogleApp();
        if (appRes.ok) return appRes;
      } else {
        const appRes = await tryIosGoogleApp();
        if (appRes.ok) return appRes;

        const webRes = await tryOpenUrl(webUrl);
        if (webRes.ok) return webRes;
        primaryFailure = webRes;
      }

      const appleUrl = buildAppleMapsFallbackUrl({
        originPoint,
        originLabel,
        destPoint,
        destLabel,
      });
      if (appleUrl) {
        return await tryOpenUrl(appleUrl);
      }
      return primaryFailure;
    }

    return await tryOpenUrl(webUrl);
  } catch (err) {
    return { ok: false, error: err?.message || 'open_failed' };
  }
}

export async function openWalkingDirections({ pins, from, to, waypoints } = {}) {
  const url = buildGoogleMapsDirectionsUrl({ pins, from, to, waypoints });
  const originPoint = Array.isArray(pins) && isValidPoint(pins[0]) ? pins[0] : null;
  const destPoint = Array.isArray(pins) && isValidPoint(pins[1]) ? pins[1] : null;
  return openGoogleMapsUrl({
    url,
    originPoint,
    originLabel: from,
    destPoint,
    destLabel: to,
  });
}

export async function openViharInGoogleMaps(vihar) {
  const url = buildViharGoogleMapsUrl(vihar);
  const { originPin, destPin, from, to } = extractViharRouteParts(vihar);
  return openGoogleMapsUrl({
    url,
    originPoint: originPin,
    originLabel: from,
    destPoint: destPin,
    destLabel: to,
  });
}
