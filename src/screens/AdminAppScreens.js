import { GoogleMapsButton, RoutePreview } from '../components/WalkingMap';
import Text from '../components/AppText';
import { EditProfileScreen, ProfileScreen } from './AdminProfileScreens';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, BackHandler, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import TabShell from '../components/TabShell';
import { Ionicons } from '@expo/vector-icons';
import { Page } from '../components/Accessible';
import { Avatar, EmptyState, Field, PrimaryButton, SecondaryButton, StatCard } from '../components/ui';
import { PosterSheet } from '../components/Poster';
import { AuthedImage } from '../components/AuthedImage';
import { pickPhotoDataUrl } from '../services/media';
import { MemberScreen, PublishScreen } from './AdminScreens';
import { AttendanceScreen, NotificationsScreen, SaintsScreen, SevaksScreen } from './SevaScreens';
import { HistoryScreen, Top3Screen } from './RecognitionScreens';
import { useApp } from '../store/AppContext';
import { COLORS, FONTS, formatDate, todayISO } from '../theme';

// The admin does not use the member app with an extra button. Admins get
// their own shell and their own screens — Dashboard / Vihars / Add / People
// / Admin — built around publishing a Vihar and following its roster.
// Members keep Home / Vihar / Top 3 / Profile (see App.js).
// Mistral tokens (DESIGN.md); no bottom stripe, no Alerts button.

const STATUS = {
  active: { labelKey: 'status_in_progress', bg: COLORS.greenBg, fg: COLORS.green },
  completed: { labelKey: 'status_completed', bg: COLORS.creamDeep, fg: COLORS.muted },
  planned: { labelKey: 'status_upcoming', bg: COLORS.redBg, fg: COLORS.primaryDeep },
};

const START_SLOTS = {
  morning: { labelKey: 'slot_morning', icon: 'sunny-outline' },
  afternoon: { labelKey: 'slot_afternoon', icon: 'partly-sunny-outline' },
  evening: { labelKey: 'slot_evening', icon: 'moon-outline' },
};

function sadhuSummary(v, tp) {
  return [
    String(v.sadhuName || '').trim(),
    v.sadhuCount > 0 ? tp('sadhu_count_value', v.sadhuCount) : '',
  ].filter(Boolean).join(' · ');
}

function sadhviSummary(v, tp) {
  return [
    String(v.sadhviName || '').trim(),
    v.sadhviCount > 0 ? tp('sadhvi_count_value', v.sadhviCount) : '',
  ].filter(Boolean).join(' · ');
}

const ROLE_KEYS = {
  'Super Admin': 'role_super_admin', 'State Admin': 'role_state_admin',
  'City Coordinator': 'role_city_coordinator', 'Sangh Coordinator': 'role_sangh_coordinator',
  'Vihar Sevak': 'role_sevak', 'General User': 'role_general',
};

function statusOf(v) {
  if (v.status && STATUS[v.status]) return STATUS[v.status];
  const today = todayISO();
  if (v.endDate && v.endDate < today) return STATUS.completed;
  if (v.startDate && v.startDate <= today) return STATUS.active;
  return STATUS.planned;
}

function statusKeyOf(v) {
  if (v.status && STATUS[v.status]) return v.status;
  const today = todayISO();
  if (v.endDate && v.endDate < today) return 'completed';
  if (v.startDate && v.startDate <= today) return 'active';
  return 'planned';
}

function countsFor(state, viharId) {
  const registered = state.registrations.filter(r => r.viharId === viharId).length;
  const attended = new Set(state.attendance.filter(a => a.viharId === viharId).map(a => a.userId)).size;
  return { registered, attended };
}

function AdminChip() {
  const { t } = useApp();
  return (
    <View style={s.chip} accessible={false}>
      <Ionicons name="shield-checkmark-outline" size={16} color={COLORS.primaryDeep} />
      <Text style={s.chipText}>{t('admin_word')}</Text>
    </View>
  );
}

function ViharManageRow({ v, state, currentUser, onPress }) {
  const { t, tp, language } = useApp();
  const status = statusOf(v);
  const { registered, attended } = countsFor(state, v.id);
  const mine = v.createdBy === currentUser?.id;
  const sadhuValue = sadhuSummary(v, tp);
  const sadhviValue = sadhviSummary(v, tp);
  const sadhuLine = sadhuValue ? `${t('sadhu_section_title')}: ${sadhuValue}` : '';
  const sadhviLine = sadhviValue ? `${t('sadhvi_section_title')}: ${sadhviValue}` : '';
  const slot = START_SLOTS[v.startSlot] || null;
  const slotLabel = slot ? t(slot.labelKey) : '';
  return (
    <Pressable accessibilityRole="button"
      accessibilityLabel={[
        v.title,
        t(status.labelKey),
        sadhuLine,
        sadhviLine,
        slotLabel,
        t('regs_attended_line', { regs: registered, att: attended }),
        mine ? t('you_published_participant') : '',
      ].filter(Boolean).join(', ')}
      onPress={onPress}
      style={({ pressed }) => [s.card, pressed && s.pressed]}>
      <View style={s.viharTop}>
        <Text style={s.viharTitle}>{v.title}</Text>
        <View style={[s.statusChip, { backgroundColor: status.bg }]}>
          <Text style={[s.statusChipText, { color: status.fg }]}>{t(status.labelKey)}</Text>
        </View>
      </View>
      {!!sadhuLine && (
        <View style={s.sadhuMetaRow}>
          <Ionicons accessible={false} name="person-outline" size={18} color={COLORS.primaryDeep} style={s.sadhuMetaIcon} />
          <Text style={s.sadhuMetaText}>{sadhuLine}</Text>
        </View>
      )}
      {!!sadhviLine && (
        <View style={s.sadhuMetaRow}>
          <Ionicons accessible={false} name="flower-outline" size={18} color={COLORS.primaryDeep} style={s.sadhuMetaIcon} />
          <Text style={s.sadhuMetaText}>{sadhviLine}</Text>
        </View>
      )}
      {!!slot && (
        <View style={s.sadhuMetaRow}>
          <Ionicons accessible={false} name={slot.icon} size={18} color={COLORS.primaryDeep} style={s.sadhuMetaIcon} />
          <Text style={s.meta}>{slotLabel}</Text>
        </View>
      )}
      <Text style={s.meta}>{formatDate(v.startDate, language)} – {formatDate(v.endDate, language)} · {v.distanceKm} km</Text>
      <Text style={s.body}>{t('regs_attended_line', { regs: registered, att: attended })}</Text>
      {mine && (
        <View style={s.youRow}>
          <Ionicons accessible={false} name="checkmark-circle" size={20} color={COLORS.green} />
          <Text style={s.youText}>{t('you_published_participant')}</Text>
        </View>
      )}
    </Pressable>
  );
}

export function AdminDashboardScreen({ navigate }) {
  const { state, currentUser, t, tp, language } = useApp();
  const today = todayISO();
  const byStart = [...state.vihars].sort((a, b) => String(a.startDate).localeCompare(String(b.startDate)));
  const featured = byStart.find(v => statusKeyOf(v) === 'active') || byStart.find(v => statusKeyOf(v) === 'planned');
  const featuredStatus = featured ? statusOf(featured) : null;
  const featuredCounts = featured ? countsFor(state, featured.id) : null;
  const featuredSadhuValue = featured ? sadhuSummary(featured, tp) : '';
  const featuredSadhviValue = featured ? sadhviSummary(featured, tp) : '';
  const featuredSadhuLine = featuredSadhuValue ? `${t('sadhu_section_title')}: ${featuredSadhuValue}` : '';
  const featuredSadhviLine = featuredSadhviValue ? `${t('sadhvi_section_title')}: ${featuredSadhviValue}` : '';
  const featuredSlot = featured ? (START_SLOTS[featured.startSlot] || null) : null;
  const firstName = String(currentUser?.name || '').trim().split(' ')[0];
  return (
    <Page title={t('dashboard_title')} right={<AdminChip />}>
      <View style={s.heroCard}>
        <Text style={s.heroTitle} accessibilityRole="header">{[t('jai_jinendra'), firstName].filter(Boolean).join(', ')}</Text>
      </View>

      <View style={s.statsRow}>
        <StatCard value={state.vihars.length} label={t('stat_published_word')} icon="footsteps-outline" />
        <StatCard value={state.registrations.length} label={t('stat_registered_word')} icon="people-outline" />
        <StatCard value={new Set(state.attendance.map(a => a.viharId + ':' + a.userId)).size} label={t('stat_checked_in_word')} icon="checkmark-circle-outline" />
      </View>

      {featured ? (
        <View style={s.card}>
          <View style={s.viharTop}>
            <Text style={s.sectionTitleSmall}>{statusKeyOf(featured) === 'active' ? t('home_active_vihar') : t('home_next_vihar')}</Text>
            <View style={[s.statusChip, { backgroundColor: featuredStatus.bg }]}>
              <Text style={[s.statusChipText, { color: featuredStatus.fg }]}>{t(featuredStatus.labelKey)}</Text>
            </View>
          </View>
          <Text style={s.viharTitle}>{featured.title}</Text>
          {!!featuredSadhuLine && (
            <View style={s.sadhuMetaRow}>
              <Ionicons accessible={false} name="person-outline" size={18} color={COLORS.primaryDeep} style={s.sadhuMetaIcon} />
              <Text style={s.sadhuMetaText}>{featuredSadhuLine}</Text>
            </View>
          )}
          {!!featuredSadhviLine && (
            <View style={s.sadhuMetaRow}>
              <Ionicons accessible={false} name="flower-outline" size={18} color={COLORS.primaryDeep} style={s.sadhuMetaIcon} />
              <Text style={s.sadhuMetaText}>{featuredSadhviLine}</Text>
            </View>
          )}
          {!!featuredSlot && (
            <View style={s.sadhuMetaRow}>
              <Ionicons accessible={false} name={featuredSlot.icon} size={18} color={COLORS.primaryDeep} style={s.sadhuMetaIcon} />
              <Text style={s.meta}>{t(featuredSlot.labelKey)}</Text>
            </View>
          )}
          <Text style={s.meta}>{formatDate(featured.startDate, language)} – {formatDate(featured.endDate, language)} · {t('route_line', { start: featured.startCity, dest: featured.destination, km: featured.distanceKm })}</Text>
          <Text style={s.body}>{t('regs_attended_line', { regs: featuredCounts.registered, att: featuredCounts.attended })}</Text>
          <PrimaryButton title={t('manage_this_vihar_btn')} icon="construct-outline"
            onPress={() => navigate('manage', { viharId: featured.id })} />
        </View>
      ) : (
        <EmptyState icon="footsteps-outline" title={t('home_empty_title')} />
      )}

      {state.vihars.length > 0 && (
        <>
          <Text style={s.heading} accessibilityRole="header">{t('recently_published_title')}</Text>
          {state.vihars.slice(0, 3).map(v => (
            <ViharManageRow key={v.id} v={v} state={state} currentUser={currentUser}
              onPress={() => navigate('manage', { viharId: v.id })} />
          ))}
        </>
      )}
    </Page>
  );
}

const FILTERS = [
  { key: 'all', labelKey: 'filter_all_word' },
  { key: 'planned', labelKey: 'status_upcoming' },
  { key: 'active', labelKey: 'status_active' },
  { key: 'completed', labelKey: 'filter_done_word' },
];

export function AdminViharsScreen({ navigate }) {
  const { state, currentUser, t } = useApp();
  const { width } = useWindowDimensions();
  const compactFilter = width < 360;
  const [filter, setFilter] = useState('all');
  const shown = filter === 'all' ? state.vihars : state.vihars.filter(v => statusKeyOf(v) === filter);
  return (
    <Page title={t('manage_vihars_title')} right={<AdminChip />}>
      <View style={s.switch}>
        {FILTERS.map(f => {
          const selected = filter === f.key;
          return (
            <Pressable key={f.key} accessibilityRole="tab" accessibilityState={{ selected }}
              accessibilityLabel={t(f.labelKey)} onPress={() => setFilter(f.key)}
              style={({ pressed }) => [s.option, selected && s.selected, pressed && s.pressed]}>
              <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}
                style={[s.choice, { fontSize: compactFilter ? 13 : 15 }, selected && s.on]}>{t(f.labelKey)}</Text>
            </Pressable>
          );
        })}
      </View>
      <Text style={s.heading} accessibilityRole="header">{t('vihars_count_title', { count: shown.length })}</Text>
      {shown.length === 0 && (
        filter === 'all'
          ? <EmptyState icon="footsteps-outline" title={t('no_vihars_admin_title')} />
          : <EmptyState icon="footsteps-outline" title={t('no_vihars_filter_title')} />
      )}
      {shown.map(v => (
        <ViharManageRow key={v.id} v={v} state={state} currentUser={currentUser}
          onPress={() => navigate('manage', { viharId: v.id })} />
      ))}
    </Page>
  );
}

export function AdminPeopleScreen({ navigate }) {
  const { state, currentUser, t, tp } = useApp();
  const [query, setQuery] = useState('');
  const results = state.users.filter(u => [u.name, u.city, u.mobile].join(' ').toLowerCase().includes(query.trim().toLowerCase()));
  return (
    <Page title={t('tab_people_word')} right={<AdminChip />}>
      <Text style={s.body}>{t('people_intro_body')}</Text>
      <Field label={t('find_member_label')} placeholder={t('find_member_placeholder')} value={query} onChangeText={setQuery} />
      <Text style={s.heading} accessibilityRole="header">{t('members_count_title', { count: results.length })}</Text>
      {results.length === 0 && <EmptyState icon="people-outline" title={t('no_members_title')} />}
      {results.map(u => {
        const joined = state.registrations.filter(r => r.userId === u.id).length;
        const attended = state.attendance.filter(a => a.userId === u.id).length;
        return (
          <Pressable key={u.id} accessibilityRole="button"
            accessibilityLabel={`${u.name}, ${tp('vihar_joined', joined)}, ${tp('checkins_count', attended)}`}
            onPress={() => navigate('member', { userId: u.id })}
            style={({ pressed }) => [s.card, s.row, pressed && s.pressed]}>
            <Avatar name={u.name} size={48} color={COLORS.primaryDeep} />
            <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
              <Text style={s.rowTitle}>{u.name}{u.id === currentUser?.id ? ` · ${t('you_suffix')}` : ''}</Text>
              <Text style={s.meta}>{[u.city, ROLE_KEYS[u.role] ? t(ROLE_KEYS[u.role]) : u.role].filter(Boolean).join(' · ')}</Text>
              <Text style={s.body}>{joined} {t('joined_word')} · {tp('checkins_count', attended)}</Text>
            </View>
            <Ionicons accessible={false} name="chevron-forward" color={COLORS.primaryDeep} size={26} />
          </Pressable>
        );
      })}
    </Page>
  );
}

function ManageRow({ icon, label, value }) {
  return (
    <View style={s.manageRow}>
      <Ionicons accessible={false} name={icon} size={24} color={COLORS.primaryDeep} style={s.manageIcon} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={s.manageLabel}>{label}</Text>
        <Text style={s.manageValue}>{value}</Text>
      </View>
    </View>
  );
}

export function AdminViharManageScreen({ viharId, navigate, goBack }) {
  const { state, currentUser, userById, sanghById, isRegistered, registerForVihar, withdrawRegistration, removeParticipant,
    markAttendance, setPresent, deleteVihar, photoSource, uploadPhoto, removePhoto, t, tp, language } = useApp();
  const v = state.vihars.find((x) => x.id === viharId && x.approvalStatus === 'approved');
  const [feedback, setFeedback] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [posterOpen, setPosterOpen] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoNote, setPhotoNote] = useState(null);

  async function addGroupPhoto() {
    if (photoBusy || !v) return;
    setPhotoNote(null);
    const picked = await pickPhotoDataUrl();
    if (picked.canceled) return;
    if (picked.error === 'permission') return Alert.alert(t('group_photo_title'), t('group_photo_permission'));
    if (picked.error === 'too-large') return Alert.alert(t('group_photo_title'), t('group_photo_too_large'));
    setPhotoBusy(true);
    const result = await uploadPhoto(v.id, picked.dataUrl);
    setPhotoBusy(false);
    if (!result.ok) Alert.alert(t('group_photo_title'), result.error || t('group_photo_failed'));
    else setPhotoNote(t('group_photo_saved'));
  }

  function confirmRemovePhoto() {
    Alert.alert(t('group_photo_title'), t('group_photo_remove_confirm'), [
      { text: t('cancel'), style: 'cancel' },
      { text: t('group_photo_remove'), style: 'destructive', onPress: async () => {
        setPhotoBusy(true);
        const result = await removePhoto(v.id);
        setPhotoBusy(false);
        if (!result.ok) Alert.alert(t('group_photo_title'), result.error || t('group_photo_failed'));
      } },
    ]);
  }
  function confirmDelete() {
    Alert.alert(t('delete_vihar'), t('delete_warning', { name: v.title }), [
      { text: t('cancel'), style: 'cancel' },
      { text: t('delete_vihar'), style: 'destructive', onPress: async () => {
        setDeleting(true);
        const result = await deleteVihar(v.id);
        setDeleting(false);
        if (result.ok) goBack();
        else Alert.alert(t('delete_vihar'), result.error);
      } },
    ]);
  }
  if (!v) {
    return (
      <Page title={t('manage_vihar_title')} goBack={goBack}>
        <EmptyState icon="footsteps-outline" title={t('vihar_not_found_title')} body={t('vihar_not_found_admin_body')} />
      </Page>
    );
  }
  const status = statusOf(v);
  const isOrganiser = !!v.createdBy && v.createdBy === currentUser.id;
  const registered = isRegistered(v.id, currentUser.id);
  const ended = statusKeyOf(v) === 'completed';
  const todayAttended = state.attendance.some(a => a.viharId === v.id && a.userId === currentUser.id && a.date === todayISO());
  const hasVerifiedSelfAtt = state.attendance.some(a => a.viharId === v.id && a.userId === currentUser.id && a.verified);
  const roster = state.registrations.filter(r => r.viharId === v.id).map(r => userById(r.userId)).filter(Boolean);
  const active = statusKeyOf(v) === 'active';
  const records = new Map(state.attendance.filter(a => a.viharId === v.id && (!active || a.date === todayISO()))
    .sort((a,b) => Number(a.verified) - Number(b.verified)).map(a => [a.userId, a]));
  const presentCount = roster.filter(p => records.get(p.id)?.verified).length;
  // Poster counts every attendance row for this Vihar (admin-marked or self
  // check-in), not just today's, so a finished Vihar shows the full picture.
  const posterFor = vihar => {
    const presentIds = new Set(state.attendance.filter(a => a.viharId === vihar.id).map(a => a.userId));
    const present = roster.filter(p => presentIds.has(p.id));
    const absent = roster.filter(p => !presentIds.has(p.id));
    const statusKey = statusKeyOf(vihar);
    const sameDay = !vihar.endDate || vihar.startDate === vihar.endDate;
    const dates = sameDay
      ? formatDate(vihar.startDate, language)
      : t('date_range', { start: formatDate(vihar.startDate, language), end: formatDate(vihar.endDate, language) });
    const statusBadgeKey = statusKey === 'completed'
      ? 'poster_status_completed'
      : statusKey === 'active'
        ? 'poster_status_active'
        : 'poster_status_planned';
    const slotInfo = START_SLOTS[vihar.startSlot] || null;
    return {
      title: vihar.title,
      sadhuName: vihar.sadhuName || '',
      sadhuCount: vihar.sadhuCount || 0,
      sadhviName: vihar.sadhviName || '',
      sadhviCount: vihar.sadhviCount || 0,
      startSlotLabel: slotInfo ? t(slotInfo.labelKey) : '',
      route: t('route_line', { start: vihar.startCity, dest: vihar.destination, km: vihar.distanceKm }),
      startCity: vihar.startCity,
      destination: vihar.destination,
      distanceKm: vihar.distanceKm,
      daysCount: (vihar.routeSegments || []).length || 1,
      sanghName: sanghById(vihar.sanghId)?.name || '',
      dates,
      status: statusKey,
      registered: roster.length,
      present: present.length,
      absent: absent.length,
      presentNames: present.map(p => p.name),
      absentNames: absent.map(p => p.name),
      labels: {
        jai: t('jai_jinendra'),
        tagline: t('poster_tagline'),
        statusBadge: t(statusBadgeKey),
        sadhuLabel: t('poster_sadhu_label'),
        sadhuCountBadge: vihar.sadhuCount > 0 ? tp('sadhu_count_value', vihar.sadhuCount) : '',
        sadhviLabel: t('poster_sadhvi_label'),
        sadhviCountBadge: vihar.sadhviCount > 0 ? tp('sadhvi_count_value', vihar.sadhviCount) : '',
        from: t('poster_from'),
        to: t('poster_to'),
        route: t('poster_route_word'),
        kmUnit: t('poster_km_unit'),
        registered: t('poster_registered'),
        present: t('poster_present'),
        absent: t('poster_absent'),
        presentHeading: t('poster_present_heading'),
        absentHeading: t('poster_absent_heading'),
        attendanceRate: t('poster_attendance_rate'),
        fullAttendance: t('poster_full_attendance'),
        moreWord: t('poster_more_word'),
        people: t('poster_people_word'),
        nonePresent: t('poster_none_present'),
      },
    };
  };
  function updateAttendance(person, present) {
    const save = async () => {
      setFeedback({ busy: true, ok: true });
      const result = await setPresent(v.id, person.id, present);
      setFeedback(null);
      if (!result.ok) Alert.alert(t('attendance_title'), result.error);
    };
    if (present) return save();
    Alert.alert(t('undo_present'), person.name, [
      { text: t('cancel'), style: 'cancel' },
      { text: t('undo_present'), style: 'destructive', onPress: save },
    ]);
  }
  const totalKm = v.distanceKm;
  const sadhuLine = sadhuSummary(v, tp);
  const sadhviLine = sadhviSummary(v, tp);
  const slotInfo = START_SLOTS[v.startSlot] || null;
  const assemblyText = [slotInfo ? t(slotInfo.labelKey) : '', String(v.schedule || '').trim()].filter(Boolean).join(' · ');
  const isErrorMsg = feedback && !feedback.ok;
  const isOkMsg = feedback && feedback.ok && !feedback.busy && !!feedback.message;
  async function act(action) {
    setFeedback({ busy: true, ok: true });
    const result = await action(v.id);
    setFeedback(result.ok ? null : result);
  }
  function confirmWithdrawSelf() {
    Alert.alert(t('withdraw_title'), t('withdraw_confirm', { name: v.title }), [
      { text: t('cancel'), style: 'cancel' },
      {
        text: t('withdraw_confirm_btn'),
        style: 'destructive',
        onPress: async () => {
          setFeedback({ busy: true, ok: true });
          const result = await withdrawRegistration(v.id);
          setFeedback(result.ok ? { ok: true, message: t('withdrawn_msg') } : result);
        },
      },
    ]);
  }
  function confirmRemoveParticipant(p) {
    Alert.alert(t('remove_participant_title'), t('remove_participant_confirm', { name: p.name }), [
      { text: t('cancel'), style: 'cancel' },
      {
        text: t('remove_participant_confirm_btn'),
        style: 'destructive',
        onPress: async () => {
          setFeedback({ busy: true, ok: true });
          const result = await removeParticipant(v.id, p.id);
          setFeedback(null);
          if (!result.ok) Alert.alert(t('remove_participant_title'), result.error);
        },
      },
    ]);
  }
  return (
    <Page title={t('manage_vihar_title')} goBack={goBack} right={<AdminChip />}>
      <View style={s.card}>
        <View style={s.viharTop}>
          <Text style={s.viharTitle}>{v.title}</Text>
          <View style={[s.statusChip, { backgroundColor: status.bg }]}>
            <Text style={[s.statusChipText, { color: status.fg }]}>{t(status.labelKey)}</Text>
          </View>
        </View>
        <Text style={s.meta}>{t('route_line', { start: v.startCity, dest: v.destination, km: totalKm })}</Text>
        {!!sadhuLine && (
          <ManageRow icon="person-outline" label={t('sadhu_section_title')} value={sadhuLine} />
        )}
        {!!sadhviLine && (
          <ManageRow icon="flower-outline" label={t('sadhvi_section_title')} value={sadhviLine} />
        )}
        <ManageRow icon="calendar-outline" label={t('dates_word')} value={!v.endDate || v.startDate === v.endDate ? formatDate(v.startDate, language) : t('date_range', { start: formatDate(v.startDate, language), end: formatDate(v.endDate, language) })} />
        <ManageRow icon="people-outline" label={t('organising_sangh_word')} value={sanghById(v.sanghId)?.name || v.sanghId} />
        <ManageRow icon="time-outline" label={t('assembly_schedule_title')} value={assemblyText || t('schedule_tba')} />
        <GoogleMapsButton vihar={v} />
        <SecondaryButton icon="create-outline" title={t('edit_vihar')} onPress={() => navigate('edit', { vihar: v })} />
      </View>

      <View style={s.card}>
        <Text style={s.heading} accessibilityRole="header">{t('your_participation_title')}</Text>
        {isErrorMsg && <Text accessibilityRole="alert" style={s.error}>{feedback.error}</Text>}
        {isOkMsg && <Text accessibilityLiveRegion="polite" style={s.feedbackOk}>{feedback.message}</Text>}
        {ended ? (
          <Text style={s.body}>{t('ended_body')}</Text>
        ) : registered ? (
          <>
            <View style={s.youRow}>
              <Ionicons accessible={false} name="checkmark-circle" size={24} color={COLORS.green} />
              <Text style={s.youText}>
                {isOrganiser
                  ? t('organiser_auto_short')
                  : t('you_registered_body')}
              </Text>
            </View>
            {todayAttended ? (
              <View style={s.youRow}>
                <Ionicons accessible={false} name="calendar-outline" size={24} color={COLORS.green} />
                <Text style={s.youText}>{t('today_verified_body')}</Text>
              </View>
            ) : statusKeyOf(v) !== 'active' ? (
              <Text style={s.meta}>{t('checkin_opens_on', { date: formatDate(v.startDate, language) })}</Text>
            ) : (
              <PrimaryButton title={t('check_in_today_btn')} disabled={feedback?.busy} onPress={() => act(markAttendance)} />
            )}
            {!isOrganiser && !hasVerifiedSelfAtt && (
              <SecondaryButton danger icon="exit-outline" title={t('withdraw_btn')}
                disabled={feedback?.busy} onPress={confirmWithdrawSelf} />
            )}
          </>
        ) : (
          <>
            <Text style={s.body}>{t('not_on_roster_body')}</Text>
            <PrimaryButton title={t('register_participant_btn')} disabled={feedback?.busy} onPress={() => act(registerForVihar)} />
          </>
        )}
      </View>

      <View style={s.card}>
        <Text style={s.heading} accessibilityRole="header">{t('roster_title', { count: roster.length })}</Text>
        {active && <Text style={s.body} accessibilityLiveRegion="polite">{t('present_total', { n: presentCount, total: roster.length })}</Text>}
        {roster.length === 0 ? (
          <Text style={s.body}>{t('no_roster_body')}</Text>
        ) : roster.map((p, idx) => {
          const record = records.get(p.id);
          const attended = record?.verified;
          const label = attended ? t(active ? 'present_today' : 'attended_word') : t(record ? 'awaiting_admin' : 'registered_status_word');
          return (
            <View key={p.id} style={[s.rosterItem, idx > 0 && s.rosterItemSep]}>
              <Pressable accessibilityRole="button"
                accessibilityLabel={`${p.name}, ${label}`}
                onPress={() => navigate('member', { userId: p.id })}
                style={({ pressed }) => [s.rosterRow, pressed && s.pressed]}>
                <Avatar name={p.name} size={48} color={COLORS.primaryDeep} />
                <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                  <Text style={s.rowTitle}>
                    {p.name}{v.createdBy === p.id ? ` · ${t('organiser_word')}` : ''}{p.id === currentUser.id ? ` · ${t('you_suffix')}` : ''}
                  </Text>
                  {!!p.city && <Text style={s.meta}>{p.city}</Text>}
                  <Text style={attended ? s.youText : s.meta}>{label}</Text>
                </View>
                <Ionicons accessible={false} name="chevron-forward" size={24} color={COLORS.primaryDeep} />
              </Pressable>
              {active && (attended
                ? <SecondaryButton title={t('undo_present')} accessibilityLabel={t('undo_present') + ' · ' + p.name}
                    disabled={feedback?.busy} onPress={() => updateAttendance(p, false)} />
                : <PrimaryButton title={t('mark_present')} accessibilityLabel={t('mark_present') + ' · ' + p.name}
                    disabled={feedback?.busy} onPress={() => updateAttendance(p, true)} />)}
              {!ended && v.createdBy !== p.id && (
                <SecondaryButton danger icon="person-remove-outline" title={t('remove_participant_btn')}
                  accessibilityLabel={t('remove_participant_btn') + ' · ' + p.name}
                  disabled={feedback?.busy} onPress={() => confirmRemoveParticipant(p)} />
              )}
            </View>
          );
        })}
      </View>

      <View style={s.card}>
        <Text style={s.heading} accessibilityRole="header">{t('route_by_day_title')}</Text>
        {(v.routeSegments || []).length === 0 ? (
          <Text style={s.body}>{t('route_tba_body')}</Text>
        ) : (v.routeSegments || []).map((r, idx) => (
          <View key={r.day ?? idx} style={[s.segmentBlock, idx > 0 && s.segmentDivider]}>
            <View style={s.segment}>
              <View style={s.dayDot}><Text style={s.dayText}>{r.day}</Text></View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={s.rowTitle}>{t('route_from_to', { from: r.from, to: r.to })}</Text>
                <Text style={s.meta}>{t('day_km', { day: r.day, km: r.km })}</Text>
              </View>
            </View>
            <RoutePreview
              pins={r.pins}
              from={r.from}
              to={r.to}
              dayNumber={r.day}
              showDirections={true}
              showDistanceCaption={false}
              collapsible={(v.routeSegments || []).length > 2}
              defaultExpanded={idx === 0}
            />
          </View>
        ))}
        {!!v.routeNote && <Text style={s.meta}>{v.routeNote}</Text>}
      </View>

      <View style={s.card}>
        <Text style={s.heading} accessibilityRole="header">{t('group_photo_title')}</Text>
        {v.photoVersion ? (
          <AuthedImage source={photoSource(v.id, v.photoVersion)} style={s.photo}
            accessibilityLabel={t('group_photo_title')} />
        ) : (
          <Text style={s.body}>{t('group_photo_empty')}</Text>
        )}
        <Text style={s.meta}>{t('group_photo_hint')}</Text>
        {!!photoNote && <Text accessibilityLiveRegion="polite" style={s.youText}>{photoNote}</Text>}
        <PrimaryButton icon="image-outline" title={photoBusy ? t('uploading') : v.photoVersion ? t('group_photo_change') : t('group_photo_add')}
          disabled={photoBusy} onPress={addGroupPhoto} />
        {!!v.photoVersion && (
          <SecondaryButton danger icon="trash-outline" title={t('group_photo_remove')}
            disabled={photoBusy} onPress={confirmRemovePhoto} />
        )}
      </View>

      <View style={s.card}>
        <Text style={s.heading} accessibilityRole="header">{t('poster_card_title')}</Text>
        <Text style={s.body}>{t('poster_hint')}</Text>
        <PrimaryButton icon="download-outline" title={t('poster_download')} onPress={() => setPosterOpen(true)} />
      </View>

      <PosterSheet
        visible={posterOpen}
        onClose={() => setPosterOpen(false)}
        poster={posterOpen ? posterFor(v) : null}
        photoSource={posterOpen && v.photoVersion ? photoSource(v.id, v.photoVersion) : null}
      />

      {currentUser.role === 'Super Admin' && (
        <SecondaryButton danger icon="trash-outline" title={t('delete_vihar')}
          disabled={deleting || feedback?.busy} onPress={confirmDelete} />
      )}
    </Page>
  );
}

const ADMIN_TABS = [
  { key: 'dashboard', labelKey: 'admin_tab_dashboard', icon: 'home-outline', iconActive: 'home' },
  { key: 'vihars', labelKey: 'admin_tab_vihars', icon: 'footsteps-outline', iconActive: 'footsteps' },
  { key: 'add', labelKey: 'admin_tab_add', icon: 'add-circle-outline', iconActive: 'add-circle' },
  { key: 'people', labelKey: 'tab_people_word', icon: 'people-outline', iconActive: 'people' },
  { key: 'me', labelKey: 'admin_word', icon: 'shield-outline', iconActive: 'shield-checkmark' },
];

const ADMIN_STACK = ['manage', 'edit', 'member', 'attendance', 'notifications', 'saints', 'sevaks', 'history', 'top3', 'editProfile'];

export function AdminShell() {
  const [tab, setTab] = useState('dashboard');
  const [draft, setDraft] = useState(0);
  const [stack, setStack] = useState([]);
  const [profileSaved, setProfileSaved] = useState(false);
  const navigate = (name, params = {}) => {
    if (ADMIN_TABS.some(t => t.key === name)) {
      if (name !== 'me') setProfileSaved(false);
      setTab(name);
      setStack([]);
    } else if (ADMIN_STACK.includes(name)) {
      setProfileSaved(false);
      setStack((st) => [...st, { name, params }]);
    } else {
      setProfileSaved(false);
      setTab('dashboard');
      setStack([]);
    }
  };
  const goBack = () => setStack((st) => st.slice(0, -1));

  useEffect(() => {
    if (!stack.length) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      setStack(st => st.slice(0, -1));
      return true;
    });
    return () => subscription.remove();
  }, [stack.length]);

  const current = stack[stack.length - 1];

  const renderTab = (key = tab) => {
    switch (key) {
      case 'vihars': return <AdminViharsScreen navigate={navigate} />;
      case 'add': return (
        <PublishScreen key={draft} active={tab === 'add' && !current} goBack={() => setTab('dashboard')} onPublished={viharId => {
          setDraft(n => n + 1);
          setTab('vihars');
          setStack([{ name: 'manage', params: { viharId } }]);
        }} />
      );
      case 'people': return <AdminPeopleScreen navigate={navigate} />;
      case 'me': return <ProfileScreen admin right={<AdminChip />} navigate={navigate} savedNotice={profileSaved} onClearNotice={() => setProfileSaved(false)} />;
      default: return <AdminDashboardScreen navigate={navigate} />;
    }
  };

  const renderStack = () => {
    const p = current.params || {};
    switch (current.name) {
      case 'edit': return <PublishScreen key={p.vihar?.id} active initial={p.vihar} goBack={goBack} onPublished={goBack} />;
      case 'manage': return <AdminViharManageScreen viharId={p.viharId} navigate={navigate} goBack={goBack} />;
      case 'member': return <MemberScreen userId={p.userId} goBack={goBack} navigate={navigate} />;
      case 'attendance': return <AttendanceScreen goBack={goBack} navigate={navigate} />;
      case 'notifications': return <NotificationsScreen goBack={goBack} />;
      case 'saints': return <SaintsScreen goBack={goBack} />;
      case 'sevaks': return <SevaksScreen goBack={goBack} />;
      case 'history': return <HistoryScreen goBack={goBack} />;
      case 'top3': return <Top3Screen goBack={goBack} />;
      case 'editProfile': return <EditProfileScreen right={<AdminChip />} goBack={goBack} onSaved={() => { setProfileSaved(true); goBack(); }} />;
      default: return renderTab();
    }
  };

  return (
    <TabShell tabs={ADMIN_TABS} active={tab} renderTab={renderTab} select={key => { if (key !== 'me') setProfileSaved(false); setTab(key); setStack([]); }}>
      {current ? renderStack() : null}
    </TabShell>
  );
}

const s = StyleSheet.create({
  card: { padding: 18, borderRadius: 12, backgroundColor: COLORS.card, borderWidth: 1, borderColor: COLORS.border, gap: 10 },
  heroCard: { padding: 18, borderRadius: 12, backgroundColor: COLORS.creamLight, borderWidth: 1, borderColor: COLORS.border, gap: 12 },
  heroTitle: { fontFamily: FONTS.display, fontSize: 28, lineHeight: 34, color: COLORS.ink },
  heading: { fontFamily: FONTS.display, fontSize: 23, lineHeight: 29, color: COLORS.ink },
  sectionTitleSmall: { fontFamily: FONTS.bold, fontSize: 16, lineHeight: 22, color: COLORS.primaryDeep },
  title: { fontFamily: FONTS.bold, fontSize: 20, lineHeight: 26, color: COLORS.ink, flexShrink: 1 },
  rowTitle: { fontFamily: FONTS.bold, fontSize: 18, lineHeight: 24, color: COLORS.ink, flexShrink: 1 },
  body: { fontFamily: FONTS.regular, fontSize: 18, lineHeight: 26, color: COLORS.muted },
  meta: { fontFamily: FONTS.regular, fontSize: 16, lineHeight: 22, color: COLORS.muted },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  pressed: { opacity: 0.7 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: COLORS.creamDeep, borderWidth: 1, borderColor: COLORS.border, borderRadius: 999, paddingVertical: 6, paddingHorizontal: 12 },
  chipText: { fontFamily: FONTS.bold, fontSize: 14, lineHeight: 18, color: COLORS.primaryDeep },
  statsRow: { flexDirection: 'row', gap: 8 },
  actionIcon: { width: 48, height: 48, borderRadius: 8, backgroundColor: COLORS.cream, borderWidth: 1, borderColor: COLORS.border, alignItems: 'center', justifyContent: 'center' },
  viharTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  viharTitle: { flex: 1, minWidth: 0, fontFamily: FONTS.display, fontSize: 22, lineHeight: 28, color: COLORS.ink },
  sadhuMetaRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 7 },
  sadhuMetaIcon: { marginTop: 2 },
  sadhuMetaText: { flex: 1, fontFamily: FONTS.bold, fontSize: 16, lineHeight: 22, color: COLORS.ink },
  statusChip: { borderRadius: 999, paddingVertical: 5, paddingHorizontal: 12 },
  statusChipText: { fontFamily: FONTS.bold, fontSize: 14, lineHeight: 18 },
  youRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  youText: { flex: 1, minWidth: 0, fontFamily: FONTS.bold, fontSize: 16, lineHeight: 22, color: COLORS.green },
  switch: { flexDirection: 'row', gap: 8 },
  option: { flex: 1, justifyContent: 'center', minHeight: 56, borderRadius: 8, padding: 8, backgroundColor: COLORS.creamDeep, borderWidth: 1, borderColor: COLORS.border },
  selected: { backgroundColor: COLORS.primaryDeep, borderColor: COLORS.primaryDeep },
  choice: { fontFamily: FONTS.bold, textAlign: 'center', fontSize: 15, lineHeight: 20, color: COLORS.ink },
  on: { color: '#FFFFFF' },
  manageRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  manageIcon: { marginTop: 2 },
  manageLabel: { fontFamily: FONTS.regular, fontSize: 15, lineHeight: 20, color: COLORS.muted },
  manageValue: { fontFamily: FONTS.bold, fontSize: 17, lineHeight: 23, color: COLORS.ink },
  rosterItem: { gap: 8 },
  rosterItemSep: { borderTopWidth: 1, borderTopColor: COLORS.border, paddingTop: 12, marginTop: 4 },
  rosterRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60, paddingVertical: 6 },
  segmentBlock: { gap: 8 },
  segmentDivider: { borderTopWidth: 1, borderTopColor: COLORS.border, paddingTop: 12 },
  segment: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  dayDot: { minWidth: 44, minHeight: 44, borderRadius: 999, backgroundColor: COLORS.primaryDeep, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
  dayText: { color: '#FFFFFF', fontFamily: FONTS.bold, fontSize: 17 },
  error: { fontFamily: FONTS.bold, color: COLORS.red, fontSize: 16, lineHeight: 22 },
  feedbackOk: { fontFamily: FONTS.medium, fontSize: 16, lineHeight: 22, color: COLORS.green, backgroundColor: COLORS.greenBg, padding: 12, borderRadius: 10 },
  badgeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  listCard: { backgroundColor: COLORS.card, borderWidth: 1, borderColor: COLORS.border, borderRadius: 12, paddingHorizontal: 18 },
  photo: { width: '100%', aspectRatio: 4 / 3, borderRadius: 12, backgroundColor: COLORS.creamDeep, borderWidth: 1, borderColor: COLORS.border },
});
