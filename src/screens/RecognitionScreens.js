import { personalHistory } from '../store/indexes';
import { rankSevaks } from '../data/rankings.mjs';
import Text from '../components/AppText';
import React, { useCallback, useMemo, useState } from 'react';
import { View, StyleSheet } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { FlashList } from '@shopify/flash-list';
import { COLORS, FONTS, ROLES, canAdmin, formatDate, formatMonth, todayISO } from '../theme';
import { useAppActions, useAppData, useAuth, useI18n } from '../store/AppContext';
import { Avatar, ChoiceBar } from '../components/ui';
import { ListPage } from '../components/Accessible';

const PRIMARY_DEEP = COLORS.primaryDeep;
const RANKED_ROLES = [ROLES.SEVAK, ROLES.SANGH_COORDINATOR, ROLES.CITY_COORDINATOR];

const keyByEntryUserId = (e) => e.user.id;
const keyById = (item) => item.id;
const typeOfItem = (item) => item.type;

const ListSeparator = React.memo(function ListSeparator() {
  return <View style={styles.listGap} />;
});

const LeaderboardRow = React.memo(function LeaderboardRow({ entry, isYou, memberPhotoSource, t, tp }) {
  const isTop3 = entry.attendanceCount > 0 && entry.rank <= 3;
  const a11yLabel = tp('rank_a11y', entry.attendanceCount, {
    rank: entry.rank,
    name: entry.user.name,
    you: isYou ? t('you_a11y_suffix') : '',
  });
  const photoSource = useMemo(
    () => (entry.user?.avatarVersion && memberPhotoSource
      ? memberPhotoSource(entry.user.id, entry.user.avatarVersion)
      : null),
    [entry.user?.id, entry.user?.avatarVersion, memberPhotoSource],
  );

  return (
    <View
      style={[styles.card, styles.rowCard, isYou && styles.youCard]}
      accessible
      accessibilityLabel={a11yLabel}
    >
      <View style={[styles.rankBadge, isTop3 && styles.rankBadgeTop]}>
        <Text style={[styles.rankText, !isTop3 && styles.rankTextOther]}>
          {entry.rank}
        </Text>
      </View>
      <View
        style={styles.leaderboardAvatar}
        importantForAccessibility="no-hide-descendants"
        accessibilityElementsHidden
      >
        <Avatar
          name={entry.user.name}
          size={40}
          color={PRIMARY_DEEP}
          photoSource={photoSource}
        />
      </View>
      <View style={styles.rowText}>
        <Text style={styles.rowTitle}>
          {entry.user.name}
          {isYou ? ` ${t('you_paren')}` : ''}
        </Text>
        <Text style={styles.meta}>{entry.user.city}</Text>
        <View style={styles.verifiedRow}>
          <Ionicons accessible={false} name="checkmark-circle" size={20} color={COLORS.green} />
          <Text style={styles.verifiedText}>{tp('verified_days', entry.attendanceCount)}</Text>
        </View>
      </View>
    </View>
  );
});

// Screen 5 + Module 10 - Sevak Recognition / Top 3
export function Top3Screen({ goBack }) {
  const { state } = useAppData();
  const { currentUser } = useAuth();
  const { memberPhotoSource } = useAppActions();
  const { t, tp, language } = useI18n();
  const [period, setPeriod] = useState('monthly');
  const today = todayISO();

  const users = state?.users;
  const rankings = state?.rankings;
  const attendance = state?.attendance;

  const leaderboard = useMemo(
    () => rankSevaks(
      { users: users || [], rankings, attendance: attendance || [] },
      RANKED_ROLES,
      period,
      today
    ),
    [users, rankings, attendance, period, today]
  );

  const periodOptions = useMemo(
    () => [
      { code: 'monthly', label: t('this_month') },
      { code: 'annual', label: t('this_year') },
    ],
    [t]
  );

  const currentUserId = currentUser?.id;
  const extraData = useMemo(
    () => ({ currentUserId, language, memberPhotoSource }),
    [currentUserId, language, memberPhotoSource]
  );

  const renderItem = useCallback(({ item }) => (
    <LeaderboardRow
      entry={item}
      isYou={item.user.id === currentUserId}
      memberPhotoSource={memberPhotoSource}
      t={t}
      tp={tp}
    />
  ), [currentUserId, memberPhotoSource, t, tp]);

  const hasLeaderboard = leaderboard.length > 0;
  const listHeader = useMemo(() => (
    <View style={styles.top3Header}>
      <Text style={styles.intro}>{t('top3_intro')}</Text>
      <ChoiceBar
        options={periodOptions}
        value={period}
        onChange={setPeriod}
        tabs
        label={t('top3_title')}
      />
      {hasLeaderboard && (
        <Text accessibilityRole="header" style={styles.sectionTitle}>
          {t('rankings_title')}
        </Text>
      )}
    </View>
  ), [t, periodOptions, period, hasLeaderboard]);

  const listEmpty = useMemo(() => (
    <View style={styles.card}>
      <View
        style={styles.emptyIcon}
        importantForAccessibility="no-hide-descendants"
        accessibilityElementsHidden
      >
        <Ionicons name="trophy-outline" size={44} color={PRIMARY_DEEP} />
      </View>
      <Text style={styles.emptyTitle}>{t('top3_empty_title')}</Text>
    </View>
  ), [t]);

  return (
    <ListPage title={t('top3_title')} goBack={goBack}>
      <FlashList
        data={leaderboard}
        renderItem={renderItem}
        keyExtractor={keyByEntryUserId}
        ListHeaderComponent={listHeader}
        ListEmptyComponent={listEmpty}
        ItemSeparatorComponent={ListSeparator}
        contentContainerStyle={styles.listContent}
        extraData={extraData}
      />
    </ListPage>
  );
}

const HistorySectionHeader = React.memo(function HistorySectionHeader({ title, first }) {
  return (
    <Text accessibilityRole="header" style={[styles.sectionTitle, first && styles.sectionTitleFirst]}>
      {title}
    </Text>
  );
});

const HistoryEmptyCard = React.memo(function HistoryEmptyCard({ icon, title }) {
  return (
    <View style={styles.card}>
      <View
        style={styles.emptyIcon}
        importantForAccessibility="no-hide-descendants"
        accessibilityElementsHidden
      >
        <Ionicons name={icon} size={44} color={PRIMARY_DEEP} />
      </View>
      <Text style={styles.emptyTitle}>{title}</Text>
    </View>
  );
});

const PersonalHistoryRow = React.memo(function PersonalHistoryRow({
  attendance,
  viharTitle,
  language,
  t,
}) {
  const dateStr = String(attendance.date || '');
  return (
    <View style={[styles.card, styles.rowCard]}>
      <View style={styles.dateBox}>
        <Text style={styles.dateDay}>{dateStr.slice(8, 10)}</Text>
        <Text style={styles.dateMon}>{formatMonth(dateStr, language)}</Text>
      </View>
      <View style={styles.rowText}>
        <Text style={styles.rowTitle}>{viharTitle}</Text>
        <Text style={styles.meta}>{formatDate(dateStr, language)}</Text>
        <View style={styles.verifiedRow}>
          <Ionicons
            accessible={false}
            name={attendance.verified ? 'shield-checkmark' : 'time-outline'}
            size={20}
            color={attendance.verified ? COLORS.green : '#92400E'}
          />
          <Text style={[styles.verifiedText, !attendance.verified && styles.awaitingText]}>
            {t(attendance.registrationOnly
              ? (attendance.ended ? 'no_verified_record' : 'registered_word')
              : (attendance.verified ? 'marked_present_word' : 'awaiting_admin'))}
          </Text>
          {attendance.punctual && (
            <>
              <Ionicons accessible={false} name="time-outline" size={20} color={COLORS.muted} />
              <Text style={styles.meta}>{t('punctual_word')}</Text>
            </>
          )}
        </View>
      </View>
    </View>
  );
});

const CommunityHistoryRow = React.memo(function CommunityHistoryRow({
  attendance,
  avatarName,
  avatarUserId,
  avatarVersion,
  memberPhotoSource,
  displayName,
  viharTitle,
  language,
}) {
  const photoSource = useMemo(
    () => (avatarUserId && avatarVersion && memberPhotoSource
      ? memberPhotoSource(avatarUserId, avatarVersion)
      : null),
    [avatarUserId, avatarVersion, memberPhotoSource],
  );
  return (
    <View style={[styles.card, styles.rowCard]}>
      <Avatar name={avatarName} size={52} color={PRIMARY_DEEP} photoSource={photoSource} />
      <View style={styles.rowText}>
        <Text style={styles.rowTitle}>{displayName}</Text>
        <Text style={styles.meta}>
          {formatDate(attendance.date, language)} • {viharTitle}
        </Text>
      </View>
      <Ionicons
        accessible={false}
        name={attendance.verified ? 'shield-checkmark' : 'time-outline'}
        size={28}
        color={attendance.verified ? COLORS.green : '#92400E'}
      />
    </View>
  );
});

// Module 9 - Seva History
export function HistoryScreen({ goBack }) {
  const { state, indexes, userById, viharById } = useAppData();
  const { currentUser } = useAuth();
  const { memberPhotoSource } = useAppActions();
  const { t, language } = useI18n();

  const userId = currentUser?.id;
  const isAdmin = !!currentUser && canAdmin(currentUser.role);

  const mine = useMemo(() => userId && indexes ? personalHistory(indexes, userId) : [], [indexes, userId]);
  const attendedCount = indexes?.userCountsMap.get(userId)?.attended ?? 0;

  const community = useMemo(() => {
    if (!isAdmin) return [];
    return [...(state?.attendance || [])]
      .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')))
      .slice(0, 15);
  }, [isAdmin, state?.attendance]);

  const items = useMemo(() => {
    const viharsById = indexes?.viharsById;
    const usersById = indexes?.usersById;
    const list = [
      {
        id: 'sec-mine',
        type: 'sectionHeader',
        title: t('my_attendance_title', { count: attendedCount }),
        first: true,
      },
    ];

    if (mine.length === 0) {
      list.push({
        id: 'empty-mine',
        type: 'empty',
        icon: 'calendar-outline',
        title: t('no_seva_yet_title'),
      });
    } else {
      for (const a of mine) {
        const vihar = viharsById ? viharsById.get(a.viharId) : viharById?.(a.viharId);
        list.push({
          id: `mine-${a.id}`,
          type: 'mine',
          attendance: a,
          viharTitle: vihar ? vihar.title : a.viharId,
        });
      }
    }

    if (community.length > 0) {
      list.push({
        id: 'sec-community',
        type: 'sectionHeader',
        title: t('recent_community_title'),
        first: false,
      });
      for (const a of community) {
        const user = usersById ? usersById.get(a.userId) : userById?.(a.userId);
        const vihar = viharsById ? viharsById.get(a.viharId) : viharById?.(a.viharId);
        list.push({
          id: `community-${a.id}`,
          type: 'community',
          attendance: a,
          avatarName: user?.name,
          avatarUserId: user?.id,
          avatarVersion: user?.avatarVersion,
          displayName: user?.name || a.userId,
          viharTitle: vihar ? vihar.title : a.viharId,
        });
      }
    }

    return list;
  }, [mine, attendedCount, community, indexes?.viharsById, indexes?.usersById, viharById, userById, t]);

  const extraData = useMemo(
    () => ({ language, memberPhotoSource }),
    [language, memberPhotoSource]
  );

  const renderItem = useCallback(({ item }) => {
    switch (item.type) {
      case 'sectionHeader':
        return <HistorySectionHeader title={item.title} first={item.first} />;
      case 'mine':
        return (
          <PersonalHistoryRow
            attendance={item.attendance}
            viharTitle={item.viharTitle}
            language={language}
            t={t}
          />
        );
      case 'community':
        return (
          <CommunityHistoryRow
            attendance={item.attendance}
            avatarName={item.avatarName}
            avatarUserId={item.avatarUserId}
            avatarVersion={item.avatarVersion}
            memberPhotoSource={memberPhotoSource}
            displayName={item.displayName}
            viharTitle={item.viharTitle}
            language={language}
          />
        );
      default:
        return <HistoryEmptyCard icon={item.icon} title={item.title} />;
    }
  }, [language, memberPhotoSource, t]);

  return (
    <ListPage title={t('history_title')} goBack={goBack}>
      <FlashList
        data={items}
        renderItem={renderItem}
        keyExtractor={keyById}
        getItemType={typeOfItem}
        ItemSeparatorComponent={ListSeparator}
        contentContainerStyle={styles.listContent}
        extraData={extraData}
      />
    </ListPage>
  );
}

// Mistral: cream page (ListPage header), white 12px panels on beige-deep hairlines,
// 8px controls/tiles, orange-deep selected actions, sunshine top-rank badge,
// Plus Jakarta Sans display over Manrope body. Sizes/touch targets unchanged.
const styles = StyleSheet.create({
  listContent: {
    paddingTop: 18,
    paddingBottom: 36,
  },
  listGap: {
    height: 18,
  },
  top3Header: {
    gap: 18,
    marginBottom: 18,
  },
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
  sectionTitleFirst: {
    marginTop: 0,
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
    fontVariant: ['tabular-nums'],
  },
  awaitingText: {
    color: '#92400E',
  },
  youCard: {
    borderColor: COLORS.green,
    borderWidth: 2,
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
    flexShrink: 0,
  },
  leaderboardAvatar: {
    marginLeft: 6,
    flexShrink: 0,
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
    fontVariant: ['tabular-nums'],
    textAlign: 'center',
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
    flexShrink: 0,
  },
  dateDay: {
    fontFamily: FONTS.display,
    color: '#FFFFFF',
    fontSize: 22,
    lineHeight: 27,
    fontVariant: ['tabular-nums'],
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
