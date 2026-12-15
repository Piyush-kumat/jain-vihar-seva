import React, { useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet } from 'react-native';
import { COLORS, POINTS, formatDate } from '../theme';
import { useApp } from '../store/AppContext';
import { Avatar, Badge, EmptyState } from '../components/ui';

// Screen 5 + Module 10 - Sevak Recognition / Top 3
export function Top3Screen({ goBack, fromTab }) {
  const { leaderboard, currentUser } = useApp();
  const [period, setPeriod] = useState('overall'); // ranking is computed live from verified attendance
  const top3 = leaderboard.slice(0, 3);
  const rest = leaderboard.slice(3);
  const medals = ['🥇', '🥈', '🥉'];
  const podiumHeights = [86, 64, 48];

  return (
    <ScrollView style={{ flex: 1, backgroundColor: COLORS.cream }} contentContainerStyle={{ padding: 18, paddingBottom: 36 }}>
      {!fromTab && <TouchableOpacity onPress={goBack}><Text style={styles.back}>← Back</Text></TouchableOpacity>}
      <Text style={styles.h1}>🏆 Top 3 Sevaks</Text>
      <Text style={styles.sub}>Monthly & annual recognition based on verified seva — contribution, punctuality and consistency, not just hours or distance.</Text>

      <View style={styles.tabs}>
        {['overall', 'monthly', 'annual'].map((p) => (
          <TouchableOpacity key={p} style={[styles.tab, period === p && styles.tabActive]} onPress={() => setPeriod(p)}>
            <Text style={[styles.tabText, period === p && { color: '#fff' }]}>{p === 'overall' ? 'Overall' : p === 'monthly' ? 'This Month' : 'This Year'}</Text>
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
                  {entry.user.id === currentUser?.id && <Badge text="You" color="#fff" bg={COLORS.saffron} />}
                  <Text style={{ fontSize: 26, marginTop: 4 }}>{medals[rank - 1]}</Text>
                  <Avatar name={entry.user.name} size={rank === 1 ? 62 : 50} color={rank === 1 ? COLORS.gold : COLORS.muted} />
                  <Text style={styles.podiumName} numberOfLines={1}>{entry.user.name.split(' ')[0]}</Text>
                  <Text style={styles.podiumMeta}>{entry.user.city}</Text>
                  <Text style={styles.podiumPts}>{entry.points} pts</Text>
                  <View style={[styles.podiumBar, { height: podiumHeights[rank - 1], backgroundColor: rank === 1 ? COLORS.gold : rank === 2 ? '#C0C0C0' : '#CD7F32' }]}>
                    <Text style={styles.podiumRank}>{rank}</Text>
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
              <Avatar name={e.user.name} size={42} color={e.rank === 1 ? COLORS.gold : COLORS.maroon} />
              <View style={{ flex: 1, marginLeft: 12 }}>
                <Text style={styles.rowTitle}>{e.user.name} {e.user.id === currentUser?.id ? '(You)' : ''}</Text>
                <Text style={styles.meta}>{e.user.city} • {e.attendanceCount} verified days • {e.punctualCount} punctual</Text>
              </View>
              <Badge text={`${e.points} pts`} color={COLORS.maroon} bg={COLORS.amberBg} />
            </View>
          ))}
        </>
      )}
    </ScrollView>
  );
}

function entryHighlight(e, currentUser) {
  return e.user.id === currentUser?.id ? { borderColor: COLORS.gold, backgroundColor: '#FFFBEB' } : {};
}

// Module 9 - Seva History
export function HistoryScreen({ goBack, navigate }) {
  const { state, currentUser, userById } = useApp();
  const mine = state.attendance.filter(a => a.userId === currentUser.id).sort((a, b) => b.date.localeCompare(a.date));
  const all = [...state.attendance].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 15);

  return (
    <ScrollView style={{ flex: 1, backgroundColor: COLORS.cream }} contentContainerStyle={{ padding: 18, paddingBottom: 36 }}>
      <TouchableOpacity onPress={goBack}><Text style={styles.back}>← Back</Text></TouchableOpacity>
      <Text style={styles.h1}>Seva History</Text>
      <Text style={styles.sub}>Your verified seva journey. Only coordinator-verified attendance appears here.</Text>

      <Text style={styles.section}>My Verified Records ({mine.length} days)</Text>
      {mine.length === 0 && <EmptyState title="No seva recorded yet" body="Your verified attendance will build your seva history and count toward Top 3 recognition." />}
      {mine.map((a) => {
        const v = state.vihars.find(x => x.id === a.viharId);
        return (
          <View key={a.id} style={styles.rowCard}>
            <View style={styles.dateBox}><Text style={styles.dateDay}>{a.date.slice(8, 10)}</Text><Text style={styles.dateMon}>{formatDate(a.date).split(' ')[1]}</Text></View>
            <View style={{ flex: 1, marginLeft: 12 }}>
              <Text style={styles.rowTitle}>{v ? v.title : a.viharId}</Text>
              <Text style={styles.meta}>{formatDate(a.date)} {a.punctual ? '• Punctual arrival ✓' : ''} • Verified ✓</Text>
            </View>
            <Badge text="+12 pts" color={COLORS.green} bg={COLORS.greenBg} />
          </View>
        );
      })}

      <Text style={styles.section}>Recent Community Seva</Text>
      {all.map((a) => (
        <View key={a.id} style={styles.rowCard}>
          <Avatar name={userById(a.userId)?.name} size={38} color={COLORS.saffron} />
          <View style={{ flex: 1, marginLeft: 12 }}>
            <Text style={styles.rowTitle}>{userById(a.userId)?.name || a.userId}</Text>
            <Text style={styles.meta}>{formatDate(a.date)} • {state.vihars.find(x => x.id === a.viharId)?.title || a.viharId}</Text>
          </View>
          <Text style={{ fontSize: 18 }}>✅</Text>
        </View>
      ))}
    </ScrollView>
  );
}

// Module 11 - Gallery
export function GalleryScreen({ goBack }) {
  const { state } = useApp();
  return (
    <ScrollView style={{ flex: 1, backgroundColor: COLORS.cream }} contentContainerStyle={{ padding: 18, paddingBottom: 36 }}>
      <TouchableOpacity onPress={goBack}><Text style={styles.back}>← Back</Text></TouchableOpacity>
      <Text style={styles.h1}>Vihar Gallery</Text>
      <Text style={styles.sub}>Approved photographs from Vihar Seva. Photos are uploaded by coordinators and verified before publishing (Firebase Storage in Phase 2).</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' }}>
        {state.gallery.map((g) => (
          <View key={g.id} style={[styles.tile, { backgroundColor: g.color }]}>
            <Text style={{ fontSize: 42 }}>{g.emoji}</Text>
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
  back: { color: COLORS.maroon, fontWeight: '800', marginBottom: 8, fontSize: 15 },
  h1: { fontSize: 24, fontWeight: '900', color: COLORS.ink },
  sub: { fontSize: 13, color: COLORS.muted, marginTop: 6, lineHeight: 19, marginBottom: 14 },
  section: { fontSize: 16, fontWeight: '900', color: COLORS.ink, marginTop: 18, marginBottom: 10 },
  meta: { fontSize: 12, color: COLORS.muted, marginTop: 3 },
  tabs: { flexDirection: 'row', backgroundColor: '#fff', borderWidth: 1, borderColor: COLORS.border, borderRadius: 14, padding: 4, marginBottom: 18 },
  tab: { flex: 1, paddingVertical: 10, borderRadius: 10, alignItems: 'center' },
  tabActive: { backgroundColor: COLORS.maroon },
  tabText: { fontWeight: '800', color: COLORS.muted, fontSize: 13 },
  podiumRow: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center', marginTop: 6 },
  podiumCol: { flex: 1, alignItems: 'center', paddingHorizontal: 4 },
  podiumName: { fontWeight: '900', color: COLORS.ink, marginTop: 8, fontSize: 14 },
  podiumMeta: { fontSize: 11, color: COLORS.muted },
  podiumPts: { fontWeight: '900', color: COLORS.maroon, marginTop: 2 },
  podiumBar: { width: '100%', borderTopLeftRadius: 10, borderTopRightRadius: 10, marginTop: 10, alignItems: 'center', justifyContent: 'flex-start', paddingTop: 8 },
  podiumRank: { color: '#fff', fontWeight: '900', fontSize: 20 },
  criteria: { backgroundColor: '#fff', borderWidth: 1, borderColor: COLORS.border, borderRadius: 16, padding: 16, marginTop: 16 },
  criteriaH: { fontWeight: '900', color: COLORS.ink, marginBottom: 8 },
  criteriaT: { fontSize: 13, color: COLORS.muted, lineHeight: 20 },
  rowCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', borderWidth: 1, borderColor: COLORS.border, borderRadius: 16, padding: 12, marginBottom: 10 },
  rowTitle: { fontSize: 15, fontWeight: '800', color: COLORS.ink },
  rankNum: { width: 36, textAlign: 'center', fontWeight: '900', color: COLORS.maroon, fontSize: 15 },
  dateBox: { width: 52, height: 52, borderRadius: 12, backgroundColor: COLORS.maroon, alignItems: 'center', justifyContent: 'center' },
  dateDay: { color: '#fff', fontWeight: '900', fontSize: 17 },
  dateMon: { color: '#FDE68A', fontSize: 10, fontWeight: '800' },
  tile: { width: '48%', borderRadius: 18, padding: 16, marginBottom: 12, minHeight: 130, justifyContent: 'center' },
  tileTitle: { color: '#fff', fontWeight: '900', fontSize: 14, marginTop: 10 },
  tileMeta: { color: 'rgba(255,255,255,0.85)', fontSize: 11, marginTop: 3 },
  note: { fontSize: 12, color: COLORS.muted, marginTop: 10, lineHeight: 18 },
});
