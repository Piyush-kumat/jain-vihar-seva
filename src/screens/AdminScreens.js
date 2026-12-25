import Text from '../components/AppText';
import { GoogleMapsButton, PlaceField, RoutePreview } from '../components/WalkingMap';
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  BackHandler,
  FlatList,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import DateTimePicker from '@react-native-community/datetimepicker';
import Ionicons from '@expo/vector-icons/Ionicons';
import { FlashList } from '@shopify/flash-list';
import { ListPage, Page } from '../components/Accessible';
import { AnimatedPressable, hapticError, hapticLight, hapticSelection, hapticSuccess, NoticeBanner } from '../components/motion';
import { Avatar, EmptyState, Field, FormField, PrimaryButton, RoleBadge, SecondaryButton, StatCard, StatusBadge } from '../components/ui';
import { useAppActions, useAppData, useAuth, useI18n } from '../store/AppContext';
import { COLORS, FONTS, ROLES, canAdmin, formatDate, todayISO } from '../theme';

// Admin-only screens used inside the admin shell (AdminAppScreens.js):
// the member profile an admin opens, and the Add Vihar publish flow.
// Publishing makes the admin the Vihar's first participant.
// Mistral tokens (DESIGN.md): cream page, white 12px panels, 8px controls,
// Plus Jakarta Sans display over Manrope body. No bottom stripe, no Alerts button.

const EMPTY_LIST = Object.freeze([]);
const STEPS = Object.freeze([1, 2, 3, 4]);
const A11Y_DISABLED = Object.freeze({ disabled: true });
const A11Y_ENABLED = Object.freeze({ disabled: false });
const A11Y_SELECTED = Object.freeze({ selected: true });
const A11Y_UNSELECTED = Object.freeze({ selected: false });
const A11Y_CHECKED = Object.freeze({ checked: true });
const A11Y_UNCHECKED = Object.freeze({ checked: false });

const mapGet = (col, key) => (col instanceof Map ? col.get(key) : col?.[key]);
const keyById = r => r.id;
const saintKeyExtractor = st => String(st.id || st.name);
const ListRowSeparator = () => <View style={s.listSeparator} />;

const Section = memo(function Section({ step, title, children }) {
  return (
    <View style={s.card}>
      <View style={s.sectionHead}>
        <View style={s.stepDot} accessible={false}>
          <Text style={s.stepText}>{step}</Text>
        </View>
        <Text style={s.heading} accessibilityRole="header">{title}</Text>
      </View>
      {children}
    </View>
  );
});

const ReviewRow = memo(function ReviewRow({ icon, label, value }) {
  return (
    <View style={s.reviewRow}>
      <Ionicons accessible={false} name={icon} size={24} color={COLORS.primaryDeep} style={s.reviewIcon} />
      <View style={s.flexCol0}>
        <Text style={s.reviewLabel}>{label}</Text>
        <Text style={s.reviewValue}>{value}</Text>
      </View>
    </View>
  );
});

const Stepper = memo(function Stepper({
  label,
  value,
  onChangeText,
  onStep,
  decreaseLabel,
  increaseLabel,
  decDisabled,
  incDisabled,
}) {
  const handleDec = useCallback(() => {
    hapticSelection();
    onStep(-1);
  }, [onStep]);

  const handleInc = useCallback(() => {
    hapticSelection();
    onStep(1);
  }, [onStep]);

  return (
    <View style={s.stepperWrap}>
      <Text style={s.dateLabel}>{label}</Text>
      <View style={s.stepperRow}>
        <AnimatedPressable
          pressScale={0.96}
          accessibilityRole="button"
          accessibilityLabel={decreaseLabel}
          accessibilityState={decDisabled ? A11Y_DISABLED : A11Y_ENABLED}
          disabled={decDisabled}
          onPress={handleDec}
          style={[s.stepperBtn, decDisabled && s.stepperBtnDisabled]}
        >
          <Ionicons accessible={false} name="remove" size={24} color={decDisabled ? COLORS.muted : COLORS.primaryDeep} />
        </AnimatedPressable>
        <TextInput
          value={value}
          onChangeText={onChangeText}
          keyboardType="number-pad"
          maxLength={3}
          textAlign="center"
          allowFontScaling
          placeholder="0"
          placeholderTextColor="#6b6b6b"
          accessibilityLabel={label}
          style={s.stepperInput}
        />
        <AnimatedPressable
          pressScale={0.96}
          accessibilityRole="button"
          accessibilityLabel={increaseLabel}
          accessibilityState={incDisabled ? A11Y_DISABLED : A11Y_ENABLED}
          disabled={incDisabled}
          onPress={handleInc}
          style={[s.stepperBtn, incDisabled && s.stepperBtnDisabled]}
        >
          <Ionicons accessible={false} name="add" size={24} color={incDisabled ? COLORS.muted : COLORS.primaryDeep} />
        </AnimatedPressable>
      </View>
    </View>
  );
});

const SaintDropdownRow = memo(function SaintDropdownRow({
  saint,
  selected,
  showSep,
  saintPhotoSource,
  onSelect,
}) {
  const photoSource = useMemo(
    () => (saint.photoVersion && saintPhotoSource ? saintPhotoSource(saint.id, saint.photoVersion) : null),
    [saint.id, saint.photoVersion, saintPhotoSource],
  );
  const subtitle = [saint.order, saint.city].filter(Boolean).join(' · ');
  const handlePress = useCallback(() => {
    hapticSelection();
    onSelect(saint);
  }, [onSelect, saint]);

  return (
    <AnimatedPressable
      pressScale={0.985}
      accessibilityRole="radio"
      accessibilityState={selected ? A11Y_CHECKED : A11Y_UNCHECKED}
      accessibilityLabel={[saint.name, saint.order, saint.city].filter(Boolean).join(', ')}
      onPress={handlePress}
      style={[
        s.saintOptionRow,
        showSep && s.saintOptionRowSep,
        selected && s.saintOptionRowActive,
      ]}
    >
      <Avatar name={saint.name} size={46} color={COLORS.primaryDeep} photoSource={photoSource} />
      <View style={s.flexCol2}>
        <Text style={[s.saintRowName, selected && s.saintRowNameActive]}>{saint.name}</Text>
        {!!subtitle && <Text style={s.saintRowMeta}>{subtitle}</Text>}
      </View>
      {selected && (
        <Ionicons accessible={false} name="checkmark-circle" size={24} color={COLORS.primaryDeep} />
      )}
    </AnimatedPressable>
  );
});

const SaintDropdownModal = memo(function SaintDropdownModal({
  visible,
  title,
  icon,
  searchPlaceholder,
  saints,
  selectedId,
  selectedName,
  saintPhotoSource,
  onSelectSaint,
  onManualEntry,
  onClose,
}) {
  const { t } = useI18n();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const [search, setSearch] = useState('');

  useEffect(() => {
    if (visible) setSearch('');
  }, [visible]);

  const normalizedSelectedName = String(selectedName || '').trim().toLowerCase();

  const filteredSaints = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return saints;
    return saints.filter(st => {
      const hay = [st.name, st.order, st.city, st.note].filter(Boolean).join(' ').toLowerCase();
      return hay.includes(q);
    });
  }, [saints, search]);

  const clearSearch = useCallback(() => setSearch(''), []);

  const renderSaint = useCallback(({ item, index }) => {
    const itemName = String(item.name || '').trim().toLowerCase();
    const isSelected = Boolean(
      (selectedId && item.id === selectedId) ||
      (normalizedSelectedName && itemName === normalizedSelectedName),
    );
    return (
      <SaintDropdownRow
        saint={item}
        selected={isSelected}
        showSep={index > 0}
        saintPhotoSource={saintPhotoSource}
        onSelect={onSelectSaint}
      />
    );
  }, [selectedId, normalizedSelectedName, saintPhotoSource, onSelectSaint]);

  const emptyComponent = useMemo(() => (
    saints.length === 0 ? (
      <View style={s.modalEmptyWrap}>
        <EmptyState icon={icon} title={t('no_profiles_title')} body={t('no_profiles_body')} />
      </View>
    ) : (
      <View style={s.modalEmptyWrap}>
        <Text style={s.modalEmptyText}>{t('no_region')}</Text>
      </View>
    )
  ), [saints.length, icon, t]);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={s.modalRoot}
      >
        <Pressable
          style={s.modalBackdrop}
          accessibilityRole="button"
          accessibilityLabel={t('close')}
          onPress={onClose}
        />
        <View
          style={[
            s.modalSheet,
            {
              maxHeight: Math.round(height * 0.82),
              paddingBottom: Math.max(insets.bottom, 16),
            },
          ]}
        >
          <View style={s.modalHandle} accessible={false} />
          <View style={s.modalHeader}>
            <View style={s.saintPanelIcon} accessible={false}>
              <Ionicons name={icon} size={20} color={COLORS.primaryDeep} />
            </View>
            <Text style={s.modalTitle} accessibilityRole="header">{title}</Text>
            <AnimatedPressable
              pressScale={0.94}
              haptic="light"
              accessibilityRole="button"
              accessibilityLabel={t('close')}
              onPress={onClose}
              style={s.modalCloseBtn}
            >
              <Ionicons accessible={false} name="close" size={24} color={COLORS.ink} />
            </AnimatedPressable>
          </View>

          {saints.length > 0 && (
            <View style={s.modalSearchBox}>
              <Ionicons accessible={false} name="search-outline" size={20} color={COLORS.muted} />
              <TextInput
                value={search}
                onChangeText={setSearch}
                placeholder={searchPlaceholder}
                placeholderTextColor="#6b6b6b"
                allowFontScaling
                returnKeyType="search"
                accessibilityLabel={title}
                style={s.modalSearchInput}
              />
              {search.length > 0 && (
                <AnimatedPressable
                  pressScale={0.92}
                  haptic="light"
                  accessibilityRole="button"
                  accessibilityLabel={t('close')}
                  onPress={clearSearch}
                  style={s.modalSearchClear}
                >
                  <Ionicons accessible={false} name="close-circle" size={20} color={COLORS.muted} />
                </AnimatedPressable>
              )}
            </View>
          )}

          <FlatList
            data={filteredSaints}
            keyExtractor={saintKeyExtractor}
            renderItem={renderSaint}
            ListEmptyComponent={emptyComponent}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            initialNumToRender={15}
            style={s.modalList}
            contentContainerStyle={s.modalListContent}
          />

          <View style={s.modalFooter}>
            <SecondaryButton
              icon="create-outline"
              title={t('saint_dropdown_custom')}
              onPress={onManualEntry}
            />
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
});

const SaintSectionCard = memo(function SaintSectionCard({
  icon,
  title,
  dropdownTitle,
  dropdownPlaceholder,
  nameLabel,
  namePlaceholder,
  nameValue,
  onNameChange,
  saints,
  saintPhotoSource,
  onQuickPick,
  active,
  countLabel,
  countValue,
  onCountChange,
  onStepCount,
  decreaseLabel,
  increaseLabel,
  decDisabled,
  incDisabled,
}) {
  const [modalOpen, setModalOpen] = useState(false);
  const nameInputRef = useRef(null);
  const focusTimerRef = useRef(null);

  useEffect(() => {
    if (active === false && modalOpen) setModalOpen(false);
  }, [active, modalOpen]);

  useEffect(() => () => {
    if (focusTimerRef.current) clearTimeout(focusTimerRef.current);
  }, []);

  const trimmedName = nameValue.trim();
  const selectedSaint = useMemo(() => {
    if (!trimmedName || !saints.length) return null;
    const needle = trimmedName.toLowerCase();
    return saints.find(st => String(st.name || '').trim().toLowerCase() === needle) || null;
  }, [saints, trimmedName]);

  const selectedSaintPhotoSource = useMemo(
    () => (
      selectedSaint?.photoVersion && saintPhotoSource
        ? saintPhotoSource(selectedSaint.id, selectedSaint.photoVersion)
        : null
    ),
    [selectedSaint?.id, selectedSaint?.photoVersion, saintPhotoSource],
  );

  const selectedSubtitle = selectedSaint
    ? [selectedSaint.order, selectedSaint.city].filter(Boolean).join(' · ')
    : '';

  const triggerState = useMemo(
    () => ({ expanded: modalOpen, selected: !!selectedSaint }),
    [modalOpen, selectedSaint],
  );

  const openModal = useCallback(() => {
    Keyboard.dismiss();
    hapticLight();
    setModalOpen(true);
  }, []);

  const closeModal = useCallback(() => setModalOpen(false), []);

  const handleSelectSaint = useCallback(saint => {
    onQuickPick(saint.name);
    setModalOpen(false);
  }, [onQuickPick]);

  const handleManualEntry = useCallback(() => {
    hapticLight();
    setModalOpen(false);
    if (focusTimerRef.current) clearTimeout(focusTimerRef.current);
    focusTimerRef.current = setTimeout(() => {
      nameInputRef.current?.focus?.();
    }, 180);
  }, []);

  return (
    <View style={s.saintPanel}>
      <View style={s.saintPanelHead}>
        <View style={s.saintPanelIcon} accessible={false}>
          <Ionicons name={icon} size={20} color={COLORS.primaryDeep} />
        </View>
        <Text style={s.saintPanelTitle} accessibilityRole="header">{title}</Text>
      </View>

      <AnimatedPressable
        pressScale={0.985}
        accessibilityRole="button"
        accessibilityState={triggerState}
        accessibilityLabel={`${dropdownTitle}: ${selectedSaint ? selectedSaint.name : dropdownPlaceholder}`}
        onPress={openModal}
        style={[s.saintDropdownTrigger, selectedSaint && s.saintDropdownTriggerSelected]}
      >
        {selectedSaint ? (
          <Avatar
            name={selectedSaint.name}
            size={40}
            color={COLORS.primaryDeep}
            photoSource={selectedSaintPhotoSource}
          />
        ) : (
          <View style={s.saintTriggerIcon} accessible={false}>
            <Ionicons name={icon} size={20} color={COLORS.primaryDeep} />
          </View>
        )}
        <View style={s.flexCol2}>
          {selectedSaint ? (
            <>
              <Text numberOfLines={1} style={s.saintTriggerName}>{selectedSaint.name}</Text>
              {!!selectedSubtitle && (
                <Text numberOfLines={1} style={s.saintTriggerSub}>{selectedSubtitle}</Text>
              )}
            </>
          ) : (
            <Text style={s.saintTriggerPlaceholder}>{dropdownPlaceholder}</Text>
          )}
        </View>
        <Ionicons
          accessible={false}
          name="chevron-down"
          size={22}
          color={selectedSaint ? COLORS.primaryDeep : COLORS.muted}
        />
      </AnimatedPressable>

      <FormField
        variant="boxed"
        inputRef={nameInputRef}
        label={nameLabel}
        placeholder={namePlaceholder}
        maxLength={150}
        value={nameValue}
        onChangeText={onNameChange}
        containerStyle={s.saintNameField}
      />

      <Stepper
        label={countLabel}
        value={countValue}
        onChangeText={onCountChange}
        onStep={onStepCount}
        decreaseLabel={decreaseLabel}
        increaseLabel={increaseLabel}
        decDisabled={decDisabled}
        incDisabled={incDisabled}
      />

      <SaintDropdownModal
        visible={modalOpen}
        title={dropdownTitle}
        icon={icon}
        searchPlaceholder={namePlaceholder}
        saints={saints}
        selectedId={selectedSaint?.id}
        selectedName={trimmedName}
        saintPhotoSource={saintPhotoSource}
        onSelectSaint={handleSelectSaint}
        onManualEntry={handleManualEntry}
        onClose={closeModal}
      />
    </View>
  );
});

const SanghRadioRow = memo(function SanghRadioRow({ id, name, selected, onSelect }) {
  const handlePress = useCallback(() => {
    hapticSelection();
    onSelect(id);
  }, [onSelect, id]);

  return (
    <AnimatedPressable
      accessibilityRole="radio"
      accessibilityState={selected ? A11Y_CHECKED : A11Y_UNCHECKED}
      accessibilityLabel={name}
      style={s.radio}
      onPress={handlePress}
    >
      <Ionicons name={selected ? 'radio-button-on' : 'radio-button-off'} size={26} color={COLORS.primaryDeep} />
      <Text style={[s.body, s.flex1]}>{name}</Text>
    </AnimatedPressable>
  );
});

const MemberViharRow = memo(function MemberViharRow({ item, onPress, t }) {
  const regText = t('registered_on', { date: item.registeredDate });
  const statusText = item.checkInCount > 0
    ? t('checked_in_on', { dates: item.datesText })
    : t('not_checked_in_words');
  const a11yLabel = `${item.title}. ${regText}. ${statusText}`;

  const handlePress = useCallback(() => {
    onPress(item.viharId);
  }, [onPress, item.viharId]);

  return (
    <AnimatedPressable
      pressScale={0.985}
      accessibilityRole="button"
      accessibilityLabel={a11yLabel}
      onPress={handlePress}
      style={[s.card, s.row]}
    >
      <View style={s.flexCol4}>
        <Text style={s.title}>{item.title}</Text>
        <Text style={s.meta}>
          {regText}{item.isPublisher ? ` · ${t('published_by_member_word')}` : ''}
        </Text>
        <Text style={s.body}>{statusText}</Text>
      </View>
      <Ionicons accessible={false} name="chevron-forward" color={COLORS.primaryDeep} size={26} />
    </AnimatedPressable>
  );
});

function PromoteMemberButton({ member }) {
  const { t } = useI18n();
  const { promoteMember } = useAppActions();
  const [saving, setSaving] = useState(false);

  async function promote() {
    setSaving(true);
    const result = await promoteMember(member.id);
    setSaving(false);
    if (result.ok) {
      hapticSuccess();
      Alert.alert(t('admin_added', { name: member.name }));
    } else {
      hapticError();
      Alert.alert(result.error || t('try_again_btn'));
    }
  }

  function confirm() {
    const identity = [member.name, member.mobile].filter(Boolean).join(' · ');
    Alert.alert(t('make_admin'), t('admin_confirm', { identity }), [
      { text: t('cancel'), style: 'cancel' },
      { text: t('make_admin'), onPress: promote },
    ]);
  }

  return (
    <PrimaryButton icon="shield-checkmark-outline" disabled={saving}
      title={t(saving ? 'please_wait' : 'make_admin')} onPress={confirm} />
  );
}

export function MemberScreen({ userId, goBack, navigate }) {
  const { currentUser } = useAuth();
  const isSuperAdmin = currentUser?.role === ROLES.SUPER_ADMIN;
  const { t, language } = useI18n();
  const { indexes, userById } = useAppData();
  const { memberPhotoSource } = useAppActions();
  const { width } = useWindowDimensions();
  const narrow = width < 340;
  const wide = width >= 600;

  const member = userById ? userById(userId) : mapGet(indexes?.usersById, userId);

  const memberAvatarSource = useMemo(
    () => (member?.avatarVersion && memberPhotoSource ? memberPhotoSource(member.id, member.avatarVersion) : null),
    [member?.id, member?.avatarVersion, memberPhotoSource],
  );

  const joined = useMemo(() => {
    const list = mapGet(indexes?.regsByUser, userId);
    return Array.isArray(list) ? list : EMPTY_LIST;
  }, [indexes, userId]);

  const records = useMemo(() => {
    const list = mapGet(indexes?.attByUser, userId);
    return Array.isArray(list) ? list : EMPTY_LIST;
  }, [indexes, userId]);

  // Single O(A_user) pass to group attendance counts and formatted dates per vihar.
  const { attCountByVihar, attDatesByVihar } = useMemo(() => {
    const countMap = new Map();
    const datesMap = new Map();
    for (let i = 0; i < records.length; i++) {
      const a = records[i];
      const vid = a.viharId;
      countMap.set(vid, (countMap.get(vid) || 0) + 1);
      const formatted = formatDate(a.date, language);
      const prev = datesMap.get(vid);
      datesMap.set(vid, prev ? `${prev}, ${formatted}` : formatted);
    }
    return { attCountByVihar: countMap, attDatesByVihar: datesMap };
  }, [records, language]);

  // O(J) resolution against indexes.viharsById and pre-grouped attendance maps.
  const joinedRows = useMemo(() => {
    const viharsById = indexes?.viharsById;
    const rows = [];
    for (let i = 0; i < joined.length; i++) {
      const r = joined[i];
      const v = mapGet(viharsById, r.viharId);
      if (!v) continue;
      rows.push({
        id: r.id,
        viharId: v.id,
        title: v.title,
        registeredDate: formatDate(r.createdAt, language),
        isPublisher: v.createdBy === userId,
        checkInCount: attCountByVihar.get(r.viharId) || 0,
        datesText: attDatesByVihar.get(r.viharId) || '',
      });
    }
    return rows;
  }, [joined, indexes, userId, language, attCountByVihar, attDatesByVihar]);

  const handleOpenVihar = useCallback(viharId => {
    hapticLight();
    navigate('manage', { viharId });
  }, [navigate]);

  const renderViharRow = useCallback(({ item }) => (
    <MemberViharRow item={item} onPress={handleOpenVihar} t={t} />
  ), [handleOpenVihar, t]);

  const listContentStyle = useMemo(() => ({
    paddingHorizontal: narrow ? 14 : wide ? 28 : 18,
    paddingTop: 18,
    paddingBottom: 36,
  }), [narrow, wide]);

  const listHeader = useMemo(() => {
    if (!member) return null;
    const memberMeta = [
      member.joinedAt ? t('joined_on', { date: formatDate(member.joinedAt, language) }) : null,
      member.lastSignIn ? t('last_signin_on', { date: formatDate(member.lastSignIn, language) }) : t('no_signin_word'),
    ].filter(Boolean).join(' · ');
    return (
      <View style={s.listHeader}>
        <View style={s.card}>
          <View style={s.memberHead}>
            <Avatar name={member.name} size={64} color={COLORS.primaryDeep} photoSource={memberAvatarSource} />
            <View style={s.flexCol4}>
              <Text style={s.heading} accessibilityRole="header">{member.name}</Text>
              <Text style={s.body}>{[member.city, member.state].filter(Boolean).join(', ')}</Text>
              {!!member.mobile && <Text selectable style={s.body}>+91 {member.mobile}</Text>}
            </View>
          </View>
          <View style={s.badgeRow}>
            <RoleBadge role={member.role} />
            <StatusBadge status={member.status} />
          </View>
          <Text style={s.meta}>{memberMeta}</Text>
          {isSuperAdmin && member.status === 'approved' && !canAdmin(member.role) && (
            <PromoteMemberButton member={member} />
          )}
        </View>

        <View style={s.statsRow}>
          <StatCard value={joined.length} label={t('vihars_joined_word')} icon="footsteps-outline" />
          <StatCard value={records.length} label={t('stat_checkins_word')} icon="checkmark-circle-outline" />
        </View>

        <Text style={s.heading} accessibilityRole="header">
          {t('member_vihars_joined_title', { count: joined.length })}
        </Text>
      </View>
    );
  }, [isSuperAdmin, member, memberAvatarSource, joined.length, records.length, t, language]);

  const listEmpty = useMemo(() => (
    <EmptyState
      icon="footsteps-outline"
      title={t('no_registrations_title')}
      body={t('no_registrations_body')}
    />
  ), [t]);

  if (!member) {
    return (
      <Page title={t('member_profile_title')} goBack={goBack}>
        <EmptyState icon="person-outline" title={t('member_not_found_title')} body={t('member_not_found_body')} />
      </Page>
    );
  }

  return (
    <ListPage title={t('member_profile_title')} goBack={goBack} padded={false}>
      <FlashList
        data={joinedRows}
        extraData={language}
        keyExtractor={keyById}
        renderItem={renderViharRow}
        ListHeaderComponent={listHeader}
        ListEmptyComponent={listEmpty}
        ItemSeparatorComponent={ListRowSeparator}
        contentContainerStyle={listContentStyle}
        keyboardShouldPersistTaps="handled"
      />
    </ListPage>
  );
}

const validDate = (d) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) &&
  Number.isFinite(Date.parse(d)) && new Date(d).toISOString().slice(0, 10) === d;

// Picker bridges: the form and server speak YYYY-MM-DD (local calendar day),
// the native picker speaks Date. Build both from local components so the
// chosen day never shifts across a timezone boundary.
const dateValue = (iso) => (validDate(iso) ? new Date(iso + 'T00:00:00') : new Date());
const isoOf = (d) => {
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

const DateField = memo(function DateField({ label, value, onPress }) {
  const { t, language } = useI18n();
  const picked = validDate(value);
  const displayValue = picked ? formatDate(value, language) : t('select_date_word');
  return (
    <View style={s.dateWrap}>
      <Text style={s.dateLabel}>{label}</Text>
      <AnimatedPressable
        accessibilityRole="button"
        accessibilityState={picked ? A11Y_SELECTED : A11Y_UNSELECTED}
        accessibilityLabel={`${label}: ${displayValue}`}
        accessibilityHint={t('opens_date_picker_hint')}
        onPress={onPress}
        style={s.dateButton}
      >
        <Ionicons accessible={false} name="calendar-outline" size={24} color={COLORS.primaryDeep} />
        <Text style={s.dateButtonText}>{displayValue}</Text>
        <Ionicons accessible={false} name="chevron-down" size={22} color={COLORS.muted} />
      </AnimatedPressable>
    </View>
  );
});

const START_SLOTS = [
  { key: 'morning', labelKey: 'slot_morning', icon: 'sunny-outline' },
  { key: 'afternoon', labelKey: 'slot_afternoon', icon: 'partly-sunny-outline' },
  { key: 'evening', labelKey: 'slot_evening', icon: 'moon-outline' },
];
const START_SLOT_MAP = Object.fromEntries(START_SLOTS.map(item => [item.key, item]));

const StartSlotOption = memo(function StartSlotOption({ itemKey, label, icon, active, showSep, onPick }) {
  const handlePress = useCallback(() => {
    Keyboard.dismiss();
    hapticSelection();
    onPick(itemKey);
  }, [onPick, itemKey]);

  return (
    <AnimatedPressable
      accessibilityRole="radio"
      accessibilityState={active ? A11Y_CHECKED : A11Y_UNCHECKED}
      accessibilityLabel={label}
      onPress={handlePress}
      style={[
        s.dropdownItem,
        showSep && s.dropdownItemSep,
        active && s.dropdownItemActive,
      ]}
    >
      <Ionicons accessible={false} name={icon} size={22} color={active ? COLORS.primaryDeep : COLORS.muted} />
      <Text style={[s.dropdownItemText, active && s.dropdownItemTextActive]}>{label}</Text>
      {active && <Ionicons accessible={false} name="checkmark" size={22} color={COLORS.primaryDeep} />}
    </AnimatedPressable>
  );
});

const StartSlotDropdown = memo(function StartSlotDropdown({ value, open, setOpen, onSelect }) {
  const { t } = useI18n();
  const selected = START_SLOT_MAP[value] || null;
  const triggerState = useMemo(() => ({ expanded: open, selected: !!selected }), [open, selected]);

  const handleToggle = useCallback(() => {
    Keyboard.dismiss();
    hapticLight();
    setOpen(!open);
  }, [open, setOpen]);

  const handlePick = useCallback(key => {
    onSelect(key);
    setOpen(false);
  }, [onSelect, setOpen]);

  return (
    <View style={s.dropdownWrap}>
      <Text style={s.dateLabel}>{t('start_slot_label')}</Text>
      <AnimatedPressable
        accessibilityRole="button"
        accessibilityLabel={`${t('start_slot_label')}: ${selected ? t(selected.labelKey) : t('start_slot_placeholder')}`}
        accessibilityState={triggerState}
        onPress={handleToggle}
        style={[s.dateButton, open && s.dropdownTriggerOpen]}
      >
        <Ionicons accessible={false} name={selected ? selected.icon : 'time-outline'} size={24} color={COLORS.primaryDeep} />
        <Text style={[s.dateButtonText, !selected && s.dropdownPlaceholder]}>
          {selected ? t(selected.labelKey) : t('start_slot_placeholder')}
        </Text>
        <Ionicons accessible={false} name={open ? 'chevron-up' : 'chevron-down'} size={22} color={COLORS.muted} />
      </AnimatedPressable>
      {open && (
        <View style={s.dropdownList} accessibilityRole="radiogroup" accessibilityLabel={t('start_slot_label')}>
          {START_SLOTS.map((item, idx) => (
            <StartSlotOption
              key={item.key}
              itemKey={item.key}
              label={t(item.labelKey)}
              icon={item.icon}
              active={item.key === value}
              showSep={idx > 0}
              onPick={handlePick}
            />
          ))}
        </View>
      )}
    </View>
  );
});

let nextRowId = 1;
const makeRow = (fields = {}) => ({
  id: nextRowId++,
  to: '',
  km: '',
  point: null,
  origin: undefined,
  failed: false,
  manual: false,
  editingKm: false,
  estimated: false,
  preserveKm: false,
  autoKm: '',
  autoEstimated: false,
  calcVersion: 0,
  ...fields,
});

const validPoint = p => Array.isArray(p) && p.length === 2 &&
  p.every(Number.isFinite) && Math.abs(p[0]) <= 90 && Math.abs(p[1]) <= 180;

const normalizePoint = p => (validPoint(p)
  ? [Number(p[0].toFixed(6)), Number(p[1].toFixed(6))]
  : null);

const samePoint = (a, b) => {
  if (!validPoint(a) && !validPoint(b)) return true;
  if (!validPoint(a) || !validPoint(b)) return false;
  return a[0].toFixed(6) === b[0].toFixed(6) && a[1].toFixed(6) === b[1].toFixed(6);
};

const samePins = (a, b) => {
  if (!a && !b) return true;
  if (!a || !b) return false;
  return samePoint(a[0], b[0]) && samePoint(a[1], b[1]);
};

const originFor = (rows, startPt, index) => {
  if (index === 0) return validPoint(startPt) ? startPt : null;
  const explicit = rows[index]?.origin;
  if (validPoint(explicit)) return explicit;
  const prev = rows[index - 1]?.point;
  return validPoint(prev) ? prev : null;
};

const pinsForRow = (rows, startPt, index) => {
  const origin = originFor(rows, startPt, index);
  const dest = rows[index]?.point;
  return origin && validPoint(dest) ? [origin, dest] : undefined;
};

function reconcileRow(row, oldPins, newPins, extra = {}) {
  if (samePins(oldPins, newPins)) {
    // Same valid pin pair re-selected: keep existing km so we never deadlock
    // on "Calculating distance…". If a previous attempt failed without km, retry.
    if (newPins && row.failed && !(Number(row.km) > 0)) {
      return { ...row, ...extra, failed: false, calcVersion: (row.calcVersion || 0) + 1 };
    }
    return { ...row, ...extra };
  }
  return {
    ...row,
    ...extra,
    km: '',
    manual: false,
    editingKm: false,
    preserveKm: false,
    failed: false,
    estimated: false,
    autoKm: '',
    autoEstimated: false,
  };
}

const parseCount = raw => {
  const digits = String(raw ?? '').trim();
  return /^\d+$/.test(digits) ? Number(digits) : null;
};

const RouteDayCard = memo(function RouteDayCard({
  row,
  index,
  fromText,
  originPoint,
  biasPoint,
  isMultiDay,
  onChangePlace,
  onAutofillKm,
  onCalcFail,
  onStartEditKm,
  onEditKm,
  onRecalcDay,
  onRemoveDay,
}) {
  const { t } = useI18n();
  const rowId = row.id;

  const pins = useMemo(
    () => (originPoint && validPoint(row.point) ? [originPoint, row.point] : undefined),
    [originPoint, row.point],
  );

  const handlePlaceChange = useCallback((text, point, meta) => {
    onChangePlace(index, text, point, meta);
  }, [onChangePlace, index]);

  const handleDistance = useCallback((km, meta) => {
    onAutofillKm(rowId, km, meta);
  }, [onAutofillKm, rowId]);

  const handleFail = useCallback(() => {
    onCalcFail(rowId);
  }, [onCalcFail, rowId]);

  const handleStartEditKm = useCallback(() => {
    hapticLight();
    onStartEditKm(rowId);
  }, [onStartEditKm, rowId]);

  const handleEditKm = useCallback(text => {
    onEditKm(rowId, text);
  }, [onEditKm, rowId]);

  const handleRecalc = useCallback(() => {
    hapticLight();
    onRecalcDay(rowId);
  }, [onRecalcDay, rowId]);

  const handleRemove = useCallback(() => {
    onRemoveDay(index);
  }, [onRemoveDay, index]);

  const toText = String(row.to || '').trim();
  const fromLabel = fromText || t(index === 0 ? 'starting_city_word' : 'previous_stop_word');
  const toLabel = toText || t('destination_word');
  const hasKm = Number(row.km) > 0;
  const showManualInput = !pins || row.failed || row.editingKm || row.manual;

  return (
    <View style={s.dayBlock}>
      <Text style={s.title}>
        {t('day_heading', { n: index + 1, from: fromLabel, to: toLabel })}
      </Text>
      <PlaceField
        label={t('destination_label')}
        value={row.to}
        point={row.point}
        biasPoint={biasPoint}
        onChange={handlePlaceChange}
      />
      <RoutePreview
        key={row.calcVersion || 0}
        pins={pins}
        from={fromText}
        to={toText}
        dayNumber={index + 1}
        showDirections={false}
        showDistanceCaption={false}
        collapsible={isMultiDay}
        defaultExpanded={!isMultiDay}
        onDistance={handleDistance}
        onFail={handleFail}
      />
      {!showManualInput ? (
        <View style={s.kmBox}>
          <View style={s.kmHeader}>
            <Ionicons accessible={false} name="footsteps-outline" size={24} color={COLORS.primaryDeep} />
            {hasKm ? (
              <View style={s.flexCol2}>
                <Text style={s.kmValue}>{row.km} km</Text>
                <Text style={s.kmNote}>
                  {row.estimated ? t('distance_estimated_note') : t('distance_auto_note')}
                </Text>
              </View>
            ) : (
              <Text style={s.kmText}>{t('distance_waiting')}</Text>
            )}
          </View>
          <View style={s.kmActions}>
            <AnimatedPressable
              accessibilityRole="button"
              accessibilityLabel={t('edit_distance')}
              onPress={handleStartEditKm}
              style={s.kmActionBtn}
            >
              <Ionicons accessible={false} name="create-outline" size={18} color={COLORS.primaryDeep} />
              <Text style={s.kmActionText}>{t('edit_distance')}</Text>
            </AnimatedPressable>
            {hasKm && (row.preserveKm || row.estimated) && (
              <AnimatedPressable
                accessibilityRole="button"
                accessibilityLabel={t('recalc_distance')}
                onPress={handleRecalc}
                style={s.kmActionBtn}
              >
                <Ionicons accessible={false} name="refresh-outline" size={18} color={COLORS.primaryDeep} />
                <Text style={s.kmActionText}>{t('recalc_distance')}</Text>
              </AnimatedPressable>
            )}
          </View>
        </View>
      ) : (
        <>
          {(!pins || row.failed) && (
            <Text style={s.kmHint}>{row.failed ? t('distance_manual_hint') : t('distance_map_needed')}</Text>
          )}
          <Field
            label={t('distance_km_label')}
            keyboardType="decimal-pad"
            value={row.km}
            onChangeText={handleEditKm}
          />
          {!!pins && (
            <View style={s.kmActions}>
              <AnimatedPressable
                accessibilityRole="button"
                accessibilityLabel={t('recalc_distance')}
                onPress={handleRecalc}
                style={s.kmActionBtn}
              >
                <Ionicons accessible={false} name="refresh-outline" size={18} color={COLORS.primaryDeep} />
                <Text style={s.kmActionText}>{t('recalc_distance')}</Text>
              </AnimatedPressable>
            </View>
          )}
        </>
      )}
      {(pins || (fromText && toText)) && (
        <GoogleMapsButton
          pins={pins}
          from={fromText}
          to={toText}
          dayNumber={index + 1}
          label={t('verify_in_google_maps')}
          compact
        />
      )}
      {isMultiDay && (
        <SecondaryButton
          title={t('remove_day_btn', { n: index + 1 })}
          danger
          small
          onPress={handleRemove}
        />
      )}
    </View>
  );
});

export function PublishScreen({ active, goBack, onPublished, initial }) {
  const { t, tp, language } = useI18n();
  const { state, indexes, sanghById } = useAppData();
  const { createVihar, editVihar, saintPhotoSource } = useAppActions();
  const { width } = useWindowDimensions();
  const narrow = width < 340;
  const wide = width >= 600;

  const sanghs = indexes?.approvedSanghs ?? state?.sanghs ?? EMPTY_LIST;
  const approvedSadhuSaints = indexes?.approvedSadhuSaints ?? EMPTY_LIST;
  const approvedSadhviSaints = indexes?.approvedSadhviSaints ?? EMPTY_LIST;

  const firstStop = initial?.routeSegments?.[0];
  const [form, setForm] = useState(() => (initial ? {
    title: initial.title,
    sadhuName: initial.sadhuName || '',
    sadhuCount: initial.sadhuCount != null ? String(initial.sadhuCount) : '',
    sadhviName: initial.sadhviName || '',
    sadhviCount: initial.sadhviCount != null ? String(initial.sadhviCount) : '',
    startCity: initial.startCity,
    startPlace: firstStop?.pins || firstStop?.from !== initial.startCity ? firstStop?.from || '' : '',
    startDate: initial.startDate,
    endDate: initial.endDate,
    startSlot: initial.startSlot || '',
    sanghId: initial.sanghId,
    schedule: initial.schedule || '',
    routeNote: initial.routeNote || '',
  } : {
    title: '',
    sadhuName: '',
    sadhuCount: '',
    sadhviName: '',
    sadhviCount: '',
    startCity: '',
    startPlace: '',
    startDate: todayISO(),
    endDate: todayISO(),
    startSlot: '',
    sanghId: sanghs[0]?.id,
    schedule: '',
    routeNote: '',
  }));
  const [route, setRoute] = useState(() => (initial?.routeSegments?.length
    ? initial.routeSegments.map(r => makeRow({
      to: r.to || '',
      km: r.km != null ? String(r.km) : '',
      point: normalizePoint(r.pins?.[1]),
      origin: normalizePoint(r.pins?.[0]) ?? undefined,
      preserveKm: true,
    }))
    : [makeRow()]));
  const [errors, setErrors] = useState(EMPTY_LIST);
  const [busy, setBusy] = useState(false);
  const [pickerFor, setPickerFor] = useState(null); // 'startDate' | 'endDate' | null
  const [slotOpen, setSlotOpen] = useState(false);

  const [step, setStep] = useState(1);
  const [startPoint, setStartPoint] = useState(() => normalizePoint(initial?.routeSegments?.[0]?.pins?.[0]));
  const startPointRef = useRef(startPoint);
  startPointRef.current = startPoint;
  const scrollRef = useRef(null);
  const prevStepRef = useRef(step);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  useEffect(() => {
    if (prevStepRef.current !== step) {
      prevStepRef.current = step;
      scrollRef.current?.scrollTo?.({ y: 0, animated: true });
    }
  }, [step]);

  useEffect(() => {
    if (!form.sanghId && sanghs.length > 0) {
      setForm(f => (f.sanghId ? f : { ...f, sanghId: sanghs[0].id }));
    }
  }, [form.sanghId, sanghs]);

  const clearErrors = useCallback(() => {
    setErrors(prev => (prev.length ? EMPTY_LIST : prev));
  }, []);

  const changePlace = useCallback((index, text, point, meta) => {
    clearErrors();
    if (meta?.textOnly) {
      if (index === -1) setForm(f => ({ ...f, startPlace: text }));
      else setRoute(rows => rows.map((row, i) => (i === index ? { ...row, to: text } : row)));
      return;
    }
    const nextPoint = normalizePoint(point);
    if (index === -1) {
      const prevStart = startPointRef.current;
      startPointRef.current = nextPoint;
      setStartPoint(nextPoint);
      setForm(f => ({ ...f, startPlace: text }));
      setRoute(rows => rows.map((row, i) => {
        if (i !== 0) return row;
        const oldPins = pinsForRow(rows, prevStart, 0);
        const newPins = nextPoint && validPoint(row.point) ? [nextPoint, row.point] : undefined;
        return reconcileRow(row, oldPins, newPins, { origin: undefined });
      }));
      return;
    }
    setRoute(rows => {
      const startPt = startPointRef.current;
      return rows.map((row, i) => {
        if (i === index) {
          const oldPins = pinsForRow(rows, startPt, index);
          const origin = originFor(rows, startPt, index);
          const newPins = origin && nextPoint ? [origin, nextPoint] : undefined;
          return reconcileRow(row, oldPins, newPins, { to: text, point: nextPoint });
        }
        if (i === index + 1) {
          const oldPins = pinsForRow(rows, startPt, index + 1);
          const newPins = nextPoint && validPoint(row.point) ? [nextPoint, row.point] : undefined;
          return reconcileRow(row, oldPins, newPins, { origin: undefined });
        }
        return row;
      });
    });
  }, [clearErrors]);

  const onStartPlaceChange = useCallback(
    (text, point, meta) => changePlace(-1, text, point, meta),
    [changePlace],
  );

  // Distance is auto-filled from the walking route unless the admin manually
  // overrides it or we are preserving an existing saved distance during Edit.
  const autofillKm = useCallback((rowId, km, meta) => {
    const num = Number(km);
    if (!Number.isFinite(num) || num <= 0) return;
    const clamped = Math.max(0.01, Math.min(10000, num));
    const formatted = clamped === num && typeof km === 'string' && km.trim()
      ? km.trim()
      : clamped.toFixed(2);
    const isEstimated = !!meta?.estimated;
    setRoute(rows => {
      const idx = rows.findIndex(r => r.id === rowId);
      if (idx < 0 || !pinsForRow(rows, startPointRef.current, idx)) return rows;
      return rows.map(row => {
        if (row.id !== rowId) return row;
        const next = { ...row, autoKm: formatted, autoEstimated: isEstimated, failed: false };
        if (!row.manual && !row.preserveKm && !row.editingKm) {
          next.km = formatted;
          next.estimated = isEstimated;
        }
        return next;
      });
    });
  }, []);

  const markCalcFailed = useCallback(rowId => {
    setRoute(rows => {
      const idx = rows.findIndex(r => r.id === rowId);
      if (idx < 0 || !pinsForRow(rows, startPointRef.current, idx)) return rows;
      return rows.map(row => (row.id === rowId ? {
        ...row,
        failed: true,
        autoKm: '',
        autoEstimated: false,
        km: (row.manual || row.preserveKm) ? row.km : '',
      } : row));
    });
  }, []);

  const startEditKm = useCallback(rowId => {
    clearErrors();
    setRoute(rows => rows.map(row => (row.id === rowId ? { ...row, editingKm: true } : row)));
  }, [clearErrors]);

  const editKmValue = useCallback((rowId, text) => {
    clearErrors();
    setRoute(rows => rows.map(row => (row.id === rowId
      ? { ...row, km: text, manual: true, estimated: false, preserveKm: false }
      : row)));
  }, [clearErrors]);

  const recalcDay = useCallback(rowId => {
    clearErrors();
    setRoute(rows => rows.map(row => {
      if (row.id !== rowId) return row;
      if (row.autoKm && !row.failed && !row.autoEstimated) {
        return {
          ...row,
          km: row.autoKm,
          estimated: false,
          manual: false,
          editingKm: false,
          preserveKm: false,
          failed: false,
        };
      }
      return {
        ...row,
        km: '',
        estimated: false,
        manual: false,
        editingKm: false,
        preserveKm: false,
        failed: false,
        autoKm: '',
        autoEstimated: false,
        calcVersion: (row.calcVersion || 0) + 1,
      };
    }));
  }, [clearErrors]);

  const addDay = useCallback(() => {
    clearErrors();
    setRoute(rows => (rows.length >= 100 ? rows : [...rows, makeRow()]));
  }, [clearErrors]);

  const removeDay = useCallback(index => {
    clearErrors();
    setRoute(rows => {
      if (rows.length <= 1) return rows;
      const next = rows.filter((_, j) => j !== index);
      // Only the single newly bridged segment (j === index) changed its previous stop.
      return next.map((row, j) => (j === index ? {
        ...row,
        origin: undefined,
        km: '',
        manual: false,
        editingKm: false,
        preserveKm: false,
        failed: false,
        estimated: false,
        autoKm: '',
        autoEstimated: false,
        calcVersion: (row.calcVersion || 0) + 1,
      } : row));
    });
  }, [clearErrors]);

  const changeStep = useCallback(value => {
    Keyboard.dismiss();
    clearErrors();
    setPickerFor(null);
    setSlotOpen(false);
    setStep(value);
  }, [clearErrors]);

  // PageHeader's Back button already fires hapticLight; hardware BackHandler
  // fires hapticLight explicitly so neither path double-vibrates.
  const backFromHeader = useCallback(() => {
    if (busy) return;
    if (step > 1) changeStep(step - 1);
    else goBack();
  }, [step, busy, goBack, changeStep]);

  const backFromHardware = useCallback(() => {
    if (busy) return;
    hapticLight();
    if (step > 1) changeStep(step - 1);
    else goBack();
  }, [step, busy, goBack, changeStep]);

  useEffect(() => {
    if (!active) { setPickerFor(null); setSlotOpen(false); return; }
    const listener = BackHandler.addEventListener('hardwareBackPress', () => { backFromHardware(); return true; });
    return () => listener.remove();
  }, [active, backFromHardware]);

  const dismissPicker = useCallback(() => setPickerFor(null), []);

  const onPickerChange = useCallback((event, selectedDate) => {
    if (selectedDate && pickerFor) {
      const picked = isoOf(selectedDate);
      setForm(f => {
        const next = { ...f, [pickerFor]: picked };
        // Keep the range sane at the source: moving one end past the other
        // pulls the other end along instead of failing validation later.
        if (pickerFor === 'startDate' && next.endDate < picked) next.endDate = picked;
        if (pickerFor === 'endDate' && picked < next.startDate) next.startDate = picked;
        return next;
      });
      clearErrors();
    }
    // Android shows a self-dismissing dialog; iOS shows a spinner that
    // stays until Done is tapped.
    if (Platform.OS !== 'ios') setPickerFor(null);
  }, [pickerFor, clearErrors]);

  const onTitleChange = useCallback(value => {
    setForm(f => ({ ...f, title: value }));
    clearErrors();
  }, [clearErrors]);

  const onScheduleChange = useCallback(value => {
    setForm(f => ({ ...f, schedule: value }));
    clearErrors();
  }, [clearErrors]);

  const onRouteNoteChange = useCallback(value => {
    setForm(f => ({ ...f, routeNote: value }));
    clearErrors();
  }, [clearErrors]);

  const onSadhuNameChange = useCallback(value => {
    setForm(f => ({
      ...f,
      sadhuName: value,
      sadhuCount: value.trim() && !String(f.sadhuCount ?? '').trim() ? '1' : f.sadhuCount,
    }));
    clearErrors();
  }, [clearErrors]);

  const onSadhuQuickPick = useCallback(name => {
    setForm(f => ({
      ...f,
      sadhuName: name,
      sadhuCount: !String(f.sadhuCount ?? '').trim() ? '1' : f.sadhuCount,
    }));
    clearErrors();
  }, [clearErrors]);

  const onSadhuCountChange = useCallback(text => {
    const digits = String(text || '').replace(/[^0-9]/g, '').slice(0, 3);
    setForm(f => ({ ...f, sadhuCount: digits }));
    clearErrors();
  }, [clearErrors]);

  const onSadhuStepCount = useCallback(delta => {
    setForm(f => {
      const raw = String(f.sadhuCount ?? '').trim();
      const cur = /^\d+$/.test(raw) ? Number(raw) : 0;
      const next = Math.min(500, cur + delta);
      return { ...f, sadhuCount: next <= 0 ? '' : String(next) };
    });
    clearErrors();
  }, [clearErrors]);

  const onSadhviNameChange = useCallback(value => {
    setForm(f => ({
      ...f,
      sadhviName: value,
      sadhviCount: value.trim() && !String(f.sadhviCount ?? '').trim() ? '1' : f.sadhviCount,
    }));
    clearErrors();
  }, [clearErrors]);

  const onSadhviQuickPick = useCallback(name => {
    setForm(f => ({
      ...f,
      sadhviName: name,
      sadhviCount: !String(f.sadhviCount ?? '').trim() ? '1' : f.sadhviCount,
    }));
    clearErrors();
  }, [clearErrors]);

  const onSadhviCountChange = useCallback(text => {
    const digits = String(text || '').replace(/[^0-9]/g, '').slice(0, 3);
    setForm(f => ({ ...f, sadhviCount: digits }));
    clearErrors();
  }, [clearErrors]);

  const onSadhviStepCount = useCallback(delta => {
    setForm(f => {
      const raw = String(f.sadhviCount ?? '').trim();
      const cur = /^\d+$/.test(raw) ? Number(raw) : 0;
      const next = Math.min(500, cur + delta);
      return { ...f, sadhviCount: next <= 0 ? '' : String(next) };
    });
    clearErrors();
  }, [clearErrors]);

  const onSelectSangh = useCallback(id => {
    setForm(f => (f.sanghId === id ? f : { ...f, sanghId: id }));
    clearErrors();
  }, [clearErrors]);

  const openStartDatePicker = useCallback(() => {
    hapticLight();
    setSlotOpen(false);
    setPickerFor('startDate');
  }, []);

  const openEndDatePicker = useCallback(() => {
    hapticLight();
    setSlotOpen(false);
    setPickerFor('endDate');
  }, []);

  const handleSlotOpenChange = useCallback(next => {
    if (next) setPickerFor(null);
    setSlotOpen(next);
  }, []);

  const handleSelectSlot = useCallback(key => {
    setForm(f => ({ ...f, startSlot: key }));
    clearErrors();
  }, [clearErrors]);

  const parsedSadhuCount = parseCount(form.sadhuCount);
  const sadhuDecDisabled = parsedSadhuCount == null || parsedSadhuCount <= 0;
  const sadhuIncDisabled = parsedSadhuCount != null && parsedSadhuCount >= 500;
  const parsedSadhviCount = parseCount(form.sadhviCount);
  const sadhviDecDisabled = parsedSadhviCount == null || parsedSadhviCount <= 0;
  const sadhviIncDisabled = parsedSadhviCount != null && parsedSadhviCount >= 500;

  const sangh = useMemo(
    () => (form.sanghId ? (mapGet(indexes?.sanghsById, form.sanghId) ?? sanghById?.(form.sanghId) ?? null) : null),
    [indexes, sanghById, form.sanghId],
  );

  function validate(through = 4) {
    const errs = [];
    if (!form.title.trim() || form.title.length > 150) errs.push(t('val_vihar_name'));
    const trimmedSadhuName = form.sadhuName.trim();
    const rawSadhuCount = String(form.sadhuCount ?? '').trim();
    const trimmedSadhviName = form.sadhviName.trim();
    const rawSadhviCount = String(form.sadhviCount ?? '').trim();
    const sadhuStarted = Boolean(trimmedSadhuName || rawSadhuCount);
    const sadhviStarted = Boolean(trimmedSadhviName || rawSadhviCount);

    if (!initial && !sadhuStarted && !sadhviStarted) {
      errs.push(t('val_sadhu_or_sadhvi'));
    }
    if (sadhuStarted || form.sadhuName.length > 150) {
      if (form.sadhuName.length > 150 || (!initial && !trimmedSadhuName)) {
        errs.push(t('val_sadhu_name'));
      }
      const sadhuCountOk = /^\d+$/.test(rawSadhuCount) && Number(rawSadhuCount) >= 1 && Number(rawSadhuCount) <= 500;
      if (!sadhuCountOk) {
        errs.push(t('val_sadhu_count'));
      }
    }
    if (sadhviStarted || form.sadhviName.length > 150) {
      if (form.sadhviName.length > 150 || (!initial && !trimmedSadhviName)) {
        errs.push(t('val_sadhvi_name'));
      }
      const sadhviCountOk = /^\d+$/.test(rawSadhviCount) && Number(rawSadhviCount) >= 1 && Number(rawSadhviCount) <= 500;
      if (!sadhviCountOk) {
        errs.push(t('val_sadhvi_count'));
      }
    }
    const sanghValid = Boolean(sangh && (!sangh.status || sangh.status === 'approved'));
    if (!sanghValid) errs.push(t('val_sangh'));
    if (through === 1) return errs;
    const datesOk = validDate(form.startDate) && validDate(form.endDate);
    if (!datesOk) errs.push(t('val_dates'));
    else if (form.endDate < form.startDate) errs.push(t('val_end_before_start'));
    else if (!initial && form.endDate < todayISO()) errs.push(t('val_end_past'));
    const hasStartSlot = ['morning', 'afternoon', 'evening'].includes(form.startSlot);
    if (!hasStartSlot && (!initial || !form.schedule.trim())) errs.push(t('val_start_slot'));
    if (form.schedule.length > 1500) errs.push(t('val_schedule'));
    if (through === 2) return errs;
    if (!form.startCity.trim() || form.startCity.length > 100) errs.push(t('val_start_city'));
    let distancePending = false;
    for (let i = 0; i < route.length; i++) {
      const r = route[i];
      const dest = String(r.to || '');
      if (!dest.trim() || dest.length > 100) errs.push(t('val_destination_day', { n: i + 1 }));
      const rawKm = String(r.km ?? '').trim();
      const numKm = rawKm ? Number(rawKm) : NaN;
      const kmValid = Number.isFinite(numKm) && numKm >= 0.01 && numKm <= 10000;
      const pins = pinsForRow(route, startPoint, i);
      if (pins && !rawKm && !r.failed && !r.editingKm && !r.manual) {
        distancePending = true;
      } else if (!kmValid) {
        errs.push(t('val_km_day', { n: i + 1 }));
      }
    }
    if (distancePending) errs.push(t('val_distance_pending'));
    const maxDays = datesOk && form.endDate >= form.startDate
      ? Math.min(100, Math.round((Date.parse(form.endDate) - Date.parse(form.startDate)) / 86400000) + 1)
      : 100;
    if (route.length > maxDays) errs.push(t('val_route_days'));
    return errs;
  }

  async function publish() {
    if (busy) return;
    const errs = validate();
    if (errs.length) {
      hapticError();
      setErrors(errs);
      return;
    }
    clearErrors();
    setBusy(true);
    const rawSadhuCount = String(form.sadhuCount ?? '').trim();
    const rawSadhviCount = String(form.sadhviCount ?? '').trim();
    const data = {
      ...form,
      sadhuName: form.sadhuName.trim(),
      sadhuCount: rawSadhuCount ? Number(rawSadhuCount) : null,
      sadhviName: form.sadhviName.trim(),
      sadhviCount: rawSadhviCount ? Number(rawSadhviCount) : null,
      startSlot: form.startSlot,
      schedule: form.schedule.trim(),
      routeSegments: route.map(({ to, km }, i) => ({
        to: String(to || '').trim(),
        km: Number(Number(String(km).trim()).toFixed(2)),
        pins: pinsForRow(route, startPoint, i),
      })),
    };
    const result = initial ? await editVihar({ ...data, viharId: initial.id }) : await createVihar(data);
    if (!mountedRef.current) return;
    setBusy(false);
    if (result.ok) {
      hapticSuccess();
      onPublished(result.id, { justPublished: !initial });
    } else {
      hapticError();
      setErrors([result.error || t('val_publish_failed')]);
    }
  }

  const totalKm = useMemo(() => Number(route.reduce((sum, r) => {
    const n = Number(r.km);
    return sum + (Number.isFinite(n) && n > 0 ? n : 0);
  }, 0).toFixed(2)), [route]);

  const startLabel = String(form.startPlace.trim() || form.startCity || '').trim();
  const isMultiDay = route.length > 1;

  const review = useMemo(() => {
    if (step !== 4) return null;
    let destination = startLabel;
    for (let i = route.length - 1; i >= 0; i--) {
      const to = String(route[i].to || '').trim();
      if (to) {
        destination = to;
        break;
      }
    }
    const routeSummary = tp('route_summary', route.length, {
      start: startLabel || '—',
      dest: destination || '—',
      km: totalKm,
    });
    const reviewSadhuName = form.sadhuName.trim();
    const reviewSadhuCount = parsedSadhuCount != null && parsedSadhuCount >= 1 && parsedSadhuCount <= 500 ? parsedSadhuCount : 0;
    const sadhuSummary = [
      reviewSadhuName,
      reviewSadhuCount ? tp('sadhu_count_value', reviewSadhuCount) : '',
    ].filter(Boolean).join(' · ');
    const reviewSadhviName = form.sadhviName.trim();
    const reviewSadhviCount = parsedSadhviCount != null && parsedSadhviCount >= 1 && parsedSadhviCount <= 500 ? parsedSadhviCount : 0;
    const sadhviSummary = [
      reviewSadhviName,
      reviewSadhviCount ? tp('sadhvi_count_value', reviewSadhviCount) : '',
    ].filter(Boolean).join(' · ');
    const reviewSlot = START_SLOT_MAP[form.startSlot] || null;
    const assembly = [
      reviewSlot ? t(reviewSlot.labelKey) : '',
      form.schedule.trim(),
    ].filter(Boolean).join(' · ');
    const dates = validDate(form.startDate) && validDate(form.endDate)
      ? `${formatDate(form.startDate, language)} – ${formatDate(form.endDate, language)}`
      : t('add_valid_dates');
    return {
      viharSummary: form.title.trim() ? `${form.title.trim()} · ${routeSummary}` : t('not_named_yet'),
      sadhuSummary,
      sadhviSummary,
      assembly: assembly || t('not_added_yet'),
      dates,
    };
  }, [
    step, route, startLabel, totalKm, form.title, form.sadhuName, form.sadhviName,
    form.startSlot, form.schedule, form.startDate, form.endDate,
    parsedSadhuCount, parsedSadhviCount, t, tp, language,
  ]);

  const progressValue = useMemo(() => ({ min: 0, now: step, max: 4 }), [step]);
  const pickerDateVal = useMemo(
    () => (pickerFor ? dateValue(form[pickerFor]) : undefined),
    [pickerFor, form.startDate, form.endDate],
  );
  const pickerMinDate = useMemo(
    () => (pickerFor === 'endDate' ? dateValue(form.startDate) : undefined),
    [pickerFor, form.startDate],
  );

  const pageContentStyle = useMemo(() => ([
    s.pageContent,
    { paddingHorizontal: narrow ? 14 : wide ? 28 : 18, gap: wide ? 22 : 18 },
  ]), [narrow, wide]);

  return (
    <Page scroll={false} padded={false} title={t(initial ? 'edit_vihar' : 'add_vihar_title')} goBack={backFromHeader}>
      <ScrollView
        ref={scrollRef}
        style={s.flex1}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        contentContainerStyle={pageContentStyle}
      >
      <View accessibilityRole="progressbar" accessibilityValue={progressValue} style={s.progressBar}>
        {STEPS.map(n => (
          <View key={n} style={[s.progressSeg, n <= step ? s.progressSegActive : s.progressSegIdle]} />
        ))}
      </View>

      {step === 1 && (
        <Section step="1" title={t('step_vihar_details')}>
          <Field label={t('vihar_name_label')} maxLength={150} value={form.title} onChangeText={onTitleChange} />
          <SaintSectionCard
            icon="person-outline"
            title={t('sadhu_section_title')}
            dropdownTitle={t('saint_dropdown_title_sadhu')}
            dropdownPlaceholder={t('saint_dropdown_placeholder_sadhu')}
            nameLabel={t('sadhu_name_label')}
            namePlaceholder={t('sadhu_name_placeholder')}
            nameValue={form.sadhuName}
            onNameChange={onSadhuNameChange}
            saints={approvedSadhuSaints}
            saintPhotoSource={saintPhotoSource}
            onQuickPick={onSadhuQuickPick}
            active={active}
            countLabel={t('sadhu_count_label')}
            countValue={form.sadhuCount}
            onCountChange={onSadhuCountChange}
            onStepCount={onSadhuStepCount}
            decreaseLabel={t('decrease_sadhu_count')}
            increaseLabel={t('increase_sadhu_count')}
            decDisabled={sadhuDecDisabled}
            incDisabled={sadhuIncDisabled}
          />
          <SaintSectionCard
            icon="flower-outline"
            title={t('sadhvi_section_title')}
            dropdownTitle={t('saint_dropdown_title_sadhvi')}
            dropdownPlaceholder={t('saint_dropdown_placeholder_sadhvi')}
            nameLabel={t('sadhvi_name_label')}
            namePlaceholder={t('sadhvi_name_placeholder')}
            nameValue={form.sadhviName}
            onNameChange={onSadhviNameChange}
            saints={approvedSadhviSaints}
            saintPhotoSource={saintPhotoSource}
            onQuickPick={onSadhviQuickPick}
            active={active}
            countLabel={t('sadhvi_count_label')}
            countValue={form.sadhviCount}
            onCountChange={onSadhviCountChange}
            onStepCount={onSadhviStepCount}
            decreaseLabel={t('decrease_sadhvi_count')}
            increaseLabel={t('increase_sadhvi_count')}
            decDisabled={sadhviDecDisabled}
            incDisabled={sadhviIncDisabled}
          />
          <Text style={s.title}>{t('organising_sangh_word')}</Text>
          {sanghs.map(sg => (
            <SanghRadioRow
              key={sg.id}
              id={sg.id}
              name={sg.name}
              selected={sg.id === form.sanghId}
              onSelect={onSelectSangh}
            />
          ))}
        </Section>
      )}

      {step === 2 && (
        <Section step="2" title={t('step_dates_assembly')}>
          <DateField label={t('start_date_word')} value={form.startDate} onPress={openStartDatePicker} />
          <DateField label={t('end_date_word')} value={form.endDate} onPress={openEndDatePicker} />
          {!!pickerFor && (
            <View style={s.pickerBox}>
              <Text style={s.pickerTitle}>{pickerFor === 'startDate' ? t('start_date_word') : t('end_date_word')}</Text>
              <DateTimePicker
                value={pickerDateVal}
                mode="date"
                display={Platform.OS === 'ios' ? 'spinner' : 'default'}
                minimumDate={pickerMinDate}
                onValueChange={onPickerChange}
                onDismiss={dismissPicker}
              />
              {Platform.OS === 'ios' && (
                <PrimaryButton title={t('done_btn')} onPress={dismissPicker} />
              )}
            </View>
          )}
          <StartSlotDropdown
            value={form.startSlot}
            open={slotOpen}
            setOpen={handleSlotOpenChange}
            onSelect={handleSelectSlot}
          />
          <Field
            label={t('meeting_optional_label')}
            placeholder={t('meeting_optional_placeholder')}
            multiline
            maxLength={1500}
            value={form.schedule}
            onChangeText={onScheduleChange}
          />
        </Section>
      )}

      {step === 3 && (
        <Section step="3" title={t('step_route_by_day')}>
          <Text style={s.meta}>{t('place_hint')} · {t('map_privacy')}</Text>
          <Field
            label={t('starting_city_word')}
            value={form.startCity}
            maxLength={100}
            onChangeText={startCity => {
              clearErrors();
              setForm(f => ({ ...f, startCity }));
            }}
          />
          <Text style={s.meta}>{t('city_rule')}</Text>
          <PlaceField
            label={t('start_place')}
            value={form.startPlace}
            point={startPoint}
            onChange={onStartPlaceChange}
          />
          {route.map((r, i) => {
            const originPt = originFor(route, startPoint, i);
            const fromText = i === 0 ? startLabel : String(route[i - 1].to || '').trim();
            const biasPt = i === 0 ? startPoint : route[i - 1].point;
            return (
              <RouteDayCard
                key={r.id}
                row={r}
                index={i}
                fromText={fromText}
                originPoint={originPt}
                biasPoint={biasPt}
                isMultiDay={isMultiDay}
                onChangePlace={changePlace}
                onAutofillKm={autofillKm}
                onCalcFail={markCalcFailed}
                onStartEditKm={startEditKm}
                onEditKm={editKmValue}
                onRecalcDay={recalcDay}
                onRemoveDay={removeDay}
              />
            );
          })}
          {route.length < 100 && (
            <SecondaryButton title={t('add_day_btn')} icon="add-outline" onPress={addDay} />
          )}
          {totalKm > 0 && <Text style={s.totalRow}>{t('distance_total', { km: totalKm })}</Text>}
          <Field
            label={t('route_notes_label')}
            multiline
            maxLength={1500}
            value={form.routeNote}
            onChangeText={onRouteNoteChange}
          />
        </Section>
      )}

      {step === 4 && review && (
        <Section step="4" title={t(initial ? 'save_changes' : 'step_review_publish')}>
          <ReviewRow icon="location-outline" label={t('starting_city_word')} value={form.startCity.trim()} />
          <ReviewRow icon="footsteps-outline" label={t('review_vihar_word')} value={review.viharSummary} />
          {!!review.sadhuSummary && (
            <ReviewRow icon="person-outline" label={t('sadhu_section_title')} value={review.sadhuSummary} />
          )}
          {!!review.sadhviSummary && (
            <ReviewRow icon="flower-outline" label={t('sadhvi_section_title')} value={review.sadhviSummary} />
          )}
          <ReviewRow icon="people-outline" label={t('organising_sangh_word')} value={sangh?.name || t('not_chosen_yet')} />
          <ReviewRow icon="calendar-outline" label={t('dates_word')} value={review.dates} />
          <ReviewRow icon="time-outline" label={t('assembly_schedule_title')} value={review.assembly} />
          {!initial && (
            <ReviewRow icon="person-add-outline" label={t('participants_word')} value={t('participants_review_body')} />
          )}
        </Section>
      )}

      {!!errors.length && (
        <NoticeBanner tone="error" style={s.errorBox}>
          {errors.map((e, i) => (
            <Text key={i} accessibilityRole={i === 0 ? 'alert' : undefined} style={s.error}>• {e}</Text>
          ))}
        </NoticeBanner>
      )}

      {step < 4 ? (
        <PrimaryButton
          title={t('continue_step')}
          haptic="none"
          onPress={() => {
            const issues = validate(step);
            if (issues.length) {
              hapticError();
              setErrors(issues);
            } else {
              hapticLight();
              changeStep(step + 1);
            }
          }}
        />
      ) : (
        <PrimaryButton
          title={busy ? t('please_wait') : t(initial ? 'save_changes' : 'publish_vihar_btn')}
          disabled={busy}
          loading={busy}
          haptic="none"
          onPress={publish}
        />
      )}
      </ScrollView>
    </Page>
  );
}

const s = StyleSheet.create({
  flex1: { flex: 1 },
  flexCol0: { flex: 1, minWidth: 0 },
  flexCol2: { flex: 1, minWidth: 0, gap: 2 },
  flexCol4: { flex: 1, minWidth: 0, gap: 4 },
  pageContent: { width: '100%', paddingVertical: 18, paddingBottom: 36 },
  listHeader: { gap: 18, marginBottom: 18 },
  listSeparator: { height: 18 },
  progressBar: { flexDirection: 'row', gap: 6 },
  progressSeg: { flex: 1, height: 4, borderRadius: 2 },
  progressSegActive: { backgroundColor: COLORS.primaryDeep },
  progressSegIdle: { backgroundColor: COLORS.border },
  card: { padding: 18, borderRadius: 12, backgroundColor: COLORS.card, borderWidth: 1, borderColor: COLORS.border, gap: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  heading: { fontFamily: FONTS.display, fontSize: 23, lineHeight: 29, color: COLORS.ink },
  title: { fontFamily: FONTS.bold, fontSize: 20, lineHeight: 26, color: COLORS.ink, flexShrink: 1 },
  body: { fontFamily: FONTS.regular, fontSize: 18, lineHeight: 26, color: COLORS.muted },
  meta: { fontFamily: FONTS.regular, fontSize: 16, lineHeight: 22, color: COLORS.muted },
  statsRow: { flexDirection: 'row', gap: 8 },
  memberHead: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  badgeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  sectionHead: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 4 },
  stepDot: { width: 36, height: 36, borderRadius: 999, backgroundColor: COLORS.primaryDeep, alignItems: 'center', justifyContent: 'center' },
  stepText: { fontFamily: FONTS.bold, fontSize: 17, color: '#FFFFFF' },
  radio: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 56 },
  dateWrap: { marginBottom: 20 },
  dateLabel: { fontFamily: FONTS.bold, fontSize: 18, lineHeight: 24, color: COLORS.ink, marginBottom: 8 },
  dateButton: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 56, paddingHorizontal: 16, paddingVertical: 14, backgroundColor: COLORS.card, borderWidth: 1.5, borderColor: '#c7c7c7', borderRadius: 8 },
  dateButtonText: { flex: 1, minWidth: 0, fontFamily: FONTS.regular, fontSize: 18, lineHeight: 24, color: COLORS.ink },
  saintPanel: { padding: 14, borderRadius: 12, backgroundColor: COLORS.creamLight, borderWidth: 1, borderColor: COLORS.border, gap: 12, marginBottom: 14 },
  saintPanelHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  saintPanelIcon: { width: 36, height: 36, borderRadius: 18, backgroundColor: COLORS.cream, borderWidth: 1, borderColor: COLORS.border, alignItems: 'center', justifyContent: 'center' },
  saintPanelTitle: { fontFamily: FONTS.display, fontSize: 20, lineHeight: 26, color: COLORS.ink, flexShrink: 1 },
  saintDropdownTrigger: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 60,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: COLORS.card,
    borderWidth: 1.5,
    borderColor: '#c7c7c7',
  },
  saintDropdownTriggerSelected: {
    borderColor: COLORS.primaryDeep,
    backgroundColor: COLORS.card,
  },
  saintTriggerIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: COLORS.cream,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saintTriggerName: { fontFamily: FONTS.bold, fontSize: 17, lineHeight: 22, color: COLORS.ink },
  saintTriggerSub: { fontFamily: FONTS.regular, fontSize: 14, lineHeight: 19, color: COLORS.muted },
  saintTriggerPlaceholder: { fontFamily: FONTS.medium, fontSize: 16, lineHeight: 22, color: COLORS.muted },
  saintNameField: { marginBottom: 4 },
  modalRoot: { flex: 1, justifyContent: 'flex-end' },
  modalBackdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(26, 18, 13, 0.52)' },
  modalSheet: {
    backgroundColor: COLORS.creamLight,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderTopWidth: 1,
    borderColor: COLORS.border,
    overflow: 'hidden',
  },
  modalHandle: {
    alignSelf: 'center',
    width: 42,
    height: 4,
    borderRadius: 2,
    backgroundColor: COLORS.border,
    marginTop: 10,
    marginBottom: 6,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  modalTitle: { flex: 1, minWidth: 0, fontFamily: FONTS.display, fontSize: 21, lineHeight: 27, color: COLORS.ink },
  modalCloseBtn: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  modalSearchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginHorizontal: 18,
    marginTop: 12,
    marginBottom: 8,
    paddingHorizontal: 14,
    minHeight: 50,
    borderRadius: 10,
    backgroundColor: COLORS.card,
    borderWidth: 1.5,
    borderColor: '#c7c7c7',
  },
  modalSearchInput: {
    flex: 1,
    minHeight: 48,
    fontFamily: FONTS.regular,
    fontSize: 17,
    lineHeight: 22,
    color: COLORS.ink,
    paddingVertical: 8,
  },
  modalSearchClear: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  modalList: { flexGrow: 0, flexShrink: 1 },
  modalListContent: { paddingHorizontal: 18, paddingVertical: 8 },
  saintOptionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 68,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: COLORS.card,
  },
  saintOptionRowSep: { marginTop: 8 },
  saintOptionRowActive: {
    backgroundColor: COLORS.cream,
    borderWidth: 1.5,
    borderColor: COLORS.primaryDeep,
  },
  saintRowName: { fontFamily: FONTS.bold, fontSize: 17, lineHeight: 22, color: COLORS.ink },
  saintRowNameActive: { color: COLORS.primaryDeep },
  saintRowMeta: { fontFamily: FONTS.regular, fontSize: 14, lineHeight: 19, color: COLORS.muted },
  modalEmptyWrap: { paddingVertical: 20 },
  modalEmptyText: { fontFamily: FONTS.medium, fontSize: 16, lineHeight: 22, color: COLORS.muted, textAlign: 'center' },
  modalFooter: {
    paddingHorizontal: 18,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    backgroundColor: COLORS.creamLight,
  },
  stepperWrap: { marginBottom: 4 },
  stepperRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  stepperBtn: { minWidth: 56, minHeight: 56, borderRadius: 8, backgroundColor: COLORS.card, borderWidth: 1.5, borderColor: '#c7c7c7', alignItems: 'center', justifyContent: 'center' },
  stepperBtnDisabled: { backgroundColor: COLORS.cream, borderColor: COLORS.border, opacity: 0.6 },
  stepperInput: { flex: 1, minHeight: 56, paddingHorizontal: 14, paddingVertical: 12, backgroundColor: COLORS.card, borderWidth: 1.5, borderColor: '#c7c7c7', borderRadius: 8, fontFamily: FONTS.bold, fontSize: 20, lineHeight: 26, color: COLORS.ink },
  dropdownWrap: { marginBottom: 20 },
  dropdownTriggerOpen: { borderWidth: 2, borderColor: COLORS.primaryDeep },
  dropdownPlaceholder: { color: COLORS.muted },
  dropdownList: { marginTop: 6, backgroundColor: COLORS.card, borderWidth: 1.5, borderColor: COLORS.border, borderRadius: 8, overflow: 'hidden' },
  dropdownItem: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingHorizontal: 16, paddingVertical: 14, backgroundColor: COLORS.card },
  dropdownItemSep: { borderTopWidth: 1, borderTopColor: COLORS.border },
  dropdownItemActive: { backgroundColor: COLORS.cream },
  dropdownItemText: { flex: 1, fontFamily: FONTS.medium, fontSize: 18, lineHeight: 24, color: COLORS.ink },
  dropdownItemTextActive: { fontFamily: FONTS.bold, color: COLORS.primaryDeep },
  pickerBox: { backgroundColor: COLORS.creamLight, borderWidth: 1, borderColor: COLORS.border, borderRadius: 12, padding: 14, marginBottom: 16, gap: 10 },
  pickerTitle: { fontFamily: FONTS.bold, fontSize: 17, lineHeight: 23, color: COLORS.ink },
  dayBlock: { borderTopWidth: 1, borderTopColor: COLORS.border, paddingTop: 14, gap: 8 },
  kmBox: { padding: 14, borderRadius: 8, backgroundColor: COLORS.creamLight, borderWidth: 1, borderColor: COLORS.border, gap: 10 },
  kmHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  kmValue: { fontFamily: FONTS.display, fontSize: 22, lineHeight: 28, color: COLORS.ink },
  kmNote: { fontFamily: FONTS.regular, fontSize: 15, lineHeight: 20, color: COLORS.muted },
  kmText: { flex: 1, fontFamily: FONTS.bold, fontSize: 18, lineHeight: 24, color: COLORS.ink },
  kmActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  kmActionBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8, backgroundColor: COLORS.card, borderWidth: 1, borderColor: COLORS.border, maxWidth: '100%' },
  kmActionText: { fontFamily: FONTS.bold, fontSize: 15, lineHeight: 20, color: COLORS.primaryDeep, flexShrink: 1 },
  kmHint: { fontFamily: FONTS.regular, fontSize: 16, lineHeight: 22, color: COLORS.muted, marginTop: 4 },
  totalRow: { fontFamily: FONTS.display, fontSize: 22, lineHeight: 28, color: COLORS.primaryDeep, marginTop: 6 },
  reviewRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  reviewIcon: { marginTop: 2 },
  reviewLabel: { fontFamily: FONTS.regular, fontSize: 15, lineHeight: 20, color: COLORS.muted },
  reviewValue: { fontFamily: FONTS.bold, fontSize: 17, lineHeight: 23, color: COLORS.ink },
  errorBox: { backgroundColor: COLORS.redBg, borderWidth: 1, borderColor: COLORS.red, borderRadius: 8, padding: 12, gap: 4 },
  error: { fontFamily: FONTS.bold, color: COLORS.red, fontSize: 16, lineHeight: 22 },
});
