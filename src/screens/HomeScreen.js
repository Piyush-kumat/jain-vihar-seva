import React from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Svg, { Circle, Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { COLORS, FONTS, canAdmin, canManageVihar, formatDate } from '../theme';
import { useApp } from '../store/AppContext';
import {
  Avatar,
  Badge,
  RoleBadge,
  StatusBadge,
  LogoBadge,
} from '../components/ui';

// Layered sunset over mountain ridges, with a pale pilgrim path winding to
// the horizon and a small derasar silhouette on the right-hand ridge.
function SunsetPathArtwork() {
  return (
    <Svg width="100%" height={176} viewBox="0 0 360 180" preserveAspectRatio="xMidYMid slice">
      <Defs>
        <LinearGradient id="homeSky" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#ffd06a" />
          <Stop offset="0.45" stopColor={COLORS.sunshine} />
          <Stop offset="0.75" stopColor="#ff8a00" />
          <Stop offset="1" stopColor={COLORS.primary} />
        </LinearGradient>
      </Defs>

      <Rect x="0" y="0" width="360" height="180" fill="url(#homeSky)" />

      {/* Low sun, partially occluded by the ridges */}
      <Circle cx="238" cy="92" r="52" fill="#ffd900" opacity={0.18} />
      <Circle cx="238" cy="92" r="30" fill={COLORS.cream} opacity={0.95} />

      {/* Birds */}
      <Path d="M52 36 q6 -6 12 0 q6 -6 12 0" stroke={COLORS.ink} strokeWidth={2} fill="none" strokeLinecap="round" opacity={0.45} />
      <Path d="M84 52 q5 -5 10 0 q5 -5 10 0" stroke={COLORS.ink} strokeWidth={1.6} fill="none" strokeLinecap="round" opacity={0.35} />

      {/* Far ridge */}
      <Path
        d="M0 108 L48 78 L92 98 L140 66 L186 94 L232 72 L282 100 L322 82 L360 104 L360 180 L0 180 Z"
        fill={COLORS.primaryDeep}
        opacity={0.45}
      />
      {/* Mid ridge */}
      <Path
        d="M0 128 L56 96 L104 122 L158 88 L212 120 L266 94 L318 124 L360 104 L360 180 L0 180 Z"
        fill={COLORS.primaryDeep}
        opacity={0.78}
      />
      {/* Foreground hill */}
      <Path d="M0 148 Q90 126 180 144 T360 140 L360 180 L0 180 Z" fill={COLORS.charcoal} />

      {/* Pilgrim path: narrows to the horizon pass, widens toward the viewer */}
      <Path d="M229 114 C222 136 192 156 156 180 L264 180 C238 158 232 136 229 114 Z" fill={COLORS.creamLight} opacity={0.96} />
      <Circle cx="228" cy="140" r="2" fill={COLORS.primaryDeep} opacity={0.35} />
      <Circle cx="222" cy="158" r="2.5" fill={COLORS.primaryDeep} opacity={0.35} />
      <Circle cx="214" cy="170" r="3" fill={COLORS.primaryDeep} opacity={0.35} />

      {/* Derasar silhouette with kalash finial and flag on the right ridge */}
      <Path
        d="M290 150 L290 140 L298 140 L298 134 L305 134 L305 128 L312 128 L316 120 L320 128 L327 128 L327 134 L334 134 L334 140 L342 140 L342 150 Z"
        fill={COLORS.ink}
      />
      <Circle cx="316" cy="116" r="2.5" fill={COLORS.ink} />
      <Path d="M316 120 L316 107 L327 110 L316 114" fill={COLORS.ink} />
    </Svg>
  );
}

function SectionHeading({ title, actionLabel, onAction }) {
  return (
    <View style={styles.sectionHead}>
      <Text style={styles.sectionTitle}>{title}</Text>
      <View style={styles.sectionRule} />
      {!!actionLabel && (
        <TouchableOpacity onPress={onAction} accessibilityRole="button" accessibilityLabel={actionLabel} hitSlop={8}>
          <Text style={styles.seeAll}>{actionLabel}</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

// Screen 1 - Home Dashboard + all 12 module shortcuts
export default function HomeScreen({ navigate }) {
  const { state, currentUser, pointsForUser } = useApp();
  const pts = currentUser ? pointsForUser(currentUser.id) : { points: 0, attendanceCount: 0 };
  const approvedVihars = state.vihars.filter((v) => v.approvalStatus === 'approved');
  const activeVihar = approvedVihars.find((v) => v.status === 'active') || approvedVihars[0];
  const pendingCount = state.vihars.filter((v) => v.approvalStatus === 'pending').length;
  const registeredCount = state.registrations.length;
  const firstName = currentUser?.name?.split(' ')[0];
  const place = [currentUser?.city, currentUser?.state].filter(Boolean).join(', ');

  const modules = [
    { key: 'vihars', icon: 'map-outline', label: 'Vihar Updates', desc: 'Routes & schedule' },
    { key: 'createVihar', icon: 'add-circle-outline', label: 'Create Vihar', desc: 'For coordinators', hide: !canManageVihar(currentUser?.role) },
    { key: 'saints', icon: 'person-outline', label: 'Sadhu-Sadhviji', desc: 'Approved profiles' },
    { key: 'sevaks', icon: 'people-outline', label: 'Sevaks', desc: 'Registered Sevaks' },
    { key: 'idcard', icon: 'card-outline', label: 'Digital ID', desc: 'QR Sevak card' },
    { key: 'attendance', icon: 'checkbox-outline', label: 'Attendance', desc: 'Daily check-in' },
    { key: 'notifications', icon: 'notifications-outline', label: 'Notifications', desc: 'Announcements' },
    { key: 'history', icon: 'time-outline', label: 'Seva History', desc: 'Verified records' },
    { key: 'top3', icon: 'trophy-outline', label: 'Top 3 Sevaks', desc: 'Recognition' },
    { key: 'gallery', icon: 'images-outline', label: 'Gallery', desc: 'Vihar photos' },
    { key: 'admin', icon: 'shield-checkmark-outline', label: 'Admin Panel', desc: 'Approvals & users', hide: !canAdmin(currentUser?.role) },
    { key: 'profile', icon: 'person-circle-outline', label: 'My Profile', desc: 'Points & settings' },
  ].filter((m) => !m.hide);

  const stats = [
    { value: approvedVihars.length, label: 'Approved Vihars' },
    { value: state.users.filter((u) => u.role === 'Vihar Sevak').length, label: 'Registered Sevaks' },
    { value: state.attendance.filter((a) => a.verified).length, label: 'Verified Seva Days' },
  ];

  const upcoming = approvedVihars.filter((v) => v.id !== activeVihar?.id).slice(0, 2);

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: COLORS.creamLight }}
      contentContainerStyle={{ paddingBottom: 32 }}
      showsVerticalScrollIndicator={false}
    >
      {/* Header */}
      <View style={styles.header}>
        <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1 }}>
          <LogoBadge size={44} />
          <View style={{ marginLeft: 12, flex: 1 }}>
            <Text style={styles.appName}>॥ विहार सेवा ॥</Text>
            <Text style={styles.appSub}>JAIN VIHAR SEVA • ALL INDIA PLATFORM</Text>
          </View>
        </View>
        <TouchableOpacity
          style={styles.bell}
          onPress={() => navigate('notifications')}
          accessibilityRole="button"
          accessibilityLabel="Notifications"
        >
          <Ionicons name="notifications-outline" size={21} color={COLORS.charcoal} />
          {!!state.announcements.length && <View style={styles.bellDot} />}
        </TouchableOpacity>
      </View>

      {/* Greeting */}
      <View style={styles.greet}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Avatar name={currentUser?.name} size={46} color={COLORS.charcoal} />
          <View style={{ marginLeft: 12, flex: 1 }}>
            <Text style={styles.hello}>जय जिनेंद्र{firstName ? `, ${firstName}` : ''}</Text>
            <Text style={styles.helloSub}>{place}</Text>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={styles.points}>{pts.points}</Text>
            <Text style={styles.pointsSub}>POINTS</Text>
            <Text style={styles.pointsDays}>{pts.attendanceCount} days seva</Text>
          </View>
        </View>
        <View style={styles.badgesRow}>
          <RoleBadge role={currentUser?.role} />
          <StatusBadge status={currentUser?.status} />
          <Badge text={currentUser?.sevakId} color={COLORS.primaryDeep} bg={COLORS.creamDeep} />
        </View>
      </View>

      {/* Active Vihar hero */}
      {activeVihar && (
        <TouchableOpacity
          style={styles.heroCard}
          onPress={() => navigate('viharDetail', { viharId: activeVihar.id })}
          activeOpacity={0.92}
          accessibilityRole="button"
          accessibilityLabel={`View ${activeVihar.title}`}
        >
          <SunsetPathArtwork />
          <View style={styles.heroBody}>
            <View style={styles.heroTop}>
              <View style={styles.kickerRow}>
                <View style={styles.kickerDot} />
                <Text style={styles.heroKicker}>{activeVihar.status === 'active' ? 'ACTIVE VIHAR' : 'NEXT VIHAR'}</Text>
              </View>
              <Badge text={`${activeVihar.distanceKm} km`} color={COLORS.card} bg={COLORS.primaryDeep} />
            </View>
            <Text style={styles.heroTitle}>{activeVihar.title}</Text>
            <View style={styles.heroRouteRow}>
              <Ionicons name="location-outline" size={15} color={COLORS.primaryDeep} />
              <Text style={styles.heroRoute}>{activeVihar.startCity}</Text>
              <Ionicons name="arrow-forward" size={14} color={COLORS.primaryDeep} />
              <Ionicons name="flag-outline" size={14} color={COLORS.primaryDeep} />
              <Text style={styles.heroRoute}>{activeVihar.destination}</Text>
            </View>
            <View style={styles.heroMetaRow}>
              <Ionicons name="calendar-outline" size={14} color={COLORS.steel} />
              <Text style={styles.heroMeta}>
                {formatDate(activeVihar.startDate)} — {formatDate(activeVihar.endDate)} • {activeVihar.schedule}
              </Text>
            </View>
            <View style={styles.heroCtaRow}>
              <Text style={styles.heroCta}>View route, schedule & register</Text>
              <Ionicons name="arrow-forward" size={15} color={COLORS.primaryDeep} />
            </View>
          </View>
        </TouchableOpacity>
      )}

      {/* Stats — flat editorial cells divided by hairlines */}
      <View style={styles.statsPanel}>
        {stats.map((s, i) => (
          <View key={s.label} style={[styles.statCell, i < stats.length - 1 && styles.statDivider]}>
            <Text style={styles.statValue}>{s.value}</Text>
            <Text style={styles.statLabel}>{s.label}</Text>
          </View>
        ))}
      </View>

      {canAdmin(currentUser?.role) && pendingCount > 0 && (
        <TouchableOpacity
          style={styles.pendingBanner}
          onPress={() => navigate('admin')}
          activeOpacity={0.9}
          accessibilityRole="button"
          accessibilityLabel="Open Admin Panel"
        >
          <Ionicons name="shield-checkmark-outline" size={19} color={COLORS.primaryDeep} />
          <Text style={styles.pendingText}>{pendingCount} Vihar update(s) waiting for your approval</Text>
          <Ionicons name="chevron-forward" size={16} color={COLORS.primaryDeep} />
        </TouchableOpacity>
      )}

      {/* Quick modules */}
      <SectionHeading title="All Modules" />
      <View style={styles.grid}>
        {modules.map((m) => (
          <TouchableOpacity
            key={m.key}
            style={styles.module}
            onPress={() => navigate(m.key)}
            activeOpacity={0.88}
            accessibilityRole="button"
            accessibilityLabel={m.label}
          >
            <View style={styles.moduleIcon}>
              <Ionicons name={m.icon} size={21} color={COLORS.charcoal} />
            </View>
            <Text style={styles.moduleLabel}>{m.label}</Text>
            <Text style={styles.moduleDesc}>{m.desc}</Text>
          </TouchableOpacity>
        ))}
      </View>

      {/* Latest announcements */}
      <SectionHeading title="Latest Updates" actionLabel="See all" onAction={() => navigate('notifications')} />
      {state.announcements.length > 0 && (
        <View style={styles.listPanel}>
          {state.announcements.slice(0, 3).map((a, i, arr) => (
            <TouchableOpacity
              key={a.id}
              style={[styles.listRow, i < arr.length - 1 && styles.rowDivider]}
              onPress={() => navigate('notifications')}
              activeOpacity={0.88}
              accessibilityRole="button"
              accessibilityLabel={a.title}
            >
              <Text style={styles.annDate}>{formatDate(a.createdAt)} • {a.audience}</Text>
              <Text style={styles.annTitle}>{a.title}</Text>
              <Text style={styles.annBody} numberOfLines={2}>{a.body}</Text>
            </TouchableOpacity>
          ))}
        </View>
      )}

      {/* Upcoming */}
      <SectionHeading title="Upcoming Vihar Seva" />
      {upcoming.length > 0 && (
        <View style={styles.listPanel}>
          {upcoming.map((v, i) => (
            <TouchableOpacity
              key={v.id}
              style={[styles.upcomingRow, i < upcoming.length - 1 && styles.rowDivider]}
              onPress={() => navigate('viharDetail', { viharId: v.id })}
              activeOpacity={0.88}
              accessibilityRole="button"
              accessibilityLabel={`View ${v.title}`}
            >
              <View style={styles.upcomingIcon}>
                <Ionicons name="map-outline" size={19} color={COLORS.charcoal} />
              </View>
              <View style={{ flex: 1, marginLeft: 12 }}>
                <Text style={styles.upcomingTitle}>{v.title}</Text>
                <Text style={styles.upcomingMeta}>
                  {v.startCity} → {v.destination} • {formatDate(v.startDate)} • {v.distanceKm} km
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={17} color={COLORS.primaryDeep} />
            </TouchableOpacity>
          ))}
        </View>
      )}

      <Text style={styles.footer}>
        From Shrirampur to the entire Jain community across India — one platform for Vihar Seva. ({registeredCount} registrations so far)
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 10,
  },
  appName: { fontFamily: FONTS.display, fontSize: 21, lineHeight: 26, color: COLORS.ink },
  appSub: {
    fontFamily: FONTS.medium,
    fontSize: 9,
    letterSpacing: 1.4,
    color: COLORS.steel,
    marginTop: 3,
  },
  bell: {
    width: 44,
    height: 44,
    borderRadius: 8,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bellDot: {
    position: 'absolute',
    top: 10,
    right: 11,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: COLORS.primary,
    borderWidth: 1.5,
    borderColor: COLORS.card,
  },
  greet: { paddingHorizontal: 20, marginTop: 14 },
  hello: { fontFamily: FONTS.display, fontSize: 27, lineHeight: 33, color: COLORS.ink },
  helloSub: { fontFamily: FONTS.regular, fontSize: 12, color: COLORS.steel, marginTop: 3 },
  points: { fontFamily: FONTS.display, fontSize: 28, lineHeight: 32, color: COLORS.primaryDeep },
  pointsSub: { fontFamily: FONTS.mono, fontSize: 8, letterSpacing: 1.4, color: COLORS.steel, marginTop: 1 },
  pointsDays: { fontFamily: FONTS.regular, fontSize: 11, color: COLORS.steel, marginTop: 2 },
  badgesRow: { marginTop: 12, flexDirection: 'row', flexWrap: 'wrap', gap: 8 },

  heroCard: {
    marginHorizontal: 16,
    marginTop: 22,
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  heroBody: { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 20 },
  heroTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  kickerRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  kickerDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: COLORS.primary },
  heroKicker: { fontFamily: FONTS.bold, fontSize: 11, letterSpacing: 1.4, color: COLORS.primaryDeep },
  heroTitle: { fontFamily: FONTS.display, fontSize: 27, lineHeight: 33, color: COLORS.ink, marginTop: 10 },
  heroRouteRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8, flexWrap: 'wrap' },
  heroRoute: { fontFamily: FONTS.medium, fontSize: 14, color: COLORS.charcoal },
  heroMetaRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 6 },
  heroMeta: { fontFamily: FONTS.regular, fontSize: 12, lineHeight: 17, color: COLORS.steel, flex: 1 },
  heroCtaRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 14 },
  heroCta: { fontFamily: FONTS.bold, fontSize: 13, color: COLORS.primaryDeep },

  statsPanel: {
    flexDirection: 'row',
    marginHorizontal: 16,
    marginTop: 16,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
  },
  statCell: { flex: 1, alignItems: 'center', paddingVertical: 16, paddingHorizontal: 8 },
  statDivider: { borderRightWidth: 1, borderRightColor: COLORS.border },
  statValue: { fontFamily: FONTS.display, fontSize: 26, lineHeight: 30, color: COLORS.ink },
  statLabel: {
    fontFamily: FONTS.regular,
    fontSize: 10,
    lineHeight: 14,
    color: COLORS.steel,
    textAlign: 'center',
    marginTop: 4,
  },

  pendingBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.creamDeep,
    marginHorizontal: 16,
    marginTop: 14,
    paddingHorizontal: 14,
    paddingVertical: 13,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  pendingText: { fontFamily: FONTS.medium, color: COLORS.charcoal, fontSize: 13, lineHeight: 18, marginLeft: 9, flex: 1 },

  sectionHead: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 20,
    marginTop: 26,
    marginBottom: 12,
  },
  sectionTitle: { fontFamily: FONTS.display, fontSize: 22, lineHeight: 27, color: COLORS.ink },
  sectionRule: { flex: 1, height: 1, backgroundColor: COLORS.border, marginLeft: 14 },
  seeAll: { fontFamily: FONTS.bold, fontSize: 12, color: COLORS.primaryDeep, marginLeft: 12 },

  grid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 13 },
  module: {
    width: '31.8%',
    minHeight: 112,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    paddingVertical: 14,
    paddingHorizontal: 8,
    marginHorizontal: '0.75%',
    marginBottom: 8,
    alignItems: 'center',
  },
  moduleIcon: {
    width: 40,
    height: 40,
    borderRadius: 8,
    backgroundColor: COLORS.creamLight,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 9,
  },
  moduleLabel: { fontFamily: FONTS.medium, fontSize: 12, lineHeight: 16, color: COLORS.ink, textAlign: 'center' },
  moduleDesc: { fontFamily: FONTS.regular, fontSize: 10, lineHeight: 14, color: COLORS.steel, textAlign: 'center', marginTop: 3 },

  listPanel: {
    marginHorizontal: 16,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    overflow: 'hidden',
  },
  listRow: { paddingHorizontal: 16, paddingVertical: 14 },
  rowDivider: { borderBottomWidth: 1, borderBottomColor: COLORS.border },
  annDate: { fontFamily: FONTS.mono, fontSize: 10, letterSpacing: 0.6, color: COLORS.primaryDeep },
  annTitle: { fontFamily: FONTS.medium, fontSize: 15, lineHeight: 20, color: COLORS.ink, marginTop: 5 },
  annBody: { fontFamily: FONTS.regular, fontSize: 13, lineHeight: 18, color: COLORS.steel, marginTop: 4 },

  upcomingRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 13 },
  upcomingIcon: {
    width: 40,
    height: 40,
    borderRadius: 8,
    backgroundColor: COLORS.creamLight,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  upcomingTitle: { fontFamily: FONTS.medium, fontSize: 14, lineHeight: 19, color: COLORS.ink },
  upcomingMeta: { fontFamily: FONTS.regular, fontSize: 12, lineHeight: 17, color: COLORS.steel, marginTop: 2 },

  footer: {
    fontFamily: FONTS.regular,
    textAlign: 'center',
    color: COLORS.steel,
    fontSize: 11,
    lineHeight: 16,
    marginTop: 16,
    paddingHorizontal: 28,
  },
});
