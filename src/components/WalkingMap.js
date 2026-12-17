import Text from './AppText';
import React, { useEffect, useRef, useState } from 'react';
import { Linking, Modal, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';
import { COLORS, FONTS } from '../theme';
import { useApp } from '../store/AppContext';
import { PrimaryButton, SecondaryButton } from './ui';

const html = `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" integrity="sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY=" crossorigin="">
<style>body{margin:0}#map{height:100vh}</style><div id="map"></div>
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js" integrity="sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=" crossorigin=""></script>
<script>
const send = x => window.ReactNativeWebView.postMessage(JSON.stringify(x));
if (!window.L) send('error');
const map = L.map('map',{attributionControl:false}).setView([20.59,78.96],5);
L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19}).addTo(map);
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
map.on('click',e=>send([e.latlng.lat,e.latlng.wrap().lng]));
send('ready');
</script>`;

let nextRequest = 0;
export default function WalkingMap({ start, onClose, onSave }) {
  const { t } = useApp();
  const view = useRef(null);
  const [ready, setReady] = useState(false);
  const [pins, setPins] = useState(start ? [start] : []);
  const [result, setResult] = useState(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (ready) view.current?.injectJavaScript(`window.draw(${JSON.stringify(pins)},${JSON.stringify(result?.line || null)});true;`);
  }, [pins, result, ready]);
  useEffect(() => {
    if (pins.length !== 2) return;
    const controller = new AbortController();
    const delay = Math.max(0, nextRequest - Date.now());
    const timer = setTimeout(async () => {
      nextRequest = Date.now() + 1100;
      const timeout = setTimeout(() => controller.abort(), 15000);
      try {
        const pair = pins.map(([lat, lng]) => lng + ',' + lat).join(';');
        const response = await fetch('https://routing.openstreetmap.de/routed-foot/route/v1/driving/' + pair + '?overview=simplified&geometries=geojson', {
          headers: { 'User-Agent': 'ViharHub/1.1 (Jain Vihar Seva)' }, signal: controller.signal,
        });
        const data = await response.json();
        const route = data.routes?.[0];
        if (!response.ok || !(route?.distance >= 5) || data.waypoints.some(p => p.distance > 100)) throw Error();
        const line = route.geometry.coordinates.map(([x,y]) => [y,x]);
        if (!controller.signal.aborted) setResult({ km: (route.distance / 1000).toFixed(2), line });
      } catch {
        if (!cancelled) setFailed(true);
      } finally { clearTimeout(timeout); }
    }, delay);
    let cancelled = false;
    return () => { cancelled = true; clearTimeout(timer); controller.abort(); };
  }, [pins]);
  return (
    <Modal animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={s.page}>
        <View style={s.bar}>
          <Pressable accessibilityRole="button" onPress={onClose} hitSlop={10}><Text style={s.link}>{t('back')}</Text></Pressable>
          <Text style={s.title}>{failed ? t('map_error') : result ? t('map_estimate') + ' · ' + result.km + ' km' : t(['map_start','map_end','please_wait_btn'][pins.length])}</Text>
        </View>
        <WebView ref={view} source={{ html }} originWhitelist={['*']} applicationNameForUserAgent="ViharHub/1.1"
          onError={() => setFailed(true)}
          onMessage={({ nativeEvent }) => {
            const value = JSON.parse(nativeEvent.data);
            if (value === 'ready') setReady(true);
            else if (value === 'error') setFailed(true);
            else if (Array.isArray(value) && value.length === 2 && value.every(Number.isFinite))
              setPins(old => old.length < 2 ? [...old, value] : old);
          }} />
        <View style={s.footer}>
          <Text style={s.note}>{t('map_privacy')}</Text>
          <View style={s.bar}>
            <Text accessibilityRole="link" onPress={() => Linking.openURL('https://www.openstreetmap.org/copyright')}>© OpenStreetMap contributors</Text>
            <Text accessibilityRole="link" onPress={() => Linking.openURL('https://www.openstreetmap.org/fixthemap')}>Fix the map</Text>
          </View>
          <View style={s.bar}>
            <SecondaryButton title={t('map_reset')} onPress={() => { setFailed(false); setResult(null); setPins(start ? [start] : []); }} />
            <PrimaryButton style={{ flex: 1 }} title={t('map_use')} disabled={!result} onPress={() => onSave({ km: result.km, pins })} />
          </View>
        </View>
      </SafeAreaView>
    </Modal>
  );
}
const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: COLORS.creamLight },
  bar: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 12, justifyContent: 'space-between', padding: 12 },
  title: { flex: 1, fontFamily: FONTS.medium, fontSize: 17, color: COLORS.ink },
  link: { color: COLORS.primaryDeep, fontFamily: FONTS.bold, paddingVertical: 10 },
  footer: { paddingTop: 8 },
  note: { paddingHorizontal: 12, color: COLORS.muted, fontFamily: FONTS.regular },
});
