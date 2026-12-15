import React, { useEffect, useState } from 'react';
import { Alert, BackHandler, Pressable, StyleSheet, Text, TouchableOpacity, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Page } from '../components/Accessible';
import { Avatar, EmptyState, Field, LanguageSwitcher, PrimaryButton, RoleBadge, SecondaryButton, StatCard } from '../components/ui';
import { MemberScreen, PublishScreen } from './AdminScreens';
import { AttendanceScreen, NotificationsScreen, SaintsScreen, SevaksScreen } from './SevaScreens';
import { HistoryScreen, Top3Screen } from './RecognitionScreens';
import { useApp } from '../store/AppContext';
import { COLORS, FONTS, formatDate, todayISO } from '../theme';

// The admin does not use the member app with an extra button. Admins get
// their own shell and their own screens — Dashboard / Vihars / Add / People
// / Admin — built around publishing a Vihar and following its roster.
// Members keep Home / Vihar / Top 3 / Profile (see App.js).
// Mistral tokens (DESIGN.md); no bottom stripe, no Alerts button.

const STATUS = {
  active: { labelKey: 'status_in_progress', bg: COLORS.greenBg, fg: COLORS.green },
  completed: { labelKey: 'status_completed', bg: COLORS.creamDeep, fg: COLORS.muted },
  planned: { labelKey: 'status_upcoming', bg: COLORS.redBg, fg: COLORS.primaryDeep },
};

const ROLE_KEYS = {
  'Super Admin': 'role_super_admin', 'State Admin': 'role_state_admin',
  'City Coordinator': 'role_city_coordinator', 'Sangh Coordinator': 'role_sangh_coordinator',
  'Vihar Sevak': 'role_sevak', 'General User': 'role_general',
};

function statusOf(v) {
  if (v.status && STATUS[v.status]) return STATUS[v.status];
  const today = todayISO();
  if (v.endDate && v.endDate < today) return STATUS.completed;
  if (v.startDate && v.startDate <= today) return STATUS.active;
  return STATUS.planned;
}

function statusKeyOf(v) {
  if (v.status && STATUS[v.status]) return v.status;
  const today = todayISO();
  if (v.endDate && v.endDate < today) return 'completed';
  if (v.startDate && v.startDate <= today) return 'active';
  return 'planned';
}

function countsFor(state, viharId) {
  const registered = state.registrations.filter(r => r.viharId === viharId).length;
  const attended = new Set(state.attendance.filter(a => a.viharId === viharId).map(a => a.userId)).size;
  return { registered, attended };
}

function AdminChip() {
  const { t } = useApp();
  return (
    <View style={s.chip} accessible={false}>
      <Ionicons name="shield-checkmark-outline" size={16} color={COLORS.primaryDeep} />
      <Text style={s.chipText}>{t('admin_word')}</Text>
    </View>
  );
}

function ActionRow({ icon, title, detail, onPress }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={title} onPress={onPress}
      style={({ pressed }) => [s.card, s.row, pressed && s.pressed]}>
      <View style={s.actionIcon}>
        <Ionicons accessible={false} name={icon} size={24} color={COLORS.primaryDeep} />
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Text style={s.rowTitle}>{title}</Text>
        {!!detail && <Text style={s.meta}>{detail}</Text>}
      </View>
      <Ionicons accessible={false} name="chevron-forward" size={24} color={COLORS.primaryDeep} />
    </Pressable>
  );
}

function ViharManageRow({ v, state, currentUser, onPress }) {
  const { t, language } = useApp();
  const status = statusOf(v);
  const { registered, attended } = countsFor(state, v.id);
  const mine = v.createdBy === currentUser?.id;
  return (
    <Pressable accessibilityRole="button"
      accessibilityLabel={`${v.title}, ${t(status.labelKey)}, ${t('regs_attended_line', { regs: registered, att: attended })}${mine ? `, ${t('you_published_participant')}` : ''}`}
      onPress={onPress}
      style={({ pressed }) => [s.card, pressed && s.pressed]}>
      <View style={s.viharTop}>
        <Text style={s.viharTitle}>{v.title}</Text>
        <View style={[s.statusChip, { backgroundColor: status.bg }]}>
          <Text style={[s.statusChipText, { color: status.fg }]}>{t(status.labelKey)}</Text>
        </View>
      </View>
      <Text style={s.meta}>{formatDate(v.startDate, language)} – {formatDate(v.endDate, language)} · {v.distanceKm} km</Text>
      <Text style={s.body}>{t('regs_attended_line', { regs: registered, att: attended })}</Text>
      {mine && (
        <View style={s.youRow}>
          <Ionicons accessible={false} name="checkmark-circle" size={20} color={COLORS.green} />
          <Text style={s.youText}>{t('you_published_participant')}</Text>
        </View>
      )}
    </Pressable>
  );
}

export function AdminDashboardScreen({ navigate }) {
  const { state, currentUser, t, language } = useApp();
  const today = todayISO();
  const byStart = [...state.vihars].sort((a, b) => String(a.startDate).localeCompare(String(b.startDate)));
  const featured = byStart.find(v => statusKeyOf(v) === 'active') || byStart.find(v => statusKeyOf(v) === 'planned');
  const featuredStatus = featured ? statusOf(featured) : null;
  const featuredCounts = featured ? countsFor(state, featured.id) : null;
  const firstName = String(currentUser?.name || '').trim().split(' ')[0];
  return (
    <Page title={t('dashboard_title')} right={<AdminChip />}>
      <View style={s.heroCard}>
        <Text style={s.heroTitle} accessibilityRole="header">{firstName ? t('namaste_name', { name: firstName }) : t('namaste_plain')}</Text>
        <Text style={s.body}>{t('dash_body')}</Text>
        <PrimaryButton title={t('add_vihar_btn')} icon="add-circle-outline" onPress={() => navigate('add')} />
      </View>

      <View style={s.statsRow}>
        <StatCard value={state.vihars.length} label={t('stat_published_word')} icon="footsteps-outline" />
        <StatCard value={state.registrations.length} label={t('stat_registered_word')} icon="people-outline" />
        <StatCard value={new Set(state.attendance.map(a => a.viharId + ':' + a.userId)).size} label={t('stat_checked_in_word')} icon="checkmark-circle-outline" />
      </View>

      {featured ? (
        <View style={s.card}>
          <View style={s.viharTop}>
            <Text style={s.sectionTitleSmall}>{statusKeyOf(featured) === 'active' ? t('home_active_vihar') : t('home_next_vihar')}</Text>
            <View style={[s.statusChip, { backgroundColor: featuredStatus.bg }]}>
              <Text style={[s.statusChipText, { color: featuredStatus.fg }]}>{t(featuredStatus.labelKey)}</Text>
            </View>
          </View>
          <Text style={s.viharTitle}>{featured.title}</Text>
          <Text style={s.meta}>{formatDate(featured.startDate, language)} – {formatDate(featured.endDate, language)} · {t('route_line', { start: featured.startCity, dest: featured.destination, km: featured.distanceKm })}</Text>
          <Text style={s.body}>{t('regs_attended_line', { regs: featuredCounts.registered, att: featuredCounts.attended })}</Text>
          <PrimaryButton title={t('manage_this_vihar_btn')} icon="construct-outline"
            onPress={() => navigate('manage', { viharId: featured.id })} />
        </View>
      ) : (
        <EmptyState icon="footsteps-outline" title={t('home_empty_title')}
          body={t('dash_empty_body')} />
      )}

      <Text style={s.heading} accessibilityRole="header">{t('quick_actions_title')}</Text>
      <ActionRow icon="add-circle-outline" title={t('add_a_vihar_title')} detail={t('qa_add_detail')}
        onPress={() => navigate('add')} />
      <ActionRow icon="footsteps-outline" title={t('qa_manage_title')} detail={t('qa_manage_detail')}
        onPress={() => navigate('vihars')} />
      <ActionRow icon="people-outline" title={t('tab_people_word')} detail={t('qa_people_detail')}
        onPress={() => navigate('people')} />

      {state.vihars.length > 0 && (
        <>
          <Text style={s.heading} accessibilityRole="header">{t('recently_published_title')}</Text>
          {state.vihars.slice(0, 3).map(v => (
            <ViharManageRow key={v.id} v={v} state={state} currentUser={currentUser}
              onPress={() => navigate('manage', { viharId: v.id })} />
          ))}
        </>
      )}
    </Page>
  );
}

const FILTERS = [
  { key: 'all', labelKey: 'filter_all_word' },
  { key: 'planned', labelKey: 'status_upcoming' },
  { key: 'active', labelKey: 'status_active' },
  { key: 'completed', labelKey: 'filter_done_word' },
];

export function AdminViharsScreen({ navigate }) {
  const { state, currentUser, t } = useApp();
  const { width } = useWindowDimensions();
  const compactFilter = width < 360;
  const [filter, setFilter] = useState('all');
  const shown = filter === 'all' ? state.vihars : state.vihars.filter(v => statusKeyOf(v) === filter);
  return (
    <Page title={t('manage_vihars_title')} right={<AdminChip />}>
      <PrimaryButton title={t('add_vihar_btn')} icon="add-circle-outline" onPress={() => navigate('add')} />
      <View style={s.switch}>
        {FILTERS.map(f => {
          const selected = filter === f.key;
          return (
            <Pressable key={f.key} accessibilityRole="tab" accessibilityState={{ selected }}
              accessibilityLabel={t(f.labelKey)} onPress={() => setFilter(f.key)}
              style={[s.option, selected && s.selected]}>
              <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}
                style={[s.choice, { fontSize: compactFilter ? 13 : 15 }, selected && s.on]}>{t(f.labelKey)}</Text>
            </Pressable>
          );
        })}
      </View>
      <Text style={s.heading} accessibilityRole="header">{t('vihars_count_title', { count: shown.length })}</Text>
      {shown.length === 0 && (
        filter === 'all'
          ? <EmptyState icon="footsteps-outline" title={t('no_vihars_admin_title')} body={t('no_vihars_admin_body')} />
          : <EmptyState icon="footsteps-outline" title={t('no_vihars_filter_title')} body={t('no_vihars_filter_body')} />
      )}
      {shown.map(v => (
        <ViharManageRow key={v.id} v={v} state={state} currentUser={currentUser}
          onPress={() => navigate('manage', { viharId: v.id })} />
      ))}
    </Page>
  );
}

export function AdminPeopleScreen({ navigate }) {
  const { state, currentUser, t, tp } = useApp();
  const [query, setQuery] = useState('');
  const results = state.users.filter(u => [u.name, u.city, u.mobile].join(' ').toLowerCase().includes(query.trim().toLowerCase()));
  return (
    <Page title={t('tab_people_word')} right={<AdminChip />}>
      <Text style={s.body}>{t('people_intro_body')}</Text>
      <Field label={t('find_member_label')} placeholder={t('find_member_placeholder')} value={query} onChangeText={setQuery} />
      <Text style={s.heading} accessibilityRole="header">{t('members_count_title', { count: results.length })}</Text>
      {results.length === 0 && <EmptyState icon="people-outline" title={t('no_members_title')} body={t('no_members_body')} />}
      {results.map(u => {
        const joined = state.registrations.filter(r => r.userId === u.id).length;
        const attended = state.attendance.filter(a => a.userId === u.id).length;
        return (
          <Pressable key={u.id} accessibilityRole="button"
            accessibilityLabel={`${u.name}, ${tp('vihar_joined', joined)}, ${tp('checkins_count', attended)}`}
            onPress={() => navigate('member', { userId: u.id })}
            style={({ pressed }) => [s.card, s.row, pressed && s.pressed]}>
            <Avatar name={u.name} size={48} color={COLORS.primaryDeep} />
            <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
              <Text style={s.rowTitle}>{u.name}{u.id === currentUser?.id ? ` · ${t('you_suffix')}` : ''}</Text>
              <Text style={s.meta}>{[u.city, ROLE_KEYS[u.role] ? t(ROLE_KEYS[u.role]) : u.role].filter(Boolean).join(' · ')}</Text>
              <Text style={s.body}>{joined} {t('joined_word')} · {tp('checkins_count', attended)}</Text>
            </View>
            <Ionicons accessible={false} name="chevron-forward" color={COLORS.primaryDeep} size={26} />
          </Pressable>
        );
      })}
    </Page>
  );
}

function ManageRow({ icon, label, value }) {
  return (
    <View style={s.manageRow}>
      <Ionicons accessible={false} name={icon} size={24} color={COLORS.primaryDeep} style={s.manageIcon} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={s.manageLabel}>{label}</Text>
        <Text style={s.manageValue}>{value}</Text>
      </View>
    </View>
  );
}

export function AdminViharManageScreen({ viharId, navigate, goBack }) {
  const { state, currentUser, userById, sanghById, isRegistered, registerForVihar, markAttendance, t, language } = useApp();
  const v = state.vihars.find((x) => x.id === viharId && x.approvalStatus === 'approved');
  const [feedback, setFeedback] = useState(null);
  if (!v) {
    return (
      <Page title={t('manage_vihar_title')} goBack={goBack}>
        <EmptyState icon="footsteps-outline" title={t('vihar_not_found_title')} body={t('vihar_not_found_admin_body')} />
      </Page>
    );
  }
  const status = statusOf(v);
  const isOrganiser = !!v.createdBy && v.createdBy === currentUser.id;
  const registered = isRegistered(v.id, currentUser.id);
  const ended = statusKeyOf(v) === 'completed';
  const todayAttended = state.attendance.some(a => a.viharId === v.id && a.userId === currentUser.id && a.date === todayISO());
  const roster = state.registrations.filter(r => r.viharId === v.id).map(r => userById(r.userId)).filter(Boolean);
  const totalKm = (v.routeSegments || []).reduce((sum, r) => sum + (Number(r.km) || 0), 0) || v.distanceKm;
  const isErrorMsg = feedback && !feedback.ok;
  async function act(action) {
    setFeedback({ busy: true, ok: true });
    setFeedback(await action(v.id));
  }
  return (
    <Page title={t('manage_vihar_title')} goBack={goBack} right={<AdminChip />}>
      <View style={s.card}>
        <View style={s.viharTop}>
          <Text style={s.viharTitle}>{v.title}</Text>
          <View style={[s.statusChip, { backgroundColor: status.bg }]}>
            <Text style={[s.statusChipText, { color: status.fg }]}>{t(status.labelKey)}</Text>
          </View>
        </View>
        <Text style={s.meta}>{t('route_line', { start: v.startCity, dest: v.destination, km: totalKm })}</Text>
        <ManageRow icon="calendar-outline" label={t('dates_word')} value={t('date_range', { start: formatDate(v.startDate, language), end: formatDate(v.endDate, language) })} />
        <ManageRow icon="people-outline" label={t('organising_sangh_word')} value={sanghById(v.sanghId)?.name || v.sanghId} />
        <ManageRow icon="time-outline" label={t('assembly_schedule_title')} value={v.schedule || t('schedule_tba')} />
      </View>

      <View style={s.card}>
        <Text style={s.heading} accessibilityRole="header">{t('your_participation_title')}</Text>
        {isErrorMsg && <Text accessibilityRole="alert" style={s.error}>{feedback.error}</Text>}
        {ended ? (
          <Text style={s.body}>{t('ended_body')}</Text>
        ) : registered ? (
          <>
            <View style={s.youRow}>
              <Ionicons accessible={false} name="checkmark-circle" size={24} color={COLORS.green} />
              <Text style={s.youText}>
                {isOrganiser
                  ? t('organiser_auto_short')
                  : t('you_registered_body')}
              </Text>
            </View>
            {todayAttended ? (
              <View style={s.youRow}>
                <Ionicons accessible={false} name="calendar-outline" size={24} color={COLORS.green} />
                <Text style={s.youText}>{t('today_verified_body')}</Text>
              </View>
            ) : statusKeyOf(v) !== 'active' ? (
              <Text style={s.meta}>{t('checkin_opens_on', { date: formatDate(v.startDate, language) })}</Text>
            ) : (
              <PrimaryButton title={t('check_in_today_btn')} disabled={feedback?.busy} onPress={() => act(markAttendance)} />
            )}
          </>
        ) : (
          <>
            <Text style={s.body}>{t('not_on_roster_body')}</Text>
            <PrimaryButton title={t('register_participant_btn')} disabled={feedback?.busy} onPress={() => act(registerForVihar)} />
          </>
        )}
      </View>

      <View style={s.card}>
        <Text style={s.heading} accessibilityRole="header">{t('roster_title', { count: roster.length })}</Text>
        {roster.length === 0 ? (
          <Text style={s.body}>{t('no_roster_body')}</Text>
        ) : roster.map(p => {
          const attended = state.attendance.some(a => a.viharId === v.id && a.userId === p.id);
          return (
            <Pressable key={p.id} accessibilityRole="button"
              accessibilityLabel={`${p.name}, ${attended ? t('attended_word') : t('registered_status_word')}`}
              onPress={() => navigate('member', { userId: p.id })}
              style={({ pressed }) => [s.rosterRow, pressed && s.pressed]}>
              <Avatar name={p.name} size={48} color={COLORS.primaryDeep} />
              <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                <Text style={s.rowTitle}>
                  {p.name}{v.createdBy === p.id ? ` · ${t('organiser_word')}` : ''}{p.id === currentUser.id ? ` · ${t('you_suffix')}` : ''}
                </Text>
                {!!p.city && <Text style={s.meta}>{p.city}</Text>}
                <Text style={attended ? s.youText : s.meta}>{attended ? t('attended_word') : t('registered_status_word')}</Text>
              </View>
              <Ionicons accessible={false} name="chevron-forward" size={24} color={COLORS.primaryDeep} />
            </Pressable>
          );
        })}
      </View>

      <View style={s.card}>
        <Text style={s.heading} accessibilityRole="header">{t('route_by_day_title')}</Text>
        {(v.routeSegments || []).length === 0 ? (
          <Text style={s.body}>{t('route_tba_body')}</Text>
        ) : (v.routeSegments || []).map((r, i) => (
          <View key={i} style={s.segment}>
            <View style={s.dayDot}><Text style={s.dayText}>{r.day}</Text></View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={s.rowTitle}>{t('route_from_to', { from: r.from, to: r.to })}</Text>
              <Text style={s.meta}>{t('day_km', { day: r.day, km: r.km })}</Text>
            </View>
          </View>
        ))}
        {!!v.routeNote && <Text style={s.meta}>{v.routeNote}</Text>}
      </View>
    </Page>
  );
}

const ADMIN_LINKS = [
  { key: 'history', icon: 'document-text-outline', labelKey: 'link_history' },
  { key: 'attendance', icon: 'checkmark-circle-outline', labelKey: 'link_attendance' },
  { key: 'top3', icon: 'trophy-outline', labelKey: 'link_top3' },
  { key: 'notifications', icon: 'notifications-outline', labelKey: 'link_notifications' },
  { key: 'saints', icon: 'person-circle-outline', labelKey: 'link_saints' },
  { key: 'sevaks', icon: 'people-outline', labelKey: 'link_sevaks' },
];

export function AdminProfileScreen({ navigate }) {
  const { currentUser, state, logout, t } = useApp();
  const publishedByMe = state.vihars.filter(v => v.createdBy === currentUser?.id).length;
  const joinedByMe = state.registrations.filter(r => r.userId === currentUser?.id).length;
  const checkInsByMe = state.attendance.filter(a => a.userId === currentUser?.id).length;
  const mobile = currentUser?.mobile ? `+91 ${currentUser.mobile}` : '';
  const location = [currentUser?.city, currentUser?.state].filter(Boolean).join(', ');
  return (
    <Page title={t('admin_account_title')} right={<AdminChip />}>
      <View style={s.card}>
        <View style={s.row}>
          <Avatar name={currentUser?.name} size={72} color={COLORS.primaryDeep} />
          <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
            <Text style={s.profileName} accessibilityRole="header">{currentUser?.name}</Text>
            {!!mobile && <Text style={s.meta}>{mobile}</Text>}
            {!!location && <Text style={s.meta}>{location}</Text>}
          </View>
        </View>
        <View style={s.badgeRow}><RoleBadge role={currentUser?.role} /></View>
      </View>

      <View style={s.statsRow}>
        <StatCard value={publishedByMe} label={t('stat_published_word')} icon="footsteps-outline" />
        <StatCard value={joinedByMe} label={t('stat_joined_word')} icon="people-outline" />
        <StatCard value={checkInsByMe} label={t('stat_checkins_word')} icon="checkmark-circle-outline" />
      </View>

      <PrimaryButton title={t('add_vihar_btn')} icon="add-circle-outline" onPress={() => navigate('add')} />

      <Text style={s.heading} accessibilityRole="header">{t('your_admin_activity_title')}</Text>
      <View style={s.listCard}>
        {ADMIN_LINKS.map(({ key, icon, labelKey }, i) => (
          <Pressable key={key} accessibilityRole="button" accessibilityLabel={t(labelKey)}
            onPress={() => navigate(key)}
            style={({ pressed }) => [s.linkRow, i > 0 && s.linkDivider, pressed && s.pressed]}>
            <Ionicons accessible={false} name={icon} size={26} color={COLORS.primaryDeep} />
            <Text style={[s.rowTitle, { flex: 1 }]}>{t(labelKey)}</Text>
            <Ionicons accessible={false} name="chevron-forward" size={24} color={COLORS.muted} />
          </Pressable>
        ))}
      </View>

      <LanguageSwitcher />

      <SecondaryButton title={t('sign_out_btn')} danger
        onPress={() => Alert.alert(t('sign_out_confirm_title'), t('sign_out_confirm_body'), [
          { text: t('cancel'), style: 'cancel' }, { text: t('sign_out_btn'), onPress: logout },
        ])} />
    </Page>
  );
}

const ADMIN_TABS = [
  { key: 'dashboard', labelKey: 'admin_tab_dashboard', icon: 'home-outline', iconActive: 'home' },
  { key: 'vihars', labelKey: 'admin_tab_vihars', icon: 'footsteps-outline', iconActive: 'footsteps' },
  { key: 'add', labelKey: 'admin_tab_add', icon: 'add-circle-outline', iconActive: 'add-circle' },
  { key: 'people', labelKey: 'tab_people_word', icon: 'people-outline', iconActive: 'people' },
  { key: 'me', labelKey: 'admin_word', icon: 'shield-outline', iconActive: 'shield-checkmark' },
];

const ADMIN_STACK = ['manage', 'member', 'attendance', 'notifications', 'saints', 'sevaks', 'history', 'top3'];

export function AdminShell() {
  const { offline, t } = useApp();
  const [tab, setTab] = useState('dashboard');
  const [stack, setStack] = useState([]);
  const { width, fontScale } = useWindowDimensions();
  // Five tabs at 20% each: on narrow phones or large text, shrink icon and
  // label (bounded) instead of wrapping the bar onto a second row.
  const compactTabs = width < 360 || width / fontScale < 320;

  const navigate = (name, params = {}) => {
    if (ADMIN_TABS.some(t => t.key === name)) {
      setTab(name);
      setStack([]);
    } else if (ADMIN_STACK.includes(name)) {
      setStack((st) => [...st, { name, params }]);
    } else {
      setTab('dashboard');
      setStack([]);
    }
  };
  const goBack = () => setStack((st) => st.slice(0, -1));

  useEffect(() => {
    if (!stack.length) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      setStack(st => st.slice(0, -1));
      return true;
    });
    return () => subscription.remove();
  }, [stack.length]);

  const current = stack[stack.length - 1];

  const renderTab = () => {
    switch (tab) {
      case 'vihars': return <AdminViharsScreen navigate={navigate} />;
      case 'add': return (
        <PublishScreen goBack={() => setTab('dashboard')} onPublished={viharId => {
          setTab('vihars');
          setStack([{ name: 'manage', params: { viharId } }]);
        }} />
      );
      case 'people': return <AdminPeopleScreen navigate={navigate} />;
      case 'me': return <AdminProfileScreen navigate={navigate} />;
      default: return <AdminDashboardScreen navigate={navigate} />;
    }
  };

  const renderStack = () => {
    const p = current.params || {};
    switch (current.name) {
      case 'manage': return <AdminViharManageScreen viharId={p.viharId} navigate={navigate} goBack={goBack} />;
      case 'member': return <MemberScreen userId={p.userId} goBack={goBack} navigate={navigate} />;
      case 'attendance': return <AttendanceScreen goBack={goBack} navigate={navigate} />;
      case 'notifications': return <NotificationsScreen goBack={goBack} />;
      case 'saints': return <SaintsScreen goBack={goBack} />;
      case 'sevaks': return <SevaksScreen goBack={goBack} />;
      case 'history': return <HistoryScreen goBack={goBack} />;
      case 'top3': return <Top3Screen />;
      default: return renderTab();
    }
  };

  return (
    <SafeAreaView edges={['left', 'right', 'bottom']} style={{ flex: 1, backgroundColor: COLORS.card }}>
      <View style={{ flex: 1 }}>{current ? renderStack() : renderTab()}</View>
      {offline && <Text accessibilityRole="alert" style={{ color: COLORS.red, padding: 10, fontSize: 16 }}>{t('offline_banner')}</Text>}
      <View style={shellStyles.tabBar}>
        {ADMIN_TABS.map((tabDef) => {
          const active = tab === tabDef.key;
          return (
            <TouchableOpacity key={tabDef.key} accessibilityRole="tab" accessibilityLabel={t(tabDef.labelKey)}
              accessibilityState={{ selected: active }}
              style={[shellStyles.tabItem, active && shellStyles.selected]}
              onPress={() => { setTab(tabDef.key); setStack([]); }} activeOpacity={0.8}>
              <Ionicons name={active ? tabDef.iconActive : tabDef.icon} accessible={false} size={compactTabs ? 24 : 27} color={active ? COLORS.primaryDeep : COLORS.muted} />
              <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}
                style={[shellStyles.tabLabel, { fontSize: compactTabs ? 12 : 14 }, active && { color: COLORS.primaryDeep }]}>{t(tabDef.labelKey)}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </SafeAreaView>
  );
}

const shellStyles = StyleSheet.create({
  tabBar: { flexDirection: 'row', flexWrap: 'wrap', backgroundColor: COLORS.creamLight, borderTopWidth: 1, borderTopColor: COLORS.border },
  tabItem: { width: '20%', minHeight: 74, justifyContent: 'center', alignItems: 'center', paddingVertical: 8, paddingHorizontal: 2, gap: 4, borderTopWidth: 4, borderTopColor: 'transparent' },
  selected: { backgroundColor: COLORS.cream, borderTopColor: COLORS.primaryDeep },
  tabLabel: { fontSize: 14, fontFamily: FONTS.medium, color: COLORS.muted, textAlign: 'center', flexShrink: 1 },
});

const s = StyleSheet.create({
  card: { padding: 18, borderRadius: 12, backgroundColor: COLORS.card, borderWidth: 1, borderColor: COLORS.border, gap: 10 },
  heroCard: { padding: 18, borderRadius: 12, backgroundColor: COLORS.creamLight, borderWidth: 1, borderColor: COLORS.border, gap: 12 },
  heroTitle: { fontFamily: FONTS.display, fontSize: 28, lineHeight: 34, color: COLORS.ink },
  heading: { fontFamily: FONTS.display, fontSize: 23, lineHeight: 29, color: COLORS.ink },
  sectionTitleSmall: { fontFamily: FONTS.bold, fontSize: 16, lineHeight: 22, color: COLORS.primaryDeep },
  title: { fontFamily: FONTS.bold, fontSize: 20, lineHeight: 26, color: COLORS.ink, flexShrink: 1 },
  rowTitle: { fontFamily: FONTS.bold, fontSize: 18, lineHeight: 24, color: COLORS.ink, flexShrink: 1 },
  body: { fontFamily: FONTS.regular, fontSize: 18, lineHeight: 26, color: COLORS.muted },
  meta: { fontFamily: FONTS.regular, fontSize: 16, lineHeight: 22, color: COLORS.muted },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  pressed: { opacity: 0.7 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: COLORS.creamDeep, borderWidth: 1, borderColor: COLORS.border, borderRadius: 999, paddingVertical: 6, paddingHorizontal: 12 },
  chipText: { fontFamily: FONTS.bold, fontSize: 14, lineHeight: 18, color: COLORS.primaryDeep },
  statsRow: { flexDirection: 'row', gap: 8 },
  actionIcon: { width: 48, height: 48, borderRadius: 8, backgroundColor: COLORS.cream, borderWidth: 1, borderColor: COLORS.border, alignItems: 'center', justifyContent: 'center' },
  viharTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  viharTitle: { flex: 1, minWidth: 0, fontFamily: FONTS.display, fontSize: 22, lineHeight: 28, color: COLORS.ink },
  statusChip: { borderRadius: 999, paddingVertical: 5, paddingHorizontal: 12 },
  statusChipText: { fontFamily: FONTS.bold, fontSize: 14, lineHeight: 18 },
  youRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  youText: { flex: 1, minWidth: 0, fontFamily: FONTS.bold, fontSize: 16, lineHeight: 22, color: COLORS.green },
  switch: { flexDirection: 'row', gap: 8 },
  option: { flex: 1, justifyContent: 'center', minHeight: 56, borderRadius: 8, padding: 8, backgroundColor: COLORS.creamDeep, borderWidth: 1, borderColor: COLORS.border },
  selected: { backgroundColor: COLORS.primaryDeep, borderColor: COLORS.primaryDeep },
  choice: { fontFamily: FONTS.bold, textAlign: 'center', fontSize: 15, lineHeight: 20, color: COLORS.ink },
  on: { color: '#FFFFFF' },
  manageRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  manageIcon: { marginTop: 2 },
  manageLabel: { fontFamily: FONTS.regular, fontSize: 15, lineHeight: 20, color: COLORS.muted },
  manageValue: { fontFamily: FONTS.bold, fontSize: 17, lineHeight: 23, color: COLORS.ink },
  rosterRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60, paddingVertical: 6 },
  segment: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  dayDot: { minWidth: 44, minHeight: 44, borderRadius: 999, backgroundColor: COLORS.primaryDeep, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
  dayText: { color: '#FFFFFF', fontFamily: FONTS.bold, fontSize: 17 },
  error: { fontFamily: FONTS.bold, color: COLORS.red, fontSize: 16, lineHeight: 22 },
  profileName: { fontFamily: FONTS.display, fontSize: 26, lineHeight: 32, letterSpacing: -0.3, color: COLORS.ink },
  badgeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  listCard: { backgroundColor: COLORS.card, borderWidth: 1, borderColor: COLORS.border, borderRadius: 12, paddingHorizontal: 18 },
  linkRow: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 56, paddingVertical: 12 },
  linkDivider: { borderTopWidth: 1, borderTopColor: COLORS.border },
});
