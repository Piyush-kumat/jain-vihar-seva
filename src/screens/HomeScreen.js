import Text from '../components/AppText';
import React, { memo, useCallback, useMemo } from 'react';
import { View, StyleSheet, useWindowDimensions } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { FlashList } from '@shopify/flash-list';
import { COLORS, FONTS, todayISO } from '../theme';
import { useAppData, useAuth, useI18n } from '../store/AppContext';
import { ListPage, RouteCard } from '../components/Accessible';
import { AnimatedPressable } from '../components/motion';

const EMPTY_LIST = [];

const byStartDate = (a, b) => String(a.startDate || '').localeCompare(String(b.startDate || ''));

const isPast = (vihar, today) => {
  const end = vihar.endDate || vihar.startDate;
  return !!end && end < today;
};

const keyExtractor = (item) => item.key;
const getItemType = (item) => item.type;
const shortcutPressStyle = ({ pressed }) => (
  pressed ? [styles.shortcut, styles.shortcutPressed] : styles.shortcut
);

// Bespoke warm sunset over layered horizon hills, built purely from RN Views
// so the app has zero react-native-svg dependency. Decorative only — the
// greeting text beside it carries the meaning.
const SunsetScene = memo(function SunsetScene({ compact }) {
  const artW = compact ? 84 : 112;
  const artH = Math.round(artW * 0.75);
  const s = artW / 112;

  return (
    <View
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={[styles.sunset, { width: artW, height: artH }]}
    >
      {/* Stepped warm sunset sky */}
      <View style={[styles.skyBand, { top: Math.round(22 * s), backgroundColor: '#ffc24d' }]} />
      <View style={[styles.skyBand, { top: Math.round(39 * s), backgroundColor: COLORS.sunshine }]} />
      <View style={[styles.skyBand, { top: Math.round(54 * s), backgroundColor: '#ff9624' }]} />

      {/* Golden sun disc + soft layered halo rings */}
      <View
        style={[
          styles.sunCircle,
          {
            width: Math.round(44 * s),
            height: Math.round(44 * s),
            left: Math.round(52 * s),
            top: Math.round(11 * s),
            backgroundColor: 'rgba(255, 240, 194, 0.28)',
          },
        ]}
      />
      <View
        style={[
          styles.sunCircle,
          {
            width: Math.round(32 * s),
            height: Math.round(32 * s),
            left: Math.round(58 * s),
            top: Math.round(17 * s),
            backgroundColor: 'rgba(255, 232, 162, 0.48)',
          },
        ]}
      />
      <View
        style={[
          styles.sunCircle,
          {
            width: Math.round(24 * s),
            height: Math.round(24 * s),
            left: Math.round(62 * s),
            top: Math.round(21 * s),
            backgroundColor: '#ffe599',
          },
        ]}
      />

      {/* Far amber horizon ridge */}
      <View
        style={[
          styles.hill,
          {
            width: Math.round(82 * s),
            height: Math.round(64 * s),
            borderRadius: Math.round(41 * s),
            left: Math.round(-16 * s),
            bottom: Math.round(-26 * s),
            backgroundColor: '#ffa110',
          },
        ]}
      />
      <View
        style={[
          styles.hill,
          {
            width: Math.round(84 * s),
            height: Math.round(62 * s),
            borderRadius: Math.round(42 * s),
            right: Math.round(-18 * s),
            bottom: Math.round(-25 * s),
            backgroundColor: '#f58c0c',
          },
        ]}
      />

      {/* Mid terracotta horizon hills with subtle sunlit ridge crest */}
      <View
        style={[
          styles.hill,
          styles.hillCrest,
          {
            width: Math.round(78 * s),
            height: Math.round(52 * s),
            borderRadius: Math.round(39 * s),
            left: Math.round(-14 * s),
            bottom: Math.round(-25 * s),
            backgroundColor: COLORS.primaryDeep,
          },
        ]}
      />
      <View
        style={[
          styles.hill,
          styles.hillCrest,
          {
            width: Math.round(86 * s),
            height: Math.round(54 * s),
            borderRadius: Math.round(43 * s),
            right: Math.round(-22 * s),
            bottom: Math.round(-26 * s),
            backgroundColor: '#d9480f',
          },
        ]}
      />

      {/* Foreground charcoal ridge silhouette */}
      <View
        style={[
          styles.hill,
          {
            width: Math.round(76 * s),
            height: Math.round(32 * s),
            borderRadius: Math.round(38 * s),
            left: Math.round(-14 * s),
            bottom: Math.round(-18 * s),
            backgroundColor: '#3d3d3d',
          },
        ]}
      />
      <View
        style={[
          styles.hill,
          {
            width: Math.round(78 * s),
            height: Math.round(30 * s),
            borderRadius: Math.round(39 * s),
            right: Math.round(-14 * s),
            bottom: Math.round(-17 * s),
            backgroundColor: '#2c2c2c',
          },
        ]}
      />

      <View style={styles.sunsetFrame} />
    </View>
  );
});

const HomeSectionHeader = memo(function HomeSectionHeader({ title, topGap, wide }) {
  return (
    <View style={[styles.listSectionHeader, topGap && (wide ? styles.listSectionGapWide : styles.listSectionGap)]}>
      <Text style={styles.sectionTitle} accessibilityRole="header">{title}</Text>
    </View>
  );
});

const HomeViharRow = memo(function HomeViharRow({ vihar, joined, todayRec, onOpenVihar }) {
  const handlePress = useCallback(() => {
    onOpenVihar(vihar.id);
  }, [onOpenVihar, vihar.id]);

  return (
    <View style={styles.listRow}>
      <RouteCard vihar={vihar} joined={joined} todayRec={todayRec} onPress={handlePress} />
    </View>
  );
});

export default function HomeScreen({ navigate }) {
  const { t } = useI18n();
  const { currentUser } = useAuth();
  const { indexes } = useAppData();
  const { width, fontScale } = useWindowDimensions();
  const narrow = width / fontScale < 360;
  const narrowPad = width < 340;
  const wide = width >= 600;
  const today = todayISO();
  const userId = currentUser?.id;

  const approvedVihars = indexes?.approvedVihars || EMPTY_LIST;

  // Published, not finished. Never fall back to a past Vihar.
  const { active, upcoming, featured, moreActive, moreUpcoming } = useMemo(() => {
    const act = [];
    const upc = [];
    for (let i = 0; i < approvedVihars.length; i++) {
      const v = approvedVihars[i];
      if (isPast(v, today)) continue;
      if (v.status === 'active') act.push(v);
      else upc.push(v);
    }
    act.sort(byStartDate);
    upc.sort(byStartDate);
    const feat = act[0] || upc[0] || null;
    const moreAct = act.length > 1 ? act.slice(1) : EMPTY_LIST;
    const moreUpc = feat ? upc.filter((v) => v.id !== feat.id) : upc;
    return {
      active: act,
      upcoming: upc,
      featured: feat,
      moreActive: moreAct,
      moreUpcoming: moreUpc,
    };
  }, [approvedVihars, today]);

  const activeVihar = active[0];
  const location = useMemo(
    () => [currentUser?.city, currentUser?.state].filter(Boolean).join(', '),
    [currentUser?.city, currentUser?.state],
  );

  const onOpenVihar = useCallback((viharId) => {
    navigate('viharDetail', { viharId });
  }, [navigate]);

  const onOpenAttendance = useCallback(() => {
    navigate('attendance');
  }, [navigate]);

  const onOpenHistory = useCallback(() => {
    navigate('history');
  }, [navigate]);

  const onOpenFeatured = useCallback(() => {
    if (featured) onOpenVihar(featured.id);
  }, [featured, onOpenVihar]);

  const featuredJoined = !!(featured && userId && indexes?.registeredKeys?.has(`${featured.id}:${userId}`));
  const featuredTodayRec = featured && userId
    ? indexes?.attByViharUserDate?.get(`${featured.id}:${userId}:${today}`)
    : undefined;

  const listItems = useMemo(() => {
    const items = [];
    const registeredKeys = indexes?.registeredKeys;
    const attByViharUserDate = indexes?.attByViharUserDate;

    for (let i = 0; i < moreActive.length; i++) {
      const v = moreActive[i];
      items.push({
        type: 'vihar',
        key: 'active:' + v.id,
        vihar: v,
        joined: !!(userId && registeredKeys?.has(`${v.id}:${userId}`)),
        todayRec: userId ? attByViharUserDate?.get(`${v.id}:${userId}:${today}`) : undefined,
      });
    }

    if (moreUpcoming.length > 0) {
      items.push({
        type: 'sectionHeader',
        key: 'header:upcoming',
        title: t('home_upcoming_vihar'),
        topGap: moreActive.length > 0,
      });
      for (let i = 0; i < moreUpcoming.length; i++) {
        const v = moreUpcoming[i];
        items.push({
          type: 'vihar',
          key: 'upcoming:' + v.id,
          vihar: v,
          joined: !!(userId && registeredKeys?.has(`${v.id}:${userId}`)),
          todayRec: userId ? attByViharUserDate?.get(`${v.id}:${userId}:${today}`) : undefined,
        });
      }
    }

    return items;
  }, [moreActive, moreUpcoming, indexes?.registeredKeys, indexes?.attByViharUserDate, userId, today, t]);

  const listContentStyle = useMemo(
    () => [styles.listContent, { paddingHorizontal: narrowPad ? 14 : wide ? 28 : 18 }],
    [narrowPad, wide],
  );

  const listHeader = useMemo(() => {
    const headerGap = wide ? 22 : 18;
    const bottomSpace = listItems.length > 0 ? (moreActive.length > 0 ? 12 : headerGap) : 0;

    return (
      <View style={[styles.headerContent, { gap: headerGap, paddingBottom: bottomSpace }]}>
        <View style={styles.greeting}>
          <View style={styles.greetingText}>
            <Text style={styles.jaiJinendra} accessibilityRole="header">{t('jai_jinendra')}</Text>
            {!!currentUser?.name && <Text style={styles.name}>{currentUser.name}</Text>}
            {!!location && <Text style={styles.location}>{location}</Text>}
          </View>
          {!narrow && <SunsetScene compact={narrowPad} />}
        </View>

        <View style={[styles.shortcutsRow, narrow && styles.shortcutsCol]}>
          <View style={!narrow && styles.shortcutSlot}>
            <AnimatedPressable
              accessibilityRole="button"
              pressScale={0.97}
              haptic="light"
              onPress={onOpenAttendance}
              style={shortcutPressStyle}
            >
              <Ionicons accessible={false} name="checkmark-circle-outline" size={23} color={COLORS.primaryDeep} />
              <Text style={styles.shortcutLabel}>{t('link_attendance')}</Text>
            </AnimatedPressable>
          </View>
          <View style={!narrow && styles.shortcutSlot}>
            <AnimatedPressable
              accessibilityRole="button"
              pressScale={0.97}
              haptic="light"
              onPress={onOpenHistory}
              style={shortcutPressStyle}
            >
              <Ionicons accessible={false} name="time-outline" size={23} color={COLORS.primaryDeep} />
              <Text style={styles.shortcutLabel}>{t('link_history')}</Text>
            </AnimatedPressable>
          </View>
        </View>

        {featured ? (
          <View style={styles.section}>
            <Text style={styles.sectionTitle} accessibilityRole="header">
              {activeVihar ? t('home_active_vihar') : t('home_next_vihar')}
            </Text>
            <RouteCard
              vihar={featured}
              joined={featuredJoined}
              todayRec={featuredTodayRec}
              onPress={onOpenFeatured}
              featured
            />
          </View>
        ) : (
          <Text style={styles.location}>{t('home_empty_title')}</Text>
        )}
      </View>
    );
  }, [
    wide,
    listItems.length,
    moreActive.length,
    t,
    currentUser?.name,
    location,
    narrow,
    narrowPad,
    onOpenAttendance,
    onOpenHistory,
    featured,
    activeVihar,
    featuredJoined,
    featuredTodayRec,
    onOpenFeatured,
  ]);

  const renderItem = useCallback(({ item }) => {
    if (item.type === 'sectionHeader') {
      return <HomeSectionHeader title={item.title} topGap={item.topGap} wide={wide} />;
    }
    return (
      <HomeViharRow
        vihar={item.vihar}
        joined={item.joined}
        todayRec={item.todayRec}
        onOpenVihar={onOpenVihar}
      />
    );
  }, [onOpenVihar, wide]);

  return (
    <ListPage title="Vihar Hub" padded={false}>
      <FlashList
        data={listItems}
        renderItem={renderItem}
        keyExtractor={keyExtractor}
        getItemType={getItemType}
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
  headerContent: {
    width: '100%',
  },
  greeting: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    backgroundColor: COLORS.cream,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    padding: 16,
  },
  greetingText: { flex: 1, minWidth: 0, gap: 6 },
  jaiJinendra: {
    fontFamily: FONTS.display,
    fontSize: 22,
    lineHeight: 30,
    letterSpacing: -0.3,
    color: COLORS.ink,
  },
  name: { fontFamily: FONTS.display, fontSize: 30, lineHeight: 37, color: COLORS.ink },
  location: { fontFamily: FONTS.regular, fontSize: 16, lineHeight: 24, color: COLORS.muted },

  sunset: {
    width: 112,
    height: 84,
    borderRadius: 12,
    overflow: 'hidden',
    flexShrink: 0,
    backgroundColor: '#ffd06a',
    position: 'relative',
  },
  skyBand: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
  },
  sunCircle: {
    position: 'absolute',
    borderRadius: 999,
  },
  hill: {
    position: 'absolute',
  },
  hillCrest: {
    borderTopWidth: 1.5,
    borderTopColor: 'rgba(255, 250, 235, 0.45)',
  },
  sunsetFrame: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(204, 58, 5, 0.14)',
  },

  section: { gap: 12 },
  sectionTitle: {
    fontFamily: FONTS.display,
    fontSize: 26,
    lineHeight: 33,
    letterSpacing: -0.3,
    color: COLORS.ink,
  },
  listSectionHeader: {
    paddingBottom: 12,
  },
  listSectionGap: {
    paddingTop: 6,
  },
  listSectionGapWide: {
    paddingTop: 10,
  },
  listRow: {
    paddingBottom: 12,
  },

  shortcutsRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 10,
  },
  shortcutsCol: {
    flexDirection: 'column',
  },
  shortcutSlot: {
    flexGrow: 1,
    flexBasis: 'auto',
    flexShrink: 1,
  },
  shortcut: {
    flexGrow: 1,
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    backgroundColor: COLORS.card,
    borderColor: COLORS.border,
    borderWidth: 1,
    borderRadius: 12,
    flexShrink: 1,
  },
  shortcutPressed: {
    backgroundColor: COLORS.creamDeep,
  },
  shortcutLabel: { flexShrink: 1, fontFamily: FONTS.medium, fontSize: 16, color: COLORS.ink },
});
