import React, { useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet, Alert } from 'react-native';
import { COLORS, canManageVihar, formatDate, todayISO } from '../theme';
import { useApp } from '../store/AppContext';
import { Avatar, Badge, EmptyState, Field, PrimaryButton, SecondaryButton, StatusBadge } from '../components/ui';

// Module 2+3 - Vihar list
export function ViharListScreen({ navigate }) {
  const { state, currentUser } = useApp();
  const [filter, setFilter] = useState('approved');
  const filtered = state.vihars.filter((v) => filter === 'all' ? true : v.approvalStatus === filter);

  return (
    <ScrollView style={{ flex: 1, backgroundColor: COLORS.cream }} contentContainerStyle={{ paddingBottom: 28 }}>
      <View style={styles.pad}>
        <Text style={styles.h1}>Vihar Updates</Text>
        <Text style={styles.sub}>Approved routes & schedules. Exact movement details are shared with registered Sevaks only, with the Sangh's permission.</Text>
      </View>
      <View style={styles.chips}>
        {[['approved', 'Approved'], ['pending', 'Pending Approval'], ['rejected', 'Rejected'], ['all', 'All']].map(([k, label]) => (
          <TouchableOpacity key={k} style={[styles.chip, filter === k && styles.chipActive]} onPress={() => setFilter(k)}>
            <Text style={[styles.chipText, filter === k && { color: '#fff' }]}>{label}</Text>
          </TouchableOpacity>
        ))}
      </View>
      {canManageVihar(currentUser?.role) && (
        <View style={{ paddingHorizontal: 16, marginBottom: 12 }}>
          <PrimaryButton title="+  Create / Submit New Vihar" onPress={() => navigate('createVihar')} />
        </View>
      )}
      {filtered.length === 0 && <EmptyState title="No Vihar records here yet" body="Approved Vihar updates will appear here after verification by an authorized administrator." />}
      {filtered.map((v) => (
        <TouchableOpacity key={v.id} style={styles.card} onPress={() => navigate('viharDetail', { viharId: v.id })}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <Text style={styles.cardTitle}>{v.title}</Text>
            <StatusBadge status={v.approvalStatus} />
          </View>
          <Text style={styles.route}>📍 {v.startCity} → 🏁 {v.destination}</Text>
          <Text style={styles.meta}>📅 {formatDate(v.startDate)} — {formatDate(v.endDate)} • 🛣️ {v.distanceKm} km • {v.status}</Text>
          <Text style={styles.meta}>🙏 {state.registrations.filter(r => r.viharId === v.id).length} Sevaks registered</Text>
          <Text style={styles.cta}>View details & route ›</Text>
        </TouchableOpacity>
      ))}
    </ScrollView>
  );
}

// Screen 3 - Vihar Details
export function ViharDetailScreen({ viharId, navigate, goBack }) {
  const { state, currentUser, userById, sanghById, registerForVihar, isRegistered, markAttendance } = useApp();
  const v = state.vihars.find((x) => x.id === viharId);
  const [msg, setMsg] = useState('');
  if (!v) return <View style={{ flex: 1, backgroundColor: COLORS.cream }}><EmptyState title="Vihar not found" /></View>;

  const registered = isRegistered(v.id, currentUser.id);
  const sevaks = state.registrations.filter(r => r.viharId === v.id).map(r => userById(r.userId)).filter(Boolean);
  const totalKm = (v.routeSegments || []).reduce((s, r) => s + (Number(r.km) || 0), 0) || v.distanceKm;
  const todayAtt = state.attendance.some(a => a.viharId === v.id && a.userId === currentUser.id && a.date === todayISO());
  const creator = userById(v.createdBy);

  const doRegister = () => {
    const res = registerForVihar(v.id, currentUser.id);
    if (res.ok) setMsg('✅ Registered! Please carry your Digital Sevak ID on the Vihar day.');
    else setMsg(res.error);
  };
  const doCheckin = () => {
    const res = markAttendance(v.id, currentUser.id, true);
    setMsg(res.ok ? '✅ Attendance verified for today. +12 seva points (10 + punctuality 2).' : res.error);
  };

  return (
    <ScrollView style={{ flex: 1, backgroundColor: COLORS.cream }} contentContainerStyle={{ paddingBottom: 32 }}>
      <View style={styles.detailHero}>
        <TouchableOpacity onPress={goBack}><Text style={{ color: '#fff', fontWeight: '800' }}>← Back</Text></TouchableOpacity>
        <Text style={styles.detailTitle}>{v.title}</Text>
        <Text style={styles.detailRoute}>{v.startCity} → {v.destination}</Text>
        <View style={{ flexDirection: 'row', marginTop: 10, flexWrap: 'wrap' }}>
          <StatusBadge status={v.approvalStatus} /><View style={{ width: 8 }} />
          <Badge text={v.status} color="#fff" bg={COLORS.saffron} /><View style={{ width: 8 }} />
          <Badge text={sanghById(v.sanghId)?.name || v.sanghId} color="#fff" bg="rgba(255,255,255,0.25)" />
        </View>
      </View>

      <View style={styles.pad}>
        {!!msg && <Text style={styles.msg}>{msg}</Text>}

        <View style={styles.card2}>
          <Text style={styles.cardH}>📅 Schedule</Text>
          <Text style={styles.row}>Dates: {formatDate(v.startDate)} — {formatDate(v.endDate)}</Text>
          <Text style={styles.row}>{v.schedule || 'Schedule to be confirmed by the Sangh.'}</Text>
          <Text style={styles.row}>Submitted by: {creator ? `${creator.name} (${creator.city})` : v.createdBy}</Text>
        </View>

        <View style={styles.card2}>
          <Text style={styles.cardH}>🛣️ Authorized Route & Distance</Text>
          {(v.routeSegments || []).map((r, i) => (
            <View key={i} style={styles.segment}>
              <View style={[styles.dayDot, i === 0 && { backgroundColor: COLORS.green }]}><Text style={{ color: '#fff', fontWeight: '800', fontSize: 11 }}>{r.day}</Text></View>
              <View style={{ flex: 1 }}>
                <Text style={styles.segRoute}>{r.from} → {r.to}</Text>
                <Text style={styles.meta}>Day {r.day} • {r.km} km</Text>
              </View>
            </View>
          ))}
          <Text style={styles.total}>Total distance: {totalKm} km</Text>
          <Text style={styles.note}>🔒 {v.routeNote} Exact live movement is restricted to approved, registered Sevaks.</Text>
        </View>

        <View style={styles.card2}>
          <Text style={styles.cardH}>🙏 Participating Sevaks ({sevaks.length})</Text>
          {sevaks.length === 0 && <Text style={styles.meta}>No Sevaks registered yet. Be the first to register.</Text>}
          {sevaks.map((s) => (
            <View key={s.id} style={{ flexDirection: 'row', alignItems: 'center', marginVertical: 5 }}>
              <Avatar name={s.name} size={34} color={COLORS.saffron} />
              <View style={{ marginLeft: 10 }}>
                <Text style={{ fontWeight: '700', color: COLORS.ink }}>{s.name}</Text>
                <Text style={styles.meta}>{s.city} • {s.sevakId}</Text>
              </View>
            </View>
          ))}
        </View>

        {v.approvalStatus !== 'approved' ? (
          <Text style={styles.noteBig}>⏳ This Vihar is {v.approvalStatus}. It will open for registration after verification by an authorized administrator.</Text>
        ) : registered ? (
          <>
            <Text style={styles.done}>✅ You are registered for this Vihar.</Text>
            {todayAtt ? (
              <Text style={styles.done2}>✅ Today's attendance is already verified.</Text>
            ) : (
              <PrimaryButton title="✓  Check In Today's Attendance (Verified Seva)" onPress={doCheckin} />
            )}
          </>
        ) : (
          <PrimaryButton title="Register as Vihar Sevak for this Vihar" onPress={doRegister} />
        )}
        <View style={{ height: 10 }} />
        <SecondaryButton title="View My Digital Sevak ID" onPress={() => navigate('idcard')} />
      </View>
    </ScrollView>
  );
}

// Create Vihar (Coordinators only)
export function CreateViharScreen({ navigate, goBack }) {
  const { state, currentUser, createVihar } = useApp();
  const [title, setTitle] = useState('');
  const [startCity, setStartCity] = useState(currentUser?.city || 'Shrirampur');
  const [destination, setDestination] = useState('');
  const [startDate, setStartDate] = useState(todayISO());
  const [endDate, setEndDate] = useState(todayISO());
  const [distanceKm, setDistanceKm] = useState('');
  const [schedule, setSchedule] = useState('');
  const [sanghId, setSanghId] = useState(state.sanghs[0]?.id || 'SANGH001');
  const [error, setError] = useState('');

  if (!canManageVihar(currentUser?.role)) {
    return (
      <View style={{ flex: 1, backgroundColor: COLORS.cream, padding: 20 }}>
        <TouchableOpacity onPress={goBack}><Text style={{ color: COLORS.maroon, fontWeight: '800' }}>← Back</Text></TouchableOpacity>
        <EmptyState emoji="🔒" title="Coordinators Only" body="Only authorized Sangh/City Coordinators and Admins can create or publish Vihar updates. Log in with a coordinator account (see demo accounts on the login screen) or ask your Sangh to assign you this role." />
      </View>
    );
  }

  const submit = () => {
    if (!title.trim() || !destination.trim()) { setError('Please enter Vihar title and destination.'); return; }
    const v = createVihar({ title, startCity, destination, startDate, endDate, distanceKm, schedule, sanghId }, currentUser.id);
    Alert.alert('Submitted for Approval', `"${v.title}" has been submitted. An authorized administrator will verify it before it becomes visible for registration.`, [
      { text: 'View Status', onPress: () => navigate('viharDetail', { viharId: v.id }) },
    ]);
  };

  return (
    <ScrollView style={{ flex: 1, backgroundColor: COLORS.cream }} contentContainerStyle={{ padding: 18, paddingBottom: 32 }} keyboardShouldPersistTaps="handled">
      <TouchableOpacity onPress={goBack}><Text style={{ color: COLORS.maroon, fontWeight: '800', marginBottom: 8 }}>← Back</Text></TouchableOpacity>
      <Text style={styles.h1}>Create Vihar Update</Text>
      <Text style={styles.sub}>Your entry goes to Pending Approval first — as per the platform's verification rules.</Text>
      {!!error && <Text style={styles.error}>{error}</Text>}
      <Field label="Vihar Title *" placeholder="e.g. Shrirampur to Rahata Vihar Seva" value={title} onChangeText={setTitle} />
      <Field label="Starting City *" value={startCity} onChangeText={setStartCity} />
      <Field label="Destination *" placeholder="Approved destination" value={destination} onChangeText={setDestination} />
      <Field label="Start Date (YYYY-MM-DD)" placeholder="2026-12-20" value={startDate} onChangeText={setStartDate} />
      <Field label="End Date (YYYY-MM-DD)" placeholder="2026-12-25" value={endDate} onChangeText={setEndDate} />
      <Field label="Distance (km)" placeholder="e.g. 18" keyboardType="number-pad" value={distanceKm} onChangeText={setDistanceKm} />
      <Field label="Daily Schedule" placeholder="e.g. Morning assembly 6:00 AM at Sangh Bhavan" value={schedule} onChangeText={setSchedule} />
      <Text style={[styles.meta, { marginBottom: 8 }]}>Sangh</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginBottom: 16 }}>
        {state.sanghs.map((s) => (
          <TouchableOpacity key={s.id} style={[styles.chip, sanghId === s.id && styles.chipActive]} onPress={() => setSanghId(s.id)}>
            <Text style={[styles.chipText, sanghId === s.id && { color: '#fff' }]}>{s.name}</Text>
          </TouchableOpacity>
        ))}
      </View>
      <PrimaryButton title="Submit for Admin Approval →" onPress={submit} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  pad: { padding: 16 },
  h1: { fontSize: 24, fontWeight: '900', color: COLORS.ink, paddingHorizontal: 16, paddingTop: 18 },
  sub: { fontSize: 13, color: COLORS.muted, paddingHorizontal: 16, marginTop: 6, lineHeight: 19 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 16, marginVertical: 12 },
  chip: { borderWidth: 1.5, borderColor: COLORS.border, backgroundColor: '#fff', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, marginRight: 8, marginBottom: 8 },
  chipActive: { backgroundColor: COLORS.maroon, borderColor: COLORS.maroon },
  chipText: { fontSize: 13, fontWeight: '700', color: COLORS.ink },
  card: { backgroundColor: '#fff', marginHorizontal: 16, marginBottom: 12, borderRadius: 18, padding: 16, borderWidth: 1, borderColor: COLORS.border },
  cardTitle: { fontSize: 16, fontWeight: '900', color: COLORS.ink, flex: 1, paddingRight: 8 },
  route: { fontSize: 14, fontWeight: '700', color: COLORS.maroon, marginTop: 8 },
  meta: { fontSize: 12, color: COLORS.muted, marginTop: 4 },
  cta: { color: COLORS.saffron, fontWeight: '800', marginTop: 10, fontSize: 13 },
  detailHero: { backgroundColor: COLORS.maroon, padding: 18, paddingTop: 22, borderBottomLeftRadius: 22, borderBottomRightRadius: 22 },
  detailTitle: { color: '#fff', fontSize: 22, fontWeight: '900', marginTop: 12 },
  detailRoute: { color: '#FDE68A', fontWeight: '700', marginTop: 6 },
  card2: { backgroundColor: '#fff', borderRadius: 18, padding: 16, borderWidth: 1, borderColor: COLORS.border, marginBottom: 12 },
  cardH: { fontSize: 15, fontWeight: '900', color: COLORS.ink, marginBottom: 8 },
  row: { fontSize: 13, color: COLORS.ink, marginTop: 4, lineHeight: 18 },
  segment: { flexDirection: 'row', alignItems: 'center', marginVertical: 7 },
  dayDot: { width: 28, height: 28, borderRadius: 14, backgroundColor: COLORS.saffron, alignItems: 'center', justifyContent: 'center', marginRight: 12 },
  segRoute: { fontWeight: '800', color: COLORS.ink, fontSize: 14 },
  total: { fontWeight: '900', color: COLORS.maroon, marginTop: 10 },
  note: { fontSize: 12, color: COLORS.muted, marginTop: 8, lineHeight: 17 },
  noteBig: { backgroundColor: COLORS.amberBg, color: '#92400E', padding: 14, borderRadius: 14, fontWeight: '700', marginBottom: 12, lineHeight: 19 },
  done: { fontSize: 15, fontWeight: '800', color: COLORS.green, marginBottom: 10 },
  done2: { fontSize: 14, fontWeight: '700', color: COLORS.ink },
  msg: { backgroundColor: COLORS.greenBg, color: '#14532D', padding: 12, borderRadius: 12, fontWeight: '700', marginBottom: 12 },
  error: { backgroundColor: COLORS.redBg, color: '#991B1B', padding: 12, borderRadius: 10, fontWeight: '600', marginBottom: 14, marginTop: 10 },
});
