import React, { useEffect, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet, Alert, Linking, TextInput } from 'react-native';
import { COLORS, FONTS, canManageVihar, formatDate, todayISO } from '../theme';
import { useApp } from '../store/AppContext';
import { Avatar, Badge, EmptyState, Field, PrimaryButton, SecondaryButton, StatusBadge } from '../components/ui';
import { PlacePicker } from '../components/PlacePicker';
import { getWalkingDistanceKm } from '../services/mapServices';

// Module 2+3 - Vihar list
export function ViharListScreen({ navigate }) {
  const { state, currentUser } = useApp();
  const [filter, setFilter] = useState('approved');
  const filtered = state.vihars.filter((v) => filter === 'all' ? true : v.approvalStatus === filter);

  return (
    <ScrollView style={{ flex: 1, backgroundColor: COLORS.creamLight }} contentContainerStyle={{ paddingBottom: 28 }}>
      <View style={styles.pad}>
        <Text style={styles.h1}>Vihar Updates</Text>
        <Text style={styles.sub}>Approved routes & schedules. Exact movement details are shared with registered Sevaks only, with the Sangh's permission.</Text>
      </View>
      <View style={styles.chips}>
        {[['approved', 'Approved'], ['pending', 'Pending Approval'], ['rejected', 'Rejected'], ['all', 'All']].map(([k, label]) => (
          <TouchableOpacity key={k} style={[styles.chip, filter === k && styles.chipActive]} onPress={() => setFilter(k)} accessibilityRole="button" accessibilityState={{ selected: filter === k }} accessibilityLabel={label}>
            <Text style={[styles.chipText, filter === k && { color: COLORS.onPrimary }]}>{label}</Text>
          </TouchableOpacity>
        ))}
      </View>
      {canManageVihar(currentUser?.role) && (
        <View style={{ paddingHorizontal: 16, marginBottom: 12 }}>
          <PrimaryButton title="+  Create / Submit New Vihar" onPress={() => navigate('createVihar')} style={styles.actionBtn} />
        </View>
      )}
      {filtered.length === 0 && <EmptyState title="No Vihar records here yet" body="Approved Vihar updates will appear here after verification by an authorized administrator." />}
      {filtered.map((v) => (
        <TouchableOpacity key={v.id} style={styles.card} onPress={() => navigate('viharDetail', { viharId: v.id })} accessibilityRole="button" accessibilityLabel={`${v.title}, view details`} activeOpacity={0.85}>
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
  const { state, currentUser, userById, sanghById, registerForVihar, isRegistered, markAttendance, deleteVihar, setViharApproval } = useApp();
  const v = state.vihars.find((x) => x.id === viharId);
  const [msg, setMsg] = useState('');
  if (!v) return <View style={{ flex: 1, backgroundColor: COLORS.creamLight }}><EmptyState title="Vihar not found" /></View>;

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

  const doApprove = () => {
    Alert.alert(
      'Approve Vihar',
      `Approve "${v.title}" for public registration?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Approve',
          onPress: () => {
            setViharApproval(v.id, 'approved');
            setMsg('✅ Vihar approved and published!');
          },
        },
      ]
    );
  };

  const doReject = () => {
    Alert.alert(
      'Reject Vihar',
      `Reject "${v.title}"? This can be changed later.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Reject',
          style: 'destructive',
          onPress: () => {
            setViharApproval(v.id, 'rejected');
            setMsg('⚠️ Vihar rejected.');
          },
        },
      ]
    );
  };

  const doDelete = () => {
    Alert.alert(
      'Delete Vihar',
      `Permanently delete "${v.title}"? This will remove all registrations and attendance records. This cannot be undone.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            const res = deleteVihar(v.id);
            if (res.ok) {
              Alert.alert('Deleted', 'Vihar deleted successfully', [
                { text: 'OK', onPress: goBack },
              ]);
            } else {
              setMsg(res.error || 'Failed to delete');
            }
          },
        },
      ]
    );
  };

  return (
    <ScrollView style={{ flex: 1, backgroundColor: COLORS.creamLight }} contentContainerStyle={{ paddingBottom: 32 }}>
      <View style={styles.detailHero}>
        <TouchableOpacity onPress={goBack} accessibilityRole="button" accessibilityLabel="Back" hitSlop={8}><Text style={styles.backOnDark}>← Back</Text></TouchableOpacity>
        <Text style={styles.detailTitle}>{v.title}</Text>
        <Text style={styles.detailRoute}>{v.startCity} → {v.destination}</Text>
        <View style={{ flexDirection: 'row', marginTop: 10, flexWrap: 'wrap' }}>
          <StatusBadge status={v.approvalStatus} /><View style={{ width: 8 }} />
          <Badge text={v.status} color={COLORS.onPrimary} bg={COLORS.primaryDeep} /><View style={{ width: 8 }} />
          <Badge text={sanghById(v.sanghId)?.name || v.sanghId} color={COLORS.ink} bg={COLORS.creamDeep} />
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
              <View style={[styles.dayDot, i === 0 && styles.dayDotFirst]}><Text style={{ color: COLORS.onPrimary, fontFamily: FONTS.bold, fontSize: 11, lineHeight: 14 }}>{r.day}</Text></View>
              <View style={{ flex: 1 }}>
                <Text style={styles.segRoute}>{r.from} → {r.to}</Text>
                <Text style={styles.meta}>Day {r.day} • {r.km} km</Text>
              </View>
            </View>
          ))}
          <Text style={styles.total}>Total distance: {totalKm} km</Text>
          {v.approvalStatus === 'approved' &&
            (registered || canManageVihar(currentUser?.role)) &&
            v.startCoordinates && v.destinationCoordinates && (
            <SecondaryButton
              title="Open walking route in Google Maps"
              onPress={async () => {
                const origin = `${v.startCoordinates.latitude},${v.startCoordinates.longitude}`;
                const destination = `${v.destinationCoordinates.latitude},${v.destinationCoordinates.longitude}`;
                const url = `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(origin)}&destination=${encodeURIComponent(destination)}&travelmode=walking`;
                try {
                  await Linking.openURL(url);
                } catch {
                  Alert.alert('Could not open Google Maps', 'Check that a browser or maps app is available on this device.');
                }
              }}
              style={{ marginTop: 12 }}
            />
          )}
          <Text style={styles.note}>🔒 {v.routeNote} Exact live movement is restricted to approved, registered Sevaks.</Text>
        </View>

        <View style={styles.card2}>
          <Text style={styles.cardH}>🙏 Participating Sevaks ({sevaks.length})</Text>
          {sevaks.length === 0 && <Text style={styles.meta}>No Sevaks registered yet. Be the first to register.</Text>}
          {sevaks.map((s) => (
            <View key={s.id} style={{ flexDirection: 'row', alignItems: 'center', marginVertical: 5 }}>
              <Avatar name={s.name} size={34} color={COLORS.primaryDeep} />
              <View style={{ marginLeft: 10 }}>
                <Text style={{ fontFamily: FONTS.medium, fontSize: 14, lineHeight: 19, color: COLORS.ink }}>{s.name}</Text>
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
              <PrimaryButton title="✓  Check In Today's Attendance (Verified Seva)" onPress={doCheckin} style={styles.actionBtn} />
            )}
          </>
        ) : (
          <PrimaryButton title="Register as Vihar Sevak for this Vihar" onPress={doRegister} style={styles.actionBtn} />
        )}
        <View style={{ height: 10 }} />
        <SecondaryButton title="View My Digital Sevak ID" onPress={() => navigate('idcard')} style={styles.actionBtn} />
        
        {canManageVihar(currentUser?.role) && (
          <>
            <View style={{ height: 16 }} />
            <Text style={[styles.cardH, { marginBottom: 8 }]}>🛡️ Admin Controls</Text>
            {v.approvalStatus === 'pending' && (
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <View style={{ flex: 1 }}>
                  <PrimaryButton title="✓ Approve" onPress={doApprove} style={styles.actionBtn} />
                </View>
                <View style={{ flex: 1 }}>
                  <SecondaryButton title="✕ Reject" onPress={doReject} style={[styles.actionBtn, { borderColor: '#d32f2f' }]} />
                </View>
              </View>
            )}
            <View style={{ height: 8 }} />
            <TouchableOpacity
              onPress={doDelete}
              style={{
                padding: 14,
                borderRadius: 8,
                borderWidth: 1.5,
                borderColor: '#d32f2f',
                backgroundColor: '#ffebee',
              }}
              accessibilityRole="button"
              accessibilityLabel="Delete Vihar"
            >
              <Text style={{ fontFamily: FONTS.semibold, fontSize: 15, color: '#d32f2f', textAlign: 'center' }}>
                🗑️ Delete Vihar
              </Text>
            </TouchableOpacity>
          </>
        )}
      </View>
    </ScrollView>
  );
}

// Create Vihar (Coordinators only)
export function CreateViharScreen({ navigate, goBack }) {
  const { state, currentUser, createVihar } = useApp();
  const [title, setTitle] = useState('');
  const [startCity, setStartCity] = useState(currentUser?.city || 'Shrirampur');
  const [startCoordinates, setStartCoordinates] = useState(null);
  const [destination, setDestination] = useState('');
  const [destinationCoordinates, setDestinationCoordinates] = useState(null);
  const [startDate, setStartDate] = useState(todayISO());
  const [endDate, setEndDate] = useState(todayISO());
  const [distanceKm, setDistanceKm] = useState('');
  const [meetingPeriod, setMeetingPeriod] = useState('');
  const [meetingPeriodOpen, setMeetingPeriodOpen] = useState(false);
  const [meetingTime, setMeetingTime] = useState('');
  const [walkingDistanceKm, setWalkingDistanceKm] = useState(null);
  const [routeLoading, setRouteLoading] = useState(false);
  const [routeError, setRouteError] = useState('');
  const [sanghId, setSanghId] = useState(state.sanghs[0]?.id || 'SANGH001');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!startCoordinates || !destinationCoordinates) {
      setWalkingDistanceKm(null);
      setRouteError('');
      setRouteLoading(false);
      return undefined;
    }

    let active = true;
    setWalkingDistanceKm(null);
    setRouteError('');
    setRouteLoading(true);
    getWalkingDistanceKm(startCoordinates, destinationCoordinates)
      .then((distance) => {
        if (active) setWalkingDistanceKm(distance);
      })
      .catch((routeRequestError) => {
        if (active) setRouteError(routeRequestError.message || 'Walking route is unavailable. Enter the distance manually.');
      })
      .finally(() => {
        if (active) setRouteLoading(false);
      });

    return () => { active = false; };
  }, [startCoordinates, destinationCoordinates]);

  if (!canManageVihar(currentUser?.role)) {
    return (
      <View style={{ flex: 1, backgroundColor: COLORS.creamLight, padding: 20 }}>
        <TouchableOpacity onPress={goBack} accessibilityRole="button" accessibilityLabel="Back" hitSlop={8}><Text style={styles.back}>← Back</Text></TouchableOpacity>
        <EmptyState emoji="🔒" title="Coordinators Only" body="Only authorized Sangh/City Coordinators and Admins can create or publish Vihar updates. Log in with a coordinator account (see demo accounts on the login screen) or ask your Sangh to assign you this role." />
      </View>
    );
  }

  const submit = () => {
    if (!title.trim() || !startCity.trim() || !destination.trim()) {
      setError('Add a title, starting place, and destination.');
      return;
    }
    if (!meetingPeriod) {
      setError('Choose a meeting period before submitting.');
      return;
    }
    const schedule = [meetingPeriod, meetingTime.trim()].filter(Boolean).join(' · ');
    const v = createVihar({
      title,
      startCity,
      destination,
      startDate,
      endDate,
      distanceKm,
      schedule,
      meetingPeriod,
      meetingTime,
      startCoordinates,
      destinationCoordinates,
      sanghId,
    }, currentUser.id);
    Alert.alert('Submitted for Approval', `"${v.title}" has been submitted. An authorized administrator will verify it before it becomes visible for registration.`, [
      { text: 'View Status', onPress: () => navigate('viharDetail', { viharId: v.id }) },
    ]);
  };

  return (
    <ScrollView style={{ flex: 1, backgroundColor: COLORS.creamLight }} contentContainerStyle={{ padding: 18, paddingBottom: 32 }} keyboardShouldPersistTaps="handled">
      <TouchableOpacity onPress={goBack} accessibilityRole="button" accessibilityLabel="Back" hitSlop={8}><Text style={[styles.back, { marginBottom: 8 }]}>← Back</Text></TouchableOpacity>
      <Text style={styles.h1}>Create Vihar Update</Text>
      <Text style={styles.sub}>Add the route and meeting details. An administrator reviews it before it is published.</Text>
      {!!error && <Text style={styles.error}>{error}</Text>}
      <Field label="Vihar Title *" placeholder="e.g. Shrirampur to Rahata Vihar Seva" value={title} onChangeText={setTitle} />
      <Text style={styles.sectionTitle}>Route</Text>
      <PlacePicker
        label="Starting place *"
        placeholder="Search a city, address or landmark"
        value={startCity}
        onChangeText={(value) => { setStartCity(value); setStartCoordinates(null); }}
        selectedPlace={startCoordinates}
        onSelectPlace={setStartCoordinates}
      />
      <PlacePicker
        label="Destination *"
        placeholder="Search a city, address or landmark"
        value={destination}
        onChangeText={(value) => { setDestination(value); setDestinationCoordinates(null); }}
        selectedPlace={destinationCoordinates}
        onSelectPlace={setDestinationCoordinates}
      />
      <View style={styles.estimate}>
        {routeLoading ? (
          <Text style={styles.estimateText}>Finding a walking route…</Text>
        ) : walkingDistanceKm !== null ? (
          <>
            <Text style={styles.estimateText}>Walking estimate: {walkingDistanceKm} km</Text>
            <TouchableOpacity onPress={() => setDistanceKm(String(walkingDistanceKm))} accessibilityRole="button">
              <Text style={styles.estimateAction}>Use estimate</Text>
            </TouchableOpacity>
          </>
        ) : (
          <Text style={styles.estimateText}>Choose both map points to estimate walking distance.</Text>
        )}
      </View>
      {!!routeError && <Text style={styles.routeError}>{routeError}</Text>}
      <Text style={styles.distanceNote}>Map distance is an estimate; check the actual Vihar path with the Sangh.</Text>
      <Field label="Start Date (YYYY-MM-DD)" placeholder="2026-12-20" value={startDate} onChangeText={setStartDate} />
      <Field label="End Date (YYYY-MM-DD)" placeholder="2026-12-25" value={endDate} onChangeText={setEndDate} />
      <Field label="Distance (km)" placeholder="e.g. 18" keyboardType="number-pad" value={distanceKm} onChangeText={setDistanceKm} />
      <Text style={styles.sectionTitle}>Meeting</Text>
      <Text style={styles.fieldLabel}>Meeting period *</Text>
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityState={{ expanded: meetingPeriodOpen }}
        onPress={() => setMeetingPeriodOpen((open) => !open)}
        style={styles.selectButton}
      >
        <Text style={[styles.selectText, !meetingPeriod && styles.selectPlaceholder]}>
          {meetingPeriod || 'Choose morning, afternoon or evening'}
        </Text>
        <Text style={styles.selectChevron}>{meetingPeriodOpen ? '⌃' : '⌄'}</Text>
      </TouchableOpacity>
      {meetingPeriodOpen && (
        <View style={styles.selectOptions}>
          {['Morning', 'Afternoon', 'Evening'].map((period) => (
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityState={{ selected: meetingPeriod === period }}
              key={period}
              onPress={() => { setMeetingPeriod(period); setMeetingPeriodOpen(false); }}
              style={[styles.selectOption, meetingPeriod === period && styles.selectOptionActive]}
            >
              <Text style={[styles.selectText, meetingPeriod === period && styles.selectOptionTextActive]}>{period}</Text>
            </TouchableOpacity>
          ))}
        </View>
      )}
      <View style={styles.exactTime}>
        <Text style={styles.fieldLabel}>Exact time (optional)</Text>
        <TextInput
          accessibilityLabel="Exact meeting time"
          onChangeText={setMeetingTime}
          placeholder="e.g. 6:00 AM"
          placeholderTextColor={COLORS.faint}
          style={styles.timeInput}
          value={meetingTime}
        />
      </View>
      <Text style={[styles.meta, { marginBottom: 8 }]}>Sangh</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginBottom: 16 }}>
        {state.sanghs.map((s) => (
          <TouchableOpacity key={s.id} style={[styles.chip, sanghId === s.id && styles.chipActive]} onPress={() => setSanghId(s.id)} accessibilityRole="button" accessibilityState={{ selected: sanghId === s.id }} accessibilityLabel={s.name}>
            <Text style={[styles.chipText, sanghId === s.id && { color: COLORS.onPrimary }]}>{s.name}</Text>
          </TouchableOpacity>
        ))}
      </View>
      <PrimaryButton title="Submit for Admin Approval →" onPress={submit} style={styles.actionBtn} />
    </ScrollView>
  );
}

// Editorial system (DESIGN.md): creamLight ground, white 12px cards with a
// beige-deep hairline, 8px controls, Newsreader display over Inter body.
// Orange text/actions use primaryDeep (#cc3a05) — white-on-primary (#fa520f)
// and lighter orange text fails contrast at label sizes.
const styles = StyleSheet.create({
  pad: { padding: 16 },
  actionBtn: { borderRadius: 8 },
  back: { fontFamily: FONTS.bold, fontSize: 14, lineHeight: 19, color: COLORS.primaryDeep },
  backOnDark: { fontFamily: FONTS.bold, fontSize: 14, lineHeight: 19, color: COLORS.sunshine },
  h1: { fontFamily: FONTS.display, fontSize: 28, lineHeight: 34, letterSpacing: -0.3, color: COLORS.ink, paddingTop: 18 },
  sub: { fontFamily: FONTS.regular, fontSize: 13, lineHeight: 19, color: COLORS.steel, marginTop: 6 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 16, marginVertical: 12 },
  chip: { minHeight: 44, justifyContent: 'center', borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.card, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 8, marginRight: 8, marginBottom: 8 },
  chipActive: { backgroundColor: COLORS.ink, borderColor: COLORS.ink },
  chipText: { fontFamily: FONTS.medium, fontSize: 13, lineHeight: 18, color: COLORS.ink },
  card: { backgroundColor: COLORS.card, marginHorizontal: 16, marginBottom: 12, borderRadius: 12, padding: 16, borderWidth: 1, borderColor: COLORS.border },
  cardTitle: { fontFamily: FONTS.medium, fontSize: 16, lineHeight: 21, color: COLORS.ink, flex: 1, paddingRight: 8 },
  route: { fontFamily: FONTS.medium, fontSize: 14, lineHeight: 19, color: COLORS.primaryDeep, marginTop: 8 },
  meta: { fontFamily: FONTS.regular, fontSize: 12, lineHeight: 17, color: COLORS.steel, marginTop: 4 },
  cta: { fontFamily: FONTS.bold, fontSize: 13, lineHeight: 18, color: COLORS.primaryDeep, marginTop: 10 },
  detailHero: { backgroundColor: COLORS.ink, padding: 20, paddingTop: 22, borderBottomLeftRadius: 12, borderBottomRightRadius: 12 },
  detailTitle: { fontFamily: FONTS.display, fontSize: 28, lineHeight: 34, letterSpacing: -0.3, color: COLORS.onPrimary, marginTop: 12 },
  detailRoute: { fontFamily: FONTS.medium, fontSize: 14, lineHeight: 19, color: COLORS.creamDeep, marginTop: 6 },
  card2: { backgroundColor: COLORS.card, borderRadius: 12, padding: 16, borderWidth: 1, borderColor: COLORS.border, marginBottom: 12 },
  cardH: { fontFamily: FONTS.display, fontSize: 18, lineHeight: 23, color: COLORS.ink, marginBottom: 8 },
  row: { fontFamily: FONTS.regular, fontSize: 13, lineHeight: 19, color: COLORS.ink, marginTop: 4 },
  segment: { flexDirection: 'row', alignItems: 'center', marginVertical: 7 },
  dayDot: { width: 28, height: 28, borderRadius: 8, backgroundColor: COLORS.ink, alignItems: 'center', justifyContent: 'center', marginRight: 12 },
  dayDotFirst: { backgroundColor: COLORS.primaryDeep },
  segRoute: { fontFamily: FONTS.medium, fontSize: 14, lineHeight: 19, color: COLORS.ink },
  total: { fontFamily: FONTS.bold, fontSize: 13, lineHeight: 18, color: COLORS.primaryDeep, marginTop: 10 },
  note: { fontFamily: FONTS.regular, fontSize: 12, lineHeight: 17, color: COLORS.steel, marginTop: 8 },
  noteBig: { fontFamily: FONTS.medium, backgroundColor: COLORS.amberBg, color: '#92400E', padding: 14, borderRadius: 12, borderWidth: 1, borderColor: COLORS.border, marginBottom: 12, fontSize: 13, lineHeight: 19 },
  done: { fontFamily: FONTS.bold, fontSize: 15, lineHeight: 20, color: COLORS.green, marginBottom: 10 },
  done2: { fontFamily: FONTS.medium, fontSize: 14, lineHeight: 19, color: COLORS.ink },
  msg: { fontFamily: FONTS.medium, backgroundColor: COLORS.greenBg, color: '#14532D', padding: 12, borderRadius: 12, fontSize: 13, lineHeight: 19, marginBottom: 12 },
  error: { fontFamily: FONTS.medium, backgroundColor: COLORS.redBg, color: '#991B1B', padding: 12, borderRadius: 8, fontSize: 13, lineHeight: 19, marginBottom: 14, marginTop: 10 },
  sectionTitle: { fontFamily: FONTS.display, color: COLORS.ink, fontSize: 19, lineHeight: 24, marginTop: 4, marginBottom: 12 },
  estimate: { minHeight: 42, borderRadius: 8, backgroundColor: COLORS.cream, paddingHorizontal: 12, paddingVertical: 9, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 },
  estimateText: { flex: 1, color: COLORS.ink, fontFamily: FONTS.medium, fontSize: 12, lineHeight: 17 },
  estimateAction: { color: COLORS.primaryDeep, fontFamily: FONTS.bold, fontSize: 12, lineHeight: 17, marginLeft: 8 },
  routeError: { color: '#991B1B', fontFamily: FONTS.medium, fontSize: 12, lineHeight: 17, marginTop: 6 },
  distanceNote: { color: COLORS.steel, fontFamily: FONTS.regular, fontSize: 11, lineHeight: 16, marginTop: 2, marginBottom: 14 },
  fieldLabel: { fontFamily: FONTS.bold, fontSize: 11, lineHeight: 14, letterSpacing: 1.2, textTransform: 'uppercase', color: COLORS.charcoal, marginBottom: 8 },
  selectButton: { minHeight: 48, paddingHorizontal: 14, borderWidth: 1, borderColor: '#c7c7c7', borderRadius: 8, backgroundColor: COLORS.card, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  selectText: { color: COLORS.ink, fontFamily: FONTS.regular, fontSize: 14, lineHeight: 19 },
  selectPlaceholder: { color: COLORS.faint },
  selectChevron: { color: COLORS.steel, fontFamily: FONTS.bold, fontSize: 19, lineHeight: 23, marginLeft: 8 },
  selectOptions: { marginTop: 5, marginBottom: 12, borderWidth: 1, borderColor: COLORS.border, borderRadius: 8, backgroundColor: COLORS.card, overflow: 'hidden' },
  selectOption: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 14, borderBottomWidth: 1, borderBottomColor: COLORS.border },
  selectOptionActive: { backgroundColor: COLORS.cream },
  selectOptionTextActive: { color: COLORS.primaryDeep, fontFamily: FONTS.bold },
  exactTime: { marginTop: 14, marginBottom: 16 },
  timeInput: { minHeight: 48, borderWidth: 1, borderColor: '#c7c7c7', borderRadius: 8, backgroundColor: COLORS.card, paddingHorizontal: 14, fontFamily: FONTS.regular, fontSize: 14, color: COLORS.ink },
});
