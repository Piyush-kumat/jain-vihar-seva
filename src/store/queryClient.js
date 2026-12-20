// TanStack Query client, React Native AppState focus wiring, and
// AsyncStorage snapshot cache helpers for instant cold-start hydration.
import { AppState } from 'react-native';
import { QueryClient, focusManager } from '@tanstack/react-query';
import AsyncStorage from '@react-native-async-storage/async-storage';

const SNAPSHOT_STORAGE_KEY = 'viharhub.snapshot.cache.v1';
const CACHE_SCHEMA_VERSION = 1;
const CACHE_WRITE_THROTTLE_MS = 1500;
const MAX_CACHE_BYTES = 1_500_000;
const MAX_CACHE_AGE_MS = 1000 * 60 * 60 * 24 * 30;

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 15_000,
      gcTime: 1000 * 60 * 60 * 24,
      structuralSharing: true,
      retry: 2,
      retryDelay: (attempt) => Math.min(2000 * (2 ** attempt), 30_000),
      refetchOnReconnect: true,
    },
  },
});

export function setupQueryFocusManager() {
  if (!AppState || typeof AppState.addEventListener !== 'function') {
    return () => {};
  }
  const initialState = AppState.currentState;
  if (typeof initialState === 'string') {
    focusManager.setFocused(initialState !== 'background' && initialState !== 'inactive');
  }
  const subscription = AppState.addEventListener('change', (status) => {
    focusManager.setFocused(status === 'active');
  });
  return () => {
    if (subscription && typeof subscription.remove === 'function') {
      subscription.remove();
    }
  };
}

// Derive a non-reversible cache key from API origin + session token so the raw
// bearer token is never written to unencrypted AsyncStorage, while switching
// accounts or environments always produces a distinct key.
export function makeSnapshotCacheKey(apiBase, token) {
  if (!token) return null;
  const input = `${apiBase || ''}\0${token}`;
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + (i & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `v1:${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

let cacheOpVersion = 0;
let lastWriteAt = 0;
let writeTimer = null;
let pendingWrite = null;
let storageQueue = Promise.resolve();

function enqueueStorageOp(op) {
  const run = storageQueue.then(op, op);
  storageQueue = run.then(() => undefined, () => undefined);
  return run;
}

function flushPendingWrite() {
  if (writeTimer) {
    clearTimeout(writeTimer);
    writeTimer = null;
  }
  const job = pendingWrite;
  pendingWrite = null;
  if (!job) return Promise.resolve();

  const { version, cacheKey, payload } = job;
  lastWriteAt = Date.now();
  return enqueueStorageOp(async () => {
    if (version !== cacheOpVersion) return;
    try {
      const serialized = JSON.stringify({
        version: CACHE_SCHEMA_VERSION,
        cacheKey,
        savedAt: Date.now(),
        payload,
      });
      if (serialized.length > MAX_CACHE_BYTES) return;
      if (version !== cacheOpVersion) return;
      await AsyncStorage.setItem(SNAPSHOT_STORAGE_KEY, serialized);
    } catch {
      // Non-fatal: storage errors must never break the live UI.
    }
  });
}

export function saveCachedSnapshot(cacheKey, payload) {
  if (!cacheKey || !payload || typeof payload !== 'object') return Promise.resolve();
  const version = cacheOpVersion;
  pendingWrite = { version, cacheKey, payload };
  const elapsed = Date.now() - lastWriteAt;
  if (elapsed >= CACHE_WRITE_THROTTLE_MS && !writeTimer) {
    return flushPendingWrite();
  }
  if (!writeTimer) {
    const delay = Math.max(0, CACHE_WRITE_THROTTLE_MS - elapsed);
    writeTimer = setTimeout(() => {
      writeTimer = null;
      flushPendingWrite();
    }, delay);
  }
  return Promise.resolve();
}

export async function clearCachedSnapshot() {
  cacheOpVersion += 1;
  pendingWrite = null;
  lastWriteAt = 0;
  if (writeTimer) {
    clearTimeout(writeTimer);
    writeTimer = null;
  }
  await enqueueStorageOp(async () => {
    try {
      await AsyncStorage.removeItem(SNAPSHOT_STORAGE_KEY);
    } catch {
      try {
        await AsyncStorage.removeItem(SNAPSHOT_STORAGE_KEY);
      } catch {
        // Non-fatal if storage is unavailable.
      }
    }
  });
}

export async function loadCachedSnapshot(cacheKey) {
  if (!cacheKey) return null;
  await storageQueue;
  try {
    const raw = await AsyncStorage.getItem(SNAPSHOT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      parsed.version !== CACHE_SCHEMA_VERSION ||
      parsed.cacheKey !== cacheKey ||
      !parsed.payload ||
      typeof parsed.payload !== 'object'
    ) {
      // Different account/environment or malformed cache: wipe immediately.
      await clearCachedSnapshot();
      return null;
    }
    if (typeof parsed.savedAt === 'number' && Date.now() - parsed.savedAt > MAX_CACHE_AGE_MS) {
      await clearCachedSnapshot();
      return null;
    }
    return parsed.payload;
  } catch {
    return null;
  }
}
