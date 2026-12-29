import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  BackHandler,
  Keyboard,
  Platform,
  Pressable,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { expo as release } from '../../app.json';
import Text from '../components/AppText';
import StatePicker from '../components/StatePicker';
import { COLORS, FONTS, normalizeMobile } from '../theme';
import { regions } from '../data/regions.mjs';
import { useAppActions, useAppData, useAuth, useI18n } from '../store/AppContext';
import { pickAvatarDataUrl } from '../services/media';
import { Avatar, FormField, LanguageSwitcher, PrimaryButton, RoleBadge, SecondaryButton } from '../components/ui';
import { AnimatedPressable, NoticeBanner, hapticError, hapticSelection, hapticSuccess } from '../components/motion';
import { Page } from '../components/Accessible';

// Profile link groups hoisted to module scope so renders never allocate slices.
const SEVA_LINKS = [
  { key: 'history', icon: 'document-text-outline', labelKey: 'link_history' },
  { key: 'attendance', icon: 'checkmark-circle-outline', labelKey: 'link_attendance' },
  { key: 'top3', icon: 'trophy-outline', labelKey: 'link_top3' },
];

const COMMUNITY_LINKS = [
  { key: 'notifications', icon: 'notifications-outline', labelKey: 'link_notifications' },
  { key: 'saints', icon: 'person-circle-outline', labelKey: 'link_saints' },
  { key: 'sevaks', icon: 'people-outline', labelKey: 'link_sevaks' },
];

const MenuRow = memo(function MenuRow({ linkKey, icon, label, isFirst, navigate }) {
  const handlePress = useCallback(() => {
    navigate(linkKey);
  }, [navigate, linkKey]);

  return (
    <AnimatedPressable
      onPress={handlePress}
      pressScale={0.985}
      haptic="light"
      accessibilityRole="button"
      accessibilityLabel={label}
      style={[styles.menuRow, !isFirst && styles.menuRowDivider]}>
      <Ionicons accessible={false} name={icon} size={22} color={COLORS.primaryDeep} />
      <Text style={styles.menuLabel}>{label}</Text>
      <Ionicons accessible={false} name="chevron-forward" size={19} color={COLORS.muted} />
    </AnimatedPressable>
  );
});

const LinkGroup = memo(function LinkGroup({ title, links, navigate }) {
  const { t } = useI18n();
  return (
    <View style={styles.linkGroup}>
      <Text style={styles.sectionTitle} accessibilityRole="header">{title}</Text>
      <View style={styles.list}>
        {links.map(({ key, icon, labelKey }, index) => (
          <MenuRow
            key={key}
            linkKey={key}
            icon={icon}
            label={t(labelKey)}
            isFirst={index === 0}
            navigate={navigate}
          />
        ))}
      </View>
    </View>
  );
});

const ProfileAvatarButton = memo(function ProfileAvatarButton({
  name,
  photoSource,
  hasPhoto,
  busy,
  disabled,
  onPress,
}) {
  const { t } = useI18n();
  const isDisabled = Boolean(busy || disabled);
  return (
    <AnimatedPressable
      onPress={onPress}
      disabled={isDisabled}
      pressScale={0.96}
      haptic="light"
      accessibilityRole="button"
      accessibilityLabel={hasPhoto ? t('profile_photo_change') : t('profile_photo_add')}
      accessibilityState={{ disabled: isDisabled, busy: !!busy }}
      style={styles.avatarTouch}>
      <Avatar
        name={name}
        size={64}
        color={COLORS.primaryDeep}
        photoSource={photoSource}
      />
      <View
        style={styles.avatarBadge}
        importantForAccessibility="no-hide-descendants"
        accessibilityElementsHidden>
        {busy ? (
          <ActivityIndicator size="small" color={COLORS.white} />
        ) : (
          <Ionicons name="camera-outline" size={14} color={COLORS.white} />
        )}
      </View>
    </AnimatedPressable>
  );
});

function useProfilePhoto(user, { disabled = false, onClearExternalNotice } = {}) {
  const { t } = useI18n();
  const { uploadMyPhoto, removeMyPhoto, memberPhotoSource } = useAppActions();
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoNotice, setPhotoNotice] = useState(null);
  const photoBusyRef = useRef(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const hasPhoto = Boolean(user?.avatarVersion);
  const avatarSource = useMemo(
    () => (user?.id && user?.avatarVersion && memberPhotoSource
      ? memberPhotoSource(user.id, user.avatarVersion)
      : null),
    [user?.id, user?.avatarVersion, memberPhotoSource],
  );

  const clearPhotoNotice = useCallback(() => {
    setPhotoNotice(null);
  }, []);

  const handlePickPhoto = useCallback(async () => {
    if (photoBusyRef.current || disabled || !user) return;
    photoBusyRef.current = true;
    hapticSelection();
    setPhotoNotice(null);
    onClearExternalNotice?.();

    let picked;
    try {
      picked = await pickAvatarDataUrl();
    } catch {
      photoBusyRef.current = false;
      hapticError();
      if (mountedRef.current) {
        setPhotoNotice({ tone: 'error', text: t('group_photo_failed') });
      }
      return;
    }

    if (!picked || picked.cancelled || picked.canceled) {
      photoBusyRef.current = false;
      return;
    }

    if (picked.error) {
      photoBusyRef.current = false;
      hapticError();
      const message = picked.error === 'too-large'
        ? t('profile_photo_too_large')
        : picked.error === 'permission'
          ? t('group_photo_permission')
          : t('group_photo_failed');
      if (mountedRef.current) {
        setPhotoNotice({ tone: 'error', text: message });
      }
      return;
    }

    if (!picked.dataUrl) {
      photoBusyRef.current = false;
      hapticError();
      if (mountedRef.current) {
        setPhotoNotice({ tone: 'error', text: t('group_photo_failed') });
      }
      return;
    }

    if (mountedRef.current) setPhotoBusy(true);
    try {
      const result = await uploadMyPhoto(picked.dataUrl);
      if (result && result.ok === false) {
        throw new Error(result.error || t('group_photo_failed'));
      }
      hapticSuccess();
      if (mountedRef.current) {
        setPhotoNotice({ tone: 'success', text: t('profile_photo_saved') });
      }
    } catch (err) {
      hapticError();
      if (mountedRef.current) {
        setPhotoNotice({ tone: 'error', text: err?.message || t('group_photo_failed') });
      }
    } finally {
      photoBusyRef.current = false;
      if (mountedRef.current) setPhotoBusy(false);
    }
  }, [disabled, onClearExternalNotice, t, uploadMyPhoto, user]);

  const handleRemovePhoto = useCallback(() => {
    if (photoBusyRef.current || disabled || !hasPhoto || !user) return;
    hapticSelection();
    Alert.alert(t('profile_photo_remove'), user.name || undefined, [
      { text: t('cancel'), style: 'cancel' },
      {
        text: t('profile_photo_remove'),
        style: 'destructive',
        onPress: async () => {
          if (photoBusyRef.current) return;
          photoBusyRef.current = true;
          setPhotoNotice(null);
          onClearExternalNotice?.();
          if (mountedRef.current) setPhotoBusy(true);
          try {
            const result = await removeMyPhoto();
            if (result && result.ok === false) {
              throw new Error(result.error || t('profile_save_failed'));
            }
            hapticSuccess();
            if (mountedRef.current) {
              setPhotoNotice({ tone: 'success', text: t('profile_photo_removed') });
            }
          } catch (err) {
            hapticError();
            if (mountedRef.current) {
              setPhotoNotice({ tone: 'error', text: err?.message || t('profile_save_failed') });
            }
          } finally {
            photoBusyRef.current = false;
            if (mountedRef.current) setPhotoBusy(false);
          }
        },
      },
    ]);
  }, [disabled, hasPhoto, onClearExternalNotice, removeMyPhoto, t, user]);

  return {
    hasPhoto,
    avatarSource,
    photoBusy,
    photoNotice,
    clearPhotoNotice,
    handlePickPhoto,
    handleRemovePhoto,
  };
}

export function EditProfileScreen({ goBack, onSaved, right }) {
  const { currentUser: user } = useAuth();
  const { t } = useI18n();
  const { updateProfile } = useAppActions();
  const { width, fontScale } = useWindowDimensions();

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

  const {
    hasPhoto,
    avatarSource,
    photoBusy,
    photoNotice,
    handlePickPhoto,
    handleRemovePhoto,
  } = useProfilePhoto(user, { disabled: busy });

  const nameRef = useRef(null);
  const cityRef = useRef(null);
  const mobileRef = useRef(null);
  const newPasswordRef = useRef(null);
  const currentPasswordRef = useRef(null);

  useEffect(() => {
    if (!busy && !photoBusy) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => true);
    return () => sub.remove();
  }, [busy, photoBusy]);

  const mobileChanged = form.mobile !== initialMobile;
  const passwordChanged = form.newPassword.trim().length > 0;
  const needsCurrentPassword = mobileChanged || passwordChanged;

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
  const handleNewPasswordChange = useCallback((value) => updateField('newPassword', value), [updateField]);
  const handleCurrentPasswordChange = useCallback((value) => updateField('currentPassword', value), [updateField]);

  const toggleShowNewPassword = useCallback(() => {
    setShowNewPassword((value) => !value);
  }, []);

  const toggleShowCurrentPassword = useCallback(() => {
    setShowCurrentPassword((value) => !value);
  }, []);

  const focusCity = useCallback(() => {
    cityRef.current?.focus();
  }, []);

  const openRegionPicker = useCallback(() => {
    Keyboard.dismiss();
    setRegionOpen(true);
  }, []);

  const focusNewPassword = useCallback(() => {
    newPasswordRef.current?.focus();
  }, []);

  const handleBack = useCallback(() => {
    if (!busy && !photoBusy) goBack();
  }, [busy, photoBusy, goBack]);

  const submit = useCallback(async () => {
    if (busy || photoBusy || !user) return;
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

    setFieldErrors(errs);
    const first = Object.keys(errs)[0];
    if (first) {
      hapticError();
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
        hapticSuccess();
        if (onSaved) onSaved();
        else goBack();
      } else {
        hapticError();
        setError(result?.error || t('profile_save_failed'));
      }
    } catch {
      hapticError();
      setError(t('err_cannot_reach'));
    } finally {
      setBusy(false);
    }
  }, [
    busy,
    form,
    goBack,
    mobileChanged,
    needsCurrentPassword,
    onSaved,
    passwordChanged,
    photoBusy,
    t,
    updateProfile,
    user,
  ]);

  const handleNewPasswordSubmit = useCallback(() => {
    if (needsCurrentPassword) currentPasswordRef.current?.focus();
    else submit();
  }, [needsCurrentPassword, submit]);

  const newPasswordRight = useMemo(() => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={showNewPassword ? t('hide_pin_a11y') : t('show_pin_a11y')}
      accessibilityState={{ selected: showNewPassword, disabled: busy }}
      disabled={busy}
      hitSlop={8}
      onPress={toggleShowNewPassword}
      style={({ pressed }) => [styles.eyeButton, pressed && styles.menuRowPressed]}>
      <Ionicons
        name={showNewPassword ? 'eye-off-outline' : 'eye-outline'}
        size={22}
        color={showNewPassword ? COLORS.primaryDeep : COLORS.muted}
      />
    </Pressable>
  ), [showNewPassword, busy, t, toggleShowNewPassword]);

  const currentPasswordRight = useMemo(() => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={showCurrentPassword ? t('hide_pin_a11y') : t('show_pin_a11y')}
      accessibilityState={{ selected: showCurrentPassword, disabled: busy }}
      disabled={busy}
      hitSlop={8}
      onPress={toggleShowCurrentPassword}
      style={({ pressed }) => [styles.eyeButton, pressed && styles.menuRowPressed]}>
      <Ionicons
        name={showCurrentPassword ? 'eye-off-outline' : 'eye-outline'}
        size={22}
        color={showCurrentPassword ? COLORS.primaryDeep : COLORS.muted}
      />
    </Pressable>
  ), [showCurrentPassword, busy, t, toggleShowCurrentPassword]);

  if (!user) return null;

  const narrow = width / fontScale < 360;

  return (
    <Page title={t('edit_profile')} goBack={handleBack} right={right}>
      {!!photoNotice && (
        <NoticeBanner tone={photoNotice.tone} text={photoNotice.text} />
      )}

      <View style={styles.infoCard}>
        <View style={[styles.photoEditRow, narrow && styles.identityNarrow]}>
          <ProfileAvatarButton
            name={user.name}
            photoSource={avatarSource}
            hasPhoto={hasPhoto}
            busy={photoBusy}
            disabled={busy}
            onPress={handlePickPhoto}
          />
          <View style={[styles.photoEditActions, narrow && styles.photoEditActionsNarrow]}>
            <SecondaryButton
              small
              icon="camera-outline"
              title={photoBusy ? t('uploading') : hasPhoto ? t('profile_photo_change') : t('profile_photo_add')}
              loading={photoBusy}
              disabled={photoBusy || busy}
              onPress={handlePickPhoto}
              style={styles.photoActionBtn}
            />
            {hasPhoto && (
              <SecondaryButton
                small
                danger
                icon="trash-outline"
                title={t('profile_photo_remove')}
                disabled={photoBusy || busy}
                onPress={handleRemovePhoto}
                style={styles.photoActionBtn}
              />
            )}
          </View>
        </View>
      </View>

      <View style={styles.infoCard}>
        <Text style={styles.cardHeading} accessibilityRole="header">{t('profile_details_section')}</Text>
        <FormField
          label={t('full_name_label')}
          inputRef={nameRef}
          value={form.name}
          onChangeText={handleNameChange}
          error={fieldErrors.name}
          placeholder={t('your_name_placeholder')}
          autoComplete="name"
          textContentType="name"
          autoCapitalize="words"
          maxLength={100}
          returnKeyType="next"
          blurOnSubmit={false}
          onSubmitEditing={focusCity}
          editable={!busy}
        />
        <FormField
          label={t('city_label')}
          inputRef={cityRef}
          value={form.city}
          onChangeText={handleCityChange}
          error={fieldErrors.city}
          placeholder={t('your_city_placeholder')}
          autoCapitalize="words"
          maxLength={100}
          returnKeyType="next"
          blurOnSubmit={false}
          onSubmitEditing={openRegionPicker}
          editable={!busy}
        />
        <StatePicker
          boxed
          value={form.state}
          error={fieldErrors.state}
          disabled={busy}
          visible={regionOpen}
          setVisible={setRegionOpen}
          onChange={handleStateChange}
        />
        <FormField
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
          onSubmitEditing={focusNewPassword}
          editable={!busy}
        />
        {mobileChanged && <Text style={styles.helperNote}>{t('mobile_signin_note')}</Text>}
      </View>

      <View style={styles.infoCard}>
        <Text style={styles.cardHeading} accessibilityRole="header">{t('change_password_title')}</Text>
        <Text style={styles.helperNote}>{t('change_password_hint')}</Text>
        <FormField
          label={t('new_password_label')}
          hint={t('pin_hint')}
          inputRef={newPasswordRef}
          value={form.newPassword}
          onChangeText={handleNewPasswordChange}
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
          onSubmitEditing={handleNewPasswordSubmit}
          editable={!busy}
          right={newPasswordRight}
        />
        {needsCurrentPassword && (
          <View style={styles.confirmBlock}>
            <Text style={styles.helperNote}>{t('current_password_confirm_note')}</Text>
            <FormField
              label={t('current_password_label')}
              inputRef={currentPasswordRef}
              value={form.currentPassword}
              onChangeText={handleCurrentPasswordChange}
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
              right={currentPasswordRight}
            />
          </View>
        )}
      </View>

      <View style={styles.privacyRow}>
        <Ionicons accessible={false} name="lock-closed-outline" size={18} color={COLORS.primaryDeep} style={styles.privacyIcon} />
        <Text style={styles.privacyText}>{t('privacy_note')}</Text>
      </View>

      {!!error && (
        <View style={styles.errorBox}>
          <Ionicons accessible={false} name="alert-circle-outline" size={22} color={COLORS.red} />
          <Text accessibilityRole="alert" style={styles.errorText}>{error}</Text>
        </View>
      )}

      <View style={styles.actions}>
        <PrimaryButton title={busy ? t('please_wait') : t('save_changes')} loading={busy} disabled={photoBusy} onPress={submit} />
        <SecondaryButton title={t('cancel')} disabled={busy || photoBusy} onPress={handleBack} />
      </View>
    </Page>
  );
}

export function ProfileScreen({ navigate, admin = false, right, savedNotice = false, onClearNotice }) {
  const { currentUser: user } = useAuth();
  const { indexes } = useAppData();
  const { logout } = useAppActions();
  const { t } = useI18n();
  const { width, fontScale } = useWindowDimensions();

  const {
    hasPhoto,
    avatarSource,
    photoBusy,
    photoNotice,
    clearPhotoNotice,
    handlePickPhoto,
    handleRemovePhoto,
  } = useProfilePhoto(user, { onClearExternalNotice: onClearNotice });

  const stats = useMemo(() => {
    const counts = indexes?.userCountsMap?.get(user?.id);
    return [
      ...(admin ? [['stat_published_word', indexes?.approvedVihars?.filter(v => v.createdBy === user?.id).length ?? 0]] : []),
      ['registered_word', counts?.registered ?? 0],
      ['attended_word', counts?.attended ?? 0],
    ];
  }, [admin, indexes, user?.id]);

  const handleEditProfile = useCallback(() => {
    clearPhotoNotice();
    onClearNotice?.();
    navigate('editProfile');
  }, [clearPhotoNotice, onClearNotice, navigate]);

  const handleSignOut = useCallback(() => {
    Alert.alert(t('sign_out_confirm_title'), t('sign_out_confirm_body'), [
      { text: t('cancel'), style: 'cancel' },
      { text: t('sign_out_btn'), style: 'destructive', onPress: logout },
    ]);
  }, [t, logout]);

  if (!user) return null;

  const narrow = width / fontScale < 360;
  const location = [user.city, user.state].filter(Boolean).join(', ');
  const build = Platform.OS === 'ios' ? release.ios.buildNumber : release.android.versionCode;

  return (
    <Page title={t(admin ? 'admin_account_title' : 'profile_title')} right={right}>
      {savedNotice && (
        <NoticeBanner tone="success" text={t('profile_saved_msg')} />
      )}
      {!!photoNotice && (
        <NoticeBanner tone={photoNotice.tone} text={photoNotice.text} />
      )}
      <View style={styles.infoCard}>
        <View style={[styles.identity, narrow && styles.identityNarrow]}>
          <ProfileAvatarButton
            name={user.name}
            photoSource={avatarSource}
            hasPhoto={hasPhoto}
            busy={photoBusy}
            onPress={handlePickPhoto}
          />
          <View style={styles.identityDetails}>
            <Text style={styles.profileName} accessibilityRole="header">{user.name}</Text>
            {!!location && <Text style={styles.profileMeta}>{location}</Text>}
            {!!user.mobile && <Text selectable style={styles.profileMeta}>+91 {user.mobile}</Text>}
            {!!user.accountRef && <Text selectable style={styles.profileMeta}>{t('account_reference')} · {user.accountRef}</Text>}
            {admin && <RoleBadge role={user.role} />}
          </View>
        </View>
        <View style={styles.photoActionsRow}>
          <SecondaryButton
            small
            icon="camera-outline"
            title={photoBusy ? t('uploading') : hasPhoto ? t('profile_photo_change') : t('profile_photo_add')}
            loading={photoBusy}
            disabled={photoBusy}
            onPress={handlePickPhoto}
            style={styles.photoActionBtn}
          />
          {hasPhoto && (
            <SecondaryButton
              small
              danger
              icon="trash-outline"
              title={t('profile_photo_remove')}
              disabled={photoBusy}
              onPress={handleRemovePhoto}
              style={styles.photoActionBtn}
            />
          )}
        </View>
        <View style={[styles.stats, narrow && styles.statsNarrow]}>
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
          disabled={photoBusy}
          onPress={handleEditProfile}
        />
      </View>
      <LanguageSwitcher />
      <LinkGroup title={t('profile_seva')} links={SEVA_LINKS} navigate={navigate} />
      <LinkGroup title={t('profile_community')} links={COMMUNITY_LINKS} navigate={navigate} />
      <SecondaryButton
        title={t('sign_out_btn')}
        danger
        style={styles.signOutButton}
        onPress={handleSignOut}
      />
      <Text style={styles.version}>{release.name} · v{release.version} ({build})</Text>
    </Page>
  );
}

const styles = StyleSheet.create({
  // Flat Mistral panels: white card, 1px hairline, 12px corners, no shadow.
  infoCard: { backgroundColor: COLORS.card, borderWidth: 1, borderColor: COLORS.border, borderRadius: 12, padding: 18, gap: 16 },
  cardHeading: { fontFamily: FONTS.display, fontSize: 22, lineHeight: 28, letterSpacing: -0.3, color: COLORS.ink },
  identity: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  identityNarrow: { flexDirection: 'column', alignItems: 'flex-start' },
  identityDetails: { minWidth: 0, flexShrink: 1, gap: 4 },
  avatarTouch: { position: 'relative', alignSelf: 'flex-start' },
  avatarBadge: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: COLORS.primaryDeep,
    borderWidth: 2,
    borderColor: COLORS.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  photoActionsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  photoEditRow: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  photoEditActions: { flex: 1, minWidth: 0, flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  photoEditActionsNarrow: { flex: 0, width: '100%' },
  photoActionBtn: { flexGrow: 1, minWidth: 140 },
  profileName: { fontFamily: FONTS.display, fontSize: 26, lineHeight: 32, letterSpacing: -0.3, color: COLORS.ink },
  profileMeta: { fontFamily: FONTS.regular, fontSize: 17, lineHeight: 24, color: COLORS.muted },
  version: { textAlign: 'center', color: COLORS.muted, fontFamily: FONTS.regular, fontSize: 13 },
  stats: { borderTopWidth: 1, borderColor: COLORS.border, paddingTop: 14, flexDirection: 'row', gap: 10 },
  statsNarrow: { flexDirection: 'column' },
  metric: { flex: 1, alignItems: 'center' },
  metricRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  metricValue: { fontFamily: FONTS.display, fontSize: 24, lineHeight: 30, color: COLORS.primaryDeep },
  metricLabel: { fontFamily: FONTS.medium, fontSize: 14, lineHeight: 21, textAlign: 'center', color: COLORS.ink, flexShrink: 1 },
  signOutButton: { backgroundColor: COLORS.card, borderRadius: 8 },
  linkGroup: { gap: 10 },
  sectionTitle: { fontFamily: FONTS.display, fontSize: 24, lineHeight: 31, letterSpacing: -0.3, color: COLORS.ink },
  list: { backgroundColor: COLORS.card, borderWidth: 1, borderColor: COLORS.border, borderRadius: 12, paddingHorizontal: 18 },
  menuRow: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 56, paddingVertical: 12 },
  menuRowDivider: { borderTopWidth: 1, borderTopColor: COLORS.border },
  menuRowPressed: { opacity: 0.6 },
  menuLabel: { flex: 1, minWidth: 0, fontFamily: FONTS.bold, fontSize: 17, lineHeight: 24, color: COLORS.ink },
  eyeButton: { width: 48, minHeight: 54, alignItems: 'center', justifyContent: 'center', marginRight: -6 },
  helperNote: { fontFamily: FONTS.regular, fontSize: 15, lineHeight: 22, color: COLORS.muted },
  confirmBlock: { borderTopWidth: 1, borderTopColor: COLORS.border, paddingTop: 14, gap: 12 },
  privacyRow: { flexDirection: 'row', gap: 10, backgroundColor: COLORS.cream, borderWidth: 1, borderColor: COLORS.border, borderRadius: 8, padding: 12 },
  privacyIcon: { marginTop: 2 },
  privacyText: { flex: 1, fontFamily: FONTS.regular, fontSize: 14, lineHeight: 20, color: COLORS.muted },
  errorBox: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, backgroundColor: COLORS.redBg, borderWidth: 1, borderColor: COLORS.red, borderRadius: 8, padding: 12 },
  errorText: { flex: 1, fontFamily: FONTS.bold, fontSize: 16, lineHeight: 22, color: COLORS.red },
  actions: { gap: 10 },
});
