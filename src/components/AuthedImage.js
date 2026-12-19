import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Image, StyleSheet, View } from 'react-native';
import { COLORS } from '../theme';

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

// Small base64 encoder over raw bytes. Hermes has no btoa/FileReader guarantee,
// and this keeps the download path free of extra native modules.
function toBase64(bytes) {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i];
    const b = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const c = i + 2 < bytes.length ? bytes[i + 2] : 0;
    out += ALPHABET[a >> 2];
    out += ALPHABET[((a & 3) << 4) | (b >> 4)];
    out += i + 1 < bytes.length ? ALPHABET[((b & 15) << 2) | (c >> 6)] : '=';
    out += i + 2 < bytes.length ? ALPHABET[c & 63] : '=';
  }
  return out;
}

export async function fetchAuthedDataUrl(source, signal) {
  const url = source?.uri;
  if (!url) return null;
  const token = source?.headers?.Authorization;
  const response = await fetch(url, {
    headers: token ? { Authorization: token } : {},
    signal,
  });
  if (!response.ok) throw new Error('photo ' + response.status);
  const buffer = await response.arrayBuffer();
  const type = response.headers.get('content-type') || 'image/jpeg';
  return 'data:' + type + ';base64,' + toBase64(new Uint8Array(buffer));
}

// Photos live behind the API's session check, so they cannot be a plain URL.
// React Native's Image headers support is unreliable on Android, so fetch the
// bytes with the token and hand the renderer a data URL instead.
export function AuthedImage({ source, style, accessibilityLabel }) {
  const [uri, setUri] = useState(null);
  const [failed, setFailed] = useState(false);
  const url = source?.uri;
  const token = source?.headers?.Authorization;

  useEffect(() => {
    let alive = true;
    setUri(null);
    setFailed(false);
    if (!url) return () => { alive = false; };
    (async () => {
      try {
        const dataUrl = await fetchAuthedDataUrl({ uri: url, headers: token ? { Authorization: token } : {} });
        if (alive) setUri(dataUrl);
      } catch {
        if (alive) setFailed(true);
      }
    })();
    return () => { alive = false; };
  }, [url, token]);

  if (failed) {
    return <View style={[styles.fallback, style]} accessibilityLabel={accessibilityLabel} />;
  }
  if (!uri) {
    return (
      <View style={[styles.fallback, style, styles.loading]}>
        <ActivityIndicator color={COLORS.primaryDeep} />
      </View>
    );
  }
  return <Image source={{ uri }} style={style} resizeMode="cover" accessibilityLabel={accessibilityLabel} />;
}

const styles = StyleSheet.create({
  fallback: { backgroundColor: COLORS.creamDeep, borderRadius: 12 },
  loading: { alignItems: 'center', justifyContent: 'center' },
});