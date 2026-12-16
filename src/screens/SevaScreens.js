import React, { useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { COLORS, FONTS, canAdmin, formatDate, roleBadgeColor, todayISO } from '../theme';
import { useApp } from '../store/AppContext';
import { Avatar, Badge, EmptyState, PrimaryButton, RoleBadge, StatusBadge } from '../components/ui';

// Screen 4 - Digital Sevak ID (Module 6)
export function DigitalIdScreen({ goBack, fromTab }) {
  const { currentUser, pointsForUser } = useApp();
  const pts = pointsForUser(currentUser.id);
  const qrValue = `JVS|${currentUser.sevakId}|${currentUser.mobile}|${currentUser.name}|${currentUser.city}`;

  return (
    <ScrollView style={{ flex: 1, backgroundColor: COLORS.creamLight }} contentContainerStyle={{ padding: 18, paddingBottom: 36 }}>
      {!fromTab && <TouchableOpacity onPress={goBack} accessibilityRole="button" accessibilityLabel="Back" hitSlop={8}><Text style={styles.back}>← Back</Text></TouchableOpacity>}
      <Text style={styles.h1}>Digital Sevak ID</Text>
      <Text style={styles.sub}>Show this QR at Vihar assembly for verified attendance.</Text>

      {/* ID Card */}
      <View style={styles.idCard}>
        <View style={styles.idTop}>
          <Text style={styles.idLogo}>🪷 ॥ विहार सेवा ॥</Text>
          <Text style={styles.idApp}>JAIN VIHAR SEVA</Text>
        </View>
        <View style={{ flexDirection: 'row', marginTop: 16 }}>
          <Avatar name={currentUser.name} size={72} color={roleBadgeColor(currentUser.role)} />
          <View style={{ flex: 1, marginLeft: 14 }}>
            <Text style={styles.idName}>{currentUser.name}</Text>
            <Text style={styles.idMeta}>{currentUser.role}</Text>
            <Text style={styles.idMeta}>{currentUser.city}, {currentUser.state}</Text>
            <View style={{ marginTop: 8, flexDirection: 'row', flexWrap: 'wrap' }}>
              <StatusBadge status={currentUser.status} /><View style={{ width: 6 }} />
              <Badge text={`${pts.points} seva pts`} color={COLORS.primaryDeep} bg={COLORS.creamDeep} />
            </View>
          </View>
          <View style={styles.qrBox}><QRCode value={qrValue} size={92} /></View>
        </View>
        <View style={styles.idBottom}>
          <View>
            <Text style={styles.idLabel}>UNIQUE SEVAK ID</Text>
            <Text style={styles.idValue}>{currentUser.sevakId}</Text>
          </View>
          <View>
            <Text style={styles.idLabel}>MOBILE</Text>
            <Text style={styles.idValue}>+91 {currentUser.mobile}</Text>
          </View>
        </View>
        <Text style={styles.verifyHint}>QR verifies: {currentUser.sevakId} • {currentUser.status}</Text>
      </View>

      <View style={styles.infoCard}>
        <Text style={styles.infoH}>How verification works</Text>
        <Text style={styles.infoText}>1. Coordinator scans your QR at assembly.{'\n'}2. Attendance is marked verified — only then it counts in Seva History & Top 3.{'\n'}3. Your ID number is unique and cannot be duplicated.</Text>
      </View>
      <Text style={styles.privacy}>🔒 Private identity details are never shown publicly. Only your name, city, role and points appear in community lists.</Text>
    </ScrollView>
  );
}

// Module 7 - Attendance
export function AttendanceScreen({ goBack, fromTab, navigate }) {
  const { state, currentUser, userById, markAttendance, isRegistered } = useApp();
  const [msg, setMsg] = useState('');
  const today = todayISO();
  const myAtt = state.attendance.filter(a => a.userId === currentUser.id).sort((a, b) => b.date.localeCompare(a.date));
  const approved = state.vihars.filter(v => v.approvalStatus === 'approved');

  const checkIn = (viharId) => {
    const res = markAttendance(viharId, currentUser.id, true);
    setMsg(res.ok ? '✅ Attendance verified for today (+12 pts with punctuality bonus).' : res.error);
  };

  return (
    <ScrollView style={{ flex: 1, backgroundColor: COLORS.creamLight }} contentContainerStyle={{ padding: 18, paddingBottom: 36 }}>
      {!fromTab && <TouchableOpacity onPress={goBack} accessibilityRole="button" accessibilityLabel="Back" hitSlop={8}><Text style={styles.back}>← Back</Text></TouchableOpacity>}
      <Text style={styles.h1}>Attendance</Text>
      <Text style={styles.sub}>Daily participation — only verified attendance counts toward seva records.</Text>
      {!!msg && <Text style={styles.msg}>{msg}</Text>}

      <Text style={styles.section}>Check in today ({formatDate(today)})</Text>
      {approved.map((v) => {
        const done = state.attendance.some(a => a.viharId === v.id && a.userId === currentUser.id && a.date === today);
        const reg = isRegistered(v.id, currentUser.id);
        return (
          <View key={v.id} style={styles.rowCard}>
            <View style={{ flex: 1 }}>
              <Text style={styles.rowTitle}>{v.title}</Text>
              <Text style={styles.meta}>{v.startCity} → {v.destination}</Text>
              <Text style={styles.meta}>{reg ? '✅ Registered' : 'Not registered yet'}</Text>
            </View>
            {done ? <Badge text="Verified ✓" color={COLORS.green} bg={COLORS.greenBg} />
              : reg ? <PrimaryButton small title="Check In" onPress={() => checkIn(v.id)} style={styles.actionBtn} />
              : <TouchableOpacity onPress={() => navigate('viharDetail', { viharId: v.id })} accessibilityRole="button" accessibilityLabel={`Register for ${v.title}`} hitSlop={8}><Text style={styles.link}>Register ›</Text></TouchableOpacity>}
          </View>
        );
      })}

      <Text style={styles.section}>My Attendance History ({myAtt.length} verified days)</Text>
      {myAtt.length === 0 && <EmptyState title="No attendance yet" body="Register for a Vihar and check in on the day of seva to build your verified history." />}
      {myAtt.map((a) => {
        const v = state.vihars.find(x => x.id === a.viharId);
        return (
          <View key={a.id} style={styles.rowCard}>
            <Text style={{ fontSize: 22 }}>✅</Text>
            <View style={{ flex: 1, marginLeft: 12 }}>
              <Text style={styles.rowTitle}>{v ? v.title : a.viharId}</Text>
              <Text style={styles.meta}>{formatDate(a.date)} {a.punctual ? '• Punctual ✓ (+2 bonus)' : ''}</Text>
            </View>
            <Badge text="+12 pts" color={COLORS.primaryDeep} bg={COLORS.creamDeep} />
          </View>
        );
      })}
    </ScrollView>
  );
}

// Module 8 - Notifications / Announcements
export function NotificationsScreen({ goBack, fromTab }) {
  const { state, userById } = useApp();
  return (
    <ScrollView style={{ flex: 1, backgroundColor: COLORS.creamLight }} contentContainerStyle={{ padding: 18, paddingBottom: 36 }}>
      {!fromTab && <TouchableOpacity onPress={goBack} accessibilityRole="button" accessibilityLabel="Back" hitSlop={8}><Text style={styles.back}>← Back</Text></TouchableOpacity>}
      <Text style={styles.h1}>Notifications</Text>
      <Text style={styles.sub}>Announcements from Sanghs & coordinators. Push notifications via Firebase Cloud Messaging arrive in Phase 2.</Text>
      {state.announcements.length === 0 && <EmptyState title="No notifications yet" />}
      {state.announcements.map((a) => (
        <View key={a.id} style={styles.annCard}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text style={styles.annDate}>{formatDate(a.createdAt)}</Text>
            <Badge text={a.audience} color={COLORS.primaryDeep} bg={COLORS.creamDeep} />
          </View>
          <Text style={styles.annTitle}>{a.title}</Text>
          <Text style={styles.infoText}>{a.body}</Text>
          <Text style={styles.meta}>By {userById(a.createdBy)?.name || a.createdBy}</Text>
        </View>
      ))}
    </ScrollView>
  );
}

// Module 4 - Sadhu-Sadhviji (approved info only)
export function SaintsScreen({ goBack }) {
  const { state } = useApp();
  return (
    <ScrollView style={{ flex: 1, backgroundColor: COLORS.creamLight }} contentContainerStyle={{ padding: 18, paddingBottom: 36 }}>
      <TouchableOpacity onPress={goBack} accessibilityRole="button" accessibilityLabel="Back" hitSlop={8}><Text style={styles.back}>← Back</Text></TouchableOpacity>
      <Text style={styles.h1}>Sadhu-Sadhviji</Text>
      <Text style={styles.sub}>Only Sangh-approved profiles are shown here. Exact route/movement information is restricted to approved users with the relevant Sangh's permission.</Text>
      {state.saints.filter(s => s.status === 'approved').map((s) => (
        <View key={s.id} style={styles.rowCard}>
          <Avatar name={s.name} size={48} color={COLORS.charcoal} />
          <View style={{ flex: 1, marginLeft: 12 }}>
            <Text style={styles.rowTitle}>{s.name}</Text>
            <Text style={styles.meta}>{s.order} • {s.city}</Text>
            <Text style={styles.meta}>{s.note}</Text>
          </View>
          <StatusBadge status="approved" />
        </View>
      ))}
      <Text style={styles.section}>Approved Sanghs</Text>
      {state.sanghs.map((s) => (
        <View key={s.id} style={styles.rowCard}>
          <Text style={{ fontSize: 24 }}>🏛️</Text>
          <View style={{ flex: 1, marginLeft: 12 }}>
            <Text style={styles.rowTitle}>{s.name}</Text>
            <Text style={styles.meta}>{s.city}, {s.state} • Coordinator: {s.coordinator}</Text>
          </View>
          <StatusBadge status={s.status} />
        </View>
      ))}
    </ScrollView>
  );
}

// Module 5 - Sevak Registration list
export function SevaksScreen({ goBack }) {
  const { state, currentUser, pointsForUser, setUserStatus } = useApp();
  const sevaks = state.users.filter(u => u.role === 'Vihar Sevak' || u.role === 'Sangh Coordinator');
  return (
    <ScrollView style={{ flex: 1, backgroundColor: COLORS.creamLight }} contentContainerStyle={{ padding: 18, paddingBottom: 36 }}>
      <TouchableOpacity onPress={goBack} accessibilityRole="button" accessibilityLabel="Back" hitSlop={8}><Text style={styles.back}>← Back</Text></TouchableOpacity>
      <Text style={styles.h1}>Registered Sevaks</Text>
      <Text style={styles.sub}>{sevaks.length} Sevaks • Private numbers are hidden from public lists.</Text>
      {sevaks.map((u) => {
        const pts = pointsForUser(u.id);
        return (
          <View key={u.id} style={styles.rowCard}>
            <Avatar name={u.name} size={44} color={COLORS.primaryDeep} />
            <View style={{ flex: 1, marginLeft: 12 }}>
              <Text style={styles.rowTitle}>{u.name}</Text>
              <Text style={styles.meta}>{u.city} • {u.sevakId} • {pts.attendanceCount} days • {pts.points} pts</Text>
              <View style={{ flexDirection: 'row', marginTop: 6 }}><RoleBadge role={u.role} /><View style={{ width: 6 }} /><StatusBadge status={u.status} /></View>
              {canAdmin(currentUser.role) && u.status === 'pending' && (
                <TouchableOpacity onPress={() => setUserStatus(u.id, 'approved')} accessibilityRole="button" accessibilityLabel={`Approve ${u.name}`} hitSlop={8}><Text style={styles.link}>Approve Sevak ›</Text></TouchableOpacity>
              )}
            </View>
          </View>
        );
      })}
    </ScrollView>
  );
}

// Editorial system (DESIGN.md): creamLight ground, white 12px cards with a
// beige-deep hairline, 8px actions, Newsreader display over Inter body.
// Orange link/action text uses primaryDeep (#cc3a05); primary (#fa520f) and
// lighter orange text fails contrast at these sizes. The ID card sits on ink so its
// sunshine/creamDeep labels stay high-contrast (the old pink-on-red did not).
const styles = StyleSheet.create({
  actionBtn: { borderRadius: 8 },
  back: { fontFamily: FONTS.bold, color: COLORS.primaryDeep, marginBottom: 8, fontSize: 14, lineHeight: 19 },
  h1: { fontFamily: FONTS.display, fontSize: 28, lineHeight: 34, letterSpacing: -0.3, color: COLORS.ink },
  sub: { fontFamily: FONTS.regular, fontSize: 13, color: COLORS.steel, marginTop: 6, lineHeight: 19, marginBottom: 14 },
  section: { fontFamily: FONTS.display, fontSize: 20, lineHeight: 25, color: COLORS.ink, marginTop: 18, marginBottom: 10 },
  meta: { fontFamily: FONTS.regular, fontSize: 12, lineHeight: 17, color: COLORS.steel, marginTop: 3 },
  link: { fontFamily: FONTS.bold, fontSize: 13, lineHeight: 18, color: COLORS.primaryDeep, marginTop: 6 },
  msg: { fontFamily: FONTS.medium, backgroundColor: COLORS.greenBg, color: '#14532D', padding: 12, borderRadius: 12, fontSize: 13, lineHeight: 19, marginBottom: 12 },
  rowCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: COLORS.card, borderWidth: 1, borderColor: COLORS.border, borderRadius: 12, padding: 14, marginBottom: 10 },
  rowTitle: { fontFamily: FONTS.medium, fontSize: 15, lineHeight: 20, color: COLORS.ink },
  annCard: { backgroundColor: COLORS.card, borderRadius: 12, padding: 16, borderWidth: 1, borderColor: COLORS.border, marginBottom: 12 },
  annDate: { fontFamily: FONTS.mono, fontSize: 11, lineHeight: 15, letterSpacing: 0.6, color: COLORS.primaryDeep },
  annTitle: { fontFamily: FONTS.medium, fontSize: 16, lineHeight: 21, color: COLORS.ink, marginTop: 6 },
  infoCard: { backgroundColor: COLORS.card, borderRadius: 12, padding: 16, borderWidth: 1, borderColor: COLORS.border, marginTop: 16 },
  infoH: { fontFamily: FONTS.display, fontSize: 18, lineHeight: 23, color: COLORS.ink, marginBottom: 8 },
  infoText: { fontFamily: FONTS.regular, fontSize: 13, color: COLORS.steel, lineHeight: 19 },
  privacy: { fontFamily: FONTS.regular, fontSize: 12, color: COLORS.steel, marginTop: 14, lineHeight: 18 },
  idCard: { backgroundColor: COLORS.ink, borderRadius: 12, padding: 18, borderWidth: 1, borderColor: COLORS.ink },
  idTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.18)', paddingBottom: 10 },
  // Devanagari/lotus glyphs rely on platform font fallback — no custom family here.
  idLogo: { color: COLORS.sunshine, fontWeight: '700', fontSize: 15, lineHeight: 20 },
  idApp: { fontFamily: FONTS.bold, color: COLORS.onPrimary, fontSize: 11, lineHeight: 14, letterSpacing: 1 },
  idName: { fontFamily: FONTS.display, color: COLORS.onPrimary, fontSize: 22, lineHeight: 27 },
  idMeta: { fontFamily: FONTS.regular, color: COLORS.creamDeep, fontSize: 12, lineHeight: 17, marginTop: 3 },
  qrBox: { backgroundColor: '#fff', padding: 8, borderRadius: 8, borderWidth: 1, borderColor: COLORS.border },
  idBottom: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 16, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.18)', paddingTop: 12 },
  idLabel: { fontFamily: FONTS.bold, color: COLORS.sunshine, fontSize: 10, lineHeight: 13, letterSpacing: 1 },
  idValue: { fontFamily: FONTS.bold, color: COLORS.onPrimary, fontSize: 14, lineHeight: 19, marginTop: 3 },
  verifyHint: { fontFamily: FONTS.regular, color: COLORS.creamDeep, fontSize: 11, lineHeight: 15, marginTop: 10, textAlign: 'center' },
});
