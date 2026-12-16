import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  BackHandler,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { SunsetStripe } from './src/components/ui';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { useFonts } from 'expo-font';
import { Inter_400Regular } from '@expo-google-fonts/inter/400Regular';
import { Inter_500Medium } from '@expo-google-fonts/inter/500Medium';
import { Inter_600SemiBold } from '@expo-google-fonts/inter/600SemiBold';
import { Newsreader_400Regular } from '@expo-google-fonts/newsreader/400Regular';
import { AppProvider, useApp } from './src/store/AppContext';
import { COLORS, FONTS } from './src/theme';
import HomeScreen from './src/screens/HomeScreen';
import { ViharListScreen, ViharDetailScreen, CreateViharScreen } from './src/screens/ViharScreens';
import { DigitalIdScreen, AttendanceScreen, NotificationsScreen, SaintsScreen, SevaksScreen } from './src/screens/SevaScreens';
import { Top3Screen, HistoryScreen, GalleryScreen } from './src/screens/RecognitionScreens';
import { AdminScreen, ProfileScreen } from './src/screens/AdminProfileScreens';
import { publicFeedEnabled } from './src/services/publicFeed';
import PublicFeedScreen from './src/screens/PublicFeedScreen';

const TABS = [
  { key: 'home', label: 'Home', icon: 'home-outline', iconActive: 'home' },
  { key: 'vihars', label: 'Vihar', icon: 'map-outline', iconActive: 'map' },
  { key: 'idcard', label: 'My ID', icon: 'card-outline', iconActive: 'card' },
  { key: 'top3', label: 'Top 3', icon: 'trophy-outline', iconActive: 'trophy' },
  { key: 'profile', label: 'Profile', icon: 'person-outline', iconActive: 'person' },
];

const STACK_SCREENS = ['viharDetail', 'createVihar', 'attendance', 'notifications', 'saints', 'sevaks', 'history', 'gallery', 'admin'];

function MainApp() {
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

  // Android hardware back pops the stack before leaving the app.
  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (stack.length > 0) {
        setStack((s) => s.slice(0, -1));
        return true;
      }
      return false;
    });
    return () => subscription.remove();
  }, [stack.length]);

  const current = stack[stack.length - 1];

  const renderTab = () => {
    switch (tab) {
      case 'vihars': return <ViharListScreen navigate={navigate} />;
      case 'idcard': return <DigitalIdScreen fromTab navigate={navigate} />;
      case 'top3': return <Top3Screen fromTab navigate={navigate} />;
      case 'profile': return <ProfileScreen navigate={navigate} />;
      default: return <HomeScreen navigate={navigate} />;
    }
  };

  const renderStack = () => {
    const p = current.params || {};
    switch (current.name) {
      case 'viharDetail': return <ViharDetailScreen viharId={p.viharId} navigate={navigate} goBack={goBack} />;
      case 'createVihar': return <CreateViharScreen navigate={navigate} goBack={goBack} />;
      case 'attendance': return <AttendanceScreen goBack={goBack} navigate={navigate} />;
      case 'notifications': return <NotificationsScreen goBack={goBack} />;
      case 'saints': return <SaintsScreen goBack={goBack} />;
      case 'sevaks': return <SevaksScreen goBack={goBack} />;
      case 'history': return <HistoryScreen goBack={goBack} navigate={navigate} />;
      case 'gallery': return <GalleryScreen goBack={goBack} />;
      case 'admin': return <AdminScreen goBack={goBack} navigate={navigate} />;
      default: return renderTab();
    }
  };

  return (
    <SafeAreaView style={styles.shell}>
      <View style={styles.content}>{current ? renderStack() : renderTab()}</View>

      {/* Shell navigation - flat white bar, cream active tile, sunset stripe. */}
      <SunsetStripe />
      <View style={styles.tabBar}>
        {TABS.map((t) => {
          const active = !current && tab === t.key;
          return (
            <TouchableOpacity
              key={t.key}
              style={styles.tabItem}
              onPress={() => { setTab(t.key); setStack([]); }}
              activeOpacity={0.8}
              accessibilityRole="tab"
              accessibilityLabel={t.label}
              accessibilityState={{ selected: active }}
              hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}>
              <View style={[styles.tabIconTile, active && styles.tabIconTileActive]}>
                <Ionicons
                  name={active ? t.iconActive : t.icon}
                  size={21}
                  color={active ? COLORS.primary : COLORS.steel}
                />
              </View>
              <Text style={[styles.tabLabel, active && styles.tabLabelActive]} numberOfLines={1}>
                {t.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </SafeAreaView>
  );
}

function BootScreen() {
  return (
    <SafeAreaView style={styles.boot}>
      <StatusBar style="dark" />
      <View style={styles.bootMark}>
        <Text style={styles.bootMarkText}>🪷</Text>
      </View>
      <Text style={styles.bootTitle}>॥ विहार सेवा ॥</Text>
      <Text style={styles.bootSub}>JAIN VIHAR SEVA</Text>
      <ActivityIndicator color={COLORS.primary} style={styles.bootSpinner} />
    </SafeAreaView>
  );
}

export default function App() {
  return <SafeAreaProvider><AppContent /></SafeAreaProvider>;
}

function AppContent() {
  const [fontsLoaded, fontError] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Newsreader_400Regular,
  });

  // Hold the shell until fonts settle; a font failure still boots with the
  // system fallbacks instead of trapping the user on the splash.
  if (!fontsLoaded && !fontError) {
    return <BootScreen />;
  }

  // Live public mode opens directly on the read-only public feed, fully
  // isolated from the demo app below (no demo state, seed data or admin).
  if (publicFeedEnabled) {
    return (
      <>
        <StatusBar style="dark" />
        <SafeAreaView style={styles.shell}>
          <PublicFeedScreen />
        </SafeAreaView>
      </>
    );
  }

  return (
    <AppProvider>
      <StatusBar style="dark" />
      <MainApp />
    </AppProvider>
  );
}

const styles = StyleSheet.create({
  shell: { flex: 1, backgroundColor: COLORS.cream },
  content: { flex: 1 },


  tabBar: {
    flexDirection: 'row',
    backgroundColor: COLORS.card,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    paddingTop: 8,
    paddingBottom: 8,
    paddingHorizontal: 4,
    elevation: 8,
    shadowColor: COLORS.ink,
    shadowOpacity: 0.06,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: -4 },
  },
  tabItem: { flex: 1, alignItems: 'center', paddingVertical: 2 },
  tabIconTile: {
    width: 44,
    height: 28,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabIconTileActive: { backgroundColor: COLORS.creamLight, borderColor: COLORS.creamDeep },
  tabLabel: {
    fontFamily: FONTS.medium,
    fontSize: 10,
    lineHeight: 14,
    letterSpacing: 0.2,
    color: COLORS.steel,
    marginTop: 3,
  },
  tabLabelActive: { fontFamily: FONTS.bold, color: COLORS.primary },

  boot: { flex: 1, backgroundColor: COLORS.cream, alignItems: 'center', justifyContent: 'center', padding: 32 },
  bootMark: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bootMarkText: { fontSize: 30 },
  bootTitle: { fontSize: 22, fontWeight: '600', color: COLORS.ink, marginTop: 18 },
  bootSub: { fontSize: 11, fontWeight: '600', letterSpacing: 2, color: COLORS.steel, marginTop: 6 },
  bootSpinner: { marginTop: 20 },
});
