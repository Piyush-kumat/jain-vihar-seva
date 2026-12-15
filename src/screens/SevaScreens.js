import React, { useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { COLORS, canAdmin, formatDate, roleBadgeColor, todayISO } from '../theme';
import { useApp } from '../store/AppContext';
import { Avatar, Badge, EmptyState, PrimaryButton, RoleBadge, StatusBadge } from '../components/ui';

// Screen 4 - Digital Sevak ID (Module 6)
export function DigitalIdScreen({ goBack, fromTab }) {
  const { currentUser, pointsForUser } = useApp();
  const pts = pointsForUser(currentUser.id);
  const qrValue = `JVS|${currentUser.sevakId}|${currentUser.mobile}|${currentUser.name}|${currentUser.city}`;

  return (
    <ScrollView style={{ flex: 1, backgroundColor: COLORS.cream }} contentContainerStyle={{ padding: 18, paddingBottom: 36 }}>
      {!fromTab && <TouchableOpacity onPress={goBack}><Text style={styles.back}>← Back</Text></TouchableOpacity>}
      <Text style={styles.h1}>Digital Sevak ID</Text>
      <Text style={styles.sub}>Show this QR at Vihar assembly for verified attendance.</Text>

      {/* ID Card */}
      <View style={styles.idCard}>
        <View style={styles.idTop}>
          <Text style={styles.idLogo}>🪷 ॥ विहार सेवा ॥</Text>
          <Text style={styles.idApp}>JAIN VIHAR SEVA</Text>
        </View>
        <View style={{ flexDirection: 'row', marginTop: 16 }}>
          <View style={[styles.photo, { backgroundColor: roleBadgeColor(currentUser.role) }]}>
            <Text style={{ color: '#fff', fontSize: 22, fontWeight: '900' }}>{currentUser.name.split(' ').map(w => w[0]).slice(0, 2).join('')}</Text>
          </View>
          <View style={{ flex: 1, marginLeft: 14 }}>
            <Text style={styles.idName}>{currentUser.name}</Text>
            <Text style={styles.idMeta}>{currentUser.role}</Text>
            <Text style={styles.idMeta}>{currentUser.city}, {currentUser.state}</Text>
            <View style={{ marginTop: 8, flexDirection: 'row', flexWrap: 'wrap' }}>
              <StatusBadge status={currentUser.status} /><View style={{ width: 6 }} />
              <Badge text={`${pts.points} seva pts`} color={COLORS.maroon} bg={COLORS.amberBg} />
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
    <ScrollView style={{ flex: 1, backgroundColor: COLORS.cream }} contentContainerStyle={{ padding: 18, paddingBottom: 36 }}>
      {!fromTab && <TouchableOpacity onPress={goBack}><Text style={styles.back}>← Back</Text></TouchableOpacity>}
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
              : reg ? <PrimaryButton small title="Check In" onPress={() => checkIn(v.id)} />
              : <TouchableOpacity onPress={() => navigate('viharDetail', { viharId: v.id })}><Text style={styles.link}>Register ›</Text></TouchableOpacity>}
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
            <Badge text="+12 pts" color={COLORS.maroon} bg={COLORS.amberBg} />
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
    <ScrollView style={{ flex: 1, backgroundColor: COLORS.cream }} contentContainerStyle={{ padding: 18, paddingBottom: 36 }}>
      {!fromTab && <TouchableOpacity onPress={goBack}><Text style={styles.back}>← Back</Text></TouchableOpacity>}
      <Text style={styles.h1}>Notifications</Text>
      <Text style={styles.sub}>Announcements from Sanghs & coordinators. Push notifications via Firebase Cloud Messaging arrive in Phase 2.</Text>
      {state.announcements.length === 0 && <EmptyState title="No notifications yet" />}
      {state.announcements.map((a) => (
        <View key={a.id} style={styles.annCard}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text style={styles.annDate}>{formatDate(a.createdAt)}</Text>
            <Badge text={a.audience} color={COLORS.saffron} bg={COLORS.amberBg} />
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
    <ScrollView style={{ flex: 1, backgroundColor: COLORS.cream }} contentContainerStyle={{ padding: 18, paddingBottom: 36 }}>
      <TouchableOpacity onPress={goBack}><Text style={styles.back}>← Back</Text></TouchableOpacity>
      <Text style={styles.h1}>Sadhu-Sadhviji</Text>
      <Text style={styles.sub}>Only Sangh-approved profiles are shown here. Exact route/movement information is restricted to approved users with the relevant Sangh's permission.</Text>
      {state.saints.filter(s => s.status === 'approved').map((s) => (
        <View key={s.id} style={styles.rowCard}>
          <Avatar name={s.name} size={48} color="#0E7490" />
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
    <ScrollView style={{ flex: 1, backgroundColor: COLORS.cream }} contentContainerStyle={{ padding: 18, paddingBottom: 36 }}>
      <TouchableOpacity onPress={goBack}><Text style={styles.back}>← Back</Text></TouchableOpacity>
      <Text style={styles.h1}>Registered Sevaks</Text>
      <Text style={styles.sub}>{sevaks.length} Sevaks • Private numbers are hidden from public lists.</Text>
      {sevaks.map((u) => {
        const pts = pointsForUser(u.id);
        return (
          <View key={u.id} style={styles.rowCard}>
            <Avatar name={u.name} size={44} color={COLORS.green} />
            <View style={{ flex: 1, marginLeft: 12 }}>
              <Text style={styles.rowTitle}>{u.name}</Text>
              <Text style={styles.meta}>{u.city} • {u.sevakId} • {pts.attendanceCount} days • {pts.points} pts</Text>
              <View style={{ flexDirection: 'row', marginTop: 6 }}><RoleBadge role={u.role} /><View style={{ width: 6 }} /><StatusBadge status={u.status} /></View>
              {canAdmin(currentUser.role) && u.status === 'pending' && (
                <TouchableOpacity onPress={() => setUserStatus(u.id, 'approved')}><Text style={styles.link}>Approve Sevak ›</Text></TouchableOpacity>
              )}
            </View>
          </View>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  back: { color: COLORS.maroon, fontWeight: '800', marginBottom: 8, fontSize: 15 },
  h1: { fontSize: 24, fontWeight: '900', color: COLORS.ink },
  sub: { fontSize: 13, color: COLORS.muted, marginTop: 6, lineHeight: 19, marginBottom: 14 },
  section: { fontSize: 16, fontWeight: '900', color: COLORS.ink, marginTop: 18, marginBottom: 10 },
  meta: { fontSize: 12, color: COLORS.muted, marginTop: 3 },
  link: { color: COLORS.saffron, fontWeight: '800', marginTop: 6 },
  msg: { backgroundColor: COLORS.greenBg, color: '#14532D', padding: 12, borderRadius: 12, fontWeight: '700', marginBottom: 12 },
  rowCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', borderWidth: 1, borderColor: COLORS.border, borderRadius: 16, padding: 14, marginBottom: 10 },
  rowTitle: { fontSize: 15, fontWeight: '800', color: COLORS.ink },
  annCard: { backgroundColor: '#fff', borderRadius: 16, padding: 16, borderWidth: 1, borderColor: COLORS.border, borderLeftWidth: 4, borderLeftColor: COLORS.saffron, marginBottom: 12 },
  annDate: { fontSize: 11, color: COLORS.saffron, fontWeight: '800' },
  annTitle: { fontSize: 16, fontWeight: '900', color: COLORS.ink, marginTop: 6 },
  infoCard: { backgroundColor: '#fff', borderRadius: 16, padding: 16, borderWidth: 1, borderColor: COLORS.border, marginTop: 16 },
  infoH: { fontSize: 15, fontWeight: '900', color: COLORS.ink, marginBottom: 8 },
  infoText: { fontSize: 13, color: COLORS.muted, lineHeight: 19 },
  privacy: { fontSize: 12, color: COLORS.muted, marginTop: 14, lineHeight: 18 },
  idCard: { backgroundColor: COLORS.maroonDark, borderRadius: 22, padding: 18, borderWidth: 1.5, borderColor: COLORS.gold },
  idTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.25)', paddingBottom: 10 },
  idLogo: { color: COLORS.gold, fontWeight: '900', fontSize: 15 },
  idApp: { color: '#fff', fontWeight: '800', fontSize: 11, letterSpacing: 1 },
  photo: { width: 72, height: 72, borderRadius: 16, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: '#fff' },
  idName: { color: '#fff', fontSize: 19, fontWeight: '900' },
  idMeta: { color: '#FECACA', fontSize: 12, marginTop: 3 },
  qrBox: { backgroundColor: '#fff', padding: 8, borderRadius: 12 },
  idBottom: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 16, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.25)', paddingTop: 12 },
  idLabel: { color: '#FCA5A5', fontSize: 10, fontWeight: '800', letterSpacing: 1 },
  idValue: { color: '#fff', fontWeight: '900', fontSize: 15, marginTop: 3 },
  verifyHint: { color: '#FDE68A', fontSize: 11, marginTop: 10, textAlign: 'center' },
});
