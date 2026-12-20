import Text from './AppText';
import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  StyleSheet,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { COLORS, FONTS, initials, roleBadgeColor } from '../theme';
import { useI18n } from '../store/AppContext';
import { LANGUAGES } from '../i18n';
import { AnimatedPressable } from './motion';
import { AuthedImage } from './AuthedImage';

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
const HIT_SLOP = { top: 4, bottom: 4, left: 4, right: 4 };

const DIRTY_TEXT_RE = /[\u{1F000}-\u{1FAFF}\u2600-\u27BF\u2190-\u21FF\uFE0F\u200D]/u;
const MULTI_SPACE_RE = /\s{2,}/;

// Strip emoji / decorative symbols from legacy caller strings (titles and
// badge text) so nothing renders an emoji, while keeping the visible words.
function cleanText(value = '') {
  const str = String(value ?? '');
  if (!str) return '';
  if (!DIRTY_TEXT_RE.test(str)) {
    const trimmed = str.trim();
    return MULTI_SPACE_RE.test(trimmed) ? trimmed.replace(/\s+/g, ' ') : trimmed;
  }
  return Array.from(str)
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
}

const firstCodePoint = (value = '') => {
  const ch = Array.from(String(value || ''))[0];
  return ch ? ch.codePointAt(0) : 0;
};

const READABLE_CACHE = new Map();

// Pick the higher-contrast ink (white or ink) for text on `bg`, so pale
// avatar colours stay readable without changing callers.
function readableOn(bg) {
  if (!bg || typeof bg !== 'string' || bg[0] !== '#') return '#FFFFFF';
  const cached = READABLE_CACHE.get(bg);
  if (cached !== undefined) return cached;
  let hex = bg.slice(1);
  if (hex.length === 3) hex = hex.split('').map((c) => c + c).join('');
  if (hex.length !== 6 && hex.length !== 8) {
    READABLE_CACHE.set(bg, '#FFFFFF');
    return '#FFFFFF';
  }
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
  const result = contrast(1) >= contrast(inkLum) ? '#FFFFFF' : INK;
  if (READABLE_CACHE.size < 128) READABLE_CACHE.set(bg, result);
  return result;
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
    case 0x1f4ff: return 'footsteps-outline';
    case 0x23f3: return 'time-outline';
    case 0x1f465: return 'people-outline';
    case 0x2705: return 'checkmark-circle-outline';
    case 0x1f512: return 'lock-closed-outline';
    default: return 'flag-outline';
  }
}

function iconForEmpty(emoji, title, icon) {
  if (icon) return icon;
  if (firstCodePoint(emoji) === 0x1f512) return 'lock-closed-outline';
  if (/only|access|admin|coordinator/i.test(String(title || ''))) return 'lock-closed-outline';
  return 'flower-outline';
}

export const LogoBadge = React.memo(function LogoBadge({ size = 52 }) {
  return (
    <View
      style={[styles.logo, { width: size, height: size, borderRadius: size / 2 }]}
      accessible
      accessibilityRole="image"
      accessibilityLabel="Vihar Hub">
      <Ionicons name="flower-outline" size={Math.round(size * 0.52)} color={CREAM_LIGHT} />
    </View>
  );
});

export const Avatar = React.memo(function Avatar({
  name,
  size = 44,
  color = PRIMARY_DEEP,
  photoSource,
}) {
  const { t } = useI18n();
  const label = cleanText(name) || t('user_word');
  const fontSize = Math.max(14, Math.min(Math.round(size * 0.4), 30));
  const hasPhoto = Boolean(photoSource?.uri);
  return (
    <View
      style={[
        styles.avatar,
        { width: size, height: size, borderRadius: size / 2, backgroundColor: color },
        hasPhoto && styles.avatarOverflow,
      ]}
      accessible
      accessibilityRole="image"
      accessibilityLabel={label}>
      <Text
        allowFontScaling
        maxFontSizeMultiplier={1.5}
        style={[styles.avatarText, { fontSize, color: readableOn(color) }]}>
        {initials(name) || '?'}
      </Text>
      {hasPhoto && (
        <AuthedImage
          source={photoSource}
          style={[styles.avatarPhoto, { borderRadius: size / 2 }]}
          contentFit="cover"
        />
      )}
    </View>
  );
});

export const Badge = React.memo(function Badge({ text, color = GREEN, bg = GREEN_BG }) {
  const cleaned = cleanText(text);
  return (
    <View style={[styles.badge, { backgroundColor: bg }]} accessible accessibilityLabel={cleaned || undefined}>
      <Text allowFontScaling style={[styles.badgeText, { color }]}>
        {cleaned}
      </Text>
    </View>
  );
});

const ROLE_KEYS = {
  'Super Admin': 'role_super_admin', 'State Admin': 'role_state_admin',
  'City Coordinator': 'role_city_coordinator', 'Sangh Coordinator': 'role_sangh_coordinator',
  'Vihar Sevak': 'role_sevak', 'General User': 'role_general',
};

export const RoleBadge = React.memo(function RoleBadge({ role }) {
  const { t } = useI18n();
  const c = roleBadgeColor(role);
  return <Badge text={ROLE_KEYS[role] ? t(ROLE_KEYS[role]) : role} color={c} bg={c + '1F'} />;
});

export const StatusBadge = React.memo(function StatusBadge({ status }) {
  const { t } = useI18n();
  if (status === 'approved' || status === 'active') {
    return <Badge text={status === 'active' ? t('status_active') : t('status_approved')} color={GREEN} bg={GREEN_BG} />;
  }
  if (status === 'pending') return <Badge text={t('status_pending')} color={PENDING_INK} bg={AMBER_BG} />;
  if (status === 'rejected') return <Badge text={t('status_rejected')} color={DANGER} bg={RED_BG} />;
  return <Badge text={status} color={INK_TINT} bg={CREAM_DEEP} />;
});

const ChoiceOption = React.memo(function ChoiceOption({
  option,
  selected,
  disabled,
  tabs,
  stacked,
  onSelect,
}) {
  const handlePress = useCallback(() => {
    if (!selected) onSelect(option.code);
  }, [selected, onSelect, option.code]);

  return (
    <AnimatedPressable
      pressScale={0.97}
      haptic={selected ? 'none' : 'selection'}
      accessibilityRole={tabs ? 'tab' : 'radio'}
      accessibilityLabel={option.label}
      disabled={disabled}
      accessibilityState={tabs ? { selected, disabled } : { checked: selected, disabled }}
      onPress={handlePress}
      style={[styles.langBtn, !stacked && styles.flexOne, selected && styles.langBtnSelected]}>
      <Text style={[styles.langBtnText, selected && styles.langBtnTextSelected]}>{option.label}</Text>
    </AnimatedPressable>
  );
});

export const ChoiceBar = React.memo(function ChoiceBar({
  options,
  value,
  onChange,
  disabled,
  label,
  tabs = false,
  style,
}) {
  const { width, fontScale } = useWindowDimensions();
  const stacked = (Math.min(width, 560) - 48) / fontScale < 245;
  return (
    <View
      accessibilityRole={tabs ? 'tablist' : 'radiogroup'}
      accessibilityLabel={label}
      style={[styles.langRow, stacked && styles.langRowStacked, style]}>
      {options.map((option) => (
        <ChoiceOption
          key={option.code}
          option={option}
          selected={option.code === value}
          disabled={disabled}
          tabs={tabs}
          stacked={stacked}
          onSelect={onChange}
        />
      ))}
    </View>
  );
});

export const LanguageSwitcher = React.memo(function LanguageSwitcher({ style, compact = false }) {
  const { language, setLanguage, t } = useI18n();
  return (
    <View style={[styles.langWrap, style]}>
      {!compact && <Text style={styles.langLabel}>{t('language_label')}</Text>}
      <ChoiceBar options={LANGUAGES} label={t('language_label')} value={language} onChange={setLanguage} />
    </View>
  );
});

export const PrimaryButton = React.memo(function PrimaryButton({
  title,
  onPress,
  style,
  disabled,
  loading = false,
  small,
  icon,
  accessibilityLabel,
  haptic = 'light',
}) {
  const cleaned = cleanText(title);
  const isDisabled = !!disabled || !!loading;
  return (
    <AnimatedPressable
      pressScale={0.97}
      haptic={haptic}
      style={[
        styles.primaryBtn,
        small && styles.primaryBtnSmall,
        isDisabled && !loading && styles.primaryBtnDisabled,
        loading && styles.primaryBtnLoading,
        style,
      ]}
      onPress={onPress}
      disabled={isDisabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel || cleaned || undefined}
      accessibilityState={{ disabled: isDisabled, busy: !!loading }}
      hitSlop={HIT_SLOP}>
      <View style={styles.btnContent}>
        {loading ? (
          <ActivityIndicator
            size="small"
            color="#FFFFFF"
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
          />
        ) : !!icon ? (
          <Ionicons name={icon} size={22} color={isDisabled ? MUTED : '#FFFFFF'} />
        ) : null}
        <Text
          allowFontScaling
          style={[
            styles.primaryBtnText,
            small && styles.primaryBtnTextSmall,
            isDisabled && !loading && styles.primaryBtnTextDisabled,
          ]}>
          {cleaned}
        </Text>
      </View>
    </AnimatedPressable>
  );
});

export const SecondaryButton = React.memo(function SecondaryButton({
  title,
  onPress,
  style,
  small,
  danger,
  disabled,
  loading = false,
  icon,
  accessibilityLabel,
  haptic,
}) {
  const cleaned = cleanText(title);
  const isDisabled = !!disabled || !!loading;
  const resolvedHaptic = haptic ?? (danger ? 'medium' : 'light');
  return (
    <AnimatedPressable
      pressScale={0.97}
      haptic={resolvedHaptic}
      style={[
        styles.secondaryBtn,
        small && styles.secondaryBtnSmall,
        danger && styles.secondaryBtnDanger,
        isDisabled && styles.secondaryBtnDisabled,
        style,
      ]}
      onPress={onPress}
      disabled={isDisabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel || cleaned || undefined}
      accessibilityState={{ disabled: isDisabled, busy: !!loading }}
      hitSlop={HIT_SLOP}>
      <View style={styles.btnContent}>
        {loading ? (
          <ActivityIndicator
            size="small"
            color={danger ? DANGER : PRIMARY_DEEP}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
          />
        ) : !!icon ? (
          <Ionicons name={icon} size={22} color={isDisabled ? MUTED : danger ? DANGER : INK} />
        ) : null}
        <Text
          allowFontScaling
          style={[
            styles.secondaryBtnText,
            small && styles.secondaryBtnTextSmall,
            danger && styles.secondaryBtnTextDanger,
            isDisabled && styles.secondaryBtnTextDisabled,
          ]}>
          {cleaned}
        </Text>
      </View>
    </AnimatedPressable>
  );
});

export const Field = React.memo(function Field({ label, style, onFocus, onBlur, ...props }) {
  const { t } = useI18n();
  const [focused, setFocused] = useState(false);
  const a11yLabel = props.accessibilityLabel || label || props.placeholder || t('text_field');

  const handleFocus = useCallback((e) => {
    setFocused(true);
    onFocus?.(e);
  }, [onFocus]);

  const handleBlur = useCallback((e) => {
    setFocused(false);
    onBlur?.(e);
  }, [onBlur]);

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
        onFocus={handleFocus}
        onBlur={handleBlur}
        style={[
          styles.input,
          focused && styles.inputFocused,
          props.multiline && styles.inputMultiline,
          style,
        ]}
      />
    </View>
  );
});

export const FormField = React.memo(function FormField({
  label,
  hint,
  error,
  prefix,
  right,
  required = false,
  inputRef,
  variant = 'boxed',
  value,
  onChangeText,
  onFocus,
  onBlur,
  style,
  containerStyle,
  ...props
}) {
  const { t } = useI18n();
  const [focused, setFocused] = useState(false);
  const underline = variant === 'underline';
  const a11yLabel =
    props.accessibilityLabel ||
    [label, error || hint].filter(Boolean).join('. ') ||
    props.placeholder ||
    t('text_field');

  const handleFocus = useCallback((e) => {
    setFocused(true);
    onFocus?.(e);
  }, [onFocus]);

  const handleBlur = useCallback((e) => {
    setFocused(false);
    onBlur?.(e);
  }, [onBlur]);

  return (
    <View style={[underline ? styles.formWrapUnderline : styles.formWrapBoxed, containerStyle]}>
      {(!!label || (!!hint && !error)) && (
        <View style={[styles.formLabelRow, underline && styles.formLabelRowUnderline]}>
          {!!label && (
            <Text allowFontScaling style={underline ? styles.formLabelUnderline : styles.formLabelBoxed}>
              {label}
              {required ? <Text style={styles.requiredMark}> *</Text> : null}
            </Text>
          )}
          {!!hint && !error && (
            <Text allowFontScaling style={underline ? styles.formHintUnderline : styles.formHintBoxed}>
              {hint}
            </Text>
          )}
        </View>
      )}
      <View
        style={[
          underline ? styles.formShellUnderline : styles.formShellBoxed,
          focused && (underline ? styles.formShellUnderlineFocused : styles.formShellBoxedFocused),
          !!error && styles.formShellError,
        ]}>
        {!!prefix && (
          <View
            style={styles.formPrefix}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants">
            <Text style={underline ? styles.formPrefixTextUnderline : styles.formPrefixTextBoxed}>
              {prefix}
            </Text>
            <View style={styles.formPrefixDivider} />
          </View>
        )}
        <TextInput
          {...props}
          ref={inputRef}
          value={value}
          onChangeText={onChangeText}
          accessibilityLabel={a11yLabel}
          placeholderTextColor={underline ? MUTED : '#6b6b6b'}
          selectionColor={COLORS.primary}
          allowFontScaling
          onFocus={handleFocus}
          onBlur={handleBlur}
          style={[
            underline ? styles.formInputUnderline : styles.formInputBoxed,
            props.multiline && styles.inputMultiline,
            style,
          ]}
        />
        {right}
      </View>
      {!!error && (
        <Text
          accessibilityRole="alert"
          allowFontScaling
          style={underline ? styles.formErrorUnderline : styles.formErrorBoxed}>
          {error}
        </Text>
      )}
    </View>
  );
});

export const ScreenHeader = React.memo(function ScreenHeader({ title, subtitle, right }) {
  const { width } = useWindowDimensions();
  const titleSize = width < 340 ? 24 : width >= 600 ? 32 : 28;
  return (
    <View style={styles.header}>
      <View style={styles.flexOne}>
        <Text
          allowFontScaling
          style={[styles.headerTitle, { fontSize: titleSize, lineHeight: Math.round(titleSize * 1.21) }]}
          accessibilityRole="header">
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
});

export const StatCard = React.memo(function StatCard({ value, label, emoji, icon }) {
  const { width } = useWindowDimensions();
  const compact = width < 360;
  const tiny = width < 330;
  const a11yLabel = `${value ?? ''} ${cleanText(label)}`.trim();
  return (
    <View style={styles.statCard} accessible accessibilityLabel={a11yLabel || undefined}>
      <View style={styles.statIcon} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        <Ionicons name={iconForStat(emoji, label, icon)} size={24} color={PRIMARY_DEEP} />
      </View>
      <Text
        allowFontScaling
        adjustsFontSizeToFit
        minimumFontScale={0.8}
        numberOfLines={1}
        style={[styles.statValue, { fontSize: compact ? 24 : 30, lineHeight: compact ? 30 : 36 }]}>
        {value}
      </Text>
      <Text
        allowFontScaling
        style={[
          styles.statLabel,
          { fontSize: tiny ? 13 : compact ? 14 : 16, lineHeight: tiny ? 17 : compact ? 19 : 22 },
        ]}>
        {label}
      </Text>
    </View>
  );
});

export const EmptyState = React.memo(function EmptyState({ emoji, icon, title, body }) {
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
});

const styles = StyleSheet.create({
  flexOne: { flex: 1 },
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
  avatarOverflow: { overflow: 'hidden' },
  avatarPhoto: {
    ...StyleSheet.absoluteFillObject,
    width: '100%',
    height: '100%',
    backgroundColor: 'transparent',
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
  primaryBtnLoading: { opacity: 0.85 },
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

  // Unified FormField styles (supports both boxed Profile/Admin and underline Auth variants)
  formWrapBoxed: { gap: 0 },
  formWrapUnderline: { marginBottom: 16 },
  formLabelRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 8,
  },
  formLabelRowUnderline: { marginBottom: 0, gap: 12 },
  formLabelBoxed: {
    fontFamily: FONTS.bold,
    fontSize: 18,
    lineHeight: 24,
    color: INK,
    flexShrink: 1,
  },
  formLabelUnderline: {
    fontFamily: FONTS.medium,
    fontSize: 14,
    lineHeight: 20,
    letterSpacing: 0.1,
    color: INK,
    flexShrink: 1,
  },
  requiredMark: { color: PRIMARY_DEEP, fontFamily: FONTS.bold },
  formHintBoxed: { fontFamily: FONTS.regular, fontSize: 13, lineHeight: 18, color: MUTED },
  formHintUnderline: { fontFamily: FONTS.regular, fontSize: 12, lineHeight: 16, color: MUTED },
  formShellBoxed: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: MIN_CONTROL,
    backgroundColor: CARD,
    borderWidth: 1.5,
    borderColor: BORDER_STRONG,
    borderRadius: 8,
    paddingHorizontal: 14,
  },
  formShellBoxedFocused: { borderWidth: 2, borderColor: PRIMARY_DEEP },
  formShellUnderline: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 54,
    borderBottomWidth: 2,
    borderColor: BORDER,
  },
  formShellUnderlineFocused: { borderColor: PRIMARY_DEEP },
  formShellError: { borderColor: COLORS.red },
  formInputBoxed: {
    flex: 1,
    minHeight: 54,
    paddingVertical: 12,
    fontFamily: FONTS.regular,
    fontSize: 18,
    lineHeight: 24,
    color: INK,
  },
  formInputUnderline: {
    flex: 1,
    minHeight: 54,
    paddingVertical: 14,
    paddingRight: 14,
    fontFamily: FONTS.medium,
    fontSize: 19,
    lineHeight: 26,
    color: INK,
  },
  formPrefix: { flexDirection: 'row', alignItems: 'center', alignSelf: 'stretch' },
  formPrefixTextBoxed: { fontFamily: FONTS.bold, fontSize: 17, lineHeight: 22, color: INK, marginRight: 10 },
  formPrefixTextUnderline: { fontFamily: FONTS.bold, fontSize: 16, lineHeight: 22, color: INK, marginRight: 10 },
  formPrefixDivider: { width: 1, alignSelf: 'stretch', backgroundColor: BORDER, marginVertical: 10, marginRight: 12 },
  formErrorBoxed: { fontFamily: FONTS.regular, fontSize: 14, lineHeight: 20, color: COLORS.red, marginTop: 6 },
  formErrorUnderline: { fontFamily: FONTS.regular, fontSize: 13, lineHeight: 18, color: COLORS.red, marginTop: 6, marginLeft: 2 },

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
  langRow: {
    flexDirection: 'row',
    backgroundColor: CARD,
    borderColor: BORDER,
    borderWidth: 1,
    padding: 4,
    gap: 4,
    borderRadius: 12,
  },
  langRowStacked: { flexDirection: 'column' },
  langBtn: { minHeight: 48, justifyContent: 'center', alignItems: 'center', paddingVertical: 8, borderRadius: 8 },
  langBtnSelected: { backgroundColor: PRIMARY_DEEP },
  langBtnText: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    lineHeight: 24,
    color: INK,
    textAlign: 'center',
    includeFontPadding: false,
  },
  langBtnTextSelected: { color: CARD },
});
