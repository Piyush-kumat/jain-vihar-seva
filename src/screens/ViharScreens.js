import { matchesStartCity } from '../data/cities.mjs';
import { GoogleMapsButton, RoutePreview } from '../components/WalkingMap';
import Text from '../components/AppText';
import React, { memo, useCallback, useMemo, useState } from 'react';
import { Alert, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { FlashList } from '@shopify/flash-list';
import { COLORS, FONTS, canAdmin, formatDate, todayISO } from '../theme';
import { useAppActions, useAppData, useAuth, useI18n } from '../store/AppContext';
import { Avatar, EmptyState, PrimaryButton, SecondaryButton } from '../components/ui';
import { ListPage, Page, RouteCard } from '../components/Accessible';
import { AnimatedPressable, hapticError, hapticSelection, hapticSuccess } from '../components/motion';
import {
  callMobile,
  downloadPhotoToGallery,
  openWhatsAppChat,
  shareViharInvite,
} from '../services/media';
import { AuthedImage } from '../components/AuthedImage';
import { personalCardStats } from '../store/personalCardStats';
import { PosterSheet } from '../components/Poster';

const EMPTY_LIST = [];

const viharKeyExtractor = (v) => v.id;
const detailKeyExtractor = (item) => item.key;
const detailGetItemType = (item) => item.type;

// Mistral editorial palette (DESIGN.md): ink text on white/cream panels,
// primaryDeep orange for icons and actions. White on primaryDeep passes AA
// (5.0:1); white on primary (#fa520f, 3.3:1) does not at button label sizes.
const START_SLOTS = {
  morning: { labelKey: 'slot_morning', icon: 'sunny-outline' },
  afternoon: { labelKey: 'slot_afternoon', icon: 'partly-sunny-outline' },
  evening: { labelKey: 'slot_evening', icon: 'moon-outline' },
};

function formatDisplayMobile(mobile) {
  const raw = String(mobile || '').trim();
  if (!raw) return '';
  if (raw.startsWith('+')) return raw;
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 10) return `+91 ${digits.slice(0, 5)} ${digits.slice(5)}`;
  if (digits.length === 12 && digits.startsWith('91')) {
    return `+91 ${digits.slice(2, 7)} ${digits.slice(7)}`;
  }
  return `+91 ${raw}`;
}

function findMatchingSaint(saints, rawName, preferredCategory) {
  const needle = String(rawName || '').trim().toLowerCase();
  if (!needle || !Array.isArray(saints) || saints.length === 0) return null;
  let fallback = null;
  for (let i = 0; i < saints.length; i++) {
    const st = saints[i];
    if (!st || !st.photoVersion) continue;
    const stName = String(st.name || '').trim().toLowerCase();
    if (!stName) continue;
    if (stName === needle) {
      if (!preferredCategory || st.category === preferredCategory) return st;
      if (!fallback) fallback = st;
    }
  }
  return fallback;
}

const SectionCard = memo(function SectionCard({ icon, title, children }) {
  return (
    <View style={styles.card}>
      <View style={styles.cardHead}>
        <Ionicons accessible={false} name={icon} size={26} color={COLORS.primaryDeep} />
        <Text style={styles.cardTitle}>{title}</Text>
      </View>
      {children}
    </View>
  );
});

const InfoRow = memo(function InfoRow({ icon, label, value }) {
  return (
    <View style={styles.infoRow}>
      <View style={styles.infoIcon}>
        <Ionicons accessible={false} name={icon} size={24} color={COLORS.primaryDeep} />
      </View>
      <View style={styles.infoText}>
        <Text style={styles.infoLabel}>{label}</Text>
        <Text style={styles.infoValue}>{value}</Text>
      </View>
    </View>
  );
});

const ViharListRow = memo(function ViharListRow({ vihar, joined, todayRec, onOpenVihar, wide }) {
  const handlePress = useCallback(() => {
    onOpenVihar(vihar.id);
  }, [onOpenVihar, vihar.id]);

  return (
    <View style={wide ? styles.viharRowWide : styles.viharRow}>
      <RouteCard vihar={vihar} joined={joined} todayRec={todayRec} onPress={handlePress} />
    </View>
  );
});

const CardSectionHeader = memo(function CardSectionHeader({ icon, title, subtitle, hasBody, spaced, wide }) {
  return (
    <View
      style={[
        styles.cardTop,
        !hasBody && styles.cardTopClosed,
        spaced && (wide ? styles.cardSectionGapWide : styles.cardSectionGap),
      ]}
    >
      <View style={styles.cardHeadTight}>
        <Ionicons accessible={false} name={icon} size={26} color={COLORS.primaryDeep} />
        <Text style={styles.cardTitle}>{title}</Text>
      </View>
      {!!subtitle && <Text style={styles.cardSubtitle}>{subtitle}</Text>}
    </View>
  );
});

const EmptyRouteRow = memo(function EmptyRouteRow({ body, startCity, destination, hasNote }) {
  return (
    <View style={[styles.cardMid, hasNote ? styles.emptyRouteWrap : styles.cardBottom]}>
      <View style={styles.emptyRoute}>
        <Text style={styles.body}>{body}</Text>
        {(!!startCity || !!destination) && (
          <GoogleMapsButton from={startCity} to={destination} style={styles.emptyRouteMapsBtn} />
        )}
      </View>
    </View>
  );
});

const SegmentRow = memo(function SegmentRow({
  segment,
  index,
  segmentKey,
  isLast,
  hasRouteNote,
  collapsible,
  routeTitle,
  dayKmText,
}) {
  const closeBottom = isLast && !hasRouteNote;
  return (
    <View style={[styles.cardMid, closeBottom ? styles.cardBottom : styles.segmentRowSpace]}>
      <View style={[styles.segment, index > 0 && styles.segmentDivider]}>
        <View style={styles.segmentHead}>
          <View style={styles.dayDot}>
            <Text style={styles.dayText}>{segment.day}</Text>
          </View>
          <View style={styles.segmentText}>
            <Text style={styles.segRoute}>{routeTitle}</Text>
            <Text style={styles.secondary}>{dayKmText}</Text>
          </View>
        </View>
        <RoutePreview
          key={segmentKey}
          pins={segment.pins}
          from={segment.from}
          to={segment.to}
          dayNumber={segment.day}
          showDirections={true}
          showDistanceCaption={false}
          collapsible={collapsible}
          defaultExpanded={index === 0}
        />
      </View>
    </View>
  );
});

const RouteNoteRow = memo(function RouteNoteRow({ note }) {
  return (
    <View style={[styles.cardMid, styles.cardBottom]}>
      <Text style={styles.note}>{note}</Text>
    </View>
  );
});

const EmptyParticipantsRow = memo(function EmptyParticipantsRow({ text }) {
  return (
    <View style={[styles.cardMid, styles.cardBottom]}>
      <Text style={styles.body}>{text}</Text>
    </View>
  );
});

const ParticipantRow = memo(function ParticipantRow({
  sevak,
  isCurrentUser,
  isPresent,
  admin,
  memberPhotoSource,
  onOpenMember,
  youParen,
  presentWord,
  callLabel,
  whatsappLabel,
  isFirst,
  isLast,
}) {
  const handlePress = useCallback(() => {
    if (admin) onOpenMember(sevak.id);
  }, [admin, onOpenMember, sevak.id]);

  const handleCall = useCallback(() => {
    if (sevak.mobile) callMobile(sevak.mobile);
  }, [sevak.mobile]);

  const handleWhatsApp = useCallback(() => {
    if (sevak.mobile) openWhatsAppChat(sevak.mobile);
  }, [sevak.mobile]);

  const avatarSource = useMemo(
    () => (sevak.avatarVersion && typeof memberPhotoSource === 'function'
      ? memberPhotoSource(sevak.id, sevak.avatarVersion)
      : null),
    [sevak.id, sevak.avatarVersion, memberPhotoSource],
  );

  const displayMobile = formatDisplayMobile(sevak.mobile);
  const showContactActions = !isCurrentUser && !!sevak.mobile;

  return (
    <View style={[styles.cardMid, isLast && styles.cardBottom]}>
      <View style={[styles.participantWrap, !isFirst && styles.participantDivider]}>
        <Pressable
          disabled={!admin}
          accessibilityRole={admin ? 'button' : undefined}
          onPress={handlePress}
          style={({ pressed }) => [styles.participant, admin && pressed && styles.pressed]}
        >
          <Avatar
            name={sevak.name}
            size={50}
            color={COLORS.primaryDeep}
            photoSource={avatarSource}
          />
          <View style={styles.participantText}>
            <View style={styles.participantNameRow}>
              <Text style={styles.participantName}>
                {sevak.name}
                {isCurrentUser ? ` ${youParen}` : ''}
              </Text>
              {isPresent && (
                <View style={styles.presentPill} accessible accessibilityLabel={presentWord}>
                  <Ionicons accessible={false} name="checkmark-circle" size={14} color={COLORS.green} />
                  <Text style={styles.presentPillText}>{presentWord}</Text>
                </View>
              )}
            </View>
            {!!sevak.city && (
              <View style={styles.participantMetaRow}>
                <Ionicons accessible={false} name="location-outline" size={15} color={COLORS.muted} />
                <Text style={styles.secondary}>{sevak.city}</Text>
              </View>
            )}
            {!!displayMobile && (
              <Text selectable style={styles.participantPhone}>{displayMobile}</Text>
            )}
          </View>
          {admin && <Ionicons accessible={false} name="chevron-forward" size={22} color={COLORS.primaryDeep} />}
        </Pressable>

        {showContactActions && (
          <View style={styles.contactRow}>
            <AnimatedPressable
              pressScale={0.96}
              haptic="light"
              accessibilityRole="button"
              accessibilityLabel={`${callLabel} ${sevak.name}`}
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
              accessibilityLabel={`${whatsappLabel} ${sevak.name}`}
              onPress={handleWhatsApp}
              style={styles.whatsappPill}
            >
              <Ionicons accessible={false} name="logo-whatsapp" size={18} color={COLORS.green} />
              <Text style={styles.whatsappPillText}>{whatsappLabel}</Text>
            </AnimatedPressable>
          </View>
        )}
      </View>
    </View>
  );
});

export function ViharListScreen({ navigate }) {
  const { t } = useI18n();
  const { currentUser } = useAuth();
  const { indexes } = useAppData();
  const { width } = useWindowDimensions();
  const narrow = width < 340;
  const wide = width >= 600;
  const today = todayISO();
  const userId = currentUser?.id;
  const vihars = indexes?.approvedVihars || EMPTY_LIST;

  const onOpenVihar = useCallback((viharId) => {
    navigate('viharDetail', { viharId });
  }, [navigate]);

  const extraData = useMemo(
    () => ({
      registeredKeys: indexes?.registeredKeys,
      attByViharUserDate: indexes?.attByViharUserDate,
      userId,
      today,
      wide,
    }),
    [indexes?.registeredKeys, indexes?.attByViharUserDate, userId, today, wide],
  );

  const renderItem = useCallback(({ item }) => {
    const joined = !!(userId && indexes?.registeredKeys?.has(`${item.id}:${userId}`));
    const todayRec = userId ? indexes?.attByViharUserDate?.get(`${item.id}:${userId}:${today}`) : undefined;
    return (
      <ViharListRow
        vihar={item}
        joined={joined}
        todayRec={todayRec}
        onOpenVihar={onOpenVihar}
        wide={wide}
      />
    );
  }, [indexes?.registeredKeys, indexes?.attByViharUserDate, userId, today, onOpenVihar, wide]);

  const emptyElement = useMemo(() => <EmptyState title={t('no_routes_title')} />, [t]);
  const listContentStyle = useMemo(
    () => [styles.listContent, { paddingHorizontal: narrow ? 14 : wide ? 28 : 18 }],
    [narrow, wide],
  );

  return (
    <ListPage title={t('vihar_routes_title')} padded={false}>
      <FlashList
        data={vihars}
        renderItem={renderItem}
        keyExtractor={viharKeyExtractor}
        extraData={extraData}
        ListEmptyComponent={emptyElement}
        contentContainerStyle={listContentStyle}
        keyboardShouldPersistTaps="handled"
      />
    </ListPage>
  );
}

// Screen 3 - Vihar Details
export function ViharDetailScreen({ viharId, navigate, goBack }) {
  const { t, tp, language } = useI18n();
  const auth = useAuth();
  const actions = useAppActions();
  const { state, indexes, sanghById } = useAppData();
  const { registerForVihar, withdrawRegistration, markAttendance } = actions;
  const { width } = useWindowDimensions();

  const currentUser = auth?.currentUser;
  const photoSource = actions?.photoSource || auth?.photoSource;
  const memberPhotoSource = actions?.memberPhotoSource || auth?.memberPhotoSource;
  const saintPhotoSource = actions?.saintPhotoSource || auth?.saintPhotoSource;
  const viharShareUrl = actions?.viharShareUrl || auth?.viharShareUrl;

  const [feedback, setFeedback] = useState(null);
  const [photoNote, setPhotoNote] = useState(null);
  const [savingPhoto, setSavingPhoto] = useState(false);
  const [posterOpen, setPosterOpen] = useState(false);

  const narrow = width < 340;
  const wide = width >= 600;
  const today = todayISO();
  const userId = currentUser?.id;
  const admin = canAdmin(currentUser?.role);

  const rawVihar = indexes?.viharsById?.get(viharId);
  const v = rawVihar && rawVihar.approvalStatus === 'approved' ? rawVihar : null;

  const ended = !!(v && (v.status === 'completed' || v.completedAt));
  const registered = !!(
    v &&
    userId &&
    (indexes?.registeredKeys?.has(`${v.id}:${userId}`) ||
      (Array.isArray(v.registeredUserIds) && v.registeredUserIds.includes(userId)))
  );
  const todayRec = v && userId ? indexes?.attByViharUserDate?.get(`${v.id}:${userId}:${today}`) : undefined;
  const hasVerifiedAtt = !!(v && userId && indexes?.verifiedViharUserKeys?.has(`${v.id}:${userId}`));
  const myPresentOnVihar = !!(
    v &&
    userId &&
    (hasVerifiedAtt || (Array.isArray(v.presentUserIds) && v.presentUserIds.includes(userId)))
  );
  const canDownloadCard = !!(
    v &&
    currentUser &&
    (myPresentOnVihar || (ended && registered) || admin)
  );

  const presentIdSet = useMemo(() => {
    const set = new Set();
    if (!v) return set;
    if (Array.isArray(v.presentUserIds)) {
      for (let i = 0; i < v.presentUserIds.length; i++) {
        if (v.presentUserIds[i] != null) set.add(v.presentUserIds[i]);
      }
    }
    if (admin) {
      const attSet = indexes?.attUsersByVihar?.get(v.id);
      if (attSet) attSet.forEach((uid) => set.add(uid));
    } else if (hasVerifiedAtt && userId != null) {
      set.add(userId);
    }
    return set;
  }, [v, admin, indexes?.attUsersByVihar, hasVerifiedAtt, userId]);

  const sevaks = useMemo(() => {
    if (!v) return EMPTY_LIST;
    const usersById = indexes?.usersById;
    if (!usersById) return EMPTY_LIST;
    const seen = new Set();
    const presentList = [];
    const joinedList = [];

    const addUser = (uid, isPresent) => {
      if (uid == null || seen.has(uid)) return;
      const u = usersById.get(uid);
      if (!u) return;
      seen.add(uid);
      if (isPresent) presentList.push(u);
      else joinedList.push(u);
    };

    presentIdSet.forEach((uid) => addUser(uid, true));

    if (Array.isArray(v.registeredUserIds)) {
      for (let i = 0; i < v.registeredUserIds.length; i++) {
        const uid = v.registeredUserIds[i];
        addUser(uid, presentIdSet.has(uid));
      }
    }

    const regs = indexes?.regsByVihar?.get(v.id);
    if (Array.isArray(regs)) {
      for (let i = 0; i < regs.length; i++) {
        const reg = regs[i];
        const uid = typeof reg === 'string' ? reg : reg?.userId;
        addUser(uid, presentIdSet.has(uid));
      }
    }

    const byName = (a, b) => String(a.name || '').localeCompare(String(b.name || ''));
    presentList.sort(byName);
    joinedList.sort(byName);
    return [...presentList, ...joinedList];
  }, [v, indexes?.usersById, indexes?.regsByVihar, presentIdSet]);

  const approvedSaints = indexes?.approvedSaints || state?.saints || EMPTY_LIST;
  const matchedSadhuSaint = useMemo(
    () => (v?.sadhuName ? findMatchingSaint(approvedSaints, v.sadhuName, 'sadhu') : null),
    [approvedSaints, v?.sadhuName],
  );
  const matchedSadhviSaint = useMemo(
    () => (v?.sadhviName ? findMatchingSaint(approvedSaints, v.sadhviName, 'sadhvi') : null),
    [approvedSaints, v?.sadhviName],
  );

  const matchedSadhuPhoto = useMemo(
    () => (matchedSadhuSaint?.photoVersion && typeof saintPhotoSource === 'function'
      ? saintPhotoSource(matchedSadhuSaint.id, matchedSadhuSaint.photoVersion)
      : null),
    [matchedSadhuSaint?.id, matchedSadhuSaint?.photoVersion, saintPhotoSource],
  );

  const matchedSadhviPhoto = useMemo(
    () => (matchedSadhviSaint?.photoVersion && typeof saintPhotoSource === 'function'
      ? saintPhotoSource(matchedSadhviSaint.id, matchedSadhviSaint.photoVersion)
      : null),
    [matchedSadhviSaint?.id, matchedSadhviSaint?.photoVersion, saintPhotoSource],
  );

  const groupPhotoSource = useMemo(
    () => (v?.photoVersion && typeof photoSource === 'function' ? photoSource(v.id, v.photoVersion) : null),
    [v?.id, v?.photoVersion, photoSource],
  );

  const sanghName = v
    ? (indexes?.sanghsById?.get(v.sanghId)?.name || sanghById?.(v.sanghId)?.name || v.sanghId)
    : '';

  const posterPhotoSource = useMemo(
    () => (posterOpen && v?.photoVersion && typeof photoSource === 'function'
      ? photoSource(v.id, v.photoVersion)
      : null),
    [posterOpen, v?.id, v?.photoVersion, photoSource],
  );

  const posterAvatarSource = useMemo(
    () => (posterOpen && currentUser?.avatarVersion && typeof memberPhotoSource === 'function'
      ? memberPhotoSource(currentUser.id, currentUser.avatarVersion)
      : null),
    [posterOpen, currentUser?.id, currentUser?.avatarVersion, memberPhotoSource],
  );

  const userPosterData = useMemo(() => {
    if (!posterOpen || !v || !currentUser) return null;
    const stats = personalCardStats(v, indexes.attByUser.get(userId) || EMPTY_LIST, indexes.viharsById);
    const sameDay = !v.endDate || v.startDate === v.endDate;
    const dates = sameDay
      ? formatDate(v.startDate, language)
      : t('date_range', { start: formatDate(v.startDate, language), end: formatDate(v.endDate, language) });
    const slotInfo = START_SLOTS[v.startSlot] || null;
    const vStatus = v.status || (ended ? 'completed' : 'active');
    return {
      mode: 'user',
      previousCount: stats.previousCount,
      walkingDays: stats.walkingDays.map(day => ({ ...day, label: formatDate(day.date, language) })),
      downloaderName: currentUser.name || '',
      downloaderCity: currentUser.city || '',
      title: v.title,
      sadhuName: v.sadhuName || '',
      sadhuCount: v.sadhuCount || 0,
      sadhviName: v.sadhviName || '',
      sadhviCount: v.sadhviCount || 0,
      startSlotLabel: slotInfo ? t(slotInfo.labelKey) : '',
      route: t('route_line', { start: v.startCity, dest: v.destination, km: v.distanceKm }),
      startCity: v.startCity || '',
      destination: v.destination || '',
      distanceKm: v.distanceKm || 0,
      daysCount: (v.routeSegments || []).length || 1,
      sanghName: sanghName || '',
      dates,
      status: vStatus,
      labels: {
        walked: t('poster_walked'),
        previous: t('poster_previous'),
        unrecorded: t('poster_unrecorded'),
        jai: t('jai_jinendra'),
        tagline: t('poster_tagline'),
        sevaCompleted: t('poster_seva_completed'),
        sevaBlessing: t('poster_seva_blessing'),
        storyQuote: t('poster_story_quote'),
        joinCta: t('poster_join_cta'),
        sadhuLabel: t('poster_sadhu_label'),
        sadhuCountBadge: v.sadhuCount > 0 ? tp('sadhu_count_value', v.sadhuCount) : '',
        sadhviLabel: t('poster_sadhvi_label'),
        sadhviCountBadge: v.sadhviCount > 0 ? tp('sadhvi_count_value', v.sadhviCount) : '',
        from: t('poster_from'),
        to: t('poster_to'),
        route: t('poster_route_word'),
        kmUnit: t('poster_km_unit'),
        formatFeed: t('poster_format_feed'),
        formatStory: t('poster_format_story'),
        shareStoryBtn: t('poster_share_story_btn'),
      },
    };
  }, [posterOpen, v, currentUser, indexes, userId, language, sanghName, ended, t, tp]);

  const openPoster = useCallback(() => {
    hapticSelection();
    setPosterOpen(true);
  }, []);

  const closePoster = useCallback(() => {
    setPosterOpen(false);
  }, []);

  const onShareVihar = useCallback(async () => {
    if (!v) return;
    hapticSelection();
    const url = typeof viharShareUrl === 'function' ? viharShareUrl(v.id) : '';
    const routeText = t('route_line', { start: v.startCity, dest: v.destination, km: v.distanceKm });
    const sameDay = !v.endDate || v.startDate === v.endDate;
    const datesText = sameDay
      ? formatDate(v.startDate, language)
      : t('date_range', { start: formatDate(v.startDate, language), end: formatDate(v.endDate, language) });
    const message = t('share_vihar_invite_body', {
      title: v.title,
      route: routeText,
      dates: datesText,
      url,
    });
    try {
      await shareViharInvite({
        vihar: v,
        sanghName,
        url,
        message,
      });
    } catch {
      hapticError();
    }
  }, [v, viharShareUrl, sanghName, language, t]);

  const downloadGroupPhoto = useCallback(async () => {
    if (!v || savingPhoto || typeof photoSource !== 'function') return;
    setSavingPhoto(true);
    setPhotoNote(null);
    try {
      await downloadPhotoToGallery(photoSource(v.id, v.photoVersion), 'vihar-group-' + v.id.slice(0, 8));
      hapticSuccess();
      setPhotoNote({ ok: true, text: t('photo_saved_gallery') });
    } catch (error) {
      hapticError();
      setPhotoNote({
        ok: false,
        text: error.code === 'permission' ? t('photo_permission_needed') : t('photo_download_failed'),
      });
    } finally {
      setSavingPhoto(false);
    }
  }, [v, savingPhoto, photoSource, t]);

  const act = useCallback(async (action) => {
    if (!v) return;
    setFeedback({ busy: true, ok: true });
    const res = await action(v.id);
    if (res.ok) {
      hapticSuccess();
      setFeedback(null);
    } else {
      hapticError();
      setFeedback(res);
    }
  }, [v]);

  const onRegister = useCallback(() => {
    act(registerForVihar);
  }, [act, registerForVihar]);

  const onCheckIn = useCallback(() => {
    act(markAttendance);
  }, [act, markAttendance]);

  const confirmWithdraw = useCallback(() => {
    if (!v) return;
    Alert.alert(t('withdraw_title'), t('withdraw_confirm', { name: v.title }), [
      { text: t('cancel'), style: 'cancel' },
      {
        text: t('withdraw_confirm_btn'),
        style: 'destructive',
        onPress: async () => {
          setFeedback({ busy: true, ok: true });
          const res = await withdrawRegistration(v.id);
          if (res.ok) {
            hapticSuccess();
            setFeedback({ ok: true, message: t('withdrawn_msg') });
          } else {
            hapticError();
            setFeedback(res);
          }
        },
      },
    ]);
  }, [v, t, withdrawRegistration]);

  const onOpenMember = useCallback((memberId) => {
    navigate('member', { userId: memberId });
  }, [navigate]);

  const youParen = t('you_paren');
  const presentWord = t('poster_present');
  const callLabel = t('call_btn');
  const whatsappLabel = t('whatsapp_btn');

  const detailItems = useMemo(() => {
    if (!v) return EMPTY_LIST;
    const items = [];
    const segments = Array.isArray(v.routeSegments) ? v.routeSegments : EMPTY_LIST;
    const hasRouteNote = !!v.routeNote;
    const collapsible = segments.length > 1;

    items.push({
      type: 'cardHeader',
      key: 'header:route',
      icon: 'footsteps-outline',
      title: t('route_by_day_title'),
      hasBody: true,
      spaced: false,
    });

    if (segments.length === 0) {
      items.push({
        type: 'emptyRoute',
        key: 'empty:route',
        body: t('route_tba_body'),
        startCity: v.startCity,
        destination: v.destination,
        hasNote: hasRouteNote,
      });
    } else {
      for (let idx = 0; idx < segments.length; idx++) {
        const r = segments[idx];
        const segKey = String(r.day ?? idx);
        items.push({
          type: 'segment',
          key: 'seg:' + segKey,
          segmentKey: segKey,
          segment: r,
          index: idx,
          isLast: idx === segments.length - 1,
          hasRouteNote,
          collapsible,
          routeTitle: t('route_from_to', { from: r.from, to: r.to }),
          dayKmText: t('day_km', { day: r.day, km: r.km }),
        });
      }
    }

    if (hasRouteNote) {
      items.push({
        type: 'routeNote',
        key: 'note:route',
        note: v.routeNote,
      });
    }

    const rawFellowTitle = t('fellow_sevaks_title', { count: sevaks.length });
    const fellowTitle = rawFellowTitle.includes(String(sevaks.length))
      ? rawFellowTitle
      : (sevaks.length > 0 ? `${rawFellowTitle} (${sevaks.length})` : rawFellowTitle);

    items.push({
      type: 'cardHeader',
      key: 'header:participants',
      icon: 'people-outline',
      title: fellowTitle,
      subtitle: t('fellow_sevaks_note'),
      hasBody: true,
      spaced: true,
    });

    if (sevaks.length === 0) {
      items.push({
        type: 'emptyParticipants',
        key: 'empty:participants',
        text: t('no_fellow_sevaks'),
      });
    } else {
      for (let i = 0; i < sevaks.length; i++) {
        const s = sevaks[i];
        items.push({
          type: 'participant',
          key: 'participant:' + s.id,
          sevak: s,
          isCurrentUser: s.id === userId,
          isPresent: presentIdSet.has(s.id),
          isFirst: i === 0,
          isLast: i === sevaks.length - 1,
        });
      }
    }

    return items;
  }, [v, sevaks, userId, presentIdSet, t]);

  const listContentStyle = useMemo(
    () => [styles.listContent, { paddingHorizontal: narrow ? 14 : wide ? 28 : 18 }],
    [narrow, wide],
  );

  const listHeader = useMemo(() => {
    if (!v) return null;
    const totalKm = v.distanceKm;
    const isErrorMsg = feedback && !feedback.ok;
    const isOkMsg = feedback && feedback.ok && !feedback.busy && !!feedback.message;
    const isOrganiser = !!v.createdBy && v.createdBy === userId;
    const sadhuName = String(v.sadhuName || '').trim();
    const hasSadhu = !!(sadhuName || v.sadhuCount > 0);
    const sadhviName = String(v.sadhviName || '').trim();
    const hasSadhvi = !!(sadhviName || v.sadhviCount > 0);
    const slot = START_SLOTS[v.startSlot] || null;
    const scheduleText = String(v.schedule || '').trim();
    const sectionGap = wide ? 22 : 18;

    return (
      <View style={[styles.detailHeader, { gap: sectionGap, paddingBottom: sectionGap }]}>
        <View style={styles.card}>
          <Text style={styles.routeTitle}>{v.title}</Text>
          <Text style={styles.body}>{t('route_line', { start: v.startCity, dest: v.destination, km: totalKm })}</Text>
          {hasSadhu && (
            <View style={styles.saintBlock}>
              <View style={styles.saintBlockTop}>
                {!!matchedSadhuPhoto && (
                  <View style={styles.saintAvatarWrap}>
                    <AuthedImage
                      source={matchedSadhuPhoto}
                      style={styles.saintAvatarPhoto}
                      accessibilityLabel={sadhuName || t('sadhu_section_title')}
                    />
                  </View>
                )}
                <View style={styles.saintBlockBody}>
                  <View style={styles.saintBlockHead}>
                    <Ionicons accessible={false} name="person-outline" size={20} color={COLORS.primaryDeep} />
                    <Text style={styles.saintBlockTitle}>{t('sadhu_section_title')}</Text>
                  </View>
                  {!!sadhuName && (
                    <InfoRow icon="person-outline" label={t('sadhu_name_word')} value={sadhuName} />
                  )}
                  {v.sadhuCount > 0 && (
                    <InfoRow icon="people-circle-outline" label={t('sadhu_count_word')} value={tp('sadhu_count_value', v.sadhuCount)} />
                  )}
                </View>
              </View>
            </View>
          )}
          {hasSadhvi && (
            <View style={styles.saintBlock}>
              <View style={styles.saintBlockTop}>
                {!!matchedSadhviPhoto && (
                  <View style={styles.saintAvatarWrap}>
                    <AuthedImage
                      source={matchedSadhviPhoto}
                      style={styles.saintAvatarPhoto}
                      accessibilityLabel={sadhviName || t('sadhvi_section_title')}
                    />
                  </View>
                )}
                <View style={styles.saintBlockBody}>
                  <View style={styles.saintBlockHead}>
                    <Ionicons accessible={false} name="flower-outline" size={20} color={COLORS.primaryDeep} />
                    <Text style={styles.saintBlockTitle}>{t('sadhvi_section_title')}</Text>
                  </View>
                  {!!sadhviName && (
                    <InfoRow icon="flower-outline" label={t('sadhvi_name_word')} value={sadhviName} />
                  )}
                  {v.sadhviCount > 0 && (
                    <InfoRow icon="people-circle-outline" label={t('sadhvi_count_word')} value={tp('sadhvi_count_value', v.sadhviCount)} />
                  )}
                </View>
              </View>
            </View>
          )}
          <InfoRow
            icon="calendar-outline"
            label={t('dates_word')}
            value={t('date_range', { start: formatDate(v.startDate, language), end: formatDate(v.endDate, language) })}
          />
          <InfoRow icon="people-outline" label={t('sangh_word')} value={sanghName} />
          <GoogleMapsButton vihar={v} label={t('open_full_route_maps')} style={styles.mapsAction} />
          <SecondaryButton
            icon="share-social-outline"
            title={t('share_vihar_link')}
            accessibilityLabel={`${t('share_vihar_link')}, ${v.title}`}
            onPress={onShareVihar}
            style={styles.shareAction}
          />
        </View>

        {canDownloadCard && (
          <View style={styles.sevaCard}>
            <View style={styles.sevaCardHead}>
              <View style={styles.sevaCardIcon}>
                <Ionicons accessible={false} name="ribbon-outline" size={24} color={COLORS.primaryDeep} />
              </View>
              <View style={styles.sevaCardText}>
                <Text style={styles.sevaCardTitle} accessibilityRole="header">
                  {t('your_seva_card_title')}
                </Text>
                <Text style={styles.sevaCardNote}>{t('your_seva_card_note')}</Text>
              </View>
            </View>
            <PrimaryButton
              icon="download-outline"
              title={t('download_seva_card')}
              onPress={openPoster}
              style={styles.sevaCardBtn}
            />
          </View>
        )}

        <SectionCard icon="time-outline" title={t('assembly_schedule_title')}>
          {!!slot && (
            <View style={styles.slotBadge}>
              <Ionicons accessible={false} name={slot.icon} size={22} color={COLORS.primaryDeep} />
              <Text style={styles.slotBadgeText}>{t('start_slot_word')}: {t(slot.labelKey)}</Text>
            </View>
          )}
          {!!scheduleText ? (
            <Text style={styles.body}>{scheduleText}</Text>
          ) : !slot ? (
            <Text style={styles.body}>{t('schedule_tba')}</Text>
          ) : null}
        </SectionCard>

        {!!v.photoVersion && (
          <SectionCard icon="image-outline" title={t('group_photo_title')}>
            <AuthedImage
              source={groupPhotoSource}
              style={styles.photo}
              accessibilityLabel={t('group_photo_title')}
            />
            {!!photoNote && (
              <Text
                accessibilityRole={photoNote.ok ? undefined : 'alert'}
                accessibilityLiveRegion="polite"
                style={photoNote.ok ? styles.photoNoteOk : styles.feedback}
              >
                {photoNote.text}
              </Text>
            )}
            <PrimaryButton
              icon="download-outline"
              title={savingPhoto ? t('please_wait') : t('photo_download')}
              disabled={savingPhoto}
              onPress={downloadGroupPhoto}
              style={styles.bigButton}
            />
          </SectionCard>
        )}

        <SectionCard icon={registered ? 'checkmark-circle-outline' : 'person-add-outline'} title={t('registration_title')}>
          {isErrorMsg && <Text accessibilityRole="alert" style={styles.feedback}>{feedback.error}</Text>}
          {isOkMsg && <Text accessibilityLiveRegion="polite" style={styles.feedbackOk}>{feedback.message}</Text>}
          {ended ? <Text style={styles.body}>{t('ended_body')}</Text> : registered ? (
            <>
              {isOrganiser && (
                <View style={styles.doneRow}>
                  <Ionicons accessible={false} name="shield-checkmark-outline" size={26} color={COLORS.primaryDeep} />
                  <Text style={styles.body}>{t('organiser_auto_body')}</Text>
                </View>
              )}
              <View style={styles.doneRow}>
                <Ionicons accessible={false} name="checkmark-circle" size={26} color={COLORS.green} />
                <Text accessibilityLiveRegion="polite" style={styles.body}>{t('you_registered_body')}</Text>
              </View>
              {todayRec ? (
                <View style={styles.doneRow}>
                  <Ionicons
                    accessible={false}
                    name={todayRec.verified ? 'shield-checkmark' : 'time-outline'}
                    size={26}
                    color={todayRec.verified ? COLORS.green : '#92400E'}
                  />
                  <Text
                    accessibilityLiveRegion="polite"
                    style={[styles.body, styles.statusBody, todayRec.verified ? styles.statusVerified : styles.statusAwaiting]}
                  >
                    {t(todayRec.verified ? 'today_marked_present_body' : 'today_awaiting_confirm_body')}
                  </Text>
                </View>
              ) : v.status !== 'active' ? (
                <Text style={styles.secondary}>{t('checkin_opens_on', { date: formatDate(v.startDate, language) })}</Text>
              ) : (
                <PrimaryButton
                  title={t('check_in_today_btn')}
                  disabled={feedback?.busy}
                  onPress={onCheckIn}
                  style={styles.bigButton}
                />
              )}
              {!isOrganiser && !hasVerifiedAtt && (
                <SecondaryButton
                  danger
                  icon="exit-outline"
                  title={t('withdraw_btn')}
                  disabled={feedback?.busy}
                  onPress={confirmWithdraw}
                  style={styles.withdrawButton}
                />
              )}
            </>
          ) : !matchesStartCity(currentUser?.city, v.startCity) ? (
            <Text style={styles.body}>{t('city_only', { city: v.startCity })}</Text>
          ) : (
            <>
              <Text style={styles.body}>{t('register_intro_body')}</Text>
              <PrimaryButton
                title={t('register_btn')}
                disabled={feedback?.busy}
                onPress={onRegister}
                style={styles.bigButton}
              />
            </>
          )}
        </SectionCard>
      </View>
    );
  }, [
    v,
    feedback,
    userId,
    currentUser?.city,
    ended,
    wide,
    t,
    tp,
    language,
    sanghName,
    matchedSadhuPhoto,
    matchedSadhviPhoto,
    onShareVihar,
    canDownloadCard,
    openPoster,
    groupPhotoSource,
    photoNote,
    savingPhoto,
    downloadGroupPhoto,
    registered,
    todayRec,
    hasVerifiedAtt,
    onCheckIn,
    confirmWithdraw,
    onRegister,
  ]);

  const listExtraData = useMemo(
    () => ({ language, admin, presentIdSet }),
    [language, admin, presentIdSet],
  );

  const renderItem = useCallback(({ item }) => {
    switch (item.type) {
      case 'cardHeader':
        return (
          <CardSectionHeader
            icon={item.icon}
            title={item.title}
            subtitle={item.subtitle}
            hasBody={item.hasBody}
            spaced={item.spaced}
            wide={wide}
          />
        );
      case 'emptyRoute':
        return (
          <EmptyRouteRow
            body={item.body}
            startCity={item.startCity}
            destination={item.destination}
            hasNote={item.hasNote}
          />
        );
      case 'segment':
        return (
          <SegmentRow
            segment={item.segment}
            index={item.index}
            segmentKey={item.segmentKey}
            isLast={item.isLast}
            hasRouteNote={item.hasRouteNote}
            collapsible={item.collapsible}
            routeTitle={item.routeTitle}
            dayKmText={item.dayKmText}
          />
        );
      case 'routeNote':
        return <RouteNoteRow note={item.note} />;
      case 'emptyParticipants':
        return <EmptyParticipantsRow text={item.text} />;
      case 'participant':
        return (
          <ParticipantRow
            sevak={item.sevak}
            isCurrentUser={item.isCurrentUser}
            isPresent={item.isPresent}
            admin={admin}
            memberPhotoSource={memberPhotoSource}
            onOpenMember={onOpenMember}
            youParen={youParen}
            presentWord={presentWord}
            callLabel={callLabel}
            whatsappLabel={whatsappLabel}
            isFirst={item.isFirst}
            isLast={item.isLast}
          />
        );
      default:
        return null;
    }
  }, [wide, admin, memberPhotoSource, onOpenMember, youParen, presentWord, callLabel, whatsappLabel]);

  if (!v) {
    return (
      <Page title={t('vihar_details_title')} goBack={goBack}>
        <EmptyState title={t('vihar_not_found_title')} body={t('vihar_not_found_body')} />
        <PrimaryButton title={t('go_back_btn')} onPress={goBack} style={styles.bigButton} />
      </Page>
    );
  }

  return (
    <ListPage title={t('vihar_details_title')} goBack={goBack} padded={false}>
      <FlashList
        data={detailItems}
        renderItem={renderItem}
        keyExtractor={detailKeyExtractor}
        getItemType={detailGetItemType}
        extraData={listExtraData}
        ListHeaderComponent={listHeader}
        contentContainerStyle={listContentStyle}
        keyboardShouldPersistTaps="handled"
      />
      <PosterSheet
        visible={posterOpen && !!userPosterData}
        poster={userPosterData}
        photoSource={posterPhotoSource}
        avatarSource={posterAvatarSource}
        mode="user"
        onClose={closePoster}
      />
    </ListPage>
  );
}

const styles = StyleSheet.create({
  listContent: {
    paddingTop: 18,
    paddingBottom: 36,
  },
  viharRow: {
    paddingBottom: 18,
  },
  viharRowWide: {
    paddingBottom: 22,
  },
  detailHeader: {
    width: '100%',
  },
  card: {
    backgroundColor: COLORS.card,
    borderRadius: 12,
    padding: 18,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  cardTop: {
    backgroundColor: COLORS.card,
    borderTopWidth: 1,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderColor: COLORS.border,
    borderTopLeftRadius: 12,
    borderTopRightRadius: 12,
    paddingTop: 18,
    paddingHorizontal: 18,
    paddingBottom: 12,
  },
  cardTopClosed: {
    borderBottomWidth: 1,
    borderBottomLeftRadius: 12,
    borderBottomRightRadius: 12,
    paddingBottom: 18,
  },
  cardMid: {
    backgroundColor: COLORS.card,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 18,
  },
  cardBottom: {
    borderBottomWidth: 1,
    borderBottomLeftRadius: 12,
    borderBottomRightRadius: 12,
    paddingBottom: 18,
  },
  cardSectionGap: {
    marginTop: 18,
  },
  cardSectionGapWide: {
    marginTop: 22,
  },
  cardHead: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 12,
  },
  cardHeadTight: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 10,
  },
  cardSubtitle: {
    fontFamily: FONTS.regular,
    fontSize: 15,
    lineHeight: 21,
    color: COLORS.muted,
    marginTop: 6,
  },
  cardTitle: {
    flexShrink: 1,
    minWidth: 0,
    fontFamily: FONTS.display,
    fontSize: 22,
    lineHeight: 28,
    color: COLORS.ink,
  },
  routeTitle: {
    fontFamily: FONTS.display,
    fontSize: 24,
    lineHeight: 31,
    color: COLORS.ink,
    flexShrink: 1,
    marginBottom: 12,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    flexWrap: 'wrap',
    marginTop: 12,
  },
  infoIcon: {
    width: 32,
    alignItems: 'center',
    marginRight: 8,
  },
  infoText: {
    flex: 1,
    flexShrink: 1,
    minWidth: 0,
  },
  infoLabel: {
    fontFamily: FONTS.regular,
    fontSize: 16,
    lineHeight: 21,
    color: COLORS.muted,
  },
  infoValue: {
    fontFamily: FONTS.bold,
    fontSize: 18,
    lineHeight: 24,
    color: COLORS.ink,
    flexShrink: 1,
  },
  saintBlock: {
    backgroundColor: COLORS.creamLight,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginTop: 12,
  },
  saintBlockTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  saintAvatarWrap: {
    width: 52,
    height: 52,
    borderRadius: 26,
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: COLORS.gold,
    backgroundColor: COLORS.creamDeep,
    marginTop: 2,
  },
  saintAvatarPhoto: {
    width: 52,
    height: 52,
    borderRadius: 26,
  },
  saintBlockBody: {
    flex: 1,
    minWidth: 0,
  },
  saintBlockHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  saintBlockTitle: {
    fontFamily: FONTS.display,
    fontSize: 18,
    lineHeight: 24,
    color: COLORS.primaryDeep,
    flexShrink: 1,
  },
  sevaCard: {
    backgroundColor: COLORS.cream,
    borderRadius: 14,
    padding: 18,
    borderWidth: 1.5,
    borderColor: COLORS.gold,
    gap: 14,
    shadowColor: '#8c3204',
    shadowOpacity: 0.1,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },
  sevaCardHead: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  sevaCardIcon: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: COLORS.creamDeep,
    borderWidth: 1.5,
    borderColor: COLORS.gold,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sevaCardText: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  sevaCardTitle: {
    fontFamily: FONTS.display,
    fontSize: 21,
    lineHeight: 27,
    color: COLORS.ink,
  },
  sevaCardNote: {
    fontFamily: FONTS.regular,
    fontSize: 16,
    lineHeight: 22,
    color: COLORS.muted,
  },
  sevaCardBtn: {
    minHeight: 56,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.primaryDeep,
    backgroundColor: COLORS.primaryDeep,
  },
  slotBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 8,
    backgroundColor: COLORS.cream,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginBottom: 10,
  },
  slotBadgeText: {
    fontFamily: FONTS.bold,
    fontSize: 17,
    lineHeight: 23,
    color: COLORS.primaryDeep,
    flexShrink: 1,
  },
  body: {
    fontFamily: FONTS.regular,
    fontSize: 18,
    lineHeight: 25,
    color: COLORS.ink,
    flexShrink: 1,
    marginBottom: 8,
  },
  secondary: {
    fontFamily: FONTS.regular,
    fontSize: 16,
    lineHeight: 22,
    color: COLORS.muted,
    flexShrink: 1,
  },
  doneRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 12,
  },
  statusBody: {
    flex: 1,
    minWidth: 0,
    marginBottom: 0,
  },
  statusVerified: {
    fontFamily: FONTS.bold,
    color: COLORS.green,
  },
  statusAwaiting: {
    fontFamily: FONTS.bold,
    color: '#92400E',
  },
  bigButton: {
    minHeight: 56,
    justifyContent: 'center',
    marginTop: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: COLORS.primaryDeep,
    backgroundColor: COLORS.primaryDeep,
  },
  withdrawButton: {
    marginTop: 10,
  },
  mapsAction: {
    marginTop: 16,
  },
  shareAction: {
    marginTop: 10,
  },
  emptyRouteWrap: {
    paddingBottom: 8,
  },
  emptyRoute: {
    gap: 8,
    marginBottom: 8,
  },
  emptyRouteMapsBtn: {
    marginTop: 4,
  },
  feedback: { fontFamily: FONTS.medium, fontSize: 18, color: COLORS.red, backgroundColor: COLORS.redBg, padding: 14, borderRadius: 12, marginBottom: 12 },
  feedbackOk: { fontFamily: FONTS.medium, fontSize: 17, lineHeight: 24, color: COLORS.green, backgroundColor: COLORS.greenBg, padding: 12, borderRadius: 10, marginBottom: 12 },
  segmentRowSpace: {
    paddingBottom: 16,
  },
  segment: {
    gap: 10,
  },
  segmentDivider: {
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  segmentHead: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    flexWrap: 'wrap',
  },
  dayDot: {
    minWidth: 44,
    minHeight: 44,
    borderRadius: 999,
    backgroundColor: COLORS.primaryDeep,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
    marginRight: 12,
  },
  dayText: {
    color: '#fff',
    fontFamily: FONTS.bold,
    fontSize: 17,
  },
  segmentText: {
    flex: 1,
    flexShrink: 1,
    minWidth: 0,
  },
  segRoute: {
    fontFamily: FONTS.medium,
    fontSize: 18,
    lineHeight: 24,
    color: COLORS.ink,
    flexShrink: 1,
  },
  photo: { width: '100%', aspectRatio: 4 / 3, borderRadius: 12, backgroundColor: COLORS.creamDeep, borderWidth: 1, borderColor: COLORS.border },
  photoNoteOk: { fontFamily: FONTS.medium, fontSize: 17, lineHeight: 24, color: COLORS.green, backgroundColor: COLORS.greenBg, padding: 12, borderRadius: 10 },
  note: {
    flexShrink: 1,
    minWidth: 0,
    fontFamily: FONTS.regular,
    fontSize: 16,
    lineHeight: 22,
    color: COLORS.muted,
  },
  participantWrap: {
    paddingVertical: 12,
    gap: 10,
  },
  participantDivider: {
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  participant: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 56,
  },
  pressed: {
    opacity: 0.7,
  },
  participantText: {
    flex: 1,
    flexShrink: 1,
    minWidth: 0,
    marginLeft: 12,
    gap: 3,
  },
  participantNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  participantName: {
    fontFamily: FONTS.bold,
    fontSize: 18,
    lineHeight: 24,
    color: COLORS.ink,
    flexShrink: 1,
  },
  presentPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.greenBg,
    borderWidth: 1,
    borderColor: '#BBF7D0',
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 3,
  },
  presentPillText: {
    fontFamily: FONTS.bold,
    fontSize: 13,
    lineHeight: 17,
    color: COLORS.green,
  },
  participantMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  participantPhone: {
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
    minWidth: 118,
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingHorizontal: 12,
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
    minWidth: 118,
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingHorizontal: 12,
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
});
