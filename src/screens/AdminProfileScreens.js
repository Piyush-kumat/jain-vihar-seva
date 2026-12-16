import React, { useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet, Alert, TextInput } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, FONTS, canAdmin, formatDate } from '../theme';
import { useApp } from '../store/AppContext';
import { Avatar, Badge, EmptyState, PrimaryButton, RoleBadge, SecondaryButton } from '../components/ui';

const PAGE_PAD = 20;

const STATUS_LABELS = {
  approved: 'Approved',
  active: 'Active',
  pending: 'Pending Approval',
  rejected: 'Rejected',
};

// Status chips stay inside the Mistral palette: cream surfaces, ink text and a
// deep-orange rule for rejected records. No legacy green/amber/red fills.
function StatusTag({ status }) {
  const label = STATUS_LABELS[status] || status;
  if (status === 'rejected') {
    return <Badge text={label} color={COLORS.primaryDeep} bg={COLORS.card} />;
  }
  return (
    <Badge
      text={label}
      color={COLORS.ink}
      bg={status === 'pending' ? COLORS.cream : COLORS.creamDeep}
    />
  );
}

function PageHeader({ eyebrow, title, lede, onBack }) {
  return (
    <View style={styles.header}>
      {!!onBack && (
        <TouchableOpacity
          onPress={onBack}
          style={styles.backRow}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="Go back">
          <Ionicons name="arrow-back" size={15} color={COLORS.primaryDeep} />
          <Text style={styles.backText}>Back</Text>
        </TouchableOpacity>
      )}
      <Text style={styles.eyebrow}>{eyebrow}</Text>
      <Text style={styles.title}>{title}</Text>
      {!!lede && <Text style={styles.lede}>{lede}</Text>}
    </View>
  );
}

function SectionHeading({ title }) {
  return (
    <View style={styles.sectionHead}>
      <Text style={styles.sectionTitle}>{title}</Text>
      <View style={styles.sectionRule} />
    </View>
  );
}

// Flat editorial stat cells divided by fine rules, matching the home dashboard.
function StatPanel({ items, columns = 3 }) {
  const rows = Math.ceil(items.length / columns);
  return (
    <View style={styles.statPanel}>
      {items.map((stat, i) => {
        const column = i % columns;
        const row = Math.floor(i / columns);
        return (
          <View
            key={stat.label}
            style={[
              styles.statCell,
              { width: `${100 / columns}%` },
              column < columns - 1 && styles.statCellRight,
              row < rows - 1 && styles.statCellBottom,
            ]}>
            <Text style={styles.statValue}>{stat.value}</Text>
            <Text style={styles.statLabel}>{stat.label}</Text>
          </View>
        );
      })}
    </View>
  );
}

function Field({ label, multiline, ...props }) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        placeholderTextColor={COLORS.steel}
        style={[styles.input, multiline && styles.inputMultiline]}
        multiline={multiline}
        textAlignVertical={multiline ? 'top' : 'center'}
        {...props}
      />
    </View>
  );
}

const QUICK_ACCESS = [
  { key: 'idcard', icon: 'card-outline', label: 'My Digital Sevak ID', desc: 'QR card for attendance verification' },
  { key: 'history', icon: 'time-outline', label: 'My Seva History', desc: 'Verified records & points' },
  { key: 'attendance', icon: 'checkbox-outline', label: 'Attendance', desc: "Check in for today's seva" },
  { key: 'top3', icon: 'trophy-outline', label: 'Top 3 Sevaks', desc: 'Recognition leaderboard' },
  { key: 'notifications', icon: 'notifications-outline', label: 'Notifications', desc: 'Sangh announcements' },
];

// Screen 6 + Module 12 - Admin Dashboard
export function AdminScreen({ goBack, navigate }) {
  const { state, currentUser, setViharApproval, setUserStatus, addAnnouncement, resetDemoData, userById } = useApp();
  const [annTitle, setAnnTitle] = useState('');
  const [annBody, setAnnBody] = useState('');
  const [tab, setTab] = useState('approvals');

  if (!canAdmin(currentUser?.role)) {
    return (
      <ScrollView
        style={styles.page}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}>
        <PageHeader
          eyebrow="Restricted"
          title="Admin access only"
          lede="This console is reserved for Sangh coordinators and platform administrators."
          onBack={goBack}
        />
        <View style={styles.deniedCard}>
          <View style={styles.deniedIcon}>
            <Ionicons name="lock-closed-outline" size={22} color={COLORS.primaryDeep} />
          </View>
          <Text style={styles.deniedTitle}>Coordinator access required</Text>
          <Text style={styles.deniedBody}>
            Only Super Admin, State Admin and City Coordinators can open the Admin Panel. Use a demo admin
            account from the login screen to explore it.
          </Text>
        </View>
      </ScrollView>
    );
  }

  const pendingVihars = state.vihars.filter((v) => v.approvalStatus === 'pending');
  const pendingUsers = state.users.filter((u) => u.status === 'pending');
  const publish = () => {
    if (!annTitle.trim() || !annBody.trim()) {
      Alert.alert('Missing details', 'Please write an announcement title and message.');
      return;
    }
    addAnnouncement(annTitle, annBody, currentUser.id);
    setAnnTitle('');
    setAnnBody('');
    Alert.alert('Published', 'Announcement published to all users.');
  };
  const confirmReset = () =>
    Alert.alert('Reset demo data?', 'All pilot changes will be cleared and seed data restored.', [
      { text: 'Cancel' },
      { text: 'Reset', style: 'destructive', onPress: resetDemoData },
    ]);

  const tabs = [
    ['approvals', `Approvals (${pendingVihars.length + pendingUsers.length})`],
    ['users', 'Users'],
    ['announce', 'Announce'],
    ['audit', 'Audit Log'],
  ];

  return (
    <ScrollView
      style={styles.page}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}>
      <PageHeader
        eyebrow="Administration"
        title="Admin Panel"
        lede="Manage users, approve Vihar updates, verify attendance, send notifications and view reports. Sensitive actions (approvals, roles, Top-3) will move to secure backend functions in Phase 2."
        onBack={goBack}
      />

      <StatPanel
        columns={2}
        items={[
          { value: state.vihars.length, label: 'Total Vihars' },
          { value: pendingVihars.length, label: 'Pending Vihars' },
          { value: state.users.length, label: 'Users' },
          { value: state.attendance.length, label: 'Attendance' },
        ]}
      />

      <View style={styles.tabsWrap}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabsRow}>
          {tabs.map(([key, label]) => {
            const active = tab === key;
            return (
              <TouchableOpacity
                key={key}
                style={[styles.tab, active && styles.tabActive]}
                onPress={() => setTab(key)}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}>
                <Text style={[styles.tabText, active && styles.tabTextActive]}>{label}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {tab === 'approvals' && (
        <>
          <SectionHeading title="Pending Vihar Updates" />
          {pendingVihars.length === 0 && (
            <View style={styles.emptyWrap}>
              <EmptyState
                title="All caught up"
                body="New coordinator submissions will appear here for verification."
              />
            </View>
          )}
          {pendingVihars.map((v) => (
            <View key={v.id} style={styles.card}>
              <Text style={styles.cardTitle}>{v.title}</Text>
              <Text style={styles.meta}>{v.startCity} → {v.destination}</Text>
              <Text style={styles.meta}>{formatDate(v.startDate)} • {v.distanceKm} km</Text>
              <Text style={styles.meta}>Submitted by {userById(v.createdBy)?.name || v.createdBy}</Text>
              <View style={styles.actionRow}>
                <PrimaryButton
                  small
                  title="Approve"
                  onPress={() => setViharApproval(v.id, 'approved')}
                  style={{ flex: 1 }}
                />
                <SecondaryButton
                  small
                  title="Reject"
                  onPress={() => setViharApproval(v.id, 'rejected')}
                  style={[styles.rejectBtn, { flex: 1 }]}
                />
              </View>
              <TouchableOpacity
                style={styles.linkRow}
                onPress={() => navigate('viharDetail', { viharId: v.id })}
                accessibilityRole="button"
                accessibilityLabel={`Preview ${v.title}`}>
                <Text style={styles.link}>Preview Vihar</Text>
                <Ionicons name="chevron-forward" size={14} color={COLORS.primaryDeep} />
              </TouchableOpacity>
            </View>
          ))}

          <SectionHeading title="Pending Sevak Approvals" />
          {pendingUsers.length === 0 && <Text style={styles.emptyLine}>No pending users.</Text>}
          {pendingUsers.map((u) => (
            <View key={u.id} style={styles.rowCard}>
              <Avatar name={u.name} size={40} color={COLORS.charcoal} />
              <View style={styles.rowBody}>
                <Text style={styles.rowTitle}>{u.name}</Text>
                <Text style={styles.meta}>{u.city} • {u.role}</Text>
                <Text style={styles.detail}>+91 {u.mobile}</Text>
              </View>
              <PrimaryButton small title="Approve" onPress={() => setUserStatus(u.id, 'approved')} />
            </View>
          ))}
        </>
      )}

      {tab === 'users' && (
        <>
          <SectionHeading title={`All Users · ${state.users.length}`} />
          {state.users.map((u) => (
            <View key={u.id} style={styles.rowCard}>
              <Avatar name={u.name} size={40} color={COLORS.charcoal} />
              <View style={styles.rowBody}>
                <Text style={styles.rowTitle}>{u.name}</Text>
                <Text style={styles.meta}>{u.city} • +91 {u.mobile}</Text>
                <Text style={styles.detail}>{u.sevakId}</Text>
                <View style={styles.chipRow}>
                  <RoleBadge role={u.role} />
                  <StatusTag status={u.status} />
                </View>
              </View>
              {u.status === 'pending' && (
                <PrimaryButton small title="Approve" onPress={() => setUserStatus(u.id, 'approved')} />
              )}
            </View>
          ))}
        </>
      )}

      {tab === 'announce' && (
        <>
          <SectionHeading title="Publish Announcement" />
          <View style={styles.formPanel}>
            <Field
              label="Title"
              placeholder="e.g. Tomorrow's assembly at 6 AM"
              value={annTitle}
              onChangeText={setAnnTitle}
            />
            <Field
              label="Message"
              placeholder="Write the announcement..."
              multiline
              value={annBody}
              onChangeText={setAnnBody}
            />
            <PrimaryButton title="Publish to all users" onPress={publish} />
          </View>

          <SectionHeading title="Recent Announcements" />
          {state.announcements.slice(0, 4).map((a) => (
            <View key={a.id} style={styles.card}>
              <Text style={styles.cardMeta}>{formatDate(a.createdAt)}</Text>
              <Text style={styles.cardTitle}>{a.title}</Text>
              <Text style={styles.cardBody}>{a.body}</Text>
            </View>
          ))}
        </>
      )}

      {tab === 'audit' && (
        <>
          <SectionHeading title="Audit History" />
          <Text style={styles.note}>
            Every important administrative change is recorded here (and in Firestore audit_log in Phase 2).
          </Text>
          <View style={styles.listPanel}>
            {state.auditLog.map((a, i) => (
              <View
                key={a.id || i}
                style={[styles.auditRow, i < state.auditLog.length - 1 && styles.rowDivider]}>
                <Text style={styles.auditIndex}>{String(i + 1).padStart(2, '0')}</Text>
                <View style={styles.auditBody}>
                  <Text style={styles.auditText}>{a.text}</Text>
                  <Text style={styles.meta}>{formatDate(a.at)}</Text>
                </View>
              </View>
            ))}
          </View>
          <View style={styles.resetWrap}>
            <SecondaryButton
              title="Reset Demo Data"
              onPress={confirmReset}
              style={styles.rejectBtn}
            />
          </View>
        </>
      )}

      <Text style={styles.footer}>Jain Vihar Seva • Admin Console • Shrirampur Pilot</Text>
    </ScrollView>
  );
}

// Profile
export function ProfileScreen({ navigate }) {
  const { currentUser, pointsForUser, state, resetDemoData } = useApp();
  const pts = pointsForUser(currentUser.id);
  const myReg = state.registrations.filter((r) => r.userId === currentUser.id).length;
  const confirmReset = () =>
    Alert.alert('Reset demo data?', 'Pilot data returns to the Shrirampur seed set.', [
      { text: 'Cancel' },
      { text: 'Reset', style: 'destructive', onPress: resetDemoData },
    ]);

  return (
    <ScrollView
      style={styles.page}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}>
      <PageHeader
        eyebrow="My Account"
        title="My Profile"
        lede="Your Sevak identity, verified seva points and account settings."
      />

      <View style={styles.profileCard}>
        <View style={styles.profileRow}>
          <Avatar name={currentUser.name} size={64} color={COLORS.charcoal} />
          <View style={styles.profileBody}>
            <Text style={styles.profileName}>{currentUser.name}</Text>
            <Text style={styles.meta}>+91 {currentUser.mobile}</Text>
            <Text style={styles.meta}>{currentUser.city}, {currentUser.state}</Text>
          </View>
        </View>
        <View style={styles.chipRow}>
          <RoleBadge role={currentUser.role} />
          <StatusTag status={currentUser.status} />
          <Badge text={currentUser.sevakId} color={COLORS.primaryDeep} bg={COLORS.creamDeep} />
        </View>
      </View>

      <StatPanel
        columns={3}
        items={[
          { value: pts.points, label: 'Seva Points' },
          { value: pts.attendanceCount, label: 'Verified Days' },
          { value: myReg, label: 'Vihars Joined' },
        ]}
      />

      <SectionHeading title="Quick Access" />
      <View style={styles.listPanel}>
        {QUICK_ACCESS.map((item, i) => (
          <TouchableOpacity
            key={item.key}
            style={[styles.menuRow, i < QUICK_ACCESS.length - 1 && styles.rowDivider]}
            onPress={() => navigate(item.key)}
            activeOpacity={0.88}
            accessibilityRole="button"
            accessibilityLabel={item.label}>
            <View style={styles.menuIcon}>
              <Ionicons name={item.icon} size={20} color={COLORS.charcoal} />
            </View>
            <View style={styles.menuBody}>
              <Text style={styles.menuTitle}>{item.label}</Text>
              <Text style={styles.meta}>{item.desc}</Text>
            </View>
            <Ionicons name="chevron-forward" size={16} color={COLORS.primaryDeep} />
          </TouchableOpacity>
        ))}
      </View>

      <View style={styles.profileActions}>
        <SecondaryButton
          title="Demo Mode — Login Removed"
          onPress={() =>
            Alert.alert(
              'Demo Mode',
              'The Login / Register screen has been removed for the pilot. You are signed in automatically as Super Admin (Piyush Kumat). Real Firebase phone login returns in Phase 2.'
            )
          }
        />
      </View>
      <TouchableOpacity
        style={styles.resetLink}
        onPress={confirmReset}
        accessibilityRole="button"
        accessibilityLabel="Reset demo data">
        <Text style={styles.resetLinkText}>Reset demo data</Text>
      </TouchableOpacity>

      <Text style={styles.footer}>
        Jain Vihar Seva v1.0 • Founder: Piyush Kumat, Shrirampur{'\n'}🙏 जय जिनेंद्र!
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: COLORS.creamLight },
  content: { paddingBottom: 32 },

  header: { paddingHorizontal: PAGE_PAD, paddingTop: 18 },
  backRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 14, alignSelf: 'flex-start' },
  backText: {
    fontFamily: FONTS.bold,
    fontSize: 11,
    lineHeight: 14,
    letterSpacing: 1.1,
    textTransform: 'uppercase',
    color: COLORS.primaryDeep,
  },
  eyebrow: {
    fontFamily: FONTS.bold,
    fontSize: 10,
    lineHeight: 14,
    letterSpacing: 1.5,
    textTransform: 'uppercase',
    color: COLORS.primaryDeep,
  },
  title: {
    fontFamily: FONTS.display,
    fontSize: 31,
    lineHeight: 36,
    letterSpacing: -0.5,
    color: COLORS.ink,
    marginTop: 6,
  },
  lede: {
    fontFamily: FONTS.regular,
    fontSize: 13,
    lineHeight: 19,
    color: COLORS.steel,
    marginTop: 8,
  },

  sectionHead: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: PAGE_PAD,
    marginTop: 26,
    marginBottom: 12,
  },
  sectionTitle: {
    fontFamily: FONTS.display,
    fontSize: 21,
    lineHeight: 26,
    letterSpacing: -0.2,
    color: COLORS.ink,
  },
  sectionRule: { flex: 1, height: 1, backgroundColor: COLORS.border, marginLeft: 12 },

  statPanel: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginHorizontal: PAGE_PAD,
    marginTop: 18,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    overflow: 'hidden',
  },
  statCell: { alignItems: 'center', paddingVertical: 14, paddingHorizontal: 8 },
  statCellRight: { borderRightWidth: 1, borderRightColor: COLORS.border },
  statCellBottom: { borderBottomWidth: 1, borderBottomColor: COLORS.border },
  statValue: { fontFamily: FONTS.display, fontSize: 26, lineHeight: 30, color: COLORS.ink },
  statLabel: {
    fontFamily: FONTS.regular,
    fontSize: 10,
    lineHeight: 14,
    color: COLORS.steel,
    textAlign: 'center',
    marginTop: 4,
  },

  tabsWrap: {
    marginHorizontal: PAGE_PAD,
    marginTop: 24,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  tabsRow: { paddingRight: 8 },
  tab: {
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: -1,
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  tabActive: { borderBottomColor: COLORS.primary },
  tabText: { fontFamily: FONTS.medium, fontSize: 12, lineHeight: 16, color: COLORS.steel },
  tabTextActive: { fontFamily: FONTS.bold, color: COLORS.primaryDeep },

  card: {
    marginHorizontal: PAGE_PAD,
    marginBottom: 12,
    padding: 16,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
  },
  cardMeta: {
    fontFamily: FONTS.bold,
    fontSize: 10,
    lineHeight: 14,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    color: COLORS.primaryDeep,
    marginBottom: 5,
  },
  cardTitle: { fontFamily: FONTS.medium, fontSize: 15, lineHeight: 20, color: COLORS.ink },
  cardBody: {
    fontFamily: FONTS.regular,
    fontSize: 13,
    lineHeight: 19,
    color: COLORS.steel,
    marginTop: 5,
  },
  meta: { fontFamily: FONTS.regular, fontSize: 12, lineHeight: 17, color: COLORS.steel, marginTop: 3 },
  detail: {
    fontFamily: FONTS.regular,
    fontSize: 11,
    lineHeight: 16,
    letterSpacing: 0.3,
    color: COLORS.steel,
    marginTop: 3,
  },
  actionRow: { flexDirection: 'row', gap: 10, marginTop: 14 },
  rejectBtn: { borderColor: COLORS.primaryDeep },
  linkRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 14, alignSelf: 'flex-start' },
  link: { fontFamily: FONTS.bold, fontSize: 12, lineHeight: 16, color: COLORS.primaryDeep },

  rowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: PAGE_PAD,
    marginBottom: 10,
    padding: 13,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
  },
  rowBody: { flex: 1, minWidth: 0, marginLeft: 12, marginRight: 10 },
  rowTitle: { fontFamily: FONTS.medium, fontSize: 14, lineHeight: 19, color: COLORS.ink },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 7 },

  listPanel: {
    marginHorizontal: PAGE_PAD,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    overflow: 'hidden',
  },
  rowDivider: { borderBottomWidth: 1, borderBottomColor: COLORS.border },

  emptyWrap: {
    marginHorizontal: PAGE_PAD,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
  },
  emptyLine: {
    marginHorizontal: PAGE_PAD,
    fontFamily: FONTS.regular,
    fontSize: 13,
    lineHeight: 19,
    color: COLORS.steel,
  },

  formPanel: {
    marginHorizontal: PAGE_PAD,
    padding: 16,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
  },
  field: { marginBottom: 16 },
  fieldLabel: {
    fontFamily: FONTS.bold,
    fontSize: 10,
    lineHeight: 14,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    color: COLORS.charcoal,
    marginBottom: 7,
  },
  input: {
    minHeight: 48,
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 8,
    fontFamily: FONTS.regular,
    fontSize: 15,
    lineHeight: 20,
    color: COLORS.ink,
  },
  inputMultiline: { minHeight: 104, paddingTop: 12 },

  note: {
    marginHorizontal: PAGE_PAD,
    marginBottom: 12,
    fontFamily: FONTS.regular,
    fontSize: 13,
    lineHeight: 19,
    color: COLORS.steel,
  },
  auditRow: { flexDirection: 'row', alignItems: 'flex-start', padding: 14 },
  auditIndex: {
    width: 26,
    fontFamily: FONTS.bold,
    fontSize: 11,
    lineHeight: 18,
    letterSpacing: 0.4,
    color: COLORS.primaryDeep,
  },
  auditBody: { flex: 1, minWidth: 0 },
  auditText: { fontFamily: FONTS.regular, fontSize: 13, lineHeight: 19, color: COLORS.ink },
  resetWrap: { marginHorizontal: PAGE_PAD, marginTop: 18 },

  deniedCard: {
    marginHorizontal: PAGE_PAD,
    marginTop: 20,
    padding: 22,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
  },
  deniedIcon: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.creamDeep,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 8,
  },
  deniedTitle: {
    fontFamily: FONTS.display,
    fontSize: 20,
    lineHeight: 25,
    color: COLORS.ink,
    marginTop: 14,
  },
  deniedBody: {
    fontFamily: FONTS.regular,
    fontSize: 13,
    lineHeight: 19,
    color: COLORS.steel,
    marginTop: 6,
  },

  profileCard: {
    marginHorizontal: PAGE_PAD,
    marginTop: 18,
    padding: 18,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
  },
  profileRow: { flexDirection: 'row', alignItems: 'center' },
  profileBody: { flex: 1, minWidth: 0, marginLeft: 14 },
  profileName: {
    fontFamily: FONTS.display,
    fontSize: 23,
    lineHeight: 28,
    letterSpacing: -0.3,
    color: COLORS.ink,
  },

  menuRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 13 },
  menuIcon: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.creamLight,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 8,
  },
  menuBody: { flex: 1, minWidth: 0, marginLeft: 12, marginRight: 10 },
  menuTitle: { fontFamily: FONTS.medium, fontSize: 14, lineHeight: 19, color: COLORS.ink },

  profileActions: { marginHorizontal: PAGE_PAD, marginTop: 24 },
  resetLink: { alignSelf: 'center', marginTop: 16, padding: 8 },
  resetLinkText: {
    fontFamily: FONTS.medium,
    fontSize: 12,
    lineHeight: 16,
    color: COLORS.primaryDeep,
    textDecorationLine: 'underline',
  },

  footer: {
    fontFamily: FONTS.regular,
    fontSize: 11,
    lineHeight: 16,
    color: COLORS.steel,
    textAlign: 'center',
    marginTop: 14,
    paddingHorizontal: 24,
  },
});
