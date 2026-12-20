import React, { useCallback, useMemo, useState } from 'react';
import {
  FlatList,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { SlideInDown, useReducedMotion } from 'react-native-reanimated';
import Ionicons from '@expo/vector-icons/Ionicons';
import Text from './AppText';
import { useI18n } from '../store/AppContext';
import { regions } from '../data/regions.mjs';
import { COLORS, FONTS } from '../theme';
import { AnimatedPressable, EASE_SHEET, hapticSelection } from './motion';

const SHEET_ENTER = SlideInDown.duration(260).easing(EASE_SHEET);
const CLOSE_HIT_SLOP = { top: 8, bottom: 8, left: 8, right: 8 };
const keyExtractor = (item) => item;

const StateOptionRow = React.memo(function StateOptionRow({ item, selected, disabled, onPick }) {
  const handlePress = useCallback(() => {
    hapticSelection();
    onPick(item);
  }, [item, onPick]);

  return (
    <Pressable
      disabled={disabled}
      accessibilityRole="radio"
      accessibilityState={{ checked: selected, disabled }}
      onPress={handlePress}
      style={({ pressed }) => [
        s.optionRow,
        selected && s.optionRowSelected,
        pressed && s.optionRowPressed,
      ]}>
      <Text style={[s.optionName, selected && s.optionNameSelected]}>{item}</Text>
      {selected && <Ionicons name="checkmark" size={22} color={COLORS.primaryDeep} />}
    </Pressable>
  );
});

const StatePicker = React.memo(function StatePicker({
  value,
  onChange,
  label,
  placeholder,
  error,
  disabled = false,
  visible,
  setVisible,
  boxed = false,
}) {
  const { t } = useI18n();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const [internalOpen, setInternalOpen] = useState(false);
  const [query, setQuery] = useState('');

  const isOpen = visible !== undefined ? !!visible : internalOpen;
  const updateOpen = setVisible || setInternalOpen;

  const labelText = label || t('state_label');
  const placeholderText = placeholder || t('your_state_placeholder');

  const close = useCallback(() => {
    setQuery('');
    updateOpen(false);
  }, [updateOpen]);

  const toggle = useCallback(() => {
    Keyboard.dismiss();
    if (isOpen) {
      close();
    } else {
      updateOpen(true);
    }
  }, [isOpen, close, updateOpen]);

  const handlePick = useCallback((item) => {
    Keyboard.dismiss();
    onChange(item);
    close();
  }, [onChange, close]);

  const matches = useMemo(() => {
    if (!isOpen) return [];
    const q = query.trim().toLowerCase();
    if (!q) return regions;
    return regions.filter((item) => item.toLowerCase().includes(q));
  }, [isOpen, query]);

  const renderItem = useCallback(
    ({ item }) => (
      <StateOptionRow
        item={item}
        selected={item === value}
        disabled={disabled}
        onPick={handlePick}
      />
    ),
    [value, disabled, handlePick],
  );

  const emptyComponent = useMemo(
    () => <Text style={s.emptyText}>{t('no_region')}</Text>,
    [t],
  );

  return (
    <View style={boxed ? undefined : s.wrap}>
      <Text style={boxed ? s.boxedLabel : s.label}>{labelText}</Text>
      <AnimatedPressable
        pressScale={0.985}
        haptic="light"
        accessibilityRole="button"
        disabled={disabled}
        accessibilityLabel={[labelText, value || placeholderText, error].filter(Boolean).join('. ')}
        accessibilityState={{ expanded: isOpen, disabled }}
        onPress={toggle}
        style={[
          boxed ? s.boxedRow : s.row,
          boxed && isOpen && s.boxedRowFocused,
          error && s.errorBorder,
        ]}>
        <Text style={[boxed ? s.boxedName : s.name, !value && s.placeholderText]}>
          {value || placeholderText}
        </Text>
        <Ionicons name={isOpen ? 'chevron-up' : 'chevron-down'} color={COLORS.primaryDeep} size={22} />
      </AnimatedPressable>
      {!!error && (
        <Text accessibilityRole="alert" style={boxed ? s.boxedError : s.errorText}>
          {error}
        </Text>
      )}

      <Modal
        visible={isOpen}
        transparent
        statusBarTranslucent
        animationType={reduced ? 'none' : 'fade'}
        onRequestClose={close}>
        <View style={s.backdrop}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('close')}
            onPress={close}
            style={StyleSheet.absoluteFill}
          />
          <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
            style={s.sheetAnchor}
            pointerEvents="box-none">
            <Animated.View
              entering={reduced ? undefined : SHEET_ENTER}
              style={[s.sheet, { paddingBottom: Math.max(18, insets.bottom + 10) }]}>
              <View style={s.handle} accessible={false} />
              <View style={s.sheetHead}>
                <Text style={s.sheetTitle} accessibilityRole="header">
                  {labelText}
                </Text>
                <AnimatedPressable
                  pressScale={0.94}
                  haptic="light"
                  hitSlop={CLOSE_HIT_SLOP}
                  accessibilityRole="button"
                  accessibilityLabel={t('close')}
                  onPress={close}
                  style={s.closeBtn}>
                  <Ionicons name="close" size={26} color={COLORS.ink} />
                </AnimatedPressable>
              </View>

              <View style={s.searchWrap}>
                <Ionicons name="search-outline" size={20} color={COLORS.muted} accessible={false} />
                <TextInput
                  accessibilityLabel={t('search_state')}
                  placeholder={t('search_state')}
                  placeholderTextColor={COLORS.muted}
                  value={query}
                  onChangeText={setQuery}
                  editable={!disabled}
                  autoCorrect={false}
                  returnKeyType="search"
                  style={s.searchInput}
                />
                {query.length > 0 && (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t('close')}
                    hitSlop={CLOSE_HIT_SLOP}
                    onPress={() => setQuery('')}
                    style={s.clearBtn}>
                    <Ionicons name="close-circle" size={20} color={COLORS.muted} />
                  </Pressable>
                )}
              </View>

              <FlatList
                data={matches}
                keyExtractor={keyExtractor}
                renderItem={renderItem}
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator
                ListEmptyComponent={emptyComponent}
                initialNumToRender={18}
                maxToRenderPerBatch={18}
                windowSize={7}
                style={s.list}
                contentContainerStyle={s.listContent}
              />
            </Animated.View>
          </KeyboardAvoidingView>
        </View>
      </Modal>
    </View>
  );
});

export default StatePicker;

const s = StyleSheet.create({
  wrap: { marginBottom: 16 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 54,
    paddingVertical: 10,
    borderBottomWidth: 2,
    borderColor: COLORS.border,
  },
  boxedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 56,
    paddingHorizontal: 16,
    paddingVertical: 14,
    backgroundColor: COLORS.card,
    borderWidth: 1.5,
    borderColor: '#c7c7c7',
    borderRadius: 8,
  },
  boxedRowFocused: { borderWidth: 2, borderColor: COLORS.primaryDeep },
  errorBorder: { borderColor: COLORS.red },
  name: { flex: 1, fontFamily: FONTS.medium, fontSize: 19, lineHeight: 26, color: COLORS.ink },
  boxedName: { flex: 1, fontFamily: FONTS.regular, fontSize: 18, lineHeight: 24, color: COLORS.ink },
  placeholderText: { color: COLORS.muted },
  label: { fontFamily: FONTS.medium, fontSize: 14, lineHeight: 20, color: COLORS.ink },
  boxedLabel: { fontFamily: FONTS.bold, fontSize: 18, lineHeight: 24, color: COLORS.ink, marginBottom: 8 },
  errorText: { fontFamily: FONTS.regular, fontSize: 13, lineHeight: 18, color: COLORS.red, marginTop: 6 },
  boxedError: { fontFamily: FONTS.regular, fontSize: 14, lineHeight: 20, color: COLORS.red, marginTop: 6 },

  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(24,18,12,0.52)',
    justifyContent: 'flex-end',
  },
  sheetAnchor: {
    width: '100%',
    maxWidth: 720,
    alignSelf: 'center',
    maxHeight: '82%',
  },
  sheet: {
    backgroundColor: COLORS.creamLight,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingHorizontal: 18,
    paddingTop: 10,
    maxHeight: '100%',
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: COLORS.border,
    alignSelf: 'center',
    marginBottom: 10,
  },
  sheetHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    marginBottom: 12,
  },
  sheetTitle: {
    flex: 1,
    fontFamily: FONTS.display,
    fontSize: 22,
    lineHeight: 28,
    color: COLORS.ink,
  },
  closeBtn: {
    minWidth: 44,
    minHeight: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.card,
    borderWidth: 1.5,
    borderColor: COLORS.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    marginBottom: 10,
    minHeight: 50,
  },
  searchInput: {
    flex: 1,
    paddingVertical: 12,
    fontFamily: FONTS.medium,
    fontSize: 16,
    color: COLORS.ink,
  },
  clearBtn: {
    padding: 4,
  },
  list: {
    maxHeight: 360,
  },
  listContent: {
    paddingBottom: 8,
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 52,
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 8,
  },
  optionRowSelected: {
    backgroundColor: COLORS.cream,
  },
  optionRowPressed: {
    backgroundColor: COLORS.creamDeep,
  },
  optionName: {
    flex: 1,
    fontFamily: FONTS.medium,
    fontSize: 17,
    lineHeight: 23,
    color: COLORS.ink,
  },
  optionNameSelected: {
    fontFamily: FONTS.bold,
    color: COLORS.primaryDeep,
  },
  emptyText: {
    fontFamily: FONTS.medium,
    fontSize: 16,
    lineHeight: 22,
    color: COLORS.muted,
    textAlign: 'center',
    paddingVertical: 24,
  },
});
