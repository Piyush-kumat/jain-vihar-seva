import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import * as SecureStore from 'expo-secure-store';
import { QueryClientProvider, useQuery } from '@tanstack/react-query';
import { isLanguage, localeFor, translate, translatePlural, translateServerError } from '../i18n';
import { buildViharShareUrl } from '../services/media';
import { todayISO } from '../theme';
import { buildStateIndexes } from './indexes';
import {
  clearCachedSnapshot,
  loadCachedSnapshot,
  makeSnapshotCacheKey,
  queryClient,
  saveCachedSnapshot,
  setupQueryFocusManager,
} from './queryClient';

const CLOUD_API = 'https://vihar-hub-api.vihar-hub.workers.dev';
const API = process.env.EXPO_PUBLIC_VRHUB_API || CLOUD_API;
const KEY = API === CLOUD_API ? 'viharhub.d1.session.v1' : 'vrhub.session.v1';
const LANG_KEY = 'vrhub.language.v1';
const STATE_QUERY_KEY = ['vihar-hub-state', API];

const REQUEST_TIMEOUT_MS = 10000;
const POLL_INTERVAL_MS = 30_000;
const REQUIRED_STATE_COLLECTIONS = ['vihars', 'registrations', 'attendance', 'sanghs', 'announcements', 'saints'];

const I18nContext = createContext(null);
const AuthContext = createContext(null);
const NetworkContext = createContext(null);
const AppDataContext = createContext(null);
const AppActionsContext = createContext(null);

function isValidSnapshot(payload) {
  return Boolean(
    payload &&
    typeof payload === 'object' &&
    payload.state &&
    typeof payload.state === 'object' &&
    Array.isArray(payload.state.users) &&
    payload.state.users.some(u => u && u.id === payload.currentUserId) &&
    REQUIRED_STATE_COLLECTIONS.every(k => Array.isArray(payload.state[k]))
  );
}

// One HTTP call. Never throws: network failures, timeouts, aborts, empty and
// non-JSON bodies all come back as a result object the caller can branch on.
// `network`/`timedOut`/`aborted` say *why* it failed; a superseded (aborted)
// request is neither a network failure nor a reason to flip offline mode.
async function request(path, token, data, signal, etag) {
  const controller = new AbortController();
  let timedOut = false;
  const onExternalAbort = () => controller.abort();
  if (signal) {
    if (signal.aborted) controller.abort();
    else if (typeof signal.addEventListener === 'function') signal.addEventListener('abort', onExternalAbort, { once: true });
  }
  const timeout = setTimeout(() => { timedOut = true; controller.abort(); }, REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(API + path, {
      method: data !== undefined ? 'POST' : 'GET',
      headers: {
        ...(etag && { 'If-None-Match': etag }),
        'Content-Type': 'application/json',
        ...(token && { Authorization: 'Bearer ' + token }),
      },
      body: data !== undefined ? JSON.stringify(data) : undefined,
      signal: controller.signal,
    });
    if (etag && response.status === 304) {
      return { ok: true, notModified: true, status: 304, etag: response.headers.get('etag') || etag };
    }
    const text = await response.text().catch(() => '');
    let result = {};
    if (text) {
      try {
        const parsed = JSON.parse(text);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) result = parsed;
      } catch { /* non-JSON body: status/ok below is what matters */ }
    }
    if (
      response.ok &&
      path !== '/logout' &&
      (!isValidSnapshot(result) || ((path === '/login' || path === '/signup') && !result.token))
    ) {
      return { ok: false, invalidResponse: true, status: response.status };
    }
    return { ...result, etag: response.headers.get('etag'), ok: response.ok, status: response.status, expired: response.status === 401 };
  } catch (err) {
    const aborted = controller.signal.aborted || err?.name === 'AbortError';
    return {
      ok: false,
      status: 0,
      expired: false,
      aborted,
      timedOut,
      network: !aborted,
      error: 'Cannot reach Vihar Hub. Check your connection and try again.',
    };
  } finally {
    clearTimeout(timeout);
    if (signal && typeof signal.removeEventListener === 'function') signal.removeEventListener('abort', onExternalAbort);
  }
}

// Server unreachable (as opposed to a request the server answered with an
// error, or one we superseded ourselves): worth showing offline UI for.
const unreachable = result => result.network || result.timedOut || result.status >= 500;

// --- Optimistic snapshot patchers ---

function patchRegisterForVihar(snapshot, viharId) {
  const userId = snapshot?.currentUserId;
  const st = snapshot?.state;
  if (!st || !userId || !viharId) return snapshot;
  const regs = Array.isArray(st.registrations) ? st.registrations : [];
  if (regs.some(r => r.viharId === viharId && r.userId === userId)) return snapshot;
  const nextRegs = [...regs, { id: `opt:reg:${viharId}:${userId}`, viharId, userId, createdAt: todayISO() }];
  const vihars = Array.isArray(st.vihars)
    ? st.vihars.map(v => (v.id === viharId && typeof v.participants === 'number'
        ? { ...v, participants: v.participants + 1 }
        : v))
    : st.vihars;
  return { ...snapshot, state: { ...st, registrations: nextRegs, vihars } };
}

function patchWithdrawRegistration(snapshot, viharId) {
  const userId = snapshot?.currentUserId;
  const st = snapshot?.state;
  if (!st || !userId || !viharId) return snapshot;
  const regs = Array.isArray(st.registrations) ? st.registrations : [];
  if (!regs.some(r => r.viharId === viharId && r.userId === userId)) return snapshot;
  const nextRegs = regs.filter(r => !(r.viharId === viharId && r.userId === userId));
  const att = Array.isArray(st.attendance)
    ? st.attendance.filter(a => !(a.viharId === viharId && a.userId === userId))
    : st.attendance;
  const vihars = Array.isArray(st.vihars)
    ? st.vihars.map(v => (v.id === viharId && typeof v.participants === 'number'
        ? { ...v, participants: Math.max(0, v.participants - 1) }
        : v))
    : st.vihars;
  return { ...snapshot, state: { ...st, registrations: nextRegs, attendance: att, vihars } };
}

function patchMarkAttendance(snapshot, viharId) {
  const userId = snapshot?.currentUserId;
  const st = snapshot?.state;
  if (!st || !userId || !viharId) return snapshot;
  const today = todayISO();
  const att = Array.isArray(st.attendance) ? st.attendance : [];
  if (att.some(a => a.viharId === viharId && a.userId === userId && a.date === today)) return snapshot;
  const record = {
    id: `opt:att:${viharId}:${userId}:${today}`,
    viharId,
    userId,
    date: today,
    verified: false,
    punctual: false,
  };
  return { ...snapshot, state: { ...st, attendance: [record, ...att] } };
}

function patchSetPresent(snapshot, viharId, userId, present) {
  const st = snapshot?.state;
  if (!st || !viharId || !userId || typeof present !== 'boolean') return snapshot;
  const today = todayISO();
  const att = Array.isArray(st.attendance) ? st.attendance : [];
  const idx = att.findIndex(a => a.viharId === viharId && a.userId === userId && a.date === today);
  let nextAtt;
  if (present) {
    if (idx >= 0) {
      if (att[idx].verified) return snapshot;
      nextAtt = att.slice();
      nextAtt[idx] = { ...att[idx], verified: true };
    } else {
      nextAtt = [
        { id: `opt:att:${viharId}:${userId}:${today}`, viharId, userId, date: today, verified: true, punctual: false },
        ...att,
      ];
    }
  } else {
    if (idx < 0) return snapshot;
    nextAtt = att.filter((_, i) => i !== idx);
  }
  return { ...snapshot, state: { ...st, attendance: nextAtt } };
}

function AppStoreProvider({ children }) {
  const [token, setToken] = useState(null);
  const [loaded, setLoaded] = useState(false);
  const [offline, setOffline] = useState(false);
  const [language, setLanguageState] = useState('en');

  const stateTagRef = useRef(null);
  const sessionRef = useRef(null); // current session token, synchronous mirror of `token`
  const sessionGenRef = useRef(0); // bumped ONLY on session ownership changes (sign-in/out/unmount)
  const mutationSeqRef = useRef(0); // bumped on every mutation start to guard against stale GET polls
  const latestAppliedMutSeqRef = useRef(0); // prevents out-of-order concurrent POST responses from regressing state
  const patchSeqRef = useRef(0);
  const baseSnapshotRef = useRef(null); // latest authoritative snapshot beneath pending optimistic patches
  const pendingPatchesRef = useRef([]); // [{ id, patchFn }]
  const inFlightKeysRef = useRef(new Set()); // per-action/target dedupe keys
  const inFlightCountRef = useRef(0);
  const overlapFlagRef = useRef(false);
  const activeControllersRef = useRef(new Set());
  const languageRef = useRef('en'); // stable callbacks read language through here
  const tokenOpsRef = useRef(Promise.resolve()); // serializes SecureStore session writes/deletes

  const applyPendingPatches = useCallback((base) => {
    const patches = pendingPatchesRef.current;
    if (!base || patches.length === 0) return base;
    let next = base;
    for (let i = 0; i < patches.length; i++) {
      next = patches[i].patchFn(next);
    }
    return next;
  }, []);

  // Run session-token storage ops one at a time, in call order, so a delayed
  // delete can never land after (and erase) a newer token's write.
  const enqueueTokenOp = useCallback((op) => {
    const run = tokenOpsRef.current.then(op, op);
    tokenOpsRef.current = run.then(() => undefined, () => undefined);
    return run;
  }, []);

  const persistToken = useCallback(
    (nextToken) => enqueueTokenOp(() => SecureStore.setItemAsync(KEY, nextToken)),
    [enqueueTokenOp],
  );

  // Delete the stored token only if no newer session has taken ownership.
  // Never throws: a broken keychain must not strand the UI mid-sign-out or
  // block the best-effort server logout that follows.
  const eraseToken = useCallback((expected) => enqueueTokenOp(async () => {
    if (sessionRef.current && sessionRef.current !== expected) return;
    try {
      await SecureStore.deleteItemAsync(KEY);
    } catch {
      try { await SecureStore.deleteItemAsync(KEY); } catch { /* in-memory session is already cleared */ }
    }
  }), [enqueueTokenOp]);

  // Clear the local session. With `expected`, only clears if that token is
  // still the current one, so a stale 401 can't wipe a fresh sign-in.
  const clearSession = useCallback(async (expected) => {
    if (expected !== undefined && sessionRef.current !== expected) return;
    const clearing = sessionRef.current;
    stateTagRef.current = null;
    sessionGenRef.current += 1;
    latestAppliedMutSeqRef.current = 0;
    sessionRef.current = null;
    baseSnapshotRef.current = null;
    pendingPatchesRef.current = [];
    inFlightKeysRef.current.clear();
    inFlightCountRef.current = 0;
    overlapFlagRef.current = false;
    for (const ctrl of activeControllersRef.current) ctrl.abort();
    activeControllersRef.current.clear();
    setToken(null);
    setOffline(false);
    queryClient.cancelQueries({ queryKey: STATE_QUERY_KEY }).catch(() => {});
    queryClient.clear();
    await Promise.all([
      eraseToken(clearing),
      clearCachedSnapshot(),
    ]);
  }, [eraseToken]);

  const fetchState = useCallback(async (signal) => {
    const activeToken = sessionRef.current;
    if (!activeToken) return null;
    const sessionGen = sessionGenRef.current;
    const pollMutSeq = mutationSeqRef.current;
    const existing = queryClient.getQueryData(STATE_QUERY_KEY);
    const etagToSend = existing ? stateTagRef.current : null;

    const result = await request('/state', activeToken, undefined, signal, etagToSend);

    if (sessionGen !== sessionGenRef.current || sessionRef.current !== activeToken) {
      const err = new Error('session-changed');
      err.noRetry = true;
      throw err;
    }
    if (result.aborted && !result.timedOut) {
      const err = new Error('aborted');
      err.noRetry = true;
      throw err;
    }
    if (result.expired) {
      await clearSession(activeToken);
      const err = new Error('expired');
      err.noRetry = true;
      throw err;
    }
    if (!result.ok) {
      if (unreachable(result) && sessionRef.current === activeToken) {
        setOffline(true);
      }
      const err = new Error(result.error || 'state-fetch-failed');
      if (!unreachable(result)) err.noRetry = true;
      throw err;
    }

    setOffline(false);

    // A mutation started while this GET was in flight (or optimistic patches are
    // still pending): preserve the newer in-cache data instead of rolling back.
    if (pollMutSeq !== mutationSeqRef.current || pendingPatchesRef.current.length > 0) {
      return queryClient.getQueryData(STATE_QUERY_KEY) ?? existing ?? null;
    }

    // 304 Not Modified: return the exact cached reference so TanStack Query
    // structural sharing keeps 100% identical references (zero re-renders).
    if (result.notModified) {
      if (result.etag) stateTagRef.current = result.etag;
      return queryClient.getQueryData(STATE_QUERY_KEY) ?? existing ?? null;
    }

    stateTagRef.current = result.etag || null;
    if (result.state) {
      const nextSnapshot = { state: result.state, currentUserId: result.currentUserId };
      baseSnapshotRef.current = nextSnapshot;
      saveCachedSnapshot(makeSnapshotCacheKey(API, activeToken), {
        ...nextSnapshot,
        etag: stateTagRef.current,
      });
      return nextSnapshot;
    }
    return queryClient.getQueryData(STATE_QUERY_KEY) ?? existing ?? null;
  }, [clearSession]);

  const stateQuery = useQuery({
    queryKey: STATE_QUERY_KEY,
    queryFn: ({ signal }) => fetchState(signal),
    enabled: Boolean(token),
    refetchInterval: POLL_INTERVAL_MS,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
    retry: (failureCount, error) => !error?.noRetry && failureCount < 2,
  });

  // Wire TanStack Query focusManager to React Native AppState changes + cold-start hydration.
  useEffect(() => {
    const teardownFocus = setupQueryFocusManager();
    let active = true;
    (async () => {
      try {
        const [savedLang, savedToken] = await Promise.all([
          SecureStore.getItemAsync(LANG_KEY).catch(() => null),
          SecureStore.getItemAsync(KEY).catch(() => null),
        ]);
        if (!active) return;
        if (isLanguage(savedLang)) {
          languageRef.current = savedLang;
          setLanguageState(savedLang);
        }
        if (savedToken) {
          sessionRef.current = savedToken;
          const cacheKey = makeSnapshotCacheKey(API, savedToken);
          const cached = await loadCachedSnapshot(cacheKey);
          if (!active || sessionRef.current !== savedToken) return;
          if (cached && isValidSnapshot(cached)) {
            stateTagRef.current = typeof cached.etag === 'string' ? cached.etag : null;
            const hydrated = { state: cached.state, currentUserId: cached.currentUserId };
            baseSnapshotRef.current = hydrated;
            // updatedAt: 0 marks the hydrated cache immediately stale so useQuery
            // revalidates in the background with If-None-Match as soon as enabled.
            queryClient.setQueryData(STATE_QUERY_KEY, hydrated, { updatedAt: 0 });
            setToken(savedToken);
            setLoaded(true);
            return;
          }
          // No cached snapshot: fetch /state first, then mark loaded when settled.
          try {
            await queryClient.fetchQuery({
              queryKey: STATE_QUERY_KEY,
              queryFn: ({ signal }) => fetchState(signal),
              retry: 0,
            });
          } catch {
            // Offline / 401 state already handled inside fetchState.
          }
          if (active && sessionRef.current === savedToken) {
            setToken(savedToken);
          }
        }
      } catch {
        sessionRef.current = null;
      } finally {
        if (active) setLoaded(true);
      }
    })();

    return () => {
      active = false;
      sessionGenRef.current += 1;
      for (const ctrl of activeControllersRef.current) ctrl.abort();
      activeControllersRef.current.clear();
      teardownFocus();
    };
  }, [fetchState]);

  const refresh = useCallback(async () => {
    if (!sessionRef.current || pendingPatchesRef.current.length > 0) return;
    try {
      await queryClient.refetchQueries({ queryKey: STATE_QUERY_KEY, type: 'active' });
    } catch {
      // Errors are handled inside fetchState.
    }
  }, []);

  const setLanguage = useCallback(async (code) => {
    if (!isLanguage(code)) return;
    languageRef.current = code;
    setLanguageState(code);
    try { await SecureStore.setItemAsync(LANG_KEY, code); } catch { /* choice still applies this session */ }
  }, []);

  const submit = useCallback(async (path, data, options = {}) => {
    const { actionKey = path, isAuth = false, optimisticPatch = null } = options;

    if (inFlightKeysRef.current.has(actionKey)) {
      return { ok: false, error: translate(languageRef.current, 'srv_wait_previous') };
    }

    inFlightKeysRef.current.add(actionKey);
    const hadOtherInFlight = inFlightCountRef.current > 0;
    inFlightCountRef.current += 1;
    if (hadOtherInFlight) overlapFlagRef.current = true;

    const sessionGen = sessionGenRef.current;
    const mySeq = ++mutationSeqRef.current;
    const tokenAtStart = sessionRef.current;
    const controller = new AbortController();
    activeControllersRef.current.add(controller);

    let patchId = null;

    try {
      // Cancel in-flight state polls so a stale GET never overwrites this mutation.
      await queryClient.cancelQueries({ queryKey: STATE_QUERY_KEY });

      if (sessionGen !== sessionGenRef.current) {
        return { ok: false, error: translate(languageRef.current, 'srv_signin_again') };
      }

      if (optimisticPatch) {
        if (!baseSnapshotRef.current) {
          const current = queryClient.getQueryData(STATE_QUERY_KEY);
          if (current) baseSnapshotRef.current = current;
        }
        if (baseSnapshotRef.current) {
          patchId = ++patchSeqRef.current;
          pendingPatchesRef.current = [...pendingPatchesRef.current, { id: patchId, patchFn: optimisticPatch }];
          queryClient.setQueryData(STATE_QUERY_KEY, applyPendingPatches(baseSnapshotRef.current));
        }
      }

      const result = await request(path, tokenAtStart, data, controller.signal);

      if (sessionGen !== sessionGenRef.current) {
        // Signed out / superseded while in flight: discard the result, and if
        // the server minted a session for this call, revoke it best-effort so
        // it can't be resurrected later.
        if (result.ok && result.token) await request('/logout', result.token, {});
        return { ok: false, error: translate(languageRef.current, 'srv_signin_again') };
      }

      if (result.expired) await clearSession(tokenAtStart);

      if (!result.ok) {
        if (patchId !== null) {
          pendingPatchesRef.current = pendingPatchesRef.current.filter(p => p.id !== patchId);
          patchId = null;
          if (baseSnapshotRef.current && sessionGen === sessionGenRef.current) {
            queryClient.setQueryData(STATE_QUERY_KEY, applyPendingPatches(baseSnapshotRef.current));
          }
        }
        if (unreachable(result) && sessionRef.current) setOffline(true);
        const errorKey = result.timedOut ? 'connection_timeout'
          : result.invalidResponse ? 'invalid_reply'
          : result.status >= 500 ? 'service_unavailable'
          : result.network ? 'err_cannot_reach' : null;
        if (errorKey) result.error = translate(languageRef.current, errorKey);
        else if (result.error) result.error = translateServerError(languageRef.current, result.error);
        return result;
      }

      let nextAuthToken = null;
      if (result.token) {
        let saved = false;
        for (let attempt = 0; attempt < 2 && !saved; attempt++) {
          try { await persistToken(result.token); saved = true; } catch { /* one retry for a transient keychain error */ }
        }
        if (!saved) {
          await request('/logout', result.token, {});
          return { ok: false, error: translate(languageRef.current, 'srv_save_session') };
        }
        if (sessionGen !== sessionGenRef.current) {
          await request('/logout', result.token, {});
          return { ok: false, error: translate(languageRef.current, 'srv_signin_again') };
        }
        if (isAuth) {
          await clearCachedSnapshot();
          pendingPatchesRef.current = [];
          latestAppliedMutSeqRef.current = 0;
          queryClient.clear();
        }
        sessionRef.current = result.token;
        sessionGenRef.current += 1;
        nextAuthToken = result.token;
      }

      if (patchId !== null) {
        pendingPatchesRef.current = pendingPatchesRef.current.filter(p => p.id !== patchId);
        patchId = null;
      }

      setOffline(false);

      // Preserve post-mutation ETag whenever the server returns one.
      const nextEtag = result.etag || null;
      if (mySeq >= latestAppliedMutSeqRef.current) {
        latestAppliedMutSeqRef.current = mySeq;
        stateTagRef.current = nextEtag;
        if (result.state) {
          const authoritative = { state: result.state, currentUserId: result.currentUserId };
          baseSnapshotRef.current = authoritative;
          const merged = applyPendingPatches(authoritative);
          queryClient.setQueryData(STATE_QUERY_KEY, merged);
          if (pendingPatchesRef.current.length === 0 && sessionRef.current) {
            saveCachedSnapshot(makeSnapshotCacheKey(API, sessionRef.current), {
              ...authoritative,
              etag: stateTagRef.current,
            });
          }
        }
      } else if (baseSnapshotRef.current) {
        queryClient.setQueryData(STATE_QUERY_KEY, applyPendingPatches(baseSnapshotRef.current));
      }

      if (nextAuthToken) {
        setToken(nextAuthToken);
      }

      return result;
    } finally {
      if (patchId !== null && sessionGen === sessionGenRef.current) {
        pendingPatchesRef.current = pendingPatchesRef.current.filter(p => p.id !== patchId);
        if (baseSnapshotRef.current) {
          queryClient.setQueryData(STATE_QUERY_KEY, applyPendingPatches(baseSnapshotRef.current));
        }
      }
      activeControllersRef.current.delete(controller);
      inFlightKeysRef.current.delete(actionKey);
      inFlightCountRef.current = Math.max(0, inFlightCountRef.current - 1);
      if (inFlightCountRef.current === 0 && overlapFlagRef.current) {
        overlapFlagRef.current = false;
        if (sessionRef.current && sessionGen === sessionGenRef.current) {
          queryClient.invalidateQueries({ queryKey: STATE_QUERY_KEY }).catch(() => {});
        }
      }
    }
  }, [applyPendingPatches, clearSession, persistToken]);

  const logout = useCallback(async () => {
    const currentToken = sessionRef.current;
    await clearSession(); // local sign-out wins immediately, even offline or mid-save
    if (currentToken) await request('/logout', currentToken, {}); // best-effort; never resurrects the local session
  }, [clearSession]);

  const authHeaders = useCallback(
    () => (sessionRef.current ? { Authorization: 'Bearer ' + sessionRef.current } : {}),
    [],
  );

  // Group photos are read through the API with the session token, never from
  // a public URL. `version` busts the image cache when an admin replaces it.
  const photoSource = useCallback(
    (viharId, version) => ({
      uri: API + '/photo?viharId=' + encodeURIComponent(viharId) + (version ? '&v=' + encodeURIComponent(version) : ''),
      headers: sessionRef.current ? { Authorization: 'Bearer ' + sessionRef.current } : {},
    }),
    [],
  );

  const memberPhotoSource = useCallback(
    (userId, version) => {
      const activeToken = sessionRef.current || token;
      if (!userId || !version || !activeToken) return null;
      return {
        uri: API + '/members/' + encodeURIComponent(userId) + '/photo' + (version ? '?v=' + encodeURIComponent(version) : ''),
        headers: { Authorization: 'Bearer ' + activeToken },
      };
    },
    [token],
  );

  const saintPhotoSource = useCallback(
    (saintId, version) => {
      const activeToken = sessionRef.current || token;
      if (!saintId || !version || !activeToken) return null;
      return {
        uri: API + '/saints/' + encodeURIComponent(saintId) + '/photo' + (version ? '?v=' + encodeURIComponent(version) : ''),
        headers: { Authorization: 'Bearer ' + activeToken },
      };
    },
    [token],
  );

  const viharShareUrl = useCallback(
    (viharId) => buildViharShareUrl(viharId, API),
    [],
  );

  const snapshot = stateQuery.data || null;
  const state = snapshot?.state;
  const currentUserId = snapshot?.currentUserId;

  const indexes = useMemo(() => buildStateIndexes(state), [state]);
  const currentUser = currentUserId != null ? indexes.usersById.get(currentUserId) : undefined;

  // 1. I18n context — memoized strictly on `language`
  const i18nValue = useMemo(() => ({
    language,
    setLanguage,
    locale: localeFor(language),
    t: (key, params) => translate(language, key, params),
    tp: (baseKey, count, params) => translatePlural(language, baseKey, count, params),
  }), [language, setLanguage]);

  // 2. Auth context — memoized on user identity & load state
  const authValue = useMemo(() => ({
    currentUser,
    currentUserId,
    loaded,
    apiBase: API,
    authHeaders,
    photoSource,
    memberPhotoSource,
    saintPhotoSource,
    viharShareUrl,
  }), [currentUser, currentUserId, loaded, authHeaders, photoSource, memberPhotoSource, saintPhotoSource, viharShareUrl]);

  // 3. Network context — memoized on offline flag & stable refresh callback
  const networkValue = useMemo(() => ({
    offline,
    refresh,
  }), [offline, refresh]);

  // 4. App data context — O(1) lookups powered by single-pass indexes
  const dataValue = useMemo(() => ({
    state,
    indexes,
    userById: (id) => indexes.usersById.get(id),
    sanghById: (id) => indexes.sanghsById.get(id),
    viharById: (id) => indexes.viharsById.get(id),
    isRegistered: (viharId, userId) => viharId != null && userId != null && indexes.registeredKeys.has(`${viharId}:${userId}`),
  }), [state, indexes]);

  // 5. Actions context — stable callback identities across the app lifecycle
  const actionsValue = useMemo(() => ({
    signIn: (data, signup) => submit(signup ? '/signup' : '/login', data, { actionKey: 'auth', isAuth: true }),
    promoteMember: userId => submit('/members/promote', { userId }, { actionKey: 'promote:' + userId }),
    updateProfile: (data) => submit('/profile', data, { actionKey: 'profile' }),
    uploadMyPhoto: (dataUrl) => submit('/me/photo', { dataUrl }, { actionKey: 'me:photo' }),
    removeMyPhoto: () => submit('/me/photo/remove', {}, { actionKey: 'me:photo' }),
    logout,
    editVihar: (data) => submit('/vihars/edit', data, { actionKey: 'vihar:edit:' + (data?.viharId || '') }),
    deleteVihar: (viharId) => submit('/vihars/delete', { viharId }, { actionKey: 'vihar:delete:' + viharId }),
    completeVihar: (viharId, completed = true) => submit('/vihars/complete', { viharId, completed }, {
      actionKey: 'vihar:complete:' + viharId,
    }),
    uploadPhoto: (viharId, dataUrl) => submit('/vihars/photo', { viharId, dataUrl }, { actionKey: 'vihar:photo:' + viharId }),
    removePhoto: (viharId) => submit('/vihars/photo/remove', { viharId }, { actionKey: 'vihar:photo:' + viharId }),
    createVihar: (data) => submit('/vihars', data, { actionKey: 'vihar:create' }),
    registerForVihar: (viharId) => submit('/register', { viharId }, {
      actionKey: 'reg:' + viharId,
      optimisticPatch: (snap) => patchRegisterForVihar(snap, viharId),
    }),
    withdrawRegistration: (viharId) => submit('/register/withdraw', { viharId }, {
      actionKey: 'reg:' + viharId,
      optimisticPatch: (snap) => patchWithdrawRegistration(snap, viharId),
    }),
    removeParticipant: (viharId, userId) => submit('/register/remove', { viharId, userId }, {
      actionKey: 'reg:' + viharId + ':' + userId,
    }),
    addSaint: (data) => submit('/saints', {
      name: data?.name,
      ...(data?.category !== undefined && data?.category !== '' ? { category: data.category } : {}),
      order: data?.order,
      city: data?.city,
      note: data?.note,
      ...(data?.dataUrl ? { dataUrl: data.dataUrl } : {}),
    }, { actionKey: 'saint:add' }),
    editSaint: (saintId, data) => submit('/saints/edit', { ...data, saintId }, {
      actionKey: 'saint:edit:' + saintId,
    }),
    uploadSaintPhoto: (saintId, dataUrl) => submit('/saints/photo', { saintId, dataUrl }, {
      actionKey: 'saint:photo:' + saintId,
    }),
    removeSaintPhoto: (saintId) => submit('/saints/photo/remove', { saintId }, {
      actionKey: 'saint:photo:' + saintId,
    }),
    setPresent: (viharId, userId, present, date) => submit('/attendance/admin', { viharId, userId, present, date }, {
      actionKey: 'att:' + viharId + ':' + userId,
      optimisticPatch: date && date !== todayISO() ? undefined : (snap) => patchSetPresent(snap, viharId, userId, present),
    }),
    markAttendance: (viharId) => submit('/attendance', { viharId }, {
      actionKey: 'att:' + viharId,
      optimisticPatch: (snap) => patchMarkAttendance(snap, viharId),
    }),
    memberPhotoSource,
    saintPhotoSource,
    viharShareUrl,
  }), [submit, logout, memberPhotoSource, saintPhotoSource, viharShareUrl]);

  return (
    <I18nContext.Provider value={i18nValue}>
      <AuthContext.Provider value={authValue}>
        <NetworkContext.Provider value={networkValue}>
          <AppDataContext.Provider value={dataValue}>
            <AppActionsContext.Provider value={actionsValue}>
              {children}
            </AppActionsContext.Provider>
          </AppDataContext.Provider>
        </NetworkContext.Provider>
      </AuthContext.Provider>
    </I18nContext.Provider>
  );
}

export function AppProvider({ children }) {
  return (
    <QueryClientProvider client={queryClient}>
      <AppStoreProvider>{children}</AppStoreProvider>
    </QueryClientProvider>
  );
}

export function useI18n() {
  return useContext(I18nContext);
}

export function useAuth() {
  return useContext(AuthContext);
}

export function useNetwork() {
  return useContext(NetworkContext);
}

export function useAppData() {
  return useContext(AppDataContext);
}

export function useAppActions() {
  return useContext(AppActionsContext);
}

export function useApp() {
  const i18n = useContext(I18nContext);
  const auth = useContext(AuthContext);
  const network = useContext(NetworkContext);
  const data = useContext(AppDataContext);
  const actions = useContext(AppActionsContext);
  return useMemo(
    () => ({ ...data, ...auth, ...network, ...i18n, ...actions }),
    [data, auth, network, i18n, actions],
  );
}
