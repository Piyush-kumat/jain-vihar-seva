import Text from './AppText';
import React, { useCallback, useEffect, useState } from 'react';
import { Keyboard, StyleSheet, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { COLORS, FONTS } from '../theme';
import { useI18n, useNetwork } from '../store/AppContext';
import { AnimatedPressable, NoticeBanner } from './motion';

// Freeze hidden tab subtrees so parent updates (stack pushes, tab switches)
// never re-render inactive tabs.
const FrozenTab = React.memo(
  function FrozenTab({ active, children }) {
    return <View style={[s.tabPane, !active && s.hidden]}>{children}</View>;
  },
  (prev, next) => !prev.active && !next.active,
);

const OfflineBanner = React.memo(function OfflineBanner() {
  const { offline } = useNetwork();
  const { t } = useI18n();
  if (!offline) return null;
  return (
    <NoticeBanner
      tone="offline"
      icon="cloud-offline-outline"
      text={t('offline_banner')}
      accessibilityRole="alert"
      style={s.offlineBanner}
    />
  );
});

const TabBarItem = React.memo(function TabBarItem({ tab, selected, compact, label, onSelect }) {
  const color = selected ? COLORS.primaryDeep : COLORS.muted;
  const handlePress = useCallback(() => {
    Keyboard.dismiss();
    onSelect(tab.key);
  }, [onSelect, tab.key]);

  return (
    <AnimatedPressable
      pressScale={0.96}
      haptic="selection"
      accessibilityRole="tab"
      accessibilityState={{ selected }}
      accessibilityLabel={label}
      onPress={handlePress}
      style={[s.item, selected && s.selected]}>
      <Ionicons
        name={selected ? tab.iconActive : tab.icon}
        accessible={false}
        size={24}
        color={color}
      />
      <Text
        style={[s.label, { color, fontSize: compact ? 12 : 14 }]}
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.75}
        maxFontSizeMultiplier={1.4}>
        {label}
      </Text>
    </AnimatedPressable>
  );
});

const TabShell = React.memo(function TabShell({ tabs, active, select, renderTab, children }) {
  const { t } = useI18n();
  const { width } = useWindowDimensions();
  const [visited, setVisited] = useState(() => [active]);

  useEffect(() => {
    setVisited((prev) => (prev.includes(active) ? prev : [...prev, active]));
  }, [active]);

  // Include `active` synchronously so first visit never flashes an empty frame,
  // while keeping state mutation strictly inside useEffect.
  const renderedKeys = visited.includes(active) ? visited : [...visited, active];
  const compact = width / tabs.length < 78;

  return (
    <SafeAreaView edges={['left', 'right', 'bottom']} style={s.root}>
      {renderedKeys.map((key) => {
        const isVisible = key === active && !children;
        return (
          <FrozenTab key={key} active={isVisible}>
            {renderTab(key)}
          </FrozenTab>
        );
      })}
      {children ? <View style={s.tabPane}>{children}</View> : null}
      <OfflineBanner />
      <View style={s.bar}>
        {tabs.map((tab) => (
          <TabBarItem
            key={tab.key}
            tab={tab}
            selected={active === tab.key}
            compact={compact}
            label={t(tab.labelKey)}
            onSelect={select}
          />
        ))}
      </View>
    </SafeAreaView>
  );
});

export default TabShell;

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.creamLight },
  tabPane: { flex: 1 },
  hidden: { display: 'none' },
  offlineBanner: {
    borderRadius: 0,
    borderLeftWidth: 0,
    borderRightWidth: 0,
    borderBottomWidth: 0,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  bar: {
    flexDirection: 'row',
    width: '100%',
    maxWidth: 720,
    alignSelf: 'center',
    borderTopWidth: 1,
    borderColor: COLORS.border,
  },
  item: {
    flex: 1,
    minWidth: 0,
    minHeight: 68,
    paddingHorizontal: 2,
    paddingVertical: 7,
    gap: 4,
    alignItems: 'center',
    justifyContent: 'center',
    borderTopWidth: 3,
    borderTopColor: 'transparent',
  },
  selected: { backgroundColor: COLORS.cream, borderTopColor: COLORS.primaryDeep },
  label: { fontFamily: FONTS.medium, textAlign: 'center', width: '100%' },
});
