import Text from '../components/AppText';
import React, { useState } from 'react';
import { View, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, FONTS, ROLES, canAdmin, formatDate, todayISO } from '../theme';
import { useApp } from '../store/AppContext';
import {
  Avatar,
  Badge,
  EmptyState,
  Field,
  PrimaryButton,
  RoleBadge,
  SecondaryButton,
} from '../components/ui';
import { Page } from '../components/Accessible';
import { GoogleMapsButton } from '../components/WalkingMap';

// Mistral editorial palette (DESIGN.md): ink on cream/white panels,
// primaryDeep orange for icons and actions (see ViharScreens note).
const countLabel = (n, one, many) => `${n} ${n === 1 ? one : many}`;

function IconCircle({ name, size = 52, tone = 'cream' }) {
  const green = tone === 'green';
  return (
    <View
      style={[
        styles.iconCircle,
        {
          width: size,
          height: size,
          borderRadius: 8,
          backgroundColor: green ? COLORS.greenBg : COLORS.cream,
          borderColor: green ? '#BBF7D0' : COLORS.border,
        },
      ]}
    >
      <Ionicons
        name={name}
        size={Math.round(size * 0.48)}
        color={green ? COLORS.green : COLORS.primaryDeep}
      />
    </View>
  );
}

// Module 7 - Attendance
export function AttendanceScreen({ goBack, fromTab, navigate }) {
  const { state, currentUser, markAttendance, isRegistered, t, tp, language } = useApp();
  const [msg, setMsg] = useState(null);
  const today = todayISO();
  const approved = state.vihars.filter((v) => v.approvalStatus === 'approved' && v.status !== 'completed');
  const history = state.attendance
    .filter((a) => a.userId === currentUser.id)
    .sort((a, b) => b.date.localeCompare(a.date));

  const checkIn = async (viharId) => {
    const res = await markAttendance(viharId);
    setMsg(
      res.ok
        ? { tone: 'ok', text: t('checked_in_saved_msg') }
        : { tone: 'error', text: res.error }
    );
  };

  return (
    <Page title={t('attendance_title')} goBack={fromTab ? undefined : goBack}>
      {!!msg && (
        <View accessibilityLiveRegion="polite" style={[styles.banner, msg.tone === 'ok' ? styles.bannerOk : styles.bannerError]}>
          <Ionicons
            name={msg.tone === 'ok' ? 'checkmark-circle' : 'alert-circle'}
            size={24}
            color={msg.tone === 'ok' ? COLORS.green : '#991B1B'}
          />
          <Text
            style={[styles.bannerText, { color: msg.tone === 'ok' ? COLORS.green : '#991B1B' }]}
          >
            {msg.text}
          </Text>
        </View>
      )}

      <View style={styles.sectionHead}>
        <Text style={styles.sectionTitle}>{t('checkin_arrive_title')}</Text>
        <Text style={styles.sectionNote}>{formatDate(today, language)}</Text>
      </View>

      {approved.length === 0 && (
        <EmptyState
          icon="calendar-outline"
          title={t('no_vihar_checkin_title')}
        />
      )}

      {approved.map((v) => {
        const todayRec = state.attendance.find(
          (a) => a.viharId === v.id && a.userId === currentUser.id && a.date === today
        );
        const registered = isRegistered(v.id, currentUser.id);
        return (
          <View key={v.id} style={styles.card}>
            <View style={styles.cardTop}>
              <Text style={styles.cardTitle}>{v.title}</Text>
              <Badge
                text={v.status === 'active' ? t('status_in_progress') : t('status_upcoming')}
                color={v.status === 'active' ? COLORS.green : COLORS.ink}
                bg={v.status === 'active' ? COLORS.greenBg : COLORS.creamDeep}
              />
            </View>

            <View style={styles.metaRow}>
              <Ionicons name="calendar-outline" size={20} color={COLORS.muted} />
              <Text style={styles.secondary}>
                {t('date_range', { start: formatDate(v.startDate, language), end: formatDate(v.endDate, language) })}
              </Text>
            </View>

            <View style={styles.metaRow}>
              <Ionicons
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
            ) : registered && v.status !== 'active' ? (
              <Text style={styles.secondary}>{t('checkin_opens_on', { date: formatDate(v.startDate, language) })}</Text>
            ) : registered ? (
              <PrimaryButton
                title={t('check_in_now_btn')}
                icon="checkmark"
                onPress={() => checkIn(v.id)}
                accessibilityLabel={`${t('check_in_now_btn')} ${v.title}`}
                style={styles.actionBtn}
              />
            ) : (
              <SecondaryButton
                title={t('action_view_register')}
                onPress={() => navigate('viharDetail', { viharId: v.id })}
                accessibilityLabel={`${t('action_view_register')} ${v.title}`}
                style={styles.secondaryAction}
              />
            )}

            <View style={styles.cardActions}>
              <GoogleMapsButton vihar={v} compact />
            </View>
          </View>
        );
      })}

      <View style={styles.sectionHead}>
        <Text style={styles.sectionTitle}>{t('your_history_title')}</Text>
        <Text style={styles.sectionNote}>{tp('days_saved', history.length)}</Text>
      </View>

      {history.length === 0 && (
        <EmptyState
          icon="time-outline"
          title={t('no_checkins_title')}
        />
      )}

      {history.map((a) => {
        const v = state.vihars.find((x) => x.id === a.viharId);
        return (
          <View key={a.id} style={[styles.card, styles.rowCard]}>
            <IconCircle
              name={a.verified ? 'shield-checkmark' : 'time-outline'}
              size={46}
              tone={a.verified ? 'green' : 'cream'}
            />
            <View style={styles.grow}>
              <Text style={styles.rowTitle}>{v ? v.title : t('vihar_seva_word')}</Text>
              <Text style={styles.secondary}>
                {formatDate(a.date, language)}
                {a.punctual ? ` · ${t('on_time_word')}` : ''}
              </Text>
              <Text style={a.verified ? styles.historyVerified : styles.historyAwaiting}>
                {t(a.verified ? 'marked_present_word' : 'awaiting_admin')}
              </Text>
            </View>
          </View>
        );
      })}
    </Page>
  );
}

// Module 8 - Notifications / Announcements
export function NotificationsScreen({ goBack, fromTab }) {
  const { state, userById, t, language } = useApp();
  const items = [...state.announcements].sort((a, b) =>
    String(b.createdAt).localeCompare(String(a.createdAt))
  );

  return (
    <Page title={t('notifications_title')} goBack={fromTab ? undefined : goBack}>

      {items.length === 0 && (
        <EmptyState
          icon="notifications-outline"
          title={t('no_updates_title')}
        />
      )}

      {items.map((a) => {
        const author = userById(a.createdBy);
        return (
          <View key={a.id} style={styles.card}>
            <View style={styles.cardTop}>
              <Badge text={a.audience || t('all_sevaks_word')} color={COLORS.ink} bg={COLORS.creamDeep} />
              <Text style={styles.secondary}>{formatDate(a.createdAt, language)}</Text>
            </View>
            <Text style={styles.cardTitle}>{a.title}</Text>
            <Text style={styles.body}>{a.body}</Text>
            <View style={styles.metaRow}>
              <Ionicons name="person-circle-outline" size={20} color={COLORS.muted} />
              <Text style={styles.secondary}>
                {t('shared_by', { name: author ? author.name : t('sangh_office_word') })}
              </Text>
            </View>
          </View>
        );
      })}
    </Page>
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

export function SaintsScreen({ goBack }) {
  const { state, currentUser, language, addSaint, t, tp } = useApp();
  const copy = SAINTS_COPY[language] || SAINTS_COPY.en;
  const admin = !!currentUser && canAdmin(currentUser.role);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const [form, setForm] = useState(EMPTY_SAINT);
  const saints = state.saints.filter((s) => s.status === 'approved');
  const sanghs = state.sanghs.filter(s => s.status === 'approved');

  const setField = (key) => (value) => setForm((f) => ({ ...f, [key]: value }));

  const close = () => {
    if (busy) return;
    setOpen(false);
    setFeedback(null);
    setForm(EMPTY_SAINT);
  };

  const save = async () => {
    const name = form.name.trim();
    if (!name) {
      setFeedback({ tone: 'error', text: copy.nameRequired });
      return;
    }
    if (typeof addSaint !== 'function') {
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
      setForm(EMPTY_SAINT);
      setOpen(false);
      setFeedback({ tone: 'ok', text: copy.saved });
    } else {
      setFeedback({ tone: 'error', text: (res && res.error) || copy.saveError });
    }
  };

  return (
    <Page title={t('saints_title')} goBack={goBack}>

      <View style={styles.sectionHead}>
        <Text style={styles.sectionTitle}>{t('approved_profiles_title')}</Text>
        <Text style={styles.sectionNote}>{tp('profiles', saints.length)}</Text>
      </View>

      {saints.length === 0 && (
        <EmptyState
          icon="person-outline"
          title={t('no_profiles_title')}
        />
      )}

      {saints.map((s) => (
        <View key={s.id} style={styles.card}>
          <View style={styles.personRow}>
            <Avatar name={s.name} size={56} color={COLORS.primaryDeep} />
            <View style={styles.personGrow}>
              <Text style={styles.personName}>{s.name}</Text>
              <Text style={styles.secondary}>{s.order}</Text>
              <View style={styles.metaRow}>
                <Ionicons name="location-outline" size={18} color={COLORS.muted} />
                <Text style={styles.secondary}>{s.city}</Text>
              </View>
            </View>
          </View>
          {!!s.note && <Text style={styles.bodyMuted}>{s.note}</Text>}
        </View>
      ))}

      {admin && (
        <>
          {!!feedback && (
            <View
              accessibilityLiveRegion="polite"
              style={[styles.banner, feedback.tone === 'ok' ? styles.bannerOk : styles.bannerError]}>
              <Ionicons
                name={feedback.tone === 'ok' ? 'checkmark-circle' : 'alert-circle'}
                size={24}
                color={feedback.tone === 'ok' ? COLORS.green : '#991B1B'}
              />
              <Text
                style={[styles.bannerText, { color: feedback.tone === 'ok' ? COLORS.green : '#991B1B' }]}>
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
                onChangeText={setField('name')}
                placeholder={copy.namePh}
                maxLength={100}
                autoCapitalize="words"
                editable={!busy}
                accessibilityLabel={copy.name}
              />
              <Field
                label={copy.order}
                value={form.order}
                onChangeText={setField('order')}
                placeholder={copy.orderPh}
                maxLength={100}
                editable={!busy}
                accessibilityLabel={copy.order}
              />
              <Field
                label={copy.city}
                value={form.city}
                onChangeText={setField('city')}
                placeholder={copy.cityPh}
                maxLength={100}
                editable={!busy}
                accessibilityLabel={copy.city}
              />
              <Field
                label={copy.note}
                value={form.note}
                onChangeText={setField('note')}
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
              onPress={() => { setFeedback(null); setOpen(true); }}
            />
          )}
        </>
      )}

      <View style={styles.sectionHead}>
        <Text style={styles.sectionTitle}>{t('sanghs_title')}</Text>
        <Text style={styles.sectionNote}>{tp('sangh_count', sanghs.length)}</Text>
      </View>

      {sanghs.map((s) => (
        <View key={s.id} style={styles.card}>
          <View style={styles.personRow}>
            <IconCircle name="business-outline" size={56} />
            <View style={styles.personGrow}>
              <Text style={styles.personName}>{s.name}</Text>
              <Text style={styles.secondary}>
                {s.city}, {s.state}
              </Text>
            </View>
          </View>
          <Text style={styles.secondary}>{t('coordinator_line', { name: s.coordinator })}</Text>
        </View>
      ))}
    </Page>
  );
}

// Module 5 - Sevak Registration list
export function SevaksScreen({ goBack }) {
  const { state, t, tp } = useApp();
  const sevaks = state.users.filter(
    (u) =>
      u.status === 'approved' &&
      (u.role === ROLES.SEVAK || u.role === ROLES.SANGH_COORDINATOR)
  );

  return (
    <Page title={t('sevaks_title')} goBack={goBack}>
      <View style={styles.card}>
        <View style={styles.metaRow}>
          <Ionicons name="people-outline" size={24} color={COLORS.primaryDeep} />
          <Text style={styles.cardTitle}>
            {tp('sevaks_registered', sevaks.length)}
          </Text>
        </View>
        <Text style={styles.secondary}>
          {t('sevaks_privacy_note')}
        </Text>
      </View>

      {sevaks.length === 0 && (
        <EmptyState
          icon="people-outline"
          title={t('no_sevaks_title')}
        />
      )}

      {sevaks.map((u) => (
        <View key={u.id} style={[styles.card, styles.rowCard]}>
          <Avatar name={u.name} size={56} color={COLORS.primaryDeep} />
          <View style={styles.personGrow}>
            <Text style={styles.rowTitle}>{u.name}</Text>
            <Text style={styles.secondary}>{u.city}</Text>
            <RoleBadge role={u.role} />
          </View>
        </View>
      ))}
    </Page>
  );
}

const styles = StyleSheet.create({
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
  iconCircle: { alignItems: 'center', justifyContent: 'center', borderWidth: 1 },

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
