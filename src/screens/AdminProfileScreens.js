import Text from '../components/AppText';
import { expo as release } from '../../app.json';
import React from 'react';
import { View, Pressable, StyleSheet, Alert, Platform, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, FONTS } from '../theme';
import { useApp } from '../store/AppContext';
import { Avatar, LanguageSwitcher, PrimaryButton, RoleBadge, SecondaryButton } from '../components/ui';
import { Page } from '../components/Accessible';

// Profile
const PROFILE_LINKS = [
  { key: 'history', icon: 'document-text-outline', labelKey: 'link_history' },
  { key: 'attendance', icon: 'checkmark-circle-outline', labelKey: 'link_attendance' },
  { key: 'top3', icon: 'trophy-outline', labelKey: 'link_top3' },
  { key: 'notifications', icon: 'notifications-outline', labelKey: 'link_notifications' },
  { key: 'saints', icon: 'person-circle-outline', labelKey: 'link_saints' },
  { key: 'sevaks', icon: 'people-outline', labelKey: 'link_sevaks' },
];

function LinkGroup({ title, links, navigate }) {
  const { t } = useApp();
  return (
    <View style={{ gap: 10 }}>
      <Text style={styles.sectionTitle} accessibilityRole="header">{title}</Text>
      <View style={styles.list}>
        {links.map(({ key, icon, labelKey }, index) => (
          <Pressable key={key} onPress={() => navigate(key)} accessibilityRole="button"
            style={({ pressed }) => [styles.menuRow, index > 0 && styles.menuRowDivider, pressed && styles.menuRowPressed]}>
            <Ionicons accessible={false} name={icon} size={22} color={COLORS.primaryDeep} />
            <Text style={styles.menuLabel}>{t(labelKey)}</Text>
            <Ionicons accessible={false} name="chevron-forward" size={19} color={COLORS.muted} />
          </Pressable>
        ))}
      </View>
    </View>
  );
}

export function ProfileScreen({ navigate, admin = false, right }) {
  const { currentUser: user, state, logout, t } = useApp();
  const { width, fontScale } = useWindowDimensions();
  const narrow = width / fontScale < 360;
  const location = [user.city, user.state].filter(Boolean).join(', ');
  const build = Platform.OS === 'ios' ? release.ios.buildNumber : release.android.versionCode;
  const stats = [
    ...(admin ? [['stat_published_word', state.vihars.filter(v => v.createdBy === user.id).length]] : []),
    ['stat_joined_word', state.registrations.filter(r => r.userId === user.id).length],
    ['stat_checkins_word', state.attendance.filter(a => a.userId === user.id).length],
  ];
  return (
    <Page title={t(admin ? 'admin_account_title' : 'profile_title')} right={right}>
      <View style={styles.infoCard}>
        <View style={[styles.identity, narrow && { flexDirection: 'column', alignItems: 'flex-start' }]}>
          <Avatar name={user.name} size={60} color={COLORS.primaryDeep} />
          <View style={{ minWidth: 0, flexShrink: 1, gap: 4 }}>
            <Text style={styles.profileName} accessibilityRole="header">{user.name}</Text>
            {!!location && <Text style={styles.profileMeta}>{location}</Text>}
            {!!user.mobile && <Text selectable style={styles.profileMeta}>+91 {user.mobile}</Text>}
            {!!user.accountRef && <Text selectable style={styles.profileMeta}>{t('account_reference')} · {user.accountRef}</Text>}
            {admin && <RoleBadge role={user.role} />}
          </View>
        </View>
        <View style={[styles.stats, narrow && { flexDirection: 'column' }]}>
          {stats.map(([key, count]) => (
            <View key={key} style={narrow ? styles.metricRow : styles.metric}>
              <Text style={styles.metricValue}>{count}</Text>
              <Text style={styles.metricLabel}>{t(key)}</Text>
            </View>
          ))}
        </View>
      </View>
      {admin && <PrimaryButton title={t('add_vihar_btn')} icon="add-circle-outline" onPress={() => navigate('add')} />}
      <LanguageSwitcher />
      <LinkGroup title={t('profile_seva')} links={PROFILE_LINKS.slice(0,3)} navigate={navigate} />
      <LinkGroup title={t('profile_community')} links={PROFILE_LINKS.slice(3)} navigate={navigate} />
      <SecondaryButton title={t('sign_out_btn')} danger style={styles.signOutButton}
        onPress={() => Alert.alert(t('sign_out_confirm_title'), t('sign_out_confirm_body'), [
          { text: t('cancel'), style: 'cancel' }, { text: t('sign_out_btn'), style: 'destructive', onPress: logout },
        ])} />
      <Text style={styles.version}>{release.name} · v{release.version} ({build})</Text>
    </Page>
  );
}

const styles = StyleSheet.create({
  // Flat Mistral panels: white card, 1px hairline, 12px corners, no shadow.
  infoCard: { backgroundColor: COLORS.card, borderWidth: 1, borderColor: COLORS.border, borderRadius: 12, padding: 18, gap: 16 },
  identity: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  identityText: { flex: 1, minWidth: 0, gap: 3 },
  profileName: { fontFamily: FONTS.display, fontSize: 26, lineHeight: 32, letterSpacing: -0.3, color: COLORS.ink },
  profileMeta: { fontFamily: FONTS.regular, fontSize: 17, lineHeight: 24, color: COLORS.muted },
  version: { textAlign: 'center', color: COLORS.muted, fontFamily: FONTS.regular, fontSize: 13 },
  stats: { borderTopWidth: 1, borderColor: COLORS.border, paddingTop: 14, flexDirection: 'row', gap: 10 },
  metric: { flex: 1, alignItems: 'center' },
  metricRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  metricValue: { fontFamily: FONTS.display, fontSize: 24, lineHeight: 30, color: COLORS.primaryDeep },
  metricLabel: { fontFamily: FONTS.medium, fontSize: 14, lineHeight: 21, textAlign: 'center', color: COLORS.ink, flexShrink: 1 },
  signOutButton: { backgroundColor: COLORS.card, borderRadius: 8 },
  sectionTitle: { fontFamily: FONTS.display, fontSize: 24, lineHeight: 31, letterSpacing: -0.3, color: COLORS.ink },
  list: { backgroundColor: COLORS.card, borderWidth: 1, borderColor: COLORS.border, borderRadius: 12, paddingHorizontal: 18 },
  menuRow: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 56, paddingVertical: 12 },
  menuRowDivider: { borderTopWidth: 1, borderTopColor: COLORS.border },
  menuRowPressed: { opacity: 0.6 },
  menuLabel: { flex: 1, minWidth: 0, fontFamily: FONTS.bold, fontSize: 17, lineHeight: 24, color: COLORS.ink },
});
