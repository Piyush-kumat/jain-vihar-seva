import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { isLanguage, localeFor, translate, translatePlural, translateServerError } from '../i18n';

const CLOUD_API = 'https://vihar-hub-api.vihar-hub.workers.dev';
const API = process.env.EXPO_PUBLIC_VRHUB_API || CLOUD_API;
const KEY = API === CLOUD_API ? 'viharhub.d1.session.v1' : 'vrhub.session.v1';
const LANG_KEY = 'vrhub.language.v1';
const Ctx = createContext(null);

const REQUEST_TIMEOUT_MS = 10000;
const POLL_BASE_MS = 5000;
const POLL_MAX_MS = 60000;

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
      headers: { ...(etag && { 'If-None-Match': etag }), 'Content-Type': 'application/json', ...(token && { Authorization: 'Bearer ' + token }) },
      body: data !== undefined ? JSON.stringify(data) : undefined,
      signal: controller.signal,
    });
    if (etag && response.status === 304) return { ok: true, etag };
    const text = await response.text().catch(() => '');
    let result = {};
    if (text) {
      try {
        const parsed = JSON.parse(text);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) result = parsed;
      } catch { /* non-JSON body: status/ok below is what matters */ }
    }
    if (response.ok && path !== '/logout' &&
        (!result.state?.users?.some?.(u => u.id === result.currentUserId) ||
         !['vihars', 'registrations', 'attendance', 'sanghs', 'announcements', 'saints'].every(k => Array.isArray(result.state[k])) ||
         ((path === '/login' || path === '/signup') && !result.token))) {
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

export function AppProvider({ children }) {
  const [snapshot, setSnapshot] = useState(null);
  const [loaded, setLoaded] = useState(false);
  const [offline, setOffline] = useState(false);
  const [language, setLanguageState] = useState('en');

  const stateTag = useRef(null);
  const session = useRef(null); // current session token, if signed in
  const generation = useRef(0); // bumped whenever session ownership changes; stale async work checks it
  const saving = useRef(false);
  const failures = useRef(0); // consecutive failed refreshes, drives poll backoff
  const mounted = useRef(false);
  const languageRef = useRef('en'); // stable callbacks read the language through here
  const refreshPromise = useRef(null);
  const refreshQueued = useRef(false);
  const refreshController = useRef(null);
  const submitController = useRef(null);
  const pollTimer = useRef(null);
  const tokenOps = useRef(Promise.resolve()); // serializes SecureStore session writes/deletes

  // Run session-token storage ops one at a time, in call order, so a delayed
  // delete can never land after (and erase) a newer token's write.
  const enqueueTokenOp = useCallback(op => {
    const run = tokenOps.current.then(op, op);
    tokenOps.current = run.then(() => undefined, () => undefined);
    return run;
  }, []);

  const persistToken = useCallback(
    token => enqueueTokenOp(() => SecureStore.setItemAsync(KEY, token)),
    [enqueueTokenOp],
  );

  // Delete the stored token only if no newer session has taken ownership.
  // Never throws: a broken keychain must not strand the UI mid-sign-out or
  // block the best-effort server logout that follows.
  const eraseToken = useCallback(expected => enqueueTokenOp(async () => {
    if (session.current && session.current !== expected) return;
    try {
      await SecureStore.deleteItemAsync(KEY);
    } catch {
      try { await SecureStore.deleteItemAsync(KEY); } catch { /* in-memory session is already cleared */ }
    }
  }), [enqueueTokenOp]);

  // Clear the local session. With `expected`, only clears if that token is
  // still the current one, so a stale 401 can't wipe a fresh sign-in.
  const clearSession = useCallback(async expected => {
    if (expected !== undefined && session.current !== expected) return;
    const clearing = session.current;
    stateTag.current = null;
    generation.current++;
    session.current = null;
    failures.current = 0;
    refreshQueued.current = false;
    if (refreshController.current) { refreshController.current.abort(); refreshController.current = null; }
    setSnapshot(null);
    setOffline(false);
    await eraseToken(clearing);
  }, [eraseToken]);

  // Fetch fresh state. Concurrent callers coalesce onto the in-flight request
  // and queue at most one trailing fetch; results whose session generation
  // moved on (sign-in/out, save) are discarded instead of applied.
  const refresh = useCallback(() => {
    if (!session.current || saving.current) return Promise.resolve();
    if (refreshPromise.current) {
      refreshQueued.current = true;
      return refreshPromise.current;
    }
    const run = (async () => {
      try {
        for (;;) {
          refreshQueued.current = false;
          if (saving.current) break; // the pending save returns a fresh snapshot of its own
          const token = session.current;
          if (!token) break;
          const gen = generation.current;
          const controller = new AbortController();
          refreshController.current = controller;
          const result = await request('/state', token, undefined, controller.signal, stateTag.current);
          if (refreshController.current === controller) refreshController.current = null;
          if (gen !== generation.current || session.current !== token || (result.aborted && !result.timedOut)) break;
          if (result.expired) { await clearSession(token); break; }
          if (result.ok) {
            failures.current = 0;
            setOffline(false);
            stateTag.current = result.etag;
            if (result.state) setSnapshot({ state: result.state, currentUserId: result.currentUserId });
          } else {
            failures.current++;
            if (unreachable(result) && session.current) setOffline(true);
          }
          if (!refreshQueued.current) break;
        }
      } finally {
        if (refreshPromise.current === run) refreshPromise.current = null;
      }
    })();
    refreshPromise.current = run;
    return run;
  }, [clearSession]);

  // Poll with exponential backoff while the server is unreachable (5s doubling
  // to a 60s cap) so a dead connection doesn't cost a request every 5 seconds
  // forever; any success — or a manual/foreground refresh — resets the ramp.
  const schedulePoll = useCallback(() => {
    if (pollTimer.current) clearTimeout(pollTimer.current);
    const delay = Math.min(POLL_BASE_MS * 2 ** Math.min(failures.current, 4), POLL_MAX_MS);
    pollTimer.current = setTimeout(() => {
      pollTimer.current = null;
      if (!mounted.current) return;
      if (session.current && AppState.currentState === 'active' && !saving.current) {
        refresh().then(() => { if (mounted.current) schedulePoll(); }, () => { if (mounted.current) schedulePoll(); });
      } else {
        schedulePoll();
      }
    }, delay);
  }, [refresh]);

  useEffect(() => {
    mounted.current = true;
    let active = true;
    (async () => {
      try {
        const [savedLang, token] = await Promise.all([
          SecureStore.getItemAsync(LANG_KEY).catch(() => null),
          SecureStore.getItemAsync(KEY).catch(() => null),
        ]);
        if (!active) return;
        if (isLanguage(savedLang)) { languageRef.current = savedLang; setLanguageState(savedLang); }
        if (token) { session.current = token; await refresh(); }
      } catch {
        session.current = null;
      } finally {
        if (active) setLoaded(true);
      }
    })();
    schedulePoll();
    const sub = AppState.addEventListener('change', status => {
      if (status === 'active' && mounted.current) {
        // Foregrounding is a recovery point: retry now (coalesced with any
        // in-flight fetch), then restart the poll cadence from its result.
        refresh().then(() => { if (mounted.current) schedulePoll(); }, () => { if (mounted.current) schedulePoll(); });
      }
    });
    return () => {
      active = false;
      mounted.current = false;
      generation.current++;
      if (pollTimer.current) { clearTimeout(pollTimer.current); pollTimer.current = null; }
      if (refreshController.current) refreshController.current.abort();
      if (submitController.current) submitController.current.abort();
      sub.remove();
    };
  }, [refresh, schedulePoll]);

  const setLanguage = useCallback(async code => {
    if (!isLanguage(code)) return;
    languageRef.current = code;
    setLanguageState(code);
    try { await SecureStore.setItemAsync(LANG_KEY, code); } catch { /* choice still applies this session */ }
  }, []);

  const submit = useCallback(async (path, data) => {
    if (saving.current) return { ok: false, error: translate(languageRef.current, 'srv_wait_previous') };
    saving.current = true;
    generation.current++; // any in-flight refresh snapshot is now stale
    const gen = generation.current;
    const tokenAtStart = session.current;
    const controller = new AbortController();
    submitController.current = controller;
    if (refreshController.current) refreshController.current.abort(); // settle the superseded refresh now
    try {
      const result = await request(path, tokenAtStart, data, controller.signal);
      if (gen !== generation.current) {
        // Signed out / superseded while in flight: discard the result, and if
        // the server minted a session for this call, revoke it best-effort so
        // it can't be resurrected later.
        if (result.ok && result.token) await request('/logout', result.token, {});
        return { ok: false, error: translate(languageRef.current, 'srv_signin_again') };
      }
      if (result.expired) await clearSession(tokenAtStart);
      if (!result.ok) {
        if (unreachable(result) && session.current) setOffline(true);
        const errorKey = result.timedOut ? 'connection_timeout'
          : result.invalidResponse ? 'invalid_reply'
          : result.status >= 500 ? 'service_unavailable'
          : result.network ? 'err_cannot_reach' : null;
        if (errorKey) result.error = translate(languageRef.current, errorKey);
        else if (result.error) result.error = translateServerError(languageRef.current, result.error);
        return result;
      }
      if (result.token) {
        let saved = false;
        for (let attempt = 0; attempt < 2 && !saved; attempt++) {
          try { await persistToken(result.token); saved = true; } catch { /* one retry for a transient keychain error */ }
        }
        if (!saved) {
          await request('/logout', result.token, {});
          return { ok: false, error: translate(languageRef.current, 'srv_save_session') };
        }
        if (gen !== generation.current) { // signed out while the token was being saved
          await request('/logout', result.token, {});
          return { ok: false, error: translate(languageRef.current, 'srv_signin_again') };
        }
        session.current = result.token;
        generation.current++;
      }
      failures.current = 0;
      setOffline(false);
      stateTag.current = null;
      if (result.state) setSnapshot({ state: result.state, currentUserId: result.currentUserId });
      return result;
    } finally {
      if (submitController.current === controller) {
        saving.current = false;
        submitController.current = null;
      }
    }
  }, [clearSession, persistToken]);

  const logout = useCallback(async () => {
    const token = session.current;
    submitController.current?.abort();
    submitController.current = null;
    saving.current = false;
    await clearSession(); // local sign-out wins immediately, even offline or mid-save
    if (token) await request('/logout', token, {}); // best-effort; never resurrects the local session
  }, [clearSession]);

  const authHeaders = useCallback(
    () => (session.current ? { Authorization: 'Bearer ' + session.current } : {}),
    [],
  );

  const { state, currentUserId } = snapshot || {};
  const userById = id => state?.users?.find(u => u.id === id);
  const currentUser = userById(currentUserId);

  const value = {
    state, currentUser, userById, loaded, offline, refresh,
    language, setLanguage, locale: localeFor(language),
    t: (key, params) => translate(language, key, params),
    tp: (baseKey, count, params) => translatePlural(language, baseKey, count, params),
    sanghById: id => state?.sanghs?.find(s => s.id === id),
    signIn: (data, signup) => submit(signup ? '/signup' : '/login', data),
    updateProfile: data => submit('/profile', data),
    logout,
    editVihar: data => submit('/vihars/edit', data),
    deleteVihar: viharId => submit('/vihars/delete', { viharId }),
    apiBase: API,
    authHeaders,
    // Group photos are read through the API with the session token, never from
    // a public URL. `version` busts the image cache when an admin replaces it.
    photoSource: (viharId, version) => ({
      uri: API + '/photo?viharId=' + encodeURIComponent(viharId) + (version ? '&v=' + encodeURIComponent(version) : ''),
      headers: session.current ? { Authorization: 'Bearer ' + session.current } : {},
    }),
    uploadPhoto: (viharId, dataUrl) => submit('/vihars/photo', { viharId, dataUrl }),
    removePhoto: viharId => submit('/vihars/photo/remove', { viharId }),
    createVihar: data => submit('/vihars', data),
    isRegistered: (viharId, userId) => !!state?.registrations?.some(r => r.viharId === viharId && r.userId === userId),
    registerForVihar: viharId => submit('/register', { viharId }),
    withdrawRegistration: viharId => submit('/register/withdraw', { viharId }),
    removeParticipant: (viharId, userId) => submit('/register/remove', { viharId, userId }),
    addSaint: data => submit('/saints', data),
    setPresent: (viharId, userId, present) => submit('/attendance/admin', { viharId, userId, present }),
    markAttendance: viharId => submit('/attendance', { viharId }),
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useApp = () => useContext(Ctx);
