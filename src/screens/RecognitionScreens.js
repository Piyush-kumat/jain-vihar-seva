import React, { useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, FONTS, POINTS, formatDate } from '../theme';
import { useApp } from '../store/AppContext';
import { Avatar, Badge, EmptyState } from '../components/ui';

const PAGE_PAD = 20;

// Sunset stops replace the old gold/silver/bronze podium fills.
const PODIUM_COLORS = [COLORS.primaryDeep, COLORS.sunshineDeep, COLORS.sunshine];
const PODIUM_RANK_COLORS = [COLORS.onPrimary, COLORS.ink, COLORS.ink];

// Gallery seed colours are legacy; tiles cycle warm cream theme surfaces instead.
const GALLERY_TILES = [COLORS.creamDeep, COLORS.card, COLORS.cream];

function BackLink({ onBack }) {
  return (
    <TouchableOpacity
      onPress={onBack}
      style={styles.backRow}
      hitSlop={10}
      accessibilityRole="button"
      accessibilityLabel="Go back">
      <Ionicons name="arrow-back" size={15} color={COLORS.primaryDeep} />
      <Text style={styles.back}>Back</Text>
    </TouchableOpacity>
  );
}

// Screen 5 + Module 10 - Sevak Recognition / Top 3
export function Top3Screen({ goBack, fromTab }) {
  const { leaderboard, currentUser } = useApp();
  const [period, setPeriod] = useState('overall'); // ranking is computed live from verified attendance
  const top3 = leaderboard.slice(0, 3);
  const rest = leaderboard.slice(3);
  const medals = ['🥇', '🥈', '🥉'];
  const podiumHeights = [86, 64, 48];

  return (
    <ScrollView style={styles.page} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      {!fromTab && <BackLink onBack={goBack} />}
      <Text style={styles.h1}>🏆 Top 3 Sevaks</Text>
      <Text style={styles.sub}>Monthly & annual recognition based on verified seva — contribution, punctuality and consistency, not just hours or distance.</Text>

      <View style={styles.tabs}>
        {['overall', 'monthly', 'annual'].map((p) => (
          <TouchableOpacity key={p} style={[styles.tab, period === p && styles.tabActive]} onPress={() => setPeriod(p)}>
            <Text style={[styles.tabText, period === p && styles.tabTextActive]}>{p === 'overall' ? 'Overall' : p === 'monthly' ? 'This Month' : 'This Year'}</Text>
          </TouchableOpacity>
        ))}
      </View>

      {top3.length === 0 || top3.every(t => t.points === 0) ? (
        <EmptyState title="Recognition begins with your first seva" body="Top 3 is calculated from verified attendance. Register for a Vihar and check in to appear here." />
      ) : (
        <>
          {/* Podium */}
          <View style={styles.podiumRow}>
            {[top3[1], top3[0], top3[2]].map((entry, idx) => {
              if (!entry) return <View key={idx} style={{ flex: 1 }} />;
              const rank = entry.rank;
              const order = rank === 1 ? 0 : rank === 2 ? -1 : 1; // visual order handled by array above
              return (
                <View key={entry.user.id} style={styles.podiumCol}>
                  {entry.user.id === currentUser?.id && <Badge text="You" color={COLORS.onPrimary} bg={COLORS.primaryDeep} />}
                  <Text style={styles.podiumMedal}>{medals[rank - 1]}</Text>
                  <Avatar name={entry.user.name} size={rank === 1 ? 62 : 50} color={PODIUM_COLORS[rank - 1]} />
                  <Text style={styles.podiumName} numberOfLines={1}>{entry.user.name.split(' ')[0]}</Text>
                  <Text style={styles.podiumMeta}>{entry.user.city}</Text>
                  <Text style={styles.podiumPts}>{entry.points} pts</Text>
                  <View style={[styles.podiumBar, { height: podiumHeights[rank - 1], backgroundColor: PODIUM_COLORS[rank - 1] }]}>
                    <Text style={[styles.podiumRank, { color: PODIUM_RANK_COLORS[rank - 1] }]}>{rank}</Text>
                  </View>
                </View>
              );
            })}
          </View>

          <View style={styles.criteria}>
            <Text style={styles.criteriaH}>How points are earned (transparent)</Text>
            <Text style={styles.criteriaT}>✅ Verified attendance day: {POINTS.ATTENDANCE} points{'\n'}⏰ Punctual arrival bonus: +{POINTS.PUNCTUAL_BONUS} points{'\n'}📅 Consistency = your total verified days{'\n'}🥇🥈🥉 Certificates are issued monthly & annually from this verified list.</Text>
          </View>

          <Text style={styles.section}>Leaderboard</Text>
          {leaderboard.map((e) => (
            <View key={e.user.id} style={[styles.rowCard, entryHighlight(e, currentUser)]}>
              <Text style={styles.rankNum}>{e.rank <= 3 ? medals[e.rank - 1] : `#${e.rank}`}</Text>
              <Avatar name={e.user.name} size={42} color={e.rank === 1 ? COLORS.primaryDeep : COLORS.charcoal} />
              <View style={styles.rowBody}>
                <Text style={styles.rowTitle}>{e.user.name} {e.user.id === currentUser?.id ? '(You)' : ''}</Text>
                <Text style={styles.meta}>{e.user.city} • {e.attendanceCount} verified days • {e.punctualCount} punctual</Text>
              </View>
              <Badge text={`${e.points} pts`} color={COLORS.primaryDeep} bg={COLORS.creamDeep} />
            </View>
          ))}
        </>
      )}
    </ScrollView>
  );
}

function entryHighlight(e, currentUser) {
  return e.user.id === currentUser?.id ? { borderColor: COLORS.primaryDeep, backgroundColor: COLORS.creamLight } : {};
}

// Module 9 - Seva History
export function HistoryScreen({ goBack, navigate }) {
  const { state, currentUser, userById } = useApp();
  const mine = state.attendance.filter(a => a.userId === currentUser.id).sort((a, b) => b.date.localeCompare(a.date));
  const all = [...state.attendance].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 15);

  return (
    <ScrollView style={styles.page} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      <BackLink onBack={goBack} />
      <Text style={styles.h1}>Seva History</Text>
      <Text style={styles.sub}>Your verified seva journey. Only coordinator-verified attendance appears here.</Text>

      <Text style={styles.section}>My Verified Records ({mine.length} days)</Text>
      {mine.length === 0 && <EmptyState title="No seva recorded yet" body="Your verified attendance will build your seva history and count toward Top 3 recognition." />}
      {mine.map((a) => {
        const v = state.vihars.find(x => x.id === a.viharId);
        return (
          <View key={a.id} style={styles.rowCard}>
            <View style={styles.dateBox}><Text style={styles.dateDay}>{a.date.slice(8, 10)}</Text><Text style={styles.dateMon}>{formatDate(a.date).split(' ')[1]}</Text></View>
            <View style={styles.rowBody}>
              <Text style={styles.rowTitle}>{v ? v.title : a.viharId}</Text>
              <Text style={styles.meta}>{formatDate(a.date)} {a.punctual ? '• Punctual arrival ✓' : ''} • Verified ✓</Text>
            </View>
            <Badge text="+12 pts" color={COLORS.primaryDeep} bg={COLORS.creamDeep} />
          </View>
        );
      })}

      <Text style={styles.section}>Recent Community Seva</Text>
      {all.map((a) => (
        <View key={a.id} style={styles.rowCard}>
          <Avatar name={userById(a.userId)?.name} size={38} color={COLORS.primaryDeep} />
          <View style={styles.rowBody}>
            <Text style={styles.rowTitle}>{userById(a.userId)?.name || a.userId}</Text>
            <Text style={styles.meta}>{formatDate(a.date)} • {state.vihars.find(x => x.id === a.viharId)?.title || a.viharId}</Text>
          </View>
          <Text style={styles.checkIcon}>✅</Text>
        </View>
      ))}
    </ScrollView>
  );
}

// Module 11 - Gallery
export function GalleryScreen({ goBack }) {
  const { state } = useApp();
  return (
    <ScrollView style={styles.page} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      <BackLink onBack={goBack} />
      <Text style={styles.h1}>Vihar Gallery</Text>
      <Text style={styles.sub}>Approved photographs from Vihar Seva. Photos are uploaded by coordinators and verified before publishing (Firebase Storage in Phase 2).</Text>
      <View style={styles.tileGrid}>
        {state.gallery.map((g, i) => (
          <View key={g.id} style={[styles.tile, { backgroundColor: GALLERY_TILES[i % GALLERY_TILES.length] }]}>
            <Text style={styles.tileEmoji}>{g.emoji}</Text>
            <Text style={styles.tileTitle}>{g.title}</Text>
            <Text style={styles.tileMeta}>{g.city} • {formatDate(g.date)}</Text>
          </View>
        ))}
      </View>
      <Text style={styles.note}>📸 In the live version, coordinators upload photos from the Admin Panel and they appear here after approval.</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: COLORS.creamLight },
  content: { paddingHorizontal: PAGE_PAD, paddingTop: 18, paddingBottom: 32 },

  backRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 14, alignSelf: 'flex-start' },
  back: {
    fontFamily: FONTS.bold,
    fontSize: 11,
    lineHeight: 14,
    letterSpacing: 1.1,
    textTransform: 'uppercase',
    color: COLORS.primaryDeep,
  },
  h1: {
    fontFamily: FONTS.display,
    fontSize: 31,
    lineHeight: 36,
    letterSpacing: -0.5,
    color: COLORS.ink,
  },
  sub: {
    fontFamily: FONTS.regular,
    fontSize: 13,
    lineHeight: 19,
    color: COLORS.steel,
    marginTop: 8,
    marginBottom: 14,
  },
  section: {
    fontFamily: FONTS.display,
    fontSize: 21,
    lineHeight: 26,
    letterSpacing: -0.2,
    color: COLORS.ink,
    marginTop: 22,
    marginBottom: 12,
  },
  meta: { fontFamily: FONTS.regular, fontSize: 12, lineHeight: 17, color: COLORS.steel, marginTop: 3 },

  // Underline segmented tabs, matching the Admin console.
  tabs: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: COLORS.border, marginBottom: 18 },
  tab: {
    flex: 1,
    paddingVertical: 12,
    marginBottom: -1,
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
    alignItems: 'center',
  },
  tabActive: { borderBottomColor: COLORS.primaryDeep },
  tabText: { fontFamily: FONTS.medium, fontSize: 12, lineHeight: 16, color: COLORS.steel },
  tabTextActive: { fontFamily: FONTS.bold, color: COLORS.primaryDeep },

  podiumRow: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center', marginTop: 6 },
  podiumCol: { flex: 1, alignItems: 'center', paddingHorizontal: 4 },
  podiumMedal: { fontSize: 26, marginTop: 4 },
  podiumName: { fontFamily: FONTS.medium, fontSize: 14, lineHeight: 19, color: COLORS.ink, marginTop: 8 },
  podiumMeta: { fontFamily: FONTS.regular, fontSize: 11, lineHeight: 15, color: COLORS.steel },
  podiumPts: { fontFamily: FONTS.bold, fontSize: 13, lineHeight: 17, color: COLORS.primaryDeep, marginTop: 2 },
  podiumBar: {
    width: '100%',
    borderTopLeftRadius: 12,
    borderTopRightRadius: 12,
    marginTop: 10,
    alignItems: 'center',
    justifyContent: 'flex-start',
    paddingTop: 8,
  },
  podiumRank: { fontFamily: FONTS.bold, fontSize: 20, lineHeight: 24 },

  criteria: {
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    padding: 16,
    marginTop: 16,
  },
  criteriaH: {
    fontFamily: FONTS.display,
    fontSize: 19,
    lineHeight: 24,
    color: COLORS.ink,
    marginBottom: 8,
  },
  criteriaT: { fontFamily: FONTS.regular, fontSize: 13, lineHeight: 20, color: COLORS.steel },

  rowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    padding: 12,
    marginBottom: 10,
  },
  rowBody: { flex: 1, minWidth: 0, marginLeft: 12 },
  rowTitle: { fontFamily: FONTS.medium, fontSize: 15, lineHeight: 20, color: COLORS.ink },
  rankNum: {
    width: 36,
    textAlign: 'center',
    fontFamily: FONTS.bold,
    fontSize: 15,
    lineHeight: 20,
    color: COLORS.primaryDeep,
  },
  checkIcon: { fontSize: 18 },

  dateBox: {
    width: 52,
    height: 52,
    borderRadius: 8,
    backgroundColor: COLORS.primaryDeep,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dateDay: { fontFamily: FONTS.display, fontSize: 19, lineHeight: 22, color: COLORS.onPrimary },
  dateMon: {
    fontFamily: FONTS.bold,
    fontSize: 10,
    lineHeight: 13,
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    color: COLORS.creamDeep,
  },

  tileGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
  tile: {
    width: '48%',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 16,
    marginBottom: 12,
    minHeight: 130,
    justifyContent: 'center',
  },
  tileEmoji: { fontSize: 42 },
  tileTitle: { fontFamily: FONTS.medium, fontSize: 14, lineHeight: 19, color: COLORS.ink, marginTop: 10 },
  tileMeta: { fontFamily: FONTS.regular, fontSize: 11, lineHeight: 15, color: COLORS.steel, marginTop: 3 },
  note: { fontFamily: FONTS.regular, fontSize: 12, lineHeight: 18, color: COLORS.steel, marginTop: 10 },
});
