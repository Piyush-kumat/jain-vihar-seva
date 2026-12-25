import Text from '../components/AppText';
import React, { useCallback, useDeferredValue, useMemo, useState } from 'react';
import { Alert, Pressable, StyleSheet, TextInput, useWindowDimensions, View } from 'react-native';
import { Image } from 'expo-image';
import Ionicons from '@expo/vector-icons/Ionicons';
import { FlashList } from '@shopify/flash-list';
import { COLORS, FONTS, canAdmin, formatDate, todayISO } from '../theme';
import { isSadhviSaint } from '../store/indexes';
import { matchesStartCity, normalizeCity } from '../data/cities.mjs';
import { useAppActions, useAppData, useAuth, useI18n } from '../store/AppContext';
import {
  Avatar,
  Badge,
  ChoiceBar,
  EmptyState,
  Field,
  PrimaryButton,
  SecondaryButton,
} from '../components/ui';
import { ListPage, Page } from '../components/Accessible';
import {
  AnimatedPressable,
  NoticeBanner,
  hapticError,
  hapticSelection,
  hapticSuccess,
} from '../components/motion';
import { GoogleMapsButton } from '../components/WalkingMap';
import { AuthedImage } from '../components/AuthedImage';
import { callMobile, openWhatsAppChat, pickSaintPhotoDataUrl } from '../services/media';

const EMPTY_LIST = [];
const CLEAR_HIT_SLOP = { top: 8, bottom: 8, left: 8, right: 8 };

function digitsOnly(value) {
  return String(value || '').replace(/\D/g, '');
}

function formatDisplayMobile(mobile) {
  const raw = String(mobile || '').trim();
  if (!raw) return '';
  if (raw.startsWith('+')) return raw;
  const digits = digitsOnly(raw);
  if (digits.length === 10) return `+91 ${digits.slice(0, 5)} ${digits.slice(5)}`;
  if (digits.length === 12 && digits.startsWith('91')) {
    return `+91 ${digits.slice(2, 7)} ${digits.slice(7)}`;
  }
  return `+91 ${raw}`;
}

// Mistral editorial palette (DESIGN.md): ink on cream/white panels,
// primaryDeep orange for icons and actions (see ViharScreens note).
const keyById = (item) => item.id;
const typeOfItem = (item) => item.type;

const ListSeparator = React.memo(function ListSeparator() {
  return <View style={styles.listGap} />;
});

const SectionHeaderRow = React.memo(function SectionHeaderRow({ title, note }) {
  return (
    <View style={styles.sectionHead}>
      <Text accessibilityRole="header" style={styles.sectionTitle}>{title}</Text>
      {!!note && <Text style={styles.sectionNote}>{note}</Text>}
    </View>
  );
});

const EmptyCardRow = React.memo(function EmptyCardRow({ icon, title }) {
  return <EmptyState icon={icon} title={title} />;
});

const IconCircle = React.memo(function IconCircle({ name, size = 52, tone = 'cream' }) {
  const green = tone === 'green';
  return (
    <View
      style={[
        styles.iconCircle,
        green ? styles.iconCircleGreen : styles.iconCircleCream,
        { width: size, height: size },
      ]}
    >
      <Ionicons
        accessible={false}
        name={name}
        size={Math.round(size * 0.48)}
        color={green ? COLORS.green : COLORS.primaryDeep}
      />
    </View>
  );
});

const CheckInViharCard = React.memo(function CheckInViharCard({
  vihar,
  registered,
  todayRec,
  onCheckIn,
  onOpenVihar,
  language,
  t,
}) {
  const { currentUser } = useAuth();
  const eligible = matchesStartCity(currentUser?.city, vihar.startCity);
  const action = t(eligible ? 'action_view_register' : 'action_view_details');
  const handleCheckIn = useCallback(() => onCheckIn(vihar.id), [onCheckIn, vihar.id]);
  const handleOpen = useCallback(() => onOpenVihar(vihar.id), [onOpenVihar, vihar.id]);

  return (
    <View style={styles.card}>
      <View style={styles.cardTop}>
        <Text style={styles.cardTitle}>{vihar.title}</Text>
        <Badge
          text={vihar.status === 'active' ? t('status_in_progress') : t('status_upcoming')}
          color={vihar.status === 'active' ? COLORS.green : COLORS.ink}
          bg={vihar.status === 'active' ? COLORS.greenBg : COLORS.creamDeep}
        />
      </View>

      <View style={styles.metaRow}>
        <Ionicons accessible={false} name="calendar-outline" size={20} color={COLORS.muted} />
        <Text style={styles.secondary}>
          {t('date_range', {
            start: formatDate(vihar.startDate, language),
            end: formatDate(vihar.endDate, language),
          })}
        </Text>
      </View>

      <View style={styles.metaRow}>
        <Ionicons
          accessible={false}
          name={registered ? 'checkmark-circle-outline' : 'information-circle-outline'}
          size={20}
          color={registered ? COLORS.green : COLORS.muted}
        />
        <Text style={registered ? styles.secondaryStrong : styles.secondary}>
          {registered ? t('you_are_registered') : eligible ? t('register_before_checkin') : t('city_only', { city: vihar.startCity })}
        </Text>
      </View>

      {todayRec ? (
        <View style={[styles.doneBox, !todayRec.verified && styles.awaitingBox]}>
          <Ionicons
            accessible={false}
            name={todayRec.verified ? 'shield-checkmark' : 'time-outline'}
            size={24}
            color={todayRec.verified ? COLORS.green : '#92400E'}
          />
          <Text style={[styles.doneText, !todayRec.verified && styles.awaitingText]}>
            {t(todayRec.verified ? 'marked_present_today' : 'checkin_awaiting_short')}
          </Text>
        </View>
      ) : registered && vihar.status !== 'active' ? (
        <Text style={styles.secondary}>
          {t('checkin_opens_on', { date: formatDate(vihar.startDate, language) })}
        </Text>
      ) : registered ? (
        <PrimaryButton
          title={t('check_in_now_btn')}
          icon="checkmark"
          onPress={handleCheckIn}
          accessibilityLabel={`${t('check_in_now_btn')} ${vihar.title}`}
          style={styles.actionBtn}
        />
      ) : (
        <SecondaryButton
          title={action}
          onPress={handleOpen}
          accessibilityLabel={`${action} ${vihar.title}`}
          style={styles.secondaryAction}
        />
      )}

      <View style={styles.cardActions}>
        <GoogleMapsButton vihar={vihar} compact />
      </View>
    </View>
  );
});

const AttendanceHistoryRow = React.memo(function AttendanceHistoryRow({
  attendance,
  viharTitle,
  language,
  t,
}) {
  return (
    <View style={[styles.card, styles.rowCard]}>
      <IconCircle
        name={attendance.verified ? 'shield-checkmark' : 'time-outline'}
        size={46}
        tone={attendance.verified ? 'green' : 'cream'}
      />
      <View style={styles.grow}>
        <Text style={styles.rowTitle}>{viharTitle}</Text>
        <Text style={styles.secondary}>
          {formatDate(attendance.date, language)}
          {attendance.punctual ? ` · ${t('on_time_word')}` : ''}
        </Text>
        <Text style={attendance.verified ? styles.historyVerified : styles.historyAwaiting}>
          {t(attendance.verified ? 'marked_present_word' : 'awaiting_admin')}
        </Text>
      </View>
    </View>
  );
});

// Module 7 - Attendance
export function AttendanceScreen({ goBack, fromTab, navigate }) {
  const { state, indexes, isRegistered } = useAppData();
  const { currentUser } = useAuth();
  const { t, tp, language } = useI18n();
  const { markAttendance } = useAppActions();
  const [msg, setMsg] = useState(null);
  const today = todayISO();
  const userId = currentUser?.id;

  const approved = useMemo(() => {
    const base = indexes?.approvedVihars
      || (state?.vihars || []).filter((v) => v.approvalStatus === 'approved');
    return base.filter((v) => v.status !== 'completed');
  }, [indexes?.approvedVihars, state?.vihars]);

  const history = useMemo(() => {
    if (!userId) return [];
    const raw = indexes?.attByUser
      ? indexes.attByUser.get(userId) || []
      : (state?.attendance || []).filter((a) => a.userId === userId);
    return [...raw].sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
  }, [indexes?.attByUser, state?.attendance, userId]);

  const items = useMemo(() => {
    const list = [
      {
        id: 'sec-checkin',
        type: 'sectionHeader',
        title: t('checkin_arrive_title'),
        note: formatDate(today, language),
      },
    ];

    if (approved.length === 0) {
      list.push({
        id: 'empty-checkin',
        type: 'empty',
        icon: 'calendar-outline',
        title: t('no_vihar_checkin_title'),
      });
    } else {
      const regKeys = indexes?.registeredKeys;
      const attMap = indexes?.attByViharUserDate;
      for (const v of approved) {
        const registered = !!userId && (regKeys
          ? regKeys.has(`${v.id}:${userId}`)
          : isRegistered(v.id, userId));
        const todayRec = !userId
          ? null
          : attMap
            ? attMap.get(`${v.id}:${userId}:${today}`) || null
            : (state?.attendance || []).find(
                (a) => a.viharId === v.id && a.userId === userId && a.date === today
              ) || null;
        list.push({
          id: `vihar-${v.id}`,
          type: 'vihar',
          vihar: v,
          registered,
          todayRec,
        });
      }
    }

    list.push({
      id: 'sec-history',
      type: 'sectionHeader',
      title: t('your_history_title'),
      note: tp('days_saved', history.length),
    });

    if (history.length === 0) {
      list.push({
        id: 'empty-history',
        type: 'empty',
        icon: 'time-outline',
        title: t('no_checkins_title'),
      });
    } else {
      const viharsById = indexes?.viharsById;
      for (const a of history) {
        const v = viharsById
          ? viharsById.get(a.viharId)
          : (state?.vihars || []).find((x) => x.id === a.viharId);
        list.push({
          id: `history-${a.id}`,
          type: 'historyRow',
          attendance: a,
          viharTitle: v ? v.title : t('vihar_seva_word'),
        });
      }
    }

    return list;
  }, [
    approved,
    history,
    userId,
    today,
    indexes?.registeredKeys,
    indexes?.attByViharUserDate,
    indexes?.viharsById,
    isRegistered,
    state?.attendance,
    state?.vihars,
    language,
    t,
    tp,
  ]);

  const checkIn = useCallback(async (viharId) => {
    const res = await markAttendance(viharId);
    if (res?.ok) {
      hapticSuccess();
      setMsg({ tone: 'ok', text: t('checked_in_saved_msg') });
    } else {
      hapticError();
      setMsg({ tone: 'error', text: res?.error || t('err_cannot_reach') });
    }
  }, [markAttendance, t]);

  const openVihar = useCallback((viharId) => {
    navigate('viharDetail', { viharId });
  }, [navigate]);

  const renderItem = useCallback(({ item }) => {
    switch (item.type) {
      case 'sectionHeader':
        return <SectionHeaderRow title={item.title} note={item.note} />;
      case 'vihar':
        return (
          <CheckInViharCard
            vihar={item.vihar}
            registered={item.registered}
            todayRec={item.todayRec}
            onCheckIn={checkIn}
            onOpenVihar={openVihar}
            language={language}
            t={t}
          />
        );
      case 'historyRow':
        return (
          <AttendanceHistoryRow
            attendance={item.attendance}
            viharTitle={item.viharTitle}
            language={language}
            t={t}
          />
        );
      default:
        return <EmptyCardRow icon={item.icon} title={item.title} />;
    }
  }, [checkIn, openVihar, language, t]);

  return (
    <ListPage title={t('attendance_title')} goBack={fromTab ? undefined : goBack}>
      {!!msg && (
        <NoticeBanner
          tone={msg.tone}
          accessibilityLiveRegion="polite"
          style={[
            styles.banner,
            styles.bannerOuter,
            msg.tone === 'ok' ? styles.bannerOk : styles.bannerError,
          ]}
        >
          <Ionicons
            accessible={false}
            name={msg.tone === 'ok' ? 'checkmark-circle' : 'alert-circle'}
            size={24}
            color={msg.tone === 'ok' ? COLORS.green : '#991B1B'}
          />
          <Text
            style={[styles.bannerText, { color: msg.tone === 'ok' ? COLORS.green : '#991B1B' }]}
          >
            {msg.text}
          </Text>
        </NoticeBanner>
      )}

      <FlashList
        data={items}
        renderItem={renderItem}
        keyExtractor={keyById}
        getItemType={typeOfItem}
        ItemSeparatorComponent={ListSeparator}
        contentContainerStyle={styles.listContent}
        extraData={language}
        keyboardShouldPersistTaps="handled"
      />
    </ListPage>
  );
}

const AnnouncementCard = React.memo(function AnnouncementCard({
  item,
  authorName,
  language,
  t,
}) {
  return (
    <View style={styles.card}>
      <View style={styles.cardTop}>
        <Badge text={item.audience || t('all_sevaks_word')} color={COLORS.ink} bg={COLORS.creamDeep} />
        <Text style={styles.secondary}>{formatDate(item.createdAt, language)}</Text>
      </View>
      <Text style={styles.cardTitle}>{item.title}</Text>
      <Text style={styles.body}>{item.body}</Text>
      <View style={styles.metaRow}>
        <Ionicons accessible={false} name="person-circle-outline" size={20} color={COLORS.muted} />
        <Text style={styles.secondary}>
          {t('shared_by', { name: authorName })}
        </Text>
      </View>
    </View>
  );
});

// Module 8 - Notifications / Announcements
export function NotificationsScreen({ goBack, fromTab }) {
  const { state, indexes, userById } = useAppData();
  const { t, language } = useI18n();

  const items = useMemo(
    () => [...(state?.announcements || [])].sort((a, b) =>
      String(b.createdAt || '').localeCompare(String(a.createdAt || ''))
    ),
    [state?.announcements]
  );

  const usersById = indexes?.usersById;
  const extraData = useMemo(() => ({ usersById, language, t }), [usersById, language, t]);

  const renderItem = useCallback(({ item }) => {
    const author = usersById ? usersById.get(item.createdBy) : userById(item.createdBy);
    const authorName = author ? author.name : t('sangh_office_word');
    return (
      <AnnouncementCard
        item={item}
        authorName={authorName}
        language={language}
        t={t}
      />
    );
  }, [usersById, userById, language, t]);

  const listEmpty = useMemo(
    () => <EmptyState icon="notifications-outline" title={t('no_updates_title')} />,
    [t]
  );

  return (
    <ListPage title={t('notifications_title')} goBack={fromTab ? undefined : goBack}>
      <FlashList
        data={items}
        renderItem={renderItem}
        keyExtractor={keyById}
        ListEmptyComponent={listEmpty}
        ItemSeparatorComponent={ListSeparator}
        contentContainerStyle={styles.listContent}
        extraData={extraData}
      />
    </ListPage>
  );
}

// Module 4 - Sadhu-Sadhviji (approved info only; admins can add inline)
// Copy stays local to this screen so the shared i18n dictionary is untouched.
const SAINTS_COPY = {
  en: {
    addBtn: 'Add Sadhu-Sadhviji',
    formTitle: 'Add Sadhu-Sadhviji',
    adminOnly: 'Admin only',
    hint: 'Only name is required.',
    name: 'Name',
    namePh: 'Full name',
    order: 'Order',
    orderPh: 'e.g. Digambar',
    city: 'City',
    cityPh: 'City',
    note: 'Note',
    notePh: 'Short note',
    save: 'Save',
    saving: 'Saving…',
    cancel: 'Cancel',
    nameRequired: 'Enter a name.',
    saved: 'Sadhu-Sadhviji added.',
    updated: 'Profile updated.',
    saveError: 'Could not save. Try again.',
  },
  hi: {
    addBtn: 'साधु-साध्वीजी जोड़ें',
    formTitle: 'साधु-साध्वीजी जोड़ें',
    adminOnly: 'केवल एडमिन',
    hint: 'केवल नाम आवश्यक है।',
    name: 'नाम',
    namePh: 'पूरा नाम',
    order: 'संप्रदाय',
    orderPh: 'जैसे दिगंबर',
    city: 'शहर',
    cityPh: 'शहर',
    note: 'टिप्पणी',
    notePh: 'छोटी टिप्पणी',
    save: 'सहेजें',
    saving: 'सहेजा जा रहा है…',
    cancel: 'रद्द करें',
    nameRequired: 'नाम लिखें।',
    saved: 'साधु-साध्वीजी जोड़ दिए गए।',
    updated: 'प्रोफ़ाइल अपडेट हो गई है।',
    saveError: 'सहेजा नहीं जा सका। फिर से प्रयास करें।',
  },
  mr: {
    addBtn: 'साधू-साध्वीजी जोडा',
    formTitle: 'साधू-साध्वीजी जोडा',
    adminOnly: 'फक्त प्रशासक',
    hint: 'फक्त नाव आवश्यक आहे.',
    name: 'नाव',
    namePh: 'पूर्ण नाव',
    order: 'संप्रदाय',
    orderPh: 'उदा. दिगंबर',
    city: 'शहर',
    cityPh: 'शहर',
    note: 'टीप',
    notePh: 'थोडक्यात टीप',
    save: 'जतन करा',
    saving: 'जतन होत आहे…',
    cancel: 'रद्द करा',
    nameRequired: 'नाव लिहा.',
    saved: 'साधू-साध्वीजी जोडले गेले.',
    updated: 'प्रोफाइल अपडेट झाले आहे.',
    saveError: 'जतन करता आले नाही. पुन्हा प्रयत्न करा.',
  },
};

const EMPTY_SAINT = { name: '', category: 'sadhu', order: '', city: '', note: '', dataUrl: '' };

const SaintMedallion = React.memo(function SaintMedallion({ isSadhvi }) {
  return (
    <View
      style={[styles.saintMedallion, isSadhvi ? styles.saintMedallionSadhvi : styles.saintMedallionSadhu]}
      accessible={false}
    >
      <Ionicons
        name={isSadhvi ? 'flower-outline' : 'sparkles-outline'}
        size={28}
        color={COLORS.primaryDeep}
      />
    </View>
  );
});

const SaintCard = React.memo(function SaintCard({
  saint,
  admin,
  saintPhotoSource,
  isBusy,
  onEdit,
  onPickPhoto,
  onRemovePhoto,
  t,
}) {
  const isSadhvi = isSadhviSaint(saint);
  const hasPhoto = !!saint.photoVersion;

  const photoSource = useMemo(
    () => (hasPhoto && typeof saintPhotoSource === 'function'
      ? saintPhotoSource(saint.id, saint.photoVersion)
      : null),
    [hasPhoto, saint.id, saint.photoVersion, saintPhotoSource],
  );

  const handlePickPhoto = useCallback(() => {
    onPickPhoto(saint);
  }, [onPickPhoto, saint]);

  const handleRemovePhoto = useCallback(() => {
    onRemovePhoto(saint);
  }, [onRemovePhoto, saint]);

  const categoryLabel = isSadhvi ? t('saint_category_sadhvi') : t('saint_category_sadhu');

  return (
    <View style={styles.card}>
      <View style={styles.saintTopRow}>
        {photoSource ? (
          <View style={styles.saintPhotoFrame}>
            <AuthedImage
              source={photoSource}
              style={styles.saintPhoto}
              contentFit="cover"
              accessibilityLabel={saint.name}
            />
          </View>
        ) : (
          <SaintMedallion isSadhvi={isSadhvi} />
        )}
        <View style={styles.personGrow}>
          <Text style={styles.personName}>{saint.name}</Text>
          <View style={[styles.categoryPill, isSadhvi ? styles.categoryPillSadhvi : styles.categoryPillSadhu]}>
            <Ionicons
              accessible={false}
              name={isSadhvi ? 'flower-outline' : 'person-outline'}
              size={14}
              color={isSadhvi ? '#92400E' : COLORS.primaryDeep}
            />
            <Text style={[styles.categoryPillText, isSadhvi && styles.categoryPillTextSadhvi]}>
              {categoryLabel}
            </Text>
          </View>
          {!!saint.order && <Text style={styles.secondary}>{saint.order}</Text>}
          {!!saint.city && (
            <View style={styles.metaRow}>
              <Ionicons accessible={false} name="location-outline" size={17} color={COLORS.muted} />
              <Text style={styles.secondary}>{saint.city}</Text>
            </View>
          )}
        </View>
      </View>
      {!!saint.note && <Text style={styles.bodyMuted}>{saint.note}</Text>}
      {admin && (
        <View style={styles.saintAdminRow}>
          <AnimatedPressable
            pressScale={0.96}
            haptic="light"
            disabled={isBusy}
            accessibilityRole="button"
            accessibilityLabel={`${t('edit_profile')} · ${saint.name}`}
            onPress={() => onEdit(saint)}
            style={[styles.saintAdminBtn, isBusy && styles.btnDisabled]}
          >
            <Ionicons accessible={false} name="pencil-outline" size={18} color={COLORS.primaryDeep} />
            <Text style={styles.saintAdminBtnText}>{t('edit_profile')}</Text>
          </AnimatedPressable>
          <AnimatedPressable
            pressScale={0.96}
            haptic="light"
            disabled={isBusy}
            accessibilityRole="button"
            accessibilityLabel={`${hasPhoto ? t('saint_photo_change') : t('saint_photo_add')} · ${saint.name}`}
            onPress={handlePickPhoto}
            style={[styles.saintAdminBtn, isBusy && styles.btnDisabled]}
          >
            <Ionicons accessible={false} name="camera-outline" size={18} color={COLORS.primaryDeep} />
            <Text style={styles.saintAdminBtnText}>
              {isBusy ? t('uploading') : hasPhoto ? t('saint_photo_change') : t('saint_photo_add')}
            </Text>
          </AnimatedPressable>
          {hasPhoto && (
            <AnimatedPressable
              pressScale={0.96}
              haptic="medium"
              disabled={isBusy}
              accessibilityRole="button"
              accessibilityLabel={`${t('saint_photo_remove')} · ${saint.name}`}
              onPress={handleRemovePhoto}
              style={[styles.saintAdminRemoveBtn, isBusy && styles.btnDisabled]}
            >
              <Ionicons accessible={false} name="trash-outline" size={18} color={COLORS.red} />
              <Text style={styles.saintAdminRemoveText}>{t('saint_photo_remove')}</Text>
            </AnimatedPressable>
          )}
        </View>
      )}
    </View>
  );
});

const SanghCard = React.memo(function SanghCard({ sangh, coordinatorLine }) {
  return (
    <View style={styles.card}>
      <View style={styles.personRow}>
        <IconCircle name="business-outline" size={56} />
        <View style={styles.personGrow}>
          <Text style={styles.personName}>{sangh.name}</Text>
          <Text style={styles.secondary}>
            {sangh.city}, {sangh.state}
          </Text>
        </View>
      </View>
      <Text style={styles.secondary}>{coordinatorLine}</Text>
    </View>
  );
});

const SaintForm = React.memo(function SaintForm({ copy, onSave, defaultCategory, saint, onClose, onUpdated, t }) {
  const [open, setOpen] = useState(!!saint);
  const [busy, setBusy] = useState(false);
  const [pickingPhoto, setPickingPhoto] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const [form, setForm] = useState(() => saint ? {
    name: saint.name,
    category: isSadhviSaint(saint) ? 'sadhvi' : 'sadhu',
    order: saint.order || '',
    city: saint.city || '',
    note: saint.note || '',
    dataUrl: '',
  } : EMPTY_SAINT);

  const setName = useCallback((value) => setForm((f) => ({ ...f, name: value })), []);
  const setCategory = useCallback((value) => setForm((f) => ({ ...f, category: value })), []);
  const setOrder = useCallback((value) => setForm((f) => ({ ...f, order: value })), []);
  const setCity = useCallback((value) => setForm((f) => ({ ...f, city: value })), []);
  const setNote = useCallback((value) => setForm((f) => ({ ...f, note: value })), []);

  const categoryOptions = useMemo(
    () => [
      { code: 'sadhu', label: t('saint_category_sadhu') },
      { code: 'sadhvi', label: t('saint_category_sadhvi') },
    ],
    [t],
  );

  const openForm = useCallback(() => {
    setFeedback(null);
    setForm({
      ...EMPTY_SAINT,
      category: defaultCategory === 'sadhvi' ? 'sadhvi' : 'sadhu',
    });
    setOpen(true);
  }, [defaultCategory]);

  const close = useCallback(() => {
    if (busy || pickingPhoto) return;
    if (onClose) {
      onClose();
      return;
    }
    setOpen(false);
    setFeedback(null);
    setForm(EMPTY_SAINT);
  }, [busy, pickingPhoto, onClose]);

  const pickFormPhoto = useCallback(async () => {
    if (busy || pickingPhoto) return;
    hapticSelection();
    setPickingPhoto(true);
    try {
      const picked = await pickSaintPhotoDataUrl();
      if (!picked || picked.cancelled || picked.canceled) return;
      if (picked.error === 'permission') {
        hapticError();
        setFeedback({ tone: 'error', text: t('group_photo_permission') });
        return;
      }
      if (picked.error === 'too-large') {
        hapticError();
        setFeedback({ tone: 'error', text: t('group_photo_too_large') });
        return;
      }
      if (picked.error || !picked.dataUrl) {
        hapticError();
        setFeedback({ tone: 'error', text: t('group_photo_failed') });
        return;
      }
      setFeedback(null);
      setForm((f) => ({ ...f, dataUrl: picked.dataUrl }));
    } catch {
      hapticError();
      setFeedback({ tone: 'error', text: t('group_photo_failed') });
    } finally {
      setPickingPhoto(false);
    }
  }, [busy, pickingPhoto, t]);

  const clearFormPhoto = useCallback(() => {
    if (busy || pickingPhoto) return;
    hapticSelection();
    setForm((f) => ({ ...f, dataUrl: '' }));
  }, [busy, pickingPhoto]);

  const save = useCallback(async () => {
    const name = form.name.trim();
    if (!name) {
      hapticError();
      setFeedback({ tone: 'error', text: copy.nameRequired });
      return;
    }
    if (typeof onSave !== 'function') {
      hapticError();
      setFeedback({ tone: 'error', text: copy.saveError });
      return;
    }
    setBusy(true);
    setFeedback(null);
    const payload = {
      name,
      category: form.category === 'sadhvi' ? 'sadhvi' : 'sadhu',
      order: form.order.trim(),
      city: form.city.trim(),
      note: form.note.trim(),
    };
    if (form.dataUrl) {
      payload.dataUrl = form.dataUrl;
    }
    const res = await onSave(payload);
    setBusy(false);
    if (res && res.ok) {
      hapticSuccess();
      if (saint) {
        onUpdated(payload.category);
        return;
      }
      setForm(EMPTY_SAINT);
      setOpen(false);
      setFeedback({ tone: 'ok', text: copy.saved });
    } else {
      hapticError();
      setFeedback({ tone: 'error', text: (res && res.error) || copy.saveError });
    }
  }, [onSave, onUpdated, saint, copy, form]);

  const content = (
    <View style={styles.addFormWrap}>
      {!!feedback && (
        <View
          accessibilityLiveRegion="polite"
          style={[styles.banner, feedback.tone === 'ok' ? styles.bannerOk : styles.bannerError]}
        >
          <Ionicons
            accessible={false}
            name={feedback.tone === 'ok' ? 'checkmark-circle' : 'alert-circle'}
            size={24}
            color={feedback.tone === 'ok' ? COLORS.green : '#991B1B'}
          />
          <Text
            style={[
              styles.bannerText,
              { color: feedback.tone === 'ok' ? COLORS.green : '#991B1B' },
            ]}
          >
            {feedback.text}
          </Text>
        </View>
      )}

      {open ? (
        <View style={styles.card}>
          <View style={styles.cardTop}>
            <Text style={styles.cardTitle}>{saint ? saint.name : copy.formTitle}</Text>
            <Badge text={copy.adminOnly} color={COLORS.primaryDeep} bg={COLORS.creamDeep} />
          </View>

          <Text style={styles.secondary}>{copy.hint}</Text>

          <View style={styles.formSection}>
            <Text style={styles.formFieldLabel}>{t('saint_category_label')}</Text>
            <ChoiceBar
              label={t('saint_category_label')}
              value={form.category}
              onChange={setCategory}
              disabled={busy}
              options={categoryOptions}
            />
          </View>

          {!saint && <View style={styles.formPhotoRow}>
            {form.dataUrl ? (
              <View style={styles.saintPhotoFrame}>
                <Image
                  source={{ uri: form.dataUrl }}
                  style={styles.saintPhoto}
                  contentFit="cover"
                  accessibilityLabel={form.name || copy.formTitle}
                />
              </View>
            ) : (
              <SaintMedallion isSadhvi={form.category === 'sadhvi'} />
            )}
            <View style={styles.formPhotoActions}>
              <AnimatedPressable
                pressScale={0.96}
                haptic="light"
                disabled={busy || pickingPhoto}
                accessibilityRole="button"
                accessibilityLabel={form.dataUrl ? t('saint_photo_change') : t('saint_photo_add')}
                onPress={pickFormPhoto}
                style={[styles.saintAdminBtn, (busy || pickingPhoto) && styles.btnDisabled]}
              >
                <Ionicons accessible={false} name="camera-outline" size={18} color={COLORS.primaryDeep} />
                <Text style={styles.saintAdminBtnText}>
                  {form.dataUrl ? t('saint_photo_change') : t('saint_photo_add')}
                </Text>
              </AnimatedPressable>
              {!!form.dataUrl && (
                <AnimatedPressable
                  pressScale={0.96}
                  haptic="light"
                  disabled={busy || pickingPhoto}
                  accessibilityRole="button"
                  accessibilityLabel={t('saint_photo_remove')}
                  onPress={clearFormPhoto}
                  style={[styles.saintAdminRemoveBtn, (busy || pickingPhoto) && styles.btnDisabled]}
                >
                  <Ionicons accessible={false} name="trash-outline" size={18} color={COLORS.red} />
                  <Text style={styles.saintAdminRemoveText}>{t('saint_photo_remove')}</Text>
                </AnimatedPressable>
              )}
            </View>
          </View>}

          <Field
            label={copy.name}
            value={form.name}
            onChangeText={setName}
            placeholder={copy.namePh}
            maxLength={saint ? 150 : 100}
            autoCapitalize="words"
            editable={!busy}
            accessibilityLabel={copy.name}
          />
          <Field
            label={copy.order}
            value={form.order}
            onChangeText={setOrder}
            placeholder={copy.orderPh}
            maxLength={Math.max(100, saint?.order?.length || 0)}
            editable={!busy}
            accessibilityLabel={copy.order}
          />
          <Field
            label={copy.city}
            value={form.city}
            onChangeText={setCity}
            placeholder={copy.cityPh}
            maxLength={Math.max(100, saint?.city?.length || 0)}
            editable={!busy}
            accessibilityLabel={copy.city}
          />
          <Field
            label={copy.note}
            value={form.note}
            onChangeText={setNote}
            placeholder={copy.notePh}
            maxLength={saint ? 1500 : 100}
            editable={!busy}
            accessibilityLabel={copy.note}
          />

          <View style={styles.formActions}>
            <PrimaryButton
              title={busy ? copy.saving : copy.save}
              icon="checkmark"
              onPress={save}
              disabled={busy || pickingPhoto}
              style={styles.formBtn}
              accessibilityLabel={copy.save}
            />
            <SecondaryButton
              title={copy.cancel}
              onPress={close}
              disabled={busy || pickingPhoto}
              style={styles.formBtn}
              accessibilityLabel={copy.cancel}
            />
          </View>
        </View>
      ) : (
        <SecondaryButton
          title={copy.addBtn}
          icon="add"
          onPress={openForm}
        />
      )}
    </View>
  );
  return saint ? <Page title={t('edit_profile')} goBack={close}>{content}</Page> : content;
});

export function SaintsScreen({ goBack }) {
  const { state, indexes } = useAppData();
  const auth = useAuth();
  const actions = useAppActions();
  const { language, t, tp } = useI18n();
  const { addSaint, editSaint, uploadSaintPhoto, removeSaintPhoto } = actions;

  const currentUser = auth?.currentUser;
  const saintPhotoSource = actions?.saintPhotoSource || auth?.saintPhotoSource;

  const [categoryFilter, setCategoryFilter] = useState('all');
  const [busySaintId, setBusySaintId] = useState(null);
  const [editingSaint, setEditingSaint] = useState(null);

  const copy = SAINTS_COPY[language] || SAINTS_COPY.en;
  const admin = !!currentUser && canAdmin(currentUser.role);

  const approvedSaints = useMemo(
    () => indexes?.approvedSaints || (state?.saints || []).filter((s) => !s.status || s.status === 'approved'),
    [indexes?.approvedSaints, state?.saints],
  );

  const { sadhuSaints, sadhviSaints } = useMemo(() => {
    if (
      Array.isArray(indexes?.approvedSadhuSaints) &&
      Array.isArray(indexes?.approvedSadhviSaints) &&
      indexes.approvedSadhuSaints.length + indexes.approvedSadhviSaints.length === approvedSaints.length &&
      indexes.approvedSadhuSaints.every((s) => s.category !== 'sadhvi') &&
      indexes.approvedSadhviSaints.every((s) => s.category !== 'sadhu')
    ) {
      return {
        sadhuSaints: indexes.approvedSadhuSaints,
        sadhviSaints: indexes.approvedSadhviSaints,
      };
    }
    const sadhus = [];
    const sadhvis = [];
    for (let i = 0; i < approvedSaints.length; i++) {
      const s = approvedSaints[i];
      if (isSadhviSaint(s)) sadhvis.push(s);
      else sadhus.push(s);
    }
    return { sadhuSaints: sadhus, sadhviSaints: sadhvis };
  }, [indexes?.approvedSadhuSaints, indexes?.approvedSadhviSaints, approvedSaints]);

  const sanghs = useMemo(
    () => indexes?.approvedSanghs || (state?.sanghs || []).filter((s) => s.status === 'approved'),
    [indexes?.approvedSanghs, state?.sanghs],
  );

  const filterOptions = useMemo(
    () => [
      { code: 'all', label: t('filter_all_word') },
      { code: 'sadhu', label: t('saint_category_sadhu') },
      { code: 'sadhvi', label: t('saint_category_sadhvi') },
    ],
    [t],
  );

  const handlePickSaintPhoto = useCallback(async (saint) => {
    if (!saint || busySaintId || typeof uploadSaintPhoto !== 'function') return;
    hapticSelection();
    const picked = await pickSaintPhotoDataUrl();
    if (!picked || picked.cancelled || picked.canceled) return;
    if (picked.error === 'permission') {
      hapticError();
      Alert.alert(saint.name, t('group_photo_permission'));
      return;
    }
    if (picked.error === 'too-large') {
      hapticError();
      Alert.alert(saint.name, t('group_photo_too_large'));
      return;
    }
    if (picked.error || !picked.dataUrl) {
      hapticError();
      Alert.alert(saint.name, t('group_photo_failed'));
      return;
    }
    setBusySaintId(saint.id);
    try {
      const res = await uploadSaintPhoto(saint.id, picked.dataUrl);
      if (res && res.ok) {
        hapticSuccess();
      } else {
        hapticError();
        Alert.alert(saint.name, (res && res.error) || t('group_photo_failed'));
      }
    } finally {
      setBusySaintId(null);
    }
  }, [busySaintId, uploadSaintPhoto, t]);

  const handleRemoveSaintPhoto = useCallback((saint) => {
    if (!saint || busySaintId || typeof removeSaintPhoto !== 'function') return;
    hapticSelection();
    Alert.alert(t('saint_photo_remove'), saint.name, [
      { text: t('cancel'), style: 'cancel' },
      {
        text: t('saint_photo_remove'),
        style: 'destructive',
        onPress: async () => {
          setBusySaintId(saint.id);
          try {
            const res = await removeSaintPhoto(saint.id);
            if (res && res.ok) {
              hapticSuccess();
            } else {
              hapticError();
              Alert.alert(saint.name, (res && res.error) || t('group_photo_failed'));
            }
          } finally {
            setBusySaintId(null);
          }
        },
      },
    ]);
  }, [busySaintId, removeSaintPhoto, t]);

  const items = useMemo(() => {
    const list = [];

    if (categoryFilter === 'all' || categoryFilter === 'sadhu') {
      list.push({
        id: 'hdr-sadhu',
        type: 'header',
        title: t('sadhu_directory_title'),
        note: tp('profiles', sadhuSaints.length),
      });
      if (sadhuSaints.length === 0) {
        list.push({
          id: 'empty-sadhu',
          type: 'empty',
          icon: 'person-outline',
          title: t('no_sadhu_profiles'),
        });
      } else {
        for (const s of sadhuSaints) {
          list.push({ id: `saint-${s.id}`, type: 'saint', saint: s });
        }
      }
    }

    if (categoryFilter === 'all' || categoryFilter === 'sadhvi') {
      list.push({
        id: 'hdr-sadhvi',
        type: 'header',
        title: t('sadhvi_directory_title'),
        note: tp('profiles', sadhviSaints.length),
      });
      if (sadhviSaints.length === 0) {
        list.push({
          id: 'empty-sadhvi',
          type: 'empty',
          icon: 'flower-outline',
          title: t('no_sadhvi_profiles'),
        });
      } else {
        for (const s of sadhviSaints) {
          list.push({ id: `saint-${s.id}`, type: 'saint', saint: s });
        }
      }
    }

    if (admin) {
      list.push({ id: 'add-saint-form', type: 'addForm' });
    }

    list.push({
      id: 'hdr-sanghs',
      type: 'header',
      title: t('sanghs_title'),
      note: tp('sangh_count', sanghs.length),
    });

    for (const s of sanghs) {
      list.push({
        id: `sangh-${s.id}`,
        type: 'sangh',
        sangh: s,
        coordinatorLine: t('coordinator_line', { name: s.coordinator }),
      });
    }

    return list;
  }, [categoryFilter, sadhuSaints, sadhviSaints, sanghs, admin, t, tp]);

  const extraData = useMemo(
    () => ({ language, busySaintId, admin, categoryFilter }),
    [language, busySaintId, admin, categoryFilter],
  );

  const renderItem = useCallback(({ item }) => {
    switch (item.type) {
      case 'header':
        return <SectionHeaderRow title={item.title} note={item.note} />;
      case 'addForm':
        return (
          <SaintForm
            copy={copy}
            onSave={addSaint}
            defaultCategory={categoryFilter === 'sadhvi' ? 'sadhvi' : 'sadhu'}
            t={t}
          />
        );
      case 'saint':
        return (
          <SaintCard
            saint={item.saint}
            admin={admin}
            saintPhotoSource={saintPhotoSource}
            isBusy={busySaintId === item.saint.id}
            onEdit={setEditingSaint}
            onPickPhoto={handlePickSaintPhoto}
            onRemovePhoto={handleRemoveSaintPhoto}
            t={t}
          />
        );
      case 'sangh':
        return <SanghCard sangh={item.sangh} coordinatorLine={item.coordinatorLine} />;
      default:
        return <EmptyCardRow icon={item.icon} title={item.title} />;
    }
  }, [
    copy,
    addSaint,
    categoryFilter,
    admin,
    saintPhotoSource,
    busySaintId,
    handlePickSaintPhoto,
    handleRemoveSaintPhoto,
    t,
  ]);

  if (admin && editingSaint) {
    const close = () => setEditingSaint(null);
    return (
      <SaintForm
        key={editingSaint.id}
        copy={copy}
        saint={editingSaint}
        onSave={(data) => editSaint(editingSaint.id, data)}
        onClose={close}
        onUpdated={(category) => {
          if (categoryFilter !== 'all') setCategoryFilter(category);
          close();
          Alert.alert(copy.updated);
        }}
        t={t}
      />
    );
  }

  return (
    <ListPage title={t('saints_title')} goBack={goBack}>
      <View style={styles.filterBarWrap}>
        <ChoiceBar
          tabs
          label={t('saint_category_label')}
          value={categoryFilter}
          onChange={setCategoryFilter}
          options={filterOptions}
        />
      </View>
      <FlashList
        data={items}
        renderItem={renderItem}
        keyExtractor={keyById}
        getItemType={typeOfItem}
        ItemSeparatorComponent={ListSeparator}
        contentContainerStyle={styles.listContentTightTop}
        extraData={extraData}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
      />
    </ListPage>
  );
}

const SevakRow = React.memo(function SevakRow({
  user,
  isCurrentUser,
  memberPhotoSource,
  youParen,
  callLabel,
  whatsappLabel,
}) {
  const avatarSource = useMemo(
    () => (user.avatarVersion && typeof memberPhotoSource === 'function'
      ? memberPhotoSource(user.id, user.avatarVersion)
      : null),
    [user.id, user.avatarVersion, memberPhotoSource],
  );

  const handleCall = useCallback(() => {
    if (user.mobile) callMobile(user.mobile);
  }, [user.mobile]);

  const handleWhatsApp = useCallback(() => {
    if (user.mobile) openWhatsAppChat(user.mobile);
  }, [user.mobile]);

  const displayMobile = formatDisplayMobile(user.mobile);
  const showActions = !isCurrentUser && !!user.mobile;

  return (
    <View style={styles.card}>
      <View style={styles.personRow}>
        <Avatar
          name={user.name}
          size={56}
          color={COLORS.primaryDeep}
          photoSource={avatarSource}
        />
        <View style={styles.personGrow}>
          <Text style={styles.rowTitle}>
            {user.name}
            {isCurrentUser ? ` ${youParen}` : ''}
          </Text>
          {!!user.city && (
            <View style={styles.metaRow}>
              <Ionicons accessible={false} name="location-outline" size={17} color={COLORS.muted} />
              <Text style={styles.secondary}>{user.city}</Text>
            </View>
          )}
          {!!displayMobile && (
            <Text selectable style={styles.phoneText}>{displayMobile}</Text>
          )}
        </View>
      </View>
      {showActions && (
        <View style={styles.contactRow}>
          <AnimatedPressable
            pressScale={0.96}
            haptic="light"
            accessibilityRole="button"
            accessibilityLabel={`${callLabel} ${user.name}`}
            onPress={handleCall}
            style={styles.callPill}
          >
            <Ionicons accessible={false} name="call-outline" size={18} color={COLORS.primaryDeep} />
            <Text style={styles.callPillText}>{callLabel}</Text>
          </AnimatedPressable>
          <AnimatedPressable
            pressScale={0.96}
            haptic="light"
            accessibilityRole="button"
            accessibilityLabel={`${whatsappLabel} ${user.name}`}
            onPress={handleWhatsApp}
            style={styles.whatsappPill}
          >
            <Ionicons accessible={false} name="logo-whatsapp" size={18} color={COLORS.green} />
            <Text style={styles.whatsappPillText}>{whatsappLabel}</Text>
          </AnimatedPressable>
        </View>
      )}
    </View>
  );
});

// Module 5 - Community People Directory (mounted on Member People tab & stack)
export function SevaksScreen({ goBack, fromTab }) {
  const { state } = useAppData();
  const auth = useAuth();
  const actions = useAppActions();
  const { t, tp, language } = useI18n();
  const { width } = useWindowDimensions();

  const currentUser = auth?.currentUser;
  const currentUserId = currentUser?.id;
  const memberPhotoSource = actions?.memberPhotoSource || auth?.memberPhotoSource;

  const myCityRaw = String(currentUser?.city || '').trim();
  const myCityNorm = normalizeCity(myCityRaw);

  const [cityFilter, setCityFilter] = useState(() => (myCityNorm ? 'myCity' : 'all'));
  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query);

  const effectiveFilter = cityFilter === 'myCity' && myCityNorm ? 'myCity' : 'all';
  const hPad = width < 340 ? 14 : width >= 600 ? 28 : 18;

  const approvedUsers = useMemo(() => {
    const raw = (state?.users || EMPTY_LIST).filter((u) => u && (!u.status || u.status === 'approved'));
    return [...raw].sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
  }, [state?.users]);

  const searchableUsers = useMemo(
    () => approvedUsers.map((u) => ({
      user: u,
      cityNorm: normalizeCity(u.city),
      haystack: [u.name, u.city, u.mobile].filter(Boolean).join(' ').toLowerCase(),
      mobileDigits: digitsOnly(u.mobile),
    })),
    [approvedUsers],
  );

  const filteredUsers = useMemo(() => {
    const q = deferredQuery.trim().toLowerCase();
    const qDigits = digitsOnly(q);
    const out = [];
    for (let i = 0; i < searchableUsers.length; i++) {
      const entry = searchableUsers[i];
      if (effectiveFilter === 'myCity' && entry.cityNorm !== myCityNorm) continue;
      if (q) {
        const textMatch = entry.haystack.includes(q);
        const digitMatch = qDigits.length >= 3 && entry.mobileDigits.includes(qDigits);
        if (!textMatch && !digitMatch) continue;
      }
      out.push(entry.user);
    }
    return out;
  }, [searchableUsers, effectiveFilter, myCityNorm, deferredQuery]);

  const cityOptions = useMemo(() => {
    if (!myCityNorm) return EMPTY_LIST;
    const rawMyCity = t('filter_my_city', { city: myCityRaw });
    const myCityLabel = rawMyCity.toLowerCase().includes(myCityNorm)
      ? rawMyCity
      : `${rawMyCity} (${myCityRaw})`;
    return [
      { code: 'myCity', label: myCityLabel },
      { code: 'all', label: t('filter_all_cities') },
    ];
  }, [myCityRaw, myCityNorm, t]);

  const clearQuery = useCallback(() => {
    setQuery('');
  }, []);

  const youParen = t('you_paren');
  const callLabel = t('call_btn');
  const whatsappLabel = t('whatsapp_btn');

  const renderSevak = useCallback(({ item }) => (
    <SevakRow
      user={item}
      isCurrentUser={item.id === currentUserId}
      memberPhotoSource={memberPhotoSource}
      youParen={youParen}
      callLabel={callLabel}
      whatsappLabel={whatsappLabel}
    />
  ), [currentUserId, memberPhotoSource, youParen, callLabel, whatsappLabel]);

  const listContentStyle = useMemo(
    () => ({ paddingHorizontal: hPad, paddingTop: 4, paddingBottom: 36 }),
    [hPad],
  );

  const listHeader = useMemo(() => (
    <View style={styles.peopleCountRow}>
      <Ionicons accessible={false} name="people-outline" size={20} color={COLORS.primaryDeep} />
      <Text style={styles.peopleCountText}>
        {tp('sevaks_registered', filteredUsers.length)}
      </Text>
    </View>
  ), [tp, filteredUsers.length]);

  const listEmpty = useMemo(
    () => <EmptyState icon="people-outline" title={t('people_empty')} />,
    [t],
  );

  const extraData = useMemo(
    () => ({ language, currentUserId }),
    [language, currentUserId],
  );

  const isRootTab = !goBack || !!fromTab;

  return (
    <ListPage
      title={isRootTab ? t('tab_people') : t('sevaks_title')}
      goBack={fromTab ? undefined : goBack}
      padded={false}
    >
      <View style={[styles.peopleControls, { paddingHorizontal: hPad }]}>
        <Text style={styles.peopleIntro}>{t('people_intro')}</Text>
        {cityOptions.length > 0 && (
          <ChoiceBar
            tabs
            label={t('tab_people')}
            value={effectiveFilter}
            onChange={setCityFilter}
            options={cityOptions}
          />
        )}
        <View style={styles.searchBox}>
          <Ionicons accessible={false} name="search-outline" size={22} color={COLORS.muted} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder={t('search_people_placeholder')}
            placeholderTextColor="#6b6b6b"
            accessibilityLabel={t('search_people_placeholder')}
            returnKeyType="search"
            autoCorrect={false}
            allowFontScaling
            style={styles.searchInput}
          />
          {query.length > 0 && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('cancel')}
              hitSlop={CLEAR_HIT_SLOP}
              onPress={clearQuery}
              style={styles.clearBtn}
            >
              <Ionicons accessible={false} name="close-circle" size={22} color={COLORS.muted} />
            </Pressable>
          )}
        </View>
      </View>

      <View style={styles.listFlex}>
        <FlashList
          data={filteredUsers}
          renderItem={renderSevak}
          keyExtractor={keyById}
          ListHeaderComponent={listHeader}
          ListEmptyComponent={listEmpty}
          ItemSeparatorComponent={ListSeparator}
          contentContainerStyle={listContentStyle}
          extraData={extraData}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
        />
      </View>
    </ListPage>
  );
}

const styles = StyleSheet.create({
  // List layout
  listContent: {
    paddingTop: 18,
    paddingBottom: 36,
  },
  listContentTightTop: {
    paddingTop: 6,
    paddingBottom: 36,
  },
  listFlex: { flex: 1 },
  listGap: { height: 16 },
  filterBarWrap: {
    paddingTop: 14,
    paddingBottom: 10,
  },
  addFormWrap: { gap: 18 },

  // Saints photo directory
  saintTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 14,
  },
  saintPhotoFrame: {
    width: 64,
    height: 64,
    borderRadius: 14,
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: COLORS.gold,
    backgroundColor: COLORS.creamDeep,
  },
  saintPhoto: {
    width: 64,
    height: 64,
    borderRadius: 14,
  },
  saintMedallion: {
    width: 64,
    height: 64,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: COLORS.gold,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saintMedallionSadhu: {
    backgroundColor: COLORS.cream,
  },
  saintMedallionSadhvi: {
    backgroundColor: COLORS.amberBg,
  },
  categoryPill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderWidth: 1,
  },
  categoryPillSadhu: {
    backgroundColor: COLORS.redBg,
    borderColor: '#F6C6B1',
  },
  categoryPillSadhvi: {
    backgroundColor: COLORS.amberBg,
    borderColor: COLORS.border,
  },
  categoryPillText: {
    fontFamily: FONTS.bold,
    fontSize: 13,
    lineHeight: 17,
    color: COLORS.primaryDeep,
  },
  categoryPillTextSadhvi: {
    color: '#92400E',
  },
  saintAdminRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    paddingTop: 4,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  saintAdminBtn: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 9,
    backgroundColor: COLORS.cream,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  saintAdminBtnText: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    lineHeight: 20,
    color: COLORS.ink,
  },
  saintAdminRemoveBtn: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 9,
    backgroundColor: COLORS.redBg,
    borderWidth: 1,
    borderColor: '#F5C2B4',
  },
  saintAdminRemoveText: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    lineHeight: 20,
    color: COLORS.red,
  },
  btnDisabled: {
    opacity: 0.55,
  },
  formSection: {
    gap: 8,
  },
  formFieldLabel: {
    fontFamily: FONTS.bold,
    fontSize: 17,
    lineHeight: 23,
    color: COLORS.ink,
  },
  formPhotoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  formPhotoActions: {
    flex: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },

  // Community People directory
  peopleControls: {
    paddingTop: 14,
    paddingBottom: 12,
    gap: 12,
  },
  peopleIntro: {
    fontFamily: FONTS.regular,
    fontSize: 16,
    lineHeight: 22,
    color: COLORS.muted,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 52,
    backgroundColor: COLORS.card,
    borderWidth: 1.5,
    borderColor: '#c7c7c7',
    borderRadius: 10,
    paddingHorizontal: 14,
  },
  searchInput: {
    flex: 1,
    minHeight: 48,
    fontFamily: FONTS.regular,
    fontSize: 17,
    lineHeight: 23,
    color: COLORS.ink,
    paddingVertical: 8,
  },
  clearBtn: {
    padding: 4,
  },
  peopleCountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 12,
  },
  peopleCountText: {
    fontFamily: FONTS.bold,
    fontSize: 16,
    lineHeight: 22,
    color: COLORS.muted,
  },
  phoneText: {
    fontFamily: FONTS.medium,
    fontSize: 15,
    lineHeight: 21,
    color: COLORS.ink,
  },
  contactRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 10,
  },
  callPill: {
    flex: 1,
    minWidth: 120,
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 10,
    backgroundColor: COLORS.cream,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  callPillText: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    lineHeight: 20,
    color: COLORS.ink,
  },
  whatsappPill: {
    flex: 1,
    minWidth: 120,
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 10,
    backgroundColor: COLORS.greenBg,
    borderWidth: 1,
    borderColor: '#BBF7D0',
  },
  whatsappPillText: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    lineHeight: 20,
    color: COLORS.green,
  },

  // Cards
  card: {
    backgroundColor: COLORS.card,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 18,
    gap: 12,
  },
  actionBtn: {
    borderRadius: 8,
    borderWidth: 1,
    borderColor: COLORS.primaryDeep,
    backgroundColor: COLORS.primaryDeep,
  },
  secondaryAction: {
    borderRadius: 8,
    borderColor: COLORS.primaryDeep,
  },
  cardActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 10,
  },
  formActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  formBtn: {
    flexGrow: 1,
    minWidth: 140,
    borderRadius: 8,
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 12,
  },
  rowCard: { flexDirection: 'row', alignItems: 'center' },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  personRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  grow: { flex: 1 },
  personGrow: { flex: 1, gap: 4 },
  iconCircle: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderRadius: 8,
  },
  iconCircleGreen: {
    backgroundColor: COLORS.greenBg,
    borderColor: '#BBF7D0',
  },
  iconCircleCream: {
    backgroundColor: COLORS.cream,
    borderColor: COLORS.border,
  },

  // Type
  sectionHead: { gap: 4 },
  sectionTitle: { fontFamily: FONTS.display, fontSize: 22, lineHeight: 29, color: COLORS.ink },
  sectionNote: { fontFamily: FONTS.bold, fontSize: 16, lineHeight: 23, color: COLORS.muted },
  cardTitle: { flexShrink: 1, fontFamily: FONTS.display, fontSize: 20, lineHeight: 27, color: COLORS.ink },
  rowTitle: { fontFamily: FONTS.display, fontSize: 19, lineHeight: 25, color: COLORS.ink },
  personName: { fontFamily: FONTS.display, fontSize: 20, lineHeight: 27, color: COLORS.ink },
  body: { fontFamily: FONTS.regular, fontSize: 18, lineHeight: 27, color: COLORS.ink },
  bodyMuted: { fontFamily: FONTS.regular, fontSize: 18, lineHeight: 27, color: COLORS.muted },
  secondary: { flexShrink: 1, fontFamily: FONTS.regular, fontSize: 16, lineHeight: 23, color: COLORS.muted },
  secondaryStrong: {
    flexShrink: 1,
    fontFamily: FONTS.bold,
    fontSize: 16,
    lineHeight: 23,
    color: COLORS.ink,
  },

  // Feedback
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 56,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  bannerOuter: {
    marginTop: 14,
    marginBottom: 4,
  },
  bannerOk: { backgroundColor: COLORS.greenBg, borderColor: '#BBF7D0' },
  bannerError: { backgroundColor: COLORS.redBg, borderColor: '#FECACA' },
  bannerText: { flexShrink: 1, fontFamily: FONTS.bold, fontSize: 18, lineHeight: 25 },
  doneBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 56,
    borderRadius: 12,
    backgroundColor: COLORS.greenBg,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  awaitingBox: {
    backgroundColor: COLORS.amberBg,
  },
  doneText: {
    flexShrink: 1,
    fontFamily: FONTS.bold,
    fontSize: 18,
    lineHeight: 25,
    color: COLORS.green,
  },
  awaitingText: {
    color: '#92400E',
  },
  historyVerified: {
    flexShrink: 1,
    fontFamily: FONTS.bold,
    fontSize: 15,
    lineHeight: 21,
    color: COLORS.green,
    marginTop: 2,
  },
  historyAwaiting: {
    flexShrink: 1,
    fontFamily: FONTS.bold,
    fontSize: 15,
    lineHeight: 21,
    color: '#92400E',
    marginTop: 2,
  },
});
