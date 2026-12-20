import Text from '../components/AppText';
import React, { useCallback, useMemo, useState } from 'react';
import { View, StyleSheet } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { FlashList } from '@shopify/flash-list';
import { COLORS, FONTS, ROLES, canAdmin, formatDate, todayISO } from '../theme';
import { useAppActions, useAppData, useAuth, useI18n } from '../store/AppContext';
import {
  Avatar,
  Badge,
  EmptyState,
  Field,
  PrimaryButton,
  RoleBadge,
  SecondaryButton,
} from '../components/ui';
import { ListPage } from '../components/Accessible';
import { NoticeBanner, hapticError, hapticSuccess } from '../components/motion';
import { GoogleMapsButton } from '../components/WalkingMap';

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
          {registered ? t('you_are_registered') : t('register_before_checkin')}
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
          title={t('action_view_register')}
          onPress={handleOpen}
          accessibilityLabel={`${t('action_view_register')} ${vihar.title}`}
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
    saveError: 'जतन करता आले नाही. पुन्हा प्रयत्न करा.',
  },
};

const EMPTY_SAINT = { name: '', order: '', city: '', note: '' };

const SaintCard = React.memo(function SaintCard({ saint }) {
  return (
    <View style={styles.card}>
      <View style={styles.personRow}>
        <Avatar name={saint.name} size={56} color={COLORS.primaryDeep} />
        <View style={styles.personGrow}>
          <Text style={styles.personName}>{saint.name}</Text>
          <Text style={styles.secondary}>{saint.order}</Text>
          <View style={styles.metaRow}>
            <Ionicons accessible={false} name="location-outline" size={18} color={COLORS.muted} />
            <Text style={styles.secondary}>{saint.city}</Text>
          </View>
        </View>
      </View>
      {!!saint.note && <Text style={styles.bodyMuted}>{saint.note}</Text>}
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

const AddSaintForm = React.memo(function AddSaintForm({ copy, addSaint }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const [form, setForm] = useState(EMPTY_SAINT);

  const setName = useCallback((value) => setForm((f) => ({ ...f, name: value })), []);
  const setOrder = useCallback((value) => setForm((f) => ({ ...f, order: value })), []);
  const setCity = useCallback((value) => setForm((f) => ({ ...f, city: value })), []);
  const setNote = useCallback((value) => setForm((f) => ({ ...f, note: value })), []);

  const openForm = useCallback(() => {
    setFeedback(null);
    setOpen(true);
  }, []);

  const close = useCallback(() => {
    if (busy) return;
    setOpen(false);
    setFeedback(null);
    setForm(EMPTY_SAINT);
  }, [busy]);

  const save = useCallback(async () => {
    const name = form.name.trim();
    if (!name) {
      hapticError();
      setFeedback({ tone: 'error', text: copy.nameRequired });
      return;
    }
    if (typeof addSaint !== 'function') {
      hapticError();
      setFeedback({ tone: 'error', text: copy.saveError });
      return;
    }
    setBusy(true);
    setFeedback(null);
    const res = await addSaint({
      name,
      order: form.order.trim(),
      city: form.city.trim(),
      note: form.note.trim(),
    });
    setBusy(false);
    if (res && res.ok) {
      hapticSuccess();
      setForm(EMPTY_SAINT);
      setOpen(false);
      setFeedback({ tone: 'ok', text: copy.saved });
    } else {
      hapticError();
      setFeedback({ tone: 'error', text: (res && res.error) || copy.saveError });
    }
  }, [addSaint, copy, form]);

  return (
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
            <Text style={styles.cardTitle}>{copy.formTitle}</Text>
            <Badge text={copy.adminOnly} color={COLORS.primaryDeep} bg={COLORS.creamDeep} />
          </View>

          <Text style={styles.secondary}>{copy.hint}</Text>

          <Field
            label={copy.name}
            value={form.name}
            onChangeText={setName}
            placeholder={copy.namePh}
            maxLength={100}
            autoCapitalize="words"
            editable={!busy}
            accessibilityLabel={copy.name}
          />
          <Field
            label={copy.order}
            value={form.order}
            onChangeText={setOrder}
            placeholder={copy.orderPh}
            maxLength={100}
            editable={!busy}
            accessibilityLabel={copy.order}
          />
          <Field
            label={copy.city}
            value={form.city}
            onChangeText={setCity}
            placeholder={copy.cityPh}
            maxLength={100}
            editable={!busy}
            accessibilityLabel={copy.city}
          />
          <Field
            label={copy.note}
            value={form.note}
            onChangeText={setNote}
            placeholder={copy.notePh}
            maxLength={100}
            editable={!busy}
            accessibilityLabel={copy.note}
          />

          <View style={styles.formActions}>
            <PrimaryButton
              title={busy ? copy.saving : copy.save}
              icon="checkmark"
              onPress={save}
              disabled={busy}
              style={styles.formBtn}
              accessibilityLabel={copy.save}
            />
            <SecondaryButton
              title={copy.cancel}
              onPress={close}
              disabled={busy}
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
});

export function SaintsScreen({ goBack }) {
  const { state, indexes } = useAppData();
  const { currentUser } = useAuth();
  const { language, t, tp } = useI18n();
  const { addSaint } = useAppActions();

  const copy = SAINTS_COPY[language] || SAINTS_COPY.en;
  const admin = !!currentUser && canAdmin(currentUser.role);

  const saints = useMemo(
    () => indexes?.approvedSaints || (state?.saints || []).filter((s) => s.status === 'approved'),
    [indexes?.approvedSaints, state?.saints]
  );

  const sanghs = useMemo(
    () => indexes?.approvedSanghs || (state?.sanghs || []).filter((s) => s.status === 'approved'),
    [indexes?.approvedSanghs, state?.sanghs]
  );

  const items = useMemo(() => {
    const list = [
      {
        id: 'hdr-saints',
        type: 'header',
        title: t('approved_profiles_title'),
        note: tp('profiles', saints.length),
      },
    ];

    if (saints.length === 0) {
      list.push({
        id: 'empty-saints',
        type: 'empty',
        icon: 'person-outline',
        title: t('no_profiles_title'),
      });
    } else {
      for (const s of saints) {
        list.push({ id: `saint-${s.id}`, type: 'saint', saint: s });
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
  }, [saints, sanghs, admin, t, tp]);

  const renderItem = useCallback(({ item }) => {
    switch (item.type) {
      case 'header':
        return <SectionHeaderRow title={item.title} note={item.note} />;
      case 'addForm':
        return <AddSaintForm copy={copy} addSaint={addSaint} />;
      case 'saint':
        return <SaintCard saint={item.saint} />;
      case 'sangh':
        return <SanghCard sangh={item.sangh} coordinatorLine={item.coordinatorLine} />;
      default:
        return <EmptyCardRow icon={item.icon} title={item.title} />;
    }
  }, [copy, addSaint]);

  return (
    <ListPage title={t('saints_title')} goBack={goBack}>
      <FlashList
        data={items}
        renderItem={renderItem}
        keyExtractor={keyById}
        getItemType={typeOfItem}
        ItemSeparatorComponent={ListSeparator}
        contentContainerStyle={styles.listContent}
        extraData={language}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
      />
    </ListPage>
  );
}

const SevakRow = React.memo(function SevakRow({ user }) {
  return (
    <View style={[styles.card, styles.rowCard]}>
      <Avatar name={user.name} size={56} color={COLORS.primaryDeep} />
      <View style={styles.personGrow}>
        <Text style={styles.rowTitle}>{user.name}</Text>
        <Text style={styles.secondary}>{user.city}</Text>
        <RoleBadge role={user.role} />
      </View>
    </View>
  );
});

const renderSevakItem = ({ item }) => <SevakRow user={item} />;

// Module 5 - Sevak Registration list
export function SevaksScreen({ goBack }) {
  const { state } = useAppData();
  const { t, tp, language } = useI18n();

  const sevaks = useMemo(
    () => (state?.users || []).filter(
      (u) =>
        u.status === 'approved' &&
        (u.role === ROLES.SEVAK || u.role === ROLES.SANGH_COORDINATOR)
    ),
    [state?.users]
  );

  const listHeader = useMemo(() => (
    <View style={[styles.card, styles.headerCardGap]}>
      <View style={styles.metaRow}>
        <Ionicons accessible={false} name="people-outline" size={24} color={COLORS.primaryDeep} />
        <Text style={styles.cardTitle}>
          {tp('sevaks_registered', sevaks.length)}
        </Text>
      </View>
      <Text style={styles.secondary}>
        {t('sevaks_privacy_note')}
      </Text>
    </View>
  ), [tp, t, sevaks.length]);

  const listEmpty = useMemo(
    () => <EmptyState icon="people-outline" title={t('no_sevaks_title')} />,
    [t]
  );

  return (
    <ListPage title={t('sevaks_title')} goBack={goBack}>
      <FlashList
        data={sevaks}
        renderItem={renderSevakItem}
        keyExtractor={keyById}
        ListHeaderComponent={listHeader}
        ListEmptyComponent={listEmpty}
        ItemSeparatorComponent={ListSeparator}
        contentContainerStyle={styles.listContent}
        extraData={language}
      />
    </ListPage>
  );
}

const styles = StyleSheet.create({
  // List layout
  listContent: {
    paddingTop: 18,
    paddingBottom: 36,
  },
  listGap: { height: 18 },
  headerCardGap: { marginBottom: 18 },
  addFormWrap: { gap: 18 },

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
