import React from 'react';
import { View, Text, Pressable, StyleSheet, Alert } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, FONTS } from '../theme';
import { useApp } from '../store/AppContext';
import { Avatar, LanguageSwitcher, SecondaryButton } from '../components/ui';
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

export function ProfileScreen({ navigate }) {
  const { currentUser, state, logout, t } = useApp();
  const myReg = state.registrations.filter(r => r.userId === currentUser.id).length;
  const mobile = currentUser?.mobile ? `+91 ${currentUser.mobile}` : '';
  const location = [currentUser?.city, currentUser?.state].filter(Boolean).join(', ');

  return (
    <Page title={t('profile_title')}>
      <View style={styles.infoCard}>
        <View style={styles.identity}>
          <Avatar name={currentUser?.name} size={72} color={COLORS.primaryDeep} />
          <View style={styles.identityText}>
            <Text style={styles.profileName} accessibilityRole="header">{currentUser?.name}</Text>
            {!!mobile && <Text style={styles.profileMeta}>{mobile}</Text>}
            {!!location && <Text style={styles.profileMeta}>{location}</Text>}
          </View>
        </View>
        <View style={styles.metric}>
          <Text style={styles.metricValue}>{myReg}</Text>
          <Text style={styles.metricLabel}>{t('vihars_joined_word')}</Text>
        </View>
      </View>

      <LanguageSwitcher />

      <Text style={styles.sectionTitle} accessibilityRole="header">{t('quick_access_title')}</Text>

      <View style={styles.list}>
        {PROFILE_LINKS.map(({ key, icon, labelKey }, index) => (
          <Pressable
            key={key}
            onPress={() => navigate(key)}
            accessibilityRole="button"
            accessibilityLabel={t(labelKey)}
            style={({ pressed }) => [styles.menuRow, index > 0 && styles.menuRowDivider, pressed && styles.menuRowPressed]}
          >
            <Ionicons accessible={false} name={icon} size={26} color={COLORS.primaryDeep} />
            <Text style={styles.menuLabel}>{t(labelKey)}</Text>
            <Ionicons accessible={false} name="chevron-forward" size={24} color={COLORS.muted} />
          </Pressable>
        ))}
      </View>
      <SecondaryButton
        title={t('sign_out_btn')}
        danger
        style={styles.signOutButton}
        onPress={() => Alert.alert(t('sign_out_confirm_title'), t('sign_out_confirm_body'), [
          { text: t('cancel'), style: 'cancel' }, { text: t('sign_out_btn'), onPress: logout },
        ])}
      />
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
  // Mistral badge-cream: deeper cream chip, editorial stat number.
  metric: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 8, backgroundColor: COLORS.creamDeep, borderRadius: 999, paddingVertical: 8, paddingHorizontal: 14 },
  metricValue: { fontFamily: FONTS.display, fontSize: 24, lineHeight: 30, color: COLORS.primaryDeep },
  metricLabel: { fontFamily: FONTS.medium, fontSize: 16, lineHeight: 22, color: COLORS.ink, flexShrink: 1 },
  signOutButton: { backgroundColor: COLORS.card, borderRadius: 8 },
  sectionTitle: { fontFamily: FONTS.display, fontSize: 24, lineHeight: 31, letterSpacing: -0.3, color: COLORS.ink },
  list: { backgroundColor: COLORS.card, borderWidth: 1, borderColor: COLORS.border, borderRadius: 12, paddingHorizontal: 18 },
  menuRow: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 56, paddingVertical: 12 },
  menuRowDivider: { borderTopWidth: 1, borderTopColor: COLORS.border },
  menuRowPressed: { opacity: 0.6 },
  menuLabel: { flex: 1, minWidth: 0, fontFamily: FONTS.bold, fontSize: 17, lineHeight: 24, color: COLORS.ink },
});
