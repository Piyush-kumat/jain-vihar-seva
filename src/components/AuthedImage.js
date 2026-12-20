import React, { useCallback, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { useReducedMotion } from 'react-native-reanimated';
import * as FileSystem from 'expo-file-system/legacy';
import { COLORS } from '../theme';

const MAX_CACHE_ENTRIES = 12;
const dataUrlCache = new Map();
const inFlightDownloads = new Map();

function makeAbortError() {
  const err = new Error('Aborted');
  err.name = 'AbortError';
  return err;
}

function hashString(input) {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < input.length; i += 1) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0');
}

function getCached(key) {
  if (!dataUrlCache.has(key)) return null;
  const value = dataUrlCache.get(key);
  // Refresh LRU recency.
  dataUrlCache.delete(key);
  dataUrlCache.set(key, value);
  return value;
}

function setCached(key, value) {
  if (dataUrlCache.has(key)) dataUrlCache.delete(key);
  else if (dataUrlCache.size >= MAX_CACHE_ENTRIES) {
    const oldest = dataUrlCache.keys().next().value;
    if (oldest !== undefined) dataUrlCache.delete(oldest);
  }
  dataUrlCache.set(key, value);
}

function withAbort(promise, signal) {
  if (!signal) return promise;
  if (signal.aborted) return Promise.reject(makeAbortError());
  return new Promise((resolve, reject) => {
    const onAbort = () => reject(makeAbortError());
    signal.addEventListener?.('abort', onAbort, { once: true });
    promise.then(
      (value) => {
        signal.removeEventListener?.('abort', onAbort);
        resolve(value);
      },
      (err) => {
        signal.removeEventListener?.('abort', onAbort);
        reject(err);
      },
    );
  });
}

function cleanMime(raw) {
  if (!raw || typeof raw !== 'string') return 'image/jpeg';
  const base = raw.split(';')[0].trim().toLowerCase();
  return base.startsWith('image/') ? base : 'image/jpeg';
}

async function downloadToDataUrl(url, token) {
  const headers = token ? { Authorization: token } : {};
  const cacheRoot = FileSystem.cacheDirectory || FileSystem.documentDirectory;

  if (cacheRoot) {
    const target = cacheRoot + 'authed-img-' + hashString(url) + '.bin';
    const result = await FileSystem.downloadAsync(url, target, { headers, cache: true });
    if (!result?.uri || (typeof result.status === 'number' && (result.status < 200 || result.status >= 300))) {
      FileSystem.deleteAsync(target, { idempotent: true }).catch(() => {});
      throw new Error('photo ' + (result?.status || 'failed'));
    }
    const rawMime =
      result.headers?.['content-type'] ||
      result.headers?.['Content-Type'] ||
      result.mimeType;
    const mime = cleanMime(rawMime);
    const base64 = await FileSystem.readAsStringAsync(result.uri, {
      encoding: FileSystem.EncodingType.Base64,
    });
    return 'data:' + mime + ';base64,' + base64;
  }

  // Web fallback when native FileSystem cacheDirectory is unavailable.
  const response = await fetch(url, { headers });
  if (!response.ok) throw new Error('photo ' + response.status);
  const blob = await response.blob();
  const Reader = globalThis.FileReader;
  if (!Reader) throw new Error('photo reader unavailable');
  return new Promise((resolve, reject) => {
    const reader = new Reader();
    reader.onloadend = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('photo decode failed'));
    };
    reader.onerror = () => reject(new Error('photo decode failed'));
    reader.readAsDataURL(blob);
  });
}

// Fetch an authenticated photo as a base64 data URL (used by Poster.js canvas
// export). Uses native FileSystem download + native Base64 read with in-flight
// promise deduplication, bounded LRU memory cache, and AbortSignal support.
export async function fetchAuthedDataUrl(source, signal) {
  const url = source?.uri;
  if (!url) return null;
  if (signal?.aborted) throw makeAbortError();

  const cached = getCached(url);
  if (cached) return cached;

  const token = source?.headers?.Authorization || '';
  const flightKey = url + '\0' + token;
  let pending = inFlightDownloads.get(flightKey);
  if (!pending) {
    pending = downloadToDataUrl(url, token)
      .then((dataUrl) => {
        setCached(url, dataUrl);
        return dataUrl;
      })
      .finally(() => {
        if (inFlightDownloads.get(flightKey) === pending) {
          inFlightDownloads.delete(flightKey);
        }
      });
    inFlightDownloads.set(flightKey, pending);
  }
  return withAbort(pending, signal);
}

// Photos live behind the API's session check. expo-image sends Authorization
// headers reliably on both iOS and Android and manages memory + disk caching.
export const AuthedImage = React.memo(function AuthedImage({
  source,
  style,
  contentFit = 'cover',
  accessibilityLabel,
}) {
  const reduced = useReducedMotion();
  const url = source?.uri || '';
  const token = source?.headers?.Authorization || '';
  const [failedUrl, setFailedUrl] = useState(null);

  const imageSource = useMemo(() => {
    if (!url) return null;
    return {
      uri: url,
      headers: token ? { Authorization: token } : undefined,
      cacheKey: url,
    };
  }, [url, token]);

  const handleError = useCallback(() => {
    setFailedUrl(url);
  }, [url]);

  if (!imageSource || failedUrl === url) {
    return <View style={[styles.fallback, style]} accessibilityLabel={accessibilityLabel} />;
  }

  return (
    <Image
      source={imageSource}
      style={[styles.fallback, style]}
      cachePolicy="memory-disk"
      recyclingKey={url}
      contentFit={contentFit}
      transition={reduced ? 0 : 200}
      accessibilityLabel={accessibilityLabel}
      onError={handleError}
    />
  );
});

const styles = StyleSheet.create({
  fallback: { backgroundColor: COLORS.creamDeep, borderRadius: 12 },
});
