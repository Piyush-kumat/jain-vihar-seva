import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  RefreshControl,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, FONTS } from '../theme';
import { SunsetStripe } from '../components/ui';
import { fetchPublicFeed } from '../services/publicFeed';

// Live public feed: approved Vihars + public announcements, read-only.
// Deliberately isolated from the demo app — no demo context/state, no
// navigation into demo screens, and no create/register/approve actions.

// publicFeed normalises every date to a string, so one parse is enough here
// (unparseable strings fall back to the original text).
const formatDate = (value) => {
  const text = typeof value === 'string' ? value.trim() : '';
  if (!text) return '';
  const date = new Date(text.length === 10 ? `${text}T00:00:00` : text);
  return isNaN(date)
    ? text
    : date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
};

const dateRange = (v) => {
  const start = formatDate(v.startDate);
  const end = formatDate(v.endDate);
  if (start && end) return `${start} — ${end}`;
  return start || end;
};

const distanceLabel = (v) => {
  if (v.distanceKm === null || v.distanceKm === undefined || v.distanceKm === '') return null;
  const n = Number(v.distanceKm);
  return Number.isFinite(n) ? `${n} km` : String(v.distanceKm);
};

// Only explicitly approved Vihars are shown — anything else (pending,
// rejected, or a missing approvalStatus) is excluded.
const isApproved = (v) => String(v?.approvalStatus || '').trim().toLowerCase() === 'approved';

const normalizeFeed = (res) => ({
  vihars: (Array.isArray(res?.vihars) ? res.vihars : []).filter(Boolean).filter(isApproved),
  notifications: (Array.isArray(res?.notifications) ? res.notifications : []).filter(Boolean),
});

const keyOf = (item, index) => String(item?.id ?? index);

export default function PublicFeedScreen() {
  const [vihars, setVihars] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [lastUpdated, setLastUpdated] = useState(null);

  const controllerRef = useRef(null);
  const requestRef = useRef(0);

  const load = useCallback(async ({ isRefresh = false } = {}) => {
    const requestId = ++requestRef.current;
    if (controllerRef.current) {
      try {
        controllerRef.current.abort();
      } catch (e) {
        // Ignore: a superseded request must never block the new one.
      }
    }
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    controllerRef.current = controller;

    if (isRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setError(null);

    try {
      const res = await fetchPublicFeed({ signal: controller ? controller.signal : undefined });
      if (requestId !== requestRef.current) return; // superseded or unmounted
      const feed = normalizeFeed(res);
      setVihars(feed.vihars);
      setNotifications(feed.notifications);
      setHasLoaded(true);
      setLastUpdated(new Date());
    } catch (err) {
      if (requestId !== requestRef.current) return; // superseded or unmounted
      if (err && err.name === 'AbortError') return;
      setError(err instanceof Error ? err : new Error(String(err || 'Failed to load the public feed.')));
    } finally {
      if (requestId === requestRef.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  useEffect(() => {
    load();
    return () => {
      requestRef.current += 1;
      if (controllerRef.current) {
        try {
          controllerRef.current.abort();
        } catch (e) {
          // Ignore: component is unmounting.
        }
        controllerRef.current = null;
      }
    };
  }, [load]);

  const onRefresh = useCallback(() => load({ isRefresh: true }), [load]);
  const onRetry = useCallback(() => load(), [load]);

  const busy = loading || refreshing;
  const errorMessage = error?.message;

  const header = (
    <View style={styles.header}>
      <View style={styles.headerLeft}>
        <View style={styles.logoTile}>
          <Text style={styles.logoGlyph}>🪷</Text>
        </View>
        <View style={styles.headerTitles}>
          <Text style={styles.appName}>॥ विहार सेवा ॥</Text>
          <Text style={styles.appSub}>Jain Vihar Seva • Live Public Feed</Text>
        </View>
      </View>
      <TouchableOpacity
        style={[styles.refreshBtn, busy && styles.refreshBtnDisabled]}
        onPress={onRefresh}
        disabled={busy}
        activeOpacity={0.85}
        accessibilityRole="button"
        accessibilityLabel="Refresh public feed"
        accessibilityHint="Reload approved Vihars and public announcements"
        accessibilityState={{ disabled: busy, busy }}>
        {busy ? (
          <ActivityIndicator size="small" color={COLORS.primaryDeep} accessibilityLabel="Refreshing public feed" />
        ) : (
          <Ionicons name="refresh" size={20} color={COLORS.primaryDeep} />
        )}
      </TouchableOpacity>
    </View>
  );

  const refreshControl = (
    <RefreshControl
      refreshing={refreshing}
      onRefresh={onRefresh}
      tintColor={COLORS.primary}
      colors={[COLORS.primary]}
      title="Refreshing…"
      titleColor={COLORS.primaryDeep}
    />
  );

  if (loading && !hasLoaded) {
    return (
      <View style={styles.root}>
        {header}
        <View style={styles.loadingWrap}>
          <ActivityIndicator size="large" color={COLORS.primary} accessibilityLabel="Loading public feed" />
          <Text style={styles.loadingText}>Loading approved Vihars and announcements…</Text>
          {[1, 2, 3].map((i) => (
            <View key={i} style={styles.skeletonCard}>
              <View style={styles.skeletonLineWide} />
              <View style={styles.skeletonLine} />
              <View style={[styles.skeletonLine, styles.skeletonLineShort]} />
            </View>
          ))}
        </View>
      </View>
    );
  }

  if (error && !hasLoaded) {
    return (
      <ScrollView
        style={styles.root}
        contentContainerStyle={styles.scrollContent}
        refreshControl={refreshControl}>
        {header}
        <View style={styles.errorWrap}>
          <View style={styles.errorCard}>
            <Ionicons name="alert-circle-outline" size={36} color={COLORS.primaryDeep} />
            <Text style={styles.errorTitle}>Couldn't load the public feed</Text>
            <Text style={styles.errorBody}>Please check your connection and try again.</Text>
            {!!errorMessage && <Text style={styles.errorDetail}>{errorMessage}</Text>}
            <TouchableOpacity
              style={styles.retryBtn}
              onPress={onRetry}
              activeOpacity={0.85}
              accessibilityRole="button"
              accessibilityLabel="Retry loading the public feed">
              <Text style={styles.retryBtnText}>Retry</Text>
            </TouchableOpacity>
          </View>
        </View>
      </ScrollView>
    );
  }

  const updatedText = lastUpdated
    ? lastUpdated.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })
    : null;

  const sectionHeader = (title) => (
    <View style={styles.sectionHeader}>
      <Text style={styles.section}>{title}</Text>
      <View style={styles.sectionRule} />
    </View>
  );

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={styles.scrollContent}
      refreshControl={refreshControl}>
      {header}

      <View style={styles.intro}>
        <Text style={styles.introTitle}>Approved Vihars & Public Announcements</Text>
        <Text style={styles.introSub}>
          Live updates approved by Sangh administrators. This public view is read-only.
        </Text>
        <View style={styles.statsRow}>
          <View style={styles.statCell}>
            <Text style={styles.statValue}>{vihars.length}</Text>
            <Text style={styles.statLabel}>Approved Vihars</Text>
          </View>
          <View style={[styles.statCell, styles.statCellDivider]}>
            <Text style={styles.statValue}>{notifications.length}</Text>
            <Text style={styles.statLabel}>Announcements</Text>
          </View>
        </View>
        {!!updatedText && <Text style={styles.updated}>Updated {updatedText} • Pull down to refresh</Text>}
      </View>

      {!!error && (
        <View style={styles.errorBanner}>
          <Ionicons name="alert-circle-outline" size={20} color={COLORS.primaryDeep} />
          <Text style={styles.errorBannerText}>
            Couldn't refresh the feed.{!!errorMessage ? ` ${errorMessage}` : ''}
          </Text>
          <TouchableOpacity
            onPress={onRetry}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="Retry loading the public feed"
            style={styles.errorBannerRetryWrap}>
            <Text style={styles.errorBannerRetry}>Retry</Text>
          </TouchableOpacity>
        </View>
      )}

      {sectionHeader('Approved Vihars')}
      {vihars.length === 0 ? (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyText}>
            No approved Vihars are currently published. Please check back soon.
          </Text>
        </View>
      ) : (
        vihars.map((v, i) => {
          const range = dateRange(v);
          const dist = distanceLabel(v);
          const metaParts = [
            range ? { icon: 'calendar-outline', text: range } : null,
            dist ? { icon: 'navigate-outline', text: dist } : null,
            v.status ? { icon: 'flag-outline', text: String(v.status) } : null,
          ].filter(Boolean);
          return (
            <View key={keyOf(v, i)} style={styles.card}>
              <Text style={styles.cardTitle}>{v.title || 'Untitled Vihar'}</Text>
              <View style={styles.routeRow}>
                <Ionicons name="location-outline" size={16} color={COLORS.primaryDeep} />
                <Text style={styles.route}>
                  {v.startCity || '—'} → {v.destination || '—'}
                </Text>
              </View>
              {!!metaParts.length && (
                <View style={styles.metaRow}>
                  {metaParts.map((part) => (
                    <View key={`${part.icon}-${part.text}`} style={styles.metaItem}>
                      <Ionicons name={part.icon} size={14} color={COLORS.steel} />
                      <Text style={styles.meta}>{part.text}</Text>
                    </View>
                  ))}
                </View>
              )}
            </View>
          );
        })
      )}

      {sectionHeader('Public Announcements')}
      {notifications.length === 0 ? (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyText}>No public announcements yet. Please check back soon.</Text>
        </View>
      ) : (
        <View style={styles.annList}>
          {notifications.map((n, i) => {
            const date = formatDate(n.createdAt);
            return (
              <View
                key={keyOf(n, i)}
                style={[styles.annItem, i < notifications.length - 1 && styles.annItemDivider]}>
                {!!date && <Text style={styles.annDate}>{date}</Text>}
                <Text style={styles.annTitle}>{n.title || 'Untitled announcement'}</Text>
                {!!n.body && <Text style={styles.annBody}>{n.body}</Text>}
              </View>
            );
          })}
        </View>
      )}

      <Text style={styles.footer}>
        Only admin-approved Vihars and public announcements are shown here.
      </Text>
      <SunsetStripe />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.creamLight },
  scrollContent: { paddingBottom: 0 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.card,
    paddingHorizontal: 20,
    paddingTop: 26,
    paddingBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  headerLeft: { flexDirection: 'row', alignItems: 'center', flex: 1 },
  logoTile: {
    width: 44,
    height: 44,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoGlyph: { fontSize: 22 },
  headerTitles: { marginLeft: 12, flex: 1 },
  appName: { fontFamily: FONTS.display, fontSize: 22, color: COLORS.ink, lineHeight: 27 },
  appSub: {
    fontFamily: FONTS.medium,
    fontSize: 11,
    color: COLORS.steel,
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    marginTop: 2,
  },
  refreshBtn: {
    width: 44,
    height: 44,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderRadius: 12,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  refreshBtnDisabled: { opacity: 0.55 },
  intro: {
    backgroundColor: COLORS.card,
    marginHorizontal: 20,
    marginTop: 20,
    padding: 20,
    borderWidth: 1,
    borderRadius: 12,
    borderColor: COLORS.border,
  },
  introTitle: { fontFamily: FONTS.display, fontSize: 26, color: COLORS.ink, lineHeight: 31 },
  introSub: { fontFamily: FONTS.regular, fontSize: 14, color: COLORS.steel, marginTop: 8, lineHeight: 21 },
  statsRow: {
    flexDirection: 'row',
    marginTop: 20,
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  statCell: { flex: 1 },
  statCellDivider: { borderLeftWidth: 1, borderLeftColor: COLORS.border, paddingLeft: 16 },
  statValue: { fontFamily: FONTS.display, fontSize: 32, color: COLORS.ink, lineHeight: 36 },
  statLabel: {
    fontFamily: FONTS.medium,
    fontSize: 11,
    color: COLORS.steel,
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    marginTop: 4,
  },
  updated: { fontFamily: FONTS.regular, fontSize: 12, color: COLORS.steel, marginTop: 14 },
  sectionHeader: { marginHorizontal: 20, marginTop: 28, marginBottom: 14 },
  section: { fontFamily: FONTS.display, fontSize: 24, color: COLORS.ink, lineHeight: 29 },
  sectionRule: { height: 1, backgroundColor: COLORS.border, marginTop: 10 },
  card: {
    backgroundColor: COLORS.card,
    marginHorizontal: 20,
    marginBottom: 12,
    padding: 20,
    borderWidth: 1,
    borderRadius: 12,
    borderColor: COLORS.border,
  },
  cardTitle: { fontFamily: FONTS.display, fontSize: 20, color: COLORS.ink, lineHeight: 25 },
  routeRow: { flexDirection: 'row', alignItems: 'center', marginTop: 12 },
  route: { fontFamily: FONTS.medium, fontSize: 14, color: COLORS.charcoal, marginLeft: 6, flex: 1, lineHeight: 19 },
  metaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  metaItem: { flexDirection: 'row', alignItems: 'center', marginRight: 16, marginBottom: 4 },
  meta: { fontFamily: FONTS.regular, fontSize: 13, color: COLORS.steel, marginLeft: 5, lineHeight: 18 },
  annList: {
    backgroundColor: COLORS.card,
    marginHorizontal: 20,
    borderWidth: 1,
    borderRadius: 12,
    borderColor: COLORS.border,
  },
  annItem: { padding: 20 },
  annItemDivider: { borderBottomWidth: 1, borderBottomColor: COLORS.border },
  annDate: {
    fontFamily: FONTS.medium,
    fontSize: 11,
    color: COLORS.primaryDeep,
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  annTitle: { fontFamily: FONTS.bold, fontSize: 16, color: COLORS.ink, marginTop: 6, lineHeight: 22 },
  annBody: { fontFamily: FONTS.regular, fontSize: 14, color: COLORS.steel, marginTop: 6, lineHeight: 21 },
  emptyCard: {
    backgroundColor: COLORS.card,
    marginHorizontal: 20,
    padding: 20,
    borderWidth: 1,
    borderRadius: 12,
    borderColor: COLORS.border,
  },
  emptyText: { fontFamily: FONTS.regular, fontSize: 14, color: COLORS.steel, lineHeight: 20 },
  footer: {
    fontFamily: FONTS.regular,
    textAlign: 'center',
    color: COLORS.steel,
    fontSize: 12,
    marginTop: 24,
    marginBottom: 20,
    paddingHorizontal: 20,
    lineHeight: 18,
  },
  loadingWrap: { paddingHorizontal: 20, paddingTop: 28, alignItems: 'center' },
  loadingText: {
    fontFamily: FONTS.regular,
    fontSize: 14,
    color: COLORS.steel,
    marginTop: 12,
    marginBottom: 24,
    textAlign: 'center',
    lineHeight: 20,
  },
  skeletonCard: {
    alignSelf: 'stretch',
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderRadius: 12,
    borderColor: COLORS.border,
    padding: 20,
    marginBottom: 12,
  },
  skeletonLineWide: { height: 16, backgroundColor: COLORS.creamDeep, marginBottom: 10 },
  skeletonLine: { height: 12, backgroundColor: COLORS.creamDeep, width: '75%', marginBottom: 8 },
  skeletonLineShort: { width: '50%', marginBottom: 0 },
  errorWrap: { paddingHorizontal: 20, paddingTop: 24 },
  errorCard: {
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderRadius: 12,
    borderColor: COLORS.border,
    borderTopWidth: 3,
    borderTopColor: COLORS.primaryDeep,
    padding: 24,
    alignItems: 'center',
  },
  errorTitle: { fontFamily: FONTS.display, fontSize: 24, color: COLORS.ink, marginTop: 12, textAlign: 'center', lineHeight: 29 },
  errorBody: { fontFamily: FONTS.regular, fontSize: 14, color: COLORS.steel, marginTop: 8, textAlign: 'center', lineHeight: 20 },
  errorDetail: { fontFamily: FONTS.regular, fontSize: 13, color: COLORS.steel, marginTop: 8, textAlign: 'center', lineHeight: 19 },
  retryBtn: {
    alignSelf: 'stretch',
    marginTop: 20,
    minHeight: 48,
    backgroundColor: COLORS.primaryDeep,
    borderRadius: 8,
    paddingHorizontal: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  retryBtnText: { fontFamily: FONTS.medium, fontSize: 14, color: '#fff' },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.card,
    marginHorizontal: 20,
    marginTop: 16,
    padding: 14,
    borderWidth: 1,
    borderRadius: 12,
    borderColor: COLORS.border,
    borderLeftWidth: 3,
    borderLeftColor: COLORS.primaryDeep,
  },
  errorBannerText: { fontFamily: FONTS.regular, color: COLORS.charcoal, marginLeft: 10, fontSize: 14, flex: 1, lineHeight: 20 },
  errorBannerRetryWrap: { marginLeft: 12, paddingVertical: 6, paddingHorizontal: 4 },
  errorBannerRetry: { fontFamily: FONTS.bold, color: COLORS.primaryDeep, fontSize: 14 },
});
