import React, { useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, BackHandler, useWindowDimensions } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { AppProvider, useApp } from './src/store/AppContext';
import { useFonts } from 'expo-font';
import { Inter_400Regular } from '@expo-google-fonts/inter/400Regular';
import { Inter_500Medium } from '@expo-google-fonts/inter/500Medium';
import { Inter_600SemiBold } from '@expo-google-fonts/inter/600SemiBold';
import { Newsreader_400Regular } from '@expo-google-fonts/newsreader/400Regular';
import { COLORS, FONTS, canAdmin } from './src/theme';
import { AccountScreen } from './src/screens/AccountScreen';
import { AdminShell } from './src/screens/AdminAppScreens';
import HomeScreen from './src/screens/HomeScreen';
import { ViharListScreen, ViharDetailScreen } from './src/screens/ViharScreens';
import { AttendanceScreen, NotificationsScreen, SaintsScreen, SevaksScreen } from './src/screens/SevaScreens';
import { Top3Screen, HistoryScreen } from './src/screens/RecognitionScreens';
import { ProfileScreen } from './src/screens/AdminProfileScreens';

const TABS = [
  { key: 'home', labelKey: 'tab_home', icon: 'home-outline', iconActive: 'home' },
  { key: 'vihars', labelKey: 'tab_vihar', icon: 'map-outline', iconActive: 'map' },
  { key: 'top3', labelKey: 'tab_top3', icon: 'trophy-outline', iconActive: 'trophy' },
  { key: 'profile', labelKey: 'tab_profile', icon: 'person-outline', iconActive: 'person' },
];

const STACK_SCREENS = ['viharDetail', 'attendance', 'notifications', 'saints', 'sevaks', 'history'];

// Two different apps behind one sign-in: members get Home / Vihar / Top 3 /
// Profile below; admins never see those tabs — they get the separate admin
// shell (Dashboard / Vihars / Add / People / Admin) from AdminAppScreens.
function Session() {
  const { currentUser, loaded } = useApp();
  if (!loaded) return <View style={{ flex: 1, backgroundColor: COLORS.cream }} />;
  if (!currentUser) return <AccountScreen />;
  return canAdmin(currentUser.role)
    ? <AdminShell key={currentUser.id} />
    : <MainApp key={currentUser.id} />;
}

function MainApp() {
  const { offline, t } = useApp();
  const [tab, setTab] = useState('home');
  const [stack, setStack] = useState([]); // [{name, params}]

  const navigate = (name, params = {}) => {
    if (TABS.some(t => t.key === name)) {
      setTab(name);
      setStack([]);
    } else if (STACK_SCREENS.includes(name)) {
      setStack((s) => [...s, { name, params }]);
    } else {
      setTab('home');
    }
  };
  const goBack = () => setStack((s) => s.slice(0, -1));

  const { width, fontScale } = useWindowDimensions();
  const wideLabels = width / fontScale < 295;

  useEffect(() => {
    if (!stack.length) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      setStack(s => s.slice(0, -1));
      return true;
    });
    return () => subscription.remove();
  }, [stack.length]);

  const current = stack[stack.length - 1];

  const renderTab = () => {
    switch (tab) {
      case 'vihars': return <ViharListScreen navigate={navigate} />;
      case 'top3': return <Top3Screen />;
      case 'profile': return <ProfileScreen navigate={navigate} />;
      default: return <HomeScreen navigate={navigate} />;
    }
  };

  const renderStack = () => {
    const p = current.params || {};
    switch (current.name) {
      case 'viharDetail': return <ViharDetailScreen viharId={p.viharId} navigate={navigate} goBack={goBack} />;
      case 'attendance': return <AttendanceScreen goBack={goBack} navigate={navigate} />;
      case 'notifications': return <NotificationsScreen goBack={goBack} />;
      case 'saints': return <SaintsScreen goBack={goBack} />;
      case 'sevaks': return <SevaksScreen goBack={goBack} />;
      case 'history': return <HistoryScreen goBack={goBack} navigate={navigate} />;
      default: return renderTab();
    }
  };

  return (
    <SafeAreaView edges={['left', 'right', 'bottom']} style={{ flex: 1, backgroundColor: COLORS.card }}>
      <View style={{ flex: 1 }}>{current ? renderStack() : renderTab()}</View>
      {offline && <Text accessibilityRole="alert" style={{ color: COLORS.red, padding: 10, fontSize: 16 }}>{t('offline_banner')}</Text>}
      <View style={styles.tabBar}>
        {TABS.map((tabDef) => {
          const active = tab === tabDef.key;
          return (
            <TouchableOpacity
              key={tabDef.key}
              accessibilityRole="tab"
              accessibilityLabel={t(tabDef.labelKey)}
              accessibilityState={{ selected: active }}
              style={[styles.tabItem, wideLabels && styles.wideTab, active && styles.selected]}
              onPress={() => { setTab(tabDef.key); setStack([]); }}
              activeOpacity={0.8}>
              <Ionicons name={active ? tabDef.iconActive : tabDef.icon} accessible={false} size={27} color={active ? COLORS.primaryDeep : COLORS.muted} />
              <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} style={[styles.tabLabel, active && { color: COLORS.primaryDeep }]}>{t(tabDef.labelKey)}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </SafeAreaView>
  );
}

export default function App() {
  const [loaded, error] = useFonts({
    Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Newsreader_400Regular,
  });
  if (!loaded && !error) return <View style={{ flex: 1, backgroundColor: COLORS.cream }} />;
  return (
    <SafeAreaProvider>
      <AppProvider>
        <StatusBar style="dark" />
        <Session />
      </AppProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  tabBar: { flexDirection: 'row', flexWrap: 'wrap', backgroundColor: COLORS.card, borderTopWidth: 1, borderTopColor: COLORS.border },
  tabItem: { width: '25%', minHeight: 74, justifyContent: 'center', alignItems: 'center', paddingVertical: 8, gap: 4, borderTopWidth: 4, borderTopColor: 'transparent' },
  wideTab: { width: '50%', minHeight: 56, flexDirection: 'row', paddingHorizontal: 4 },
  selected: { backgroundColor: COLORS.creamLight, borderTopColor: COLORS.primaryDeep },
  tabLabel: { fontSize: 15, fontFamily: FONTS.medium, color: COLORS.muted, textAlign: 'center', flexShrink: 1 },
});
