import React, { useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  Pressable,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import Svg, {
  Defs,
  LinearGradient,
  RadialGradient,
  Stop,
  Rect,
  Circle,
  Ellipse,
  G,
  Path,
  Polygon,
} from 'react-native-svg';
import { COLORS, FONTS } from '../theme';
import { useApp } from '../store/AppContext';
import { LanguageSwitcher } from '../components/ui';

// Mistral palette from DESIGN.md, via the shared theme tokens — the same
// source every other screen uses, so the login screen cannot drift back
// to the old scheme.
const C = {
  primary: COLORS.primary,
  primaryDeep: COLORS.primaryDeep,
  cream: COLORS.cream,
  creamLight: COLORS.creamLight,
  creamDeep: COLORS.creamDeep,
  ink: COLORS.ink,
  card: COLORS.card,
  muted: COLORS.muted,
  border: COLORS.border,
  sunshine: COLORS.sunshine,
  red: COLORS.red,
};

const F = {
  display: FONTS.display,
  regular: FONTS.regular,
  medium: FONTS.medium,
  bold: FONTS.bold,
};

// Sunrise illustration shades (derived from the Mistral sunset spectrum).
const ART = {
  hillFar: '#FF8105',
  silhouette: '#431806',
  sunCore: '#FFF6CD',
  pathEdge: '#7A2403',
  gold: '#FFD06A',
};

const digitsOnly = (text, max) => String(text || '').replace(/\D/g, '').slice(0, max);

/**
 * Full-width sunrise over layered hills. A winding cream path climbs the
 * middle hill to a small Jain temple (stepped shikhara, finial and flag)
 * on the ridge, under a low sun. Purely decorative.
 */
function SunriseHero({ height }) {
  const templeSilhouette = ART.silhouette;
  return (
    <Svg
      width="100%"
      height={height}
      viewBox="0 0 400 230"
      preserveAspectRatio="xMidYMid slice"
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants">
      <Defs>
        <LinearGradient id="vrhubSky" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0%" stopColor={C.creamLight} />
          <Stop offset="34%" stopColor="#FFE295" />
          <Stop offset="62%" stopColor={C.sunshine} />
          <Stop offset="84%" stopColor={C.primary} />
          <Stop offset="100%" stopColor={C.primaryDeep} />
        </LinearGradient>
        <RadialGradient id="vrhubGlow" cx="50%" cy="50%" r="50%">
          <Stop offset="0%" stopColor={ART.gold} stopOpacity="0.95" />
          <Stop offset="55%" stopColor={C.sunshine} stopOpacity="0.45" />
          <Stop offset="100%" stopColor={C.sunshine} stopOpacity="0" />
        </RadialGradient>
      </Defs>

      <Rect width="400" height="230" fill="url(#vrhubSky)" />

      {/* Sun glow + disc, low on the right where the temple stands */}
      <Circle cx="288" cy="134" r="94" fill="url(#vrhubGlow)" />
      <Circle cx="288" cy="134" r="36" fill={C.sunshine} opacity={0.35} />
      <Circle cx="288" cy="134" r="25" fill={ART.sunCore} />

      {/* Birds */}
      <Path d="M62 54 q7-7 14 0 q7-7 14 0" fill="none" stroke={ART.silhouette} strokeWidth="2.4" strokeLinecap="round" opacity={0.45} />
      <Path d="M106 72 q5-5 10 0 q5-5 10 0" fill="none" stroke={ART.silhouette} strokeWidth="2" strokeLinecap="round" opacity={0.38} />

      {/* Far hill */}
      <Path
        d="M0 132 C60 106 124 118 184 128 C244 138 302 120 400 114 L400 230 L0 230 Z"
        fill={ART.hillFar}
        opacity={0.55}
      />

      {/* Middle hill — carries the temple */}
      <Path
        d="M0 170 C72 144 150 152 216 139 C276 127 322 116 400 150 L400 230 L0 230 Z"
        fill={C.primary}
        opacity={0.92}
      />

      {/* Small tree on the middle hill */}
      <G transform="translate(118 152) scale(0.55)" opacity={0.75}>
        <Path d="M0 26 V6" stroke={templeSilhouette} strokeWidth="5" strokeLinecap="round" />
        <Ellipse cx="0" cy="-4" rx="14" ry="18" fill={templeSilhouette} />
      </G>

      {/* Jain temple silhouette on the ridge (base ~y132) */}
      <G transform="translate(284 88)">
        <Rect x="-32" y="38" width="64" height="7" rx="2" fill={templeSilhouette} />
        <Rect x="-23" y="24" width="46" height="15" rx="2" fill={templeSilhouette} />
        <Rect x="-25" y="21" width="50" height="4" rx="2" fill={templeSilhouette} />
        <Path d="M-5 39 V31 a5 5 0 0 1 10 0 V39 Z" fill={C.creamLight} />
        <Rect x="-16" y="28" width="5" height="7" rx="2.5" fill={ART.gold} opacity={0.95} />
        <Rect x="11" y="28" width="5" height="7" rx="2.5" fill={ART.gold} opacity={0.95} />
        <Polygon points="-15,21 -10,11 10,11 15,21" fill={templeSilhouette} />
        <Polygon points="-11,11 -7,3 7,3 11,11" fill={templeSilhouette} />
        <Polygon points="-7,3 -4,-4 4,-4 7,3" fill={templeSilhouette} />
        <Rect x="-1.5" y="-11" width="3" height="8" fill={templeSilhouette} />
        <Polygon points="1.5,-11 15,-8 1.5,-5" fill={C.primary} />
        <Rect x="-30" y="29" width="10" height="10" fill={templeSilhouette} />
        <Polygon points="-31,29 -25,22 -19,29" fill={templeSilhouette} />
        <Rect x="20" y="29" width="10" height="10" fill={templeSilhouette} />
        <Polygon points="19,29 25,22 31,29" fill={templeSilhouette} />
      </G>

      {/* Near hill */}
      <Path
        d="M0 198 C82 177 162 191 236 183 C302 176 350 189 400 181 L400 230 L0 230 Z"
        fill={C.primaryDeep}
      />
      <Path
        d="M0 198 C82 177 162 191 236 183 C302 176 350 189 400 181 L400 230 L0 230 Z"
        fill={C.ink}
        opacity={0.42}
      />

      {/* Winding path from the foreground up to the temple door */}
      <Path
        d="M58 234 C96 214 84 202 128 192 C172 182 152 168 196 158 C232 150 252 140 278 134"
        fill="none"
        stroke={ART.pathEdge}
        strokeWidth="16"
        strokeLinecap="round"
        opacity={0.38}
      />
      <Path
        d="M58 234 C96 214 84 202 128 192 C172 182 152 168 196 158 C232 150 252 140 278 134"
        fill="none"
        stroke={C.creamLight}
        strokeWidth="11"
        strokeLinecap="round"
        opacity={0.97}
      />
      <Path
        d="M58 234 C96 214 84 202 128 192 C172 182 152 168 196 158 C232 150 252 140 278 134"
        fill="none"
        stroke={C.sunshine}
        strokeWidth="3"
        strokeLinecap="round"
        strokeDasharray="0.1 10"
        opacity={0.9}
      />

      {/* Foreground trees for scale */}
      <G transform="translate(38 180)">
        <Path d="M0 28 V8" stroke={ART.silhouette} strokeWidth="4.5" strokeLinecap="round" />
        <Ellipse cx="0" cy="0" rx="13" ry="17" fill={ART.silhouette} opacity={0.88} />
      </G>
      <G transform="translate(352 194) scale(0.72)">
        <Path d="M0 28 V8" stroke={ART.silhouette} strokeWidth="4.5" strokeLinecap="round" />
        <Ellipse cx="0" cy="0" rx="13" ry="17" fill={ART.silhouette} opacity={0.85} />
      </G>
    </Svg>
  );
}

function Wordmark() {
  return (
    <View style={styles.wordmarkRow}>
      <View style={styles.wordmarkMark} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Ionicons name="sunny-outline" size={20} color={ART.sunCore} />
      </View>
      <View>
        <Text style={styles.wordmark} accessibilityRole="header">
          VR<Text style={styles.wordmarkAccent}>Hub</Text>
        </Text>
        <Text style={styles.wordmarkCaption}>JAIN VIHAR SEVA</Text>
      </View>
    </View>
  );
}

function AuthField({ label, hint, error, prefix, right, inputRef, style, ...props }) {
  const [focused, setFocused] = useState(false);
  const a11yLabel = [label, hint].filter(Boolean).join('. ');
  return (
    <View style={styles.fieldWrap}>
      <View style={styles.labelRow}>
        <Text style={styles.label}>{label}</Text>
        {!!hint && !error && <Text style={styles.labelHint}>{hint}</Text>}
      </View>
      <View
        style={[
          styles.inputShell,
          focused && styles.inputShellFocused,
          !!error && styles.inputShellError,
        ]}>
        {!!prefix && (
          <View style={styles.inputPrefix} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <Text style={styles.inputPrefixText}>{prefix}</Text>
            <View style={styles.inputPrefixDivider} />
          </View>
        )}
        <TextInput
          {...props}
          ref={inputRef}
          accessibilityLabel={a11yLabel}
          accessibilityHint={error || undefined}
          placeholderTextColor={C.muted}
          selectionColor={C.primary}
          allowFontScaling
          onFocus={(e) => { setFocused(true); props.onFocus?.(e); }}
          onBlur={(e) => { setFocused(false); props.onBlur?.(e); }}
          style={[styles.input, style]}
        />
        {right}
      </View>
      {!!error && <Text style={styles.fieldError}>{error}</Text>}
    </View>
  );
}

function AuthShell({ children }) {
  const { width, height, fontScale } = useWindowDimensions();
  const compact = height < 640 || fontScale > 1.35;
  const heroHeight = width >= 600 ? 252 : compact ? 168 : 224;
  const contentMaxWidth = width >= 600 ? 560 : undefined;

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <StatusBar style="dark" />
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <ScrollView
          style={styles.flex}
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : undefined}
          automaticallyAdjustKeyboardInsets>
          <SunriseHero height={heroHeight} />
          <View
            style={[
              styles.contentWrap,
              contentMaxWidth ? { maxWidth: contentMaxWidth } : null,
              width >= 600 && styles.contentWrapWide,
            ]}>
            {children}
          </View>
          <View style={{ height: compact ? 20 : 32 }} />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

export function AccountScreen() {
  const { signIn, offline, refresh, logout, t } = useApp();
  const [signup, setSignup] = useState(false);
  const [form, setForm] = useState({ name: '', city: '', state: '', mobile: '', pin: '' });
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [showPin, setShowPin] = useState(false);

  const nameRef = useRef(null);
  const cityRef = useRef(null);
  const stateRef = useRef(null);
  const mobileRef = useRef(null);
  const pinRef = useRef(null);

  const { height, fontScale } = useWindowDimensions();
  const compact = height < 640 || fontScale > 1.35;

  function updateField(key, text) {
    const value =
      key === 'mobile' ? digitsOnly(text, 10) :
      key === 'pin' ? digitsOnly(text, 12) :
      text;
    setForm((old) => ({ ...old, [key]: value }));
    setFieldErrors((old) => (old[key] ? { ...old, [key]: undefined } : old));
    if (error) setError('');
  }

  function validate() {
    const errs = {};
    if (signup) {
      if (!form.name.trim()) errs.name = t('err_name');
      if (!form.city.trim()) errs.city = t('err_city');
      if (!form.state.trim()) errs.state = t('err_state');
    }
    if (!/^\d{10}$/.test(form.mobile)) errs.mobile = t('err_mobile');
    if (!/^\d{6,12}$/.test(form.pin)) errs.pin = t('err_pin');
    return errs;
  }

  async function submit() {
    if (busy) return;
    const errs = validate();
    setFieldErrors(errs);
    const firstError = errs.name || errs.city || errs.state || errs.mobile || errs.pin;
    if (firstError) {
      setError(firstError);
      return;
    }
    setError('');
    setBusy(true);
    try {
      const data = {
        ...form,
        name: form.name.trim(),
        city: form.city.trim(),
        state: form.state.trim(),
      };
      const result = await signIn(data, signup);
      if (!result?.ok) {
        setError(result?.error || t('err_try_again'));
      }
    } catch {
      setError(t('err_cannot_reach'));
    } finally {
      setBusy(false);
    }
  }

  function toggleMode() {
    if (busy) return;
    setError('');
    setFieldErrors({});
    setShowPin(false);
    setForm((old) => ({ ...old, pin: '' }));
    setSignup((value) => !value);
  }

  if (offline) return (
    <AuthShell>
      <Wordmark />
      <Text style={styles.eyebrow}>{t('conn_eyebrow')}</Text>
      <Text style={[styles.heading, compact && styles.headingCompact]} accessibilityRole="header">
        {t('connection_needed_title')}
      </Text>
      <View style={styles.formCard}>
        <Text accessibilityRole="alert" style={styles.offlineBody}>
          {t('offline_body_short')}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('try_again_btn')}
          onPress={refresh}
          style={({ pressed }) => [styles.cta, pressed && styles.ctaPressed]}>
          <Text style={styles.ctaText}>{t('try_again_btn')}</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('sign_out_btn')}
          onPress={logout}
          hitSlop={8}
          style={({ pressed }) => [styles.textLink, pressed && styles.textLinkPressed]}>
          <Text style={styles.textLinkMuted}>
            {t('signed_in_elsewhere_line')}
            <Text style={styles.textLinkAction}>{t('sign_out_btn')}</Text>
          </Text>
        </Pressable>
      </View>
    </AuthShell>
  );

  return (
    <AuthShell>
      <Wordmark />

      <Text style={styles.eyebrow}>{signup ? t('create_eyebrow') : t('signin_eyebrow')}</Text>
      <Text
        style={[styles.heading, compact && styles.headingCompact]}
        accessibilityRole="header"
        accessibilityLabel={signup ? t('newpath_a11y') : t('welcome_a11y')}>
        {signup ? (
          <>{t('newpath_before')}<Text style={styles.headingAccent}>{t('newpath_accent')}</Text></>
        ) : (
          <>{t('welcome_before')}<Text style={styles.headingAccent}>{t('welcome_accent')}</Text></>
        )}
      </Text>
      <Text style={styles.subheading}>
        {signup ? t('sub_signup') : t('sub_signin')}
      </Text>

      <LanguageSwitcher style={{ marginBottom: 22 }} />

      <View style={styles.formCard}>
        {signup && (
          <>
            <AuthField
              label={t('full_name_label')}
              inputRef={nameRef}
              value={form.name}
              onChangeText={(t) => updateField('name', t)}
              error={fieldErrors.name}
              placeholder={t('your_name_placeholder')}
              autoComplete="name"
              textContentType="name"
              autoCapitalize="words"
              returnKeyType="next"
              blurOnSubmit={false}
              onSubmitEditing={() => cityRef.current?.focus()}
              editable={!busy}
            />
            <AuthField
              label={t('city_label')}
              inputRef={cityRef}
              value={form.city}
              onChangeText={(t) => updateField('city', t)}
              error={fieldErrors.city}
              placeholder={t('your_city_placeholder')}
              autoCapitalize="words"
              returnKeyType="next"
              blurOnSubmit={false}
              onSubmitEditing={() => stateRef.current?.focus()}
              editable={!busy}
            />
            <AuthField
              label={t('state_label')}
              inputRef={stateRef}
              value={form.state}
              onChangeText={(t) => updateField('state', t)}
              error={fieldErrors.state}
              placeholder={t('your_state_placeholder')}
              autoCapitalize="words"
              returnKeyType="next"
              blurOnSubmit={false}
              onSubmitEditing={() => mobileRef.current?.focus()}
              editable={!busy}
            />
          </>
        )}

        <AuthField
          label={t('mobile_label')}
          hint={t('ten_digits_hint')}
          inputRef={mobileRef}
          value={form.mobile}
          onChangeText={(t) => updateField('mobile', t)}
          error={fieldErrors.mobile}
          prefix="+91"
          placeholder="98765 43210"
          keyboardType="number-pad"
          maxLength={10}
          autoComplete="tel-national"
          textContentType="telephoneNumber"
          returnKeyType="next"
          blurOnSubmit={false}
          onSubmitEditing={() => pinRef.current?.focus()}
          editable={!busy}
        />

        <AuthField
          label={signup ? t('choose_pin_label') : t('pin_word')}
          hint={t('pin_hint')}
          inputRef={pinRef}
          value={form.pin}
          onChangeText={(t) => updateField('pin', t)}
          error={fieldErrors.pin}
          placeholder={signup ? t('pin_placeholder_signup') : t('pin_placeholder_signin')}
          keyboardType="number-pad"
          maxLength={12}
          secureTextEntry={!showPin}
          textContentType={signup ? 'newPassword' : 'password'}
          returnKeyType="done"
          onSubmitEditing={submit}
          editable={!busy}
          right={
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={showPin ? t('hide_pin_a11y') : t('show_pin_a11y')}
              accessibilityState={{ selected: showPin, disabled: busy }}
              disabled={busy}
              hitSlop={8}
              onPress={() => setShowPin((value) => !value)}
              style={({ pressed }) => [styles.eyeButton, pressed && styles.eyeButtonPressed]}>
              <Ionicons
                name={showPin ? 'eye-off-outline' : 'eye-outline'}
                size={22}
                color={showPin ? C.primaryDeep : C.muted}
              />
            </Pressable>
          }
        />

        {signup && (
          <View style={styles.privacyRow}>
            <Ionicons name="lock-closed-outline" size={18} color={C.primaryDeep} style={styles.privacyIcon} />
            <Text style={styles.privacyText}>
              {t('privacy_note')}
            </Text>
          </View>
        )}

        {!!error && (
          <View style={styles.errorBox}>
            <Ionicons name="alert-circle-outline" size={20} color={C.red} accessible={false} />
            <Text accessibilityRole="alert" style={styles.errorText}>{error}</Text>
          </View>
        )}

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={busy ? t('please_wait_btn') : signup ? t('create_account_btn') : t('sign_in_btn')}
          accessibilityState={{ disabled: busy, busy }}
          disabled={busy}
          onPress={submit}
          style={({ pressed }) => [
            styles.cta,
            pressed && !busy && styles.ctaPressed,
            busy && styles.ctaDisabled,
          ]}>
          {busy ? (
            <ActivityIndicator color="#FFFFFF" size="small" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
          ) : null}
          <Text style={styles.ctaText}>
            {busy ? t('please_wait_btn') : signup ? t('create_account_btn') : t('sign_in_btn')}
          </Text>
        </Pressable>
      </View>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={signup ? t('back_to_signin_a11y') : t('create_account_a11y')}
        accessibilityHint={signup ? t('switch_signin_hint') : t('switch_create_hint')}
        accessibilityState={{ disabled: busy }}
        disabled={busy}
        onPress={toggleMode}
        hitSlop={8}
        style={({ pressed }) => [styles.textLink, pressed && styles.textLinkPressed, busy && styles.textLinkDisabled]}>
        <Text style={styles.textLinkMuted}>
          {signup ? t('already_have_account') : t('new_to_vrhub')}
          <Text style={styles.textLinkAction}>{signup ? t('sign_in_link_word') : t('create_account_link_word')}</Text>
        </Text>
      </Pressable>

      <Text style={styles.footerNote}>VRHub · Jain Vihar Seva</Text>
    </AuthShell>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  safe: { flex: 1, backgroundColor: C.cream },
  scrollContent: { flexGrow: 1 },
  contentWrap: {
    width: '100%',
    alignSelf: 'center',
    paddingHorizontal: 22,
    paddingTop: 22,
  },
  contentWrapWide: { paddingHorizontal: 28 },

  wordmarkRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 26 },
  wordmarkMark: {
    width: 38,
    height: 38,
    borderRadius: 8,
    backgroundColor: C.primaryDeep,
    alignItems: 'center',
    justifyContent: 'center',
  },
  wordmark: {
    fontFamily: F.bold,
    fontSize: 22,
    lineHeight: 26,
    letterSpacing: -0.4,
    color: C.ink,
  },
  wordmarkAccent: { color: C.primaryDeep },
  wordmarkCaption: {
    fontFamily: F.medium,
    fontSize: 10,
    lineHeight: 14,
    letterSpacing: 1.4,
    color: C.muted,
    marginTop: 1,
  },

  eyebrow: {
    fontFamily: F.bold,
    fontSize: 11,
    lineHeight: 16,
    letterSpacing: 1.4,
    color: C.primaryDeep,
    marginBottom: 8,
  },
  heading: {
    fontFamily: F.display,
    fontSize: 38,
    lineHeight: 43,
    letterSpacing: -0.5,
    color: C.ink,
  },
  headingCompact: { fontSize: 32, lineHeight: 37 },
  headingAccent: { fontStyle: 'italic', color: C.primaryDeep },
  subheading: {
    fontFamily: F.regular,
    fontSize: 16,
    lineHeight: 24,
    color: C.muted,
    marginTop: 10,
    marginBottom: 22,
  },

  formCard: {
    backgroundColor: C.card,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: C.border,
    padding: 20,
    shadowColor: C.ink,
    shadowOpacity: 0.06,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
  offlineBody: {
    fontFamily: F.regular,
    fontSize: 17,
    lineHeight: 25,
    color: C.ink,
    marginBottom: 18,
  },

  fieldWrap: { marginBottom: 16 },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: 12,
    marginBottom: 8,
  },
  label: {
    fontFamily: F.medium,
    fontSize: 14,
    lineHeight: 20,
    letterSpacing: 0.1,
    color: C.ink,
    flexShrink: 1,
  },
  labelHint: {
    fontFamily: F.regular,
    fontSize: 12,
    lineHeight: 16,
    color: C.muted,
  },
  inputShell: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 54,
    backgroundColor: C.creamLight,
    borderWidth: 1.5,
    borderColor: C.border,
    borderRadius: 8,
    paddingLeft: 14,
  },
  inputShellFocused: { borderWidth: 2, borderColor: C.primary, backgroundColor: C.card },
  inputShellError: { borderWidth: 2, borderColor: C.red, backgroundColor: C.card },
  input: {
    flex: 1,
    minHeight: 54,
    paddingVertical: 14,
    paddingRight: 14,
    fontFamily: F.regular,
    fontSize: 17,
    lineHeight: 23,
    color: C.ink,
  },
  inputPrefix: { flexDirection: 'row', alignItems: 'center', alignSelf: 'stretch' },
  inputPrefixText: {
    fontFamily: F.bold,
    fontSize: 16,
    lineHeight: 22,
    color: C.ink,
    marginRight: 10,
  },
  inputPrefixDivider: { width: 1, alignSelf: 'stretch', backgroundColor: C.border, marginVertical: 10, marginRight: 2 },
  fieldError: {
    fontFamily: F.regular,
    fontSize: 13,
    lineHeight: 18,
    color: C.red,
    marginTop: 6,
    marginLeft: 2,
  },

  eyeButton: {
    width: 48,
    minHeight: 54,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 8,
  },
  eyeButtonPressed: { opacity: 0.65 },

  privacyRow: {
    flexDirection: 'row',
    gap: 10,
    backgroundColor: C.creamLight,
    borderWidth: 1,
    borderColor: C.creamDeep,
    borderRadius: 8,
    padding: 12,
    marginBottom: 16,
  },
  privacyIcon: { marginTop: 1 },
  privacyText: {
    flex: 1,
    fontFamily: F.regular,
    fontSize: 13,
    lineHeight: 18,
    color: C.muted,
  },

  errorBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: C.red + '14',
    borderWidth: 1,
    borderColor: C.red + '55',
    borderRadius: 8,
    padding: 12,
    marginBottom: 16,
  },
  errorText: {
    flex: 1,
    fontFamily: F.medium,
    fontSize: 14,
    lineHeight: 20,
    color: C.red,
  },

  cta: {
    minHeight: 56,
    borderRadius: 8,
    // primaryDeep resting: white label passes AA here; primary (#fa520f)
    // at 3.3:1 does not. Pressed deepens to ink.
    backgroundColor: C.primaryDeep,
    paddingHorizontal: 20,
    paddingVertical: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  ctaPressed: { backgroundColor: C.ink },
  ctaDisabled: { opacity: 0.55 },
  ctaText: {
    fontFamily: F.bold,
    fontSize: 16,
    lineHeight: 22,
    letterSpacing: 0.2,
    color: '#FFFFFF',
    textAlign: 'center',
  },

  textLink: {
    minHeight: 48,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 6,
  },
  textLinkPressed: { opacity: 0.7 },
  textLinkDisabled: { opacity: 0.5 },
  textLinkMuted: {
    fontFamily: F.regular,
    fontSize: 15,
    lineHeight: 21,
    color: C.muted,
    textAlign: 'center',
  },
  textLinkAction: {
    fontFamily: F.medium,
    color: C.primaryDeep,
  },

  footerNote: {
    fontFamily: F.regular,
    fontSize: 12,
    lineHeight: 17,
    color: C.muted,
    textAlign: 'center',
    marginTop: 4,
  },
});
