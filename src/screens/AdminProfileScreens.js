import Text from '../components/AppText';
import StatePicker from '../components/StatePicker';
import { expo as release } from '../../app.json';
import React, { useEffect, useRef, useState } from 'react';
import { View, Pressable, StyleSheet, Alert, Platform, TextInput, Keyboard, BackHandler, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, FONTS, normalizeMobile } from '../theme';
import { regions } from '../data/regions.mjs';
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

function ProfileField({ label, hint, error, prefix, right, inputRef, style, ...props }) {
  const [focused, setFocused] = useState(false);
  const a11yLabel = [label, error || hint].filter(Boolean).join('. ');
  return (
    <View style={styles.fieldWrap}>
      <View style={styles.labelRow}>
        <Text style={styles.fieldLabel}>{label}</Text>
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
          placeholderTextColor="#6b6b6b"
          selectionColor={COLORS.primary}
          allowFontScaling
          onFocus={(e) => { setFocused(true); props.onFocus?.(e); }}
          onBlur={(e) => { setFocused(false); props.onBlur?.(e); }}
          style={[styles.input, style]}
        />
        {right}
      </View>
      {!!error && <Text accessibilityRole="alert" style={styles.fieldError}>{error}</Text>}
    </View>
  );
}

export function EditProfileScreen({ goBack, onSaved, right }) {
  const { currentUser: user, updateProfile, t } = useApp();
  const initialMobileRef = useRef(normalizeMobile(user?.mobile || ''));
  const initialMobile = initialMobileRef.current;
  const [form, setForm] = useState(() => ({
    name: user?.name || '',
    city: user?.city || '',
    state: user?.state || '',
    mobile: initialMobile,
    newPassword: '',
    currentPassword: '',
  }));
  const [fieldErrors, setFieldErrors] = useState({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [regionOpen, setRegionOpen] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);

  const nameRef = useRef(null);
  const cityRef = useRef(null);
  const mobileRef = useRef(null);
  const newPasswordRef = useRef(null);
  const currentPasswordRef = useRef(null);

  useEffect(() => {
    if (!busy) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => true);
    return () => sub.remove();
  }, [busy]);

  if (!user) return null;

  const mobileChanged = form.mobile !== initialMobile;
  const passwordChanged = form.newPassword.trim().length > 0;
  const needsCurrentPassword = mobileChanged || passwordChanged;

  function updateField(key, text) {
    const value = key === 'mobile' ? normalizeMobile(text) : text;
    setForm((old) => ({ ...old, [key]: value }));
    setFieldErrors((old) => (old[key] ? { ...old, [key]: undefined } : old));
    if (error) setError('');
  }

  function validate() {
    const errs = {};
    if (!form.name.trim()) errs.name = t('err_name');
    if (!form.city.trim()) errs.city = t('err_city');
    if (!regions.includes(form.state.trim())) errs.state = t('err_state');
    if (!/^\d{10}$/.test(form.mobile)) errs.mobile = t('err_mobile');
    if (passwordChanged && (form.newPassword.length < 6 || form.newPassword.length > 128)) {
      errs.newPassword = t('err_pin');
    }
    if (needsCurrentPassword && !form.currentPassword) {
      errs.currentPassword = t('err_current_password');
    }
    return errs;
  }

  async function submit() {
    if (busy) return;
    const errs = validate();
    setFieldErrors(errs);
    const first = Object.keys(errs)[0];
    if (first) {
      setError('');
      const refs = {
        name: nameRef,
        city: cityRef,
        mobile: mobileRef,
        newPassword: newPasswordRef,
        currentPassword: currentPasswordRef,
      };
      if (first === 'state') setRegionOpen(true);
      else refs[first]?.current?.focus();
      return;
    }

    const trimmedName = form.name.trim();
    const trimmedCity = form.city.trim();
    const trimmedState = form.state.trim();
    const unchanged =
      trimmedName === (user.name || '') &&
      trimmedCity === (user.city || '') &&
      trimmedState === (user.state || '') &&
      !mobileChanged &&
      !passwordChanged;
    if (unchanged) {
      setRegionOpen(false);
      goBack();
      return;
    }

    setRegionOpen(false);
    Keyboard.dismiss();
    setError('');
    setBusy(true);
    try {
      const payload = {
        name: trimmedName,
        city: trimmedCity,
        state: trimmedState,
        mobile: form.mobile,
        ...(passwordChanged ? { newPassword: form.newPassword } : {}),
        ...(needsCurrentPassword ? { currentPassword: form.currentPassword } : {}),
      };
      const result = await updateProfile(payload);
      if (result?.ok) {
        if (onSaved) onSaved();
        else goBack();
      } else {
        setError(result?.error || t('profile_save_failed'));
      }
    } catch {
      setError(t('err_cannot_reach'));
    } finally {
      setBusy(false);
    }
  }

  const handleBack = () => {
    if (!busy) goBack();
  };

  return (
    <Page title={t('edit_profile')} goBack={handleBack} right={right}>
      <View style={styles.infoCard}>
        <Text style={styles.cardHeading} accessibilityRole="header">{t('profile_details_section')}</Text>
        <ProfileField
          label={t('full_name_label')}
          inputRef={nameRef}
          value={form.name}
          onChangeText={(value) => updateField('name', value)}
          error={fieldErrors.name}
          placeholder={t('your_name_placeholder')}
          autoComplete="name"
          textContentType="name"
          autoCapitalize="words"
          maxLength={100}
          returnKeyType="next"
          blurOnSubmit={false}
          onSubmitEditing={() => cityRef.current?.focus()}
          editable={!busy}
        />
        <ProfileField
          label={t('city_label')}
          inputRef={cityRef}
          value={form.city}
          onChangeText={(value) => updateField('city', value)}
          error={fieldErrors.city}
          placeholder={t('your_city_placeholder')}
          autoCapitalize="words"
          maxLength={100}
          returnKeyType="next"
          blurOnSubmit={false}
          onSubmitEditing={() => { Keyboard.dismiss(); setRegionOpen(true); }}
          editable={!busy}
        />
        <StatePicker
          boxed
          value={form.state}
          error={fieldErrors.state}
          disabled={busy}
          visible={regionOpen}
          setVisible={setRegionOpen}
          onChange={(value) => updateField('state', value)}
        />
        <ProfileField
          label={t('mobile_label')}
          inputRef={mobileRef}
          value={form.mobile}
          onChangeText={(value) => updateField('mobile', value)}
          error={fieldErrors.mobile}
          prefix="+91"
          placeholder="00000 00000"
          keyboardType="number-pad"
          maxLength={24}
          autoComplete="tel-national"
          textContentType="telephoneNumber"
          returnKeyType="next"
          blurOnSubmit={false}
          onSubmitEditing={() => newPasswordRef.current?.focus()}
          editable={!busy}
        />
        {mobileChanged && <Text style={styles.helperNote}>{t('mobile_signin_note')}</Text>}
      </View>

      <View style={styles.infoCard}>
        <Text style={styles.cardHeading} accessibilityRole="header">{t('change_password_title')}</Text>
        <Text style={styles.helperNote}>{t('change_password_hint')}</Text>
        <ProfileField
          label={t('new_password_label')}
          hint={t('pin_hint')}
          inputRef={newPasswordRef}
          value={form.newPassword}
          onChangeText={(value) => updateField('newPassword', value)}
          error={fieldErrors.newPassword}
          placeholder={t('new_password_placeholder')}
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="new-password"
          textContentType="newPassword"
          maxLength={128}
          secureTextEntry={!showNewPassword}
          returnKeyType={needsCurrentPassword ? 'next' : 'done'}
          blurOnSubmit={!needsCurrentPassword}
          onSubmitEditing={() => {
            if (needsCurrentPassword) currentPasswordRef.current?.focus();
            else submit();
          }}
          editable={!busy}
          right={
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={showNewPassword ? t('hide_pin_a11y') : t('show_pin_a11y')}
              accessibilityState={{ selected: showNewPassword, disabled: busy }}
              disabled={busy}
              hitSlop={8}
              onPress={() => setShowNewPassword((value) => !value)}
              style={({ pressed }) => [styles.eyeButton, pressed && styles.menuRowPressed]}>
              <Ionicons
                name={showNewPassword ? 'eye-off-outline' : 'eye-outline'}
                size={22}
                color={showNewPassword ? COLORS.primaryDeep : COLORS.muted}
              />
            </Pressable>
          }
        />
        {needsCurrentPassword && (
          <View style={styles.confirmBlock}>
            <Text style={styles.helperNote}>{t('current_password_confirm_note')}</Text>
            <ProfileField
              label={t('current_password_label')}
              inputRef={currentPasswordRef}
              value={form.currentPassword}
              onChangeText={(value) => updateField('currentPassword', value)}
              error={fieldErrors.currentPassword}
              placeholder={t('current_password_placeholder')}
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="current-password"
              textContentType="password"
              maxLength={128}
              secureTextEntry={!showCurrentPassword}
              returnKeyType="done"
              onSubmitEditing={submit}
              editable={!busy}
              right={
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={showCurrentPassword ? t('hide_pin_a11y') : t('show_pin_a11y')}
                  accessibilityState={{ selected: showCurrentPassword, disabled: busy }}
                  disabled={busy}
                  hitSlop={8}
                  onPress={() => setShowCurrentPassword((value) => !value)}
                  style={({ pressed }) => [styles.eyeButton, pressed && styles.menuRowPressed]}>
                  <Ionicons
                    name={showCurrentPassword ? 'eye-off-outline' : 'eye-outline'}
                    size={22}
                    color={showCurrentPassword ? COLORS.primaryDeep : COLORS.muted}
                  />
                </Pressable>
              }
            />
          </View>
        )}
      </View>

      <View style={styles.privacyRow}>
        <Ionicons accessible={false} name="lock-closed-outline" size={18} color={COLORS.primaryDeep} style={{ marginTop: 2 }} />
        <Text style={styles.privacyText}>{t('privacy_note')}</Text>
      </View>

      {!!error && (
        <View style={styles.errorBox}>
          <Ionicons accessible={false} name="alert-circle-outline" size={22} color={COLORS.red} />
          <Text accessibilityRole="alert" style={styles.errorText}>{error}</Text>
        </View>
      )}

      <View style={styles.actions}>
        <PrimaryButton title={busy ? t('please_wait') : t('save_changes')} disabled={busy} onPress={submit} />
        <SecondaryButton title={t('cancel')} disabled={busy} onPress={handleBack} />
      </View>
    </Page>
  );
}

export function ProfileScreen({ navigate, admin = false, right, savedNotice = false, onClearNotice }) {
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
      {savedNotice && (
        <View accessibilityLiveRegion="polite" style={styles.savedBanner}>
          <Ionicons accessible={false} name="checkmark-circle" size={22} color={COLORS.green} />
          <Text style={styles.savedBannerText}>{t('profile_saved_msg')}</Text>
        </View>
      )}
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
        <SecondaryButton
          icon="create-outline"
          title={t('edit_profile')}
          onPress={() => { onClearNotice?.(); navigate('editProfile'); }}
        />
      </View>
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
  cardHeading: { fontFamily: FONTS.display, fontSize: 22, lineHeight: 28, letterSpacing: -0.3, color: COLORS.ink },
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
  savedBanner: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: COLORS.greenBg, borderWidth: 1, borderColor: COLORS.green, borderRadius: 12, padding: 14 },
  savedBannerText: { flex: 1, fontFamily: FONTS.bold, fontSize: 16, lineHeight: 22, color: COLORS.green },
  fieldWrap: { gap: 0 },
  labelRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 10, marginBottom: 8 },
  fieldLabel: { fontFamily: FONTS.bold, fontSize: 18, lineHeight: 24, color: COLORS.ink, flexShrink: 1 },
  labelHint: { fontFamily: FONTS.regular, fontSize: 13, lineHeight: 18, color: COLORS.muted },
  inputShell: { flexDirection: 'row', alignItems: 'center', minHeight: 56, backgroundColor: COLORS.card, borderWidth: 1.5, borderColor: '#c7c7c7', borderRadius: 8, paddingHorizontal: 14 },
  inputShellFocused: { borderWidth: 2, borderColor: COLORS.primaryDeep },
  inputShellError: { borderColor: COLORS.red },
  input: { flex: 1, minHeight: 54, paddingVertical: 12, fontFamily: FONTS.regular, fontSize: 18, lineHeight: 24, color: COLORS.ink },
  inputPrefix: { flexDirection: 'row', alignItems: 'center', alignSelf: 'stretch' },
  inputPrefixText: { fontFamily: FONTS.bold, fontSize: 17, lineHeight: 22, color: COLORS.ink, marginRight: 10 },
  inputPrefixDivider: { width: 1, alignSelf: 'stretch', backgroundColor: COLORS.border, marginVertical: 10, marginRight: 12 },
  fieldError: { fontFamily: FONTS.regular, fontSize: 14, lineHeight: 20, color: COLORS.red, marginTop: 6 },
  eyeButton: { width: 48, minHeight: 54, alignItems: 'center', justifyContent: 'center', marginRight: -6 },
  helperNote: { fontFamily: FONTS.regular, fontSize: 15, lineHeight: 22, color: COLORS.muted },
  confirmBlock: { borderTopWidth: 1, borderTopColor: COLORS.border, paddingTop: 14, gap: 12 },
  privacyRow: { flexDirection: 'row', gap: 10, backgroundColor: COLORS.cream, borderWidth: 1, borderColor: COLORS.border, borderRadius: 8, padding: 12 },
  privacyText: { flex: 1, fontFamily: FONTS.regular, fontSize: 14, lineHeight: 20, color: COLORS.muted },
  errorBox: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, backgroundColor: COLORS.redBg, borderWidth: 1, borderColor: COLORS.red, borderRadius: 8, padding: 12 },
  errorText: { flex: 1, fontFamily: FONTS.bold, fontSize: 16, lineHeight: 22, color: COLORS.red },
  actions: { gap: 10 },
});
