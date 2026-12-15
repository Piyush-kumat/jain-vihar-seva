import React from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, canAdmin, canManageVihar, formatDate } from '../theme';
import { useApp } from '../store/AppContext';
import { Avatar, Badge, RoleBadge, StatCard, StatusBadge, LogoBadge } from '../components/ui';

// Screen 1 - Home Dashboard + all 12 module shortcuts
export default function HomeScreen({ navigate }) {
  const { state, currentUser, pointsForUser } = useApp();
  const pts = currentUser ? pointsForUser(currentUser.id) : { points: 0, attendanceCount: 0 };
  const approvedVihars = state.vihars.filter((v) => v.approvalStatus === 'approved');
  const activeVihar = approvedVihars.find((v) => v.status === 'active') || approvedVihars[0];
  const pendingCount = state.vihars.filter((v) => v.approvalStatus === 'pending').length;
  const registeredCount = state.registrations.length;

  const modules = [
    { key: 'vihars', icon: 'map-outline', label: 'Vihar Updates', desc: 'Routes & schedule', color: COLORS.maroon },
    { key: 'createVihar', icon: 'add-circle-outline', label: 'Create Vihar', desc: 'For coordinators', color: COLORS.saffron, hide: !canManageVihar(currentUser?.role) },
    { key: 'saints', icon: 'person-outline', label: 'Sadhu-Sadhviji', desc: 'Approved profiles', color: '#0E7490' },
    { key: 'sevaks', icon: 'people-outline', label: 'Sevaks', desc: 'Registered Sevaks', color: COLORS.green },
    { key: 'idcard', icon: 'card-outline', label: 'Digital ID', desc: 'QR Sevak card', color: '#9333EA' },
    { key: 'attendance', icon: 'checkbox-outline', label: 'Attendance', desc: 'Daily check-in', color: '#15803D' },
    { key: 'notifications', icon: 'notifications-outline', label: 'Notifications', desc: 'Announcements', color: COLORS.gold },
    { key: 'history', icon: 'time-outline', label: 'Seva History', desc: 'Verified records', color: '#9A3412' },
    { key: 'top3', icon: 'trophy-outline', label: 'Top 3 Sevaks', desc: 'Recognition', color: COLORS.gold },
    { key: 'gallery', icon: 'images-outline', label: 'Gallery', desc: 'Vihar photos', color: '#DB2777' },
    { key: 'admin', icon: 'shield-checkmark-outline', label: 'Admin Panel', desc: 'Approvals & users', color: COLORS.maroonDark, hide: !canAdmin(currentUser?.role) },
    { key: 'profile', icon: 'person-circle-outline', label: 'My Profile', desc: 'Points & settings', color: COLORS.muted },
  ].filter((m) => !m.hide);

  return (
    <ScrollView style={{ flex: 1, backgroundColor: COLORS.cream }} contentContainerStyle={{ paddingBottom: 28 }}>
      {/* Header */}
      <View style={styles.header}>
        <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1 }}>
          <LogoBadge size={46} />
          <View style={{ marginLeft: 10, flex: 1 }}>
            <Text style={styles.appName}>॥ विहार सेवा ॥</Text>
            <Text style={styles.appSub}>JAIN VIHAR SEVA • All India Platform</Text>
          </View>
        </View>
        <TouchableOpacity style={styles.bell} onPress={() => navigate('notifications')}>
          <Ionicons name="notifications-outline" size={22} color={COLORS.maroon} />
          {!!state.announcements.length && <View style={styles.bellDot} />}
        </TouchableOpacity>
      </View>

      {/* Greeting */}
      <View style={styles.greet}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Avatar name={currentUser?.name} size={48} />
          <View style={{ marginLeft: 12, flex: 1 }}>
            <Text style={styles.hello}>जय जिनेंद्र, {currentUser?.name?.split(' ')[0]} 🙏</Text>
            <Text style={styles.helloSub}>{currentUser?.city}, {currentUser?.state}</Text>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={styles.points}>{pts.points} pts</Text>
            <Text style={styles.pointsSub}>{pts.attendanceCount} days seva</Text>
          </View>
        </View>
        <View style={{ marginTop: 10, flexDirection: 'row', flexWrap: 'wrap' }}>
          <RoleBadge role={currentUser?.role} />
          <View style={{ width: 8 }} />
          <StatusBadge status={currentUser?.status} />
          <View style={{ width: 8 }} />
          <Badge text={currentUser?.sevakId} color={COLORS.maroon} bg={COLORS.amberBg} />
        </View>
      </View>

      {/* Active Vihar hero */}
      {activeVihar && (
        <TouchableOpacity style={styles.heroCard} onPress={() => navigate('viharDetail', { viharId: activeVihar.id })} activeOpacity={0.92}>
          <View style={styles.heroTop}>
            <Text style={styles.heroKicker}>{activeVihar.status === 'active' ? '● ACTIVE VIHAR' : 'NEXT VIHAR'}</Text>
            <Badge text={`${activeVihar.distanceKm} km`} color="#fff" bg={COLORS.saffron} />
          </View>
          <Text style={styles.heroTitle}>{activeVihar.title}</Text>
          <Text style={styles.heroRoute}>📍 {activeVihar.startCity}  →  🏁 {activeVihar.destination}</Text>
          <Text style={styles.heroMeta}>📅 {formatDate(activeVihar.startDate)} — {formatDate(activeVihar.endDate)} • {activeVihar.schedule}</Text>
          <Text style={styles.heroCta}>View route, schedule & register ›</Text>
        </TouchableOpacity>
      )}

      {/* Stats */}
      <View style={{ flexDirection: 'row', paddingHorizontal: 14, marginTop: 16 }}>
        <StatCard emoji="📿" value={approvedVihars.length} label="Approved Vihars" />
        <StatCard emoji="🙏" value={state.users.filter(u => u.role === 'Vihar Sevak').length} label="Registered Sevaks" />
        <StatCard emoji="✅" value={state.attendance.filter(a => a.verified).length} label="Verified Seva Days" />
      </View>

      {canAdmin(currentUser?.role) && pendingCount > 0 && (
        <TouchableOpacity style={styles.pendingBanner} onPress={() => navigate('admin')}>
          <Ionicons name="shield-checkmark-outline" size={20} color="#92400E" />
          <Text style={styles.pendingText}>{pendingCount} Vihar update(s) waiting for your approval ›</Text>
        </TouchableOpacity>
      )}

      {/* Quick modules */}
      <Text style={styles.section}>All Modules</Text>
      <View style={styles.grid}>
        {modules.map((m) => (
          <TouchableOpacity key={m.key} style={styles.module} onPress={() => navigate(m.key)} activeOpacity={0.85}>
            <View style={[styles.moduleIcon, { backgroundColor: m.color + '1F' }]}>
              <Ionicons name={m.icon} size={24} color={m.color} />
            </View>
            <Text style={styles.moduleLabel}>{m.label}</Text>
            <Text style={styles.moduleDesc}>{m.desc}</Text>
          </TouchableOpacity>
        ))}
      </View>

      {/* Latest announcements */}
      <View style={styles.sectionRow}>
        <Text style={styles.section}>Latest Updates</Text>
        <TouchableOpacity onPress={() => navigate('notifications')}><Text style={styles.seeAll}>See all ›</Text></TouchableOpacity>
      </View>
      {state.announcements.slice(0, 3).map((a) => (
        <TouchableOpacity key={a.id} style={styles.annCard} onPress={() => navigate('notifications')}>
          <Text style={styles.annDate}>{formatDate(a.createdAt)} • {a.audience}</Text>
          <Text style={styles.annTitle}>{a.title}</Text>
          <Text style={styles.annBody} numberOfLines={2}>{a.body}</Text>
        </TouchableOpacity>
      ))}

      {/* Upcoming */}
      <Text style={styles.section}>Upcoming Vihar Seva</Text>
      {approvedVihars.filter(v => v.id !== activeVihar?.id).slice(0, 2).map((v) => (
        <TouchableOpacity key={v.id} style={styles.upcoming} onPress={() => navigate('viharDetail', { viharId: v.id })}>
          <Text style={{ fontSize: 22 }}>🗺️</Text>
          <View style={{ flex: 1, marginLeft: 12 }}>
            <Text style={styles.upcomingTitle}>{v.title}</Text>
            <Text style={styles.upcomingMeta}>{v.startCity} → {v.destination} • {formatDate(v.startDate)} • {v.distanceKm} km</Text>
          </View>
          <Text style={{ color: COLORS.saffron, fontWeight: '800' }}>›</Text>
        </TouchableOpacity>
      ))}

      <Text style={styles.footer}>From Shrirampur to the entire Jain community across India — one platform for Vihar Seva. ({registeredCount} registrations so far)</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', backgroundColor: COLORS.maroon, paddingHorizontal: 16, paddingTop: 26, paddingBottom: 16, borderBottomLeftRadius: 22, borderBottomRightRadius: 22 },
  appName: { color: '#fff', fontSize: 18, fontWeight: '900' },
  appSub: { color: '#FDE68A', fontSize: 10, fontWeight: '700', letterSpacing: 0.8 },
  bell: { width: 42, height: 42, borderRadius: 21, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  bellDot: { position: 'absolute', top: 9, right: 10, width: 9, height: 9, borderRadius: 5, backgroundColor: COLORS.saffron, borderWidth: 1.5, borderColor: '#fff' },
  greet: { backgroundColor: '#fff', marginHorizontal: 16, marginTop: -14, borderRadius: 18, padding: 16, borderWidth: 1, borderColor: COLORS.border, elevation: 2 },
  hello: { fontSize: 16, fontWeight: '900', color: COLORS.ink },
  helloSub: { fontSize: 12, color: COLORS.muted, marginTop: 2 },
  points: { fontSize: 20, fontWeight: '900', color: COLORS.maroon },
  pointsSub: { fontSize: 11, color: COLORS.muted },
  heroCard: { backgroundColor: COLORS.maroonDark, marginHorizontal: 16, marginTop: 16, borderRadius: 20, padding: 18, borderWidth: 1, borderColor: COLORS.gold },
  heroTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  heroKicker: { color: COLORS.gold, fontWeight: '900', fontSize: 12, letterSpacing: 1 },
  heroTitle: { color: '#fff', fontSize: 20, fontWeight: '900', marginTop: 10 },
  heroRoute: { color: '#FDE68A', fontSize: 14, fontWeight: '700', marginTop: 6 },
  heroMeta: { color: '#FECACA', fontSize: 12, marginTop: 6, lineHeight: 17 },
  heroCta: { color: '#fff', fontWeight: '800', marginTop: 12, fontSize: 13 },
  pendingBanner: { flexDirection: 'row', alignItems: 'center', backgroundColor: COLORS.amberBg, marginHorizontal: 16, marginTop: 14, padding: 13, borderRadius: 14, borderWidth: 1, borderColor: '#FDE68A' },
  pendingText: { color: '#92400E', fontWeight: '700', marginLeft: 8, fontSize: 13, flex: 1 },
  section: { fontSize: 17, fontWeight: '900', color: COLORS.ink, marginHorizontal: 18, marginTop: 22, marginBottom: 10 },
  sectionRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingRight: 18 },
  seeAll: { color: COLORS.saffron, fontWeight: '800', marginTop: 12 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 10 },
  module: { width: '31%', backgroundColor: '#fff', borderWidth: 1, borderColor: COLORS.border, borderRadius: 16, padding: 12, margin: '1.1%', alignItems: 'center' },
  moduleIcon: { width: 46, height: 46, borderRadius: 14, alignItems: 'center', justifyContent: 'center', marginBottom: 8 },
  moduleLabel: { fontSize: 12, fontWeight: '800', color: COLORS.ink, textAlign: 'center' },
  moduleDesc: { fontSize: 10, color: COLORS.muted, textAlign: 'center', marginTop: 2 },
  annCard: { backgroundColor: '#fff', marginHorizontal: 16, marginBottom: 10, borderRadius: 16, padding: 14, borderWidth: 1, borderColor: COLORS.border, borderLeftWidth: 4, borderLeftColor: COLORS.saffron },
  annDate: { fontSize: 11, color: COLORS.saffron, fontWeight: '800' },
  annTitle: { fontSize: 15, fontWeight: '800', color: COLORS.ink, marginTop: 4 },
  annBody: { fontSize: 13, color: COLORS.muted, marginTop: 4, lineHeight: 18 },
  upcoming: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', marginHorizontal: 16, marginBottom: 10, borderRadius: 16, padding: 14, borderWidth: 1, borderColor: COLORS.border },
  upcomingTitle: { fontSize: 14, fontWeight: '800', color: COLORS.ink },
  upcomingMeta: { fontSize: 12, color: COLORS.muted, marginTop: 3 },
  footer: { textAlign: 'center', color: COLORS.faint, fontSize: 11, marginTop: 22, paddingHorizontal: 28, lineHeight: 16 },
});
