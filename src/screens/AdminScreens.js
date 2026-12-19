import Text from '../components/AppText';
import { GoogleMapsButton, PlaceField, RoutePreview } from '../components/WalkingMap';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { BackHandler, Keyboard, Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { Ionicons } from '@expo/vector-icons';
import { Page } from '../components/Accessible';
import { Avatar, EmptyState, Field, PrimaryButton, RoleBadge, SecondaryButton, StatCard, StatusBadge } from '../components/ui';
import { useApp } from '../store/AppContext';
import { COLORS, FONTS, formatDate, todayISO } from '../theme';

// Admin-only screens used inside the admin shell (AdminAppScreens.js):
// the member profile an admin opens, and the Add Vihar publish flow.
// Publishing makes the admin the Vihar's first participant.
// Mistral tokens (DESIGN.md): cream page, white 12px panels, 8px controls,
// Plus Jakarta Sans display over Manrope body. No bottom stripe, no Alerts button.

function Section({ step, title, children }) {
  return (
    <View style={s.card}>
      <View style={s.sectionHead}>
        <View style={s.stepDot} accessible={false}>
          <Text style={s.stepText}>{step}</Text>
        </View>
        <Text style={s.heading} accessibilityRole="header">{title}</Text>
      </View>
      {children}
    </View>
  );
}

function ReviewRow({ icon, label, value }) {
  return (
    <View style={s.reviewRow}>
      <Ionicons accessible={false} name={icon} size={24} color={COLORS.primaryDeep} style={s.reviewIcon} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={s.reviewLabel}>{label}</Text>
        <Text style={s.reviewValue}>{value}</Text>
      </View>
    </View>
  );
}

function SaintSectionCard({
  icon,
  title,
  nameLabel,
  namePlaceholder,
  nameValue,
  onNameChange,
  saints,
  quickPickHint,
  onQuickPick,
  countLabel,
  countValue,
  onCountChange,
  onStepCount,
  decreaseLabel,
  increaseLabel,
  decDisabled,
  incDisabled,
}) {
  return (
    <View style={s.saintPanel}>
      <View style={s.saintPanelHead}>
        <View style={s.saintPanelIcon} accessible={false}>
          <Ionicons name={icon} size={20} color={COLORS.primaryDeep} />
        </View>
        <Text style={s.saintPanelTitle} accessibilityRole="header">{title}</Text>
      </View>
      <Field
        label={nameLabel}
        placeholder={namePlaceholder}
        maxLength={150}
        value={nameValue}
        onChangeText={onNameChange}
      />
      {saints.length > 0 && (
        <View style={s.quickPickWrap}>
          <Text style={s.quickPickHint}>{quickPickHint}</Text>
          <View style={s.quickPickRow}>
            {saints.map(st => {
              const picked = nameValue.trim() === String(st.name).trim();
              return (
                <Pressable
                  key={st.id || st.name}
                  accessibilityRole="button"
                  accessibilityState={{ selected: picked }}
                  accessibilityLabel={st.name}
                  onPress={() => onQuickPick(st.name)}
                  style={({ pressed }) => [s.quickChip, picked && s.quickChipActive, pressed && s.pressed]}
                >
                  <Text style={[s.quickChipText, picked && s.quickChipTextActive]}>{st.name}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      )}
      <View style={s.stepperWrap}>
        <Text style={s.dateLabel}>{countLabel}</Text>
        <View style={s.stepperRow}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={decreaseLabel}
            accessibilityState={{ disabled: decDisabled }}
            disabled={decDisabled}
            onPress={() => onStepCount(-1)}
            style={({ pressed }) => [s.stepperBtn, decDisabled && s.stepperBtnDisabled, pressed && !decDisabled && s.pressed]}
          >
            <Ionicons accessible={false} name="remove" size={24} color={decDisabled ? COLORS.muted : COLORS.primaryDeep} />
          </Pressable>
          <TextInput
            value={countValue}
            onChangeText={onCountChange}
            keyboardType="number-pad"
            maxLength={3}
            textAlign="center"
            allowFontScaling
            placeholder="0"
            placeholderTextColor="#6b6b6b"
            accessibilityLabel={countLabel}
            style={s.stepperInput}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={increaseLabel}
            accessibilityState={{ disabled: incDisabled }}
            disabled={incDisabled}
            onPress={() => onStepCount(1)}
            style={({ pressed }) => [s.stepperBtn, incDisabled && s.stepperBtnDisabled, pressed && !incDisabled && s.pressed]}
          >
            <Ionicons accessible={false} name="add" size={24} color={incDisabled ? COLORS.muted : COLORS.primaryDeep} />
          </Pressable>
        </View>
      </View>
    </View>
  );
}

export function MemberScreen({ userId, goBack, navigate }) {
  const { state, userById, t, language } = useApp();
  const member = userById(userId);
  if (!member) {
    return (
      <Page title={t('member_profile_title')} goBack={goBack}>
        <EmptyState icon="person-outline" title={t('member_not_found_title')} body={t('member_not_found_body')} />
      </Page>
    );
  }
  const joined = state.registrations.filter(r => r.userId === userId);
  const records = state.attendance.filter(a => a.userId === userId);
  return (
    <Page title={t('member_profile_title')} goBack={goBack}>
      <View style={s.card}>
        <View style={s.memberHead}>
          <Avatar name={member.name} size={64} color={COLORS.primaryDeep} />
          <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
            <Text style={s.heading} accessibilityRole="header">{member.name}</Text>
            <Text style={s.body}>{[member.city, member.state].filter(Boolean).join(', ')}</Text>
            {!!member.mobile && <Text selectable style={s.body}>+91 {member.mobile}</Text>}
          </View>
        </View>
        <View style={s.badgeRow}>
          <RoleBadge role={member.role} />
          <StatusBadge status={member.status} />
        </View>
        <Text style={s.meta}>
          {[member.joinedAt ? t('joined_on', { date: formatDate(member.joinedAt, language) }) : null,
            member.lastSignIn ? t('last_signin_on', { date: formatDate(member.lastSignIn, language) }) : t('no_signin_word')]
            .filter(Boolean).join(' · ')}
        </Text>
      </View>

      <View style={s.statsRow}>
        <StatCard value={joined.length} label={t('vihars_joined_word')} icon="footsteps-outline" />
        <StatCard value={records.length} label={t('stat_checkins_word')} icon="checkmark-circle-outline" />
      </View>

      <Text style={s.heading} accessibilityRole="header">{t('member_vihars_joined_title', { count: joined.length })}</Text>
      {!joined.length && (
        <EmptyState icon="footsteps-outline" title={t('no_registrations_title')}
          body={t('no_registrations_body')} />
      )}
      {joined.map(r => {
        const v = state.vihars.find(v => v.id === r.viharId);
        const dates = records.filter(a => a.viharId === r.viharId).map(a => formatDate(a.date, language));
        return v && (
          <Pressable key={r.id} accessibilityRole="button"
            accessibilityLabel={`${v.title}. ${t('registered_on', { date: formatDate(r.createdAt, language) })}. ${dates.length ? t('checked_in_on', { dates: dates.join(', ') }) : t('not_checked_in_words')}`}
            onPress={() => navigate('manage', { viharId: v.id })}
            style={({ pressed }) => [s.card, s.row, pressed && s.pressed]}>
            <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
              <Text style={s.title}>{v.title}</Text>
              <Text style={s.meta}>{t('registered_on', { date: formatDate(r.createdAt, language) })}{v.createdBy === userId ? ` · ${t('published_by_member_word')}` : ''}</Text>
              <Text style={s.body}>{dates.length ? t('checked_in_on', { dates: dates.join(', ') }) : t('not_checked_in_words')}</Text>
            </View>
            <Ionicons accessible={false} name="chevron-forward" color={COLORS.primaryDeep} size={26} />
          </Pressable>
        );
      })}
    </Page>
  );
}

const validDate = (d) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) &&
  Number.isFinite(Date.parse(d)) && new Date(d).toISOString().slice(0, 10) === d;

// Picker bridges: the form and server speak YYYY-MM-DD (local calendar day),
// the native picker speaks Date. Build both from local components so the
// chosen day never shifts across a timezone boundary.
const dateValue = (iso) => (validDate(iso) ? new Date(iso + 'T00:00:00') : new Date());
const isoOf = (d) => {
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

function DateField({ label, value, onPress }) {
  const { t, language } = useApp();
  const picked = validDate(value);
  return (
    <View style={s.dateWrap}>
      <Text style={s.dateLabel}>{label}</Text>
      <Pressable accessibilityRole="button" accessibilityState={{ selected: picked }}
        accessibilityLabel={`${label}: ${picked ? formatDate(value, language) : t('select_date_word')}`}
        accessibilityHint={t('opens_date_picker_hint')}
        onPress={onPress}
        style={({ pressed }) => [s.dateButton, pressed && s.pressed]}>
        <Ionicons accessible={false} name="calendar-outline" size={24} color={COLORS.primaryDeep} />
        <Text style={s.dateButtonText}>{picked ? formatDate(value, language) : t('select_date_word')}</Text>
        <Ionicons accessible={false} name="chevron-down" size={22} color={COLORS.muted} />
      </Pressable>
    </View>
  );
}

const START_SLOTS = [
  { key: 'morning', labelKey: 'slot_morning', icon: 'sunny-outline' },
  { key: 'afternoon', labelKey: 'slot_afternoon', icon: 'partly-sunny-outline' },
  { key: 'evening', labelKey: 'slot_evening', icon: 'moon-outline' },
];
const START_SLOT_MAP = Object.fromEntries(START_SLOTS.map(item => [item.key, item]));

function StartSlotDropdown({ value, open, setOpen, onSelect }) {
  const { t } = useApp();
  const selected = START_SLOT_MAP[value] || null;
  return (
    <View style={s.dropdownWrap}>
      <Text style={s.dateLabel}>{t('start_slot_label')}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${t('start_slot_label')}: ${selected ? t(selected.labelKey) : t('start_slot_placeholder')}`}
        accessibilityState={{ expanded: open, selected: !!selected }}
        onPress={() => { Keyboard.dismiss(); setOpen(!open); }}
        style={({ pressed }) => [s.dateButton, open && s.dropdownTriggerOpen, pressed && s.pressed]}
      >
        <Ionicons accessible={false} name={selected ? selected.icon : 'time-outline'} size={24} color={COLORS.primaryDeep} />
        <Text style={[s.dateButtonText, !selected && s.dropdownPlaceholder]}>
          {selected ? t(selected.labelKey) : t('start_slot_placeholder')}
        </Text>
        <Ionicons accessible={false} name={open ? 'chevron-up' : 'chevron-down'} size={22} color={COLORS.muted} />
      </Pressable>
      {open && (
        <View style={s.dropdownList} accessibilityRole="radiogroup" accessibilityLabel={t('start_slot_label')}>
          {START_SLOTS.map((item, idx) => {
            const active = item.key === value;
            return (
              <Pressable
                key={item.key}
                accessibilityRole="radio"
                accessibilityState={{ checked: active }}
                accessibilityLabel={t(item.labelKey)}
                onPress={() => { Keyboard.dismiss(); onSelect(item.key); setOpen(false); }}
                style={({ pressed }) => [
                  s.dropdownItem,
                  idx > 0 && s.dropdownItemSep,
                  active && s.dropdownItemActive,
                  pressed && s.pressed,
                ]}
              >
                <Ionicons accessible={false} name={item.icon} size={22} color={active ? COLORS.primaryDeep : COLORS.muted} />
                <Text style={[s.dropdownItemText, active && s.dropdownItemTextActive]}>{t(item.labelKey)}</Text>
                {active && <Ionicons accessible={false} name="checkmark" size={22} color={COLORS.primaryDeep} />}
              </Pressable>
            );
          })}
        </View>
      )}
    </View>
  );
}

let nextRowId = 1;
const makeRow = (fields = {}) => ({
  id: nextRowId++,
  to: '',
  km: '',
  point: null,
  origin: undefined,
  failed: false,
  manual: false,
  editingKm: false,
  estimated: false,
  preserveKm: false,
  autoKm: '',
  autoEstimated: false,
  calcVersion: 0,
  ...fields,
});

const validPoint = p => Array.isArray(p) && p.length === 2 &&
  p.every(Number.isFinite) && Math.abs(p[0]) <= 90 && Math.abs(p[1]) <= 180;

const normalizePoint = p => (validPoint(p)
  ? [Number(p[0].toFixed(6)), Number(p[1].toFixed(6))]
  : null);

const samePoint = (a, b) => {
  if (!validPoint(a) && !validPoint(b)) return true;
  if (!validPoint(a) || !validPoint(b)) return false;
  return a[0].toFixed(6) === b[0].toFixed(6) && a[1].toFixed(6) === b[1].toFixed(6);
};

const samePins = (a, b) => {
  if (!a && !b) return true;
  if (!a || !b) return false;
  return samePoint(a[0], b[0]) && samePoint(a[1], b[1]);
};

const originFor = (rows, startPt, index) => {
  if (index === 0) return validPoint(startPt) ? startPt : null;
  const explicit = rows[index]?.origin;
  if (validPoint(explicit)) return explicit;
  const prev = rows[index - 1]?.point;
  return validPoint(prev) ? prev : null;
};

const pinsForRow = (rows, startPt, index) => {
  const origin = originFor(rows, startPt, index);
  const dest = rows[index]?.point;
  return origin && validPoint(dest) ? [origin, dest] : undefined;
};

function reconcileRow(row, oldPins, newPins, extra = {}) {
  if (samePins(oldPins, newPins)) {
    // Same valid pin pair re-selected: keep existing km so we never deadlock
    // on "Calculating distance…". If a previous attempt failed without km, retry.
    if (newPins && row.failed && !(Number(row.km) > 0)) {
      return { ...row, ...extra, failed: false, calcVersion: (row.calcVersion || 0) + 1 };
    }
    return { ...row, ...extra };
  }
  return {
    ...row,
    ...extra,
    km: '',
    manual: false,
    editingKm: false,
    preserveKm: false,
    failed: false,
    estimated: false,
    autoKm: '',
    autoEstimated: false,
  };
}

export function PublishScreen({ active, goBack, onPublished, initial }) {
  const { state, createVihar, editVihar, t, tp, language } = useApp();
  const sanghs = state?.sanghs || [];
  const approvedSaints = (state?.saints || []).filter(st => (!st.status || st.status === 'approved') && String(st.name || '').trim());
  const isSadhviProfile = st => /sadhvi|साध्वी/i.test(String(st.name || ''));
  const approvedSadhuSaints = approvedSaints.filter(st => !isSadhviProfile(st));
  const approvedSadhviSaints = approvedSaints.filter(st => isSadhviProfile(st));
  const [form, setForm] = useState(initial ? {
    title: initial.title,
    sadhuName: initial.sadhuName || '',
    sadhuCount: initial.sadhuCount != null ? String(initial.sadhuCount) : '',
    sadhviName: initial.sadhviName || '',
    sadhviCount: initial.sadhviCount != null ? String(initial.sadhviCount) : '',
    startCity: initial.startCity,
    startDate: initial.startDate,
    endDate: initial.endDate,
    startSlot: initial.startSlot || '',
    sanghId: initial.sanghId,
    schedule: initial.schedule || '',
    routeNote: initial.routeNote || '',
  } : {
    title: '',
    sadhuName: '',
    sadhuCount: '',
    sadhviName: '',
    sadhviCount: '',
    startCity: '',
    startDate: todayISO(),
    endDate: todayISO(),
    startSlot: '',
    sanghId: sanghs[0]?.id,
    schedule: '',
    routeNote: '',
  });
  const [route, setRoute] = useState(() => initial?.routeSegments?.length
    ? initial.routeSegments.map(r => makeRow({
      to: r.to || '',
      km: r.km != null ? String(r.km) : '',
      point: normalizePoint(r.pins?.[1]),
      origin: normalizePoint(r.pins?.[0]) ?? undefined,
      preserveKm: true,
    }))
    : [makeRow()]);
  const [errors, setErrors] = useState([]);
  const [busy, setBusy] = useState(false);
  const [pickerFor, setPickerFor] = useState(null); // 'startDate' | 'endDate' | null
  const [slotOpen, setSlotOpen] = useState(false);

  const [step, setStep] = useState(1);
  const [startPoint, setStartPoint] = useState(() => normalizePoint(initial?.routeSegments?.[0]?.pins?.[0]));
  const startPointRef = useRef(startPoint);
  startPointRef.current = startPoint;
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);
  useEffect(() => {
    if (!form.sanghId && sanghs.length > 0) {
      setForm(f => (f.sanghId ? f : { ...f, sanghId: sanghs[0].id }));
    }
  }, [form.sanghId, sanghs]);

  const pinsFor = i => pinsForRow(route, startPoint, i);

  const changePlace = (index, text, point, meta) => {
    setErrors([]);
    if (meta?.textOnly) {
      if (index === -1) setForm(f => ({ ...f, startCity: text }));
      else setRoute(rows => rows.map((row, i) => (i === index ? { ...row, to: text } : row)));
      return;
    }
    const nextPoint = normalizePoint(point);
    if (index === -1) {
      const prevStart = startPointRef.current;
      startPointRef.current = nextPoint;
      setStartPoint(nextPoint);
      setForm(f => ({ ...f, startCity: text }));
      setRoute(rows => rows.map((row, i) => {
        if (i !== 0) return row;
        const oldPins = pinsForRow(rows, prevStart, 0);
        const newPins = nextPoint && validPoint(row.point) ? [nextPoint, row.point] : undefined;
        return reconcileRow(row, oldPins, newPins, { origin: undefined });
      }));
      return;
    }
    setRoute(rows => {
      const startPt = startPointRef.current;
      return rows.map((row, i) => {
        if (i === index) {
          const oldPins = pinsForRow(rows, startPt, index);
          const origin = originFor(rows, startPt, index);
          const newPins = origin && nextPoint ? [origin, nextPoint] : undefined;
          return reconcileRow(row, oldPins, newPins, { to: text, point: nextPoint });
        }
        if (i === index + 1) {
          const oldPins = pinsForRow(rows, startPt, index + 1);
          const newPins = nextPoint && validPoint(row.point) ? [nextPoint, row.point] : undefined;
          return reconcileRow(row, oldPins, newPins, { origin: undefined });
        }
        return row;
      });
    });
  };

  // Distance is auto-filled from the walking route unless the admin manually
  // overrides it or we are preserving an existing saved distance during Edit.
  const autofillKm = (rowId, km, meta) => {
    const num = Number(km);
    if (!Number.isFinite(num) || num <= 0) return;
    const clamped = Math.max(0.01, Math.min(10000, num));
    const formatted = clamped === num && typeof km === 'string' && km.trim()
      ? km.trim()
      : clamped.toFixed(2);
    const isEstimated = !!meta?.estimated;
    setRoute(rows => {
      const idx = rows.findIndex(r => r.id === rowId);
      if (idx < 0 || !pinsForRow(rows, startPointRef.current, idx)) return rows;
      return rows.map(row => {
        if (row.id !== rowId) return row;
        const next = { ...row, autoKm: formatted, autoEstimated: isEstimated, failed: false };
        if (!row.manual && !row.preserveKm && !row.editingKm) {
          next.km = formatted;
          next.estimated = isEstimated;
        }
        return next;
      });
    });
  };

  const markCalcFailed = rowId => {
    setRoute(rows => {
      const idx = rows.findIndex(r => r.id === rowId);
      if (idx < 0 || !pinsForRow(rows, startPointRef.current, idx)) return rows;
      return rows.map(row => (row.id === rowId ? {
        ...row,
        failed: true,
        autoKm: '',
        autoEstimated: false,
        km: (row.manual || row.preserveKm) ? row.km : '',
      } : row));
    });
  };

  const startEditKm = rowId => {
    setErrors([]);
    setRoute(rows => rows.map(row => (row.id === rowId ? { ...row, editingKm: true } : row)));
  };

  const editKmValue = (rowId, text) => {
    setErrors([]);
    setRoute(rows => rows.map(row => (row.id === rowId
      ? { ...row, km: text, manual: true, estimated: false, preserveKm: false }
      : row)));
  };

  const recalcDay = rowId => {
    setErrors([]);
    setRoute(rows => rows.map(row => {
      if (row.id !== rowId) return row;
      if (row.autoKm && !row.failed && !row.autoEstimated) {
        return {
          ...row,
          km: row.autoKm,
          estimated: false,
          manual: false,
          editingKm: false,
          preserveKm: false,
          failed: false,
        };
      }
      return {
        ...row,
        km: '',
        estimated: false,
        manual: false,
        editingKm: false,
        preserveKm: false,
        failed: false,
        autoKm: '',
        autoEstimated: false,
        calcVersion: (row.calcVersion || 0) + 1,
      };
    }));
  };

  const addDay = () => {
    if (route.length >= 100) return;
    setErrors([]);
    setRoute(rows => (rows.length >= 100 ? rows : [...rows, makeRow()]));
  };

  const removeDay = index => {
    setErrors([]);
    setRoute(rows => {
      const next = rows.filter((_, j) => j !== index);
      // Only the single newly bridged segment (j === index) changed its previous stop.
      return next.map((row, j) => (j === index ? {
        ...row,
        origin: undefined,
        km: '',
        manual: false,
        editingKm: false,
        preserveKm: false,
        failed: false,
        estimated: false,
        autoKm: '',
        autoEstimated: false,
        calcVersion: (row.calcVersion || 0) + 1,
      } : row));
    });
  };
  const changeStep = useCallback(value => {
    setErrors([]);
    setPickerFor(null);
    setSlotOpen(false);
    setStep(value);
  }, []);
  const back = useCallback(() => {
    if (busy) return;
    if (step > 1) changeStep(step - 1);
    else goBack();
  }, [step, busy, goBack, changeStep]);
  useEffect(() => {
    if (!active) { setPickerFor(null); setSlotOpen(false); return; }
    const listener = BackHandler.addEventListener('hardwareBackPress', () => { back(); return true; });
    return () => listener.remove();
  }, [active, back]);

  const dismissPicker = useCallback(() => setPickerFor(null), []);
  const onPickerChange = useCallback((event, selectedDate) => {
    if (selectedDate && pickerFor) {
      const picked = isoOf(selectedDate);
      setForm(f => {
        const next = { ...f, [pickerFor]: picked };
        // Keep the range sane at the source: moving one end past the other
        // pulls the other end along instead of failing validation later.
        if (pickerFor === 'startDate' && next.endDate < picked) next.endDate = picked;
        if (pickerFor === 'endDate' && picked < next.startDate) next.startDate = picked;
        return next;
      });
      setErrors([]);
    }
    // Android shows a self-dismissing dialog; iOS shows a spinner that
    // stays until Done is tapped.
    if (Platform.OS !== 'ios') setPickerFor(null);
  }, [pickerFor]);
  const field = name => ({
    value: form[name],
    onChangeText: value => { setForm(f => ({ ...f, [name]: value })); if (errors.length) setErrors([]); },
  });
  const parseCount = raw => {
    const digits = String(raw ?? '').trim();
    return /^\d+$/.test(digits) ? Number(digits) : null;
  };
  const parsedSadhuCount = parseCount(form.sadhuCount);
  const sadhuDecDisabled = parsedSadhuCount == null || parsedSadhuCount <= 0;
  const sadhuIncDisabled = parsedSadhuCount != null && parsedSadhuCount >= 500;
  const parsedSadhviCount = parseCount(form.sadhviCount);
  const sadhviDecDisabled = parsedSadhviCount == null || parsedSadhviCount <= 0;
  const sadhviIncDisabled = parsedSadhviCount != null && parsedSadhviCount >= 500;

  const onSaintNameChange = (nameKey, countKey) => value => {
    setForm(f => ({
      ...f,
      [nameKey]: value,
      [countKey]: value.trim() && !String(f[countKey] ?? '').trim() ? '1' : f[countKey],
    }));
    if (errors.length) setErrors([]);
  };
  const onSaintQuickPick = (nameKey, countKey) => name => {
    setForm(f => ({
      ...f,
      [nameKey]: name,
      [countKey]: !String(f[countKey] ?? '').trim() ? '1' : f[countKey],
    }));
    if (errors.length) setErrors([]);
  };
  const onSaintCountChange = countKey => text => {
    const digits = String(text || '').replace(/[^0-9]/g, '').slice(0, 3);
    setForm(f => ({ ...f, [countKey]: digits }));
    if (errors.length) setErrors([]);
  };
  const stepSaintCount = (countKey, delta) => {
    setForm(f => {
      const raw = String(f[countKey] ?? '').trim();
      const cur = /^\d+$/.test(raw) ? Number(raw) : 0;
      const next = Math.min(500, cur + delta);
      return { ...f, [countKey]: next <= 0 ? '' : String(next) };
    });
    if (errors.length) setErrors([]);
  };

  function validate(through = 4) {
    const errs = [];
    if (!form.title.trim() || form.title.length > 150) errs.push(t('val_vihar_name'));
    const trimmedSadhuName = form.sadhuName.trim();
    const rawSadhuCount = String(form.sadhuCount ?? '').trim();
    const trimmedSadhviName = form.sadhviName.trim();
    const rawSadhviCount = String(form.sadhviCount ?? '').trim();
    const sadhuStarted = Boolean(trimmedSadhuName || rawSadhuCount);
    const sadhviStarted = Boolean(trimmedSadhviName || rawSadhviCount);

    if (!initial && !sadhuStarted && !sadhviStarted) {
      errs.push(t('val_sadhu_or_sadhvi'));
    }
    if (sadhuStarted || form.sadhuName.length > 150) {
      if (form.sadhuName.length > 150 || (!initial && !trimmedSadhuName)) {
        errs.push(t('val_sadhu_name'));
      }
      const sadhuCountOk = /^\d+$/.test(rawSadhuCount) && Number(rawSadhuCount) >= 1 && Number(rawSadhuCount) <= 500;
      if (!sadhuCountOk) {
        errs.push(t('val_sadhu_count'));
      }
    }
    if (sadhviStarted || form.sadhviName.length > 150) {
      if (form.sadhviName.length > 150 || (!initial && !trimmedSadhviName)) {
        errs.push(t('val_sadhvi_name'));
      }
      const sadhviCountOk = /^\d+$/.test(rawSadhviCount) && Number(rawSadhviCount) >= 1 && Number(rawSadhviCount) <= 500;
      if (!sadhviCountOk) {
        errs.push(t('val_sadhvi_count'));
      }
    }
    if (!sanghs.some(sg => sg.id === form.sanghId)) errs.push(t('val_sangh'));
    if (through === 1) return errs;
    const datesOk = validDate(form.startDate) && validDate(form.endDate);
    if (!datesOk) errs.push(t('val_dates'));
    else if (form.endDate < form.startDate) errs.push(t('val_end_before_start'));
    else if (!initial && form.endDate < todayISO()) errs.push(t('val_end_past'));
    const hasStartSlot = ['morning', 'afternoon', 'evening'].includes(form.startSlot);
    if (!hasStartSlot && (!initial || !form.schedule.trim())) errs.push(t('val_start_slot'));
    if (form.schedule.length > 1500) errs.push(t('val_schedule'));
    if (through === 2) return errs;
    if (!form.startCity.trim() || form.startCity.length > 100) errs.push(t('val_start_city'));
    let distancePending = false;
    route.forEach((r, i) => {
      const dest = String(r.to || '');
      if (!dest.trim() || dest.length > 100) errs.push(t('val_destination_day', { n: i + 1 }));
      const rawKm = String(r.km ?? '').trim();
      const numKm = rawKm ? Number(rawKm) : NaN;
      const kmValid = Number.isFinite(numKm) && numKm >= 0.01 && numKm <= 10000;
      const pins = pinsFor(i);
      if (pins && !rawKm && !r.failed && !r.editingKm && !r.manual) {
        distancePending = true;
      } else if (!kmValid) {
        errs.push(t('val_km_day', { n: i + 1 }));
      }
    });
    if (distancePending) errs.push(t('val_distance_pending'));
    const maxDays = datesOk && form.endDate >= form.startDate
      ? Math.min(100, Math.round((Date.parse(form.endDate) - Date.parse(form.startDate)) / 86400000) + 1)
      : 100;
    if (route.length > maxDays) errs.push(t('val_route_days'));
    return errs;
  }

  async function publish() {
    if (busy) return;
    const errs = validate();
    if (errs.length) { setErrors(errs); return; }
    setErrors([]);
    setBusy(true);
    const rawSadhuCount = String(form.sadhuCount ?? '').trim();
    const rawSadhviCount = String(form.sadhviCount ?? '').trim();
    const data = {
      ...form,
      sadhuName: form.sadhuName.trim(),
      sadhuCount: rawSadhuCount ? Number(rawSadhuCount) : null,
      sadhviName: form.sadhviName.trim(),
      sadhviCount: rawSadhviCount ? Number(rawSadhviCount) : null,
      startSlot: form.startSlot,
      schedule: form.schedule.trim(),
      routeSegments: route.map(({ to, km }, i) => ({
        to: String(to || '').trim(),
        km: Number(Number(String(km).trim()).toFixed(2)),
        pins: pinsFor(i),
      })),
    };
    const result = initial ? await editVihar({ ...data, viharId: initial.id }) : await createVihar(data);
    if (!mountedRef.current) return;
    setBusy(false);
    if (result.ok) onPublished(result.id);
    else setErrors([result.error || t('val_publish_failed')]);
  }

  const sangh = sanghs.find(sg => sg.id === form.sanghId);
  const totalKm = Number(route.reduce((sum, r) => {
    const n = Number(r.km);
    return sum + (Number.isFinite(n) && n > 0 ? n : 0);
  }, 0).toFixed(2));
  const startLabel = String(form.startCity || '').trim();
  const destination = [...route].reverse().find(r => String(r.to || '').trim())?.to.trim() || startLabel;
  const routeSummary = tp('route_summary', route.length, { start: startLabel || '—', dest: destination || '—', km: totalKm });
  const reviewSadhuName = form.sadhuName.trim();
  const reviewSadhuCount = parsedSadhuCount != null && parsedSadhuCount >= 1 && parsedSadhuCount <= 500 ? parsedSadhuCount : 0;
  const reviewSadhuSummary = [
    reviewSadhuName,
    reviewSadhuCount ? tp('sadhu_count_value', reviewSadhuCount) : '',
  ].filter(Boolean).join(' · ');
  const reviewSadhviName = form.sadhviName.trim();
  const reviewSadhviCount = parsedSadhviCount != null && parsedSadhviCount >= 1 && parsedSadhviCount <= 500 ? parsedSadhviCount : 0;
  const reviewSadhviSummary = [
    reviewSadhviName,
    reviewSadhviCount ? tp('sadhvi_count_value', reviewSadhviCount) : '',
  ].filter(Boolean).join(' · ');
  const reviewSlot = START_SLOT_MAP[form.startSlot] || null;
  const reviewAssembly = [
    reviewSlot ? t(reviewSlot.labelKey) : '',
    form.schedule.trim(),
  ].filter(Boolean).join(' · ');

  return (
    <Page key={step} title={t(initial ? 'edit_vihar' : 'add_vihar_title')} goBack={back}>
      <View accessibilityRole="progressbar" accessibilityValue={{ min: 0, now: step, max: 4 }} style={{ flexDirection: 'row', gap: 6 }}>
        {[1,2,3,4].map(n => <View key={n} style={{ flex: 1, height: 4, backgroundColor: n <= step ? COLORS.primaryDeep : COLORS.border }} />)}
      </View>
      {step === 1 && (<Section step="1" title={t('step_vihar_details')}>
        <Field label={t('vihar_name_label')} maxLength={150} {...field('title')} />
        <SaintSectionCard
          icon="person-outline"
          title={t('sadhu_section_title')}
          nameLabel={t('sadhu_name_label')}
          namePlaceholder={t('sadhu_name_placeholder')}
          nameValue={form.sadhuName}
          onNameChange={onSaintNameChange('sadhuName', 'sadhuCount')}
          saints={approvedSadhuSaints}
          quickPickHint={t('sadhu_quick_pick_hint')}
          onQuickPick={onSaintQuickPick('sadhuName', 'sadhuCount')}
          countLabel={t('sadhu_count_label')}
          countValue={form.sadhuCount}
          onCountChange={onSaintCountChange('sadhuCount')}
          onStepCount={delta => stepSaintCount('sadhuCount', delta)}
          decreaseLabel={t('decrease_sadhu_count')}
          increaseLabel={t('increase_sadhu_count')}
          decDisabled={sadhuDecDisabled}
          incDisabled={sadhuIncDisabled}
        />
        <SaintSectionCard
          icon="flower-outline"
          title={t('sadhvi_section_title')}
          nameLabel={t('sadhvi_name_label')}
          namePlaceholder={t('sadhvi_name_placeholder')}
          nameValue={form.sadhviName}
          onNameChange={onSaintNameChange('sadhviName', 'sadhviCount')}
          saints={approvedSadhviSaints}
          quickPickHint={t('sadhvi_quick_pick_hint')}
          onQuickPick={onSaintQuickPick('sadhviName', 'sadhviCount')}
          countLabel={t('sadhvi_count_label')}
          countValue={form.sadhviCount}
          onCountChange={onSaintCountChange('sadhviCount')}
          onStepCount={delta => stepSaintCount('sadhviCount', delta)}
          decreaseLabel={t('decrease_sadhvi_count')}
          increaseLabel={t('increase_sadhvi_count')}
          decDisabled={sadhviDecDisabled}
          incDisabled={sadhviIncDisabled}
        />
        <Text style={s.title}>{t('organising_sangh_word')}</Text>
        {sanghs.map(sg => {
          const selected = sg.id === form.sanghId;
          return (
            <Pressable key={sg.id} accessibilityRole="radio" accessibilityState={{ checked: selected }}
              accessibilityLabel={sg.name}
              style={({ pressed }) => [s.radio, pressed && s.pressed]} onPress={() => { setForm(f => ({ ...f, sanghId: sg.id })); if (errors.length) setErrors([]); }}>
              <Ionicons name={selected ? 'radio-button-on' : 'radio-button-off'} size={26} color={COLORS.primaryDeep} />
              <Text style={[s.body, { flex: 1 }]}>{sg.name}</Text>
            </Pressable>
          );
        })}
      </Section>)}

      {step === 2 && (<Section step="2" title={t('step_dates_assembly')}>
        <DateField label={t('start_date_word')} value={form.startDate} onPress={() => { setSlotOpen(false); setPickerFor('startDate'); }} />
        <DateField label={t('end_date_word')} value={form.endDate} onPress={() => { setSlotOpen(false); setPickerFor('endDate'); }} />
        {!!pickerFor && (
          <View style={s.pickerBox}>
            <Text style={s.pickerTitle}>{pickerFor === 'startDate' ? t('start_date_word') : t('end_date_word')}</Text>
            <DateTimePicker
              value={dateValue(form[pickerFor])}
              mode="date"
              display={Platform.OS === 'ios' ? 'spinner' : 'default'}
              minimumDate={pickerFor === 'endDate' ? dateValue(form.startDate) : undefined}
              onValueChange={onPickerChange}
              onDismiss={dismissPicker}
            />
            {Platform.OS === 'ios' && (
              <PrimaryButton title={t('done_btn')} onPress={() => setPickerFor(null)} />
            )}
          </View>
        )}
        <StartSlotDropdown
          value={form.startSlot}
          open={slotOpen}
          setOpen={next => { if (next) setPickerFor(null); setSlotOpen(next); }}
          onSelect={key => { setForm(f => ({ ...f, startSlot: key })); if (errors.length) setErrors([]); }}
        />
        <Field label={t('meeting_optional_label')} placeholder={t('meeting_optional_placeholder')} multiline maxLength={1500} {...field('schedule')} />
      </Section>)}

      {step === 3 && (<Section step="3" title={t('step_route_by_day')}>
        <Text style={s.meta}>{t('place_hint')} · {t('map_privacy')}</Text>
        <PlaceField
          label={t('starting_city_word')}
          value={form.startCity}
          point={startPoint}
          onChange={(text, point, meta) => changePlace(-1, text, point, meta)}
        />
        {route.map((r, i) => {
          const pins = pinsFor(i);
          const fromText = i === 0 ? startLabel : String(route[i - 1].to || '').trim();
          const toText = String(r.to || '').trim();
          const fromLabel = fromText || t(i === 0 ? 'starting_city_word' : 'previous_stop_word');
          const toLabel = toText || t('destination_word');
          const hasKm = Number(r.km) > 0;
          const showManualInput = !pins || r.failed || r.editingKm || r.manual;
          return (
            <View key={r.id} style={s.dayBlock}>
              <Text style={s.title}>
                {t('day_heading', { n: i + 1, from: fromLabel, to: toLabel })}
              </Text>
              <PlaceField
                label={t('destination_label')}
                value={r.to}
                point={r.point}
                biasPoint={i === 0 ? startPoint : route[i - 1].point}
                onChange={(text, point, meta) => changePlace(i, text, point, meta)}
              />
              <RoutePreview
                key={r.calcVersion || 0}
                pins={pins}
                from={fromText}
                to={toText}
                dayNumber={i + 1}
                showDirections={false}
                showDistanceCaption={false}
                onDistance={(km, meta) => autofillKm(r.id, km, meta)}
                onFail={() => markCalcFailed(r.id)}
              />
              {!showManualInput ? (
                <View style={s.kmBox}>
                  <View style={s.kmHeader}>
                    <Ionicons accessible={false} name="footsteps-outline" size={24} color={COLORS.primaryDeep} />
                    {hasKm ? (
                      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                        <Text style={s.kmValue}>{r.km} km</Text>
                        <Text style={s.kmNote}>
                          {r.estimated ? t('distance_estimated_note') : t('distance_auto_note')}
                        </Text>
                      </View>
                    ) : (
                      <Text style={s.kmText}>{t('distance_waiting')}</Text>
                    )}
                  </View>
                  <View style={s.kmActions}>
                    <Pressable accessibilityRole="button" accessibilityLabel={t('edit_distance')}
                      onPress={() => startEditKm(r.id)}
                      style={({ pressed }) => [s.kmActionBtn, pressed && s.pressed]}>
                      <Ionicons accessible={false} name="create-outline" size={18} color={COLORS.primaryDeep} />
                      <Text style={s.kmActionText}>{t('edit_distance')}</Text>
                    </Pressable>
                    {hasKm && (r.preserveKm || r.estimated) && (
                      <Pressable accessibilityRole="button" accessibilityLabel={t('recalc_distance')}
                        onPress={() => recalcDay(r.id)}
                        style={({ pressed }) => [s.kmActionBtn, pressed && s.pressed]}>
                        <Ionicons accessible={false} name="refresh-outline" size={18} color={COLORS.primaryDeep} />
                        <Text style={s.kmActionText}>{t('recalc_distance')}</Text>
                      </Pressable>
                    )}
                  </View>
                </View>
              ) : (
                <>
                  {(!pins || r.failed) && (
                    <Text style={s.kmHint}>{r.failed ? t('distance_manual_hint') : t('distance_map_needed')}</Text>
                  )}
                  <Field
                    label={t('distance_km_label')}
                    keyboardType="decimal-pad"
                    value={r.km}
                    onChangeText={text => editKmValue(r.id, text)}
                  />
                  {!!pins && (
                    <View style={s.kmActions}>
                      <Pressable accessibilityRole="button" accessibilityLabel={t('recalc_distance')}
                        onPress={() => recalcDay(r.id)}
                        style={({ pressed }) => [s.kmActionBtn, pressed && s.pressed]}>
                        <Ionicons accessible={false} name="refresh-outline" size={18} color={COLORS.primaryDeep} />
                        <Text style={s.kmActionText}>{t('recalc_distance')}</Text>
                      </Pressable>
                    </View>
                  )}
                </>
              )}
              {(pins || (fromText && toText)) && (
                <GoogleMapsButton
                  pins={pins}
                  from={fromText}
                  to={toText}
                  dayNumber={i + 1}
                  label={t('verify_in_google_maps')}
                  compact
                />
              )}
              {route.length > 1 && (
                <SecondaryButton title={t('remove_day_btn', { n: i + 1 })} danger small
                  onPress={() => removeDay(i)} />
              )}
            </View>
          );
        })}
        {route.length < 100 && (
          <SecondaryButton title={t('add_day_btn')} icon="add-outline" onPress={addDay} />
        )}
        {totalKm > 0 && <Text style={s.totalRow}>{t('distance_total', { km: totalKm })}</Text>}
        <Field label={t('route_notes_label')} multiline maxLength={1500} {...field('routeNote')} />
      </Section>)}

      {step === 4 && (<Section step="4" title={t(initial ? 'save_changes' : 'step_review_publish')}>
        <ReviewRow icon="footsteps-outline" label={t('review_vihar_word')}
          value={form.title.trim() ? `${form.title.trim()} · ${routeSummary}` : t('not_named_yet')} />
        {!!reviewSadhuSummary && (
          <ReviewRow icon="person-outline" label={t('sadhu_section_title')} value={reviewSadhuSummary} />
        )}
        {!!reviewSadhviSummary && (
          <ReviewRow icon="flower-outline" label={t('sadhvi_section_title')} value={reviewSadhviSummary} />
        )}
        <ReviewRow icon="people-outline" label={t('organising_sangh_word')} value={sangh?.name || t('not_chosen_yet')} />
        <ReviewRow icon="calendar-outline" label={t('dates_word')}
          value={validDate(form.startDate) && validDate(form.endDate)
            ? `${formatDate(form.startDate, language)} – ${formatDate(form.endDate, language)}`
            : t('add_valid_dates')} />
        <ReviewRow icon="time-outline" label={t('assembly_schedule_title')}
          value={reviewAssembly || t('not_added_yet')} />
        {!initial && (
          <ReviewRow icon="person-add-outline" label={t('participants_word')}
            value={t('participants_review_body')} />
        )}
      </Section>)}
        {!!errors.length && (
          <View style={s.errorBox}>
            {errors.map((e, i) => (
              <Text key={i} accessibilityRole={i === 0 ? 'alert' : undefined} style={s.error}>• {e}</Text>
            ))}
          </View>
        )}
      {step < 4 ? (
        <PrimaryButton title={t('continue_step')} onPress={() => {
          const issues = validate(step);
          if (issues.length) setErrors(issues);
          else changeStep(step + 1);
        }} />
      ) : (
        <PrimaryButton title={busy ? t('please_wait') : t(initial ? 'save_changes' : 'publish_vihar_btn')} disabled={busy} onPress={publish} />
      )}
    </Page>
  );
}

const s = StyleSheet.create({
  card: { padding: 18, borderRadius: 12, backgroundColor: COLORS.card, borderWidth: 1, borderColor: COLORS.border, gap: 10 },
  introCard: { padding: 18, borderRadius: 12, backgroundColor: COLORS.creamLight, borderWidth: 1, borderColor: COLORS.border, gap: 12 },
  introTitle: { fontFamily: FONTS.display, fontSize: 24, lineHeight: 30, color: COLORS.ink },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  heading: { fontFamily: FONTS.display, fontSize: 23, lineHeight: 29, color: COLORS.ink },
  title: { fontFamily: FONTS.bold, fontSize: 20, lineHeight: 26, color: COLORS.ink, flexShrink: 1 },
  body: { fontFamily: FONTS.regular, fontSize: 18, lineHeight: 26, color: COLORS.muted },
  meta: { fontFamily: FONTS.regular, fontSize: 16, lineHeight: 22, color: COLORS.muted },
  statsRow: { flexDirection: 'row', gap: 8 },
  switch: { flexDirection: 'row', gap: 8 },
  option: { flex: 1, justifyContent: 'center', minHeight: 56, borderRadius: 8, padding: 10, backgroundColor: COLORS.creamDeep, borderWidth: 1, borderColor: COLORS.border },
  selected: { backgroundColor: COLORS.primaryDeep, borderColor: COLORS.primaryDeep },
  choice: { fontFamily: FONTS.bold, textAlign: 'center', fontSize: 18, lineHeight: 24, color: COLORS.ink },
  on: { color: '#FFFFFF' },
  viharTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  viharTitle: { flex: 1, minWidth: 0, fontFamily: FONTS.display, fontSize: 22, lineHeight: 28, color: COLORS.ink },
  chip: { borderRadius: 999, paddingVertical: 5, paddingHorizontal: 12 },
  chipText: { fontFamily: FONTS.bold, fontSize: 14, lineHeight: 18 },
  youRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  youText: { flex: 1, minWidth: 0, fontFamily: FONTS.bold, fontSize: 16, lineHeight: 22, color: COLORS.green },
  memberHead: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  badgeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  sectionHead: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 4 },
  stepDot: { width: 36, height: 36, borderRadius: 999, backgroundColor: COLORS.primaryDeep, alignItems: 'center', justifyContent: 'center' },
  stepText: { fontFamily: FONTS.bold, fontSize: 17, color: '#FFFFFF' },
  radio: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 56 },
  dateWrap: { marginBottom: 20 },
  dateLabel: { fontFamily: FONTS.bold, fontSize: 18, lineHeight: 24, color: COLORS.ink, marginBottom: 8 },
  dateButton: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 56, paddingHorizontal: 16, paddingVertical: 14, backgroundColor: COLORS.card, borderWidth: 1.5, borderColor: '#c7c7c7', borderRadius: 8 },
  dateButtonText: { flex: 1, minWidth: 0, fontFamily: FONTS.regular, fontSize: 18, lineHeight: 24, color: COLORS.ink },
  saintPanel: { padding: 14, borderRadius: 12, backgroundColor: COLORS.creamLight, borderWidth: 1, borderColor: COLORS.border, gap: 4, marginBottom: 14 },
  saintPanelHead: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 10 },
  saintPanelIcon: { width: 36, height: 36, borderRadius: 18, backgroundColor: COLORS.cream, borderWidth: 1, borderColor: COLORS.border, alignItems: 'center', justifyContent: 'center' },
  saintPanelTitle: { fontFamily: FONTS.display, fontSize: 20, lineHeight: 26, color: COLORS.ink, flexShrink: 1 },
  quickPickWrap: { marginTop: -12, marginBottom: 16, gap: 8 },
  quickPickHint: { fontFamily: FONTS.medium, fontSize: 15, lineHeight: 20, color: COLORS.muted },
  quickPickRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  quickChip: { minHeight: 40, justifyContent: 'center', paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, backgroundColor: COLORS.card, borderWidth: 1, borderColor: COLORS.border },
  quickChipActive: { backgroundColor: COLORS.primaryDeep, borderColor: COLORS.primaryDeep },
  quickChipText: { fontFamily: FONTS.medium, fontSize: 15, lineHeight: 20, color: COLORS.ink },
  quickChipTextActive: { fontFamily: FONTS.bold, color: '#FFFFFF' },
  stepperWrap: { marginBottom: 4 },
  stepperRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  stepperBtn: { minWidth: 56, minHeight: 56, borderRadius: 8, backgroundColor: COLORS.card, borderWidth: 1.5, borderColor: '#c7c7c7', alignItems: 'center', justifyContent: 'center' },
  stepperBtnDisabled: { backgroundColor: COLORS.cream, borderColor: COLORS.border, opacity: 0.6 },
  stepperInput: { flex: 1, minHeight: 56, paddingHorizontal: 14, paddingVertical: 12, backgroundColor: COLORS.card, borderWidth: 1.5, borderColor: '#c7c7c7', borderRadius: 8, fontFamily: FONTS.bold, fontSize: 20, lineHeight: 26, color: COLORS.ink },
  dropdownWrap: { marginBottom: 20 },
  dropdownTriggerOpen: { borderWidth: 2, borderColor: COLORS.primaryDeep },
  dropdownPlaceholder: { color: COLORS.muted },
  dropdownList: { marginTop: 6, backgroundColor: COLORS.card, borderWidth: 1.5, borderColor: COLORS.border, borderRadius: 8, overflow: 'hidden' },
  dropdownItem: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingHorizontal: 16, paddingVertical: 14, backgroundColor: COLORS.card },
  dropdownItemSep: { borderTopWidth: 1, borderTopColor: COLORS.border },
  dropdownItemActive: { backgroundColor: COLORS.cream },
  dropdownItemText: { flex: 1, fontFamily: FONTS.medium, fontSize: 18, lineHeight: 24, color: COLORS.ink },
  dropdownItemTextActive: { fontFamily: FONTS.bold, color: COLORS.primaryDeep },
  pickerBox: { backgroundColor: COLORS.creamLight, borderWidth: 1, borderColor: COLORS.border, borderRadius: 12, padding: 14, marginBottom: 16, gap: 10 },
  pickerTitle: { fontFamily: FONTS.bold, fontSize: 17, lineHeight: 23, color: COLORS.ink },
  dayBlock: { borderTopWidth: 1, borderTopColor: COLORS.border, paddingTop: 14, gap: 8 },
  kmBox: { padding: 14, borderRadius: 8, backgroundColor: COLORS.creamLight, borderWidth: 1, borderColor: COLORS.border, gap: 10 },
  kmHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  kmValue: { fontFamily: FONTS.display, fontSize: 22, lineHeight: 28, color: COLORS.ink },
  kmNote: { fontFamily: FONTS.regular, fontSize: 15, lineHeight: 20, color: COLORS.muted },
  kmText: { flex: 1, fontFamily: FONTS.bold, fontSize: 18, lineHeight: 24, color: COLORS.ink },
  kmActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  kmActionBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8, backgroundColor: COLORS.card, borderWidth: 1, borderColor: COLORS.border, maxWidth: '100%' },
  kmActionText: { fontFamily: FONTS.bold, fontSize: 15, lineHeight: 20, color: COLORS.primaryDeep, flexShrink: 1 },
  kmHint: { fontFamily: FONTS.regular, fontSize: 16, lineHeight: 22, color: COLORS.muted, marginTop: 4 },
  totalRow: { fontFamily: FONTS.display, fontSize: 22, lineHeight: 28, color: COLORS.primaryDeep, marginTop: 6 },
  reviewRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  reviewIcon: { marginTop: 2 },
  reviewLabel: { fontFamily: FONTS.regular, fontSize: 15, lineHeight: 20, color: COLORS.muted },
  reviewValue: { fontFamily: FONTS.bold, fontSize: 17, lineHeight: 23, color: COLORS.ink },
  errorBox: { backgroundColor: COLORS.redBg, borderWidth: 1, borderColor: COLORS.red, borderRadius: 8, padding: 12, gap: 4 },
  error: { fontFamily: FONTS.bold, color: COLORS.red, fontSize: 16, lineHeight: 22 },
  pressed: { opacity: 0.7 },
});
