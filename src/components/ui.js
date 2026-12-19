import Text from './AppText';
import React, { useState } from 'react';
import { View, TouchableOpacity, StyleSheet, TextInput, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, FONTS, initials, roleBadgeColor } from '../theme';
import { useApp } from '../store/AppContext';
import { LANGUAGES } from '../i18n';

const PRIMARY_DEEP = COLORS.primaryDeep;
const INK = COLORS.ink;
const INK_TINT = '#3d3d3d';
const MUTED = COLORS.muted;
const BORDER = COLORS.border;
const BORDER_STRONG = '#c7c7c7';
const BEIGE_DEEP = '#e6d5a8';
const CREAM = COLORS.cream;
const CREAM_LIGHT = COLORS.creamLight;
const CREAM_DEEP = COLORS.creamDeep;
const CARD = COLORS.card;
const GREEN = COLORS.green;
const GREEN_BG = COLORS.greenBg;
const AMBER_BG = COLORS.amberBg;
const RED_BG = COLORS.redBg;
const DANGER = '#991B1B';
const PENDING_INK = '#92400E';
const DISABLED_BG = '#e5e5e5';

const MIN_CONTROL = 56;

// Strip emoji / decorative symbols from legacy caller strings (titles and
// badge text) so nothing renders an emoji, while keeping the visible words.
const cleanText = (value = '') =>
  Array.from(String(value ?? ''))
    .filter((ch) => {
      const cp = ch.codePointAt(0);
      const isEmoji = cp >= 0x1f000 && cp <= 0x1faff;
      const isSymbol = cp >= 0x2600 && cp <= 0x27bf;
      const isArrow = cp >= 0x2190 && cp <= 0x21ff;
      return !isEmoji && !isSymbol && !isArrow && cp !== 0xfe0f && cp !== 0x200d;
    })
    .join('')
    .replace(/\s+/g, ' ')
    .trim();

const firstCodePoint = (value = '') => {
  const ch = Array.from(String(value || ''))[0];
  return ch ? ch.codePointAt(0) : 0;
};

// Pick the higher-contrast ink (white or ink) for text on `bg`, so pale
// avatar colours stay readable without changing callers.
function readableOn(bg) {
  if (!bg || typeof bg !== 'string' || bg[0] !== '#') return '#FFFFFF';
  let hex = bg.slice(1);
  if (hex.length === 3) hex = hex.split('').map((c) => c + c).join('');
  if (hex.length !== 6 && hex.length !== 8) return '#FFFFFF';
  const lum = (h) => {
    const c = parseInt(h, 16) / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  };
  const rel = 0.2126 * lum(hex.slice(0, 2)) + 0.7152 * lum(hex.slice(2, 4)) + 0.0722 * lum(hex.slice(4, 6));
  const inkLum = 0.2126 * lum('1f') + 0.7152 * lum('1f') + 0.0722 * lum('1f');
  const contrast = (otherLum) => {
    const hi = Math.max(rel, otherLum);
    const lo = Math.min(rel, otherLum);
    return (hi + 0.05) / (lo + 0.05);
  };
  return contrast(1) >= contrast(inkLum) ? '#FFFFFF' : INK;
}

// Ionicon for legacy `emoji` props (accepted for compatibility, never
// rendered) and for stat / empty-state labels.
function iconForStat(emoji, label, icon) {
  if (icon) return icon;
  const text = String(label || '').toLowerCase();
  if (text.includes('pending')) return 'time-outline';
  if (text.includes('user') || text.includes('people')) return 'people-outline';
  if (text.includes('attendance') || text.includes('verified')) return 'checkmark-circle-outline';
  if (text.includes('vihar')) return 'footsteps-outline';
  switch (firstCodePoint(emoji)) {
    case 0x1f4ff: return 'footsteps-outline'; // legacy prayer-beads emoji
    case 0x23f3: return 'time-outline'; // legacy hourglass emoji
    case 0x1f465: return 'people-outline'; // legacy busts emoji
    case 0x2705: return 'checkmark-circle-outline'; // legacy check-mark emoji
    case 0x1f512: return 'lock-closed-outline'; // legacy lock emoji
    default: return 'flag-outline';
  }
}

function iconForEmpty(emoji, title, icon) {
  if (icon) return icon;
  if (firstCodePoint(emoji) === 0x1f512) return 'lock-closed-outline';
  if (/only|access|admin|coordinator/i.test(String(title || ''))) return 'lock-closed-outline';
  return 'flower-outline';
}

export function LogoBadge({ size = 52 }) {
  return (
    <View
      style={[styles.logo, { width: size, height: size, borderRadius: size / 2 }]}
      accessible
      accessibilityRole="image"
      accessibilityLabel="Vihar Hub">
      <Ionicons name="flower-outline" size={Math.round(size * 0.52)} color={CREAM_LIGHT} />
    </View>
  );
}

export function Avatar({ name, size = 44, color = PRIMARY_DEEP }) {
  const { t } = useApp();
  const label = cleanText(name) || t('user_word');
  const fontSize = Math.max(14, Math.min(Math.round(size * 0.4), 30));
  return (
    <View
      style={[styles.avatar, { width: size, height: size, borderRadius: size / 2, backgroundColor: color }]}
      accessible
      accessibilityRole="image"
      accessibilityLabel={label}>
      <Text
        allowFontScaling
        maxFontSizeMultiplier={1.5}
        style={[styles.avatarText, { fontSize, color: readableOn(color) }]}>
        {initials(name) || '?'}
      </Text>
    </View>
  );
}

export function Badge({ text, color = GREEN, bg = GREEN_BG }) {
  const cleaned = cleanText(text);
  return (
    <View style={[styles.badge, { backgroundColor: bg }]} accessible accessibilityLabel={cleaned || undefined}>
      <Text allowFontScaling style={[styles.badgeText, { color }]}>
        {cleaned}
      </Text>
    </View>
  );
}

const ROLE_KEYS = {
  'Super Admin': 'role_super_admin', 'State Admin': 'role_state_admin',
  'City Coordinator': 'role_city_coordinator', 'Sangh Coordinator': 'role_sangh_coordinator',
  'Vihar Sevak': 'role_sevak', 'General User': 'role_general',
};

export function RoleBadge({ role }) {
  const { t } = useApp();
  const c = roleBadgeColor(role);
  return <Badge text={ROLE_KEYS[role] ? t(ROLE_KEYS[role]) : role} color={c} bg={c + '1F'} />;
}

export function StatusBadge({ status }) {
  const { t } = useApp();
  if (status === 'approved' || status === 'active') return <Badge text={status === 'active' ? t('status_active') : t('status_approved')} color={GREEN} bg={GREEN_BG} />;
  if (status === 'pending') return <Badge text={t('status_pending')} color={PENDING_INK} bg={AMBER_BG} />;
  if (status === 'rejected') return <Badge text={t('status_rejected')} color={DANGER} bg={RED_BG} />;
  return <Badge text={status} color={INK_TINT} bg={CREAM_DEEP} />;
}

export function ChoiceBar({ options, value, onChange, disabled, label, tabs = false, style }) {
  const { width, fontScale } = useWindowDimensions();
  const stacked = (Math.min(width, 560) - 48) / fontScale < 245;
  return (
    <View accessibilityRole={tabs ? 'tablist' : 'radiogroup'} accessibilityLabel={label}
      style={[styles.langRow, stacked && { flexDirection: 'column' }, style]}>
      {options.map(option => {
        const selected = option.code === value;
        return (
          <TouchableOpacity key={option.code} accessibilityRole={tabs ? 'tab' : 'radio'}
            accessibilityLabel={option.label} disabled={disabled}
            accessibilityState={tabs ? { selected, disabled } : { checked: selected, disabled }}
            onPress={() => { if (!selected) onChange(option.code); }}
            style={[styles.langBtn, !stacked && { flex: 1 }, selected && styles.langBtnSelected]}>
            <Text style={[styles.langBtnText, selected && styles.langBtnTextSelected]}>{option.label}</Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

export function LanguageSwitcher({ style, compact = false }) {
  const { language, setLanguage, t } = useApp();
  return (
    <View style={[styles.langWrap, style]}>
      {!compact && <Text style={styles.langLabel}>{t('language_label')}</Text>}
      <ChoiceBar options={LANGUAGES} label={t('language_label')} value={language} onChange={setLanguage} />
    </View>
  );
}

export function PrimaryButton({ title, onPress, style, disabled, small, icon, accessibilityLabel }) {
  const cleaned = cleanText(title);
  return (
    <TouchableOpacity
      style={[styles.primaryBtn, small && styles.primaryBtnSmall, disabled && styles.primaryBtnDisabled, style]}
      onPress={onPress}
      disabled={disabled}
      activeOpacity={0.85}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel || cleaned || undefined}
      accessibilityState={{ disabled: !!disabled }}
      hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}>
      <View style={styles.btnContent}>
        {!!icon && <Ionicons name={icon} size={22} color={disabled ? MUTED : '#FFFFFF'} />}
        <Text
          allowFontScaling
          style={[
            styles.primaryBtnText,
            small && styles.primaryBtnTextSmall,
            disabled && styles.primaryBtnTextDisabled,
          ]}>
          {cleaned}
        </Text>
      </View>
    </TouchableOpacity>
  );
}

export function SecondaryButton({ title, onPress, style, small, danger, disabled, icon, accessibilityLabel }) {
  const cleaned = cleanText(title);
  return (
    <TouchableOpacity
      style={[
        styles.secondaryBtn,
        small && styles.secondaryBtnSmall,
        danger && styles.secondaryBtnDanger,
        disabled && styles.secondaryBtnDisabled,
        style,
      ]}
      onPress={onPress}
      disabled={disabled}
      activeOpacity={0.85}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel || cleaned || undefined}
      accessibilityState={{ disabled: !!disabled }}
      hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}>
      <View style={styles.btnContent}>
        {!!icon && (
          <Ionicons name={icon} size={22} color={disabled ? MUTED : danger ? DANGER : INK} />
        )}
        <Text
          allowFontScaling
          style={[
            styles.secondaryBtnText,
            small && styles.secondaryBtnTextSmall,
            danger && styles.secondaryBtnTextDanger,
            disabled && styles.secondaryBtnTextDisabled,
          ]}>
          {cleaned}
        </Text>
      </View>
    </TouchableOpacity>
  );
}

export function Field({ label, style, ...props }) {
  const { t } = useApp();
  const [focused, setFocused] = useState(false);
  const a11yLabel = props.accessibilityLabel || label || props.placeholder || t('text_field');
  return (
    <View style={styles.fieldWrap}>
      {!!label && (
        <Text allowFontScaling style={styles.label}>
          {label}
        </Text>
      )}
      <TextInput
        {...props}
        placeholderTextColor="#6b6b6b"
        accessibilityLabel={a11yLabel}
        allowFontScaling
        onFocus={(e) => {
          setFocused(true);
          props.onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          props.onBlur?.(e);
        }}
        style={[
          styles.input,
          focused && styles.inputFocused,
          props.multiline && styles.inputMultiline,
          style,
        ]}
      />
    </View>
  );
}

export function ScreenHeader({ title, subtitle, right }) {
  const { width } = useWindowDimensions();
  const titleSize = width < 340 ? 24 : width >= 600 ? 32 : 28;
  return (
    <View style={styles.header}>
      <View style={{ flex: 1 }}>
        <Text allowFontScaling style={[styles.headerTitle, { fontSize: titleSize, lineHeight: Math.round(titleSize * 1.21) }]} accessibilityRole="header">
          {title}
        </Text>
        {!!subtitle && (
          <Text allowFontScaling style={styles.headerSub}>
            {subtitle}
          </Text>
        )}
      </View>
      {right}
    </View>
  );
}

export function StatCard({ value, label, emoji, icon }) {
  const { width } = useWindowDimensions();
  // Three-up stat rows are the tightest layout on a small phone: scale the
  // number and label down fluidly instead of letting them wrap or clip.
  const compact = width < 360;
  const tiny = width < 330;
  const a11yLabel = `${value ?? ''} ${cleanText(label)}`.trim();
  return (
    <View style={styles.statCard} accessible accessibilityLabel={a11yLabel || undefined}>
      <View style={styles.statIcon} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        <Ionicons name={iconForStat(emoji, label, icon)} size={24} color={PRIMARY_DEEP} />
      </View>
      <Text allowFontScaling adjustsFontSizeToFit minimumFontScale={0.8} numberOfLines={1}
        style={[styles.statValue, { fontSize: compact ? 24 : 30, lineHeight: compact ? 30 : 36 }]}>
        {value}
      </Text>
      <Text allowFontScaling style={[styles.statLabel, { fontSize: tiny ? 13 : compact ? 14 : 16, lineHeight: tiny ? 17 : compact ? 19 : 22 }]}>
        {label}
      </Text>
    </View>
  );
}

export function EmptyState({ emoji, icon, title, body }) {
  const cleanedTitle = cleanText(title);
  const cleanedBody = cleanText(body);
  const a11yLabel = [cleanedTitle, cleanedBody].filter(Boolean).join('. ');
  return (
    <View style={styles.empty} accessible accessibilityLabel={a11yLabel || undefined}>
      <View style={styles.emptyIcon} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        <Ionicons name={iconForEmpty(emoji, title, icon)} size={36} color={PRIMARY_DEEP} />
      </View>
      {!!cleanedTitle && (
        <Text allowFontScaling style={styles.emptyTitle} accessibilityRole="header">
          {cleanedTitle}
        </Text>
      )}
      {!!cleanedBody && (
        <Text allowFontScaling style={styles.emptyBody}>
          {cleanedBody}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  logo: {
    backgroundColor: INK,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: BEIGE_DEEP,
  },
  avatar: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: BORDER_STRONG,
  },
  avatarText: { fontFamily: FONTS.bold },
  badge: {
    alignSelf: 'flex-start',
    minHeight: 32,
    justifyContent: 'center',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  badgeText: { fontFamily: FONTS.bold, fontSize: 16, lineHeight: 20 },
  primaryBtn: {
    backgroundColor: PRIMARY_DEEP,
    minHeight: MIN_CONTROL,
    paddingVertical: 16,
    paddingHorizontal: 24,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnSmall: { paddingVertical: 14, paddingHorizontal: 16, borderRadius: 8 },
  primaryBtnDisabled: { backgroundColor: DISABLED_BG },
  primaryBtnText: {
    fontFamily: FONTS.bold,
    color: '#FFFFFF',

    fontSize: 18,
    lineHeight: 24,
    flexShrink: 1,
    textAlign: 'center',
  },
  primaryBtnTextSmall: { fontSize: 17 },
  primaryBtnTextDisabled: { color: MUTED },
  btnContent: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, maxWidth: '100%' },
  secondaryBtn: {
    backgroundColor: CARD,
    borderWidth: 1.5,
    borderColor: BORDER_STRONG,
    minHeight: MIN_CONTROL,
    paddingVertical: 15,
    paddingHorizontal: 24,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryBtnSmall: { paddingVertical: 13, paddingHorizontal: 16, borderRadius: 8 },
  secondaryBtnDanger: { borderColor: DANGER },
  secondaryBtnDisabled: { backgroundColor: CREAM_LIGHT, borderColor: BORDER },
  secondaryBtnText: {
    fontFamily: FONTS.bold,
    color: INK,

    fontSize: 17,
    lineHeight: 23,
    flexShrink: 1,
    textAlign: 'center',
  },
  secondaryBtnTextSmall: { fontSize: 16 },
  secondaryBtnTextDanger: { color: DANGER },
  secondaryBtnTextDisabled: { color: MUTED },
  fieldWrap: { marginBottom: 20 },
  label: {
    fontFamily: FONTS.bold,
    fontSize: 18,
    lineHeight: 24,

    color: INK,
    marginBottom: 8,
  },
  input: {
    fontFamily: FONTS.regular,
    backgroundColor: CARD,
    borderWidth: 1.5,
    borderColor: BORDER_STRONG,
    borderRadius: 8,
    minHeight: MIN_CONTROL,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 18,
    lineHeight: 24,
    color: INK,
  },
  inputFocused: { borderWidth: 2, borderColor: PRIMARY_DEEP },
  inputMultiline: { minHeight: 96, textAlignVertical: 'top' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: CREAM,
    borderBottomWidth: 1,
    borderBottomColor: BEIGE_DEEP,
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 14,
  },
  headerTitle: {
    fontFamily: FONTS.display,
    fontSize: 28,
    lineHeight: 34,

    color: INK,
  },
  headerSub: {
    fontFamily: FONTS.regular,
    fontSize: 17,
    lineHeight: 24,

    color: MUTED,
    marginTop: 4,
  },
  statCard: {
    flex: 1,
    backgroundColor: CARD,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 20,
    alignItems: 'center',
    marginHorizontal: 4,
    gap: 6,
  },
  statIcon: {
    width: 48,
    height: 48,
    borderRadius: 8,
    backgroundColor: CREAM,
    borderWidth: 1,
    borderColor: BEIGE_DEEP,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  statValue: {
    fontFamily: FONTS.display,
    fontSize: 30,
    lineHeight: 36,

    color: INK,
  },
  statLabel: {
    fontFamily: FONTS.medium,
    fontSize: 16,
    lineHeight: 22,
    color: MUTED,
    textAlign: 'center',

  },
  empty: {
    alignItems: 'center',
    backgroundColor: CARD,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 12,
    paddingHorizontal: 28,
    paddingVertical: 36,
  },
  emptyIcon: {
    width: 64,
    height: 64,
    borderRadius: 8,
    backgroundColor: CREAM,
    borderWidth: 1,
    borderColor: BEIGE_DEEP,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 18,
  },
  emptyTitle: {
    fontFamily: FONTS.display,
    fontSize: 23,
    lineHeight: 29,

    color: INK,
    textAlign: 'center',
  },
  emptyBody: {
    fontFamily: FONTS.regular,
    fontSize: 18,
    lineHeight: 27,

    color: MUTED,
    marginTop: 10,
    textAlign: 'center',
  },
  langWrap: { gap: 10 },
  langLabel: { fontFamily: FONTS.bold, fontSize: 16, lineHeight: 24, color: INK },
  langRow: { flexDirection: 'row', backgroundColor: CARD, borderColor: BORDER, borderWidth: 1, padding: 4, gap: 4, borderRadius: 12 },
  langBtn: { minHeight: 48, justifyContent: 'center', alignItems: 'center', paddingVertical: 8, borderRadius: 8 },
  langBtnSelected: { backgroundColor: PRIMARY_DEEP },
  langBtnText: { fontFamily: FONTS.bold, fontSize: 15, lineHeight: 24, color: INK, textAlign: 'center', includeFontPadding: false },
  langBtnTextSelected: { color: CARD },
});
