import Text from './AppText';
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Keyboard, Linking, Pressable, StyleSheet, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { COLORS } from '../theme';
import { useApp } from '../store/AppContext';
import { Field, SecondaryButton } from './ui';

// Public services by default. The env overrides exist so an emulator or CI
// machine without internet can point at a local stub (see backend/dev-map-stub.mjs).
const PHOTON_API = process.env.EXPO_PUBLIC_PHOTON_API || 'https://photon.komoot.io/api/';
const ROUTING_API = process.env.EXPO_PUBLIC_ROUTING_API || 'https://routing.openstreetmap.de/routed-foot/route/v1/driving/';

const html = `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" integrity="sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY=" crossorigin="">
<style>body{margin:0}#map{height:100vh}</style><div id="map"></div>
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js" integrity="sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=" crossorigin=""></script>
<script>
const send = x => window.ReactNativeWebView.postMessage(JSON.stringify(x));
if (!window.L) send('error');
const map = L.map('map',{zoomControl:false,dragging:false,touchZoom:false,doubleClickZoom:false,scrollWheelZoom:false,keyboard:false}).setView([20.59,78.96],5);
L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© OpenStreetMap contributors'}).addTo(map);
const layer = L.layerGroup().addTo(map);
window.draw = (pins,line) => {
  layer.clearLayers();
  if(line) {
    const path = L.polyline(line,{color:'#cc3a05',weight:5}).addTo(layer);
    map.fitBounds(path.getBounds(),{padding:[26,26]});
  }
  pins.forEach((p,i)=>L.circleMarker(p,{radius:9,color:'white',fillColor:i?'#cc3a05':'#181818',fillOpacity:1}).addTo(layer));
  if(pins.length===1 && map.getZoom()<12) map.setView(pins[0],14);
};
send('ready');
</script>`;

export function PlaceField({ label, value, onChange }) {
  const { t } = useApp();
  const [focused, focus] = useState(false);
  const [items, setItems] = useState([]);
  const [error, setError] = useState(false);
  const query = value.trim();
  useEffect(() => {
    setItems([]);
    setError(false);
    if (!focused || query.length < 2) return;
    const controller = new AbortController();
    let stale = false;
    const timeout = setTimeout(() => controller.abort(), 12000);
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(PHOTON_API + '?limit=8&lat=19&lon=74&q=' + encodeURIComponent(query), { signal: controller.signal });
        if (!response.ok) throw Error();
        const { features } = await response.json();
        const places = features.map(({ properties: p, geometry }) => {
          const [lng, lat] = geometry.coordinates;
          const title = [...new Set([p.name, p.street, p.locality, p.city, p.district, p.state, p.country].filter(Boolean))].join(', ');
          return { title, point: [lat, lng], india: p.countrycode === 'IN' };
        }).filter(p => p.title && p.point.every(Number.isFinite))
          .sort((a,b) => Number(b.india) - Number(a.india)).slice(0,5);
        if (!stale) {
          setItems(places);
          setError(!places.length);
        }
      } catch { if (!stale) setError(true); }
      finally { clearTimeout(timeout); }
    }, 450);
    return () => { stale = true; clearTimeout(timer); clearTimeout(timeout); controller.abort(); };
  }, [query, focused]);
  return <View>
    <Field label={label} maxLength={100} value={value} autoCorrect={false} onFocus={() => focus(true)}
      onBlur={() => focus(false)} onChangeText={text => onChange(text, null)} />
    {focused && items.map(({ title, point }, i) => (
      <Pressable key={i} accessibilityRole="button" style={s.option} onPress={() => {
        focus(false);
        Keyboard.dismiss();
        onChange(title.slice(0,100), point);
      }}><Text style={s.text}>{title}</Text></Pressable>
    ))}
    {focused && error && <Text style={s.text}>{t('place_missing')}</Text>}
  </View>;
}

let nextRequest = 0;
// Only reserve a request slot once the timer fires. Unmounted days leave no backlog.
function scheduleRoute(run) {
  let timer;
  function start() {
    const wait = nextRequest - Date.now();
    if (wait > 0) { timer = setTimeout(start, wait); return; }
    nextRequest = Date.now() + 1100;
    run();
  }
  start();
  return () => clearTimeout(timer);
}
const cache = new Map();
export function RoutePreview({ pins, onDistance, onFail, from, to }) {
  const { t } = useApp();
  const [attempt, retry] = useState(0);
  const valid = Array.isArray(pins) && pins.length === 2 && pins.every(p =>
    Array.isArray(p) && p.length === 2 && p.every(Number.isFinite) && Math.abs(p[0]) <= 90 && Math.abs(p[1]) <= 180);
  const key = valid ? JSON.stringify(pins) : null;
  if (!key) {
    if (!from || !to) return null;
    return <SecondaryButton icon="map-outline" title={t('open_route')} onPress={() =>
      Linking.openURL('https://www.google.com/maps/dir/?api=1&travelmode=walking&origin=' +
        encodeURIComponent(from) + '&destination=' + encodeURIComponent(to))} />;
  }
  return <MapLine key={key + attempt} pairKey={key} onDistance={onDistance} onFail={onFail}
    retry={() => retry(n => n + 1)} />;
}

function MapLine({ pairKey, onDistance, onFail, retry }) {
  const { t } = useApp();
  const [result, setResult] = useState(null);
  const [failed, fail] = useState(false);
  const callback = useRef(onDistance);
  callback.current = onDistance;
  const failure = useRef(onFail);
  failure.current = onFail;
  // Shared by the fetch, the WebView and the tile errors; lives at component
  // scope so the JSX handlers can call it too.
  function markFailed() { fail(true); failure.current?.(); }
  useEffect(() => {
    let stale = false;
    const controller = new AbortController();
    function show(data) {
      if (stale) return;
      setResult(data);
      callback.current?.(data.km);
    }
    if (cache.has(pairKey)) { show(cache.get(pairKey)); return; }
    const cancel = scheduleRoute(async () => {
      const timeout = setTimeout(() => controller.abort(), 15000);
      try {
        const pair = JSON.parse(pairKey).map(([lat,lng]) => lng + ',' + lat).join(';');
        const response = await fetch(ROUTING_API + pair + '?overview=simplified&geometries=geojson', {
          headers: { 'User-Agent': 'ViharHub/1.1 (Jain Vihar Seva)' }, signal: controller.signal,
        });
        const data = await response.json();
        const route = data.routes?.[0];
        if (!response.ok || !(route?.distance >= 5) || data.waypoints.some(p => p.distance > 100)) throw Error();
        const line = route.geometry.coordinates.map(([x,y]) => [Number(y),Number(x)]);
        const value = { km: (route.distance / 1000).toFixed(2), line };
        if (cache.size >= 50) cache.delete(cache.keys().next().value);
        cache.set(pairKey, value);
        show(value);
      } catch { if (!stale) markFailed(); }
      finally { clearTimeout(timeout); }
    });
    return () => { stale = true; cancel(); controller.abort(); };
  }, [pairKey]);
  if (failed) return <SecondaryButton title={t('retry_map')} onPress={retry} />;
  if (!result) return <ActivityIndicator accessibilityLabel={t('please_wait_btn')} />;
  return <View style={{ marginTop: 10 }}>
    <View style={{ width: '100%', aspectRatio: 1, borderRadius: 16, overflow: 'hidden' }}>
      <WebView originWhitelist={['*']} source={{ html }} scrollEnabled={false}
        applicationNameForUserAgent="ViharHub/1.1"
        injectedJavaScript={`if(window.draw)window.draw(${pairKey},${JSON.stringify(result.line)});true;`}
        onError={markFailed} onMessage={e => { if (e.nativeEvent.data === '"error"') markFailed(); }} />
    </View>
    <Text style={s.text}>{t('map_estimate')} · {result.km} km</Text>
  </View>;
}
const s = StyleSheet.create({
  option: { minHeight: 56, padding: 12, justifyContent: 'center', borderBottomWidth: 1, borderColor: COLORS.border },
  text: { fontSize: 16, color: COLORS.ink },
});
