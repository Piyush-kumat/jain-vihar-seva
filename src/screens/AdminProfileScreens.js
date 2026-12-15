import React, { useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet, Alert } from 'react-native';
import { COLORS, canAdmin, formatDate } from '../theme';
import { useApp } from '../store/AppContext';
import { Avatar, Badge, EmptyState, Field, PrimaryButton, RoleBadge, SecondaryButton, StatCard, StatusBadge } from '../components/ui';

// Screen 6 + Module 12 - Admin Dashboard
export function AdminScreen({ goBack, navigate }) {
  const { state, currentUser, setViharApproval, setUserStatus, addAnnouncement, resetDemoData, userById } = useApp();
  const [annTitle, setAnnTitle] = useState('');
  const [annBody, setAnnBody] = useState('');
  const [tab, setTab] = useState('approvals');

  if (!canAdmin(currentUser?.role)) {
    return (
      <View style={{ flex: 1, backgroundColor: COLORS.cream, padding: 20 }}>
        <TouchableOpacity onPress={goBack}><Text style={styles.back}>← Back</Text></TouchableOpacity>
        <EmptyState emoji="🔒" title="Admin Access Only" body="Only Super Admin, State Admin and City Coordinators can open the Admin Panel. Use a demo admin account from the login screen to explore it." />
      </View>
    );
  }

  const pendingVihars = state.vihars.filter(v => v.approvalStatus === 'pending');
  const pendingUsers = state.users.filter(u => u.status === 'pending');
  const publish = () => {
    if (!annTitle.trim() || !annBody.trim()) { Alert.alert('Missing details', 'Please write an announcement title and message.'); return; }
    addAnnouncement(annTitle, annBody, currentUser.id);
    setAnnTitle(''); setAnnBody('');
    Alert.alert('Published', 'Announcement published to all users.');
  };

  return (
    <ScrollView style={{ flex: 1, backgroundColor: COLORS.cream }} contentContainerStyle={{ padding: 18, paddingBottom: 36 }}>
      <TouchableOpacity onPress={goBack}><Text style={styles.back}>← Back</Text></TouchableOpacity>
      <Text style={styles.h1}>🛡️ Admin Panel</Text>
      <Text style={styles.sub}>Manage users, approve Vihar updates, verify attendance, send notifications and view reports. Sensitive actions (approvals, roles, Top-3) will move to secure backend functions in Phase 2.</Text>

      <View style={{ flexDirection: 'row' }}>
        <StatCard emoji="📿" value={state.vihars.length} label="Total Vihars" />
        <StatCard emoji="⏳" value={pendingVihars.length} label="Pending Vihars" />
        <StatCard emoji="👥" value={state.users.length} label="Users" />
        <StatCard emoji="✅" value={state.attendance.length} label="Attendance" />
      </View>

      <View style={styles.tabs}>
        {[['approvals', `Approvals (${pendingVihars.length + pendingUsers.length})`], ['users', 'Users'], ['announce', 'Announce'], ['audit', 'Audit Log']].map(([k, label]) => (
          <TouchableOpacity key={k} style={[styles.tab, tab === k && styles.tabActive]} onPress={() => setTab(k)}>
            <Text style={[styles.tabText, tab === k && { color: '#fff' }]}>{label}</Text>
          </TouchableOpacity>
        ))}
      </View>

      {tab === 'approvals' && (
        <>
          <Text style={styles.section}>Pending Vihar Updates</Text>
          {pendingVihars.length === 0 && <EmptyState title="All caught up ✓" body="New coordinator submissions will appear here for verification." />}
          {pendingVihars.map((v) => (
            <View key={v.id} style={styles.card}>
              <Text style={styles.cardTitle}>{v.title}</Text>
              <Text style={styles.meta}>{v.startCity} → {v.destination} • {formatDate(v.startDate)} • {v.distanceKm} km</Text>
              <Text style={styles.meta}>Submitted by {userById(v.createdBy)?.name || v.createdBy}</Text>
              <View style={{ flexDirection: 'row', marginTop: 12 }}>
                <View style={{ flex: 1, marginRight: 6 }}><PrimaryButton small title="✓ Approve" onPress={() => setViharApproval(v.id, 'approved')} /></View>
                <View style={{ flex: 1, marginLeft: 6 }}><SecondaryButton small danger title="Reject" onPress={() => setViharApproval(v.id, 'rejected')} /></View>
              </View>
              <TouchableOpacity onPress={() => navigate('viharDetail', { viharId: v.id })}><Text style={styles.link}>Preview Vihar ›</Text></TouchableOpacity>
            </View>
          ))}
          <Text style={styles.section}>Pending Sevak Approvals</Text>
          {pendingUsers.length === 0 && <Text style={styles.meta}>No pending users.</Text>}
          {pendingUsers.map((u) => (
            <View key={u.id} style={styles.rowCard}>
              <Avatar name={u.name} size={40} />
              <View style={{ flex: 1, marginLeft: 10 }}>
                <Text style={styles.rowTitle}>{u.name}</Text>
                <Text style={styles.meta}>{u.city} • {u.role} • +91 {u.mobile}</Text>
              </View>
              <PrimaryButton small title="Approve" onPress={() => setUserStatus(u.id, 'approved')} />
            </View>
          ))}
        </>
      )}

      {tab === 'users' && (
        <>
          <Text style={styles.section}>All Users ({state.users.length})</Text>
          {state.users.map((u) => (
            <View key={u.id} style={styles.rowCard}>
              <Avatar name={u.name} size={40} />
              <View style={{ flex: 1, marginLeft: 10 }}>
                <Text style={styles.rowTitle}>{u.name}</Text>
                <Text style={styles.meta}>{u.city} • {u.sevakId} • +91 {u.mobile}</Text>
                <View style={{ flexDirection: 'row', marginTop: 5 }}><RoleBadge role={u.role} /><View style={{ width: 6 }} /><StatusBadge status={u.status} /></View>
              </View>
              {u.status === 'pending' && <PrimaryButton small title="Approve" onPress={() => setUserStatus(u.id, 'approved')} />}
            </View>
          ))}
        </>
      )}

      {tab === 'announce' && (
        <>
          <Text style={styles.section}>Publish Announcement / Notification</Text>
          <Field label="Title" placeholder="e.g. Tomorrow's assembly at 6 AM" value={annTitle} onChangeText={setAnnTitle} />
          <Field label="Message" placeholder="Write the announcement..." multiline value={annBody} onChangeText={setAnnBody} />
          <PrimaryButton title="Publish to All Users 📣" onPress={publish} />
          <Text style={styles.section}>Recent Announcements</Text>
          {state.announcements.slice(0, 4).map(a => (
            <View key={a.id} style={styles.card}><Text style={styles.cardTitle}>{a.title}</Text><Text style={styles.meta}>{formatDate(a.createdAt)} • {a.body}</Text></View>
          ))}
        </>
      )}

      {tab === 'audit' && (
        <>
          <Text style={styles.section}>Audit History</Text>
          <Text style={styles.meta}>Every important administrative change is recorded here (and in Firestore audit_log in Phase 2).</Text>
          {state.auditLog.map((a, i) => (
            <View key={a.id || i} style={styles.rowCard}>
              <Text style={{ fontSize: 18 }}>🧾</Text>
              <View style={{ flex: 1, marginLeft: 10 }}><Text style={styles.rowTitle}>{a.text}</Text><Text style={styles.meta}>{formatDate(a.at)}</Text></View>
            </View>
          ))}
          <View style={{ marginTop: 18 }}>
            <SecondaryButton danger title="Reset Demo Data" onPress={() => Alert.alert('Reset demo data?', 'All pilot changes will be cleared and seed data restored.', [{ text: 'Cancel' }, { text: 'Reset', style: 'destructive', onPress: resetDemoData }])} />
          </View>
        </>
      )}
    </ScrollView>
  );
}

// Profile
export function ProfileScreen({ navigate }) {
  const { currentUser, logout, pointsForUser, state, resetDemoData } = useApp();
  const pts = pointsForUser(currentUser.id);
  const myReg = state.registrations.filter(r => r.userId === currentUser.id).length;

  return (
    <ScrollView style={{ flex: 1, backgroundColor: COLORS.cream }} contentContainerStyle={{ padding: 18, paddingBottom: 36 }}>
      <Text style={styles.h1}>My Profile</Text>
      <View style={styles.profileCard}>
        <Avatar name={currentUser.name} size={72} />
        <Text style={styles.pName}>{currentUser.name}</Text>
        <Text style={styles.meta}>+91 {currentUser.mobile}</Text>
        <Text style={styles.meta}>{currentUser.city}, {currentUser.state}</Text>
        <View style={{ flexDirection: 'row', marginTop: 10, flexWrap: 'wrap', justifyContent: 'center' }}>
          <RoleBadge role={currentUser.role} /><View style={{ width: 6 }} />
          <StatusBadge status={currentUser.status} /><View style={{ width: 6 }} />
          <Badge text={currentUser.sevakId} color={COLORS.maroon} bg={COLORS.amberBg} />
        </View>
      </View>

      <View style={{ flexDirection: 'row', marginTop: 14 }}>
        <StatCard emoji="🏆" value={pts.points} label="Seva Points" />
        <StatCard emoji="✅" value={pts.attendanceCount} label="Verified Days" />
        <StatCard emoji="📿" value={myReg} label="Vihars Joined" />
      </View>

      <Text style={styles.section}>Quick Access</Text>
      {[
        ['idcard', '🪪', 'My Digital Sevak ID', 'QR card for attendance verification'],
        ['history', '📜', 'My Seva History', 'Verified records & points'],
        ['attendance', '✅', 'Attendance', 'Check in for today\'s seva'],
        ['top3', '🏆', 'Top 3 Sevaks', 'Recognition leaderboard'],
        ['notifications', '🔔', 'Notifications', 'Sangh announcements'],
      ].map(([key, emoji, label, desc]) => (
        <TouchableOpacity key={key} style={styles.menuRow} onPress={() => navigate(key)}>
          <Text style={{ fontSize: 22 }}>{emoji}</Text>
          <View style={{ flex: 1, marginLeft: 12 }}>
            <Text style={styles.rowTitle}>{label}</Text>
            <Text style={styles.meta}>{desc}</Text>
          </View>
          <Text style={{ color: COLORS.saffron, fontWeight: '800' }}>›</Text>
        </TouchableOpacity>
      ))}

      <View style={{ marginTop: 20 }}>
        <SecondaryButton title="Demo Mode — Login Removed" onPress={() => Alert.alert('Demo Mode', 'The Login / Register screen has been removed for the pilot. You are signed in automatically as Super Admin (Piyush Kumat). Real Firebase phone login returns in Phase 2.')} />
      </View>
      <TouchableOpacity style={{ marginTop: 14, alignSelf: 'center' }} onPress={() => Alert.alert('Reset demo data?', 'Pilot data returns to the Shrirampur seed set.', [{ text: 'Cancel' }, { text: 'Reset', style: 'destructive', onPress: resetDemoData }])}>
        <Text style={{ color: '#991B1B', fontWeight: '700', fontSize: 13 }}>Reset demo data</Text>
      </TouchableOpacity>
      <Text style={styles.footer}>Jain Vihar Seva v1.0 • Founder: Piyush Kumat, Shrirampur{'\n'}🙏 जय जिनेंद्र!</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  back: { color: COLORS.maroon, fontWeight: '800', marginBottom: 8, fontSize: 15 },
  h1: { fontSize: 24, fontWeight: '900', color: COLORS.ink, marginBottom: 6 },
  sub: { fontSize: 13, color: COLORS.muted, lineHeight: 19, marginBottom: 16 },
  section: { fontSize: 16, fontWeight: '900', color: COLORS.ink, marginTop: 18, marginBottom: 10 },
  meta: { fontSize: 12, color: COLORS.muted, marginTop: 3 },
  link: { color: COLORS.saffron, fontWeight: '800', marginTop: 10 },
  tabs: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 16, marginBottom: 6 },
  tab: { borderWidth: 1.5, borderColor: COLORS.border, backgroundColor: '#fff', paddingHorizontal: 12, paddingVertical: 9, borderRadius: 999, marginRight: 8, marginBottom: 8 },
  tabActive: { backgroundColor: COLORS.maroon, borderColor: COLORS.maroon },
  tabText: { fontWeight: '800', color: COLORS.ink, fontSize: 13 },
  card: { backgroundColor: '#fff', borderWidth: 1, borderColor: COLORS.border, borderRadius: 16, padding: 16, marginBottom: 12 },
  cardTitle: { fontSize: 16, fontWeight: '900', color: COLORS.ink },
  rowCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', borderWidth: 1, borderColor: COLORS.border, borderRadius: 16, padding: 12, marginBottom: 10 },
  rowTitle: { fontSize: 15, fontWeight: '800', color: COLORS.ink },
  profileCard: { backgroundColor: '#fff', borderWidth: 1, borderColor: COLORS.border, borderRadius: 20, padding: 20, alignItems: 'center', marginTop: 8 },
  pName: { fontSize: 20, fontWeight: '900', color: COLORS.ink, marginTop: 10 },
  menuRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', borderWidth: 1, borderColor: COLORS.border, borderRadius: 16, padding: 14, marginBottom: 10 },
  footer: { textAlign: 'center', color: COLORS.faint, fontSize: 12, marginTop: 22, lineHeight: 18 },
});
