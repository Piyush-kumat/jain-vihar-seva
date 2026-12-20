import React, { memo, useCallback, useMemo, useRef, useState } from 'react';
import {
  View,
  Image,
  StyleSheet,
  Pressable,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  Keyboard,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import Ionicons from '@expo/vector-icons/Ionicons';
import brandLogo from '../../assets/vihar-hub.png';
import StatePicker from '../components/StatePicker';
import Text from '../components/AppText';
import { COLORS as C, FONTS as F, normalizeMobile } from '../theme';
import { useAppActions, useAuth, useI18n, useNetwork } from '../store/AppContext';
import { ChoiceBar, FormField, LanguageSwitcher, PrimaryButton } from '../components/ui';
import { hapticError, hapticSuccess } from '../components/motion';

const Masthead = memo(function Masthead({ width, compact }) {
  const size = Math.min(width * 0.66, compact ? 160 : 248);
  return (
    <Image
      accessibilityLabel="Vihar Hub"
      source={brandLogo}
      resizeMode="contain"
      style={{ alignSelf: 'center', width: size, height: size }}
    />
  );
});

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

export function AccountScreen({ hasInviteLink = false } = {}) {
  const { t } = useI18n();
  const auth = useAuth();
  const { offline, refresh } = useNetwork();
  const { signIn, logout } = useAppActions();
  const showInviteBanner = Boolean(hasInviteLink && !auth?.currentUser);

  const [signup, setSignup] = useState(false);
  const [form, setForm] = useState({ name: '', city: '', state: '', mobile: '', password: '' });
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [regionOpen, setRegionOpen] = useState(false);

  const scrollRef = useRef(null);
  const nameRef = useRef(null);
  const cityRef = useRef(null);
  const mobileRef = useRef(null);
  const passwordRef = useRef(null);

  const { height, fontScale } = useWindowDimensions();
  const compact = height < 640 || fontScale > 1.35;

  const modeOptions = useMemo(() => [
    { code: 'login', label: t('sign_in_btn') },
    { code: 'create', label: t('create_account_btn') },
  ], [t]);

  const updateField = useCallback((key, text) => {
    const value = key === 'mobile' ? normalizeMobile(text) : text;
    setForm((old) => ({ ...old, [key]: value }));
    setFieldErrors((old) => (old[key] ? { ...old, [key]: undefined } : old));
    setError((old) => (old ? '' : old));
  }, []);

  const handleNameChange = useCallback((value) => updateField('name', value), [updateField]);
  const handleCityChange = useCallback((value) => updateField('city', value), [updateField]);
  const handleStateChange = useCallback((value) => updateField('state', value), [updateField]);
  const handleMobileChange = useCallback((value) => updateField('mobile', value), [updateField]);
  const handlePasswordChange = useCallback((value) => updateField('password', value), [updateField]);

  const toggleShowPassword = useCallback(() => {
    setShowPassword((value) => !value);
  }, []);

  const focusCity = useCallback(() => {
    cityRef.current?.focus();
  }, []);

  const openRegionPicker = useCallback(() => {
    Keyboard.dismiss();
    setRegionOpen(true);
  }, []);

  const focusPassword = useCallback(() => {
    passwordRef.current?.focus();
  }, []);

  const submit = useCallback(async () => {
    if (busy) return;
    const errs = {};
    if (signup) {
      if (!form.name.trim()) errs.name = t('err_name');
      if (!form.city.trim()) errs.city = t('err_city');
      if (!form.state.trim()) errs.state = t('err_state');
    }
    if (!/^\d{10}$/.test(form.mobile)) errs.mobile = t('err_mobile');
    if (!form.password.trim() || form.password.length < 6) errs.password = t('err_pin');

    setFieldErrors(errs);
    const firstError = errs.name || errs.city || errs.state || errs.mobile || errs.password;
    if (firstError) {
      hapticError();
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
      if (result?.ok) {
        hapticSuccess();
      } else {
        hapticError();
        setError(result?.error || t('err_try_again'));
      }
    } catch {
      hapticError();
      setError(t('err_cannot_reach'));
    } finally {
      setBusy(false);
    }
  }, [busy, form, signup, signIn, t]);

  const toggleMode = useCallback((code) => {
    if (busy) return;
    Keyboard.dismiss();
    scrollRef.current?.scrollTo({ y: 0, animated: false });
    setError('');
    setFieldErrors({});
    setRegionOpen(false);
    setShowPassword(false);
    setForm((old) => ({ ...old, password: '' }));
    setSignup((value) => (code === 'create' ? true : code === 'login' ? false : !value));
  }, [busy]);

  const passwordRight = useMemo(() => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={showPassword ? t('hide_pin_a11y') : t('show_pin_a11y')}
      accessibilityState={{ selected: showPassword, disabled: busy }}
      disabled={busy}
      hitSlop={8}
      onPress={toggleShowPassword}
      style={({ pressed }) => [styles.eyeButton, pressed && styles.eyeButtonPressed]}>
      <Ionicons
        name={showPassword ? 'eye-off-outline' : 'eye-outline'}
        size={22}
        color={showPassword ? C.primaryDeep : C.muted}
      />
    </Pressable>
  ), [showPassword, busy, t, toggleShowPassword]);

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
        <PrimaryButton title={t('try_again_btn')} onPress={refresh} />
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
      {showInviteBanner && (
        <View
          style={styles.inviteBanner}
          accessible
          accessibilityRole="text"
          accessibilityLiveRegion="polite">
          <Ionicons
            name="footsteps-outline"
            size={20}
            color={C.primaryDeep}
            style={styles.inviteBannerIcon}
            accessible={false}
          />
          <Text style={styles.inviteBannerText}>
            {t('deep_link_signin_banner')}
          </Text>
        </View>
      )}
      <ChoiceBar
        tabs
        value={signup ? 'create' : 'login'}
        disabled={busy}
        options={modeOptions}
        onChange={toggleMode}
        style={styles.modeBar}
      />

      <View style={styles.formCard}>
        {signup && (
          <>
            <FormField
              variant="underline"
              label={t('full_name_label')}
              inputRef={nameRef}
              value={form.name}
              onChangeText={handleNameChange}
              error={fieldErrors.name}
              placeholder={t('your_name_placeholder')}
              autoComplete="name"
              textContentType="name"
              autoCapitalize="words"
              returnKeyType="next"
              blurOnSubmit={false}
              onSubmitEditing={focusCity}
              editable={!busy}
            />
            <FormField
              variant="underline"
              label={t('city_label')}
              inputRef={cityRef}
              value={form.city}
              onChangeText={handleCityChange}
              error={fieldErrors.city}
              placeholder={t('your_city_placeholder')}
              autoCapitalize="words"
              returnKeyType="next"
              blurOnSubmit={false}
              onSubmitEditing={openRegionPicker}
              editable={!busy}
            />
            <StatePicker
              value={form.state}
              error={fieldErrors.state}
              disabled={busy}
              visible={regionOpen}
              setVisible={setRegionOpen}
              onChange={handleStateChange}
            />
          </>
        )}

        <FormField
          variant="underline"
          label={t('mobile_label')}
          inputRef={mobileRef}
          value={form.mobile}
          onChangeText={handleMobileChange}
          error={fieldErrors.mobile}
          prefix="+91"
          placeholder="00000 00000"
          keyboardType="number-pad"
          maxLength={24}
          autoComplete="tel-national"
          textContentType="telephoneNumber"
          returnKeyType="next"
          blurOnSubmit={false}
          onSubmitEditing={focusPassword}
          editable={!busy}
        />

        <FormField
          variant="underline"
          label={signup ? t('choose_pin_label') : t('pin_word')}
          hint={signup ? t('pin_hint') : undefined}
          inputRef={passwordRef}
          value={form.password}
          onChangeText={handlePasswordChange}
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
          right={passwordRight}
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

        <PrimaryButton
          title={busy ? t('please_wait_btn') : signup ? t('create_account_btn') : t('sign_in_btn')}
          icon="arrow-forward"
          loading={busy}
          onPress={submit}
        />
      </View>

      <LanguageSwitcher compact style={styles.langSwitcher} />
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
  modeBar: { marginTop: 6, marginBottom: 22 },
  inviteBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    backgroundColor: C.creamDeep,
    borderWidth: 1,
    borderColor: C.sunshine,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 14,
  },
  inviteBannerIcon: { marginTop: 1 },
  inviteBannerText: {
    flex: 1,
    fontFamily: F.medium,
    fontSize: 14,
    lineHeight: 20,
    color: C.ink,
  },
  langSwitcher: { marginTop: 24 },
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
});
