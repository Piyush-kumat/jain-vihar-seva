import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { buildSeedState } from '../data/seed';
import { POINTS, ROLES, todayISO } from '../theme';

const STORAGE_KEY = 'jain_vihar_seva_state_v1';
const Ctx = createContext(null);

export function AppProvider({ children }) {
  const [state, setState] = useState(buildSeedState);
  // Demo mode: login screen removed — app opens signed-in as Super Admin (Piyush Kumat, USER001)
  const [currentUserId, setCurrentUserId] = useState('USER001');
  const [loaded, setLoaded] = useState(false);
  const stateRef = useRef(state);
  stateRef.current = state;

  // Restore saved pilot data (AsyncStorage) on first launch
  useEffect(() => {
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && parsed.users && parsed.vihars) {
            setState(parsed.data || parsed);
            if (parsed.currentUserId) setCurrentUserId(parsed.currentUserId);
          }
        }
      } catch (e) {
        // corrupted storage -> fall back to seed
      } finally {
        setLoaded(true);
      }
    })();
  }, []);

  useEffect(() => {
    if (!loaded) return;
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify({ data: state, currentUserId })).catch(() => {});
  }, [state, currentUserId, loaded]);

  const currentUser = useMemo(
    () => state.users.find((u) => u.id === currentUserId) || null,
    [state.users, currentUserId]
  );

  const userById = (id) => state.users.find((u) => u.id === id) || null;
  const sanghById = (id) => state.sanghs.find((s) => s.id === id) || null;

  const audit = (s, text) => ({
    ...s,
    auditLog: [{ id: 'AUD' + Date.now(), text, at: todayISO() }, ...(s.auditLog || [])].slice(0, 60),
  });

  const nextId = (prefix, n) => prefix + String(n).padStart(3, '0');

  // ---------- Auth (demo OTP flow; Firebase Phone Auth in Phase 2) ----------
  const loginWithMobile = (mobile) => {
    const user = stateRef.current.users.find((u) => u.mobile === String(mobile).trim());
    if (!user) return { ok: false, error: 'No account found for this number. Please register first.' };
    setCurrentUserId(user.id);
    return { ok: true, user };
  };

  const registerSevak = ({ name, mobile, city, stateName, role }) => {
    const s = stateRef.current;
    if (s.users.some((u) => u.mobile === String(mobile).trim())) {
      return { ok: false, error: 'This mobile number is already registered. Please login.' };
    }
    const n = s.counters.user;
    const user = {
      id: nextId('USER', n),
      name: name.trim(), mobile: String(mobile).trim(), city: city.trim(),
      state: stateName || 'Maharashtra',
      role: role || ROLES.SEVAK,
      status: role === ROLES.SEVAK || role === ROLES.GENERAL ? 'approved' : 'pending',
      sevakId: 'JVS-MH-' + String(n).padStart(4, '0'),
    };
    const next = audit(
      { ...s, users: [...s.users, user], counters: { ...s.counters, user: n + 1 } },
      `New registration: ${user.name} (${user.role})`
    );
    setState(next);
    setCurrentUserId(user.id);
    return { ok: true, user };
  };

  const logout = () => setCurrentUserId('USER001'); // demo mode: no login gate, stay as demo Super Admin

  // ---------- Vihar ----------
  const createVihar = (data, createdBy) => {
    const s = stateRef.current;
    const n = s.counters.vihar;
    const vihar = {
      id: nextId('VIHAR', n),
      sanghId: data.sanghId || 'SANGH001',
      title: data.title.trim(),
      startCity: data.startCity.trim(),
      destination: data.destination.trim(),
      startDate: data.startDate || todayISO(),
      endDate: data.endDate || data.startDate || todayISO(),
      status: 'planned',
      approvalStatus: 'pending', // business rule: admin verifies before publishing
      createdBy,
      distanceKm: Number(data.distanceKm) || 0,
      schedule: data.schedule || '',
      meetingPeriod: data.meetingPeriod || '',
      meetingTime: data.meetingTime || '',
      startCoordinates: data.startCoordinates || null,
      destinationCoordinates: data.destinationCoordinates || null,
      routeNote: 'Approved route shared with registered Sevaks only.',
      routeSegments: [{
        day: 1,
        from: data.startCity.trim(),
        to: data.destination.trim(),
        fromCoordinates: data.startCoordinates || null,
        toCoordinates: data.destinationCoordinates || null,
        km: Number(data.distanceKm) || 0,
      }],
    };
    const next = audit(
      { ...s, vihars: [vihar, ...s.vihars], counters: { ...s.counters, vihar: n + 1 } },
      `Vihar submitted for approval: ${vihar.title}`
    );
    setState(next);
    return vihar;
  };

  const setViharApproval = (viharId, approvalStatus) => {
    const s = stateRef.current;
    const v = s.vihars.find((x) => x.id === viharId);
    if (!v) return;
    const next = audit(
      {
        ...s,
        vihars: s.vihars.map((x) => x.id === viharId ? { ...x, approvalStatus, status: approvalStatus === 'approved' ? x.status : 'planned' } : x),
      },
      `Vihar ${approvalStatus}: ${v.title}`
    );
    setState(next);
  };

  const deleteVihar = (viharId) => {
    const s = stateRef.current;
    const v = s.vihars.find((x) => x.id === viharId);
    if (!v) return { ok: false, error: 'Vihar not found' };
    
    // Remove related registrations and attendance
    const next = audit(
      {
        ...s,
        vihars: s.vihars.filter((x) => x.id !== viharId),
        registrations: s.registrations.filter((r) => r.viharId !== viharId),
        attendance: s.attendance.filter((a) => a.viharId !== viharId),
      },
      `Vihar deleted: ${v.title}`
    );
    setState(next);
    return { ok: true };
  };

  // ---------- Registration (unique per user+vihar) ----------
  const registerForVihar = (viharId, userId) => {
    const s = stateRef.current;
    if (s.registrations.some((r) => r.viharId === viharId && r.userId === userId)) {
      return { ok: false, error: 'You are already registered for this Vihar.' };
    }
    const n = s.counters.reg;
    const reg = { id: nextId('REG', n), viharId, userId, createdAt: todayISO() };
    setState({ ...s, registrations: [...s.registrations, reg], counters: { ...s.counters, reg: n + 1 } });
    return { ok: true };
  };

  const isRegistered = (viharId, userId) =>
    state.registrations.some((r) => r.viharId === viharId && r.userId === userId);

  const sevaksForVihar = (viharId) =>
    state.registrations.filter((r) => r.viharId === viharId).map((r) => userById(r.userId)).filter(Boolean);

  // ---------- Attendance (only registered Sevaks, once per day) ----------
  const markAttendance = (viharId, userId, punctual = true) => {
    const s = stateRef.current;
    const date = todayISO();
    if (!s.registrations.some((r) => r.viharId === viharId && r.userId === userId)) {
      return { ok: false, error: 'Only registered Sevaks can check in for this Vihar.' };
    }
    if (s.attendance.some((a) => a.viharId === viharId && a.userId === userId && a.date === date)) {
      return { ok: false, error: 'Attendance already marked for today.' };
    }
    const n = s.counters.att;
    const att = { id: nextId('ATT', n), viharId, userId, date, verified: true, punctual };
    setState({ ...s, attendance: [att, ...s.attendance], counters: { ...s.counters, att: n + 1 } });
    return { ok: true };
  };

  // ---------- Announcements ----------
  const addAnnouncement = (title, body, createdBy, audience = 'All Users') => {
    const s = stateRef.current;
    const n = s.counters.ann;
    const ann = { id: nextId('ANN', n), title: title.trim(), body: body.trim(), createdAt: todayISO(), createdBy, audience };
    const next = audit(
      { ...s, announcements: [ann, ...s.announcements], counters: { ...s.counters, ann: n + 1 } },
      `Announcement published: ${ann.title}`
    );
    setState(next);
  };

  const setUserStatus = (userId, status) => {
    const s = stateRef.current;
    const u = userById(userId);
    const next = audit(
      { ...s, users: s.users.map((x) => x.id === userId ? { ...x, status } : x) },
      `User ${status}: ${u ? u.name : userId}`
    );
    setState(next);
  };

  const resetDemoData = async () => {
    await AsyncStorage.removeItem(STORAGE_KEY).catch(() => {});
    setState(buildSeedState());
    setCurrentUserId('USER001');
  };

  // ---------- Derived: seva points & Top 3 ----------
  const pointsForUser = (userId) => {
    const mine = state.attendance.filter((a) => a.userId === userId && a.verified);
    const punctualCount = mine.filter((a) => a.punctual).length;
    return {
      attendanceCount: mine.length,
      punctualCount,
      points: mine.length * POINTS.ATTENDANCE + punctualCount * POINTS.PUNCTUAL_BONUS,
    };
  };

  const leaderboard = useMemo(() => {
    return state.users
      .filter((u) => u.role === ROLES.SEVAK || u.role === ROLES.SANGH_COORDINATOR || u.role === ROLES.CITY_COORDINATOR)
      .map((u) => ({ user: u, ...pointsForUser(u.id) }))
      .sort((a, b) => b.points - a.points || b.attendanceCount - a.attendanceCount)
      .map((r, i) => ({ ...r, rank: i + 1 }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.users, state.attendance]);

  const value = {
    state, currentUser, loaded,
    userById, sanghById,
    loginWithMobile, registerSevak, logout,
    createVihar, setViharApproval, deleteVihar,
    registerForVihar, isRegistered, sevaksForVihar,
    markAttendance, addAnnouncement, setUserStatus, resetDemoData,
    pointsForUser, leaderboard,
  };

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useApp() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
