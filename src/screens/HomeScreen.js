import Text from '../components/AppText';
import React from 'react';
import { Pressable, View, StyleSheet, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Svg, { Circle, Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { COLORS, FONTS, todayISO } from '../theme';
import { useApp } from '../store/AppContext';
import { Page, RouteCard } from '../components/Accessible';

const byStartDate = (a, b) => String(a.startDate || '').localeCompare(String(b.startDate || ''));

const isPast = (vihar, today) => {
  const end = vihar.endDate || vihar.startDate;
  return !!end && end < today;
};

// Bespoke sunset over layered ridges, after the Mistral hero band: a pale
// sun sinking behind sunshine, deep-orange and ink mountain silhouettes.
// Decorative only — the greeting text beside it carries the meaning.
function SunsetScene() {
  const { width } = useWindowDimensions();
  const artW = width < 340 ? 84 : 112;
  return (
    <View
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={[styles.sunset, { width: artW, height: Math.round(artW * 0.75) }]}
    >
      <Svg width={artW} height={Math.round(artW * 0.75)} viewBox="0 0 112 84">
        <Defs>
          <LinearGradient id="homeSunsetSky" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0%" stopColor="#ffd06a" />
            <Stop offset="52%" stopColor={COLORS.sunshine} />
            <Stop offset="100%" stopColor={COLORS.primary} />
          </LinearGradient>
        </Defs>
        <Rect width="112" height="84" fill="url(#homeSunsetSky)" />
        <Path
          d="M14 20 q4 -4 8 0 q4 -4 8 0"
          stroke={COLORS.ink}
          strokeWidth="1.6"
          strokeLinecap="round"
          fill="none"
          opacity="0.55"
        />
        <Path
          d="M32 13 q3 -3 6 0 q3 -3 6 0"
          stroke={COLORS.ink}
          strokeWidth="1.3"
          strokeLinecap="round"
          fill="none"
          opacity="0.45"
        />
        <Circle cx="74" cy="36" r="14" fill="#ffe295" />
        <Path d="M0 54 L26 32 L46 48 L70 30 L112 52 L112 84 L0 84 Z" fill="#ffa110" />
        <Path d="M0 66 L24 46 L44 62 L68 44 L112 68 L112 84 L0 84 Z" fill={COLORS.primaryDeep} />
        <Path d="M20 51 L24 46 L28 51 L24 49.5 Z" fill={COLORS.creamLight} opacity="0.9" />
        <Path d="M64 49 L68 44 L72 49 L68 47.5 Z" fill={COLORS.creamLight} opacity="0.9" />
        <Path d="M0 76 L30 62 L58 74 L86 64 L112 76 L112 84 L0 84 Z" fill="#3d3d3d" />
      </Svg>
    </View>
  );
}

export default function HomeScreen({ navigate }) {
  const { state, currentUser, t } = useApp();
  const { width, fontScale } = useWindowDimensions();
  const narrow = width / fontScale < 360;
  const today = todayISO();

  // Published, not finished. Never fall back to a past Vihar.
  const published = state.vihars.filter((v) => v.approvalStatus === 'approved' && !isPast(v, today));
  const active = published.filter(v => v.status === 'active').sort(byStartDate);
  const activeVihar = active[0];
  const upcoming = published
    .filter((v) => v.status !== 'active')
    .sort(byStartDate);
  const featured = activeVihar || upcoming[0] || null;
  const moreUpcoming = upcoming.filter((v) => v.id !== featured?.id);

  const location = [currentUser?.city, currentUser?.state].filter(Boolean).join(', ');

  return (
    <Page title="Vihar Hub">
      <View style={styles.greeting}>
        <View style={styles.greetingText}>
          <Text style={styles.jaiJinendra} accessibilityRole="header">{t('jai_jinendra')}</Text>
          {!!currentUser?.name && <Text style={styles.name}>{currentUser.name}</Text>}
          {!!location && <Text style={styles.location}>{location}</Text>}
        </View>
        {!narrow && <SunsetScene />}
      </View>

      <View style={{ flexDirection: narrow ? 'column' : 'row', gap: 10 }}>
        {['attendance', 'history'].map((key, i) => (
          <Pressable key={key} accessibilityRole="button" onPress={() => navigate(key)}
            style={({ pressed }) => [styles.shortcut, pressed && { backgroundColor: COLORS.creamDeep }]}>
            <Ionicons name={i ? 'time-outline' : 'checkmark-circle-outline'} size={23} color={COLORS.primaryDeep} />
            <Text style={styles.shortcutLabel}>{t('link_' + key)}</Text>
          </Pressable>
        ))}
      </View>

      {featured ? (
        <View style={styles.section}>
          <Text style={styles.sectionTitle} accessibilityRole="header">
            {activeVihar ? t('home_active_vihar') : t('home_next_vihar')}
          </Text>
          <RouteCard
            vihar={featured}
            onPress={() => navigate('viharDetail', { viharId: featured.id })}
            featured
          />
          {active.slice(1).map(v => (
            <RouteCard key={v.id} vihar={v} onPress={() => navigate('viharDetail', { viharId: v.id })} />
          ))}
        </View>
      ) : null}

      {moreUpcoming.length > 0 && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle} accessibilityRole="header">{t('home_upcoming_vihar')}</Text>
          {moreUpcoming.map((v) => (
            <RouteCard
              key={v.id}
              vihar={v}
              onPress={() => navigate('viharDetail', { viharId: v.id })}
            />
          ))}
        </View>
      )}

      {!featured && <Text style={styles.location}>{t('home_empty_title')}</Text>}
    </Page>
  );
}

const styles = StyleSheet.create({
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
  },

  section: { gap: 12 },
  sectionTitle: {
    fontFamily: FONTS.display,
    fontSize: 26,
    lineHeight: 33,
    letterSpacing: -0.3,
    color: COLORS.ink,
  },

  shortcut: { flexGrow: 1, flexBasis: 'auto', minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12, backgroundColor: COLORS.card, borderColor: COLORS.border, borderWidth: 1, borderRadius: 12, flexShrink: 1 },
  shortcutLabel: { flexShrink: 1, fontFamily: FONTS.medium, fontSize: 16, color: COLORS.ink },
});
