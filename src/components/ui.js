import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, TextInput } from 'react-native';
import { COLORS, initials, roleBadgeColor } from '../theme';

export function LogoBadge({ size = 52 }) {
  return (
    <View style={[styles.logo, { width: size, height: size, borderRadius: size / 2 }]}>
      <Text style={{ fontSize: size * 0.42 }}>🪷</Text>
    </View>
  );
}

export function Avatar({ name, size = 44, color = COLORS.maroon }) {
  return (
    <View style={[styles.avatar, { width: size, height: size, borderRadius: size / 2, backgroundColor: color }]}>
      <Text style={[styles.avatarText, { fontSize: size * 0.36 }]}>{initials(name) || '?'}</Text>
    </View>
  );
}

export function Badge({ text, color = COLORS.green, bg = COLORS.greenBg }) {
  return (
    <View style={[styles.badge, { backgroundColor: bg }]}>
      <Text style={[styles.badgeText, { color }]}>{text}</Text>
    </View>
  );
}

export function RoleBadge({ role }) {
  const c = roleBadgeColor(role);
  return <Badge text={role} color={c} bg={c + '1F'} />;
}

export function StatusBadge({ status }) {
  if (status === 'approved' || status === 'active') return <Badge text={status === 'active' ? 'Active' : 'Approved'} color={COLORS.green} bg={COLORS.greenBg} />;
  if (status === 'pending') return <Badge text="Pending Approval" color="#92400E" bg={COLORS.amberBg} />;
  if (status === 'rejected') return <Badge text="Rejected" color="#991B1B" bg={COLORS.redBg} />;
  return <Badge text={status} color={COLORS.muted} bg={COLORS.cream} />;
}

export function PrimaryButton({ title, onPress, style, disabled, small }) {
  return (
    <TouchableOpacity
      style={[styles.primaryBtn, small && styles.primaryBtnSmall, disabled && styles.btnDisabled, style]}
      onPress={onPress} disabled={disabled} activeOpacity={0.85}>
      <Text style={[styles.primaryBtnText, small && { fontSize: 13 }]}>{title}</Text>
    </TouchableOpacity>
  );
}

export function SecondaryButton({ title, onPress, style, small, danger }) {
  return (
    <TouchableOpacity style={[styles.secondaryBtn, small && styles.secondaryBtnSmall, style]} onPress={onPress} activeOpacity={0.85}>
      <Text style={[styles.secondaryBtnText, small && { fontSize: 13 }, danger && { color: '#991B1B' }]}>{title}</Text>
    </TouchableOpacity>
  );
}

export function Field({ label, ...props }) {
  return (
    <View style={{ marginBottom: 14 }}>
      {!!label && <Text style={styles.label}>{label}</Text>}
      <TextInput
        placeholderTextColor={COLORS.faint}
        style={styles.input}
        {...props}
      />
    </View>
  );
}

export function ScreenHeader({ title, subtitle, right }) {
  return (
    <View style={styles.header}>
      <View style={{ flex: 1 }}>
        <Text style={styles.headerTitle}>{title}</Text>
        {!!subtitle && <Text style={styles.headerSub}>{subtitle}</Text>}
      </View>
      {right}
    </View>
  );
}

export function StatCard({ value, label, emoji }) {
  return (
    <View style={styles.statCard}>
      <Text style={{ fontSize: 20 }}>{emoji}</Text>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

export function EmptyState({ emoji = '🪷', title, body }) {
  return (
    <View style={styles.empty}>
      <Text style={{ fontSize: 40 }}>{emoji}</Text>
      <Text style={styles.emptyTitle}>{title}</Text>
      {!!body && <Text style={styles.emptyBody}>{body}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  logo: { backgroundColor: COLORS.maroon, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: COLORS.gold },
  avatar: { alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: '#fff', fontWeight: '800' },
  badge: { alignSelf: 'flex-start', paddingHorizontal: 9, paddingVertical: 3, borderRadius: 999 },
  badgeText: { fontSize: 11, fontWeight: '700' },
  primaryBtn: { backgroundColor: COLORS.maroon, paddingVertical: 14, paddingHorizontal: 18, borderRadius: 14, alignItems: 'center' },
  primaryBtnSmall: { paddingVertical: 9, paddingHorizontal: 14, borderRadius: 10 },
  primaryBtnText: { color: '#fff', fontWeight: '800', fontSize: 15 },
  btnDisabled: { opacity: 0.45 },
  secondaryBtn: { backgroundColor: '#fff', borderWidth: 1.5, borderColor: COLORS.border, paddingVertical: 13, paddingHorizontal: 18, borderRadius: 14, alignItems: 'center' },
  secondaryBtnSmall: { paddingVertical: 9, paddingHorizontal: 14, borderRadius: 10 },
  secondaryBtnText: { color: COLORS.maroon, fontWeight: '700', fontSize: 15 },
  label: { fontSize: 13, fontWeight: '700', color: COLORS.ink, marginBottom: 6 },
  input: { backgroundColor: '#fff', borderWidth: 1.5, borderColor: COLORS.border, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontSize: 15, color: COLORS.ink },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 18, paddingTop: 14, paddingBottom: 10 },
  headerTitle: { fontSize: 24, fontWeight: '900', color: COLORS.ink },
  headerSub: { fontSize: 13, color: COLORS.muted, marginTop: 2 },
  statCard: { flex: 1, backgroundColor: '#fff', borderWidth: 1, borderColor: COLORS.border, borderRadius: 16, padding: 12, alignItems: 'center', marginHorizontal: 4 },
  statValue: { fontSize: 20, fontWeight: '900', color: COLORS.maroon, marginTop: 4 },
  statLabel: { fontSize: 11, color: COLORS.muted, textAlign: 'center', marginTop: 2, fontWeight: '600' },
  empty: { alignItems: 'center', padding: 32 },
  emptyTitle: { fontSize: 17, fontWeight: '800', color: COLORS.ink, marginTop: 10, textAlign: 'center' },
  emptyBody: { fontSize: 13, color: COLORS.muted, marginTop: 6, textAlign: 'center', lineHeight: 19 },
});
