import React, { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, SafeAreaView } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { AppProvider, useApp } from './src/store/AppContext';
import { COLORS } from './src/theme';
import HomeScreen from './src/screens/HomeScreen';
import { ViharListScreen, ViharDetailScreen, CreateViharScreen } from './src/screens/ViharScreens';
import { DigitalIdScreen, AttendanceScreen, NotificationsScreen, SaintsScreen, SevaksScreen } from './src/screens/SevaScreens';
import { Top3Screen, HistoryScreen, GalleryScreen } from './src/screens/RecognitionScreens';
import { AdminScreen, ProfileScreen } from './src/screens/AdminProfileScreens';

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

  const current = stack[stack.length - 1];
  const activeKey = current ? current.name : tab;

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
    <SafeAreaView style={{ flex: 1, backgroundColor: COLORS.cream }}>
      <View style={{ flex: 1 }}>{current ? renderStack() : renderTab()}</View>
      {/* Bottom navigation */}
      <View style={styles.tabBar}>
        {TABS.map((t) => {
          const active = !current && tab === t.key;
          return (
            <TouchableOpacity
              key={t.key}
              style={styles.tabItem}
              onPress={() => { setTab(t.key); setStack([]); }}
              activeOpacity={0.8}>
              <Ionicons name={active ? t.iconActive : t.icon} size={23} color={active ? COLORS.maroon : COLORS.faint} />
              <Text style={[styles.tabLabel, active && { color: COLORS.maroon }]}>{t.label}</Text>
              {active && <View style={styles.tabDot} />}
            </TouchableOpacity>
          );
        })}
      </View>
    </SafeAreaView>
  );
}

export default function App() {
  return (
    <AppProvider>
      <StatusBar style="light" backgroundColor={COLORS.maroon} />
      <MainApp />
    </AppProvider>
  );
}

const styles = StyleSheet.create({
  tabBar: { flexDirection: 'row', backgroundColor: '#fff', borderTopWidth: 1, borderTopColor: COLORS.border, paddingBottom: 8, paddingTop: 8, elevation: 6 },
  tabItem: { flex: 1, alignItems: 'center', paddingVertical: 2 },
  tabLabel: { fontSize: 11, fontWeight: '700', color: COLORS.faint, marginTop: 3 },
  tabDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: COLORS.saffron, marginTop: 3 },
});
