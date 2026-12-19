import brandLogo from './assets/vihar-hub.png';
import React, { useEffect, useState } from 'react';
import { View, Image, BackHandler } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import TabShell from './src/components/TabShell';
import { AppProvider, useApp } from './src/store/AppContext';
import { useFonts } from 'expo-font';
import { PlusJakartaSans_700Bold } from '@expo-google-fonts/plus-jakarta-sans/700Bold';
import { Manrope_400Regular } from '@expo-google-fonts/manrope/400Regular';
import { Manrope_500Medium } from '@expo-google-fonts/manrope/500Medium';
import { Manrope_700Bold } from '@expo-google-fonts/manrope/700Bold';
import { Mukta_400Regular } from '@expo-google-fonts/mukta/400Regular';
import { Mukta_700Bold } from '@expo-google-fonts/mukta/700Bold';
import { COLORS, canAdmin } from './src/theme';
import { AccountScreen } from './src/screens/AccountScreen';
import { AdminShell } from './src/screens/AdminAppScreens';
import HomeScreen from './src/screens/HomeScreen';
import { ViharListScreen, ViharDetailScreen } from './src/screens/ViharScreens';
import { AttendanceScreen, NotificationsScreen, SaintsScreen, SevaksScreen } from './src/screens/SevaScreens';
import { Top3Screen, HistoryScreen } from './src/screens/RecognitionScreens';
import { EditProfileScreen, ProfileScreen } from './src/screens/AdminProfileScreens';

function LaunchScreen({ onReady }) {
  const [painted, setPainted] = useState(false);
  useEffect(() => {
    const timer = setTimeout(onReady, painted ? 1400 : 4000);
    return () => clearTimeout(timer);
  }, [painted, onReady]);

  return (
    <View style={{ flex: 1, backgroundColor: COLORS.creamLight, alignItems: 'center', justifyContent: 'center' }}>
      <Image onLoad={() => setPainted(true)} onError={onReady} fadeDuration={0} source={brandLogo} accessibilityLabel="Vihar Hub" resizeMode="contain"
        style={{ width: 240, height: 240, maxWidth: '80%' }} />
    </View>
  );
}

const TABS = [
  { key: 'home', labelKey: 'tab_home', icon: 'home-outline', iconActive: 'home' },
  { key: 'vihars', labelKey: 'tab_vihar', icon: 'map-outline', iconActive: 'map' },
  { key: 'top3', labelKey: 'tab_top3', icon: 'trophy-outline', iconActive: 'trophy' },
  { key: 'profile', labelKey: 'tab_profile', icon: 'person-outline', iconActive: 'person' },
];

const STACK_SCREENS = ['viharDetail', 'attendance', 'notifications', 'saints', 'sevaks', 'history', 'editProfile'];

// Two different apps behind one sign-in: members get Home / Vihar / Top 3 /
// Profile below; admins never see those tabs — they get the separate admin
// shell (Dashboard / Vihars / Add / People / Admin) from AdminAppScreens.
function Session({ fontsReady }) {
  const [introDone, setIntroDone] = useState(false);
  const finishIntro = React.useCallback(() => setIntroDone(true), []);
  const { currentUser, loaded } = useApp();
  if (!loaded || !fontsReady || !introDone) return <LaunchScreen onReady={finishIntro} />;
  if (!currentUser) return <AccountScreen />;
  return canAdmin(currentUser.role)
    ? <AdminShell key={currentUser.id} />
    : <MainApp key={currentUser.id} />;
}

function MainApp() {
  const [tab, setTab] = useState('home');
  const [stack, setStack] = useState([]); // [{name, params}]
  const [profileSaved, setProfileSaved] = useState(false);

  const navigate = (name, params = {}) => {
    if (TABS.some(t => t.key === name)) {
      if (name !== 'profile') setProfileSaved(false);
      setTab(name);
      setStack([]);
    } else if (STACK_SCREENS.includes(name)) {
      setProfileSaved(false);
      setStack((s) => [...s, { name, params }]);
    } else {
      setProfileSaved(false);
      setTab('home');
    }
  };
  const goBack = () => setStack((s) => s.slice(0, -1));

  useEffect(() => {
    if (!stack.length) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      setStack(s => s.slice(0, -1));
      return true;
    });
    return () => subscription.remove();
  }, [stack.length]);

  const current = stack[stack.length - 1];

  const renderTab = (key = tab) => {
    switch (key) {
      case 'vihars': return <ViharListScreen navigate={navigate} />;
      case 'top3': return <Top3Screen />;
      case 'profile': return <ProfileScreen navigate={navigate} savedNotice={profileSaved} onClearNotice={() => setProfileSaved(false)} />;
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
      case 'editProfile': return <EditProfileScreen goBack={goBack} onSaved={() => { setProfileSaved(true); goBack(); }} />;
      default: return renderTab();
    }
  };

  return (
    <TabShell tabs={TABS} active={tab} renderTab={renderTab} select={key => { if (key !== 'profile') setProfileSaved(false); setTab(key); setStack([]); }}>
      {current ? renderStack() : null}
    </TabShell>
  );
}

export default function App() {
  const [loaded, error] = useFonts({
    PlusJakartaSans_700Bold, Manrope_400Regular, Manrope_500Medium, Manrope_700Bold, Mukta_400Regular, Mukta_700Bold,
  });
  return (
    <SafeAreaProvider>
      <AppProvider>
        <StatusBar style="dark" />
        <Session fontsReady={loaded || !!error} />
      </AppProvider>
    </SafeAreaProvider>
  );
}
