import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, TextInput } from 'react-native';
import { COLORS, FONTS, SUNSET, initials, roleBadgeColor } from '../theme';

const BORDER_STRONG = '#c7c7c7';
const DISABLED_BG = '#E8E2D2';
const DANGER = '#991B1B';
const DANGER_BORDER = '#D9A3A3';

export function SunsetStripe({ style, height = 6 }) {
  return (
    <View
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      style={[styles.sunsetStripe, { height }, style]}>
      {SUNSET.map((color, i) => (
        <View key={i} style={[styles.sunsetBand, { backgroundColor: color }]} />
      ))}
    </View>
  );
}

export function LogoBadge({ size = 52 }) {
  return (
    <View style={[styles.logo, { width: size, height: size }]}>
      <Text style={{ fontSize: size * 0.42 }}>🪷</Text>
    </View>
  );
}

// Pick ink or white initials for readable contrast on any caller-supplied colour.
function onColorFor(bg) {
  if (typeof bg !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(bg)) return '#FFFFFF';
  const lin = (hex) => Math.pow(parseInt(hex, 16) / 255, 2.2);
  const lum = 0.2126 * lin(bg.slice(1, 3)) + 0.7152 * lin(bg.slice(3, 5)) + 0.0722 * lin(bg.slice(5, 7));
  return lum > 0.21 ? COLORS.ink : '#FFFFFF';
}

export function Avatar({ name, size = 44, color = COLORS.primaryDeep }) {
  return (
    <View style={[styles.avatar, { width: size, height: size, backgroundColor: color }]}>
      <Text style={[styles.avatarText, { fontSize: size * 0.36, color: onColorFor(color) }]}>
        {initials(name) || '?'}
      </Text>
    </View>
  );
}

export function Badge({ text, color = COLORS.green, bg = COLORS.greenBg }) {
  const ruleColor = /^#[0-9a-fA-F]{6}$/.test(color || '') ? color + '33' : 'transparent';
  return (
    <View style={[styles.badge, { backgroundColor: bg, borderColor: ruleColor }]}>
      <Text style={[styles.badgeText, { color }]}>{text}</Text>
    </View>
  );
}

export function RoleBadge({ role }) {
  const c = roleBadgeColor(role);
  // Pale role tints need deeper text to stay legible at badge size.
  const textColor =
    c === COLORS.primary || c === COLORS.saffron ? COLORS.primaryDeep
    : c === COLORS.stone ? COLORS.steel
    : c;
  return <Badge text={role} color={textColor} bg={c + '1F'} />;
}

export function StatusBadge({ status }) {
  if (status === 'approved' || status === 'active') return <Badge text={status === 'active' ? 'Active' : 'Approved'} color={COLORS.green} bg={COLORS.greenBg} />;
  if (status === 'pending') return <Badge text="Pending Approval" color="#92400E" bg={COLORS.amberBg} />;
  if (status === 'rejected') return <Badge text="Rejected" color={DANGER} bg={COLORS.redBg} />;
  return <Badge text={status} color={COLORS.muted} bg={COLORS.cream} />;
}

export function PrimaryButton({ title, onPress, style, disabled, small }) {
  return (
    <TouchableOpacity
      style={[styles.primaryBtn, small && styles.primaryBtnSmall, disabled && styles.btnDisabled, style]}
      onPress={onPress} disabled={disabled} activeOpacity={0.85}
      accessibilityRole="button" accessibilityState={{ disabled: !!disabled }}>
      <Text style={[styles.primaryBtnText, small && { fontSize: 13 }, disabled && styles.btnDisabledText]}>{title}</Text>
    </TouchableOpacity>
  );
}

export function SecondaryButton({ title, onPress, style, small, danger }) {
  return (
    <TouchableOpacity
      style={[styles.secondaryBtn, small && styles.secondaryBtnSmall, danger && styles.secondaryBtnDanger, style]}
      onPress={onPress} activeOpacity={0.85} accessibilityRole="button">
      <Text style={[styles.secondaryBtnText, small && { fontSize: 13 }, danger && { color: DANGER }]}>{title}</Text>
    </TouchableOpacity>
  );
}

export function Field({ label, ...props }) {
  return (
    <View style={{ marginBottom: 16 }}>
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
      <View style={styles.headerRow}>
        <View style={{ flex: 1 }}>
          <Text style={styles.headerTitle}>{title}</Text>
          {!!subtitle && <Text style={styles.headerSub}>{subtitle}</Text>}
        </View>
        {right}
      </View>
    </View>
  );
}

export function StatCard({ value, label, emoji }) {
  return (
    <View style={styles.statCard}>
      <View style={styles.statBody}>
        <Text style={{ fontSize: 20 }}>{emoji}</Text>
        <Text style={styles.statValue}>{value}</Text>
        <Text style={styles.statLabel}>{label}</Text>
      </View>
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
  sunsetStripe: { flexDirection: 'row', width: '100%' },
  sunsetBand: { flex: 1 },
  // Jain lotus mark: ink tile, sunshine rule.
  logo: {
    backgroundColor: COLORS.ink, alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderColor: COLORS.gold, borderRadius: 8,
  },
  avatar: { alignItems: 'center', justifyContent: 'center', borderRadius: 8 },
  avatarText: { fontFamily: FONTS.display },
  badge: {
    alignSelf: 'flex-start', paddingHorizontal: 9, paddingVertical: 4,
    borderRadius: 99, borderWidth: 1,
  },
  badgeText: {
    fontFamily: FONTS.bold, fontSize: 11, lineHeight: 14,
    letterSpacing: 0.6, textTransform: 'uppercase',
  },
  // Orange action on primary-deep so white label text passes contrast.
  primaryBtn: {
    backgroundColor: COLORS.primaryDeep, borderWidth: 1, borderColor: COLORS.primaryDeep,
    borderRadius: 8, paddingVertical: 14, paddingHorizontal: 20, minHeight: 48,
    alignItems: 'center', justifyContent: 'center',
  },
  primaryBtnSmall: { paddingVertical: 9, paddingHorizontal: 14, minHeight: 38 },
  primaryBtnText: {
    color: '#FFFFFF', fontFamily: FONTS.bold,
    fontSize: 15, lineHeight: 20, letterSpacing: 0.2,
  },
  btnDisabled: { backgroundColor: DISABLED_BG, borderColor: DISABLED_BG },
  btnDisabledText: { color: COLORS.steel },
  secondaryBtn: {
    backgroundColor: COLORS.card, borderWidth: 1, borderColor: BORDER_STRONG,
    borderRadius: 8, paddingVertical: 13, paddingHorizontal: 20, minHeight: 48,
    alignItems: 'center', justifyContent: 'center',
  },
  secondaryBtnSmall: { paddingVertical: 9, paddingHorizontal: 14, minHeight: 38 },
  secondaryBtnDanger: { borderColor: DANGER_BORDER },
  secondaryBtnText: {
    color: COLORS.ink, fontFamily: FONTS.bold,
    fontSize: 15, lineHeight: 20, letterSpacing: 0.2,
  },
  label: {
    fontFamily: FONTS.bold, fontSize: 11, lineHeight: 14,
    letterSpacing: 1.2, textTransform: 'uppercase', color: COLORS.charcoal, marginBottom: 8,
  },
  input: {
    backgroundColor: COLORS.card, borderWidth: 1, borderColor: BORDER_STRONG,
    borderRadius: 8, paddingHorizontal: 14, paddingVertical: 12, minHeight: 48,
    fontFamily: FONTS.regular, fontSize: 15, lineHeight: 20, color: COLORS.ink,
  },
  header: { paddingHorizontal: 20, paddingTop: 18, paddingBottom: 14 },
  headerRow: { flexDirection: 'row', alignItems: 'center' },
  headerTitle: {
    fontFamily: FONTS.display, fontSize: 28, lineHeight: 33,
    letterSpacing: -0.3, color: COLORS.ink,
  },
  headerSub: {
    fontFamily: FONTS.regular, fontSize: 13, lineHeight: 19,
    color: COLORS.steel, marginTop: 3,
  },
  statCard: {
    flex: 1, backgroundColor: COLORS.card, borderWidth: 1, borderColor: COLORS.border,
    borderRadius: 12, marginHorizontal: 4, overflow: 'hidden',
  },
  statBody: { padding: 14, paddingTop: 12, alignItems: 'center' },
  statValue: {
    fontFamily: FONTS.display, fontSize: 26, lineHeight: 30,
    color: COLORS.ink, marginTop: 4,
  },
  statLabel: {
    fontFamily: FONTS.medium, fontSize: 10, lineHeight: 13,
    letterSpacing: 0.8, textTransform: 'uppercase', color: COLORS.steel,
    textAlign: 'center', marginTop: 3,
  },
  empty: { alignItems: 'center', padding: 36, paddingHorizontal: 24 },
  emptyTitle: {
    fontFamily: FONTS.display, fontSize: 21, lineHeight: 26,
    color: COLORS.ink, marginTop: 12, textAlign: 'center',
  },
  emptyBody: {
    fontFamily: FONTS.regular, fontSize: 13, lineHeight: 19,
    color: COLORS.steel, marginTop: 6, textAlign: 'center',
  },
});
