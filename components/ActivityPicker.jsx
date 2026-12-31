// Activities of an event with an activity plan, on phones: the list on the event page and the sheet
// where activities (and teams) are chosen. State and rules: hooks/useActivityPicker.js.
import { Ionicons } from '@expo/vector-icons';
import { ActivityIndicator, KeyboardAvoidingView, Modal, Pressable, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Brand, Radius } from '../constants/brand';
import { POSITION_META, winnersAt } from '../constants/rewards';
import { detailsOf } from '../lib/activityDetails';
import { modeLabel, timeLabel } from '../lib/activityPlan';
import { DetailInputs, DetailLines } from './ActivityDetails';

const dayName = (d) => d.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });
const spots = (left) => (left === null ? '' : left ? `${left} spot${left !== 1 ? 's' : ''} left` : 'Full');

function Facts({ row }) {
  const { a, left } = row;
  return (
    <>
      <Text style={styles.time}>{timeLabel(a)}</Text>
      <Text style={styles.sub}>{[modeLabel(a), a.venue, spots(left)].filter(Boolean).join(' · ')}</Text>
    </>
  );
}

const Day = ({ date }) => (date ? <Text style={styles.day}>{dayName(date)}</Text> : null);

export function ActivityList({ event, rows, uid }) {
  return rows.map((row) => {
    const { a, join } = row;
    const done = event.activityResults?.[a.id];
    const places = [1, 2, 3].filter((p) => winnersAt(done?.results, p).length);
    return (
      <View key={a.id}>
        <Day date={row.day} />
        <View style={[styles.item, join && styles.itemMine]}>
          <View style={styles.head}>
            <Text style={styles.name}>{a.name}</Text>
            {join ? (
              <View style={styles.mine}>
                <Ionicons name="checkmark-circle" size={13} color={Brand.success} />
                <Text style={styles.mineText}>{join.teamName ? `Team ${join.teamName}` : 'Joined'}</Text>
              </View>
            ) : null}
          </View>
          <Facts row={row} />
          {join ? <DetailLines items={detailsOf(join, a.name)} /> : null}
          {done ? (
            <View style={styles.winners}>
              {places.length ? places.map((p) => (
                <Text key={p} style={styles.winner}>
                  {POSITION_META[p].medal} {winnersAt(done.results, p).map((w) => `${w.teamName ? `Team ${w.teamName}` : w.name}${(w.memberIds || []).includes(uid) ? ' (you)' : ''}`).join(', ')}
                </Text>
              )) : <Text style={styles.sub}>Results are out. Everyone got a participation certificate.</Text>}
            </View>
          ) : null}
        </View>
      </View>
    );
  });
}

function Option({ on, disabled, title, sub, bad, onPress }) {
  return (
    <TouchableOpacity style={[styles.option, on && styles.optionOn]} onPress={onPress} disabled={disabled} activeOpacity={0.8} accessibilityRole="radio" accessibilityState={{ checked: on, disabled: !!disabled }}>
      <Ionicons name={on ? 'radio-button-on' : 'radio-button-off'} size={18} color={on ? Brand.primary : Brand.placeholder} />
      <View style={{ flex: 1 }}>
        <Text style={[styles.optionText, disabled && { color: Brand.textSubtle }]}>{title}</Text>
        {sub ? <Text style={[styles.sub, bad && { color: Brand.error }]}>{sub}</Text> : null}
      </View>
    </TouchableOpacity>
  );
}

export default function ActivityPicker({ picker }) {
  const insets = useSafeAreaInsets();
  const { rows, picked, several } = picker;
  return (
    <Modal animationType="slide" transparent visible={picker.open} onRequestClose={picker.close}>
      <KeyboardAvoidingView style={styles.backdrop} behavior="padding">
        <Pressable style={{ flex: 1 }} onPress={picker.close} accessibilityLabel="Close" />
        <View style={[styles.sheet, { paddingBottom: 16 + insets.bottom }]}>
          <View style={styles.handle} />
          <Text style={styles.title}>{several ? 'Choose activities' : 'Choose an activity'}</Text>
          <Text style={styles.subtitle}>{several ? 'Pick as many as you like. Two at the same time can’t be picked together.' : 'You can take part in one activity of this event.'}</Text>
          <ScrollView style={{ flexShrink: 1 }} keyboardShouldPersistTaps="handled">
            {rows.map((row) => {
              const { a, join, on, reason } = row;
              const off = !!join || !!reason;
              return (
                <View key={a.id}>
                  <Day date={row.day} />
                  <View style={[styles.item, on && styles.itemOn, off && styles.itemOff]}>
                    <TouchableOpacity style={styles.pick} onPress={() => picker.toggle(a)} disabled={off || picker.busy} activeOpacity={0.8} accessibilityRole={several ? 'checkbox' : 'radio'} accessibilityLabel={a.name} accessibilityState={{ checked: on || !!join, disabled: off }}>
                      <Ionicons
                        name={join ? 'checkmark-circle' : several ? (on ? 'checkbox' : 'square-outline') : (on ? 'radio-button-on' : 'radio-button-off')}
                        size={22}
                        color={join ? Brand.success : on ? Brand.primary : Brand.placeholder}
                      />
                      <View style={{ flex: 1 }}>
                        <Text style={styles.name}>{a.name}</Text>
                        <Facts row={row} />
                        {join ? <Text style={[styles.reason, { color: Brand.success }]}>Joined{join.teamName ? ` with Team ${join.teamName}` : ''}</Text> : null}
                        {!join && reason && reason !== 'Full' ? <Text style={styles.reason}>{reason}</Text> : null}
                      </View>
                    </TouchableOpacity>
                    {on && a.mode !== 'solo' ? (
                      <View style={styles.teams}>
                        {a.mode === 'both' ? <Option on={row.choice === 'alone'} title="Alone" onPress={() => picker.choose(a, 'alone')} /> : null}
                        {row.teams.map((t) => (
                          <Option
                            key={t.id} on={row.choice === t.id} disabled={!!t.problem} bad={!!t.problem} title={`Team ${t.name}`} onPress={() => picker.choose(a, t.id)}
                            sub={t.problem || `${t.size} member${t.size !== 1 ? 's' : ''}${t.waiting ? `. ${t.waiting} invited but not accepted yet, they won’t be included` : ''}`}
                          />
                        ))}
                        <TouchableOpacity style={styles.create} onPress={() => picker.createTeam(a)} hitSlop={6}>
                          <Ionicons name="add-circle-outline" size={18} color={Brand.primary} />
                          <Text style={styles.createText}>Create a new team</Text>
                        </TouchableOpacity>
                      </View>
                    ) : null}
                    {on ? <DetailInputs activity={a.name} values={row.answers} missing={row.missing} onChange={picker.answer} team={!!row.choice && row.choice !== 'alone'} disabled={picker.busy} /> : null}
                    {row.error ? <Text style={styles.error}>{row.error}</Text> : null}
                  </View>
                </View>
              );
            })}
          </ScrollView>
          {picker.problem ? <Text style={[styles.error, { textAlign: 'center' }]}>{picker.problem}</Text> : null}
          <TouchableOpacity style={[styles.button, (!picked.length || picker.busy) && { opacity: 0.5 }]} onPress={picker.confirm} disabled={!picked.length || picker.busy} activeOpacity={0.85}>
            {picker.busy ? <ActivityIndicator color={Brand.onPrimary} /> : <Text style={styles.buttonText}>{picked.length > 1 ? `Join ${picked.length} activities` : 'Join activity'}</Text>}
          </TouchableOpacity>
          <TouchableOpacity style={styles.cancel} onPress={picker.close} disabled={picker.busy}><Text style={styles.cancelText}>Cancel</Text></TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  day: { fontSize: 13, fontWeight: '800', color: Brand.textMuted, marginTop: 10, marginBottom: 8 },
  item: { borderWidth: 1, borderColor: Brand.border, borderRadius: Radius.md, padding: 12, marginBottom: 8, backgroundColor: Brand.surface },
  itemMine: { borderColor: Brand.success },
  itemOn: { borderColor: Brand.primary, backgroundColor: Brand.primarySoft },
  itemOff: { backgroundColor: Brand.surfaceAlt },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  name: { fontSize: 15.5, fontWeight: '700', color: Brand.text, flexShrink: 1 },
  time: { fontSize: 13, color: Brand.textMuted, marginTop: 3, fontWeight: '600' },
  sub: { fontSize: 12.5, color: Brand.textSubtle, marginTop: 2 },
  mine: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: Brand.successSoft, borderRadius: Radius.pill, paddingHorizontal: 9, paddingVertical: 4, flexShrink: 1 },
  mineText: { fontSize: 12, fontWeight: '700', color: Brand.success, flexShrink: 1 },
  winners: { marginTop: 8, paddingTop: 8, borderTopWidth: 1, borderTopColor: Brand.border, gap: 3 },
  winner: { fontSize: 13.5, fontWeight: '600', color: Brand.text },
  backdrop: { flex: 1, backgroundColor: Brand.overlay, justifyContent: 'flex-end' },
  sheet: { maxHeight: '88%', backgroundColor: Brand.surface, borderTopLeftRadius: 26, borderTopRightRadius: 26, paddingHorizontal: 18, paddingTop: 10 },
  handle: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: Brand.borderStrong, marginBottom: 14 },
  title: { fontSize: 20, fontWeight: '800', color: Brand.text, textAlign: 'center' },
  subtitle: { fontSize: 13.5, color: Brand.textSubtle, textAlign: 'center', marginTop: 4, marginBottom: 12 },
  pick: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  reason: { fontSize: 12.5, fontWeight: '700', color: Brand.warning, marginTop: 4 },
  teams: { marginTop: 10, gap: 6 },
  option: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, borderRadius: Radius.md, borderWidth: 1, borderColor: Brand.border, backgroundColor: Brand.surface },
  optionOn: { borderColor: Brand.primary },
  optionText: { fontSize: 14, fontWeight: '600', color: Brand.text },
  create: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 8, paddingHorizontal: 10 },
  createText: { color: Brand.primary, fontWeight: '700', fontSize: 14 },
  error: { color: Brand.error, fontSize: 13, fontWeight: '600', marginTop: 8 },
  button: { backgroundColor: Brand.primary, borderRadius: Radius.md, paddingVertical: 15, alignItems: 'center', marginTop: 12 },
  buttonText: { color: Brand.onPrimary, fontSize: 16, fontWeight: '700' },
  cancel: { alignItems: 'center', paddingVertical: 12 },
  cancelText: { color: Brand.textMuted, fontWeight: '700', fontSize: 15 },
});
