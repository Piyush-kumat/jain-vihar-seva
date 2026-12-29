import { lastAttendanceDate } from '../data/attendanceDates.mjs';
import { matchesStartCity } from '../data/cities.mjs';
import React, { memo, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, BackHandler, StyleSheet, useWindowDimensions, View } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import Ionicons from '@expo/vector-icons/Ionicons';
import { GoogleMapsButton, RoutePreview } from '../components/WalkingMap';
import Text from '../components/AppText';
import { EditProfileScreen, ProfileScreen } from './AdminProfileScreens';
import TabShell from '../components/TabShell';
import { ListPage, Page } from '../components/Accessible';
import { AnimatedPressable, hapticError, hapticSelection, hapticSuccess } from '../components/motion';
import { Avatar, EmptyState, Field, PrimaryButton, SecondaryButton, StatCard } from '../components/ui';
import { PosterSheet } from '../components/Poster';
import { AuthedImage } from '../components/AuthedImage';
import { openWhatsAppText, pickPhotoDataUrl, shareViharInvite } from '../services/media';
import { MemberScreen, PublishScreen } from './AdminScreens';
import { AttendanceScreen, NotificationsScreen, SaintsScreen, SevaksScreen } from './SevaScreens';
import { HistoryScreen, Top3Screen } from './RecognitionScreens';
import { useAppActions, useAppData, useAuth, useI18n } from '../store/AppContext';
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

const ROLE_KEYS = {
  'Super Admin': 'role_super_admin',
  'State Admin': 'role_state_admin',
  'City Coordinator': 'role_city_coordinator',
  'Sangh Coordinator': 'role_sangh_coordinator',
  'Vihar Sevak': 'role_sevak',
  'General User': 'role_general',
};

const FILTERS = [
  { key: 'all', labelKey: 'filter_all_word' },
  { key: 'planned', labelKey: 'status_upcoming' },
  { key: 'active', labelKey: 'status_active' },
  { key: 'completed', labelKey: 'filter_done_word' },
];

const ADMIN_TABS = [
  { key: 'dashboard', labelKey: 'admin_tab_dashboard', icon: 'home-outline', iconActive: 'home' },
  { key: 'vihars', labelKey: 'admin_tab_vihars', icon: 'footsteps-outline', iconActive: 'footsteps' },
  { key: 'add', labelKey: 'admin_tab_add', icon: 'add-circle-outline', iconActive: 'add-circle' },
  { key: 'people', labelKey: 'tab_people_word', icon: 'people-outline', iconActive: 'people' },
  { key: 'me', labelKey: 'admin_word', icon: 'shield-outline', iconActive: 'shield-checkmark' },
];

const ADMIN_TAB_SET = new Set(ADMIN_TABS.map(tab => tab.key));
const ADMIN_STACK_SET = new Set([
  'manage', 'edit', 'member', 'attendance', 'notifications',
  'saints', 'sevaks', 'history', 'top3', 'editProfile',
]);

const EMPTY_COUNTS = { registered: 0, attended: 0 };
const EMPTY_LIST = [];

const keyExtractorById = item => item.id;
const keyExtractorManageItem = item => item.key;
const getManageItemType = item => item.type;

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

function statusOf(v, today = todayISO()) {
  if (v.status && STATUS[v.status]) return STATUS[v.status];
  if (v.endDate && v.endDate < today) return STATUS.completed;
  if (v.startDate && v.startDate <= today) return STATUS.active;
  return STATUS.planned;
}

function statusKeyOf(v, today = todayISO()) {
  if (v.status && STATUS[v.status]) return v.status;
  if (v.endDate && v.endDate < today) return 'completed';
  if (v.startDate && v.startDate <= today) return 'active';
  return 'planned';
}

function buildViharInvite(v, sanghName, viharShareUrl, language, t) {
  const url = viharShareUrl ? viharShareUrl(v.id) : '';
  const route = t('route_line', { start: v.startCity, dest: v.destination, km: v.distanceKm });
  const dates = !v.endDate || v.startDate === v.endDate
    ? formatDate(v.startDate, language)
    : t('date_range', { start: formatDate(v.startDate, language), end: formatDate(v.endDate, language) });
  const message = t('share_vihar_invite_body', {
    title: v.title,
    route,
    dates,
    url,
    sangh: sanghName,
    sanghName,
  });
  return { url, route, dates, message };
}

const ListGap = memo(function ListGap() {
  return <View style={s.listGap} />;
});

const AdminChip = memo(function AdminChip() {
  const { t } = useI18n();
  return (
    <View style={s.chip} accessible={false}>
      <Ionicons name="shield-checkmark-outline" size={16} color={COLORS.primaryDeep} />
      <Text style={s.chipText}>{t('admin_word')}</Text>
    </View>
  );
});

const ADMIN_CHIP = <AdminChip />;

const ManageRow = memo(function ManageRow({ icon, label, value }) {
  return (
    <View style={s.manageRow}>
      <Ionicons accessible={false} name={icon} size={24} color={COLORS.primaryDeep} style={s.manageIcon} />
      <View style={s.flexCol}>
        <Text style={s.manageLabel}>{label}</Text>
        <Text style={s.manageValue}>{value}</Text>
      </View>
    </View>
  );
});

const ViharManageRow = memo(function ViharManageRow({ v, registered, attended, mine, onSelect }) {
  const { t, tp, language } = useI18n();
  const handlePress = useCallback(() => onSelect(v.id), [onSelect, v.id]);
  const status = statusOf(v);
  const sadhuValue = sadhuSummary(v, tp);
  const sadhviValue = sadhviSummary(v, tp);
  const sadhuLine = sadhuValue ? `${t('sadhu_section_title')}: ${sadhuValue}` : '';
  const sadhviLine = sadhviValue ? `${t('sadhvi_section_title')}: ${sadhviValue}` : '';
  const slot = START_SLOTS[v.startSlot] || null;
  const slotLabel = slot ? t(slot.labelKey) : '';
  return (
    <AnimatedPressable
      pressScale={0.98}
      haptic="light"
      accessibilityRole="button"
      accessibilityLabel={[
        v.title,
        t(status.labelKey),
        sadhuLine,
        sadhviLine,
        slotLabel,
        t('regs_attended_line', { regs: registered, att: attended }),
        mine ? t('you_published_participant') : '',
      ].filter(Boolean).join(', ')}
      onPress={handlePress}
      style={s.card}
    >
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
    </AnimatedPressable>
  );
});

const MemberRow = memo(function MemberRow({ user, registered, attended, isMe, onSelect }) {
  const { t, tp } = useI18n();
  const { memberPhotoSource } = useAppActions();
  const handlePress = useCallback(() => onSelect(user.id), [onSelect, user.id]);
  const avatarSource = useMemo(
    () => (user.avatarVersion && memberPhotoSource ? memberPhotoSource(user.id, user.avatarVersion) : null),
    [user.id, user.avatarVersion, memberPhotoSource],
  );
  const subtitle = [
    user.city,
    ROLE_KEYS[user.role] ? t(ROLE_KEYS[user.role]) : user.role,
  ].filter(Boolean).join(' · ');
  return (
    <AnimatedPressable
      pressScale={0.98}
      haptic="light"
      accessibilityRole="button"
      accessibilityLabel={`${user.name}, ${tp('vihar_joined', registered)}, ${tp('checkins_count', attended)}`}
      onPress={handlePress}
      style={s.card}
    >
      <View style={s.row}>
        <Avatar name={user.name} size={48} color={COLORS.primaryDeep} photoSource={avatarSource} />
        <View style={s.memberInfo}>
          <Text style={s.rowTitle}>{user.name}{isMe ? ` · ${t('you_suffix')}` : ''}</Text>
          <Text style={s.meta}>{subtitle}</Text>
          <Text style={s.body}>{registered} {t('joined_word')} · {tp('checkins_count', attended)}</Text>
        </View>
        <Ionicons accessible={false} name="chevron-forward" color={COLORS.primaryDeep} size={26} />
      </View>
    </AnimatedPressable>
  );
});

const RosterItem = memo(function RosterItem({
  person,
  isOrganiser,
  isMe,
  canRecord,
  ended,
  attended,
  hasRecord,
  busy,
  isFirst,
  isLast,
  onOpenMember,
  onToggleAttendance,
  onRemove,
}) {
  const { t } = useI18n();
  const { memberPhotoSource } = useAppActions();
  const avatarSource = useMemo(
    () => (person.avatarVersion && memberPhotoSource ? memberPhotoSource(person.id, person.avatarVersion) : null),
    [person.id, person.avatarVersion, memberPhotoSource],
  );
  const handleOpen = useCallback(() => onOpenMember(person.id), [onOpenMember, person.id]);
  const handleMark = useCallback(() => onToggleAttendance(person, true), [onToggleAttendance, person]);
  const handleUndo = useCallback(() => onToggleAttendance(person, false), [onToggleAttendance, person]);
  const handleRemove = useCallback(() => onRemove(person), [onRemove, person]);
  const label = attended
    ? t('marked_present_word')
    : t(hasRecord ? 'awaiting_admin' : 'registered_status_word');
  return (
    <View style={[s.cardSlice, isLast && s.cardBottom]}>
      <View style={[s.rosterItem, !isFirst && s.rosterItemSep]}>
        <AnimatedPressable
          pressScale={0.98}
          haptic="light"
          accessibilityRole="button"
          accessibilityLabel={`${person.name}, ${label}`}
          onPress={handleOpen}
          style={s.rosterRowTouch}
        >
          <View style={s.rosterRow}>
            <Avatar name={person.name} size={48} color={COLORS.primaryDeep} photoSource={avatarSource} />
            <View style={s.rosterInfo}>
              <Text style={s.rowTitle}>
                {person.name}{isOrganiser ? ` · ${t('organiser_word')}` : ''}{isMe ? ` · ${t('you_suffix')}` : ''}
              </Text>
              {!!person.city && <Text style={s.meta}>{person.city}</Text>}
              <Text style={attended ? s.youText : s.meta}>{label}</Text>
            </View>
            <Ionicons accessible={false} name="chevron-forward" size={24} color={COLORS.primaryDeep} />
          </View>
        </AnimatedPressable>
        {canRecord && (attended ? (
          <SecondaryButton
            title={t('undo_present')}
            accessibilityLabel={t('undo_present') + ' · ' + person.name}
            disabled={busy}
            onPress={handleUndo}
          />
        ) : (
          <PrimaryButton
            title={t('mark_present')}
            accessibilityLabel={t('mark_present') + ' · ' + person.name}
            disabled={busy}
            onPress={handleMark}
          />
        ))}
        {!ended && !isOrganiser && (
          <SecondaryButton
            danger
            icon="person-remove-outline"
            title={t('remove_participant_btn')}
            accessibilityLabel={t('remove_participant_btn') + ' · ' + person.name}
            disabled={busy}
            onPress={handleRemove}
          />
        )}
      </View>
    </View>
  );
});

const SegmentRow = memo(function SegmentRow({ segment, index, isFirst, isLast, collapsible, routeNote }) {
  const { t } = useI18n();
  return (
    <View style={[s.cardSlice, isLast && s.cardBottom]}>
      <View style={[s.segmentBlock, !isFirst && s.segmentDivider]}>
        <View style={s.segment}>
          <View style={s.dayDot}><Text style={s.dayText}>{segment.day}</Text></View>
          <View style={s.flexCol}>
            <Text style={s.rowTitle}>{t('route_from_to', { from: segment.from, to: segment.to })}</Text>
            <Text style={s.meta}>{t('day_km', { day: segment.day, km: segment.km })}</Text>
          </View>
        </View>
        <RoutePreview
          pins={segment.pins}
          from={segment.from}
          to={segment.to}
          dayNumber={segment.day}
          showDirections={true}
          showDistanceCaption={false}
          collapsible={collapsible}
          defaultExpanded={index === 0}
        />
        {isLast && !!routeNote && <Text style={s.meta}>{routeNote}</Text>}
      </View>
    </View>
  );
});

const ManageHeader = memo(function ManageHeader({
  v,
  status,
  active,
  ended,
  registered,
  todayRecord,
  hasVerifiedSelfAtt,
  feedback,
  showShareBanner,
  onDismissShareBanner,
  canMarkDone,
  canReopen,
  completing,
  statusFeedback,
  onEdit,
  onMarkDone,
  onReopen,
  onShareLink,
  onShareWhatsApp,
  onCheckIn,
  onRegister,
  onWithdraw,
}) {
  const { t, tp, language } = useI18n();
  const { currentUser } = useAuth();
  const sadhuLine = sadhuSummary(v, tp);
  const sadhviLine = sadhviSummary(v, tp);
  const slotInfo = START_SLOTS[v.startSlot] || null;
  const assemblyText = [slotInfo ? t(slotInfo.labelKey) : '', String(v.schedule || '').trim()].filter(Boolean).join(' · ');
  const dateRangeValue = !v.endDate || v.startDate === v.endDate
    ? formatDate(v.startDate, language)
    : t('date_range', { start: formatDate(v.startDate, language), end: formatDate(v.endDate, language) });
  const isErrorMsg = !!(feedback && !feedback.ok);
  const isOkMsg = !!(feedback && feedback.ok && !feedback.busy && feedback.message);
  const isStatusErr = !!(statusFeedback && !statusFeedback.ok && statusFeedback.error);
  const isStatusOk = !!(statusFeedback && statusFeedback.ok && statusFeedback.message);
  return (
    <View style={s.sectionStack}>
      {showShareBanner && (
        <View style={s.publishedBanner}>
          <View style={s.bannerTopRow}>
            <View style={s.bannerTitleRow}>
              <Ionicons accessible={false} name="checkmark-circle" size={24} color={COLORS.green} />
              <Text style={s.bannerTitle} accessibilityRole="header">{t('share_vihar_invite_title')}</Text>
            </View>
            <AnimatedPressable
              pressScale={0.94}
              haptic="light"
              accessibilityRole="button"
              accessibilityLabel={t('close')}
              onPress={onDismissShareBanner}
              style={s.bannerCloseBtn}
            >
              <Ionicons accessible={false} name="close" size={22} color={COLORS.muted} />
            </AnimatedPressable>
          </View>
          <Text style={s.meta}>{t('publish_hint_line')}</Text>
          <PrimaryButton
            icon="logo-whatsapp"
            title={t('share_vihar_whatsapp')}
            onPress={onShareWhatsApp}
            style={s.whatsappBtn}
          />
          <SecondaryButton
            icon="share-social-outline"
            title={t('share_vihar_link')}
            onPress={onShareLink}
          />
        </View>
      )}

      <View style={s.card}>
        <View style={s.viharTop}>
          <Text style={s.viharTitle}>{v.title}</Text>
          <View style={[s.statusChip, { backgroundColor: status.bg }]}>
            <Text style={[s.statusChipText, { color: status.fg }]}>{t(status.labelKey)}</Text>
          </View>
        </View>
        <Text style={s.meta}>{t('route_line', { start: v.startCity, dest: v.destination, km: v.distanceKm })}</Text>
        {!!sadhuLine && (
          <ManageRow icon="person-outline" label={t('sadhu_section_title')} value={sadhuLine} />
        )}
        {!!sadhviLine && (
          <ManageRow icon="flower-outline" label={t('sadhvi_section_title')} value={sadhviLine} />
        )}
        <ManageRow icon="calendar-outline" label={t('dates_word')} value={dateRangeValue} />
        <ManageRow icon="time-outline" label={t('assembly_schedule_title')} value={assemblyText || t('schedule_tba')} />
        <GoogleMapsButton vihar={v} />
        <SecondaryButton icon="create-outline" title={t('edit_vihar')} onPress={onEdit} />
        {isStatusErr && <Text accessibilityRole="alert" style={s.error}>{statusFeedback.error}</Text>}
        {isStatusOk && <Text accessibilityLiveRegion="polite" style={s.feedbackOk}>{statusFeedback.message}</Text>}
        {canMarkDone && (
          <PrimaryButton
            icon="checkmark-done-outline"
            title={t('mark_vihar_done')}
            loading={completing}
            disabled={completing || !!feedback?.busy}
            onPress={onMarkDone}
            style={s.markDoneBtn}
          />
        )}
        {!canMarkDone && canReopen && (
          <SecondaryButton
            icon="refresh-outline"
            title={t('reopen_vihar')}
            loading={completing}
            disabled={completing || !!feedback?.busy}
            onPress={onReopen}
          />
        )}
        <View style={s.shareSection}>
          <Text style={s.shareSectionTitle}>{t('share_vihar_invite_title')}</Text>
          <View style={s.shareActionRow}>
            <SecondaryButton
              small
              icon="logo-whatsapp"
              title={t('share_vihar_whatsapp')}
              onPress={onShareWhatsApp}
              style={s.shareActionBtn}
            />
            <SecondaryButton
              small
              icon="share-social-outline"
              title={t('share_vihar_link')}
              onPress={onShareLink}
              style={s.shareActionBtn}
            />
          </View>
        </View>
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
                {t('you_registered_body')}
              </Text>
            </View>
            {todayRecord ? (
              <View style={s.youRow}>
                <Ionicons accessible={false} name={todayRecord.verified ? 'calendar-outline' : 'time-outline'} size={24} color={todayRecord.verified ? COLORS.green : COLORS.muted} />
                <Text style={todayRecord.verified ? s.youText : s.body}>{t(todayRecord.verified ? 'today_verified_body' : 'today_awaiting_confirm_body')}</Text>
              </View>
            ) : !active ? (
              <Text style={s.meta}>{t('checkin_opens_on', { date: formatDate(v.startDate, language) })}</Text>
            ) : (
              <PrimaryButton title={t('check_in_today_btn')} disabled={!!feedback?.busy} onPress={onCheckIn} />
            )}
            {!hasVerifiedSelfAtt && (
              <SecondaryButton
                danger
                icon="exit-outline"
                title={t('withdraw_btn')}
                disabled={!!feedback?.busy}
                onPress={onWithdraw}
              />
            )}
          </>
        ) : !matchesStartCity(currentUser?.city, v.startCity) ? (
          <Text style={s.body}>{t('city_only', { city: v.startCity })}</Text>
        ) : (
          <>
            <Text style={s.body}>{t('not_on_roster_body')}</Text>
            <PrimaryButton title={t('register_participant_btn')} disabled={!!feedback?.busy} onPress={onRegister} />
          </>
        )}
      </View>
    </View>
  );
});

const ManageFooter = memo(function ManageFooter({
  hasPhoto,
  groupPhotoSource,
  photoBusy,
  photoNote,
  canDelete,
  deleteDisabled,
  onAddPhoto,
  onRemovePhoto,
  onOpenPoster,
  onDelete,
}) {
  const { t } = useI18n();
  return (
    <View style={s.footerStack}>
      <View style={s.card}>
        <Text style={s.heading} accessibilityRole="header">{t('group_photo_title')}</Text>
        {hasPhoto && groupPhotoSource ? (
          <AuthedImage
            source={groupPhotoSource}
            style={s.photo}
            accessibilityLabel={t('group_photo_title')}
          />
        ) : (
          <Text style={s.body}>{t('group_photo_empty')}</Text>
        )}
        <Text style={s.meta}>{t('group_photo_hint')}</Text>
        {!!photoNote && <Text accessibilityLiveRegion="polite" style={s.youText}>{photoNote}</Text>}
        <PrimaryButton
          icon="image-outline"
          title={photoBusy ? t('uploading') : hasPhoto ? t('group_photo_change') : t('group_photo_add')}
          disabled={photoBusy}
          onPress={onAddPhoto}
        />
        {hasPhoto && (
          <SecondaryButton
            danger
            icon="trash-outline"
            title={t('group_photo_remove')}
            disabled={photoBusy}
            onPress={onRemovePhoto}
          />
        )}
      </View>

      <View style={s.card}>
        <Text style={s.heading} accessibilityRole="header">{t('poster_card_title')}</Text>
        <Text style={s.body}>{t('poster_hint')}</Text>
        <PrimaryButton icon="download-outline" title={t('poster_download')} onPress={onOpenPoster} />
      </View>

      {canDelete && (
        <SecondaryButton
          danger
          icon="trash-outline"
          title={t('delete_vihar')}
          disabled={deleteDisabled}
          onPress={onDelete}
        />
      )}
    </View>
  );
});

export function AdminDashboardScreen({ navigate }) {
  const { state, indexes } = useAppData();
  const { currentUser } = useAuth();
  const { viharShareUrl } = useAppActions();
  const { t, tp, language } = useI18n();

  const vihars = state?.vihars || EMPTY_LIST;
  const registrationsCount = state?.registrations?.length || 0;
  const checkedInCount = indexes?.uniqueAttPairCount ?? 0;
  const viharCountsMap = indexes?.viharCountsMap;

  const featured = useMemo(() => {
    const today = todayISO();
    const byStart = [...vihars].sort((a, b) => String(a.startDate).localeCompare(String(b.startDate)));
    return byStart.find(v => statusKeyOf(v, today) === 'active')
      || byStart.find(v => statusKeyOf(v, today) === 'planned')
      || null;
  }, [vihars]);

  const featuredSanghName = useMemo(
    () => (featured ? (indexes?.sanghsById?.get(featured.sanghId)?.name || '') : ''),
    [indexes, featured],
  );

  const recentVihars = useMemo(() => vihars.slice(0, 3), [vihars]);

  const openManage = useCallback(viharId => navigate('manage', { viharId }), [navigate]);
  const openFeatured = useCallback(() => {
    if (featured) navigate('manage', { viharId: featured.id });
  }, [featured, navigate]);

  const shareFeaturedLink = useCallback(async () => {
    if (!featured) return;
    hapticSelection();
    const { url, message } = buildViharInvite(featured, featuredSanghName, viharShareUrl, language, t);
    try {
      const res = await shareViharInvite({ vihar: featured, sanghName: featuredSanghName, url, message });
      if (res && res.ok === false && res.error) {
        hapticError();
        Alert.alert(t('share_vihar_invite_title'), res.error);
      }
    } catch {
      hapticError();
    }
  }, [featured, featuredSanghName, viharShareUrl, language, t]);

  const shareFeaturedWhatsApp = useCallback(async () => {
    if (!featured) return;
    hapticSelection();
    const { url, message } = buildViharInvite(featured, featuredSanghName, viharShareUrl, language, t);
    try {
      const res = await openWhatsAppText(message);
      if (res && res.ok === false) {
        await shareViharInvite({ vihar: featured, sanghName: featuredSanghName, url, message });
      }
    } catch {
      try {
        await shareViharInvite({ vihar: featured, sanghName: featuredSanghName, url, message });
      } catch {
        hapticError();
      }
    }
  }, [featured, featuredSanghName, viharShareUrl, language, t]);

  const featuredStatus = featured ? statusOf(featured) : null;
  const featuredCounts = featured ? (viharCountsMap?.get(featured.id) || EMPTY_COUNTS) : EMPTY_COUNTS;
  const featuredSadhuValue = featured ? sadhuSummary(featured, tp) : '';
  const featuredSadhviValue = featured ? sadhviSummary(featured, tp) : '';
  const featuredSadhuLine = featuredSadhuValue ? `${t('sadhu_section_title')}: ${featuredSadhuValue}` : '';
  const featuredSadhviLine = featuredSadhviValue ? `${t('sadhvi_section_title')}: ${featuredSadhviValue}` : '';
  const featuredSlot = featured ? (START_SLOTS[featured.startSlot] || null) : null;
  const firstName = String(currentUser?.name || '').trim().split(' ')[0];
  const currentUserId = currentUser?.id;

  return (
    <Page title={t('dashboard_title')} right={ADMIN_CHIP}>
      <View style={s.heroCard}>
        <Text style={s.heroTitle} accessibilityRole="header">{[t('jai_jinendra'), firstName].filter(Boolean).join(', ')}</Text>
      </View>

      <View style={s.statsRow}>
        <StatCard value={vihars.length} label={t('stat_published_word')} icon="footsteps-outline" />
        <StatCard value={registrationsCount} label={t('stat_registered_word')} icon="people-outline" />
        <StatCard value={checkedInCount} label={t('attended_word')} icon="checkmark-circle-outline" />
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
          <PrimaryButton title={t('manage_this_vihar_btn')} icon="construct-outline" onPress={openFeatured} />
          <View style={s.shareActionRow}>
            <SecondaryButton
              small
              icon="logo-whatsapp"
              title={t('share_vihar_whatsapp')}
              onPress={shareFeaturedWhatsApp}
              style={s.shareActionBtn}
            />
            <SecondaryButton
              small
              icon="share-social-outline"
              title={t('share_vihar_link')}
              onPress={shareFeaturedLink}
              style={s.shareActionBtn}
            />
          </View>
        </View>
      ) : (
        <EmptyState icon="footsteps-outline" title={t('home_empty_title')} />
      )}

      {recentVihars.length > 0 && (
        <>
          <Text style={s.heading} accessibilityRole="header">{t('recently_published_title')}</Text>
          {recentVihars.map(v => {
            const counts = viharCountsMap?.get(v.id) || EMPTY_COUNTS;
            return (
              <ViharManageRow
                key={v.id}
                v={v}
                registered={counts.registered}
                attended={counts.attended}
                mine={v.createdBy === currentUserId}
                onSelect={openManage}
              />
            );
          })}
        </>
      )}
    </Page>
  );
}

export function AdminViharsScreen({ navigate }) {
  const { state, indexes } = useAppData();
  const { currentUser } = useAuth();
  const { t } = useI18n();
  const { width } = useWindowDimensions();
  const [filter, setFilter] = useState('all');

  const compactFilter = width < 360;
  const hPad = width < 340 ? 14 : width >= 600 ? 28 : 18;
  const vihars = state?.vihars || EMPTY_LIST;
  const countsMap = indexes?.viharCountsMap;
  const currentUserId = currentUser?.id;

  const shown = useMemo(() => {
    if (filter === 'all') return vihars;
    const today = todayISO();
    return vihars.filter(v => statusKeyOf(v, today) === filter);
  }, [vihars, filter]);

  const openManage = useCallback(viharId => navigate('manage', { viharId }), [navigate]);

  const renderVihar = useCallback(({ item }) => {
    const counts = countsMap?.get(item.id) || EMPTY_COUNTS;
    return (
      <ViharManageRow
        v={item}
        registered={counts.registered}
        attended={counts.attended}
        mine={item.createdBy === currentUserId}
        onSelect={openManage}
      />
    );
  }, [countsMap, currentUserId, openManage]);

  const contentStyle = useMemo(
    () => ({ paddingHorizontal: hPad, paddingTop: 18, paddingBottom: 36 }),
    [hPad],
  );

  const listHeader = useMemo(() => (
    <View style={s.listHeaderBlock}>
      <View style={s.switch}>
        {FILTERS.map(f => {
          const selected = filter === f.key;
          return (
            <View key={f.key} style={s.optionWrap}>
              <AnimatedPressable
                pressScale={0.98}
                haptic="selection"
                accessibilityRole="tab"
                accessibilityState={{ selected }}
                accessibilityLabel={t(f.labelKey)}
                onPress={() => setFilter(f.key)}
                style={[s.option, selected && s.selected]}
              >
                <Text
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.8}
                  style={[s.choice, { fontSize: compactFilter ? 13 : 15 }, selected && s.on]}
                >
                  {t(f.labelKey)}
                </Text>
              </AnimatedPressable>
            </View>
          );
        })}
      </View>
      <Text style={s.heading} accessibilityRole="header">{t('vihars_count_title', { count: shown.length })}</Text>
    </View>
  ), [filter, compactFilter, shown.length, t]);

  const listEmpty = useMemo(() => (
    <EmptyState
      icon="footsteps-outline"
      title={filter === 'all' ? t('no_vihars_admin_title') : t('no_vihars_filter_title')}
    />
  ), [filter, t]);

  return (
    <ListPage title={t('manage_vihars_title')} right={ADMIN_CHIP} padded={false}>
      <FlashList
        data={shown}
        keyExtractor={keyExtractorById}
        renderItem={renderVihar}
        extraData={countsMap}
        ListHeaderComponent={listHeader}
        ListEmptyComponent={listEmpty}
        ItemSeparatorComponent={ListGap}
        contentContainerStyle={contentStyle}
      />
    </ListPage>
  );
}

export function AdminPeopleScreen({ navigate }) {
  const { state, indexes } = useAppData();
  const { currentUser } = useAuth();
  const { t } = useI18n();
  const { width } = useWindowDimensions();
  const [query, setQuery] = useState('');

  const hPad = width < 340 ? 14 : width >= 600 ? 28 : 18;
  const users = state?.users || EMPTY_LIST;
  const countsMap = indexes?.userCountsMap;
  const currentUserId = currentUser?.id;

  const searchableUsers = useMemo(
    () => users.map(u => ({
      user: u,
      haystack: [u.name, u.city, u.mobile].filter(Boolean).join(' ').toLowerCase(),
    })),
    [users],
  );

  const deferredQuery = useDeferredValue(query);

  const results = useMemo(() => {
    const q = deferredQuery.trim().toLowerCase();
    if (!q) return users;
    const matched = [];
    for (let i = 0; i < searchableUsers.length; i++) {
      if (searchableUsers[i].haystack.includes(q)) matched.push(searchableUsers[i].user);
    }
    return matched;
  }, [users, searchableUsers, deferredQuery]);

  const openMember = useCallback(userId => navigate('member', { userId }), [navigate]);

  const renderMember = useCallback(({ item }) => {
    const counts = countsMap?.get(item.id) || EMPTY_COUNTS;
    return (
      <MemberRow
        user={item}
        registered={counts.registered}
        attended={counts.attended}
        isMe={item.id === currentUserId}
        onSelect={openMember}
      />
    );
  }, [countsMap, currentUserId, openMember]);

  const listContentStyle = useMemo(
    () => ({ paddingHorizontal: hPad, paddingTop: 0, paddingBottom: 36 }),
    [hPad],
  );

  const countHeader = useMemo(() => (
    <Text style={[s.heading, s.listCountHeading]} accessibilityRole="header">
      {t('members_count_title', { count: results.length })}
    </Text>
  ), [results.length, t]);

  const emptyMembers = useMemo(
    () => <EmptyState icon="people-outline" title={t('no_members_title')} />,
    [t],
  );

  return (
    <ListPage title={t('tab_people_word')} right={ADMIN_CHIP} padded={false}>
      <View style={[s.searchBarWrap, { paddingHorizontal: hPad }]}>
        <Text style={s.body}>{t(currentUser?.role === 'Super Admin' ? 'admin_people_intro' : 'people_intro_body')}</Text>
        <Field
          label={t('find_member_label')}
          placeholder={t('find_member_placeholder')}
          value={query}
          onChangeText={setQuery}
        />
      </View>
      <View style={s.listFlex}>
        <FlashList
          data={results}
          keyExtractor={keyExtractorById}
          renderItem={renderMember}
          extraData={countsMap}
          ListHeaderComponent={countHeader}
          ListEmptyComponent={emptyMembers}
          ItemSeparatorComponent={ListGap}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          contentContainerStyle={listContentStyle}
        />
      </View>
    </ListPage>
  );
}

export function AdminViharManageScreen({ viharId, justPublished = false, navigate, goBack }) {
  const { indexes, isRegistered } = useAppData();
  const { currentUser, photoSource: authPhotoSource } = useAuth();
  const {
    registerForVihar,
    withdrawRegistration,
    removeParticipant,
    markAttendance,
    setPresent,
    deleteVihar,
    uploadPhoto,
    removePhoto,
    completeVihar,
    photoSource: actionPhotoSource,
    memberPhotoSource,
    viharShareUrl,
  } = useAppActions();
  const photoSource = actionPhotoSource || authPhotoSource;
  const { t, tp, language } = useI18n();
  const { width } = useWindowDimensions();

  const [feedback, setFeedback] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [completing, setCompleting] = useState(false);
  const [statusFeedback, setStatusFeedback] = useState(null);
  const [showShareBanner, setShowShareBanner] = useState(!!justPublished);
  const [posterOpen, setPosterOpen] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoNote, setPhotoNote] = useState(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  const hPad = width < 340 ? 14 : width >= 600 ? 28 : 18;
  const today = todayISO();

  const v = useMemo(() => {
    const found = indexes?.viharsById?.get(viharId);
    return found && found.approvalStatus === 'approved' ? found : null;
  }, [indexes, viharId]);

  const [chosenDate, chooseDate] = useState(null);
  const lastDate = v && lastAttendanceDate(v.endDate, v.completedAt, today);
  const rosterDate = v && chosenDate >= v.startDate && chosenDate <= lastDate ? chosenDate : lastDate;
  const canRecord = !!v && rosterDate >= v.startDate;
  const viharRegs = indexes?.regsByVihar?.get(viharId) || EMPTY_LIST;
  const viharAtt = indexes?.attByVihar?.get(viharId) || EMPTY_LIST;
  const usersById = indexes?.usersById;

  const status = v ? statusOf(v, today) : null;
  const statusKey = v ? statusKeyOf(v, today) : null;
  const active = statusKey === 'active';
  const ended = statusKey === 'completed';
  const canMarkDone = Boolean(v && v.status !== 'completed' && !ended);
  const canReopen = Boolean(
    v && v.status === 'completed' && v.completedAt && v.endDate && v.endDate >= today,
  );
  const registered = !!(v && currentUser && isRegistered(v.id, currentUser.id));

  const sanghName = useMemo(
    () => (v ? (indexes?.sanghsById?.get(v.sanghId)?.name || v.sanghId) : ''),
    [indexes, v],
  );

  const todayRecord = (
    v && currentUser && indexes?.attByViharUserDate?.get(`${v.id}:${currentUser.id}:${today}`)
  );
  const hasVerifiedSelfAtt = !!(
    v && currentUser && indexes?.verifiedViharUserKeys?.has(`${v.id}:${currentUser.id}`)
  );

  const roster = useMemo(() => {
    if (!usersById || viharRegs.length === 0) return EMPTY_LIST;
    const list = [];
    for (let i = 0; i < viharRegs.length; i++) {
      const u = usersById.get(viharRegs[i].userId);
      if (u) list.push(u);
    }
    return list;
  }, [viharRegs, usersById]);

  const recordsMap = useMemo(() => {
    const map = new Map();
    for (let i = 0; i < viharAtt.length; i++) {
      const a = viharAtt[i];
      if (a.date !== rosterDate) continue;
      const prev = map.get(a.userId);
      if (!prev || (!prev.verified && a.verified)) {
        map.set(a.userId, a);
      }
    }
    return map;
  }, [viharAtt, rosterDate]);

  const presentCount = useMemo(() => {
    let count = 0;
    for (let i = 0; i < roster.length; i++) {
      if (recordsMap.get(roster[i].id)?.verified) count += 1;
    }
    return count;
  }, [roster, recordsMap]);

  // Poster counts every attendance row for this Vihar (admin-marked or self
  // check-in), not just today's, so a finished Vihar shows the full picture.
  // Memoized strictly while the PosterSheet is open so background polls don't
  // rebuild the payload unnecessarily.
  const posterData = useMemo(() => {
    if (!posterOpen || !v) return null;
    const presentIds = indexes?.attUsersByVihar?.get(v.id);
    const present = [];
    const absent = [];
    for (let i = 0; i < roster.length; i++) {
      const p = roster[i];
      if (presentIds?.has(p.id)) present.push(p);
      else absent.push(p);
    }
    const vStatusKey = statusKeyOf(v, today);
    const sameDay = !v.endDate || v.startDate === v.endDate;
    const dates = sameDay
      ? formatDate(v.startDate, language)
      : t('date_range', { start: formatDate(v.startDate, language), end: formatDate(v.endDate, language) });
    const statusBadgeKey = vStatusKey === 'completed'
      ? 'poster_status_completed'
      : vStatusKey === 'active'
        ? 'poster_status_active'
        : 'poster_status_planned';
    const slotInfo = START_SLOTS[v.startSlot] || null;
    return {
      mode: 'admin',
      downloaderName: currentUser?.name || '',
      downloaderCity: currentUser?.city || '',
      title: v.title,
      sadhuName: v.sadhuName || '',
      sadhuCount: v.sadhuCount || 0,
      sadhviName: v.sadhviName || '',
      sadhviCount: v.sadhviCount || 0,
      startSlotLabel: slotInfo ? t(slotInfo.labelKey) : '',
      route: t('route_line', { start: v.startCity, dest: v.destination, km: v.distanceKm }),
      startCity: v.startCity,
      destination: v.destination,
      distanceKm: v.distanceKm,
      daysCount: (v.routeSegments || []).length || 1,
      sanghName: indexes?.sanghsById?.get(v.sanghId)?.name || '',
      dates,
      status: vStatusKey,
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
        sadhuCountBadge: v.sadhuCount > 0 ? tp('sadhu_count_value', v.sadhuCount) : '',
        sadhviLabel: t('poster_sadhvi_label'),
        sadhviCountBadge: v.sadhviCount > 0 ? tp('sadhvi_count_value', v.sadhviCount) : '',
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
        adminReport: t('poster_admin_report'),
        sevaCompleted: t('poster_seva_completed'),
        sevaBlessing: t('poster_seva_blessing'),
        storyQuote: t('poster_story_quote'),
        joinCta: t('poster_join_cta'),
        formatFeed: t('poster_format_feed'),
        formatStory: t('poster_format_story'),
        modePersonal: t('poster_mode_personal'),
        modeAdmin: t('poster_mode_admin'),
        shareStoryBtn: t('poster_share_story_btn'),
      },
    };
  }, [posterOpen, v, roster, today, indexes, language, t, tp, currentUser?.name, currentUser?.city]);

  const groupPhotoSource = useMemo(
    () => (v?.photoVersion && photoSource ? photoSource(v.id, v.photoVersion) : null),
    [v?.id, v?.photoVersion, photoSource],
  );

  const posterPhotoSource = useMemo(
    () => (posterOpen && v?.photoVersion && photoSource ? photoSource(v.id, v.photoVersion) : null),
    [posterOpen, v?.id, v?.photoVersion, photoSource],
  );

  const posterAvatarSource = useMemo(
    () => (
      posterOpen && currentUser?.avatarVersion && memberPhotoSource
        ? memberPhotoSource(currentUser.id, currentUser.avatarVersion)
        : null
    ),
    [posterOpen, currentUser?.id, currentUser?.avatarVersion, memberPhotoSource],
  );

  const dismissShareBanner = useCallback(() => setShowShareBanner(false), []);

  const handleShareLink = useCallback(async () => {
    if (!v) return;
    hapticSelection();
    const { url, message } = buildViharInvite(v, sanghName, viharShareUrl, language, t);
    try {
      const res = await shareViharInvite({ vihar: v, sanghName, url, message });
      if (res && res.ok === false && res.error) {
        hapticError();
        Alert.alert(t('share_vihar_invite_title'), res.error);
      }
    } catch {
      hapticError();
    }
  }, [v, sanghName, viharShareUrl, language, t]);

  const handleShareWhatsApp = useCallback(async () => {
    if (!v) return;
    hapticSelection();
    const { url, message } = buildViharInvite(v, sanghName, viharShareUrl, language, t);
    try {
      const res = await openWhatsAppText(message);
      if (res && res.ok === false) {
        await shareViharInvite({ vihar: v, sanghName, url, message });
      }
    } catch {
      try {
        await shareViharInvite({ vihar: v, sanghName, url, message });
      } catch {
        hapticError();
      }
    }
  }, [v, sanghName, viharShareUrl, language, t]);

  const confirmMarkDone = useCallback(() => {
    if (!v || completing || !completeVihar) return;
    hapticSelection();
    Alert.alert(t('mark_vihar_done'), t('mark_vihar_done_confirm'), [
      { text: t('cancel'), style: 'cancel' },
      {
        text: t('mark_vihar_done'),
        onPress: async () => {
          setCompleting(true);
          setStatusFeedback(null);
          const result = await completeVihar(v.id, true);
          if (!mountedRef.current) return;
          setCompleting(false);
          if (result?.ok) {
            hapticSuccess();
            setStatusFeedback({ ok: true, message: t('mark_vihar_done_success') });
          } else {
            hapticError();
            const msg = result?.error || t('val_publish_failed');
            setStatusFeedback({ ok: false, error: msg });
            Alert.alert(t('mark_vihar_done'), msg);
          }
        },
      },
    ]);
  }, [v, completing, completeVihar, t]);

  const confirmReopen = useCallback(() => {
    if (!v || completing || !completeVihar) return;
    hapticSelection();
    Alert.alert(t('reopen_vihar'), t('reopen_vihar_confirm'), [
      { text: t('cancel'), style: 'cancel' },
      {
        text: t('reopen_vihar'),
        onPress: async () => {
          setCompleting(true);
          setStatusFeedback(null);
          const result = await completeVihar(v.id, false);
          if (!mountedRef.current) return;
          setCompleting(false);
          if (result?.ok) {
            hapticSuccess();
            setStatusFeedback(null);
          } else {
            hapticError();
            const msg = result?.error || t('val_publish_failed');
            setStatusFeedback({ ok: false, error: msg });
            Alert.alert(t('reopen_vihar'), msg);
          }
        },
      },
    ]);
  }, [v, completing, completeVihar, t]);

  const openEdit = useCallback(() => {
    if (v) navigate('edit', { vihar: v });
  }, [v, navigate]);

  const openMember = useCallback(userId => navigate('member', { userId }), [navigate]);

  const openPoster = useCallback(() => {
    hapticSelection();
    setPosterOpen(true);
  }, []);

  const closePoster = useCallback(() => setPosterOpen(false), []);

  const addGroupPhoto = useCallback(async () => {
    if (photoBusy || !v) return;
    hapticSelection();
    setPhotoNote(null);
    const picked = await pickPhotoDataUrl();
    if (picked.canceled) return;
    if (picked.error === 'permission') {
      hapticError();
      return Alert.alert(t('group_photo_title'), t('group_photo_permission'));
    }
    if (picked.error === 'too-large') {
      hapticError();
      return Alert.alert(t('group_photo_title'), t('group_photo_too_large'));
    }
    setPhotoBusy(true);
    const result = await uploadPhoto(v.id, picked.dataUrl);
    setPhotoBusy(false);
    if (!result.ok) {
      hapticError();
      Alert.alert(t('group_photo_title'), result.error || t('group_photo_failed'));
    } else {
      hapticSuccess();
      setPhotoNote(t('group_photo_saved'));
    }
  }, [photoBusy, v, uploadPhoto, t]);

  const confirmRemovePhoto = useCallback(() => {
    if (!v) return;
    hapticSelection();
    Alert.alert(t('group_photo_title'), t('group_photo_remove_confirm'), [
      { text: t('cancel'), style: 'cancel' },
      {
        text: t('group_photo_remove'),
        style: 'destructive',
        onPress: async () => {
          setPhotoBusy(true);
          const result = await removePhoto(v.id);
          setPhotoBusy(false);
          if (!result.ok) {
            hapticError();
            Alert.alert(t('group_photo_title'), result.error || t('group_photo_failed'));
          } else {
            hapticSuccess();
            setPhotoNote(null);
          }
        },
      },
    ]);
  }, [v, removePhoto, t]);

  const confirmDelete = useCallback(() => {
    if (!v) return;
    hapticSelection();
    Alert.alert(t('delete_vihar'), t('delete_warning', { name: v.title }), [
      { text: t('cancel'), style: 'cancel' },
      {
        text: t('delete_vihar'),
        style: 'destructive',
        onPress: async () => {
          setDeleting(true);
          const result = await deleteVihar(v.id);
          setDeleting(false);
          if (result.ok) {
            hapticSuccess();
            goBack();
          } else {
            hapticError();
            Alert.alert(t('delete_vihar'), result.error);
          }
        },
      },
    ]);
  }, [v, deleteVihar, goBack, t]);

  const updateAttendance = useCallback((person, present) => {
    if (!v) return;
    const save = async () => {
      setFeedback({ busy: true, ok: true });
      const result = await setPresent(v.id, person.id, present, rosterDate);
      setFeedback(null);
      if (result.ok) {
        hapticSuccess();
      } else {
        hapticError();
        Alert.alert(t('attendance_title'), result.error);
      }
    };
    hapticSelection();
    if (present && active && rosterDate === today) {
      save();
      return;
    }
    const action = t(present ? 'mark_present' : 'undo_present');
    Alert.alert(action, person.name + ' · ' + formatDate(rosterDate, language), [
      { text: t('cancel'), style: 'cancel' },
      { text: action, style: present ? 'default' : 'destructive', onPress: save },
    ]);
  }, [v, setPresent, t, active, rosterDate, today, language]);

  const act = useCallback(async action => {
    if (!v) return;
    hapticSelection();
    setFeedback({ busy: true, ok: true });
    const result = await action(v.id);
    if (result.ok) {
      hapticSuccess();
      setFeedback(null);
    } else {
      hapticError();
      setFeedback(result);
    }
  }, [v]);

  const handleCheckIn = useCallback(() => act(markAttendance), [act, markAttendance]);
  const handleRegister = useCallback(() => act(registerForVihar), [act, registerForVihar]);

  const confirmWithdrawSelf = useCallback(() => {
    if (!v) return;
    hapticSelection();
    Alert.alert(t('withdraw_title'), t('withdraw_confirm', { name: v.title }), [
      { text: t('cancel'), style: 'cancel' },
      {
        text: t('withdraw_confirm_btn'),
        style: 'destructive',
        onPress: async () => {
          setFeedback({ busy: true, ok: true });
          const result = await withdrawRegistration(v.id);
          if (result.ok) {
            hapticSuccess();
            setFeedback({ ok: true, message: t('withdrawn_msg') });
          } else {
            hapticError();
            setFeedback(result);
          }
        },
      },
    ]);
  }, [v, withdrawRegistration, t]);

  const confirmRemoveParticipant = useCallback(person => {
    if (!v) return;
    hapticSelection();
    Alert.alert(t('remove_participant_title'), t('remove_participant_confirm', { name: person.name }), [
      { text: t('cancel'), style: 'cancel' },
      {
        text: t('remove_participant_confirm_btn'),
        style: 'destructive',
        onPress: async () => {
          setFeedback({ busy: true, ok: true });
          const result = await removeParticipant(v.id, person.id);
          setFeedback(null);
          if (result.ok) {
            hapticSuccess();
          } else {
            hapticError();
            Alert.alert(t('remove_participant_title'), result.error);
          }
        },
      },
    ]);
  }, [v, removeParticipant, t]);

  const routeSegments = v?.routeSegments || EMPTY_LIST;

  const listData = useMemo(() => {
    if (!v) return EMPTY_LIST;
    const items = [
      { type: 'header', key: 'header' },
      { type: 'rosterHeader', key: 'rosterHeader', count: roster.length, isEmpty: roster.length === 0 },
    ];
    for (let i = 0; i < roster.length; i++) {
      const person = roster[i];
      const record = recordsMap.get(person.id);
      items.push({
        type: 'rosterRow',
        key: `roster:${person.id}`,
        person,
        attended: !!record?.verified,
        hasRecord: !!record,
        isFirst: i === 0,
        isLast: i === roster.length - 1,
      });
    }
    items.push({
      type: 'segmentHeader',
      key: 'segmentHeader',
      isEmpty: routeSegments.length === 0,
    });
    const collapsible = routeSegments.length > 1;
    for (let i = 0; i < routeSegments.length; i++) {
      const seg = routeSegments[i];
      items.push({
        type: 'segment',
        key: `seg:${seg.day ?? i}:${i}`,
        segment: seg,
        index: i,
        isFirst: i === 0,
        isLast: i === routeSegments.length - 1,
        collapsible,
      });
    }
    items.push({ type: 'footer', key: 'footer' });
    return items;
  }, [v, roster, recordsMap, routeSegments]);

  const listExtraData = useMemo(() => ({
    feedback,
    completing,
    statusFeedback,
    showShareBanner,
    canMarkDone,
    canReopen,
    photoBusy,
    photoNote,
    deleting,
    rosterDate, lastDate, canRecord,
    presentCount,
    registered,
    todayRecord,
    hasVerifiedSelfAtt,
    language,
    userId: currentUser?.id,
    userRole: currentUser?.role,
  }), [
    feedback,
    completing,
    statusFeedback,
    showShareBanner,
    canMarkDone,
    canReopen,
    photoBusy,
    photoNote,
    deleting,
    rosterDate, lastDate, canRecord,
    presentCount,
    registered,
    todayRecord,
    hasVerifiedSelfAtt,
    language,
    currentUser?.id,
    currentUser?.role,
  ]);

  const contentStyle = useMemo(
    () => ({ paddingHorizontal: hPad, paddingTop: 18, paddingBottom: 36 }),
    [hPad],
  );

  const renderManageItem = useCallback(({ item }) => {
    if (!v) return null;
    switch (item.type) {
      case 'header':
        return (
          <ManageHeader
            v={v}
            status={status}
            active={active}
            ended={ended}
            registered={registered}
            todayRecord={todayRecord}
            hasVerifiedSelfAtt={hasVerifiedSelfAtt}
            feedback={feedback}
            showShareBanner={showShareBanner}
            onDismissShareBanner={dismissShareBanner}
            canMarkDone={canMarkDone}
            canReopen={canReopen}
            completing={completing}
            statusFeedback={statusFeedback}
            onEdit={openEdit}
            onMarkDone={confirmMarkDone}
            onReopen={confirmReopen}
            onShareLink={handleShareLink}
            onShareWhatsApp={handleShareWhatsApp}
            onCheckIn={handleCheckIn}
            onRegister={handleRegister}
            onWithdraw={confirmWithdrawSelf}
          />
        );
      case 'rosterHeader':
        return (
          <View style={[s.cardTop, item.isEmpty && s.cardSolo]}>
            <Text style={s.heading} accessibilityRole="header">{t('roster_title', { count: item.count })}</Text>
            {canRecord && (
              <>
                <View style={{flexDirection:'row', alignItems:'center', justifyContent:'space-between'}}>
                  {[-1, 0, 1].map(offset => {
                    const date = new Date(Date.parse(rosterDate) + offset * 86400000).toISOString().slice(0, 10);
                    return offset === 0
                      ? <Text key={offset} style={s.rowTitle}>{formatDate(date, language)}</Text>
                      : <SecondaryButton key={offset} title={offset < 0 ? '‹' : '›'}
                          accessibilityLabel={formatDate(date, language)}
                          disabled={date < v.startDate || date > lastDate || !!feedback?.busy}
                          onPress={() => chooseDate(date)} />;
                  })}
                </View>
                <Text style={s.body} accessibilityLiveRegion="polite">
                  {t('present_total', { n: presentCount, total: item.count })}
                </Text>
              </>
            )}
            {item.isEmpty && <Text style={s.body}>{t('no_roster_body')}</Text>}
          </View>
        );
      case 'rosterRow':
        return (
          <RosterItem
            person={item.person}
            isOrganiser={v.createdBy === item.person.id}
            isMe={item.person.id === currentUser?.id}
            canRecord={canRecord}
            ended={ended}
            attended={item.attended}
            hasRecord={item.hasRecord}
            busy={!!feedback?.busy}
            isFirst={item.isFirst}
            isLast={item.isLast}
            onOpenMember={openMember}
            onToggleAttendance={updateAttendance}
            onRemove={confirmRemoveParticipant}
          />
        );
      case 'segmentHeader':
        return (
          <View style={[s.cardTop, item.isEmpty && s.cardSolo]}>
            <Text style={s.heading} accessibilityRole="header">{t('route_by_day_title')}</Text>
            {item.isEmpty && <Text style={s.body}>{t('route_tba_body')}</Text>}
            {item.isEmpty && !!v.routeNote && <Text style={s.meta}>{v.routeNote}</Text>}
          </View>
        );
      case 'segment':
        return (
          <SegmentRow
            segment={item.segment}
            index={item.index}
            isFirst={item.isFirst}
            isLast={item.isLast}
            collapsible={item.collapsible}
            routeNote={v.routeNote}
          />
        );
      case 'footer':
        return (
          <ManageFooter
            hasPhoto={!!v.photoVersion}
            groupPhotoSource={groupPhotoSource}
            photoBusy={photoBusy}
            photoNote={photoNote}
            canDelete={currentUser?.role === 'Super Admin'}
            deleteDisabled={deleting || !!feedback?.busy}
            onAddPhoto={addGroupPhoto}
            onRemovePhoto={confirmRemovePhoto}
            onOpenPoster={openPoster}
            onDelete={confirmDelete}
          />
        );
      default:
        return null;
    }
  }, [
    v,
    status,
    active,
    ended,
    registered,
    todayRecord,
    hasVerifiedSelfAtt,
    feedback,
    showShareBanner,
    dismissShareBanner,
    canMarkDone,
    canReopen,
    completing,
    statusFeedback,
    openEdit,
    confirmMarkDone,
    confirmReopen,
    handleShareLink,
    handleShareWhatsApp,
    handleCheckIn,
    handleRegister,
    confirmWithdrawSelf,
    rosterDate, lastDate, canRecord,
    presentCount,
    currentUser?.id,
    currentUser?.role,
    openMember,
    updateAttendance,
    confirmRemoveParticipant,
    groupPhotoSource,
    photoBusy,
    photoNote,
    deleting,
    addGroupPhoto,
    confirmRemovePhoto,
    openPoster,
    confirmDelete,
    t,
  ]);

  if (!v) {
    return (
      <Page title={t('manage_vihar_title')} goBack={goBack}>
        <EmptyState icon="footsteps-outline" title={t('vihar_not_found_title')} body={t('vihar_not_found_admin_body')} />
      </Page>
    );
  }

  return (
    <ListPage title={t('manage_vihar_title')} goBack={goBack} right={ADMIN_CHIP} padded={false}>
      <FlashList
        data={listData}
        keyExtractor={keyExtractorManageItem}
        getItemType={getManageItemType}
        renderItem={renderManageItem}
        extraData={listExtraData}
        contentContainerStyle={contentStyle}
      />

      <PosterSheet
        visible={posterOpen}
        onClose={closePoster}
        poster={posterData}
        photoSource={posterPhotoSource}
        avatarSource={posterAvatarSource}
        mode="admin"
        allowModeSwitch
      />
    </ListPage>
  );
}

export function AdminShell({ pendingViharId, onConsumePendingVihar } = {}) {
  const { state } = useAppData();
  const [tab, setTab] = useState('dashboard');
  const [draft, setDraft] = useState(0);
  const [stack, setStack] = useState([]);
  const [profileSaved, setProfileSaved] = useState(false);

  const navRef = useRef({ stackLength: 0, tab: 'dashboard' });
  navRef.current = { stackLength: stack.length, tab };

  const hasLoadedVihars = Array.isArray(state?.vihars);

  useEffect(() => {
    if (!pendingViharId || !hasLoadedVihars) return;
    setProfileSaved(false);
    setTab('vihars');
    setStack([{ name: 'manage', params: { viharId: pendingViharId } }]);
    onConsumePendingVihar?.();
  }, [pendingViharId, hasLoadedVihars, onConsumePendingVihar]);

  const navigate = useCallback((name, params = {}) => {
    if (ADMIN_TAB_SET.has(name)) {
      if (name !== 'me') setProfileSaved(false);
      setTab(name);
      setStack([]);
    } else if (ADMIN_STACK_SET.has(name)) {
      setProfileSaved(false);
      setStack(st => [...st, { name, params }]);
    } else {
      setProfileSaved(false);
      setTab('dashboard');
      setStack([]);
    }
  }, []);

  const goBack = useCallback(() => setStack(st => st.slice(0, -1)), []);

  const select = useCallback(key => {
    if (key !== 'me') setProfileSaved(false);
    setTab(key);
    setStack([]);
  }, []);

  const onClearNotice = useCallback(() => setProfileSaved(false), []);
  const goDashboard = useCallback(() => setTab('dashboard'), []);

  const handlePublished = useCallback(viharId => {
    setDraft(n => n + 1);
    setTab('vihars');
    setStack([{ name: 'manage', params: { viharId, justPublished: true } }]);
  }, []);

  const handleProfileSaved = useCallback(() => {
    setProfileSaved(true);
    setStack(st => st.slice(0, -1));
  }, []);

  // Registered once on mount so child screen BackHandlers (PublishScreen step
  // back, EditProfileScreen saving lock) stay above this listener in LIFO order.
  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (navRef.current.stackLength > 0) {
        setStack(st => st.slice(0, -1));
        return true;
      }
      if (navRef.current.tab !== 'dashboard') {
        setProfileSaved(false);
        setTab('dashboard');
        return true;
      }
      return false;
    });
    return () => subscription.remove();
  }, []);

  const current = stack[stack.length - 1];
  const hasStack = stack.length > 0;

  const renderTab = useCallback((key = tab) => {
    switch (key) {
      case 'vihars':
        return <AdminViharsScreen navigate={navigate} />;
      case 'add':
        return (
          <PublishScreen
            key={draft}
            active={tab === 'add' && !hasStack}
            goBack={goDashboard}
            onPublished={handlePublished}
          />
        );
      case 'people':
        return <AdminPeopleScreen navigate={navigate} />;
      case 'me':
        return (
          <ProfileScreen
            admin
            right={ADMIN_CHIP}
            navigate={navigate}
            savedNotice={profileSaved}
            onClearNotice={onClearNotice}
          />
        );
      default:
        return <AdminDashboardScreen navigate={navigate} />;
    }
  }, [tab, draft, hasStack, profileSaved, navigate, goDashboard, handlePublished, onClearNotice]);

  const renderStack = () => {
    const p = current.params || {};
    switch (current.name) {
      case 'edit': return <PublishScreen key={p.vihar?.id} active initial={p.vihar} goBack={goBack} onPublished={goBack} />;
      case 'manage':
        return (
          <AdminViharManageScreen
            key={p.viharId}
            viharId={p.viharId}
            justPublished={!!p.justPublished}
            navigate={navigate}
            goBack={goBack}
          />
        );
      case 'member': return <MemberScreen key={p.userId} userId={p.userId} goBack={goBack} navigate={navigate} />;
      case 'attendance': return <AttendanceScreen goBack={goBack} navigate={navigate} />;
      case 'notifications': return <NotificationsScreen goBack={goBack} />;
      case 'saints': return <SaintsScreen goBack={goBack} />;
      case 'sevaks': return <SevaksScreen goBack={goBack} />;
      case 'history': return <HistoryScreen goBack={goBack} />;
      case 'top3': return <Top3Screen goBack={goBack} />;
      case 'editProfile': return <EditProfileScreen right={ADMIN_CHIP} goBack={goBack} onSaved={handleProfileSaved} />;
      default: return renderTab();
    }
  };

  return (
    <TabShell tabs={ADMIN_TABS} active={tab} renderTab={renderTab} select={select}>
      {current ? renderStack() : null}
    </TabShell>
  );
}

const s = StyleSheet.create({
  listFlex: { flex: 1 },
  listGap: { height: 18 },
  listHeaderBlock: { gap: 18, marginBottom: 18 },
  listCountHeading: { marginBottom: 14 },
  searchBarWrap: { paddingTop: 14, gap: 12 },
  sectionStack: { gap: 18, marginBottom: 18 },
  footerStack: { gap: 18 },
  flexCol: { flex: 1, minWidth: 0 },
  memberInfo: { flex: 1, minWidth: 0, gap: 3 },
  rosterInfo: { flex: 1, minWidth: 0, gap: 2 },
  card: { padding: 18, borderRadius: 12, backgroundColor: COLORS.card, borderWidth: 1, borderColor: COLORS.border, gap: 10 },
  cardTop: {
    paddingHorizontal: 18,
    paddingTop: 18,
    paddingBottom: 10,
    borderTopLeftRadius: 12,
    borderTopRightRadius: 12,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderBottomWidth: 0,
    borderColor: COLORS.border,
    gap: 10,
  },
  cardSolo: {
    paddingBottom: 18,
    borderBottomWidth: 1,
    borderBottomLeftRadius: 12,
    borderBottomRightRadius: 12,
    marginBottom: 18,
  },
  cardSlice: {
    backgroundColor: COLORS.card,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 18,
    paddingVertical: 6,
  },
  cardBottom: {
    borderBottomWidth: 1,
    borderBottomLeftRadius: 12,
    borderBottomRightRadius: 12,
    paddingBottom: 18,
    marginBottom: 18,
  },
  heroCard: { padding: 18, borderRadius: 12, backgroundColor: COLORS.creamLight, borderWidth: 1, borderColor: COLORS.border, gap: 12 },
  heroTitle: { fontFamily: FONTS.display, fontSize: 28, lineHeight: 34, color: COLORS.ink },
  heading: { fontFamily: FONTS.display, fontSize: 23, lineHeight: 29, color: COLORS.ink },
  sectionTitleSmall: { fontFamily: FONTS.bold, fontSize: 16, lineHeight: 22, color: COLORS.primaryDeep },
  rowTitle: { fontFamily: FONTS.bold, fontSize: 18, lineHeight: 24, color: COLORS.ink, flexShrink: 1 },
  body: { fontFamily: FONTS.regular, fontSize: 18, lineHeight: 26, color: COLORS.muted },
  meta: { fontFamily: FONTS.regular, fontSize: 16, lineHeight: 22, color: COLORS.muted },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: COLORS.creamDeep, borderWidth: 1, borderColor: COLORS.border, borderRadius: 999, paddingVertical: 6, paddingHorizontal: 12 },
  chipText: { fontFamily: FONTS.bold, fontSize: 14, lineHeight: 18, color: COLORS.primaryDeep },
  statsRow: { flexDirection: 'row', gap: 8 },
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
  optionWrap: { flex: 1, minWidth: 0 },
  option: { justifyContent: 'center', minHeight: 56, borderRadius: 8, padding: 8, backgroundColor: COLORS.creamDeep, borderWidth: 1, borderColor: COLORS.border },
  selected: { backgroundColor: COLORS.primaryDeep, borderColor: COLORS.primaryDeep },
  choice: { fontFamily: FONTS.bold, textAlign: 'center', fontSize: 15, lineHeight: 20, color: COLORS.ink },
  on: { color: '#FFFFFF' },
  manageRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  manageIcon: { marginTop: 2 },
  manageLabel: { fontFamily: FONTS.regular, fontSize: 15, lineHeight: 20, color: COLORS.muted },
  manageValue: { fontFamily: FONTS.bold, fontSize: 17, lineHeight: 23, color: COLORS.ink },
  rosterItem: { gap: 8 },
  rosterItemSep: { borderTopWidth: 1, borderTopColor: COLORS.border, paddingTop: 12, marginTop: 4 },
  rosterRowTouch: { width: '100%' },
  rosterRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60, paddingVertical: 6 },
  segmentBlock: { gap: 8 },
  segmentDivider: { borderTopWidth: 1, borderTopColor: COLORS.border, paddingTop: 12 },
  segment: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  dayDot: { minWidth: 44, minHeight: 44, borderRadius: 999, backgroundColor: COLORS.primaryDeep, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
  dayText: { color: '#FFFFFF', fontFamily: FONTS.bold, fontSize: 17 },
  error: { fontFamily: FONTS.bold, color: COLORS.red, fontSize: 16, lineHeight: 22 },
  feedbackOk: { fontFamily: FONTS.medium, fontSize: 16, lineHeight: 22, color: COLORS.green, backgroundColor: COLORS.greenBg, padding: 12, borderRadius: 10 },
  photo: { width: '100%', aspectRatio: 4 / 3, borderRadius: 12, backgroundColor: COLORS.creamDeep, borderWidth: 1, borderColor: COLORS.border },
  markDoneBtn: { backgroundColor: COLORS.green },
  whatsappBtn: { backgroundColor: COLORS.green },
  shareSection: { borderTopWidth: 1, borderTopColor: COLORS.border, paddingTop: 12, marginTop: 4, gap: 10 },
  shareSectionTitle: { fontFamily: FONTS.bold, fontSize: 16, lineHeight: 22, color: COLORS.ink },
  shareActionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  shareActionBtn: { flexGrow: 1, flexBasis: 150 },
  publishedBanner: {
    padding: 18,
    borderRadius: 12,
    backgroundColor: COLORS.greenBg,
    borderWidth: 1.5,
    borderColor: COLORS.green,
    gap: 10,
  },
  bannerTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  bannerTitleRow: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 8 },
  bannerTitle: { flex: 1, minWidth: 0, fontFamily: FONTS.display, fontSize: 20, lineHeight: 26, color: COLORS.ink },
  bannerCloseBtn: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
});
