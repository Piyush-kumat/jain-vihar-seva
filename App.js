import { GestureHandlerRootView } from 'react-native-gesture-handler';
import React, { useCallback, useEffect, useState } from 'react';
import { BackHandler, Linking, StyleSheet, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import { useFonts } from 'expo-font';
import { PlusJakartaSans_700Bold } from '@expo-google-fonts/plus-jakarta-sans/700Bold';
import { Manrope_400Regular } from '@expo-google-fonts/manrope/400Regular';
import { Manrope_500Medium } from '@expo-google-fonts/manrope/500Medium';
import { Manrope_700Bold } from '@expo-google-fonts/manrope/700Bold';
import { Mukta_400Regular } from '@expo-google-fonts/mukta/400Regular';
import { Mukta_700Bold } from '@expo-google-fonts/mukta/700Bold';
import TabShell from './src/components/TabShell';
import { AppProvider, useAppData, useAuth } from './src/store/AppContext';
import { parseViharIdFromUrl } from './src/services/media';
import { COLORS, canAdmin } from './src/theme';
import { AccountScreen } from './src/screens/AccountScreen';
import { AdminShell } from './src/screens/AdminAppScreens';
import HomeScreen from './src/screens/HomeScreen';
import { ViharListScreen, ViharDetailScreen } from './src/screens/ViharScreens';
import { AttendanceScreen, NotificationsScreen, SaintsScreen, SevaksScreen } from './src/screens/SevaScreens';
import { Top3Screen, HistoryScreen } from './src/screens/RecognitionScreens';
import { EditProfileScreen, ProfileScreen } from './src/screens/AdminProfileScreens';

// Hold the native splash screen until fonts and cached/initial session load.
SplashScreen.preventAutoHideAsync().catch(() => {});

const TABS = [
  { key: 'home', labelKey: 'tab_home', icon: 'home-outline', iconActive: 'home' },
  { key: 'vihars', labelKey: 'tab_vihar', icon: 'map-outline', iconActive: 'map' },
  { key: 'people', labelKey: 'tab_people', icon: 'people-outline', iconActive: 'people' },
  { key: 'top3', labelKey: 'tab_top3', icon: 'trophy-outline', iconActive: 'trophy' },
  { key: 'profile', labelKey: 'tab_profile', icon: 'person-outline', iconActive: 'person' },
];

const TAB_KEYS = new Set(TABS.map((t) => t.key));
const STACK_SCREENS = new Set([
  'viharDetail',
  'attendance',
  'notifications',
  'saints',
  'sevaks',
  'history',
  'editProfile',
]);

// Two different apps behind one sign-in: members get Home / Vihar / People /
// Top 3 / Profile below; admins never see those tabs — they get the separate
// admin shell (Dashboard / Vihars / Add / People / Admin) from AdminAppScreens.
const Session = React.memo(function Session({ fontsReady }) {
  const { currentUser, loaded } = useAuth();
  const [pendingViharId, setPendingViharId] = useState(null);
  const ready = fontsReady && loaded;

  const consumePendingVihar = useCallback(() => {
    setPendingViharId(null);
  }, []);

  useEffect(() => {
    let active = true;
    const handleUrl = (url) => {
      if (!active || !url) return;
      const id = parseViharIdFromUrl(url);
      if (id) setPendingViharId(id);
    };
    Linking.getInitialURL()
      .then(handleUrl)
      .catch(() => {});
    const subscription = Linking.addEventListener('url', ({ url }) => handleUrl(url));
    return () => {
      active = false;
      subscription?.remove?.();
    };
  }, []);

  useEffect(() => {
    if (ready) {
      SplashScreen.hideAsync().catch(() => {});
    }
  }, [ready]);

  if (!ready) return <View style={styles.boot} />;
  if (!currentUser) return <AccountScreen hasInviteLink={!!pendingViharId} />;
  return canAdmin(currentUser.role)
    ? (
      <AdminShell
        key={currentUser.id}
        pendingViharId={pendingViharId}
        onConsumePendingVihar={consumePendingVihar}
      />
    )
    : (
      <MainApp
        key={currentUser.id}
        pendingViharId={pendingViharId}
        onConsumePendingVihar={consumePendingVihar}
      />
    );
});

const MainApp = React.memo(function MainApp({ pendingViharId, onConsumePendingVihar }) {
  const { state } = useAppData();
  const [tab, setTab] = useState('home');
  const [stack, setStack] = useState([]); // [{name, params}]
  const [profileSaved, setProfileSaved] = useState(false);

  const hasVihars = Array.isArray(state?.vihars);

  useEffect(() => {
    if (!pendingViharId || !hasVihars) return;
    setProfileSaved(false);
    setTab('vihars');
    setStack([{ name: 'viharDetail', params: { viharId: pendingViharId } }]);
    onConsumePendingVihar?.();
  }, [pendingViharId, hasVihars, onConsumePendingVihar]);

  const navigate = useCallback((name, params = {}) => {
    if (TAB_KEYS.has(name)) {
      if (name !== 'profile') setProfileSaved(false);
      setTab(name);
      setStack([]);
    } else if (STACK_SCREENS.has(name)) {
      setProfileSaved(false);
      setStack((s) => [...s, { name, params }]);
    } else {
      setProfileSaved(false);
      setTab('home');
    }
  }, []);

  const goBack = useCallback(() => {
    setStack((s) => (s.length ? s.slice(0, -1) : s));
  }, []);

  const select = useCallback((key) => {
    if (key !== 'profile') setProfileSaved(false);
    setTab(key);
    setStack([]);
  }, []);

  const onClearNotice = useCallback(() => {
    setProfileSaved(false);
  }, []);

  const onProfileSaved = useCallback(() => {
    setProfileSaved(true);
    setStack((s) => (s.length ? s.slice(0, -1) : s));
  }, []);

  // Android hardware back: pop stack → else return to Home tab → else exit cleanly.
  useEffect(() => {
    if (stack.length === 0 && tab === 'home') return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (stack.length > 0) {
        setStack((s) => s.slice(0, -1));
        return true;
      }
      if (tab !== 'home') {
        setProfileSaved(false);
        setTab('home');
        return true;
      }
      return false;
    });
    return () => subscription.remove();
  }, [stack.length, tab]);

  const current = stack[stack.length - 1];

  const renderTab = useCallback((key) => {
    switch (key) {
      case 'vihars': return <ViharListScreen navigate={navigate} />;
      case 'people': return <SevaksScreen />;
      case 'top3': return <Top3Screen />;
      case 'profile':
        return (
          <ProfileScreen
            navigate={navigate}
            savedNotice={profileSaved}
            onClearNotice={onClearNotice}
          />
        );
      default: return <HomeScreen navigate={navigate} />;
    }
  }, [navigate, profileSaved, onClearNotice]);

  const renderStack = () => {
    const p = current.params || {};
    switch (current.name) {
      case 'viharDetail': return <ViharDetailScreen key={p.viharId} viharId={p.viharId} navigate={navigate} goBack={goBack} />;
      case 'attendance': return <AttendanceScreen goBack={goBack} navigate={navigate} />;
      case 'notifications': return <NotificationsScreen goBack={goBack} />;
      case 'saints': return <SaintsScreen goBack={goBack} />;
      case 'sevaks': return <SevaksScreen goBack={goBack} />;
      case 'history': return <HistoryScreen goBack={goBack} navigate={navigate} />;
      case 'editProfile': return <EditProfileScreen goBack={goBack} onSaved={onProfileSaved} />;
      default: return renderTab(tab);
    }
  };

  return (
    <TabShell tabs={TABS} active={tab} renderTab={renderTab} select={select}>
      {current ? renderStack() : null}
    </TabShell>
  );
});

export default function App() {
  const [loaded, error] = useFonts({
    PlusJakartaSans_700Bold,
    Manrope_400Regular,
    Manrope_500Medium,
    Manrope_700Bold,
    Mukta_400Regular,
    Mukta_700Bold,
  });
  return (
    <GestureHandlerRootView style={styles.root}>
      <SafeAreaProvider>
        <AppProvider>
          <StatusBar style="dark" />
          <Session fontsReady={loaded || !!error} />
        </AppProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  boot: { flex: 1, backgroundColor: COLORS.creamLight },
});
