// Create Event → Activities: one card per activity with its time, solo / team setting, venue and
// limit. Cards open one at a time; a closed card shows a summary. See lib/activityPlan.js.
import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Brand } from '../constants/brand';
import { detailFields } from '../lib/activityDetails';
import { MODES, clashesWith, endProblem, modeLabel, suggestTime, timeLabel, withMode } from '../lib/activityPlan';
import { MAX_TEAM } from '../lib/teams';
import ChipSelect from './ChipSelect';
import DateTimeField from './DateTimeField';
import Stepper from './Stepper';

const INK = '#1F1A3D';
const MODE_OPTIONS = Object.entries(MODES).map(([value, m]) => ({ value, ...m }));

export default function ActivityPlanEditor({ plan, onChange, errors, eventStart, eventEnd, venue, severalAllowed }) {
  const [openName, setOpenName] = useState(plan[0]?.name);
  const set = (name, patch) => onChange(plan.map((a) => (a.name === name ? { ...a, ...patch } : a)));
  const setStart = (a, start) => {
    // Keep the length when the start moves past the end.
    const end = a.end > start ? a.end : new Date(start.getTime() + Math.max(36e5, a.end - a.start));
    set(a.name, { start, end });
  };
  const left = plan.filter((a) => !a.start).length;

  return (
    <View>
      <View style={styles.info}>
        <Ionicons name="time-outline" size={16} color={Brand.primary} />
        <Text style={styles.infoText}>
          Event: {timeLabel({ start: eventStart, end: eventEnd })}. {left ? `${left} of ${plan.length} still need a time.` : 'Every activity has a time.'}
        </Text>
      </View>
      {plan.map((a) => {
        const open = a.name === openName;
        const error = errors?.[a.name];
        const same = clashesWith(a, plan);
        return (
          <View key={a.name} style={[styles.card, error && { borderColor: Brand.error }]}>
            <TouchableOpacity
              style={styles.head}
              onPress={() => setOpenName(open ? null : a.name)}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityState={{ expanded: open }}
              accessibilityLabel={`${a.name}, ${modeLabel(a)}, ${timeLabel(a)}`}
            >
              <View style={styles.icon}><Ionicons name={MODES[a.mode].icon} size={17} color={Brand.primary} /></View>
              <View style={{ flex: 1 }}>
                <Text style={styles.name} numberOfLines={1}>{a.name}</Text>
                <Text style={[styles.sub, !a.start && { color: Brand.warning }]}>{modeLabel(a)} · {timeLabel(a)}</Text>
              </View>
              <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={Brand.textSubtle} />
            </TouchableOpacity>
            {error && !(open && error === endProblem(a)) ? <Text style={styles.error}>{error}</Text> : null}

            {open ? (
              <View style={styles.body}>
                {detailFields(a.name).length ? <Text style={[styles.hint, { marginBottom: 10 }]}>Participants will be asked for: {detailFields(a.name).map((f) => f.label.toLowerCase()).join(', ')}.</Text> : null}
                <Text style={styles.label}>Take part as</Text>
                <ChipSelect size="sm" options={MODE_OPTIONS} value={a.mode} onChange={(mode) => set(a.name, withMode(a, mode))} style={{ marginBottom: 14 }} />
                {a.mode !== 'solo' ? (
                  <View style={{ marginBottom: 14 }}>
                    <View style={styles.steppers}>
                      {a.mode === 'team' ? (
                        <Stepper label="Minimum" value={a.min} min={2} max={MAX_TEAM} onChange={(v) => set(a.name, { min: v, max: Math.max(v, a.max) })} />
                      ) : null}
                      <Stepper label="Maximum" value={a.max} min={2} max={MAX_TEAM} onChange={(v) => set(a.name, { max: v, min: Math.min(v, a.min) })} />
                    </View>
                    <Text style={styles.hint}>
                      {a.mode === 'both' ? `One person can join alone, without a team name, or bring a team of 2 to ${a.max}.` : 'People in one team, including the leader.'}
                    </Text>
                  </View>
                ) : null}

                {a.start ? (
                  <>
                    <DateTimeField label="Starts" icon="play-circle-outline" value={a.start} minimumDate={eventStart} onChange={(d) => setStart(a, d)} />
                    <DateTimeField label="Ends" icon="flag-outline" accent={Brand.accent} value={a.end} error={endProblem(a)} minimumDate={a.start} onChange={(end) => set(a.name, { end })} />
                  </>
                ) : (
                  <TouchableOpacity style={styles.timeBtn} onPress={() => set(a.name, suggestTime(plan, eventStart, eventEnd))} activeOpacity={0.85}>
                    <Ionicons name="time-outline" size={18} color={Brand.primary} />
                    <Text style={styles.timeBtnText}>Set the time</Text>
                  </TouchableOpacity>
                )}
                {same.length ? (
                  <View style={styles.clash}>
                    <Ionicons name="information-circle-outline" size={16} color={Brand.info} />
                    <Text style={styles.clashText}>
                      Same time as {same.map((b) => b.name).join(', ')}.{severalAllowed ? ' A participant can join only one of them.' : ''}
                    </Text>
                  </View>
                ) : null}

                <Text style={styles.label}>Venue (optional)</Text>
                <TextInput style={styles.input} value={a.venue} onChangeText={(t) => set(a.name, { venue: t })} maxLength={80} placeholder={venue ? `Same as the event: ${venue}` : 'Same as the event'} placeholderTextColor={Brand.placeholder} selectionColor={Brand.primary} accessibilityLabel={`${a.name} venue`} />
                <Text style={styles.label}>Limit for this activity (optional)</Text>
                <TextInput style={[styles.input, { marginBottom: 2 }]} value={a.limit} onChangeText={(t) => set(a.name, { limit: t.replace(/[^0-9]/g, '') })} keyboardType="number-pad" maxLength={6} placeholder="No limit" placeholderTextColor={Brand.placeholder} selectionColor={Brand.primary} accessibilityLabel={`${a.name} limit`} />
                <Text style={styles.hint}>Counts people, so a team of 4 takes 4 places.</Text>
              </View>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  info: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12, marginBottom: 10, borderRadius: 14, backgroundColor: Brand.primarySoft },
  infoText: { flex: 1, fontSize: 12.5, lineHeight: 18, fontWeight: '600', color: Brand.textMuted },
  card: { backgroundColor: '#FFFFFF', borderRadius: 18, borderWidth: 1.5, borderColor: '#ECE8F6', marginBottom: 10 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12 },
  icon: { width: 38, height: 38, borderRadius: 12, backgroundColor: '#EFEBFF', alignItems: 'center', justifyContent: 'center' },
  name: { fontSize: 15.5, fontWeight: '800', color: INK },
  sub: { fontSize: 12.5, lineHeight: 18, color: Brand.textSubtle, marginTop: 1 },
  error: { color: Brand.error, fontSize: 12.5, fontWeight: '600', marginHorizontal: 14, marginBottom: 10 },
  body: { paddingHorizontal: 14, paddingTop: 14, paddingBottom: 14, borderTopWidth: 1, borderTopColor: '#ECE8F6' },
  label: { fontSize: 13, fontWeight: '700', color: INK, marginBottom: 8, marginLeft: 2 },
  hint: { color: Brand.textSubtle, fontSize: 12, marginTop: 6, marginLeft: 2 },
  steppers: { flexDirection: 'row', gap: 10 },
  timeBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 48, marginBottom: 14, borderRadius: 14, borderWidth: 1.5, borderStyle: 'dashed', borderColor: Brand.primary, backgroundColor: '#F8F6FE' },
  timeBtnText: { fontSize: 14.5, fontWeight: '700', color: Brand.primary },
  clash: { flexDirection: 'row', gap: 8, padding: 10, marginBottom: 14, borderRadius: 12, backgroundColor: Brand.infoSoft },
  clashText: { flex: 1, fontSize: 12.5, lineHeight: 18, color: Brand.info, fontWeight: '600' },
  input: { backgroundColor: '#F8F6FE', paddingHorizontal: 14, paddingVertical: 12, borderRadius: 14, fontSize: 15, color: INK, borderWidth: 1.5, borderColor: '#E6E1F7', marginBottom: 14 },
});
