import Text from '../components/AppText';
import React, { useMemo, useState } from 'react';
import { View, TouchableOpacity, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, FONTS, ROLES, canAdmin, formatDate, formatMonth, todayISO } from '../theme';
import { useApp } from '../store/AppContext';
import { Avatar } from '../components/ui';
import { Page } from '../components/Accessible';

const PRIMARY_DEEP = COLORS.primaryDeep;

// Screen 5 + Module 10 - Sevak Recognition / Top 3
export function Top3Screen({ goBack }) {
  const { state, currentUser, t, tp } = useApp();
  const [period, setPeriod] = useState('monthly');
  const today = todayISO();
  const prefix = today.slice(0, period === 'monthly' ? 7 : 4);
  const leaderboard = useMemo(() => {
    const totals = new Map((state.rankings || []).map(row => [row.userId, row[period]]));
    const days = new Map();
    for (const record of state.attendance) {
      if (!record.date.startsWith(prefix)) continue;
      if (!days.has(record.userId)) days.set(record.userId, new Set());
      days.get(record.userId).add(record.date);
    }
    if (!state.rankings) for (const [id, dates] of days) totals.set(id, dates.size);
    const roles = [ROLES.SEVAK, ROLES.SANGH_COORDINATOR, ROLES.CITY_COORDINATOR];
    return state.users
      .filter(user => roles.includes(user.role) && totals.get(user.id) > 0)
      .map(user => ({ user, attendanceCount: totals.get(user.id) }))
      .sort((a, b) => b.attendanceCount - a.attendanceCount)
      .map((entry, index) => ({ ...entry, rank: index + 1 }));
  }, [state.attendance, state.users, state.rankings, period, prefix]);

  return (
    <Page title={t('top3_title')} goBack={goBack}>
      <Text style={styles.intro}>{t('top3_intro')}</Text>

      <View style={styles.tabs}>
        {['monthly', 'annual'].map((p) => (
          <TouchableOpacity
            key={p}
            accessibilityRole="tab"
            accessibilityLabel={p === 'monthly' ? t('this_month') : t('this_year')}
            accessibilityState={{ selected: period === p }}
            style={[styles.tab, period === p && styles.tabActive]}
            onPress={() => setPeriod(p)}
          >
            <Text style={[styles.tabText, period === p && styles.tabTextActive]}>
              {p === 'monthly' ? t('this_month') : t('this_year')}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {leaderboard.length === 0 ? (
        <View style={styles.card}>
          <View style={styles.emptyIcon}>
            <Ionicons name="trophy-outline" size={44} color={PRIMARY_DEEP} />
          </View>
          <Text style={styles.emptyTitle}>{t('top3_empty_title')}</Text>
        </View>
      ) : (
        <>
          <Text style={styles.sectionTitle}>{t('rankings_title')}</Text>
          {leaderboard.map((entry) => {
            const isTop3 = entry.rank <= 3;
            const isYou = entry.user.id === currentUser?.id;
            return (
              <View
                key={entry.user.id}
                style={[styles.card, styles.rowCard, isYou && styles.youCard]}
                accessible
                accessibilityLabel={tp('rank_a11y', entry.attendanceCount, { rank: entry.rank, name: entry.user.name, you: isYou ? t('you_a11y_suffix') : '' })}
              >
                <View style={[styles.rankBadge, isTop3 && styles.rankBadgeTop]}>
                  <Text style={[styles.rankText, !isTop3 && styles.rankTextOther]}>{entry.rank}</Text>
                </View>
                <View style={styles.rowText}>
                  <Text style={styles.rowTitle}>
                    {entry.user.name}
                    {isYou ? ` ${t('you_paren')}` : ''}
                  </Text>
                  <Text style={styles.meta}>{entry.user.city}</Text>
                  <View style={styles.verifiedRow}>
                    <Ionicons name="checkmark-circle" size={20} color={COLORS.green} />
                    <Text style={styles.verifiedText}>{tp('verified_days', entry.attendanceCount)}</Text>
                  </View>
                </View>
              </View>
            );
          })}
        </>
      )}
    </Page>
  );
}

// Module 9 - Seva History
export function HistoryScreen({ goBack }) {
  const { state, currentUser, userById, t, language } = useApp();
  const mine = state.attendance.filter(a => a.userId === currentUser.id).sort((a, b) => b.date.localeCompare(a.date));
  const all = canAdmin(currentUser.role) ? state.attendance.slice().sort((a, b) => b.date.localeCompare(a.date)).slice(0, 15) : [];

  return (
    <Page title={t('history_title')} goBack={goBack}>


      <Text style={styles.sectionTitle}>{t('my_attendance_title', { count: mine.length })}</Text>
      {mine.length === 0 && (
        <View style={styles.card}>
          <View style={styles.emptyIcon}>
            <Ionicons name="calendar-outline" size={44} color={PRIMARY_DEEP} />
          </View>
          <Text style={styles.emptyTitle}>{t('no_seva_yet_title')}</Text>
        </View>
      )}
      {mine.map((a) => {
        const v = state.vihars.find(x => x.id === a.viharId);
        return (
          <View key={a.id} style={[styles.card, styles.rowCard]}>
            <View style={styles.dateBox}>
              <Text style={styles.dateDay}>{a.date.slice(8, 10)}</Text>
              <Text style={styles.dateMon}>{formatMonth(a.date, language)}</Text>
            </View>
            <View style={styles.rowText}>
              <Text style={styles.rowTitle}>{v ? v.title : a.viharId}</Text>
              <Text style={styles.meta}>{formatDate(a.date, language)}</Text>
              <View style={styles.verifiedRow}>
                <Ionicons name="checkmark-circle" size={20} color={COLORS.green} />
                <Text style={styles.verifiedText}>{t('verified_word')}</Text>
                {a.punctual && (
                  <>
                    <Ionicons name="time-outline" size={20} color={COLORS.muted} />
                    <Text style={styles.meta}>{t('punctual_word')}</Text>
                  </>
                )}
              </View>
            </View>
          </View>
        );
      })}

      {all.length > 0 && <Text style={styles.sectionTitle}>{t('recent_community_title')}</Text>}
      {all.map((a) => (
        <View key={a.id} style={[styles.card, styles.rowCard]}>
          <Avatar name={userById(a.userId)?.name} size={52} color={PRIMARY_DEEP} />
          <View style={styles.rowText}>
            <Text style={styles.rowTitle}>{userById(a.userId)?.name || a.userId}</Text>
            <Text style={styles.meta}>
              {formatDate(a.date, language)} • {state.vihars.find(x => x.id === a.viharId)?.title || a.viharId}
            </Text>
          </View>
          <Ionicons name="checkmark-circle" size={28} color={COLORS.green} />
        </View>
      ))}
    </Page>
  );
}

// Mistral: cream page (Page header), white 12px panels on beige-deep hairlines,
// 8px controls/tiles, orange-deep selected actions, sunshine top-rank badge,
// Plus Jakarta Sans display over Manrope body. Sizes/touch targets unchanged.
const styles = StyleSheet.create({
  intro: {
    fontFamily: FONTS.regular,
    fontSize: 18,
    lineHeight: 26,
    color: COLORS.muted,
  },
  sectionTitle: {
    fontFamily: FONTS.display,
    fontSize: 22,
    lineHeight: 27,
    color: COLORS.ink,
    marginTop: 18,
  },
  card: {
    backgroundColor: COLORS.card,
    borderRadius: 12,
    padding: 18,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  rowCard: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  rowText: {
    flex: 1,
    minWidth: 0,
    marginLeft: 12,
  },
  rowTitle: {
    fontFamily: FONTS.bold,
    fontSize: 18,
    lineHeight: 25,
    color: COLORS.ink,
  },
  meta: {
    fontFamily: FONTS.regular,
    fontSize: 16,
    lineHeight: 22,
    color: COLORS.muted,
    marginTop: 3,
  },
  verifiedRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
    marginTop: 6,
  },
  verifiedText: {
    fontFamily: FONTS.bold,
    fontSize: 16,
    lineHeight: 22,
    color: COLORS.green,
  },
  youCard: {
    borderColor: COLORS.green,
    borderWidth: 2,
  },
  tabs: {
    flexDirection: 'row',
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    padding: 6,
    gap: 6,
  },
  tab: {
    flex: 1,
    minHeight: 56,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    paddingHorizontal: 10,
  },
  tabActive: {
    backgroundColor: PRIMARY_DEEP,
  },
  tabText: {
    fontFamily: FONTS.bold,
    fontSize: 18,
    lineHeight: 24,
    color: COLORS.ink,
    textAlign: 'center',
  },
  tabTextActive: {
    color: '#FFFFFF',
  },
  rankBadge: {
    width: 56,
    minHeight: 56,
    borderRadius: 28,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 4,
  },
  rankBadgeTop: {
    backgroundColor: COLORS.sunshine,
    borderColor: COLORS.sunshine,
  },
  rankText: {
    fontFamily: FONTS.bold,
    fontSize: 22,
    lineHeight: 27,
    color: COLORS.ink,
  },
  rankTextOther: {
    color: PRIMARY_DEEP,
  },
  dateBox: {
    width: 64,
    minHeight: 64,
    borderRadius: 8,
    backgroundColor: PRIMARY_DEEP,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    paddingHorizontal: 6,
  },
  dateDay: {
    fontFamily: FONTS.display,
    color: '#FFFFFF',
    fontSize: 22,
    lineHeight: 27,
  },
  dateMon: {
    fontFamily: FONTS.bold,
    color: COLORS.creamDeep,
    fontSize: 16,
    lineHeight: 20,
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  emptyIcon: {
    alignItems: 'center',
  },
  emptyTitle: {
    fontFamily: FONTS.display,
    fontSize: 22,
    lineHeight: 29,
    color: COLORS.ink,
    textAlign: 'center',
  },
  emptyBody: {
    fontFamily: FONTS.regular,
    fontSize: 18,
    lineHeight: 26,
    color: COLORS.muted,
    textAlign: 'center',
    marginTop: 8,
  },
});
