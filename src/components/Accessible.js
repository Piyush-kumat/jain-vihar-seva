import { matchesStartCity } from '../data/cities.mjs';
import Text from './AppText';
import React from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { COLORS, FONTS, formatDate, todayISO } from '../theme';
import { useAppData, useAuth, useI18n } from '../store/AppContext';
import { GoogleMapsButton } from './WalkingMap';
import { AnimatedPressable } from './motion';

const INK = COLORS.ink;
const PRIMARY_DEEP = COLORS.primaryDeep;
const MUTED = COLORS.muted;
const GREEN = COLORS.green;
const PENDING_INK = '#92400E';
const BACK_HIT_SLOP = { top: 6, bottom: 6, left: 6, right: 6 };

const START_SLOTS = {
  morning: { labelKey: 'slot_morning', icon: 'sunny-outline' },
  afternoon: { labelKey: 'slot_afternoon', icon: 'partly-sunny-outline' },
  evening: { labelKey: 'slot_evening', icon: 'moon-outline' },
};

export const PageHeader = React.memo(function PageHeader({ title, right, goBack }) {
  const { t } = useI18n();
  const { width, fontScale } = useWindowDimensions();
  const stack = width / fontScale < 340 && (goBack || right);
  const narrow = width < 340;
  const wide = width >= 600;
  const titleSize = narrow ? 24 : wide ? 32 : 29;
  return (
    <SafeAreaView edges={['top']} style={s.top}>
      <View
        style={[
          s.header,
          !!stack && s.stacked,
          wide && s.headerWide,
          narrow && s.headerNarrow,
        ]}>
        {goBack && (
          <AnimatedPressable
            pressScale={0.96}
            haptic="light"
            hitSlop={BACK_HIT_SLOP}
            accessibilityRole="button"
            accessibilityLabel={t('back')}
            onPress={goBack}
            style={s.back}>
            <Ionicons name="chevron-back" accessible={false} size={26} color={INK} />
            <Text style={s.backText}>{t('back')}</Text>
          </AnimatedPressable>
        )}
        <Text
          accessibilityRole="header"
          style={[s.title, { fontSize: titleSize, lineHeight: Math.round(titleSize * 1.2) }]}>
          {title}
        </Text>
        {right}
      </View>
    </SafeAreaView>
  );
});

export const ListPage = React.memo(function ListPage({
  title,
  right,
  goBack,
  padded = true,
  contentContainerStyle,
  children,
}) {
  const { width } = useWindowDimensions();
  const narrow = width < 340;
  const wide = width >= 600;
  return (
    <View style={s.page}>
      <PageHeader title={title} right={right} goBack={goBack} />
      <KeyboardAvoidingView style={s.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View
          style={[
            s.listBody,
            padded && { paddingHorizontal: narrow ? 14 : wide ? 28 : 18 },
            contentContainerStyle,
          ]}>
          {children}
        </View>
      </KeyboardAvoidingView>
    </View>
  );
});

export const Page = React.memo(function Page({
  title,
  right,
  goBack,
  scroll = true,
  padded = true,
  contentContainerStyle,
  children,
}) {
  const { width } = useWindowDimensions();
  const narrow = width < 340;
  const wide = width >= 600;
  if (!scroll) {
    return (
      <ListPage
        title={title}
        right={right}
        goBack={goBack}
        padded={padded}
        contentContainerStyle={contentContainerStyle}>
        {children}
      </ListPage>
    );
  }
  return (
    <View style={s.page}>
      <PageHeader title={title} right={right} goBack={goBack} />
      <KeyboardAvoidingView style={s.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets
          contentContainerStyle={[
            s.content,
            { paddingHorizontal: narrow ? 14 : wide ? 28 : 18, gap: wide ? 22 : 18 },
            contentContainerStyle,
          ]}>
          {children}
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
});

const Stop = React.memo(function Stop({ label, city, date, first }) {
  const { language } = useI18n();
  return (
    <View style={s.stop}>
      <View style={s.track}>
        {first ? (
          <View style={s.origin} />
        ) : (
          <Ionicons name="location" size={24} color={PRIMARY_DEEP} accessible={false} />
        )}
        {first && <View style={s.line} />}
      </View>
      <View style={[s.stopText, first && s.stopFirst]}>
        <View style={s.row}>
          <Text style={s.label}>{label}</Text>
          <Text style={s.date}>{formatDate(date, language)}</Text>
        </View>
        <Text style={s.city}>{city}</Text>
      </View>
    </View>
  );
});

const RouteCardView = React.memo(function RouteCardView({
  vihar,
  onPress,
  featured,
  joined,
  todayRec,
}) {
  const { t, tp, language } = useI18n();
  const today = todayISO();
  const ended = vihar.status === 'completed' || Boolean(vihar.endDate && vihar.endDate < today);
  const active = !ended && vihar.status === 'active';
  const status = ended ? t('status_completed') : active ? t('status_in_progress') : t('status_upcoming');
  const todayLabel = todayRec
    ? t(todayRec.verified ? 'marked_present_today' : 'checkin_awaiting_short')
    : t('registered_word');
  const { currentUser } = useAuth();
  const action =
    ended || todayRec || (joined ? !active : !matchesStartCity(currentUser?.city, vihar.startCity))
      ? t('action_view_details')
      : joined
        ? t('action_view_checkin')
        : t('action_view_register');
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
    t('a11y_to', { city: vihar.destination }), formatDate(vihar.endDate, language),
    t('a11y_km', { km: vihar.distanceKm }),
    featured && vihar.schedule,
    joined && todayLabel,
  ].filter(Boolean).join('. ');

  return (
    <View style={[s.card, featured && s.featuredCard]}>
      <AnimatedPressable
        pressScale={0.985}
        haptic="none"
        accessibilityRole="button"
        onPress={onPress}
        accessibilityLabel={cardA11yLabel}
        style={s.cardBody}>
        <View style={s.row}>
          <View style={s.statusGroup}>
            <Text style={[
              s.status,
              active ? s.statusActive : ended ? s.statusEnded : s.statusPlanned,
            ]}>
              {status}
            </Text>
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
      </AnimatedPressable>
      <View style={s.cardFooter}>
        <AnimatedPressable
          pressScale={0.97}
          haptic="light"
          accessibilityRole="button"
          accessibilityLabel={action}
          onPress={onPress}
          style={[s.action, featured && s.primary]}>
          <Text style={[s.actionLabel, featured && s.actionLabelFeatured]}>{action}</Text>
          <Ionicons
            accessible={false}
            name="chevron-forward"
            size={22}
            color={featured ? COLORS.white : PRIMARY_DEEP}
          />
        </AnimatedPressable>
        <GoogleMapsButton vihar={vihar} compact style={s.mapsBtn} />
      </View>
    </View>
  );
});

const RouteCardResolved = React.memo(function RouteCardResolved({
  vihar,
  onPress,
  featured,
  joined: joinedProp,
  todayRec: todayRecProp,
}) {
  const { state, indexes, isRegistered } = useAppData();
  const { currentUserId } = useAuth();
  const today = todayISO();

  const joined = joinedProp !== undefined
    ? joinedProp
    : (currentUserId ? isRegistered(vihar.id, currentUserId) : false);

  let todayRec = todayRecProp;
  if (todayRec === undefined) {
    if (!currentUserId) {
      todayRec = null;
    } else if (indexes?.attByViharUserDate instanceof Map) {
      todayRec = indexes.attByViharUserDate.get(`${vihar.id}:${currentUserId}:${today}`) || null;
    } else if (state?.attendance) {
      todayRec =
        state.attendance.find(
          (a) => a.viharId === vihar.id && a.userId === currentUserId && a.date === today,
        ) || null;
    } else {
      todayRec = null;
    }
  }

  return (
    <RouteCardView
      vihar={vihar}
      onPress={onPress}
      featured={featured}
      joined={joined}
      todayRec={todayRec}
    />
  );
});

export const RouteCard = React.memo(function RouteCard({
  vihar,
  onPress,
  featured,
  joined,
  todayRec,
}) {
  if (joined !== undefined && todayRec !== undefined) {
    return (
      <RouteCardView
        vihar={vihar}
        onPress={onPress}
        featured={featured}
        joined={joined}
        todayRec={todayRec}
      />
    );
  }
  return (
    <RouteCardResolved
      vihar={vihar}
      onPress={onPress}
      featured={featured}
      joined={joined}
      todayRec={todayRec}
    />
  );
});

const s = StyleSheet.create({
  flex: { flex: 1 },
  page: { flex: 1, backgroundColor: COLORS.creamLight },
  top: {
    backgroundColor: COLORS.cream,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  header: {
    width: '100%',
    maxWidth: 720,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 10,
    minHeight: 76,
    gap: 14,
  },
  headerWide: { paddingHorizontal: 28, minHeight: 84 },
  headerNarrow: { paddingHorizontal: 14 },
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
  listBody: { flex: 1, width: '100%', maxWidth: 720, alignSelf: 'center' },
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
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 },
  statusGroup: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8, flexShrink: 1 },
  statusActive: { color: GREEN },
  statusEnded: { color: MUTED },
  statusPlanned: { color: PRIMARY_DEEP },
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
  stopFirst: { paddingBottom: 16 },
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
  actionLabelFeatured: { color: COLORS.white },
});
