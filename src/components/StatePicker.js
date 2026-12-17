import React, { useState } from 'react';
import { Keyboard, ScrollView, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Text from './AppText';
import { useApp } from '../store/AppContext';
import { regions } from '../data/regions.mjs';
import { COLORS, FONTS } from '../theme';

export default function StatePicker({ value, onChange, error, disabled, visible, setVisible }) {
  const { t } = useApp();
  const [query, setQuery] = useState('');
  const matches = regions.filter(item => item.toLowerCase().includes(query.trim().toLowerCase()));
  const close = () => { setQuery(''); setVisible(false); };
  return (
    <View style={{ marginBottom: 16 }}>
      <Text style={s.label}>{t('state_label')}</Text>
      <Pressable accessibilityRole="button" disabled={disabled}
        accessibilityLabel={[t('state_label'), value || t('your_state_placeholder'), error].filter(Boolean).join('. ')}
        accessibilityState={{ expanded: visible, disabled }} onPress={() => { Keyboard.dismiss(); if (visible) close(); else setVisible(true); }} style={[s.row, error && { borderColor: COLORS.red }]}>
        <Text style={[s.name, !value && { color: COLORS.muted }]}>{value || t('your_state_placeholder')}</Text>
        <Ionicons name={visible ? 'chevron-up' : 'chevron-down'} color={COLORS.primaryDeep} size={22} />
      </Pressable>
      {!!error && <Text accessibilityRole="alert" style={{ color: COLORS.red }}>{error}</Text>}
      {visible && (
        <View style={s.sheet}>
          <TextInput accessibilityLabel={t('search_state')} placeholder={t('search_state')} placeholderTextColor={COLORS.muted}
            value={query} onChangeText={setQuery} autoCorrect={false} style={s.search} clearButtonMode="while-editing" />
          <ScrollView nestedScrollEnabled keyboardShouldPersistTaps="handled" style={{ maxHeight: 200 }}>
            {matches.length === 0 && <Text style={s.label}>{t('no_region')}</Text>}
            {matches.map(item => (
              <Pressable key={item} accessibilityRole="radio" accessibilityState={{ checked: item === value }}
                onPress={() => { Keyboard.dismiss(); onChange(item); close(); }} style={s.row}>
                <Text style={s.name}>{item}</Text>
                {item === value && <Ionicons name="checkmark" size={22} color={COLORS.primaryDeep} />}
              </Pressable>
            ))}
          </ScrollView>
        </View>
      )}
    </View>
  );
}
const s = StyleSheet.create({
  sheet: { backgroundColor: COLORS.card, paddingHorizontal: 12, paddingBottom: 8, borderWidth: 1, borderRadius: 8, borderColor: COLORS.border, marginTop: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 50, paddingVertical: 10, borderBottomWidth: 1, borderColor: COLORS.border },
  name: { flex: 1, fontFamily: FONTS.medium, fontSize: 17, color: COLORS.ink },
  label: { fontFamily: FONTS.medium, fontSize: 14, lineHeight: 20, color: COLORS.ink },
  search: { marginVertical: 12, backgroundColor: COLORS.card, padding: 14, borderWidth: 1, borderColor: COLORS.border, borderRadius: 8, fontFamily: FONTS.medium, fontSize: 16, color: COLORS.ink },
});
