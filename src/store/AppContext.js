import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { isLanguage, localeFor, translate, translatePlural, translateServerError } from '../i18n';

const API = process.env.EXPO_PUBLIC_VRHUB_API || 'http://127.0.0.1:8097';
const KEY = 'vrhub.session.v1';
const LANG_KEY = 'vrhub.language.v1';
const Ctx = createContext(null);

async function request(path, token, data) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  try {
    const response = await fetch(API + path, {
      method: data ? 'POST' : 'GET',
      headers: { 'Content-Type': 'application/json', ...(token && { Authorization: 'Bearer ' + token }) },
      body: data ? JSON.stringify(data) : undefined,
      signal: controller.signal,
    });
    const result = await response.json();
    return { ...result, ok: response.ok, expired: response.status === 401 };
  } catch {
    return { ok: false, error: 'Cannot reach VRHub. Check your connection and try again.' };
  } finally {
    clearTimeout(timeout);
  }
}

export function AppProvider({ children }) {
  const [snapshot, setSnapshot] = useState(null);
  const [loaded, setLoaded] = useState(false);
  const [offline, setOffline] = useState(false);
  const [language, setLanguageState] = useState('en');
  const session = useRef(null);
  const revision = useRef(0);
  const saving = useRef(false);
  const refreshing = useRef(false);
  const { state, currentUserId } = snapshot || {};
  const userById = id => state?.users.find(u => u.id === id);
  const currentUser = userById(currentUserId);

  async function clearSession() {
    revision.current++;
    session.current = null;
    setSnapshot(null);
    setOffline(false);
    await SecureStore.deleteItemAsync(KEY);
  }

  async function refresh() {
    if (!session.current || saving.current || refreshing.current) return;
    refreshing.current = true;
    const version = ++revision.current;
    const result = await request('/state', session.current);
    refreshing.current = false;
    if (version !== revision.current) return;
    if (result.expired) return clearSession();
    setOffline(!result.ok);
    if (result.ok) setSnapshot(result);
  }

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const savedLang = await SecureStore.getItemAsync(LANG_KEY).catch(() => null);
        if (active && isLanguage(savedLang)) setLanguageState(savedLang);
      } catch { /* keep the default language */ }
      try {
        const token = await SecureStore.getItemAsync(KEY);
        if (!active) return;
        session.current = token;
        await refresh();
      } catch {
        session.current = null;
      } finally {
        if (active) setLoaded(true);
      }
    })();
    const timer = setInterval(() => {
      if (AppState.currentState === 'active') refresh();
    }, 5000);
    const sub = AppState.addEventListener('change', status => {
      if (status === 'active') refresh();
    });
    return () => { active = false; clearInterval(timer); sub.remove(); };
  }, []);

  async function setLanguage(code) {
    if (!isLanguage(code)) return;
    setLanguageState(code);
    try { await SecureStore.setItemAsync(LANG_KEY, code); } catch { /* choice still applies this session */ }
  }

  async function submit(path, data) {
    if (saving.current) return { ok: false, error: translate(language, 'srv_wait_previous') };
    saving.current = true;
    revision.current++;
    try {
      const result = await request(path, session.current, data);
      if (result.expired) await clearSession();
      if (result.ok) {
        if (result.token) {
          try {
            await SecureStore.setItemAsync(KEY, result.token);
          } catch {
            await request('/logout', result.token, {});
            return { ok: false, error: translate(language, 'srv_save_session') };
          }
          session.current = result.token;
        }
        setSnapshot({ state: result.state, currentUserId: result.currentUserId });
        setOffline(false);
      }
      if (result.error) result.error = translateServerError(language, result.error);
      return result;
    } finally {
      saving.current = false;
    }
  }

  const value = {
    state, currentUser, userById, loaded, offline, refresh,
    language, setLanguage, locale: localeFor(language),
    t: (key, params) => translate(language, key, params),
    tp: (baseKey, count, params) => translatePlural(language, baseKey, count, params),
    sanghById: id => state.sanghs.find(s => s.id === id),
    signIn: (data, signup) => submit(signup ? '/signup' : '/login', data),
    logout: async () => {
      if (saving.current) return;
      const token = session.current;
      await clearSession();
      if (token) await request('/logout', token, {});
    },
    createVihar: data => submit('/vihars', data),
    isRegistered: (viharId, userId) => state.registrations.some(r => r.viharId === viharId && r.userId === userId),
    registerForVihar: viharId => submit('/register', { viharId }),
    markAttendance: viharId => submit('/attendance', { viharId }),
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useApp = () => useContext(Ctx);
