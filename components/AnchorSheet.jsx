// Anchor sheet: the event's organiser or Organisation Admin chooses who hosts the event on stage.
// Either the same anchors for every activity, or different ones for each activity (events with an
// activity plan). Only members of the event's organisation can be chosen. See lib/anchors.js.
import { Ionicons } from '@expo/vector-icons';
import { collection, getDocs, query, where } from 'firebase/firestore';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Brand, Radius } from '../constants/brand';
import { roleMeta } from '../constants/roles';
import { db } from '../firebaseConfig';
import { eventPlan, timeLabel } from '../lib/activityPlan';
import { ALL, ANCHORS_MAX, anchorsDiffer, anchorsOf, saveAnchors } from '../lib/anchors';
import { appAlert } from '../lib/dialog';
import Avatar from './Avatar';

// Saved anchors → { all: [person], a1: [person] }
const picksOf = (event) => {
  const byId = Object.fromEntries(anchorsOf(event).map((a) => [a.uid, a]));
  return Object.fromEntries(Object.entries(event.anchorOf || {}).map(([slot, ids]) => [slot, ids.map((u) => byId[u]).filter(Boolean)]));
};

export default function AnchorSheet({ event, onClose }) {
  const insets = useSafeAreaInsets();
  const plan = useMemo(() => eventPlan(event), [event]);
  const [members, setMembers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [term, setTerm] = useState('');
  const [differ, setDiffer] = useState(() => plan.length > 0 && anchorsDiffer(event));
  const [picks, setPicks] = useState(() => picksOf(event)); // both choices are kept while switching
  const [slot, setSlot] = useState(''); // the activity whose anchors are being chosen

  useEffect(() => {
    let alive = true;
    getDocs(query(collection(db, 'users'), where('orgId', '==', event.orgId)))
      .then((snap) => {
        if (!alive) return;
        const rows = snap.docs.map((d) => ({ uid: d.id, ...d.data() })).filter((m) => !['sysadmin', 'admin'].includes(m.role));
        rows.sort((a, b) => String(a.fullName || '').localeCompare(String(b.fullName || '')));
        setMembers(rows);
        // Someone who has left the organisation can't stay an anchor.
        const ids = new Set(rows.map((m) => m.uid));
        setPicks((prev) => Object.fromEntries(Object.entries(prev).map(([k, list]) => [k, list.filter((p) => ids.has(p.uid))])));
      })
      .catch((e) => { console.warn('Load members failed:', e?.message); if (alive) setFailed(true); })
      .finally(() => alive && setLoading(false));
    return () => { alive = false; };
  }, [event.orgId]);

  const open = differ ? plan.find((a) => a.id === slot) : null; // choosing for one activity
  const key = differ ? slot : ALL;
  const chosen = picks[key] || [];
  const choosing = !differ || !!open;
  const without = differ ? plan.filter((a) => !(picks[a.id] || []).length).length : 0;
  const t = term.trim().toLowerCase();
  const shown = members
    .filter((m) => !t || [m.fullName, m.department, m.instituteId, m.email].some((v) => String(v || '').toLowerCase().includes(t)))
    .sort((a, b) => Number(chosen.some((p) => p.uid === b.uid)) - Number(chosen.some((p) => p.uid === a.uid)));

  const toggle = (m) => {
    if (chosen.some((p) => p.uid === m.uid)) {
      setPicks({ ...picks, [key]: chosen.filter((p) => p.uid !== m.uid) });
    } else if (chosen.length >= ANCHORS_MAX) {
      appAlert('That is enough anchors', `You can choose up to ${ANCHORS_MAX} anchors${open ? ' for one activity' : ''}.`);
    } else {
      setPicks({ ...picks, [key]: [...chosen, { uid: m.uid, name: m.fullName || '', department: m.department || '' }] });
    }
  };

  const save = async () => {
    setSaving(true);
    try {
      const used = differ ? Object.fromEntries(plan.map((a) => [a.id, picks[a.id] || []])) : { [ALL]: picks[ALL] || [] };
      await saveAnchors(event.id, used);
      onClose();
      const any = Object.values(used).some((l) => l.length);
      appAlert('Anchors saved', any
        ? `They can now open "${event.title}" from Manage Events, see who performs and mark each one as completed.${differ && without ? ` ${without} activit${without === 1 ? 'y has' : 'ies have'} no anchor yet.` : ''}`
        : `"${event.title}" has no anchor now.`, undefined, { type: 'success' });
    } catch (e) {
      appAlert('Could not save', e?.code === 'permission-denied' ? 'You are not allowed to choose the anchors of this event.' : 'Check your connection and try again.');
    } finally {
      setSaving(false);
    }
  };

  const back = () => { setSlot(''); setTerm(''); };
  const namesIn = (id) => (picks[id] || []).map((p) => p.name || 'Member').join(', ');

  const renderMember = ({ item: m }) => {
    const on = chosen.some((p) => p.uid === m.uid);
    return (
      <TouchableOpacity style={[styles.member, on && styles.memberOn]} onPress={() => toggle(m)} activeOpacity={0.75} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={m.fullName || 'Member'}>
        <Avatar name={m.fullName} id={m.uid} size={36} />
        <View style={{ flex: 1 }}>
          <Text style={styles.name} numberOfLines={1}>{m.fullName || 'Member'}</Text>
          <Text style={styles.meta} numberOfLines={1}>{[roleMeta(m.role).label, m.department, m.instituteId].filter(Boolean).join(' · ')}</Text>
        </View>
        <Ionicons name={on ? 'checkmark-circle' : 'ellipse-outline'} size={23} color={on ? Brand.primary : Brand.borderStrong} />
      </TouchableOpacity>
    );
  };
  const renderActivity = ({ item: a }) => {
    const who = namesIn(a.id);
    return (
      <TouchableOpacity style={styles.activity} onPress={() => setSlot(a.id)} activeOpacity={0.75} accessibilityLabel={`Choose anchors for ${a.name}`}>
        <View style={{ flex: 1 }}>
          <Text style={styles.name} numberOfLines={1}>{a.name}</Text>
          <Text style={styles.meta} numberOfLines={1}>{timeLabel(a)}</Text>
          <View style={styles.who}>
            <Ionicons name="mic-outline" size={13} color={who ? Brand.primary : Brand.placeholder} />
            <Text style={[styles.whoText, !who && { color: Brand.placeholder }]} numberOfLines={2}>{who || 'No anchor yet'}</Text>
          </View>
        </View>
        <Text style={styles.link}>{who ? 'Change' : 'Choose'}</Text>
      </TouchableOpacity>
    );
  };

  return (
    <Modal transparent animationType="slide" visible onRequestClose={() => { if (saving) return; if (open) back(); else onClose(); }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Pressable style={styles.backdrop} onPress={() => !saving && onClose()} />
        <View style={[styles.sheet, { paddingBottom: 18 + insets.bottom }]}>
          <View style={styles.handle} />
          {open ? (
            <TouchableOpacity style={styles.backRow} onPress={back} hitSlop={8} accessibilityLabel="Back to activities">
              <Ionicons name="arrow-back" size={17} color={Brand.primary} />
              <Text style={styles.link}>All activities</Text>
            </TouchableOpacity>
          ) : null}
          <Text style={styles.title} numberOfLines={2}>{open ? `Anchors for ${open.name}` : 'Anchors'}</Text>
          <Text style={styles.sub} numberOfLines={3}>
            {open ? timeLabel(open) : `Choose who hosts "${event.title}". They see who performs, mark each one as completed and can download the list.`}
          </Text>

          {plan.length && !open ? (
            <View style={styles.modes}>
              {[[false, 'Same for all', 'One choice for every activity'], [true, 'Different', 'Choose for each activity']].map(([v, label, hint]) => (
                <TouchableOpacity key={label} style={[styles.mode, differ === v && styles.modeOn]} onPress={() => { setDiffer(v); setTerm(''); }} activeOpacity={0.8} accessibilityRole="radio" accessibilityState={{ checked: differ === v }}>
                  <Text style={[styles.modeText, differ === v && { color: Brand.primary }]}>{label}</Text>
                  <Text style={styles.modeHint}>{hint}</Text>
                </TouchableOpacity>
              ))}
            </View>
          ) : null}

          {choosing ? (
            <View style={styles.search}>
              <Ionicons name="search" size={16} color={Brand.placeholder} />
              <TextInput style={styles.input} placeholder="Search by name, department or ID" placeholderTextColor={Brand.placeholder} value={term} onChangeText={setTerm} autoCapitalize="none" autoCorrect={false} />
            </View>
          ) : null}
          {loading ? <ActivityIndicator color={Brand.primary} style={{ height: 160 }} /> : failed ? (
            <Text style={styles.empty}>Could not load the members. Close this and try again.</Text>
          ) : choosing ? (
            <FlatList key="members" style={styles.list} data={shown} keyExtractor={(m) => m.uid} renderItem={renderMember} keyboardShouldPersistTaps="handled"
              ListEmptyComponent={<Text style={styles.empty}>{term ? 'No member matches your search.' : `No members in ${event.orgName || 'your organisation'} yet.`}</Text>} />
          ) : <FlatList key="activities" style={styles.list} data={plan} keyExtractor={(a) => a.id} renderItem={renderActivity} />}

          <View style={styles.actions}>
            {open ? (
              <TouchableOpacity style={[styles.btn, styles.primary]} onPress={back}><Text style={[styles.btnText, { color: '#fff' }]}>Done{chosen.length ? ` (${chosen.length})` : ''}</Text></TouchableOpacity>
            ) : (
              <>
                <TouchableOpacity style={[styles.btn, styles.ghost]} onPress={onClose} disabled={saving}><Text style={[styles.btnText, { color: Brand.textMuted }]}>Cancel</Text></TouchableOpacity>
                <TouchableOpacity style={[styles.btn, styles.primary, (loading || failed) && { opacity: 0.5 }]} onPress={save} disabled={saving || loading || failed}>
                  {saving ? <ActivityIndicator color="#fff" /> : <Text style={[styles.btnText, { color: '#fff' }]}>Save anchors</Text>}
                </TouchableOpacity>
              </>
            )}
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: Brand.overlay },
  sheet: { backgroundColor: Brand.surface, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, paddingTop: 10, maxHeight: '90%' },
  handle: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: Brand.borderStrong, marginBottom: 14 },
  backRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginBottom: 8, alignSelf: 'flex-start' },
  title: { fontSize: 20, fontWeight: '800', color: Brand.text },
  sub: { fontSize: 13.5, color: Brand.textSubtle, marginTop: 2, marginBottom: 12, lineHeight: 19 },
  modes: { flexDirection: 'row', gap: 8, marginBottom: 10 },
  mode: { flex: 1, borderWidth: 1.5, borderColor: Brand.border, borderRadius: Radius.md, paddingVertical: 10, paddingHorizontal: 12 },
  modeOn: { borderColor: Brand.primary, backgroundColor: Brand.primarySoft },
  modeText: { fontSize: 14.5, fontWeight: '800', color: Brand.text },
  modeHint: { fontSize: 12, color: Brand.textSubtle, marginTop: 1 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1.5, borderColor: Brand.inputBorder, borderRadius: Radius.md, paddingHorizontal: 12, marginBottom: 8 },
  input: { flex: 1, paddingVertical: 10, fontSize: 14.5, color: Brand.text },
  list: { maxHeight: 360, flexShrink: 1 },
  member: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 8, borderRadius: Radius.md, marginBottom: 4 },
  memberOn: { backgroundColor: Brand.primarySoft },
  name: { fontSize: 14.5, fontWeight: '700', color: Brand.text },
  meta: { fontSize: 12, color: Brand.textSubtle, marginTop: 1 },
  activity: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderColor: Brand.border, borderRadius: Radius.md, padding: 12, marginBottom: 8 },
  who: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 5 },
  whoText: { flexShrink: 1, fontSize: 13, fontWeight: '600', color: Brand.primary },
  link: { fontSize: 13, fontWeight: '800', color: Brand.primary },
  empty: { textAlign: 'center', color: Brand.textSubtle, paddingVertical: 30, fontSize: 13.5 },
  actions: { flexDirection: 'row', gap: 10, marginTop: 14 },
  btn: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 13, borderRadius: Radius.md },
  ghost: { backgroundColor: Brand.surfaceAlt },
  primary: { backgroundColor: Brand.primary },
  btnText: { fontSize: 15, fontWeight: '700' },
});
