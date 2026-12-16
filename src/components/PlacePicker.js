import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { WebView } from 'react-native-webview';
import { COLORS, FONTS } from '../theme';
import { searchPlaces } from '../services/mapServices';

const MAP_HTML = `<!doctype html>
<html>
<head>
  <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1">
  <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css">
  <style>html,body,#map{height:100%;width:100%;margin:0}body{overflow:hidden}</style>
</head>
<body>
  <div id="map"></div>
  <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
  <script>
    const map = L.map('map', { zoomControl: true }).setView([19.7515, 75.7139], 6);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>'
    }).addTo(map);
    let marker = null;
    window.setMarker = (latitude, longitude) => {
      if (marker) map.removeLayer(marker);
      if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return;
      marker = L.marker([latitude, longitude]).addTo(map);
      map.setView([latitude, longitude], 14);
    };
    map.on('click', (event) => {
      window.ReactNativeWebView.postMessage(JSON.stringify({
        type: 'pin',
        latitude: event.latlng.lat,
        longitude: event.latlng.lng
      }));
    });
    window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'ready' }));
  </script>
</body>
</html>`;

function isWithinIndia(latitude, longitude) {
  return latitude >= 6 && latitude <= 37.5 && longitude >= 68 && longitude <= 98;
}

export function PlacePicker({
  label,
  value,
  onChangeText,
  selectedPlace,
  onSelectPlace,
  placeholder,
}) {
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState('');
  const [mapLoaded, setMapLoaded] = useState(false);
  const [mapError, setMapError] = useState(false);
  const mapRef = useRef(null);

  useEffect(() => {
    if (!mapLoaded) return;
    const latitude = Number.isFinite(selectedPlace?.latitude) ? selectedPlace.latitude : null;
    const longitude = Number.isFinite(selectedPlace?.longitude) ? selectedPlace.longitude : null;
    mapRef.current?.injectJavaScript(
      `window.setMarker(${JSON.stringify(latitude)}, ${JSON.stringify(longitude)}); true;`
    );
  }, [mapLoaded, selectedPlace]);

  const search = async () => {
    if (!value.trim()) {
      setError('Enter a place name to search.');
      setResults([]);
      return;
    }

    setSearching(true);
    setError('');
    setResults([]);
    try {
      const places = await searchPlaces(value);
      setResults(places);
      if (places.length === 0) setError('No places found. Try a landmark or pin the map.');
    } catch (requestError) {
      setError(requestError.message || 'Place search failed. Try again or pin the map.');
    } finally {
      setSearching(false);
    }
  };

  const selectPlace = (place) => {
    onChangeText(place.name);
    onSelectPlace(place);
    setResults([]);
    setError('');
  };

  const pinPlace = ({ latitude, longitude }) => {
    if (!isWithinIndia(latitude, longitude)) {
      setError('Choose a place within India.');
      return;
    }
    const name = `Pinned place (${latitude.toFixed(5)}, ${longitude.toFixed(5)})`;
    selectPlace({ name, latitude, longitude });
  };

  const onMapMessage = (event) => {
    try {
      const message = JSON.parse(event.nativeEvent.data);
      if (message.type === 'ready') {
        setMapLoaded(true);
      } else if (
        message.type === 'pin' &&
        Number.isFinite(message.latitude) &&
        Number.isFinite(message.longitude)
      ) {
        pinPlace(message);
      }
    } catch {
      setMapError(true);
    }
  };

  return (
    <View style={styles.container}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.searchRow}>
        <TextInput
          accessibilityLabel={label}
          autoCorrect={false}
          onChangeText={(text) => {
            onChangeText(text);
            onSelectPlace(null);
            setResults([]);
            setError('');
          }}
          onSubmitEditing={search}
          placeholder={placeholder}
          placeholderTextColor={COLORS.faint}
          returnKeyType="search"
          style={styles.input}
          value={value}
        />
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={`Search ${label}`}
          disabled={searching}
          onPress={search}
          style={styles.searchButton}
        >
          {searching
            ? <ActivityIndicator size="small" color="#FFFFFF" />
            : <Text style={styles.searchButtonText}>Search</Text>}
        </TouchableOpacity>
      </View>

      {results.length > 0 && (
        <View style={styles.results}>
          {results.map((place) => (
            <TouchableOpacity
              accessibilityRole="button"
              key={place.id}
              onPress={() => selectPlace(place)}
              style={styles.result}
            >
              <Text numberOfLines={2} style={styles.resultText}>{place.name}</Text>
            </TouchableOpacity>
          ))}
        </View>
      )}
      {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}

      <View style={styles.mapFrame}>
        <WebView
          accessibilityLabel={`${label} map. Tap the map to pin a place.`}
          allowFileAccess={false}
          javaScriptEnabled
          onError={() => setMapError(true)}
          onMessage={onMapMessage}
          originWhitelist={['*']}
          ref={mapRef}
          setSupportMultipleWindows={false}
          source={{ html: MAP_HTML }}
          style={styles.map}
        />
        {mapError && (
          <View pointerEvents="none" style={styles.mapError}>
            <Text style={styles.mapErrorText}>Map tiles could not load. Search for a place or try again with an internet connection.</Text>
          </View>
        )}
      </View>
      <Text style={styles.attribution}>Tap the map to drop a pin · © OpenStreetMap contributors</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { marginBottom: 18 },
  label: {
    fontFamily: FONTS.bold,
    fontSize: 11,
    lineHeight: 14,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    color: COLORS.charcoal,
    marginBottom: 8,
  },
  searchRow: { flexDirection: 'row', alignItems: 'stretch' },
  input: {
    flex: 1,
    minWidth: 0,
    minHeight: 48,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: '#c7c7c7',
    borderTopLeftRadius: 8,
    borderBottomLeftRadius: 8,
    paddingHorizontal: 12,
    fontFamily: FONTS.regular,
    fontSize: 14,
    color: COLORS.ink,
  },
  searchButton: {
    minWidth: 78,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.ink,
    borderTopRightRadius: 8,
    borderBottomRightRadius: 8,
    paddingHorizontal: 12,
  },
  searchButtonText: { color: '#FFFFFF', fontFamily: FONTS.bold, fontSize: 13 },
  results: {
    marginTop: 6,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 8,
    backgroundColor: COLORS.card,
    overflow: 'hidden',
  },
  result: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 12, paddingVertical: 8 },
  resultText: { color: COLORS.ink, fontFamily: FONTS.regular, fontSize: 13, lineHeight: 18 },
  error: { color: '#991B1B', fontFamily: FONTS.medium, fontSize: 12, lineHeight: 17, marginTop: 7 },
  mapFrame: {
    height: 190,
    marginTop: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: COLORS.border,
    overflow: 'hidden',
  },
  map: { flex: 1, backgroundColor: COLORS.cream },
  mapError: { ...StyleSheet.absoluteFillObject, justifyContent: 'center', alignItems: 'center', padding: 18, backgroundColor: COLORS.cream },
  mapErrorText: { color: COLORS.steel, fontFamily: FONTS.medium, textAlign: 'center', fontSize: 12, lineHeight: 17 },
  attribution: { marginTop: 5, color: COLORS.steel, fontFamily: FONTS.regular, fontSize: 10, lineHeight: 14 },
});
