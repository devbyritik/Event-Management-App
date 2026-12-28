// Event team sheet — the Organisation Admin chooses which members of the organisation run
// the event's internal work: Teachers (faculty in charge) and Volunteers.
// Everyone picked here can open the event in Manage Events, see / export participants and
// scan QR tickets. Someone registered as a participant can't be added. See lib/eventCrew.js.
import { Ionicons } from '@expo/vector-icons';
import { collection, getDocs, query, where } from 'firebase/firestore';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Brand, Radius } from '../constants/brand';
import { roleMeta } from '../constants/roles';
import { db } from '../firebaseConfig';
import { CREW_KINDS, CREW_MAX, crewOf, loadParticipantIds, saveEventCrew } from '../lib/eventCrew';
import { appAlert } from '../lib/dialog';
import Avatar from './Avatar';

const KIND_ORDER = ['teacher', 'volunteer'];

export default function EventCrewSheet({ event, onClose }) {
  const [members, setMembers] = useState([]);
  const [loading, setLoading] = useState(!!event.orgId);
  const [participants, setParticipants] = useState(() => new Set()); // uids registered for the event
  const [saving, setSaving] = useState(false);
  const [term, setTerm] = useState('');
  const [show, setShow] = useState('all'); // all | teacher | volunteer
  // uid → { uid, name, kind, department }
  const [crew, setCrew] = useState(() => Object.fromEntries(crewOf(event).map((s) => [s.uid, s])));

  // ONLY members of the event's own organisation (never other organisations, external users
  // or System Admins). The rules let every signed-in user read profiles.
  useEffect(() => {
    let alive = true;
    if (!event.orgId) return undefined;
    Promise.all([
      getDocs(query(collection(db, 'users'), where('orgId', '==', event.orgId))),
      loadParticipantIds(event.id),
    ])
      .then(([snap, registered]) => {
        if (!alive) return;
        setParticipants(registered);
        const rows = snap.docs
          .map((d) => ({ uid: d.id, ...d.data() }))
          .filter((m) => m.orgId === event.orgId && !['sysadmin', 'admin'].includes(m.role));
        rows.sort((a, b) => String(a.fullName || '').localeCompare(String(b.fullName || '')));
        setMembers(rows);
        // Someone who has left the organisation can't stay on the team.
        const ids = new Set(rows.map((m) => m.uid));
        setCrew((prev) => Object.fromEntries(Object.entries(prev).filter(([uid]) => ids.has(uid))));
      })
      .catch((e) => {
        console.error('Load members failed:', e);
        appAlert('Error', 'Could not load the members of your organisation.');
      })
      .finally(() => alive && setLoading(false));
    return () => { alive = false; };
  }, [event.orgId, event.id]);

  const counts = useMemo(() => {
    const list = Object.values(crew);
    return { teacher: list.filter((s) => s.kind === 'teacher').length, volunteer: list.filter((s) => s.kind === 'volunteer').length };
  }, [crew]);
  const total = counts.teacher + counts.volunteer;

  // Picked people first, then everyone else; filtered by the search box / chip.
  const shown = useMemo(() => {
    const t = term.trim().toLowerCase();
    return members
      .filter((m) => m.uid !== event.organizerId)
      .filter((m) => (show === 'all' ? true : crew[m.uid]?.kind === show))
      .filter((m) => !t || [m.fullName, m.department, m.instituteId, m.email].some((v) => String(v || '').toLowerCase().includes(t)))
      .sort((a, b) => Number(!!crew[b.uid]) - Number(!!crew[a.uid]));
  }, [members, term, show, crew, event.organizerId]);

  const setKind = (m, kind) => {
    setCrew((prev) => {
      const next = { ...prev };
      if (next[m.uid]?.kind === kind) {
        delete next[m.uid]; // tap the selected chip again to remove
      } else {
        if (!next[m.uid] && Object.keys(next).length >= CREW_MAX) {
          appAlert('Team is full', `An event can have up to ${CREW_MAX} teachers and event co-ordinators.`);
          return prev;
        }
        next[m.uid] = { uid: m.uid, name: m.fullName || '', kind, department: m.department || '' };
      }
      return next;
    });
  };

  const save = async () => {
    setSaving(true);
    try {
      // Someone may have registered while this sheet was open.
      const before = new Set(crewOf(event).map((s) => s.uid));
      const added = Object.values(crew).filter((s) => !before.has(s.uid));
      if (added.length) {
        const registered = await loadParticipantIds(event.id);
        const clash = added.filter((s) => registered.has(s.uid));
        if (clash.length) {
          setParticipants(registered);
          setCrew((prev) => Object.fromEntries(Object.entries(prev).filter(([uid]) => !clash.some((s) => s.uid === uid))));
          appAlert('Already a participant', `${clash.map((s) => s.name || 'A member').join(', ')} registered for this event, so they were not added to the team. Check the list and save again.`, undefined, { type: 'warning' });
          return;
        }
      }
      const list = Object.values(crew).sort((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind) || a.name.localeCompare(b.name));
      await saveEventCrew(event.id, list, event.idCardEditors);
      onClose();
      appAlert('Event team saved', total
        ? `${counts.teacher} teacher${counts.teacher !== 1 ? 's' : ''} and ${counts.volunteer} event co-ordinator${counts.volunteer !== 1 ? 's' : ''} can now manage "${event.title}" — participants, exports and QR check-in.`
        : `No teachers or event co-ordinators are assigned to "${event.title}".`, undefined, { type: 'success' });
    } catch (e) {
      appAlert('Error', 'Could not save the event team. ' + e.message);
    } finally {
      setSaving(false);
    }
  };

  const renderMember = ({ item: m }) => {
    const picked = crew[m.uid]?.kind;
    const meta = [roleMeta(m.role).label, m.department].filter(Boolean).join(' · ');
    const isParticipant = participants.has(m.uid);
    return (
      <View style={[styles.member, picked && styles.memberPicked]}>
        <Avatar name={m.fullName} id={m.uid} size={36} />
        <View style={styles.memberBody}>
          <Text style={styles.memberName} numberOfLines={1}>{m.fullName || 'Member'}</Text>
          <Text style={styles.memberMeta} numberOfLines={1}>{meta}</Text>
          {isParticipant ? <Text style={styles.memberNote} numberOfLines={1}>Registered as participant</Text> : null}
        </View>
        <View style={styles.kindRow}>
          {(isParticipant && !picked ? [] : KIND_ORDER).map((k) => {
            const on = picked === k;
            const look = CREW_KINDS[k];
            return (
              <TouchableOpacity
                key={k}
                onPress={() => setKind(m, k)}
                style={[styles.kindChip, on && { backgroundColor: look.color, borderColor: look.color }]}
                activeOpacity={0.8}
                accessibilityLabel={`${on ? 'Remove' : 'Make'} ${m.fullName || 'member'} ${look.label}`}
              >
                <Ionicons name={on ? 'checkmark' : look.icon} size={12} color={on ? '#fff' : look.color} />
                <Text style={[styles.kindText, { color: on ? '#fff' : look.color }]}>{look.short || look.label}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>
    );
  };

  const FILTERS = [
    { value: 'all', label: `All members (${Math.max(0, members.length - (members.some((m) => m.uid === event.organizerId) ? 1 : 0))})` },
    { value: 'teacher', label: `Teachers (${counts.teacher})` },
    { value: 'volunteer', label: `Co-ordinators (${counts.volunteer})` },
  ];

  return (
    <Modal transparent animationType="slide" visible onRequestClose={() => !saving && onClose()}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Pressable style={styles.backdrop} onPress={() => !saving && onClose()} />
        <View style={styles.sheet}>
          <View style={styles.sheetHandle} />
          <Text style={styles.sheetTitle}>Event team</Text>
          <Text style={styles.sheetSub} numberOfLines={2}>
            {`Choose the teachers and event co-ordinators who run "${event.title}". They can see participants, export the list and scan QR tickets.`}
          </Text>
          <View style={styles.orgLine}>
            <Ionicons name="business-outline" size={13} color={Brand.primary} />
            <Text style={styles.orgLineText} numberOfLines={1}>Only members of {event.orgName || 'your organisation'}</Text>
          </View>

          <View style={styles.searchBox}>
            <Ionicons name="search" size={16} color={Brand.placeholder} />
            <TextInput
              style={styles.searchInput}
              placeholder="Search by name, department or ID"
              placeholderTextColor={Brand.placeholder}
              value={term}
              onChangeText={setTerm}
              autoCapitalize="none"
              autoCorrect={false}
            />
          </View>
          <View style={styles.filterRow}>
            {FILTERS.map((f) => (
              <TouchableOpacity key={f.value} onPress={() => setShow(f.value)} style={[styles.filter, show === f.value && styles.filterOn]} activeOpacity={0.8}>
                <Text style={[styles.filterText, show === f.value && styles.filterTextOn]} numberOfLines={1}>{f.label}</Text>
              </TouchableOpacity>
            ))}
          </View>

          {loading ? (
            <ActivityIndicator color={Brand.primary} style={{ height: 160 }} />
          ) : (
            <FlatList
              style={{ maxHeight: 380 }}
              data={shown}
              keyExtractor={(m) => m.uid}
              renderItem={renderMember}
              keyboardShouldPersistTaps="handled"
              ListEmptyComponent={(
                <Text style={styles.empty}>
                  {show === 'all' ? (term ? 'No member matches your search.' : `No members in ${event.orgName || 'your organisation'} yet.`) : `No ${CREW_KINDS[show].plural.toLowerCase()} chosen yet.`}
                </Text>
              )}
            />
          )}

          <View style={styles.sheetActions}>
            <TouchableOpacity style={[styles.btn, styles.btnGhost]} onPress={onClose} disabled={saving}>
              <Text style={[styles.btnText, { color: Brand.textMuted }]}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.btn, styles.btnPrimary]} onPress={save} disabled={saving || loading}>
              {saving ? <ActivityIndicator color="#fff" /> : <Text style={[styles.btnText, { color: '#fff' }]}>Save team{total ? ` (${total})` : ''}</Text>}
            </TouchableOpacity>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: Brand.overlay },
  sheet: { backgroundColor: Brand.surface, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, paddingTop: 10, paddingBottom: 30 },
  sheetHandle: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: Brand.borderStrong, marginBottom: 14 },
  sheetTitle: { fontSize: 20, fontWeight: '800', color: Brand.text },
  sheetSub: { fontSize: 13.5, color: Brand.textSubtle, marginTop: 2, marginBottom: 12, lineHeight: 19 },
  orgLine: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: -4, marginBottom: 10 },
  orgLineText: { flexShrink: 1, fontSize: 12.5, fontWeight: '700', color: Brand.primary },
  searchBox: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1.5, borderColor: Brand.inputBorder, borderRadius: Radius.md, paddingHorizontal: 12 },
  searchInput: { flex: 1, paddingVertical: 10, fontSize: 14.5, color: Brand.text },
  filterRow: { flexDirection: 'row', gap: 6, marginTop: 10, marginBottom: 8 },
  filter: { flexShrink: 1, paddingHorizontal: 10, paddingVertical: 6, borderRadius: Radius.pill, backgroundColor: Brand.surfaceAlt },
  filterOn: { backgroundColor: Brand.primary },
  filterText: { fontSize: 12, fontWeight: '700', color: Brand.textMuted },
  filterTextOn: { color: Brand.onPrimary },
  member: { flexDirection: 'row', alignItems: 'center', paddingVertical: 8, paddingHorizontal: 8, borderRadius: Radius.md, marginBottom: 4 },
  memberPicked: { backgroundColor: Brand.primarySoft },
  memberBody: { flex: 1, marginLeft: 10, marginRight: 6 },
  memberName: { fontSize: 14.5, fontWeight: '700', color: Brand.text },
  memberMeta: { fontSize: 12, color: Brand.textSubtle, marginTop: 1 },
  memberNote: { fontSize: 11.5, fontWeight: '700', color: Brand.warning, marginTop: 1 },
  kindRow: { flexDirection: 'row', gap: 5 },
  kindChip: { flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 8, paddingVertical: 5, borderRadius: Radius.pill, borderWidth: 1.2, borderColor: Brand.border, backgroundColor: Brand.surface },
  kindText: { fontSize: 11, fontWeight: '800' },
  empty: { textAlign: 'center', color: Brand.textSubtle, paddingVertical: 30, fontSize: 13.5 },
  sheetActions: { flexDirection: 'row', gap: 10, marginTop: 14 },
  btn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingVertical: 13, borderRadius: Radius.md },
  btnGhost: { backgroundColor: Brand.surfaceAlt },
  btnPrimary: { backgroundColor: Brand.primary },
  btnText: { fontSize: 15, fontWeight: '700' },
});
