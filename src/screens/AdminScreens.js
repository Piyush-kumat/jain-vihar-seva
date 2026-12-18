import Text from '../components/AppText';
import { PlaceField, RoutePreview } from '../components/WalkingMap';
import React, { useCallback, useEffect, useState } from 'react';
import { BackHandler, Platform, Pressable, StyleSheet, View } from 'react-native';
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
            onPress={() => navigate('viharDetail', { viharId: v.id })}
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

export function PublishScreen({ active, goBack, onPublished, initial }) {
  const { state, createVihar, editVihar, t, tp, language } = useApp();
  const [form, setForm] = useState(initial ? {
    title: initial.title, startCity: initial.startCity, startDate: initial.startDate, endDate: initial.endDate,
    sanghId: initial.sanghId, schedule: initial.schedule || '', routeNote: initial.routeNote || '',
  } : {
    title: '', startCity: '', startDate: todayISO(), endDate: todayISO(),
    sanghId: state.sanghs[0]?.id, schedule: '', routeNote: '',
  });
  const [route, setRoute] = useState(() => initial?.routeSegments?.length
    ? initial.routeSegments.map(r => ({ to: r.to, km: String(r.km), point: r.pins?.[1], origin: r.pins?.[0] }))
    : [{ to: '', km: '' }]);
  const [errors, setErrors] = useState([]);
  const [busy, setBusy] = useState(false);
  const [pickerFor, setPickerFor] = useState(null); // 'startDate' | 'endDate' | null

  const [step, setStep] = useState(1);
  const [startPoint, setStartPoint] = useState(initial?.routeSegments?.[0]?.pins?.[0] || null);
  const pinsFor = i => {
    const origin = i ? route[i].origin || route[i - 1].point : startPoint;
    return origin && route[i].point ? [origin, route[i].point] : undefined;
  };
  const changePlace = (index, text, point) => {
    if (index === -1) {
      setStartPoint(point);
      setForm(f => ({ ...f, startCity: text }));
    }
    setErrors([]);
    // A changed place invalidates the old distance; the map recalculates it.
    setRoute(rows => rows.map((row, i) => i === index ? { ...row, to: text, point, km: '', failed: false, manual: false }
      : i === index + 1 ? { ...row, origin: undefined, km: '', failed: false, manual: false } : row));
  };
  // Distance is read from the walking route, never typed, unless the map
  // cannot answer and the admin falls back to a manual value for that day.
  const autofillKm = (index, km) => setRoute(rows => rows.map((r2, j) =>
    j === index && !r2.manual ? { ...r2, km, failed: false } : r2));
  const markCalcFailed = index => setRoute(rows => rows.map((r2, j) =>
    j === index ? { ...r2, failed: true, km: r2.manual ? r2.km : '' } : r2));
  const changeStep = useCallback(value => {
    setErrors([]);
    setPickerFor(null);
    setStep(value);
  }, []);
  const back = useCallback(() => {
    if (busy) return;
    if (step > 1) changeStep(step - 1);
    else goBack();
  }, [step, busy, goBack, changeStep]);
  useEffect(() => {
    if (!active) { setPickerFor(null); return; }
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

  function validate(through = 4) {
    const errs = [];
    if (!form.title.trim()) errs.push(t('val_vihar_name'));
    if (!state.sanghs.some(sg => sg.id === form.sanghId)) errs.push(t('val_sangh'));
    if (through === 1) return errs;
    const datesOk = validDate(form.startDate) && validDate(form.endDate);
    if (!datesOk) errs.push(t('val_dates'));
    else if (form.endDate < form.startDate) errs.push(t('val_end_before_start'));
    else if (!initial && form.endDate < todayISO()) errs.push(t('val_end_past'));
    if (!form.schedule.trim()) errs.push(t('val_schedule'));
    if (through === 2) return errs;
    if (!form.startCity.trim()) errs.push(t('val_start_city'));
    route.forEach((r, i) => {
      if (!String(r.to || '').trim()) errs.push(t('val_destination_day', { n: i + 1 }));
      const km = Number(r.km);
      // With both places pinned the map owns the distance: an empty value here
      // means it is still calculating or could not be read, not "type it".
      if (pinsFor(i) && !r.failed && !(Number.isFinite(km) && km > 0)) errs.push(t('val_distance_pending'));
      else if (!Number.isFinite(km) || km <= 0) errs.push(t('val_km_day', { n: i + 1 }));
    });
    if (datesOk && form.endDate >= form.startDate) {
      const days = (Date.parse(form.endDate) - Date.parse(form.startDate)) / 86400000 + 1;
      if (route.length > days) errs.push(t('val_route_days'));
    }
    return errs;
  }

  async function publish() {
    if (busy) return;
    const errs = validate();
    if (errs.length) { setErrors(errs); return; }
    setErrors([]);
    setBusy(true);
    const data = { ...form, routeSegments: route.map(({ to, km }, i) => ({ to, km, pins: pinsFor(i) })) };
    const result = initial ? await editVihar({ ...data, viharId: initial.id }) : await createVihar(data);
    setBusy(false);
    if (result.ok) onPublished(result.id);
    else setErrors([result.error || t('val_publish_failed')]);
  }

  const sangh = state.sanghs.find(sg => sg.id === form.sanghId);
  const totalKm = Number(route.reduce((sum, r) => sum + (Number(r.km) || 0), 0).toFixed(2));
  const destination = [...route].reverse().find(r => String(r.to || '').trim())?.to.trim() || form.startCity;
  const routeSummary = tp('route_summary', route.length, { start: form.startCity || '—', dest: destination || '—', km: totalKm });

  return (
    <Page key={step} title={t(initial ? 'edit_vihar' : 'add_vihar_title')} goBack={back}>
      <View accessibilityRole="progressbar" accessibilityValue={{ min: 0, now: step, max: 4 }} style={{ flexDirection: 'row', gap: 6 }}>
        {[1,2,3,4].map(n => <View key={n} style={{ flex: 1, height: 4, backgroundColor: n <= step ? COLORS.primaryDeep : COLORS.border }} />)}
      </View>
      {step === 1 && (<Section step="1" title={t('step_vihar_details')}>
        <Field label={t('vihar_name_label')} {...field('title')} />
        <Text style={s.title}>{t('organising_sangh_word')}</Text>
        {state.sanghs.map(sangh => {
          const selected = sangh.id === form.sanghId;
          return (
            <Pressable key={sangh.id} accessibilityRole="radio" accessibilityState={{ checked: selected }}
              accessibilityLabel={sangh.name}
              style={s.radio} onPress={() => { setForm(f => ({ ...f, sanghId: sangh.id })); if (errors.length) setErrors([]); }}>
              <Ionicons name={selected ? 'radio-button-on' : 'radio-button-off'} size={26} color={COLORS.primaryDeep} />
              <Text style={[s.body, { flex: 1 }]}>{sangh.name}</Text>
            </Pressable>
          );
        })}
      </Section>)}

      {step === 2 && (<Section step="2" title={t('step_dates_assembly')}>
        <DateField label={t('start_date_word')} value={form.startDate} onPress={() => setPickerFor('startDate')} />
        <DateField label={t('end_date_word')} value={form.endDate} onPress={() => setPickerFor('endDate')} />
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
        <Field label={t('meeting_label')} multiline {...field('schedule')} />
      </Section>)}

      {step === 3 && (<Section step="3" title={t('step_route_by_day')}>
        <Text style={{ fontSize: 16, color: COLORS.muted }}>{t('place_hint')} {t('map_privacy')}</Text>
        <PlaceField label={t('starting_city_word')} value={form.startCity} onChange={(text, point) => changePlace(-1, text, point)} />
        {route.map((r, i) => (
          <View key={i} style={s.dayBlock}>
            <Text style={s.title}>
              {t('day_heading', { n: i + 1, from: i === 0 ? (form.startCity || t('starting_city_word')) : (String(route[i - 1].to || '').trim() || t('previous_stop_word')), to: String(r.to || '').trim() || t('destination_word') })}
            </Text>
            <PlaceField label={t('destination_label')} value={r.to} onChange={(text, point) => changePlace(i, text, point)} />
            <RoutePreview pins={pinsFor(i)} onDistance={km => autofillKm(i, km)} onFail={() => markCalcFailed(i)} />
            {pinsFor(i) && !r.failed ? (
              <View style={s.kmRow}>
                <Ionicons accessible={false} name="footsteps-outline" size={24} color={COLORS.primaryDeep} />
                <Text style={s.kmText}>
                  {Number(r.km) > 0 ? t('distance_calculated') + ' · ' + r.km + ' km' : t('distance_waiting')}
                </Text>
              </View>
            ) : (
              <>
                <Text style={s.kmHint}>{r.failed ? t('distance_manual_hint') : t('distance_map_needed')}</Text>
                <Field label={t('distance_km_label')} keyboardType="decimal-pad" value={r.km}
                  onChangeText={text => setRoute(rows => rows.map((row, j) => j === i
                    ? { ...row, km: text, manual: true } : row))} />
              </>
            )}
            {route.length > 1 && (
              <SecondaryButton title={t('remove_day_btn', { n: i + 1 })} danger small
                onPress={() => setRoute(rows => rows.filter((_, j) => j !== i).map((row, j) => j >= i
                  ? { ...row, origin: undefined, km: '', failed: false, manual: false } : row))} />
            )}
          </View>
        ))}
        <SecondaryButton title={t('add_day_btn')} icon="add-outline"
          onPress={() => setRoute([...route, { to: '', km: '', failed: false, manual: false }])} />
        {totalKm > 0 && <Text style={s.totalRow}>{t('distance_total', { km: totalKm })}</Text>}
        <Field label={t('route_notes_label')} multiline {...field('routeNote')} />
      </Section>)}

      {step === 4 && (<Section step="4" title={t(initial ? 'save_changes' : 'step_review_publish')}>
        <ReviewRow icon="footsteps-outline" label={t('review_vihar_word')}
          value={form.title.trim() ? `${form.title.trim()} · ${routeSummary}` : t('not_named_yet')} />
        <ReviewRow icon="people-outline" label={t('organising_sangh_word')} value={sangh?.name || t('not_chosen_yet')} />
        <ReviewRow icon="calendar-outline" label={t('dates_word')}
          value={validDate(form.startDate) && validDate(form.endDate)
            ? `${formatDate(form.startDate, language)} – ${formatDate(form.endDate, language)}`
            : t('add_valid_dates')} />
        <ReviewRow icon="time-outline" label={t('assembly_schedule_title')}
          value={form.schedule.trim() || t('not_added_yet')} />
        <ReviewRow icon="person-add-outline" label={t('participants_word')}
          value={t('participants_review_body')} />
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
  pickerBox: { backgroundColor: COLORS.creamLight, borderWidth: 1, borderColor: COLORS.border, borderRadius: 12, padding: 14, marginBottom: 16, gap: 10 },
  pickerTitle: { fontFamily: FONTS.bold, fontSize: 17, lineHeight: 23, color: COLORS.ink },
  dayBlock: { borderTopWidth: 1, borderTopColor: COLORS.border, paddingTop: 14, gap: 2 },
  kmRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 52, paddingHorizontal: 14, borderRadius: 8, backgroundColor: COLORS.creamLight, borderWidth: 1, borderColor: COLORS.border },
  kmText: { flex: 1, fontFamily: FONTS.bold, fontSize: 18, lineHeight: 24, color: COLORS.ink },
  kmHint: { fontFamily: FONTS.regular, fontSize: 16, lineHeight: 22, color: COLORS.muted, marginTop: 8 },
  totalRow: { fontFamily: FONTS.display, fontSize: 22, lineHeight: 28, color: COLORS.primaryDeep, marginTop: 6 },
  reviewRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  reviewIcon: { marginTop: 2 },
  reviewLabel: { fontFamily: FONTS.regular, fontSize: 15, lineHeight: 20, color: COLORS.muted },
  reviewValue: { fontFamily: FONTS.bold, fontSize: 17, lineHeight: 23, color: COLORS.ink },
  errorBox: { backgroundColor: COLORS.redBg, borderWidth: 1, borderColor: COLORS.red, borderRadius: 8, padding: 12, gap: 4 },
  error: { fontFamily: FONTS.bold, color: COLORS.red, fontSize: 16, lineHeight: 22 },
  pressed: { opacity: 0.7 },
});
