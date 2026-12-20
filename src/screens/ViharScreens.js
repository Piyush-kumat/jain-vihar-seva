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
import { hapticError, hapticSuccess } from '../components/motion';
import { downloadPhotoToGallery } from '../services/media';
import { AuthedImage } from '../components/AuthedImage';

const EMPTY_LIST = [];
const EMPTY_SET = new Set();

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

const CardSectionHeader = memo(function CardSectionHeader({ icon, title, hasBody, spaced, wide }) {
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
  isOrganiser,
  isCurrentUser,
  admin,
  attended,
  onOpenMember,
  organiserWord,
  youSuffix,
  attendedWord,
  registeredWord,
  isLast,
}) {
  const handlePress = useCallback(() => {
    onOpenMember(sevak.id);
  }, [onOpenMember, sevak.id]);

  return (
    <View style={[styles.cardMid, isLast && styles.cardBottom]}>
      <Pressable
        disabled={!admin}
        accessibilityRole={admin ? 'button' : undefined}
        onPress={handlePress}
        style={({ pressed }) => [styles.participant, styles.participantMinHeight, admin && pressed && styles.pressed]}
      >
        <Avatar name={sevak.name} size={48} color={COLORS.primaryDeep} />
        <View style={styles.participantText}>
          <Text style={styles.participantName}>
            {sevak.name}
            {isOrganiser ? ` · ${organiserWord}` : ''}
            {isCurrentUser ? ` · ${youSuffix}` : ''}
          </Text>
          {!!sevak.city && <Text style={styles.secondary}>{sevak.city}</Text>}
          {admin && (
            <Text style={styles.secondary}>{attended ? attendedWord : registeredWord}</Text>
          )}
        </View>
        {admin && <Ionicons accessible={false} name="chevron-forward" size={24} color={COLORS.primaryDeep} />}
      </Pressable>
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
  const { currentUser, photoSource } = useAuth();
  const { indexes, sanghById } = useAppData();
  const { registerForVihar, withdrawRegistration, markAttendance } = useAppActions();
  const { width } = useWindowDimensions();

  const [feedback, setFeedback] = useState(null);
  const [photoNote, setPhotoNote] = useState(null);
  const [savingPhoto, setSavingPhoto] = useState(false);

  const narrow = width < 340;
  const wide = width >= 600;
  const today = todayISO();
  const userId = currentUser?.id;
  const admin = canAdmin(currentUser?.role);

  const rawVihar = indexes?.viharsById?.get(viharId);
  const v = rawVihar && rawVihar.approvalStatus === 'approved' ? rawVihar : null;

  const registered = !!(v && userId && indexes?.registeredKeys?.has(`${v.id}:${userId}`));
  const todayRec = v && userId ? indexes?.attByViharUserDate?.get(`${v.id}:${userId}:${today}`) : undefined;
  const hasVerifiedAtt = !!(v && userId && indexes?.verifiedViharUserKeys?.has(`${v.id}:${userId}`));

  const sevaks = useMemo(() => {
    if (!v) return EMPTY_LIST;
    const regs = indexes?.regsByVihar?.get(v.id);
    if (!regs?.length) return EMPTY_LIST;
    const usersById = indexes.usersById;
    const out = [];
    for (let i = 0; i < regs.length; i++) {
      const reg = regs[i];
      const uid = typeof reg === 'string' ? reg : reg?.userId;
      const u = uid ? usersById?.get(uid) : null;
      if (u) out.push(u);
    }
    return out;
  }, [v, indexes]);

  const attendedUserIds = (v && admin && indexes?.attUsersByVihar?.get(v.id)) || EMPTY_SET;

  const groupPhotoSource = useMemo(
    () => (v?.photoVersion ? photoSource(v.id, v.photoVersion) : null),
    [v?.id, v?.photoVersion, photoSource],
  );

  const downloadGroupPhoto = useCallback(async () => {
    if (!v || savingPhoto) return;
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

  const organiserWord = t('organiser_word');
  const youSuffix = t('you_suffix');
  const attendedWord = t('attended_word');
  const registeredWord = t('registered_status_word');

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

    const hideParticipantsBody = !admin && v.participants != null;
    items.push({
      type: 'cardHeader',
      key: 'header:participants',
      icon: 'people-outline',
      title: t('participants_title', { count: v.participants ?? sevaks.length }),
      hasBody: !hideParticipantsBody,
      spaced: true,
    });

    if (!hideParticipantsBody) {
      if (sevaks.length === 0) {
        items.push({
          type: 'emptyParticipants',
          key: 'empty:participants',
          text: t('no_participants_body'),
        });
      } else {
        for (let i = 0; i < sevaks.length; i++) {
          const s = sevaks[i];
          items.push({
            type: 'participant',
            key: 'participant:' + s.id,
            sevak: s,
            isOrganiser: v.createdBy === s.id,
            isCurrentUser: s.id === userId,
            attended: !!(admin && attendedUserIds.has(s.id)),
            isLast: i === sevaks.length - 1,
          });
        }
      }
    }

    return items;
  }, [v, admin, sevaks, userId, attendedUserIds, t]);

  const listContentStyle = useMemo(
    () => [styles.listContent, { paddingHorizontal: narrow ? 14 : wide ? 28 : 18 }],
    [narrow, wide],
  );

  const sanghName = v
    ? (indexes?.sanghsById?.get(v.sanghId)?.name || sanghById?.(v.sanghId)?.name || v.sanghId)
    : '';

  const listHeader = useMemo(() => {
    if (!v) return null;
    const totalKm = v.distanceKm;
    const isErrorMsg = feedback && !feedback.ok;
    const isOkMsg = feedback && feedback.ok && !feedback.busy && !!feedback.message;
    const isOrganiser = !!v.createdBy && v.createdBy === userId;
    const ended = v.status === 'completed';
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
          )}
          {hasSadhvi && (
            <View style={styles.saintBlock}>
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
          )}
          <InfoRow
            icon="calendar-outline"
            label={t('dates_word')}
            value={t('date_range', { start: formatDate(v.startDate, language), end: formatDate(v.endDate, language) })}
          />
          <InfoRow icon="people-outline" label={t('sangh_word')} value={sanghName} />
          <GoogleMapsButton vihar={v} label={t('open_full_route_maps')} style={styles.mapsAction} />
        </View>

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
    wide,
    t,
    tp,
    language,
    sanghName,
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

  const renderItem = useCallback(({ item }) => {
    switch (item.type) {
      case 'cardHeader':
        return (
          <CardSectionHeader
            icon={item.icon}
            title={item.title}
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
            isOrganiser={item.isOrganiser}
            isCurrentUser={item.isCurrentUser}
            admin={admin}
            attended={item.attended}
            onOpenMember={onOpenMember}
            organiserWord={organiserWord}
            youSuffix={youSuffix}
            attendedWord={attendedWord}
            registeredWord={registeredWord}
            isLast={item.isLast}
          />
        );
      default:
        return null;
    }
  }, [wide, admin, onOpenMember, organiserWord, youSuffix, attendedWord, registeredWord]);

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
        ListHeaderComponent={listHeader}
        contentContainerStyle={listContentStyle}
        keyboardShouldPersistTaps="handled"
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
  participant: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    minHeight: 56,
    paddingVertical: 6,
  },
  participantMinHeight: {
    minHeight: 60,
  },
  pressed: {
    opacity: 0.7,
  },
  participantText: {
    flex: 1,
    flexShrink: 1,
    minWidth: 0,
    marginLeft: 12,
  },
  participantName: {
    fontFamily: FONTS.bold,
    fontSize: 18,
    lineHeight: 24,
    color: COLORS.ink,
    flexShrink: 1,
  },
});
