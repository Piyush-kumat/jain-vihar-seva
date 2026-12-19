import Text from './AppText';
import React from 'react';
import { KeyboardAvoidingView, Platform, View, Pressable, ScrollView, StyleSheet, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, FONTS, formatDate, todayISO } from '../theme';
import { useApp } from '../store/AppContext';
import { GoogleMapsButton } from './WalkingMap';

const INK = COLORS.ink;
const PRIMARY_DEEP = COLORS.primaryDeep;
const MUTED = COLORS.muted;
const GREEN = COLORS.green;
const PENDING_INK = '#92400E';

const START_SLOTS = {
  morning: { labelKey: 'slot_morning', icon: 'sunny-outline' },
  afternoon: { labelKey: 'slot_afternoon', icon: 'partly-sunny-outline' },
  evening: { labelKey: 'slot_evening', icon: 'moon-outline' },
};

export function Page({ title, right, goBack, children }) {
  const { t } = useApp();
  const { width, fontScale } = useWindowDimensions();
  const stack = width / fontScale < 340 && (goBack || right);
  // Mobile-first breakpoints (RN equivalent of media queries): narrow
  // phones get tighter padding and fluid type, tablets get breathing room
  // inside the same 720px content column. Font scaling still applies on
  // top via allowFontScaling, so large-text users keep their setting.
  const narrow = width < 340;
  const wide = width >= 600;
  const titleSize = narrow ? 24 : wide ? 32 : 29;
  return (
    <View style={s.page}>
      <SafeAreaView edges={['top']} style={s.top}>
        <View style={[s.header, !!stack && s.stacked, wide && s.headerWide, narrow && { paddingHorizontal: 14 }]}>
          {goBack && (
            <Pressable accessibilityRole="button" accessibilityLabel={t('back')} onPress={goBack} style={({ pressed }) => [s.back, pressed && s.pressed]}>
              <Ionicons name="chevron-back" accessible={false} size={26} color={INK} />
              <Text style={s.backText}>{t('back')}</Text>
            </Pressable>
          )}
          <Text accessibilityRole="header" style={[s.title, { fontSize: titleSize, lineHeight: Math.round(titleSize * 1.2) }]}>{title}</Text>
          {right}
        </View>
      </SafeAreaView>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets
          contentContainerStyle={[s.content, { paddingHorizontal: narrow ? 14 : wide ? 28 : 18, gap: wide ? 22 : 18 }]}>
          {children}
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

function Stop({ label, city, date, first }) {
  const { language } = useApp();
  return (
    <View style={s.stop}>
      <View style={s.track}>
        {first ? <View style={s.origin} /> : <Ionicons name="location" size={24} color={PRIMARY_DEEP} accessible={false} />}
        {first && <View style={s.line} />}
      </View>
      <View style={[s.stopText, first && { paddingBottom: 16 }]}>
        <View style={s.row}>
          <Text style={s.label}>{label}</Text>
          <Text style={s.date}>{formatDate(date, language)}</Text>
        </View>
        <Text style={s.city}>{city}</Text>
      </View>
    </View>
  );
}

export function RouteCard({ vihar, onPress, featured }) {
  const { state, currentUser, isRegistered, t, tp, language } = useApp();
  const today = todayISO();
  const ended = vihar.endDate && vihar.endDate < today;
  const active = !ended && vihar.status === 'active';
  const status = ended ? t('status_completed') : active ? t('status_in_progress') : t('status_upcoming');
  const joined = isRegistered(vihar.id, currentUser.id);
  const todayRec = state.attendance.find(a => a.viharId === vihar.id && a.userId === currentUser.id && a.date === today);
  const todayLabel = todayRec ? t(todayRec.verified ? 'marked_present_today' : 'checkin_awaiting_short') : t('registered_word');
  const action = ended || todayRec || (joined && !active) ? t('action_view_details') : joined ? t('action_view_checkin') : t('action_view_register');
  const sadhuValue = [
    String(vihar.sadhuName || '').trim(),
    vihar.sadhuCount > 0 ? tp('sadhu_count_value', vihar.sadhuCount) : '',
  ].filter(Boolean).join(' · ');
  const sadhuLine = sadhuValue ? `${t('sadhu_section_title')}: ${sadhuValue}` : '';
  const sadhviValue = [
    String(vihar.sadhviName || '').trim(),
    vihar.sadhviCount > 0 ? tp('sadhvi_count_value', vihar.sadhviCount) : '',
  ].filter(Boolean).join(' · ');
  const sadhviLine = sadhviValue ? `${t('sadhvi_section_title')}: ${sadhviValue}` : '';
  const slot = START_SLOTS[vihar.startSlot] || null;
  const slotLabel = slot ? t(slot.labelKey) : '';
  const cardA11yLabel = [
    status,
    slotLabel && `${t('start_slot_word')}: ${slotLabel}`,
    sadhuLine,
    sadhviLine,
    t('a11y_from', { city: vihar.startCity }), formatDate(vihar.startDate, language),
    t('a11y_to', { city: vihar.destination }), formatDate(vihar.endDate, language), t('a11y_km', { km: vihar.distanceKm }),
    featured && vihar.schedule, joined && todayLabel,
  ].filter(Boolean).join('. ');
  return (
    <View style={[s.card, featured && s.featuredCard]}>
      <Pressable accessibilityRole="button" onPress={onPress}
        accessibilityLabel={cardA11yLabel}
        style={({ pressed }) => [s.cardBody, pressed && s.pressed]}>
        <View style={s.row}>
          <View style={s.statusGroup}>
            <Text style={[
              s.status,
              active ? { color: GREEN } : ended ? { color: MUTED } : { color: PRIMARY_DEEP },
            ]}>{status}</Text>
            {!!slot && (
              <View style={s.slotPill}>
                <Ionicons accessible={false} name={slot.icon} size={16} color={PRIMARY_DEEP} />
                <Text style={s.slotPillText}>{slotLabel}</Text>
              </View>
            )}
          </View>
          <View style={s.inline}>
            <Ionicons accessible={false} name="footsteps-outline" size={21} color={PRIMARY_DEEP} />
            <Text style={s.distance}>{vihar.distanceKm} km</Text>
          </View>
        </View>
        {(!!sadhuValue || !!sadhviValue) && (
          <View style={s.saintLinesWrap}>
            {!!sadhuValue && (
              <View style={s.sadhuRow}>
                <Ionicons accessible={false} name="person-outline" size={20} color={PRIMARY_DEEP} style={s.sadhuIcon} />
                <View style={s.saintTextCol}>
                  <Text style={s.saintSectionLabel}>{t('sadhu_section_title')}</Text>
                  <Text style={s.sadhuText}>{sadhuValue}</Text>
                </View>
              </View>
            )}
            {!!sadhviValue && (
              <View style={s.sadhuRow}>
                <Ionicons accessible={false} name="flower-outline" size={20} color={PRIMARY_DEEP} style={s.sadhuIcon} />
                <View style={s.saintTextCol}>
                  <Text style={s.saintSectionLabel}>{t('sadhvi_section_title')}</Text>
                  <Text style={s.sadhuText}>{sadhviValue}</Text>
                </View>
              </View>
            )}
          </View>
        )}
        <View>
          <Stop label={t('from_word')} city={vihar.startCity} date={vihar.startDate} first />
          <Stop label={t('to_word')} city={vihar.destination} date={vihar.endDate} />
        </View>
        {featured && !!vihar.schedule && (
          <View style={s.schedule}>
            <Ionicons accessible={false} name="time-outline" size={24} color={PRIMARY_DEEP} />
            <Text style={s.body}>{vihar.schedule}</Text>
          </View>
        )}
        {joined && (
          todayRec ? (
            <View style={s.statusRow}>
              <Ionicons
                accessible={false}
                name={todayRec.verified ? 'shield-checkmark' : 'time-outline'}
                size={20}
                color={todayRec.verified ? GREEN : PENDING_INK}
              />
              <Text style={[s.confirmed, !todayRec.verified && s.awaiting]}>{todayLabel}</Text>
            </View>
          ) : (
            <Text style={s.confirmed}>{todayLabel}</Text>
          )
        )}
      </Pressable>
      <View style={s.cardFooter}>
        <Pressable accessibilityRole="button" accessibilityLabel={action} onPress={onPress}
          style={({ pressed }) => [s.action, featured && s.primary, pressed && s.pressed]}>
          <Text style={[s.actionLabel, featured && { color: COLORS.white }]}>{action}</Text>
          <Ionicons accessible={false} name="chevron-forward" size={22} color={featured ? COLORS.white : PRIMARY_DEEP} />
        </Pressable>
        <GoogleMapsButton vihar={vihar} compact style={s.mapsBtn} />
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: COLORS.creamLight },
  top: {
    backgroundColor: COLORS.cream,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  header: { width: '100%', maxWidth: 720, alignSelf: 'center', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 18, paddingVertical: 10, minHeight: 76, gap: 14 },
  headerWide: { paddingHorizontal: 28, minHeight: 84 },
  stacked: { flexDirection: 'column', alignItems: 'flex-start', gap: 4 },
  title: {
    fontFamily: FONTS.display,
    color: INK,
    fontSize: 29,
    lineHeight: 35,
    
    flexShrink: 1,
  },
  back: { flexDirection: 'row', alignItems: 'center', minHeight: 56, paddingRight: 8, marginLeft: -6 },
  backText: { fontFamily: FONTS.bold, color: INK, fontSize: 18 },
  content: { width: '100%', maxWidth: 720, alignSelf: 'center', padding: 18, gap: 18, paddingBottom: 36 },
  card: {
    backgroundColor: COLORS.card,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 18,
    gap: 16,
  },
  featuredCard: {
    borderColor: PRIMARY_DEEP,
    borderWidth: 1.5,
  },
  cardBody: {
    gap: 16,
  },
  cardFooter: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 10,
  },
  pressed: { opacity: 0.74 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 },
  statusGroup: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8, flexShrink: 1 },
  slotPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: COLORS.cream,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  slotPillText: { fontFamily: FONTS.bold, fontSize: 14, lineHeight: 18, color: PRIMARY_DEEP },
  saintLinesWrap: { gap: 8 },
  sadhuRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: COLORS.creamLight,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  sadhuIcon: { marginTop: 2 },
  saintTextCol: { flex: 1, minWidth: 0, gap: 2 },
  saintSectionLabel: { fontFamily: FONTS.bold, fontSize: 13, lineHeight: 18, color: PRIMARY_DEEP },
  sadhuText: { fontFamily: FONTS.bold, fontSize: 16, lineHeight: 22, color: INK, flexShrink: 1 },
  inline: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  status: { fontFamily: FONTS.bold, fontSize: 18, color: PRIMARY_DEEP },
  distance: { fontFamily: FONTS.bold, fontSize: 18, color: INK },
  stop: { flexDirection: 'row', gap: 10 },
  track: { width: 24, alignItems: 'center' },
  origin: { width: 14, height: 14, borderRadius: 7, borderWidth: 3, borderColor: PRIMARY_DEEP, marginTop: 4 },
  line: { width: 3, backgroundColor: COLORS.border, flex: 1, marginVertical: 3 },
  stopText: { flex: 1, gap: 2 },
  label: { fontFamily: FONTS.regular, fontSize: 16, color: MUTED },
  date: { fontFamily: FONTS.medium, fontSize: 16, color: MUTED },
  city: { fontFamily: FONTS.bold, fontSize: 23, color: INK },
  schedule: { borderTopWidth: 1, borderColor: COLORS.border, paddingTop: 14, flexDirection: 'row', gap: 10 },
  body: { fontFamily: FONTS.regular, flex: 1, fontSize: 18, lineHeight: 26, color: INK },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  confirmed: { fontFamily: FONTS.bold, fontSize: 18, color: GREEN, flexShrink: 1 },
  awaiting: { color: PENDING_INK },
  action: {
    flexGrow: 1,
    flexShrink: 1,
    minWidth: 140,
    minHeight: 56,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 8,
    backgroundColor: COLORS.cream,
    borderWidth: 1,
    borderColor: COLORS.border,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 6,
  },
  mapsBtn: {
    alignSelf: 'center',
    flexShrink: 1,
    maxWidth: '100%',
  },
  primary: { backgroundColor: PRIMARY_DEEP, borderColor: PRIMARY_DEEP },
  actionLabel: {
    fontFamily: FONTS.bold,
    fontSize: 18,
    
    textAlign: 'center',
    color: INK,
    flexShrink: 1,
  },
});
