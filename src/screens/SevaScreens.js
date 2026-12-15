import React, { useState } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, FONTS, ROLES, formatDate, todayISO } from '../theme';
import { useApp } from '../store/AppContext';
import {
  Avatar,
  Badge,
  EmptyState,
  PrimaryButton,
  RoleBadge,
  SecondaryButton,
} from '../components/ui';
import { Page } from '../components/Accessible';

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
          body={t('no_vihar_checkin_body')}
        />
      )}

      {approved.map((v) => {
        const done = state.attendance.some(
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

            {done ? (
              <View style={styles.doneBox}>
                <Ionicons name="checkmark-circle" size={24} color={COLORS.green} />
                <Text style={styles.doneText}>{t('checked_in_today')}</Text>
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
          body={t('no_checkins_body')}
        />
      )}

      {history.map((a) => {
        const v = state.vihars.find((x) => x.id === a.viharId);
        return (
          <View key={a.id} style={[styles.card, styles.rowCard]}>
            <IconCircle name="checkmark" size={46} tone="green" />
            <View style={styles.grow}>
              <Text style={styles.rowTitle}>{v ? v.title : t('vihar_seva_word')}</Text>
              <Text style={styles.secondary}>
                {formatDate(a.date, language)}
                {a.punctual ? ` · ${t('on_time_word')}` : ''}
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
          body={t('no_updates_body')}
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

// Module 4 - Sadhu-Sadhviji (approved info only)
export function SaintsScreen({ goBack }) {
  const { state, t, tp } = useApp();
  const saints = state.saints.filter((s) => s.status === 'approved');
  const sanghs = state.sanghs.filter(s => s.status === 'approved');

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
          body={t('no_profiles_body')}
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
          body={t('no_sevaks_body')}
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
  doneText: {
    flexShrink: 1,
    fontFamily: FONTS.bold,
    fontSize: 18,
    lineHeight: 25,
    color: COLORS.green,
  },
});
