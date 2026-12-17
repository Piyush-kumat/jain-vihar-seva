import Text from './AppText';
import React, { useState } from 'react';
import { Keyboard, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, FONTS } from '../theme';
import { useApp } from '../store/AppContext';

export default function TabShell({ tabs, active, select, renderTab, children }) {
  const { t, offline } = useApp();
  const { width } = useWindowDimensions();
  const [visited, setVisited] = useState([active]);
  if (!visited.includes(active)) setVisited([...visited, active]);
  return (
    <SafeAreaView edges={['left','right','bottom']} style={s.root}>
      {visited.map(key => (
        <View key={key} style={key === active && !children ? s.visible : s.hidden}>
          {renderTab(key)}
        </View>
      ))}
      {children && <View style={s.visible}>{children}</View>}
      {offline && <Text accessibilityRole="alert" style={s.offline}>{t('offline_banner')}</Text>}
      <View style={s.bar}>
        {tabs.map(tab => {
          const selected = active === tab.key;
          const color = selected ? COLORS.primaryDeep : COLORS.muted;
          return (
            <Pressable key={tab.key} accessibilityRole="tab" accessibilityState={{ selected }}
              accessibilityLabel={t(tab.labelKey)} onPress={() => { Keyboard.dismiss(); select(tab.key); }}
              style={({ pressed }) => [s.item, selected && s.selected, pressed && s.pressed]}>
              <Ionicons name={selected ? tab.iconActive : tab.icon} accessible={false} size={24} color={color} />
              <Text style={[s.label, { color, fontSize: width / tabs.length < 78 ? 12 : 14 }]}
                numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} maxFontSizeMultiplier={1.4}>{t(tab.labelKey)}</Text>
            </Pressable>
          );
        })}
      </View>
    </SafeAreaView>
  );
}
const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.creamLight },
  visible: { flex: 1 },
  hidden: { display: 'none' },
  offline: { color: COLORS.red, padding: 10, fontSize: 16 },
  bar: { flexDirection: 'row', width: '100%', maxWidth: 720, alignSelf: 'center', borderTopWidth: 1, borderColor: COLORS.border },
  item: { flex: 1, minWidth: 0, minHeight: 68, paddingHorizontal: 2, paddingVertical: 7, gap: 4, alignItems: 'center', justifyContent: 'center', borderTopWidth: 3, borderTopColor: 'transparent' },
  selected: { backgroundColor: COLORS.cream, borderTopColor: COLORS.primaryDeep },
  pressed: { backgroundColor: COLORS.creamDeep },
  label: { fontFamily: FONTS.medium, textAlign: 'center', width: '100%' },
});
