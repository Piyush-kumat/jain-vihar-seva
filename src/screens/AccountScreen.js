import StatePicker from '../components/StatePicker';
import Text from '../components/AppText';
import React, { useRef, useState } from 'react';
import {
  View,
  Image,
  StyleSheet,
  TextInput,
  Pressable,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  Keyboard,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import brandLogo from '../../assets/vihar-hub.png';
import { COLORS as C, FONTS as F } from '../theme';
import { useApp } from '../store/AppContext';
import { ChoiceBar, LanguageSwitcher } from '../components/ui';

// Pasted numbers often arrive as +91… / 91… / 0…; strip the trunk prefix
// before truncating, or the first 10 digits would be the wrong number.
function normalizeMobile(text) {
  let digits = String(text || '').replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2);
  else if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  return digits.slice(0, 10);
}

function Masthead({ width, compact }) {
  const size = Math.min(width * 0.66, compact ? 160 : 248);
  return (
    <Image accessibilityLabel="Vihar Hub" source={brandLogo} resizeMode="contain"
      style={{ alignSelf: 'center', width: size, height: size }} />
  );
}

function AuthField({ label, hint, error, prefix, right, inputRef, style, ...props }) {
  const [focused, setFocused] = useState(false);
  // The field's spoken name carries the hint normally, or the error once
  // one is showing, so a screen reader landing here hears what is wrong.
  const a11yLabel = [label, error || hint].filter(Boolean).join('. ');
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

function AuthShell({ children, scrollRef }) {
  const { width, height, fontScale } = useWindowDimensions();
  const compact = height < 640 || fontScale > 1.35;
  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <StatusBar style="dark" />
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <ScrollView
          ref={scrollRef}
          style={styles.flex}
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : undefined}>
          <Masthead width={width} compact={compact} />
          <View
            style={[
              styles.contentWrap,
              {
                paddingTop: compact ? 4 : 10,
                paddingHorizontal: width < 360 ? 16 : width >= 600 ? 28 : 22,
                maxWidth: width >= 600 ? 560 : undefined,
              },
            ]}>
            {children}
          </View>
          <View style={{ height: compact ? 16 : 32 }} />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

export function AccountScreen() {
  const { signIn, offline, refresh, logout, t } = useApp();
  const [signup, setSignup] = useState(false);
  const [form, setForm] = useState({ name: '', city: '', state: '', mobile: '', password: '' });
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const scrollRef = useRef(null);
  const nameRef = useRef(null);
  const cityRef = useRef(null);
  const [regionOpen, setRegionOpen] = useState(false);
  const mobileRef = useRef(null);
  const passwordRef = useRef(null);

  const { height, fontScale } = useWindowDimensions();
  const compact = height < 640 || fontScale > 1.35;

  function updateField(key, text) {
    const value =
      key === 'mobile' ? normalizeMobile(text) :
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
    if (!form.password.trim() || form.password.length < 6) errs.password = t('err_pin');
    return errs;
  }

  async function submit() {
    if (busy) return;
    const errs = validate();
    setFieldErrors(errs);
    const firstError = errs.name || errs.city || errs.state || errs.mobile || errs.password;
    if (firstError) {
      setError('');
      const refs = { name: nameRef, city: cityRef, mobile: mobileRef, password: passwordRef };
      const first = Object.keys(errs)[0];
      if (first === 'state') setRegionOpen(true);
      else refs[first]?.current?.focus();
      return;
    }
    setError('');
    setBusy(true);
    try {
      const data = signup ? {
        ...form,
        name: form.name.trim(),
        city: form.city.trim(),
        state: form.state.trim(),
      } : { mobile: form.mobile, password: form.password };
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
    Keyboard.dismiss();
    scrollRef.current?.scrollTo({ y: 0, animated: false });
    setError('');
    setFieldErrors({});
    setRegionOpen(false);
    setShowPassword(false);
    setForm((old) => ({ ...old, password: '' }));
    setSignup((value) => !value);
  }

  if (offline) return (
    <AuthShell>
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
    <AuthShell scrollRef={scrollRef}>
      <ChoiceBar tabs value={signup ? 'create' : 'login'} disabled={busy}
        options={[{ code: 'login', label: t('sign_in_btn') }, { code: 'create', label: t('create_account_btn') }]}
        onChange={toggleMode} style={{ marginTop: 6, marginBottom: 22 }} />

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
              onSubmitEditing={() => { Keyboard.dismiss(); setRegionOpen(true); }}
              editable={!busy}
            />
            <StatePicker value={form.state} error={fieldErrors.state} disabled={busy}
              visible={regionOpen} setVisible={setRegionOpen} onChange={value => updateField('state', value)} />
          </>
        )}

        <AuthField
          label={t('mobile_label')}
          inputRef={mobileRef}
          value={form.mobile}
          onChangeText={(t) => updateField('mobile', t)}
          error={fieldErrors.mobile}
          prefix="+91"
          placeholder="00000 00000"
          keyboardType="number-pad"
          maxLength={24}
          autoComplete="tel-national"
          textContentType="telephoneNumber"
          returnKeyType="next"
          blurOnSubmit={false}
          onSubmitEditing={() => passwordRef.current?.focus()}
          editable={!busy}
        />

        <AuthField
          label={signup ? t('choose_pin_label') : t('pin_word')}
          hint={signup ? t('pin_hint') : undefined}
          inputRef={passwordRef}
          value={form.password}
          onChangeText={(t) => updateField('password', t)}
          error={fieldErrors.password}
          placeholder={signup ? t('pin_placeholder_signup') : t('pin_placeholder_signin')}
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete={signup ? 'new-password' : 'current-password'}
          maxLength={128}
          secureTextEntry={!showPassword}
          textContentType={signup ? 'newPassword' : 'password'}
          returnKeyType="done"
          onSubmitEditing={submit}
          editable={!busy}
          right={
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={showPassword ? t('hide_pin_a11y') : t('show_pin_a11y')}
              accessibilityState={{ selected: showPassword, disabled: busy }}
              disabled={busy}
              hitSlop={8}
              onPress={() => setShowPassword((value) => !value)}
              style={({ pressed }) => [styles.eyeButton, pressed && styles.eyeButtonPressed]}>
              <Ionicons
                name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                size={22}
                color={showPassword ? C.primaryDeep : C.muted}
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
          {!busy && <Ionicons name="arrow-forward" size={23} color={C.card} accessible={false} />}
        </Pressable>
      </View>

      <LanguageSwitcher compact style={{ marginTop: 24 }} />
    </AuthShell>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  safe: { flex: 1, backgroundColor: C.creamLight },
  scrollContent: { flexGrow: 1 },
  contentWrap: {
    width: '100%',
    alignSelf: 'center',
    paddingHorizontal: 22,
    paddingTop: 22,
  },
  textLink: { minHeight: 48, alignItems: 'center', justifyContent: 'center', paddingVertical: 12 },
  textLinkPressed: { opacity: 0.7 },
  textLinkMuted: { fontFamily: F.regular, color: C.muted, textAlign: 'center', fontSize: 15 },
  textLinkAction: { fontFamily: F.bold, color: C.primaryDeep },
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
  formCard: { gap: 4 },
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
    marginBottom: 0,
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
    borderBottomWidth: 2,
    borderColor: C.border,
  },
  inputShellFocused: { borderColor: C.primaryDeep },
  inputShellError: { borderColor: C.red },
  input: {
    flex: 1,
    minHeight: 54,
    paddingVertical: 14,
    paddingRight: 14,
    fontFamily: F.medium,
    fontSize: 19,
    lineHeight: 26,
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
  inputPrefixDivider: { width: 1, alignSelf: 'stretch', backgroundColor: C.border, marginVertical: 10, marginRight: 12 },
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

});
