import { GoogleMapsButton, RoutePreview } from '../components/WalkingMap';
import Text from '../components/AppText';
import React, { useState } from 'react';
import { Alert, View, StyleSheet, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, FONTS, canAdmin, formatDate, todayISO } from '../theme';
import { useApp } from '../store/AppContext';
import { Avatar, EmptyState, PrimaryButton, SecondaryButton } from '../components/ui';
import { Page, RouteCard } from '../components/Accessible';
import { downloadPhotoToGallery } from '../services/media';
import { AuthedImage } from '../components/AuthedImage';

// Mistral editorial palette (DESIGN.md): ink text on white/cream panels,
// primaryDeep orange for icons and actions. White on primaryDeep passes AA
// (5.0:1); white on primary (#fa520f, 3.3:1) does not at button label sizes.
const START_SLOTS = {
  morning: { labelKey: 'slot_morning', icon: 'sunny-outline' },
  afternoon: { labelKey: 'slot_afternoon', icon: 'partly-sunny-outline' },
  evening: { labelKey: 'slot_evening', icon: 'moon-outline' },
};

function SectionCard({ icon, title, children }) {
  return (
    <View style={styles.card}>
      <View style={styles.cardHead}>
        <Ionicons name={icon} size={26} color={COLORS.primaryDeep} />
        <Text style={styles.cardTitle}>{title}</Text>
      </View>
      {children}
    </View>
  );
}

function InfoRow({ icon, label, value }) {
  return (
    <View style={styles.infoRow}>
      <View style={styles.infoIcon}>
        <Ionicons name={icon} size={24} color={COLORS.primaryDeep} />
      </View>
      <View style={styles.infoText}>
        <Text style={styles.infoLabel}>{label}</Text>
        <Text style={styles.infoValue}>{value}</Text>
      </View>
    </View>
  );
}

export function ViharListScreen({ navigate }) {
  const { state, t } = useApp();
  const vihars = state.vihars.filter(v => v.approvalStatus === 'approved');
  return (
    <Page title={t('vihar_routes_title')}>
      {vihars.length === 0 ? (
        <EmptyState title={t('no_routes_title')} />
      ) : (
        vihars.map(v => (
          <RouteCard
            key={v.id}
            vihar={v}
            onPress={() => navigate('viharDetail', { viharId: v.id })}
          />
        ))
      )}
    </Page>
  );
}

// Screen 3 - Vihar Details
export function ViharDetailScreen({ viharId, navigate, goBack }) {
  const { state, currentUser, userById, sanghById, registerForVihar, withdrawRegistration, isRegistered, markAttendance,
    photoSource, t, tp, language } = useApp();
  const v = state.vihars.find((x) => x.id === viharId && x.approvalStatus === 'approved');
  const [feedback, setFeedback] = useState(null);
  const [photoNote, setPhotoNote] = useState(null);
  const [savingPhoto, setSavingPhoto] = useState(false);

  async function downloadGroupPhoto() {
    if (!v || savingPhoto) return;
    setSavingPhoto(true);
    setPhotoNote(null);
    try {
      await downloadPhotoToGallery(photoSource(v.id, v.photoVersion), 'vihar-group-' + v.id.slice(0, 8));
      setPhotoNote({ ok: true, text: t('photo_saved_gallery') });
    } catch (error) {
      setPhotoNote({ ok: false, text: error.code === 'permission' ? t('photo_permission_needed') : t('photo_download_failed') });
    } finally {
      setSavingPhoto(false);
    }
  }

  if (!v) {
    return (
      <Page title={t('vihar_details_title')} goBack={goBack}>
        <EmptyState title={t('vihar_not_found_title')} body={t('vihar_not_found_body')} />
        <PrimaryButton title={t('go_back_btn')} onPress={goBack} style={styles.bigButton} />
      </Page>
    );
  }

  const registered = isRegistered(v.id, currentUser.id);
  const sevaks = state.registrations.filter(r => r.viharId === v.id).map(r => userById(r.userId)).filter(Boolean);
  const totalKm = v.distanceKm;
  const todayRec = state.attendance.find(a => a.viharId === v.id && a.userId === currentUser.id && a.date === todayISO());
  const hasVerifiedAtt = state.attendance.some(a => a.viharId === v.id && a.userId === currentUser.id && a.verified);
  const isErrorMsg = feedback && !feedback.ok;
  const isOkMsg = feedback && feedback.ok && !feedback.busy && !!feedback.message;

  const admin = canAdmin(currentUser.role);
  const isOrganiser = !!v.createdBy && v.createdBy === currentUser.id;
  const ended = v.status === 'completed';
  const segments = Array.isArray(v.routeSegments) ? v.routeSegments : [];
  const sadhuName = String(v.sadhuName || '').trim();
  const hasSadhu = !!(sadhuName || v.sadhuCount > 0);
  const sadhviName = String(v.sadhviName || '').trim();
  const hasSadhvi = !!(sadhviName || v.sadhviCount > 0);
  const slot = START_SLOTS[v.startSlot] || null;
  const scheduleText = String(v.schedule || '').trim();
  async function act(action) {
    setFeedback({ busy: true, ok: true });
    const res = await action(v.id);
    setFeedback(res.ok ? null : res);
  }
  function confirmWithdraw() {
    Alert.alert(t('withdraw_title'), t('withdraw_confirm', { name: v.title }), [
      { text: t('cancel'), style: 'cancel' },
      {
        text: t('withdraw_confirm_btn'),
        style: 'destructive',
        onPress: async () => {
          setFeedback({ busy: true, ok: true });
          const res = await withdrawRegistration(v.id);
          setFeedback(res.ok ? { ok: true, message: t('withdrawn_msg') } : res);
        },
      },
    ]);
  }

  return (
    <Page title={t('vihar_details_title')} goBack={goBack}>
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
        <InfoRow icon="people-outline" label={t('sangh_word')} value={sanghById(v.sanghId)?.name || v.sanghId} />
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
          <AuthedImage source={photoSource(v.id, v.photoVersion)} style={styles.photo}
            accessibilityLabel={t('group_photo_title')} />
          {!!photoNote && (
            <Text accessibilityRole={photoNote.ok ? undefined : 'alert'} accessibilityLiveRegion="polite"
              style={photoNote.ok ? styles.photoNoteOk : styles.feedback}>{photoNote.text}</Text>
          )}
          <PrimaryButton icon="download-outline" title={savingPhoto ? t('please_wait') : t('photo_download')}
            disabled={savingPhoto} onPress={downloadGroupPhoto} style={styles.bigButton} />
        </SectionCard>
      )}

      <SectionCard icon={registered ? 'checkmark-circle-outline' : 'person-add-outline'} title={t('registration_title')}>
        {isErrorMsg && <Text accessibilityRole="alert" style={styles.feedback}>{feedback.error}</Text>}
        {isOkMsg && <Text accessibilityLiveRegion="polite" style={styles.feedbackOk}>{feedback.message}</Text>}
        {ended ? <Text style={styles.body}>{t('ended_body')}</Text> : registered ? (
          <>
            {isOrganiser && (
              <View style={styles.doneRow}>
                <Ionicons name="shield-checkmark-outline" size={26} color={COLORS.primaryDeep} />
                <Text style={styles.body}>{t('organiser_auto_body')}</Text>
              </View>
            )}
            <View style={styles.doneRow}>
              <Ionicons name="checkmark-circle" size={26} color={COLORS.green} />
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
                disabled={feedback?.busy} onPress={() => act(markAttendance)}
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
              disabled={feedback?.busy} onPress={() => act(registerForVihar)}
              style={styles.bigButton}
            />
          </>
        )}
      </SectionCard>

      <SectionCard icon="footsteps-outline" title={t('route_by_day_title')}>
        {segments.length === 0 ? (
          <View style={styles.emptyRoute}>
            <Text style={styles.body}>{t('route_tba_body')}</Text>
            {(!!v.startCity || !!v.destination) && (
              <GoogleMapsButton from={v.startCity} to={v.destination} style={styles.emptyRouteMapsBtn} />
            )}
          </View>
        ) : (
          segments.map((r, idx) => (
            <View
              key={idx}
              style={[
                styles.segment,
                idx > 0 && styles.segmentDivider,
                !v.routeNote && idx === segments.length - 1 && styles.segmentLast,
              ]}
            >
              <View style={styles.segmentHead}>
                <View style={styles.dayDot}>
                  <Text style={styles.dayText}>{r.day}</Text>
                </View>
                <View style={styles.segmentText}>
                  <Text style={styles.segRoute}>{t('route_from_to', { from: r.from, to: r.to })}</Text>
                  <Text style={styles.secondary}>{t('day_km', { day: r.day, km: r.km })}</Text>
                </View>
              </View>
              <RoutePreview
                pins={r.pins}
                from={r.from}
                to={r.to}
                dayNumber={r.day}
                showDirections={true}
                showDistanceCaption={false}
                collapsible={segments.length > 2}
                defaultExpanded={idx === 0}
              />
            </View>
          ))
        )}
        {!!v.routeNote && <Text style={styles.note}>{v.routeNote}</Text>}
      </SectionCard>

      <SectionCard icon="people-outline" title={t('participants_title', { count: v.participants ?? sevaks.length })}>
        {!admin && v.participants != null ? null : sevaks.length === 0 ? (
          <Text style={styles.body}>{t('no_participants_body')}</Text>
        ) : (
          sevaks.map((s) => (
            <Pressable key={s.id} disabled={!admin} accessibilityRole={admin ? 'button' : undefined}
              onPress={() => navigate('member', { userId: s.id })}
              style={({ pressed }) => [styles.participant, { minHeight: 60 }, admin && pressed && { opacity: 0.7 }]}>
              <Avatar name={s.name} size={48} color={COLORS.primaryDeep} />
              <View style={styles.participantText}>
                <Text style={styles.participantName}>
                  {s.name}
                  {v.createdBy === s.id ? ` · ${t('organiser_word')}` : ''}
                  {s.id === currentUser.id ? ` · ${t('you_suffix')}` : ''}
                </Text>
                {!!s.city && <Text style={styles.secondary}>{s.city}</Text>}
                {admin && <Text style={styles.secondary}>{state.attendance.some(a => a.viharId === v.id && a.userId === s.id) ? t('attended_word') : t('registered_status_word')}</Text>}
              </View>
              {admin && <Ionicons name="chevron-forward" size={24} color={COLORS.primaryDeep} />}
            </Pressable>
          ))
        )}
      </SectionCard>
    </Page>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: COLORS.card,
    borderRadius: 12,
    padding: 18,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  cardHead: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 12,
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
  emptyRoute: {
    gap: 8,
    marginBottom: 8,
  },
  emptyRouteMapsBtn: {
    marginTop: 4,
  },
  feedback: { fontFamily: FONTS.medium, fontSize: 18, color: COLORS.red, backgroundColor: COLORS.redBg, padding: 14, borderRadius: 12, marginBottom: 12 },
  feedbackOk: { fontFamily: FONTS.medium, fontSize: 17, lineHeight: 24, color: COLORS.green, backgroundColor: COLORS.greenBg, padding: 12, borderRadius: 10, marginBottom: 12 },
  segment: {
    marginBottom: 16,
    gap: 10,
  },
  segmentDivider: {
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  segmentLast: {
    marginBottom: 0,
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
