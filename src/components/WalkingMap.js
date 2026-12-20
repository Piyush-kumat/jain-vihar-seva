import Text from './AppText';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Keyboard,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as Haptics from 'expo-haptics';
import { useReducedMotion } from 'react-native-reanimated';
import { WebView } from 'react-native-webview';
import { COLORS, FONTS } from '../theme';
import { useAuth, useI18n } from '../store/AppContext';
import { Field, PrimaryButton, SecondaryButton } from './ui';
import {
  isValidPoint,
  isValidPinPair,
  formatCoordPair,
  parseDirectLocationInput,
  searchPlaces,
  reverseGeocode,
  resolveGoogleMapsUrl,
  fetchWalkingRoute,
  buildGoogleMapsSearchUrl,
  openGoogleMapsUrl,
  openWalkingDirections,
  openViharInGoogleMaps,
} from '../services/maps';

const MAP_BASE_URL = 'https://vihar-hub-api.vihar-hub.workers.dev/';
const INDIA_CENTER = [20.5937, 78.9629];
const INDIA_ZOOM = 5;
const BIAS_ZOOM = 13;
const PINNED_ZOOM = 16;

const HIT_SLOP = { top: 8, bottom: 8, left: 8, right: 8 };
const HIT_SLOP_COMPACT = { top: 4, bottom: 4, left: 4, right: 4 };
const WEBVIEW_ORIGIN_WHITELIST = ['*'];
const SAFE_AREA_EDGES = ['top', 'bottom'];
const IFRAME_STYLE = { border: 0, width: '100%', height: '100%', display: 'block' };
const PREVIEW_IFRAME_STYLE = {
  border: 0,
  width: '100%',
  height: '100%',
  display: 'block',
  pointerEvents: 'none',
};
const MAPS_BTN_STYLE = { marginTop: 10 };

const LEAFLET_CSS = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
const LEAFLET_CSS_SRI = 'sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY=';
const LEAFLET_JS = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
const LEAFLET_JS_SRI = 'sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=';

function hapticSelection() {
  if (Platform.OS === 'web') return;
  try {
    Promise.resolve(Haptics.selectionAsync()).catch(() => {});
  } catch { /* unsupported platform */ }
}

function hapticImpactLight() {
  if (Platform.OS === 'web') return;
  try {
    Promise.resolve(Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)).catch(() => {});
  } catch { /* unsupported platform */ }
}

const placeKeyExtractor = (place, idx) => `${place.lat},${place.lng},${idx}`;

const PlaceSuggestionRow = React.memo(function PlaceSuggestionRow({
  place,
  showDivider,
  iconSize = 20,
  onSelect,
}) {
  const handlePress = useCallback(() => {
    onSelect(place);
  }, [onSelect, place]);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={place.fullLabel}
      onPress={handlePress}
      style={({ pressed }) => [
        s.suggestionRow,
        showDivider && s.suggestionDivider,
        pressed && s.suggestionPressed,
      ]}
    >
      <Ionicons
        accessible={false}
        name="location-outline"
        size={iconSize}
        color={COLORS.primaryDeep}
        style={s.suggestionIcon}
      />
      <View style={s.suggestionTextWrap}>
        <Text style={s.suggestionTitle}>{place.title}</Text>
        {!!place.subtitle && (
          <Text style={s.suggestionSub}>{place.subtitle}</Text>
        )}
      </View>
    </Pressable>
  );
});

function computePickerStartState(initialPoint, biasPoint, initialLabel) {
  const hasInitial = isValidPoint(initialPoint);
  const hasBias = !hasInitial && isValidPoint(biasPoint);
  const startCenter = hasInitial
    ? [Number(initialPoint[0]), Number(initialPoint[1])]
    : hasBias
      ? [Number(biasPoint[0]), Number(biasPoint[1])]
      : INDIA_CENTER;
  const startZoom = hasInitial ? PINNED_ZOOM : hasBias ? BIAS_ZOOM : INDIA_ZOOM;
  const trimmedLabel = typeof initialLabel === 'string' ? initialLabel.trim() : '';
  const hasCleanInitialLabel = hasInitial && isCleanHumanLabel(trimmedLabel);
  const prefillSearch = !hasInitial && trimmedLabel.length >= 2 && !parseDirectLocationInput(trimmedLabel);
  return {
    hasInitial,
    startCenter,
    startZoom,
    trimmedLabel,
    hasCleanInitialLabel,
    prefillSearch,
  };
}

// Serialize values safely for inline <script> blocks (escape "<" so embedded
// strings can never break out of the script tag).
function safeJson(value) {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function formatDisplayCoords(point) {
  if (!isValidPoint(point)) return '';
  const pair = formatCoordPair(point);
  return pair ? pair.replace(',', ', ') : '';
}

function meaningfulTokens(text) {
  return String(text || '')
    .toLowerCase()
    .split(/[\s,.;:/\-()|]+/)
    .map(tok => tok.trim())
    .filter(tok => tok.length >= 3);
}

function overlapsPinnedLabel(nextText, baselineLabel) {
  const baseTokens = meaningfulTokens(baselineLabel);
  if (!baseTokens.length) return false;
  const nextTokens = meaningfulTokens(nextText);
  if (!nextTokens.length) return false;
  const baseSet = new Set(baseTokens);
  return nextTokens.some(tok => baseSet.has(tok));
}

function isCleanHumanLabel(label) {
  if (typeof label !== 'string') return false;
  const trimmed = label.trim();
  if (trimmed.length < 2) return false;
  // Reject raw coordinate pairs and DMS strings like 18°31'10.6"N 73°51'19.1"E
  if (/^\s*(?:loc:)?[+-]?\d+(?:\.\d+)?\s*[,\s]\s*[+-]?\d+(?:\.\d+)?\s*$/i.test(trimmed)) return false;
  if (/^\d{1,3}°/.test(trimmed)) return false;
  return true;
}

function pointKeyOf(point) {
  return isValidPoint(point) ? formatCoordPair(point) : '';
}

function pinPairKeyOf(pins) {
  return isValidPinPair(pins)
    ? `${formatCoordPair(pins[0])}|${formatCoordPair(pins[1])}`
    : '';
}

function buildRoutePreviewHtml(pins, line, estimated) {
  const safePins = safeJson(pins);
  const safeLine = safeJson(line);
  const safeEstimated = safeJson(Boolean(estimated));
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<link rel="stylesheet" href="${LEAFLET_CSS}" integrity="${LEAFLET_CSS_SRI}" crossorigin="">
<style>
  html,body,#map{margin:0;padding:0;width:100%;height:100%;overflow:hidden;background:#fff0c2;}
  .leaflet-control-attribution{font-size:10px;background:rgba(255,250,235,0.85)!important;color:#4a4a4a;}
</style>
</head>
<body>
<div id="map"></div>
<script src="${LEAFLET_JS}" integrity="${LEAFLET_JS_SRI}" crossorigin=""></script>
<script>
(function(){
  var send = function(msg) {
    try {
      if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
        window.ReactNativeWebView.postMessage(typeof msg === 'string' ? msg : JSON.stringify(msg));
        return;
      }
    } catch (e) {}
    try {
      if (window.parent && window.parent !== window) {
        window.parent.postMessage({ source: 'vihar-route-preview', message: msg }, '*');
      }
    } catch (e) {}
  };
  if (!window.L) {
    send('leaflet_error');
    return;
  }
  try {
    var PINS = ${safePins};
    var LINE = ${safeLine};
    var ESTIMATED = ${safeEstimated};
    var map = L.map('map', {
      zoomControl: false,
      dragging: false,
      touchZoom: false,
      doubleClickZoom: false,
      scrollWheelZoom: false,
      boxZoom: false,
      keyboard: false,
      tap: false,
      attributionControl: true
    });
    if (map.attributionControl) map.attributionControl.setPrefix(false);

    var OSM = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
    var ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}';
    var swapped = false;
    var primaryErrors = 0;
    var primaryLoaded = 0;
    var fallbackErrors = 0;
    var fallbackLoaded = 0;

    var tiles = L.tileLayer(OSM, {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap contributors'
    }).addTo(map);

    tiles.on('tileload', function() { primaryLoaded += 1; });
    tiles.on('tileerror', function() {
      primaryErrors += 1;
      if (swapped || primaryLoaded > 0 || primaryErrors < 2) return;
      swapped = true;
      try { map.removeLayer(tiles); } catch (e) {}
      var fallback = L.tileLayer(ESRI, {
        maxZoom: 19,
        attribution: 'Tiles &copy; Esri'
      }).addTo(map);
      fallback.on('tileload', function() { fallbackLoaded += 1; });
      fallback.on('tileerror', function() {
        fallbackErrors += 1;
        if (fallbackLoaded === 0 && fallbackErrors >= 3) {
          send('tiles_error');
        }
      });
    });

    L.polyline(LINE, {
      color: '#ffffff',
      weight: ESTIMATED ? 7.5 : 8,
      opacity: 0.78,
      lineCap: 'round',
      lineJoin: 'round'
    }).addTo(map);

    var routeStyle = ESTIMATED
      ? { color: '#ff8105', weight: 4.5, opacity: 0.95, dashArray: '8 8', lineCap: 'round' }
      : { color: '#cc3a05', weight: 5, opacity: 0.95, lineCap: 'round', lineJoin: 'round' };
    var path = L.polyline(LINE, routeStyle).addTo(map);

    PINS.forEach(function(pt, i) {
      L.circleMarker(pt, {
        radius: 8,
        color: '#ffffff',
        weight: 3,
        fillColor: i === 0 ? '#1f1f1f' : '#cc3a05',
        fillOpacity: 1
      }).addTo(map);
    });

    var fitRoute = function() {
      var bounds = path.getBounds();
      if (bounds && bounds.isValid()) {
        if (bounds.getNorthEast().equals(bounds.getSouthWest())) {
          map.setView(PINS[0], 15);
        } else {
          map.fitBounds(bounds, { padding: [26, 26], maxZoom: 16 });
        }
      } else if (PINS[0]) {
        map.setView(PINS[0], 14);
      }
    };
    fitRoute();
    setTimeout(function() {
      map.invalidateSize();
      fitRoute();
    }, 100);
    send('ready');
  } catch (e) {
    send('leaflet_error');
  }
})();
</script>
</body>
</html>`;
}

function buildPinPickerHtml(initialCenter, initialZoom) {
  const safeCenter = safeJson(initialCenter);
  const safeZoom = safeJson(initialZoom);
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<link rel="stylesheet" href="${LEAFLET_CSS}" integrity="${LEAFLET_CSS_SRI}" crossorigin="">
<style>
  html,body,#map{margin:0;padding:0;width:100%;height:100%;overflow:hidden;background:#fff0c2;touch-action:none;}
  .leaflet-control-attribution{font-size:10px;background:rgba(255,250,235,0.85)!important;color:#4a4a4a;}
  .leaflet-touch .leaflet-bar a{width:38px;height:38px;line-height:38px;font-size:20px;color:#1f1f1f;background:#ffffff;}
  .pin-shadow{
    position:fixed;top:50%;left:50%;width:14px;height:6px;margin-left:-7px;margin-top:-3px;
    border-radius:50%;background:rgba(31,31,31,0.34);pointer-events:none;z-index:999;
    transition:transform 140ms ease,opacity 140ms ease;
  }
  .pin-shadow.dragging{transform:scale(1.35);opacity:0.18;}
  .pin-cross{
    position:fixed;top:50%;left:50%;width:6px;height:6px;margin-left:-3px;margin-top:-3px;
    border-radius:50%;background:#1f1f1f;border:1.5px solid #ffffff;pointer-events:none;z-index:1000;
  }
  .pin-wrap{
    position:fixed;top:50%;left:50%;transform:translate(-50%,-100%);
    pointer-events:none;z-index:1001;transition:transform 140ms ease;
    filter:drop-shadow(0 3px 4px rgba(0,0,0,0.3));
  }
  .pin-wrap.dragging{transform:translate(-50%,calc(-100% - 8px));}
</style>
</head>
<body>
<div id="map"></div>
<div id="shadow" class="pin-shadow"></div>
<div class="pin-cross"></div>
<div id="pin" class="pin-wrap">
  <svg width="38" height="48" viewBox="0 0 38 48" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M19 2C10.163 2 3 9.163 3 18C3 29.2 17.1 44.3 18.1 45.4C18.58 45.92 19.42 45.92 19.9 45.4C20.9 44.3 35 29.2 35 18C35 9.163 27.837 2 19 2Z" fill="#cc3a05" stroke="#ffffff" stroke-width="3"/>
    <circle cx="19" cy="18" r="6.5" fill="#ffffff"/>
  </svg>
</div>
<script src="${LEAFLET_JS}" integrity="${LEAFLET_JS_SRI}" crossorigin=""></script>
<script>
(function(){
  var send = function(payload) {
    var text = JSON.stringify(payload);
    try {
      if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
        window.ReactNativeWebView.postMessage(text);
        return;
      }
    } catch (e) {}
    try {
      if (window.parent && window.parent !== window) {
        window.parent.postMessage({ source: 'vihar-map-picker', payload: payload }, '*');
      }
    } catch (e) {}
  };

  if (!window.L) {
    send({ type: 'leaflet_error' });
    return;
  }

  try {
    var CENTER = ${safeCenter};
    var ZOOM = ${safeZoom};
    var map = L.map('map', {
      zoomControl: false,
      attributionControl: true
    }).setView(CENTER, ZOOM);
    if (map.attributionControl) map.attributionControl.setPrefix(false);

    L.control.zoom({ position: 'bottomright' }).addTo(map);

    var OSM = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
    var ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}';
    var swapped = false;
    var primaryErrors = 0;
    var primaryLoaded = 0;
    var fallbackErrors = 0;
    var fallbackLoaded = 0;

    var tiles = L.tileLayer(OSM, {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap contributors'
    }).addTo(map);

    tiles.on('tileload', function() { primaryLoaded += 1; });
    tiles.on('tileerror', function() {
      primaryErrors += 1;
      if (swapped || primaryLoaded > 0 || primaryErrors < 2) return;
      swapped = true;
      try { map.removeLayer(tiles); } catch (e) {}
      var fallback = L.tileLayer(ESRI, {
        maxZoom: 19,
        attribution: 'Tiles &copy; Esri'
      }).addTo(map);
      fallback.on('tileload', function() { fallbackLoaded += 1; });
      fallback.on('tileerror', function() {
        fallbackErrors += 1;
        if (fallbackLoaded === 0 && fallbackErrors >= 3) {
          send({ type: 'tiles_error' });
        }
      });
    });

    var pinEl = document.getElementById('pin');
    var shadowEl = document.getElementById('shadow');
    var programmatic = false;
    var programmaticTimer = null;

    var reportCenter = function(isProgrammatic) {
      var c = map.getCenter();
      send({
        type: 'move',
        lat: Number(c.lat.toFixed(6)),
        lng: Number(c.lng.toFixed(6)),
        zoom: map.getZoom(),
        programmatic: Boolean(isProgrammatic)
      });
    };

    map.on('dragstart', function() {
      programmatic = false;
      if (programmaticTimer) { clearTimeout(programmaticTimer); programmaticTimer = null; }
    });

    map.on('movestart', function() {
      if (pinEl) pinEl.classList.add('dragging');
      if (shadowEl) shadowEl.classList.add('dragging');
    });

    map.on('moveend', function() {
      if (pinEl) pinEl.classList.remove('dragging');
      if (shadowEl) shadowEl.classList.remove('dragging');
      var wasProgrammatic = programmatic;
      programmatic = false;
      if (programmaticTimer) { clearTimeout(programmaticTimer); programmaticTimer = null; }
      reportCenter(wasProgrammatic);
    });

    map.on('click', function(e) {
      var targetZoom = map.getZoom() < 11 ? 13 : map.getZoom();
      map.setView(e.latlng, targetZoom, { animate: true });
    });

    window.flyToPin = function(lat, lng, zoom) {
      if (!isFinite(lat) || !isFinite(lng)) return;
      programmatic = true;
      if (programmaticTimer) clearTimeout(programmaticTimer);
      programmaticTimer = setTimeout(function() { programmatic = false; }, 1200);
      map.setView([lat, lng], zoom || 16, { animate: false });
    };

    window.addEventListener('message', function(ev) {
      var data = ev && ev.data;
      if (data && data.type === 'flyTo' && isFinite(data.lat) && isFinite(data.lng)) {
        window.flyToPin(data.lat, data.lng, data.zoom || 16);
      }
    });

    setTimeout(function() { map.invalidateSize(); }, 120);
    send({ type: 'ready' });
  } catch (e) {
    send({ type: 'leaflet_error' });
  }
})();
</script>
</body>
</html>`;
}

export const GoogleMapsButton = React.memo(function GoogleMapsButton({
  vihar,
  pins,
  from,
  to,
  waypoints,
  dayNumber,
  label,
  compact = false,
  style,
}) {
  const { t } = useI18n();
  const [opening, setOpening] = useState(false);
  const openingRef = useRef(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  const trimmedFrom = typeof from === 'string' ? from.trim() : '';
  const trimmedTo = typeof to === 'string' ? to.trim() : '';
  const hasTarget = Boolean(vihar || isValidPinPair(pins) || trimmedFrom || trimmedTo);
  if (!hasTarget) return null;

  const buttonLabel =
    label ||
    (compact
      ? t('google_maps_short')
      : vihar
        ? t('open_full_route_maps')
        : dayNumber
          ? t('open_day_maps', { day: dayNumber })
          : t('open_google_maps'));

  const viharRouteText = vihar
    ? [
        vihar.title,
        [vihar.startCity, vihar.destination].filter(Boolean).join(' – '),
      ]
        .filter(Boolean)
        .join(', ')
    : '';
  const segRouteText = [trimmedFrom, trimmedTo].filter(Boolean).join(' – ');
  const dayContext =
    !vihar && dayNumber && !String(buttonLabel).includes(String(dayNumber))
      ? t('open_day_maps', { day: dayNumber })
      : '';
  const a11yContext = vihar ? viharRouteText : [dayContext, segRouteText].filter(Boolean).join(', ');
  const accessibilityLabel = a11yContext ? `${buttonLabel} · ${a11yContext}` : buttonLabel;

  async function handlePress(event) {
    event?.stopPropagation?.();
    if (openingRef.current) return;
    hapticImpactLight();
    openingRef.current = true;
    setOpening(true);
    try {
      const res = vihar
        ? await openViharInGoogleMaps(vihar)
        : await openWalkingDirections({
            pins,
            from: trimmedFrom || undefined,
            to: trimmedTo || undefined,
            waypoints,
          });
      if (!res?.ok) {
        Alert.alert(t('google_maps_short'), t('maps_open_failed'));
      }
    } catch {
      Alert.alert(t('google_maps_short'), t('maps_open_failed'));
    } finally {
      openingRef.current = false;
      if (mountedRef.current) setOpening(false);
    }
  }

  if (compact) {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        accessibilityState={{ disabled: opening, busy: opening }}
        disabled={opening}
        onPress={handlePress}
        hitSlop={HIT_SLOP_COMPACT}
        style={({ pressed }) => [
          s.compactMapsBtn,
          opening && s.compactMapsBtnDisabled,
          pressed && !opening && s.pressed,
          style,
        ]}
      >
        <Ionicons
          accessible={false}
          name="navigate-outline"
          size={18}
          color={opening ? COLORS.muted : COLORS.primaryDeep}
        />
        <Text style={[s.compactMapsText, opening && s.compactMapsTextDisabled]}>
          {opening ? t('please_wait_btn') : buttonLabel}
        </Text>
      </Pressable>
    );
  }

  return (
    <SecondaryButton
      icon="navigate-outline"
      title={opening ? t('please_wait_btn') : buttonLabel}
      accessibilityLabel={accessibilityLabel}
      disabled={opening}
      onPress={handlePress}
      style={[MAPS_BTN_STYLE, style]}
    />
  );
});

export const MapPinPickerModal = React.memo(function MapPinPickerModal({
  visible,
  initialPoint,
  biasPoint = null,
  initialLabel,
  onSelect,
  onClose,
}) {
  const { t } = useI18n();
  const { apiBase, authHeaders } = useAuth();
  const reduced = useReducedMotion();
  const apiRef = useRef({ apiBase, authHeaders });
  apiRef.current = { apiBase, authHeaders };

  const webViewRef = useRef(null);
  const iframeRef = useRef(null);
  const lastModalPickedRef = useRef('');
  const wasOpenRef = useRef(Boolean(visible));
  const mountedRef = useRef(true);
  const mapReadyRef = useRef(false);
  const pendingFlyRef = useRef(null);
  const modalLinkOpRef = useRef(0);
  const modalLinkControllerRef = useRef(null);

  const initialStateRef = useRef(undefined);
  if (initialStateRef.current === undefined) {
    initialStateRef.current = visible
      ? computePickerStartState(initialPoint, biasPoint, initialLabel)
      : null;
  }

  const [sessionId, setSessionId] = useState(0);
  const [mapOrigin, setMapOrigin] = useState(() => {
    const st = initialStateRef.current;
    return st ? { center: st.startCenter, zoom: st.startZoom } : { center: INDIA_CENTER, zoom: INDIA_ZOOM };
  });
  const [center, setCenter] = useState(() => initialStateRef.current?.startCenter || INDIA_CENTER);
  const centerRef = useRef(center);
  centerRef.current = center;
  const [pickedPlace, setPickedPlace] = useState(() => {
    const st = initialStateRef.current;
    if (st && st.hasCleanInitialLabel) {
      return {
        title: st.trimmedLabel,
        subtitle: '',
        fullLabel: st.trimmedLabel,
        lat: st.startCenter[0],
        lng: st.startCenter[1],
      };
    }
    return null;
  });
  const [reversing, setReversing] = useState(() => {
    const st = initialStateRef.current;
    return Boolean(st && st.hasInitial && !st.hasCleanInitialLabel);
  });
  const [reverseTarget, setReverseTarget] = useState(() => {
    const st = initialStateRef.current;
    if (st && st.hasInitial && !st.hasCleanInitialLabel) {
      return { lat: st.startCenter[0], lng: st.startCenter[1], seq: 1 };
    }
    return null;
  });
  const [mapFailed, setMapFailed] = useState(false);

  const [modalQuery, setModalQuery] = useState(() => {
    const st = initialStateRef.current;
    return st && st.prefillSearch ? st.trimmedLabel : '';
  });
  const [modalOpen, setModalOpen] = useState(() => Boolean(initialStateRef.current?.prefillSearch));
  const [modalSearching, setModalSearching] = useState(false);
  const [modalResults, setModalResults] = useState([]);
  const [modalSearchError, setModalSearchError] = useState(false);
  const [modalResolvingLink, setModalResolvingLink] = useState(false);
  const [modalLinkError, setModalLinkError] = useState(false);

  const getApiOpts = useCallback(extra => {
    const { apiBase: base, authHeaders: hdrs } = apiRef.current;
    return { apiBase: base, authHeaders: hdrs, ...extra };
  }, []);

  const cancelModalLinkOp = useCallback(() => {
    modalLinkOpRef.current += 1;
    if (modalLinkControllerRef.current) {
      modalLinkControllerRef.current.abort();
      modalLinkControllerRef.current = null;
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      modalLinkControllerRef.current?.abort();
    };
  }, []);

  // Initialize modal state cleanly each time it transitions from closed -> open.
  useEffect(() => {
    if (visible && !wasOpenRef.current) {
      wasOpenRef.current = true;
      cancelModalLinkOp();
      mapReadyRef.current = false;
      pendingFlyRef.current = null;
      const st = computePickerStartState(initialPoint, biasPoint, initialLabel);

      setSessionId(n => n + 1);
      setMapOrigin({ center: st.startCenter, zoom: st.startZoom });
      setCenter(st.startCenter);
      setMapFailed(false);
      setModalResults([]);
      setModalSearchError(false);
      setModalSearching(false);
      setModalResolvingLink(false);
      setModalLinkError(false);

      if (st.hasInitial) {
        setModalQuery('');
        lastModalPickedRef.current = '';
        setModalOpen(false);
        if (st.hasCleanInitialLabel) {
          setPickedPlace({
            title: st.trimmedLabel,
            subtitle: '',
            fullLabel: st.trimmedLabel,
            lat: st.startCenter[0],
            lng: st.startCenter[1],
          });
          setReversing(false);
          setReverseTarget(null);
        } else {
          setPickedPlace(null);
          setReversing(true);
          setReverseTarget(prev => ({
            lat: st.startCenter[0],
            lng: st.startCenter[1],
            seq: (prev?.seq || 0) + 1,
          }));
        }
      } else {
        setPickedPlace(null);
        setReversing(false);
        setReverseTarget(null);
        // If user typed a place name before opening the picker, pre-fill search
        // so they can jump right there in one tap.
        if (st.prefillSearch) {
          setModalQuery(st.trimmedLabel);
          lastModalPickedRef.current = '';
          setModalOpen(true);
        } else {
          setModalQuery('');
          lastModalPickedRef.current = '';
          setModalOpen(false);
        }
      }
    } else if (!visible && wasOpenRef.current) {
      wasOpenRef.current = false;
      cancelModalLinkOp();
      mapReadyRef.current = false;
      pendingFlyRef.current = null;
      setModalOpen(false);
      setModalResolvingLink(false);
      setModalLinkError(false);
      setReverseTarget(null);
      setReversing(false);
    }
  }, [visible, initialPoint, biasPoint, initialLabel, cancelModalLinkOp]);

  const pickerHtml = useMemo(
    () => (visible ? buildPinPickerHtml(mapOrigin.center, mapOrigin.zoom) : ''),
    [visible, mapOrigin, sessionId],
  );

  const pickerWebViewSource = useMemo(
    () => ({ html: pickerHtml, baseUrl: MAP_BASE_URL }),
    [pickerHtml],
  );

  const dispatchFlyTo = useCallback((lat, lng, zoom = PINNED_ZOOM) => {
    if (!isValidPoint([lat, lng])) return;
    if (Platform.OS === 'web') {
      try {
        iframeRef.current?.contentWindow?.postMessage({ type: 'flyTo', lat, lng, zoom }, '*');
      } catch { /* iframe may still be loading */ }
    } else {
      webViewRef.current?.injectJavaScript(
        `if(window.flyToPin){window.flyToPin(${Number(lat)},${Number(lng)},${Number(zoom)});}true;`,
      );
    }
  }, []);

  const flyMapTo = useCallback((lat, lng, zoom = PINNED_ZOOM) => {
    if (!isValidPoint([lat, lng])) return;
    if (!mapReadyRef.current) {
      pendingFlyRef.current = { lat, lng, zoom };
      return;
    }
    dispatchFlyTo(lat, lng, zoom);
  }, [dispatchFlyTo]);

  const handleMapPayload = useCallback(payload => {
    if (!payload || typeof payload !== 'object') return;
    if (payload.type === 'ready') {
      mapReadyRef.current = true;
      const pending = pendingFlyRef.current;
      if (pending) {
        pendingFlyRef.current = null;
        dispatchFlyTo(pending.lat, pending.lng, pending.zoom);
      }
      return;
    }
    if (payload.type === 'leaflet_error' || payload.type === 'tiles_error') {
      setMapFailed(true);
      return;
    }
    if (payload.type === 'move' && isValidPoint([payload.lat, payload.lng])) {
      setCenter([payload.lat, payload.lng]);
      if (!payload.programmatic) {
        hapticSelection();
        cancelModalLinkOp();
        setModalResolvingLink(false);
        setModalLinkError(false);
        setModalOpen(false);
        // Clear any stale place label from the previous location until the new
        // coordinates finish reverse-geocoding.
        setPickedPlace(null);
        setReversing(true);
        setReverseTarget(prev => ({
          lat: payload.lat,
          lng: payload.lng,
          seq: (prev?.seq || 0) + 1,
        }));
      }
    }
  }, [cancelModalLinkOp, dispatchFlyTo]);

  const handlePickerShouldStartLoad = useCallback(
    req => !req?.url || req.url === MAP_BASE_URL || req.url.startsWith('about:blank'),
    [],
  );

  const handlePickerWebViewError = useCallback(() => {
    setMapFailed(true);
  }, []);

  const handlePickerRenderProcessGone = useCallback(() => {
    setMapFailed(true);
  }, []);

  const handlePickerHttpError = useCallback(e => {
    const status = e?.nativeEvent?.statusCode || 0;
    const url = String(e?.nativeEvent?.url || '');
    if (status >= 400 && (url.includes('unpkg.com/leaflet') || url === MAP_BASE_URL)) {
      setMapFailed(true);
    }
  }, []);

  const handlePickerWebViewMessage = useCallback(e => {
    try {
      handleMapPayload(JSON.parse(e?.nativeEvent?.data));
    } catch { /* ignore non-JSON messages */ }
  }, [handleMapPayload]);

  // Listen for iframe postMessage events on web without introducing undeclared `window` globals.
  useEffect(() => {
    if (!visible || Platform.OS !== 'web') return;
    const win = globalThis.window;
    if (!win || typeof win.addEventListener !== 'function') return;
    const onMessage = event => {
      if (iframeRef.current && event.source !== iframeRef.current.contentWindow) return;
      const data = event?.data;
      if (data && data.source === 'vihar-map-picker' && data.payload) {
        handleMapPayload(data.payload);
      }
    };
    win.addEventListener('message', onMessage);
    return () => win.removeEventListener('message', onMessage);
  }, [visible, handleMapPayload]);

  // Debounced (500ms) live reverse-geocoding after user moves or taps the map.
  useEffect(() => {
    if (!visible || !reverseTarget || !isValidPoint([reverseTarget.lat, reverseTarget.lng])) {
      setReversing(false);
      return;
    }
    let stale = false;
    const controller = new AbortController();
    setReversing(true);
    const targetLat = reverseTarget.lat;
    const targetLng = reverseTarget.lng;

    const timer = setTimeout(async () => {
      try {
        const place = await reverseGeocode(targetLat, targetLng, getApiOpts({ signal: controller.signal }));
        if (stale || controller.signal.aborted) return;
        if (place && place.source !== 'coords' && place.fullLabel) {
          setPickedPlace(place);
        }
      } catch {
        // Keep exact coordinates fallback when reverse geocoding fails.
      } finally {
        if (!stale) setReversing(false);
      }
    }, 500);

    return () => {
      stale = true;
      clearTimeout(timer);
      controller.abort();
    };
  }, [visible, reverseTarget, getApiOpts]);

  // Debounced (350ms) search bar inside the modal to jump to any Indian city/temple.
  const trimmedModalQuery = modalQuery.trim();
  useEffect(() => {
    if (!visible || !modalOpen || trimmedModalQuery.length < 2) {
      setModalSearching(false);
      setModalResults([]);
      setModalSearchError(false);
      return;
    }
    if (modalResolvingLink || parseDirectLocationInput(trimmedModalQuery)) {
      setModalSearching(false);
      return;
    }
    if (trimmedModalQuery === lastModalPickedRef.current) {
      setModalSearching(false);
      return;
    }

    let stale = false;
    const controller = new AbortController();
    setModalSearching(true);
    setModalSearchError(false);

    const timer = setTimeout(async () => {
      try {
        const bias = centerRef.current;
        const res = await searchPlaces(
          trimmedModalQuery,
          getApiOpts({
            lat: isValidPoint(bias) ? bias[0] : undefined,
            lon: isValidPoint(bias) ? bias[1] : undefined,
            signal: controller.signal,
          }),
        );
        if (stale || res?.aborted) return;
        const places = Array.isArray(res?.places) ? res.places : [];
        setModalResults(places);
        setModalSearchError(places.length === 0);
      } catch {
        if (!stale) {
          setModalResults([]);
          setModalSearchError(true);
        }
      } finally {
        if (!stale) setModalSearching(false);
      }
    }, 350);

    return () => {
      stale = true;
      clearTimeout(timer);
      controller.abort();
    };
  }, [visible, modalOpen, trimmedModalQuery, modalResolvingLink, getApiOpts]);

  function handleModalSearchChange(text) {
    setModalQuery(text);
    const direct = parseDirectLocationInput(text);
    if (direct?.type === 'coords' && isValidPoint([direct.lat, direct.lng])) {
      cancelModalLinkOp();
      setModalResolvingLink(false);
      setModalLinkError(false);
      const coords = [Number(direct.lat.toFixed(6)), Number(direct.lng.toFixed(6))];
      Keyboard.dismiss();
      setModalOpen(false);
      setModalResults([]);
      setCenter(coords);
      flyMapTo(coords[0], coords[1], PINNED_ZOOM);
      if (isCleanHumanLabel(direct.label)) {
        const clean = direct.label.trim().slice(0, 100);
        lastModalPickedRef.current = clean;
        setModalQuery(clean);
        setPickedPlace({
          title: clean,
          subtitle: '',
          fullLabel: clean,
          lat: coords[0],
          lng: coords[1],
        });
        setReverseTarget(null);
        setReversing(false);
      } else {
        setPickedPlace(null);
        setReversing(true);
        setReverseTarget(prev => ({
          lat: coords[0],
          lng: coords[1],
          seq: (prev?.seq || 0) + 1,
        }));
      }
      return;
    }
    if (direct?.type === 'google_url' && direct.url) {
      cancelModalLinkOp();
      const opId = modalLinkOpRef.current;
      const controller = new AbortController();
      modalLinkControllerRef.current = controller;

      Keyboard.dismiss();
      setModalOpen(false);
      setModalResults([]);
      setModalSearching(false);
      setModalSearchError(false);
      setModalLinkError(false);
      setModalResolvingLink(true);

      resolveGoogleMapsUrl(direct.url, getApiOpts({ signal: controller.signal }))
        .then(res => {
          if (
            !mountedRef.current ||
            opId !== modalLinkOpRef.current ||
            res?.aborted ||
            controller.signal.aborted
          ) {
            return;
          }
          const place = res?.place;
          if (place && isValidPoint([place.lat, place.lng])) {
            const coords = [Number(place.lat.toFixed(6)), Number(place.lng.toFixed(6))];
            setModalResolvingLink(false);
            setModalLinkError(false);
            setCenter(coords);
            flyMapTo(coords[0], coords[1], PINNED_ZOOM);
            if (place.source !== 'coords' && isCleanHumanLabel(place.fullLabel || place.title)) {
              const clean = (place.title || place.fullLabel).trim().slice(0, 100);
              lastModalPickedRef.current = clean;
              setModalQuery(clean);
              setPickedPlace({
                ...place,
                lat: coords[0],
                lng: coords[1],
              });
              setReverseTarget(null);
              setReversing(false);
            } else {
              lastModalPickedRef.current = '';
              setModalQuery('');
              setPickedPlace(null);
              setReversing(true);
              setReverseTarget(prev => ({
                lat: coords[0],
                lng: coords[1],
                seq: (prev?.seq || 0) + 1,
              }));
            }
          } else {
            setModalResolvingLink(false);
            setModalLinkError(true);
          }
        })
        .catch(() => {
          if (!mountedRef.current || opId !== modalLinkOpRef.current) return;
          setModalResolvingLink(false);
          setModalLinkError(true);
        });
      return;
    }
    cancelModalLinkOp();
    setModalResolvingLink(false);
    setModalLinkError(false);
    if (text.trim().length >= 2) {
      lastModalPickedRef.current = '';
      setModalOpen(true);
    } else {
      setModalOpen(false);
      setModalResults([]);
      setModalSearchError(false);
    }
  }

  const handleSelectModalResult = useCallback(place => {
    if (!place || !isValidPoint([place.lat, place.lng])) return;
    hapticSelection();
    cancelModalLinkOp();
    setModalResolvingLink(false);
    setModalLinkError(false);
    Keyboard.dismiss();
    lastModalPickedRef.current = place.title;
    setModalQuery(place.title);
    setModalOpen(false);
    setModalResults([]);
    setCenter([place.lat, place.lng]);
    setPickedPlace(place);
    setReverseTarget(null);
    setReversing(false);
    flyMapTo(place.lat, place.lng, PINNED_ZOOM);
  }, [cancelModalLinkOp, flyMapTo]);

  const renderModalSuggestion = useCallback(
    ({ item, index }) => (
      <PlaceSuggestionRow
        place={item}
        showDivider={index > 0}
        iconSize={20}
        onSelect={handleSelectModalResult}
      />
    ),
    [handleSelectModalResult],
  );

  function handleConfirm() {
    if (!isValidPoint(center)) return;
    hapticImpactLight();
    const coordPoint = [Number(center[0].toFixed(6)), Number(center[1].toFixed(6))];
    const labelText = (pickedPlace?.fullLabel || formatCoordPair(coordPoint)).slice(0, 100);
    onSelect(labelText, coordPoint);
  }

  const displayCoords = formatDisplayCoords(center);
  const displayTitle = pickedPlace?.title || pickedPlace?.fullLabel || displayCoords;
  const displaySubtitle =
    pickedPlace?.subtitle && pickedPlace.subtitle !== displayTitle ? pickedPlace.subtitle : '';

  return (
    <Modal visible={visible} animationType={reduced ? 'none' : 'slide'} onRequestClose={onClose}>
      <SafeAreaView style={s.modalRoot} edges={SAFE_AREA_EDGES}>
        <View style={s.modalHeader}>
          <Text accessibilityRole="header" style={s.modalTitle}>
            {t('map_picker_title')}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('cancel')}
            onPress={onClose}
            hitSlop={HIT_SLOP}
            style={({ pressed }) => [s.modalCloseBtn, pressed && s.pressed]}
          >
            <Ionicons accessible={false} name="close" size={26} color={COLORS.ink} />
          </Pressable>
        </View>

        <View style={s.modalSearchArea}>
          <View style={s.modalSearchBox}>
            <Ionicons accessible={false} name="search-outline" size={20} color={COLORS.muted} />
            <TextInput
              value={modalQuery}
              onChangeText={handleModalSearchChange}
              onFocus={() => {
                if (
                  trimmedModalQuery.length >= 2 &&
                  trimmedModalQuery !== lastModalPickedRef.current &&
                  !modalResolvingLink &&
                  !parseDirectLocationInput(trimmedModalQuery)
                ) {
                  setModalOpen(true);
                }
              }}
              placeholder={t('place_search_placeholder')}
              placeholderTextColor="#6b6b6b"
              maxLength={2048}
              autoCorrect={false}
              returnKeyType="search"
              accessibilityLabel={t('place_search_placeholder')}
              style={s.modalSearchInput}
            />
            {!!modalQuery && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('close')}
                onPress={() => {
                  cancelModalLinkOp();
                  setModalResolvingLink(false);
                  setModalLinkError(false);
                  setModalQuery('');
                  lastModalPickedRef.current = '';
                  setModalOpen(false);
                  setModalResults([]);
                  setModalSearchError(false);
                }}
                hitSlop={HIT_SLOP}
                style={s.modalClearBtn}
              >
                <Ionicons accessible={false} name="close-circle" size={20} color={COLORS.muted} />
              </Pressable>
            )}
          </View>
          {modalResolvingLink && (
            <View accessibilityLiveRegion="polite" style={[s.inlineBannerInfo, s.modalLinkBanner]}>
              <ActivityIndicator size="small" color={COLORS.primaryDeep} />
              <Text style={s.inlineBannerText}>{t('resolving_maps_link')}</Text>
            </View>
          )}
          {modalLinkError && (
            <View accessibilityRole="alert" style={[s.inlineBannerError, s.modalLinkBanner]}>
              <Ionicons accessible={false} name="alert-circle-outline" size={18} color={COLORS.red} />
              <Text style={s.inlineBannerErrorText}>{t('invalid_maps_link')}</Text>
            </View>
          )}
        </View>

        <View style={s.modalMapArea}>
          {mapFailed ? (
            <View style={s.modalMapFallback}>
              <Ionicons accessible={false} name="map-outline" size={36} color={COLORS.primaryDeep} />
              <Text style={s.fallbackTitle}>{t('route_fallback_summary')}</Text>
              <Text style={s.fallbackCoords}>{displayCoords}</Text>
              <SecondaryButton
                small
                icon="refresh-outline"
                title={t('retry_map')}
                onPress={() => {
                  mapReadyRef.current = false;
                  pendingFlyRef.current = null;
                  setMapFailed(false);
                  setMapOrigin({
                    center,
                    zoom: isValidPoint(initialPoint) || pickedPlace ? PINNED_ZOOM : INDIA_ZOOM,
                  });
                  setSessionId(n => n + 1);
                }}
              />
            </View>
          ) : Platform.OS === 'web' ? (
            <iframe
              key={sessionId}
              ref={iframeRef}
              srcDoc={pickerHtml}
              title={t('map_picker_title')}
              sandbox="allow-scripts allow-same-origin"
              style={IFRAME_STYLE}
            />
          ) : (
            <WebView
              key={sessionId}
              ref={webViewRef}
              originWhitelist={WEBVIEW_ORIGIN_WHITELIST}
              javaScriptEnabled
              domStorageEnabled
              source={pickerWebViewSource}
              applicationNameForUserAgent="ViharHub/1.4"
              onShouldStartLoadWithRequest={handlePickerShouldStartLoad}
              onError={handlePickerWebViewError}
              onRenderProcessGone={handlePickerRenderProcessGone}
              onHttpError={handlePickerHttpError}
              onMessage={handlePickerWebViewMessage}
              style={s.flex1}
            />
          )}

          {modalOpen && (modalSearching || modalResults.length > 0 || modalSearchError) && (
            <View pointerEvents="box-none" style={s.modalSuggestionsOverlay}>
              <View style={s.modalSuggestionsCard}>
                {modalSearching ? (
                  <View style={s.statusRow}>
                    <ActivityIndicator size="small" color={COLORS.primaryDeep} />
                    <Text style={s.statusText}>{t('searching_places')}</Text>
                  </View>
                ) : modalResults.length > 0 ? (
                  <FlatList
                    data={modalResults}
                    keyExtractor={placeKeyExtractor}
                    renderItem={renderModalSuggestion}
                    keyboardShouldPersistTaps="handled"
                    style={s.modalSuggestionsList}
                  />
                ) : (
                  <View style={s.statusRow}>
                    <Ionicons accessible={false} name="alert-circle-outline" size={18} color={COLORS.muted} />
                    <Text style={s.statusText}>{t('place_missing')}</Text>
                  </View>
                )}
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('close_suggestions')}
                  onPress={() => setModalOpen(false)}
                  style={({ pressed }) => [s.closeSuggestionsBtn, pressed && s.pressed]}
                >
                  <Ionicons accessible={false} name="chevron-up" size={18} color={COLORS.muted} />
                  <Text style={s.closeSuggestionsText}>{t('close_suggestions')}</Text>
                </Pressable>
              </View>
            </View>
          )}
        </View>

        <View style={s.modalFooter}>
          <Text style={s.modalHint}>{t('map_picker_hint')}</Text>
          <View style={s.modalSelectedCard}>
            <Ionicons accessible={false} name="location" size={22} color={COLORS.primaryDeep} style={s.modalPinIcon} />
            <View style={s.modalSelectedText}>
              {reversing ? (
                <View style={s.inlineLoading}>
                  <ActivityIndicator size="small" color={COLORS.primaryDeep} />
                  <Text style={s.modalPlaceLoading}>{t('searching_places')}</Text>
                </View>
              ) : (
                <>
                  <Text numberOfLines={2} style={s.modalPlaceTitle}>
                    {displayTitle}
                  </Text>
                  {!!displaySubtitle && (
                    <Text numberOfLines={1} style={s.modalPlaceSub}>
                      {displaySubtitle}
                    </Text>
                  )}
                </>
              )}
              <Text style={s.modalCoords}>{displayCoords}</Text>
            </View>
          </View>
          <View style={s.modalActions}>
            <PrimaryButton
              icon="checkmark"
              title={t('use_this_location')}
              onPress={handleConfirm}
              style={s.modalPrimaryBtn}
            />
          </View>
        </View>
      </SafeAreaView>
    </Modal>
  );
});

export const PlaceField = React.memo(function PlaceField({
  label,
  value = '',
  point = null,
  biasPoint = null,
  onChange,
  placeholder,
}) {
  const { t } = useI18n();
  const { apiBase, authHeaders } = useAuth();
  const textValue = typeof value === 'string' ? value : String(value ?? '');
  const query = textValue.trim();
  const pinned = isValidPoint(point);
  const pointKey = pointKeyOf(point);

  const [open, setOpen] = useState(false);
  const [items, setItems] = useState([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState(false);
  const [resolvingLink, setResolvingLink] = useState(false);
  const [linkError, setLinkError] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);

  const apiRef = useRef({ apiBase, authHeaders });
  apiRef.current = { apiBase, authHeaders };
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const mountedRef = useRef(true);

  // Track the pinned label so re-focusing an already-pinned field never fires
  // a bogus search, and so minor text edits preserve the pin without drifting.
  const pinnedBaselineRef = useRef(pinned ? query : '');
  const lastPinnedLabelRef = useRef(pinned ? query : '');
  const lastPointKeyRef = useRef(pointKey);

  const directOpRef = useRef(0);
  const directControllerRef = useRef(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      directControllerRef.current?.abort();
    };
  }, []);

  // Keep pin label refs aligned if parent swaps or clears `point` externally.
  useEffect(() => {
    if (pointKey === lastPointKeyRef.current) return;
    lastPointKeyRef.current = pointKey;
    if (!pointKey) {
      pinnedBaselineRef.current = '';
      lastPinnedLabelRef.current = '';
    } else if (!pinnedBaselineRef.current && query) {
      pinnedBaselineRef.current = query;
      lastPinnedLabelRef.current = query;
    }
  }, [pointKey, query]);

  const getApiOpts = useCallback(extra => {
    const { apiBase: base, authHeaders: hdrs } = apiRef.current;
    return { apiBase: base, authHeaders: hdrs, ...extra };
  }, []);

  const cancelDirectOp = useCallback(() => {
    directOpRef.current += 1;
    if (directControllerRef.current) {
      directControllerRef.current.abort();
      directControllerRef.current = null;
    }
  }, []);

  const commitPin = useCallback((rawLabel, coords) => {
    const cleanLabel = String(rawLabel || formatCoordPair(coords)).trim().slice(0, 100);
    pinnedBaselineRef.current = cleanLabel;
    lastPinnedLabelRef.current = cleanLabel;
    lastPointKeyRef.current = pointKeyOf(coords);
    setOpen(false);
    setItems([]);
    setSearching(false);
    setSearchError(false);
    setResolvingLink(false);
    setLinkError(false);
    Keyboard.dismiss();
    onChangeRef.current?.(cleanLabel, coords, { pinned: true });
  }, []);

  const biasLat = isValidPoint(biasPoint) ? Number(biasPoint[0]) : undefined;
  const biasLon = isValidPoint(biasPoint) ? Number(biasPoint[1]) : undefined;

  // Debounced (350ms) place search via Worker /maps/search.
  useEffect(() => {
    if (!open || query.length < 2) {
      setSearching(false);
      setItems([]);
      setSearchError(false);
      return;
    }
    if (resolvingLink || parseDirectLocationInput(query)) {
      setSearching(false);
      return;
    }
    if (pinned && query === lastPinnedLabelRef.current) {
      setSearching(false);
      setOpen(false);
      return;
    }

    let stale = false;
    const controller = new AbortController();
    setSearching(true);
    setSearchError(false);

    const timer = setTimeout(async () => {
      try {
        const res = await searchPlaces(
          query,
          getApiOpts({ lat: biasLat, lon: biasLon, signal: controller.signal }),
        );
        if (stale || res?.aborted) return;
        const places = Array.isArray(res?.places) ? res.places : [];
        setItems(places);
        setSearchError(places.length === 0);
      } catch {
        if (!stale) {
          setItems([]);
          setSearchError(true);
        }
      } finally {
        if (!stale) setSearching(false);
      }
    }, 350);

    return () => {
      stale = true;
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, open, resolvingLink, pinned, biasLat, biasLon, getApiOpts]);

  function handleFocus() {
    if (pinned && query && query === lastPinnedLabelRef.current) {
      return;
    }
    if (query.length >= 2 && !resolvingLink && !parseDirectLocationInput(query)) {
      setOpen(true);
    }
  }

  function handleChangeText(rawText) {
    const direct = parseDirectLocationInput(rawText);

    // 1. Direct coordinates (raw "lat, lng" or Google Maps URL with inline coords)
    if (direct?.type === 'coords' && isValidPoint([direct.lat, direct.lng])) {
      cancelDirectOp();
      const coords = [Number(direct.lat.toFixed(6)), Number(direct.lng.toFixed(6))];
      if (isCleanHumanLabel(direct.label)) {
        commitPin(direct.label, coords);
        return;
      }
      // Pin immediately with formatted coords, then refine label via reverseGeocode.
      const tempLabel = formatCoordPair(coords).slice(0, 100);
      commitPin(tempLabel, coords);

      const opId = directOpRef.current;
      const controller = new AbortController();
      directControllerRef.current = controller;
      reverseGeocode(coords[0], coords[1], getApiOpts({ signal: controller.signal }))
        .then(place => {
          if (!mountedRef.current || opId !== directOpRef.current || controller.signal.aborted) return;
          if (place?.fullLabel && place.source !== 'coords') {
            const refined = place.fullLabel.trim().slice(0, 100);
            pinnedBaselineRef.current = refined;
            lastPinnedLabelRef.current = refined;
            onChangeRef.current?.(refined, coords, { pinned: true });
          }
        })
        .catch(() => { /* keep pinned coordinates label */ });
      return;
    }

    // 2. Short/share Google Maps link requiring server resolution
    if (direct?.type === 'google_url' && direct.url) {
      cancelDirectOp();
      const opId = directOpRef.current;
      const controller = new AbortController();
      directControllerRef.current = controller;

      setOpen(false);
      setItems([]);
      setSearching(false);
      setSearchError(false);
      setLinkError(false);
      setResolvingLink(true);
      pinnedBaselineRef.current = '';
      lastPinnedLabelRef.current = '';
      onChange?.(rawText.trim().slice(0, 100), null, { changed: true });

      resolveGoogleMapsUrl(direct.url, getApiOpts({ signal: controller.signal }))
        .then(res => {
          if (!mountedRef.current || opId !== directOpRef.current || res?.aborted || controller.signal.aborted) {
            return;
          }
          const place = res?.place;
          if (place && isValidPoint([place.lat, place.lng])) {
            const coords = [Number(place.lat.toFixed(6)), Number(place.lng.toFixed(6))];
            commitPin(place.fullLabel || place.title || formatCoordPair(coords), coords);
          } else {
            setResolvingLink(false);
            setLinkError(true);
          }
        })
        .catch(() => {
          if (!mountedRef.current || opId !== directOpRef.current) return;
          setResolvingLink(false);
          setLinkError(true);
        });
      return;
    }

    // 3. Regular manual text editing (cap normal place names to 100 chars)
    cancelDirectOp();
    setResolvingLink(false);
    setLinkError(false);
    const text = rawText.slice(0, 100);

    if (text.trim() === '') {
      pinnedBaselineRef.current = '';
      lastPinnedLabelRef.current = '';
      setOpen(false);
      setItems([]);
      setSearching(false);
      setSearchError(false);
      onChange?.('', null, { cleared: true });
      return;
    }

    if (pinned) {
      const baseline = pinnedBaselineRef.current || textValue;
      if (overlapsPinnedLabel(text, baseline)) {
        lastPinnedLabelRef.current = text.trim();
        setOpen(false);
        onChange?.(text, point, { textOnly: true });
        return;
      }
      pinnedBaselineRef.current = '';
      lastPinnedLabelRef.current = '';
      onChange?.(text, null, { changed: true });
      setOpen(text.trim().length >= 2);
      return;
    }

    onChange?.(text, null, { changed: true });
    setOpen(text.trim().length >= 2);
  }

  function handleClearPin() {
    hapticSelection();
    cancelDirectOp();
    pinnedBaselineRef.current = '';
    lastPinnedLabelRef.current = '';
    lastPointKeyRef.current = '';
    setResolvingLink(false);
    setLinkError(false);
    setOpen(false);
    onChange?.(textValue, null, { cleared: true });
  }

  function handleOpenPicker() {
    cancelDirectOp();
    setResolvingLink(false);
    setLinkError(false);
    setOpen(false);
    Keyboard.dismiss();
    setPickerOpen(true);
  }

  const handleSelectSuggestion = useCallback(place => {
    hapticSelection();
    commitPin(place.fullLabel || place.title, [
      Number(place.lat.toFixed(6)),
      Number(place.lng.toFixed(6)),
    ]);
  }, [commitPin]);

  const handlePickerSelect = useCallback((chosenLabel, coords) => {
    setPickerOpen(false);
    cancelDirectOp();
    commitPin(chosenLabel, coords);
    // If the user confirmed immediately before reverse-geocoding finished,
    // silently upgrade the raw-coordinate label once reverseGeocode answers.
    if (!isCleanHumanLabel(chosenLabel)) {
      const opId = directOpRef.current;
      const controller = new AbortController();
      directControllerRef.current = controller;
      reverseGeocode(coords[0], coords[1], getApiOpts({ signal: controller.signal }))
        .then(place => {
          if (!mountedRef.current || opId !== directOpRef.current || controller.signal.aborted) return;
          if (place?.fullLabel && place.source !== 'coords') {
            const refined = place.fullLabel.trim().slice(0, 100);
            pinnedBaselineRef.current = refined;
            lastPinnedLabelRef.current = refined;
            onChangeRef.current?.(refined, coords, { pinned: true });
          }
        })
        .catch(() => { /* keep pinned coordinates label */ });
    }
  }, [cancelDirectOp, commitPin, getApiOpts]);

  const handlePickerClose = useCallback(() => {
    setPickerOpen(false);
  }, []);

  async function handleFindInGoogleMaps() {
    hapticImpactLight();
    try {
      const searchText = query;
      const url = buildGoogleMapsSearchUrl(searchText);
      const res = await openGoogleMapsUrl({ url, destLabel: searchText });
      if (!res?.ok) {
        Alert.alert(t('google_maps_short'), t('maps_open_failed'));
      }
    } catch {
      Alert.alert(t('google_maps_short'), t('maps_open_failed'));
    }
  }

  const showDropdown = open && (searching || items.length > 0 || searchError);
  const fieldTag = label ? `${label} · ` : '';

  return (
    <View style={s.placeFieldWrap}>
      {/* Allow up to 2048 chars on paste so full desktop Google Maps URLs stay
          intact for parseDirectLocationInput; non-URL text is capped to 100 chars. */}
      <Field
        label={label}
        value={textValue}
        placeholder={placeholder || t('place_search_placeholder')}
        maxLength={2048}
        autoCorrect={false}
        onFocus={handleFocus}
        onChangeText={handleChangeText}
      />

      <View style={s.underInput}>
        {resolvingLink && (
          <View accessibilityLiveRegion="polite" style={s.inlineBannerInfo}>
            <ActivityIndicator size="small" color={COLORS.primaryDeep} />
            <Text style={s.inlineBannerText}>{t('resolving_maps_link')}</Text>
          </View>
        )}

        {linkError && (
          <View accessibilityRole="alert" style={s.inlineBannerError}>
            <Ionicons accessible={false} name="alert-circle-outline" size={18} color={COLORS.red} />
            <Text style={s.inlineBannerErrorText}>{t('invalid_maps_link')}</Text>
          </View>
        )}

        {showDropdown && (
          <View style={s.dropdownCard}>
            {searching ? (
              <View accessibilityLiveRegion="polite" style={s.statusRow}>
                <ActivityIndicator size="small" color={COLORS.primaryDeep} />
                <Text style={s.statusText}>{t('searching_places')}</Text>
              </View>
            ) : items.length > 0 ? (
              items.map((place, idx) => (
                <PlaceSuggestionRow
                  key={placeKeyExtractor(place, idx)}
                  place={place}
                  showDivider={idx > 0}
                  iconSize={21}
                  onSelect={handleSelectSuggestion}
                />
              ))
            ) : (
              <View style={s.statusRow}>
                <Ionicons accessible={false} name="alert-circle-outline" size={18} color={COLORS.muted} />
                <Text style={s.statusText}>{t('place_missing')}</Text>
              </View>
            )}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${fieldTag}${t('close_suggestions')}`}
              onPress={() => setOpen(false)}
              style={({ pressed }) => [s.closeSuggestionsBtn, pressed && s.pressed]}
            >
              <Ionicons accessible={false} name="chevron-up" size={18} color={COLORS.muted} />
              <Text style={s.closeSuggestionsText}>{t('close_suggestions')}</Text>
            </Pressable>
          </View>
        )}

        {pinned ? (
          <View style={s.pinStatusSection}>
            <View style={s.pinnedPill}>
              <Ionicons accessible={false} name="checkmark-circle" size={18} color={COLORS.green} />
              <View style={s.pinnedPillText}>
                <Text style={s.pinnedTitle}>{t('pinned_location')}</Text>
                <Text style={s.pinnedCoords}>{formatDisplayCoords(point)}</Text>
              </View>
            </View>
            <View style={s.chipRow}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${fieldTag}${t('adjust_pin')}`}
                onPress={handleOpenPicker}
                style={({ pressed }) => [s.actionChip, pressed && s.pressed]}
              >
                <Ionicons accessible={false} name="location-outline" size={18} color={COLORS.primaryDeep} />
                <Text style={s.actionChipText}>{t('adjust_pin')}</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${fieldTag}${t('clear_pin')}`}
                onPress={handleClearPin}
                style={({ pressed }) => [s.actionChipMuted, pressed && s.pressed]}
              >
                <Ionicons accessible={false} name="close-circle-outline" size={18} color={COLORS.muted} />
                <Text style={s.actionChipMutedText}>{t('clear_pin')}</Text>
              </Pressable>
            </View>
          </View>
        ) : (
          <View style={s.chipRow}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${fieldTag}${t('pick_on_map')}`}
              onPress={handleOpenPicker}
              style={({ pressed }) => [s.actionChip, pressed && s.pressed]}
            >
              <Ionicons accessible={false} name="map-outline" size={18} color={COLORS.primaryDeep} />
              <Text style={s.actionChipText}>{t('pick_on_map')}</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${fieldTag}${t('find_in_google_maps')}`}
              onPress={handleFindInGoogleMaps}
              style={({ pressed }) => [s.actionChip, pressed && s.pressed]}
            >
              <Ionicons accessible={false} name="open-outline" size={18} color={COLORS.primaryDeep} />
              <Text style={s.actionChipText}>{t('find_in_google_maps')}</Text>
            </Pressable>
          </View>
        )}
      </View>

      {pickerOpen && (
        <MapPinPickerModal
          visible={pickerOpen}
          initialPoint={pinned ? point : null}
          biasPoint={biasPoint}
          initialLabel={query}
          onSelect={handlePickerSelect}
          onClose={handlePickerClose}
        />
      )}
    </View>
  );
});

export const RoutePreview = React.memo(function RoutePreview({
  pins,
  from,
  to,
  onDistance,
  onFail,
  showDirections = true,
  showDistanceCaption = true,
  dayNumber,
  collapsible = false,
  defaultExpanded = true,
}) {
  const { t } = useI18n();
  const { apiBase, authHeaders } = useAuth();
  const hasValidPins = isValidPinPair(pins);
  const pairKey = pinPairKeyOf(pins);

  const [expanded, setExpanded] = useState(() => (collapsible ? defaultExpanded : true));
  const [routeData, setRouteData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [routeFailed, setRouteFailed] = useState(false);
  const [mapViewFailed, setMapViewFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [mapRetryKey, setMapRetryKey] = useState(0);

  const apiRef = useRef({ apiBase, authHeaders });
  apiRef.current = { apiBase, authHeaders };
  const onDistanceRef = useRef(onDistance);
  onDistanceRef.current = onDistance;
  const onFailRef = useRef(onFail);
  onFailRef.current = onFail;
  const previewIframeRef = useRef(null);
  const fetchedKeyRef = useRef('');
  const lastPairKeyRef = useRef('');

  const isExpanded = collapsible ? expanded : true;
  const shouldFetch = isExpanded || Boolean(onDistance);

  const pinsSnapshot = useMemo(
    () =>
      hasValidPins
        ? [
            [Number(pins[0][0]), Number(pins[0][1])],
            [Number(pins[1][0]), Number(pins[1][1])],
          ]
        : null,
    [hasValidPins, pairKey],
  );

  // Decoupled walking route & distance calculation: never tied to WebView/tile health.
  useEffect(() => {
    if (!pairKey || !pinsSnapshot) {
      fetchedKeyRef.current = '';
      lastPairKeyRef.current = '';
      setRouteData(null);
      setLoading(false);
      setRouteFailed(false);
      setMapViewFailed(false);
      return;
    }

    if (lastPairKeyRef.current !== pairKey) {
      lastPairKeyRef.current = pairKey;
      fetchedKeyRef.current = '';
      setRouteData(null);
      setRouteFailed(false);
      setMapViewFailed(false);
    }

    if (!shouldFetch) {
      setLoading(false);
      return;
    }

    const fetchKey = `${pairKey}:${attempt}`;
    if (fetchedKeyRef.current === fetchKey) {
      return;
    }

    let stale = false;
    const controller = new AbortController();
    setRouteData(null);
    setLoading(true);
    setRouteFailed(false);
    setMapViewFailed(false);

    const { apiBase: base, authHeaders: hdrs } = apiRef.current;
    fetchWalkingRoute(pinsSnapshot[0], pinsSnapshot[1], {
      apiBase: base,
      authHeaders: hdrs,
      signal: controller.signal,
    })
      .then(result => {
        if (stale || controller.signal.aborted) return;
        fetchedKeyRef.current = fetchKey;
        if (!result || result.km == null || !Number.isFinite(Number(result.km))) {
          setLoading(false);
          setRouteFailed(true);
          onFailRef.current?.();
          return;
        }
        const line =
          Array.isArray(result.line) && result.line.length >= 2
            ? result.line
            : [pinsSnapshot[0], pinsSnapshot[1]];
        const normalized = {
          km: result.km,
          line,
          estimated: !!result.estimated,
          provider: result.provider || (result.estimated ? 'estimate' : 'route'),
        };
        setRouteData(normalized);
        setLoading(false);
        onDistanceRef.current?.(normalized.km, {
          estimated: normalized.estimated,
          provider: normalized.provider,
        });
      })
      .catch(() => {
        if (stale || controller.signal.aborted) return;
        fetchedKeyRef.current = fetchKey;
        setLoading(false);
        setRouteFailed(true);
        onFailRef.current?.();
      });

    return () => {
      stale = true;
      controller.abort();
    };
  }, [pairKey, pinsSnapshot, attempt, shouldFetch]);

  const previewHtml = useMemo(() => {
    if (!isExpanded || !pinsSnapshot || !routeData) return '';
    return buildRoutePreviewHtml(pinsSnapshot, routeData.line, routeData.estimated);
  }, [isExpanded, pinsSnapshot, routeData]);

  const previewWebViewSource = useMemo(
    () => ({ html: previewHtml, baseUrl: MAP_BASE_URL }),
    [previewHtml],
  );

  const handlePreviewShouldStartLoad = useCallback(
    req => !req?.url || req.url === MAP_BASE_URL || req.url.startsWith('about:blank'),
    [],
  );

  const handlePreviewWebViewError = useCallback(() => {
    setMapViewFailed(true);
  }, []);

  const handlePreviewRenderProcessGone = useCallback(() => {
    setMapViewFailed(true);
  }, []);

  const handlePreviewHttpError = useCallback(e => {
    const status = e?.nativeEvent?.statusCode || 0;
    const url = String(e?.nativeEvent?.url || '');
    if (status >= 400 && (url.includes('unpkg.com/leaflet') || url === MAP_BASE_URL)) {
      setMapViewFailed(true);
    }
  }, []);

  const handlePreviewWebViewMessage = useCallback(e => {
    const msg = e?.nativeEvent?.data;
    if (
      msg === 'leaflet_error' ||
      msg === '"leaflet_error"' ||
      msg === 'tiles_error' ||
      msg === '"tiles_error"' ||
      msg === 'error' ||
      msg === '"error"'
    ) {
      setMapViewFailed(true);
    }
  }, []);

  // Listen for iframe error messages on web without referencing undeclared `window`.
  useEffect(() => {
    if (Platform.OS !== 'web' || !isExpanded || !previewHtml) return;
    const win = globalThis.window;
    if (!win || typeof win.addEventListener !== 'function') return;
    const onMessage = event => {
      if (previewIframeRef.current && event.source !== previewIframeRef.current.contentWindow) return;
      const data = event?.data;
      if (
        data &&
        data.source === 'vihar-route-preview' &&
        (data.message === 'leaflet_error' || data.message === 'tiles_error')
      ) {
        setMapViewFailed(true);
      }
    };
    win.addEventListener('message', onMessage);
    return () => win.removeEventListener('message', onMessage);
  }, [isExpanded, previewHtml]);

  const directionsButton = showDirections ? (
    <GoogleMapsButton pins={pins} from={from} to={to} dayNumber={dayNumber} />
  ) : null;

  if (!hasValidPins) {
    return directionsButton;
  }

  const toggleLabel = isExpanded ? t('hide_map_preview') : t('show_map_preview');
  const dayLabel = dayNumber ? t('open_day_maps', { day: dayNumber }) : '';
  const toggleA11y = dayLabel ? `${toggleLabel} · ${dayLabel}` : toggleLabel;
  const mapTitle = dayLabel ? `${t('show_map_preview')} · ${dayLabel}` : t('show_map_preview');

  return (
    <View style={s.previewWrap}>
      {collapsible && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={toggleA11y}
          accessibilityState={{ expanded: isExpanded }}
          onPress={() => {
            hapticSelection();
            setExpanded(prev => !prev);
          }}
          style={({ pressed }) => [s.toggleBtn, pressed && s.pressed]}
        >
          <Ionicons
            accessible={false}
            name={isExpanded ? 'chevron-up-outline' : 'map-outline'}
            size={18}
            color={COLORS.primaryDeep}
          />
          <Text style={s.toggleBtnText}>{toggleLabel}</Text>
        </Pressable>
      )}

      {isExpanded && (
        <>
          {routeFailed ? (
            <SecondaryButton
              small
              icon="refresh-outline"
              title={t('retry_map')}
              onPress={() => setAttempt(n => n + 1)}
            />
          ) : loading && !routeData ? (
            <View style={s.loadingBox}>
              <ActivityIndicator color={COLORS.primaryDeep} accessibilityLabel={t('please_wait_btn')} />
              <Text style={s.loadingText}>{t('please_wait_btn')}</Text>
            </View>
          ) : routeData && mapViewFailed ? (
            <View style={s.fallbackCard}>
              <View style={s.fallbackHead}>
                <Ionicons accessible={false} name="map-outline" size={20} color={COLORS.primaryDeep} />
                <Text style={s.fallbackTitle}>{t('route_fallback_summary')}</Text>
              </View>
              <View style={s.fallbackPointRow}>
                <View style={s.startDot} />
                <Text style={s.fallbackCoords}>
                  {from ? `${from} (${formatDisplayCoords(pinsSnapshot[0])})` : formatDisplayCoords(pinsSnapshot[0])}
                </Text>
              </View>
              <View style={s.fallbackPointRow}>
                <View style={s.endDot} />
                <Text style={s.fallbackCoords}>
                  {to ? `${to} (${formatDisplayCoords(pinsSnapshot[1])})` : formatDisplayCoords(pinsSnapshot[1])}
                </Text>
              </View>
              <Text style={s.fallbackDistance}>
                {t('map_estimate')} · {routeData.km} km
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('retry_map')}
                onPress={() => {
                  setMapViewFailed(false);
                  setMapRetryKey(n => n + 1);
                }}
                style={({ pressed }) => [s.actionChip, pressed && s.pressed]}
              >
                <Ionicons accessible={false} name="refresh-outline" size={16} color={COLORS.primaryDeep} />
                <Text style={s.actionChipText}>{t('retry_map')}</Text>
              </Pressable>
            </View>
          ) : routeData ? (
            <>
              <View pointerEvents="none" style={s.mapFrame}>
                {Platform.OS === 'web' ? (
                  <iframe
                    key={`${pairKey}-${mapRetryKey}`}
                    ref={previewIframeRef}
                    srcDoc={previewHtml}
                    title={mapTitle}
                    sandbox="allow-scripts allow-same-origin"
                    style={PREVIEW_IFRAME_STYLE}
                  />
                ) : (
                  <WebView
                    key={`${pairKey}-${mapRetryKey}`}
                    originWhitelist={WEBVIEW_ORIGIN_WHITELIST}
                    javaScriptEnabled
                    domStorageEnabled
                    scrollEnabled={false}
                    source={previewWebViewSource}
                    applicationNameForUserAgent="ViharHub/1.4"
                    onShouldStartLoadWithRequest={handlePreviewShouldStartLoad}
                    onError={handlePreviewWebViewError}
                    onRenderProcessGone={handlePreviewRenderProcessGone}
                    onHttpError={handlePreviewHttpError}
                    onMessage={handlePreviewWebViewMessage}
                    style={s.flex1}
                  />
                )}
              </View>
              {showDistanceCaption && (
                <Text style={s.caption}>
                  {t('map_estimate')} · {routeData.km} km
                </Text>
              )}
            </>
          ) : null}
        </>
      )}

      {directionsButton}
    </View>
  );
});

const s = StyleSheet.create({
  flex1: { flex: 1 },
  pressed: { opacity: 0.74 },

  // Compact GoogleMapsButton pill
  compactMapsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'flex-start',
    gap: 7,
    minHeight: 44,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: COLORS.primaryDeep,
    backgroundColor: COLORS.creamLight,
    maxWidth: '100%',
  },
  compactMapsBtnDisabled: {
    borderColor: COLORS.border,
    backgroundColor: COLORS.cream,
  },
  compactMapsText: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    lineHeight: 20,
    color: COLORS.primaryDeep,
    flexShrink: 1,
  },
  compactMapsTextDisabled: {
    color: COLORS.muted,
  },

  // PlaceField layout (eliminates Field's 20px dead bottom gap)
  placeFieldWrap: {
    marginBottom: 16,
  },
  underInput: {
    marginTop: -12,
    gap: 8,
  },
  inlineBannerInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 8,
    backgroundColor: COLORS.creamLight,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  inlineBannerText: {
    flex: 1,
    fontFamily: FONTS.medium,
    fontSize: 15,
    lineHeight: 20,
    color: COLORS.ink,
  },
  inlineBannerError: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 8,
    backgroundColor: COLORS.redBg,
    borderWidth: 1,
    borderColor: COLORS.red,
  },
  inlineBannerErrorText: {
    flex: 1,
    fontFamily: FONTS.medium,
    fontSize: 15,
    lineHeight: 20,
    color: COLORS.red,
  },

  // Suggestions dropdown
  dropdownCard: {
    backgroundColor: COLORS.card,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
    overflow: 'hidden',
  },
  suggestionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 56,
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: COLORS.card,
  },
  suggestionDivider: {
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  suggestionPressed: {
    backgroundColor: COLORS.creamLight,
  },
  suggestionIcon: {
    marginTop: 1,
  },
  suggestionTextWrap: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  suggestionTitle: {
    fontFamily: FONTS.bold,
    fontSize: 16,
    lineHeight: 22,
    color: COLORS.ink,
  },
  suggestionSub: {
    fontFamily: FONTS.regular,
    fontSize: 14,
    lineHeight: 19,
    color: COLORS.muted,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 52,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  statusText: {
    flex: 1,
    fontFamily: FONTS.regular,
    fontSize: 15,
    lineHeight: 21,
    color: COLORS.muted,
  },
  closeSuggestionsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
    gap: 6,
    minHeight: 44,
    paddingHorizontal: 12,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    backgroundColor: COLORS.creamLight,
  },
  closeSuggestionsText: {
    fontFamily: FONTS.bold,
    fontSize: 14,
    lineHeight: 19,
    color: COLORS.muted,
  },

  // Pin status & action chips
  pinStatusSection: {
    gap: 8,
  },
  pinnedPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: COLORS.greenBg,
    borderWidth: 1,
    borderColor: '#BBF7D0',
  },
  pinnedPillText: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  pinnedTitle: {
    fontFamily: FONTS.bold,
    fontSize: 14,
    lineHeight: 19,
    color: COLORS.green,
  },
  pinnedCoords: {
    fontFamily: FONTS.regular,
    fontSize: 13,
    lineHeight: 18,
    color: COLORS.muted,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  actionChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 44,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: COLORS.creamLight,
    borderWidth: 1,
    borderColor: COLORS.border,
    maxWidth: '100%',
  },
  actionChipText: {
    fontFamily: FONTS.bold,
    fontSize: 14,
    lineHeight: 19,
    color: COLORS.primaryDeep,
    flexShrink: 1,
  },
  actionChipMuted: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 44,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    maxWidth: '100%',
  },
  actionChipMutedText: {
    fontFamily: FONTS.bold,
    fontSize: 14,
    lineHeight: 19,
    color: COLORS.muted,
    flexShrink: 1,
  },

  // MapPinPickerModal
  modalRoot: {
    flex: 1,
    backgroundColor: COLORS.creamLight,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: COLORS.cream,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  modalTitle: {
    flex: 1,
    fontFamily: FONTS.display,
    fontSize: 22,
    lineHeight: 28,
    color: COLORS.ink,
  },
  modalCloseBtn: {
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 8,
  },
  modalSearchArea: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: COLORS.creamLight,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  modalSearchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 48,
    paddingHorizontal: 12,
    backgroundColor: COLORS.card,
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: '#c7c7c7',
  },
  modalSearchInput: {
    flex: 1,
    minHeight: 44,
    fontFamily: FONTS.regular,
    fontSize: 16,
    lineHeight: 22,
    color: COLORS.ink,
    paddingVertical: 8,
  },
  modalClearBtn: {
    minWidth: 32,
    minHeight: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalLinkBanner: {
    marginTop: 8,
  },
  modalMapArea: {
    flex: 1,
    minHeight: 140,
    position: 'relative',
    backgroundColor: COLORS.creamDeep,
  },
  modalMapFallback: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 10,
    backgroundColor: COLORS.creamLight,
  },
  modalSuggestionsOverlay: {
    position: 'absolute',
    top: 8,
    left: 12,
    right: 12,
    bottom: 8,
    zIndex: 20,
  },
  modalSuggestionsCard: {
    maxHeight: '100%',
    backgroundColor: COLORS.card,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
    overflow: 'hidden',
    elevation: 6,
  },
  modalSuggestionsList: {
    maxHeight: 230,
    flexShrink: 1,
  },
  modalFooter: {
    backgroundColor: COLORS.card,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 14,
    gap: 10,
  },
  modalHint: {
    fontFamily: FONTS.regular,
    fontSize: 14,
    lineHeight: 19,
    color: COLORS.muted,
  },
  modalSelectedCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    padding: 12,
    borderRadius: 10,
    backgroundColor: COLORS.creamLight,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  modalPinIcon: {
    marginTop: 2,
  },
  modalSelectedText: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  inlineLoading: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  modalPlaceLoading: {
    fontFamily: FONTS.medium,
    fontSize: 15,
    lineHeight: 20,
    color: COLORS.muted,
  },
  modalPlaceTitle: {
    fontFamily: FONTS.bold,
    fontSize: 16,
    lineHeight: 22,
    color: COLORS.ink,
  },
  modalPlaceSub: {
    fontFamily: FONTS.regular,
    fontSize: 14,
    lineHeight: 19,
    color: COLORS.muted,
  },
  modalCoords: {
    fontFamily: FONTS.regular,
    fontSize: 13,
    lineHeight: 18,
    color: COLORS.faint,
    marginTop: 2,
  },
  modalActions: {
    flexDirection: 'row',
    gap: 8,
  },
  modalPrimaryBtn: {
    flex: 1,
  },

  // RoutePreview
  previewWrap: {
    marginTop: 8,
    gap: 8,
  },
  toggleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    minHeight: 44,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: COLORS.creamLight,
    borderWidth: 1,
    borderColor: COLORS.border,
    maxWidth: '100%',
  },
  toggleBtnText: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    lineHeight: 20,
    color: COLORS.primaryDeep,
    flexShrink: 1,
  },
  mapFrame: {
    width: '100%',
    height: 220,
    borderRadius: 12,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.creamDeep,
  },
  loadingBox: {
    width: '100%',
    minHeight: 96,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.creamLight,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    padding: 16,
  },
  loadingText: {
    fontFamily: FONTS.regular,
    fontSize: 15,
    lineHeight: 20,
    color: COLORS.muted,
  },
  caption: {
    fontFamily: FONTS.regular,
    fontSize: 15,
    lineHeight: 21,
    color: COLORS.muted,
  },
  fallbackCard: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.creamLight,
    padding: 14,
    gap: 8,
  },
  fallbackHead: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  fallbackTitle: {
    flex: 1,
    fontFamily: FONTS.bold,
    fontSize: 15,
    lineHeight: 21,
    color: COLORS.ink,
  },
  fallbackPointRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  startDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: COLORS.ink,
  },
  endDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: COLORS.primaryDeep,
  },
  fallbackCoords: {
    flex: 1,
    fontFamily: FONTS.regular,
    fontSize: 14,
    lineHeight: 19,
    color: COLORS.muted,
  },
  fallbackDistance: {
    fontFamily: FONTS.medium,
    fontSize: 15,
    lineHeight: 21,
    color: COLORS.ink,
  },
});
