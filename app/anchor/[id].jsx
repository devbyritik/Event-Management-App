// Anchor list of an event (id = event id): who performs, in the order of the programme. For the
// event's anchors (only the activities they host), its organiser and admins. Each performance is
// marked as completed, and the list (as filtered) downloads as Excel, CSV or PDF. See lib/anchors.js.
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { collection, doc, onSnapshot, query, where } from 'firebase/firestore';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Keyboard, Linking, Modal, Platform, Pressable, ScrollView, SectionList, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import TextTabs from '../../components/TextTabs';
import { Brand, HeaderOptions, Radius } from '../../constants/brand';
import { formatDateTime, toDate } from '../../constants/rewards';
import { useAuth } from '../../context/Authcontext';
import { db } from '../../firebaseConfig';
import useNow from '../../hooks/useNow';
import { eventPlan, timeLabel } from '../../lib/activityPlan';
import { arrivedLabel, buildPerformances, canMarkNow, canOpenAnchorList, exportPerformances, hostsActivity, markPerformance } from '../../lib/anchors';
import { appAlert } from '../../lib/dialog';
import { loadProfiles, profileIdsOf } from '../../lib/participants';
import { eventTicketsQuery } from '../../lib/tickets';

const timeOf = (v) => toDate(v)?.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }) || '';
const rowsIn = (snap) => snap.docs.map((d) => ({ id: d.id, ...d.data({ serverTimestamps: 'estimate' }) }));
const FORMATS = [
  { key: 'xlsx', label: 'Excel', hint: 'Opens in Excel or Google Sheets', icon: 'grid-outline', color: Brand.success },
  { key: 'csv', label: 'CSV', hint: 'Plain table for any app', icon: 'document-text-outline', color: Brand.primary },
  { key: 'pdf', label: 'PDF', hint: 'Ready to print', icon: 'print-outline', color: Brand.error },
];
const STATUS = { all: 'All', pending: 'Pending', done: 'Completed' };

const Info = ({ label, value, onPress }) => (value ? (
  <View style={styles.info}>
    <Text style={styles.infoLabel}>{label}</Text>
    <Text style={[styles.infoValue, onPress && { color: Brand.primary }]} onPress={onPress} selectable={!onPress}>{value}</Text>
  </View>
) : null);

// Small sheet from the bottom (activity filter, export).
const Sheet = ({ visible, title, sub, onClose, bottom, children }) => (
  <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
    <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close" />
    <View style={[styles.sheet, { paddingBottom: 16 + bottom }]}>
      <View style={styles.handle} />
      <Text style={styles.sheetTitle}>{title}</Text>
      {sub ? <Text style={styles.sub}>{sub}</Text> : null}
      <ScrollView style={{ maxHeight: 420, marginTop: 10 }} showsVerticalScrollIndicator={false}>{children}</ScrollView>
    </View>
  </Modal>
);

export default function AnchorScreen() {
  const eventId = String(useLocalSearchParams().id || '');
  const { user } = useAuth();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const now = useNow(15000);

  const [event, setEvent] = useState(null);
  const [eventLoaded, setEventLoaded] = useState(false);
  const [registrations, setRegistrations] = useState(null); // null = loading
  const [failed, setFailed] = useState(false);
  const [tickets, setTickets] = useState([]);
  const [profiles, setProfiles] = useState({});
  const [term, setTerm] = useState('');
  const [status, setStatus] = useState('all'); // all | pending | done
  const [activity, setActivity] = useState(''); // activity id, '' = all
  const [exporting, setExporting] = useState('');
  const [selectedId, setSelectedId] = useState('');
  const [sheet, setSheet] = useState(''); // phone: 'activity' | 'export'

  const allowed = canOpenAnchorList(user, event);

  useEffect(() => {
    if (!eventId) return undefined;
    return onSnapshot(doc(db, 'events', eventId), (s) => {
      setEvent(s.exists() ? { id: s.id, ...s.data() } : null);
      setEventLoaded(true);
    }, () => setEventLoaded(true));
  }, [eventId]);

  useEffect(() => {
    if (!allowed) return undefined;
    return onSnapshot(query(collection(db, 'registrations'), where('eventId', '==', eventId)), (snap) => {
      setRegistrations(rowsIn(snap));
      setFailed(false);
    }, () => setFailed(true));
  }, [allowed, eventId]);

  // Who has arrived (their entry ticket was scanned). The list works without it.
  const { uid, role, orgId } = user || {};
  const who = JSON.stringify(event ? { id: eventId, orgId: event.orgId || '', organizerId: event.organizerId || '', staffIds: event.staffIds || [], anchorIds: event.anchorIds || [] } : null);
  useEffect(() => {
    if (!allowed) return undefined;
    return onSnapshot(eventTicketsQuery({ uid, role, orgId }, JSON.parse(who)), (snap) => setTickets(rowsIn(snap)), () => setTickets([]));
  }, [allowed, uid, role, orgId, who]);

  const people = [...new Set(profileIdsOf(registrations || []).filter(Boolean))].sort().join(',');
  useEffect(() => {
    if (!people) return undefined;
    let alive = true;
    loadProfiles(people.split(',')).then((found) => { if (alive) setProfiles(found); });
    return () => { alive = false; };
  }, [people]);

  // ---------- The list and its filters ----------
  const mine = useMemo(
    () => buildPerformances(event, registrations || [], tickets, profiles).filter((r) => hostsActivity(user, event, r.activityId)),
    [event, registrations, tickets, profiles, user],
  );
  const myPlan = eventPlan(event).filter((a) => hostsActivity(user, event, a.id));
  const activityOn = myPlan.find((a) => a.id === activity) || null;
  const q = term.trim().toLowerCase();
  // Everything but the status, so the counts on All / Pending / Completed match what they open.
  const found = mine.filter((r) => (!activityOn || r.activityId === activityOn.id)
    && (!q || [r.name, ...r.activities, ...r.people.flatMap((p) => [p.name, p.phone]), ...r.details.map((d) => d.value)].some((v) => String(v || '').toLowerCase().includes(q))));
  const done = found.filter((r) => r.done).length;
  const counts = { all: found.length, pending: found.length - done, done };
  const shown = found.filter((r) => status === 'all' || r.done === (status === 'done'));
  const activityOptions = [{ value: '', label: 'All activities' }, ...myPlan.map((a) => ({ value: a.id, label: `${a.name} (${mine.filter((r) => r.activityId === a.id).length})` }))];
  const selected = selectedId ? mine.find((r) => r.id === selectedId) : null; // live
  const markable = canMarkNow(event, now);

  const mark = async (row, next) => {
    try {
      await markPerformance(row.id, next, user);
    } catch (e) {
      appAlert('Not saved', e?.code === 'permission-denied' ? 'You are not allowed to change this activity. The anchors of the event may have changed.' : `"${row.name}" could not be updated. Check your connection and try again.`);
    }
  };
  const toggle = (row) => {
    if (!markable) { appAlert('The event has not started', `You can mark people as completed from ${formatDateTime(event.startDate)}.`, undefined, { type: 'info' }); return; }
    if (!row.done) { mark(row, true); return; }
    appAlert('Mark as pending again?', `"${row.name}" will go back to pending.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Mark as pending', onPress: () => mark(row, false) },
    ]);
  };
  const download = async (format) => {
    if (!shown.length) { appAlert('Nothing to download', mine.length ? 'No one matches these filters.' : 'No one has registered yet.'); return; }
    setExporting(format);
    try {
      const note = [activityOn?.name, status !== 'all' && STATUS[status], q && `search "${term.trim()}"`].filter(Boolean).join(', ');
      await exportPerformances({ event, rows: shown, profiles, format, note });
    } catch (e) {
      console.warn('Anchor list download failed:', e?.message);
      appAlert('Download failed', 'The file could not be made. Please try again.');
    } finally {
      setExporting('');
    }
  };

  const state = !eventLoaded || (allowed && !registrations && !failed) ? 'loading' : !event || !allowed ? 'no' : failed && !registrations ? 'failed' : 'ok';

  // Website: same data and actions, drawn for wide screens (see web/).
  if (Platform.OS === 'web') {
    const AnchorWeb = require('../../web/Anchor').default;
    return (
      <AnchorWeb state={state} event={event} total={mine.length} shown={shown} counts={counts} status={status} setStatus={setStatus} term={term} setTerm={setTerm}
        activity={activityOn?.id || ''} setActivity={setActivity} activityOptions={myPlan.length > 1 ? activityOptions : null} onlyActivity={myPlan.length === 1 ? myPlan[0] : null}
        markable={markable} onToggle={toggle} exporting={exporting} onDownload={download} selected={selected} setSelected={(r) => setSelectedId(r?.id || '')} profiles={profiles} />
    );
  }

  if (state !== 'ok') {
    return (
      <View style={styles.centered}>
        <Stack.Screen options={{ ...HeaderOptions, title: 'Anchor list' }} />
        {state === 'loading' ? <ActivityIndicator size="large" color={Brand.primary} /> : (
          <>
            <Ionicons name={state === 'failed' ? 'cloud-offline-outline' : 'lock-closed-outline'} size={36} color={Brand.placeholder} />
            <Text style={styles.empty}>{state === 'failed' ? 'The list could not be loaded. Check your connection and open it again.' : event ? 'Only the anchors and the organiser of this event can see this list.' : 'Event not found.'}</Text>
          </>
        )}
      </View>
    );
  }

  // One section per activity, with its time.
  const numbers = new Map(shown.map((r, i) => [r.id, i + 1]));
  const sections = [];
  shown.forEach((r) => {
    const key = r.activityId;
    if (!sections.length || sections[sections.length - 1].key !== key) sections.push({ key, row: r, data: [] });
    sections[sections.length - 1].data.push(r);
  });
  const call = (phone) => Linking.openURL(`tel:${String(phone).replace(/[^\d+]/g, '')}`).catch(() => appAlert('Could not open', 'No app was found for calls.'));

  const renderRow = ({ item: r }) => (
    <TouchableOpacity style={[styles.row, r.done && styles.rowDone]} onPress={() => setSelectedId(r.id)} activeOpacity={0.8} accessibilityLabel={`${r.name}, ${r.done ? 'completed' : 'pending'}, view details`}>
      <Text style={styles.no}>{numbers.get(r.id)}</Text>
      <View style={{ flex: 1 }}>
        <Text style={styles.name} numberOfLines={2}>{r.name}</Text>
        <Text style={styles.sub} numberOfLines={1}>
          {[arrivedLabel(r), r.team ? `Team of ${r.people.length}` : profiles[r.lead?.uid]?.department].filter(Boolean).join(' · ')}
        </Text>
        {!r.activityId && r.activities.length ? <Text style={styles.sub} numberOfLines={1}>{r.activities.join(', ')}</Text> : null}
        {r.details.length ? <Text style={styles.will} numberOfLines={2}>{r.details.map((d) => `${d.label}: ${d.value}`).join(' · ')}</Text> : null}
        {r.done ? <Text style={styles.doneText} numberOfLines={1}>Completed{r.doneAt ? ` at ${timeOf(r.doneAt)}` : ''}</Text> : null}
      </View>
      <TouchableOpacity style={[styles.mark, r.done && styles.marked, !markable && !r.done && styles.markOff]} onPress={() => toggle(r)} activeOpacity={0.8} hitSlop={6} accessibilityLabel={r.done ? `Mark ${r.name} as pending` : `Mark ${r.name} as completed`}>
        <Ionicons name={r.done ? 'checkmark-circle' : 'checkmark'} size={16} color={r.done ? Brand.success : '#fff'} />
        <Text style={[styles.markText, r.done && { color: Brand.success }]}>{r.done ? 'Completed' : 'Complete'}</Text>
      </TouchableOpacity>
    </TouchableOpacity>
  );
  const openSheet = (name) => { Keyboard.dismiss(); setSheet(name); };
  // The sheet closes first: the phone can't open its share window over one that is still closing.
  const exportAs = (format) => { setSheet(''); setExporting(format); setTimeout(() => download(format), 400); };
  const prof = profiles[selected?.lead?.uid] || {};
  const phone = selected?.lead?.phone || prof.phoneNumber || '';

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom', 'left', 'right']}>
      <Stack.Screen options={{ headerShown: false }} />
      <LinearGradient colors={['#ECE6FF', '#F6E8F3', '#F1E8FA', '#E3ECFF']} locations={[0, 0.35, 0.65, 1]} style={StyleSheet.absoluteFill} pointerEvents="none" />
      <View style={styles.topRow}>
        <TouchableOpacity style={styles.back} onPress={() => router.back()} hitSlop={8} accessibilityLabel="Back"><Ionicons name="arrow-back" size={20} color={Brand.text} /></TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.title} numberOfLines={1}>Anchor list</Text>
          <Text style={styles.titleSub} numberOfLines={1}>{event.title}</Text>
        </View>
        <TouchableOpacity style={styles.export} onPress={() => openSheet('export')} disabled={!!exporting} activeOpacity={0.8} accessibilityRole="button" accessibilityLabel="Export the list">
          {exporting ? <ActivityIndicator size="small" color="#fff" /> : <Ionicons name="download-outline" size={17} color="#fff" />}
          <Text style={styles.exportText}>Export</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.tools}>
        <View style={styles.search}>
          <Ionicons name="search" size={15} color={Brand.placeholder} />
          <TextInput style={styles.input} value={term} onChangeText={setTerm} placeholder="Search name, team, song or phone" placeholderTextColor={Brand.placeholder} autoCorrect={false} />
          {term ? <TouchableOpacity onPress={() => setTerm('')} hitSlop={8} accessibilityLabel="Clear search"><Ionicons name="close-circle" size={16} color={Brand.placeholder} /></TouchableOpacity> : null}
        </View>
        <View style={styles.filters}>
          <TextTabs style={styles.tabs} contentStyle={{ paddingHorizontal: 2 }} value={status} onChange={setStatus} max={9999}
            options={Object.keys(STATUS).map((v) => ({ value: v, label: STATUS[v], count: counts[v] }))} />
          {myPlan.length > 1 ? (
            <TouchableOpacity style={[styles.filter, activityOn && styles.filterOn]} onPress={() => openSheet('activity')} activeOpacity={0.8} hitSlop={6} accessibilityRole="button" accessibilityLabel={activityOn ? `Filter by activity, now ${activityOn.name}` : 'Filter by activity'}>
              <Ionicons name={activityOn ? 'funnel' : 'funnel-outline'} size={17} color={activityOn ? '#fff' : Brand.primary} />
            </TouchableOpacity>
          ) : null}
        </View>
        {activityOn && myPlan.length > 1 ? (
          <TouchableOpacity style={styles.chosen} onPress={() => setActivity('')} activeOpacity={0.8} hitSlop={6} accessibilityRole="button" accessibilityLabel={`Show all activities, now ${activityOn.name}`}>
            <Text style={styles.chosenText} numberOfLines={1}>{activityOn.name}</Text>
            <Ionicons name="close" size={15} color={Brand.primary} />
          </TouchableOpacity>
        ) : null}
        {!markable ? <Text style={styles.hint}>You can mark people as completed once the event starts.</Text> : null}
      </View>

      <SectionList
        sections={sections}
        keyExtractor={(r) => r.id}
        renderItem={renderRow}
        stickySectionHeadersEnabled={false}
        renderSectionHeader={({ section: { row } }) => (row.activityId ? (
          <View style={styles.section}>
            <Text style={styles.sectionTitle} numberOfLines={1}>{row.activities.join(', ')}</Text>
            <Text style={styles.sectionSub} numberOfLines={1}>{timeLabel(row)}</Text>
          </View>
        ) : null)}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingHorizontal: 14, paddingBottom: 24 }}
        ListEmptyComponent={<Text style={[styles.empty, { marginTop: 40 }]}>{!mine.length ? 'No one has registered yet.' : status === 'pending' && found.length ? 'Everyone is completed.' : status === 'done' && found.length ? 'No one is completed yet.' : 'No one matches.'}</Text>}
      />

      <Sheet visible={sheet === 'activity'} title="Filter by activity" onClose={() => setSheet('')} bottom={insets.bottom}>
        {[{ id: '', name: 'All activities' }, ...myPlan].map((a) => {
          const on = (activityOn?.id || '') === a.id;
          return (
            <TouchableOpacity key={a.id || 'all'} style={[styles.option, on && styles.optionOn]} onPress={() => { setActivity(a.id); setSheet(''); }} activeOpacity={0.75} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={a.name}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.optionText, on && { color: Brand.primary }]} numberOfLines={1}>{a.name}</Text>
                {a.id ? <Text style={styles.sub} numberOfLines={1}>{timeLabel(a)}</Text> : null}
              </View>
              <Text style={styles.optionCount}>{a.id ? mine.filter((r) => r.activityId === a.id).length : mine.length}</Text>
              <Ionicons name={on ? 'checkmark-circle' : 'ellipse-outline'} size={21} color={on ? Brand.primary : Brand.borderStrong} />
            </TouchableOpacity>
          );
        })}
      </Sheet>

      <Sheet visible={sheet === 'export'} title="Export list" onClose={() => setSheet('')} bottom={insets.bottom}
        sub={[`${shown.length} ${shown.length === 1 ? 'entry' : 'entries'}`, activityOn?.name, status !== 'all' && STATUS[status], q && `search "${term.trim()}"`].filter(Boolean).join(' · ')}>
        {FORMATS.map((f) => (
          <TouchableOpacity key={f.key} style={styles.option} onPress={() => exportAs(f.key)} activeOpacity={0.75} accessibilityRole="button" accessibilityLabel={`Download ${f.label}`}>
            <View style={styles.optionIcon}><Ionicons name={f.icon} size={19} color={f.color} /></View>
            <View style={{ flex: 1 }}>
              <Text style={styles.optionText}>{f.label}</Text>
              <Text style={styles.sub}>{f.hint}</Text>
            </View>
            <Ionicons name="download-outline" size={19} color={Brand.placeholder} />
          </TouchableOpacity>
        ))}
      </Sheet>

      <Modal visible={!!selected} transparent animationType="slide" onRequestClose={() => setSelectedId('')}>
        <Pressable style={styles.backdrop} onPress={() => setSelectedId('')} />
        {selected ? (
          <View style={[styles.sheet, { paddingBottom: 16 + insets.bottom }]}>
            <View style={styles.handle} />
            <Text style={styles.sheetTitle} numberOfLines={2}>{selected.name}</Text>
            <Text style={styles.sub}>{[selected.activities.join(', '), selected.start && selected.end ? timeLabel(selected) : ''].filter(Boolean).join(' · ')}</Text>
            <ScrollView style={{ maxHeight: 420, marginTop: 10 }} showsVerticalScrollIndicator={false}>
              <Info label="Status" value={selected.done ? `Completed${selected.doneAt ? `, ${formatDateTime(selected.doneAt)}` : ''}${selected.doneBy ? `, by ${selected.doneBy}` : ''}` : 'Pending'} />
              {selected.details.map((d) => <Info key={d.key} label={selected.activities.length > 1 ? d.key : d.label} value={d.value} />)}
              <Info label="Arrival" value={arrivedLabel(selected)} />
              <Info label={selected.team ? 'Team leader' : 'Name'} value={selected.lead?.name} />
              <Info label="Phone" value={phone} onPress={() => call(phone)} />
              <Info label="Email" value={prof.email && !String(prof.email).endsWith('@techfest.app') ? prof.email : ''} />
              <Info label="Institute ID" value={prof.instituteId} />
              <Info label="Department" value={prof.department} />
              <Info label="Organisation" value={prof.orgName} />
              {selected.team ? (
                <View style={{ paddingTop: 12 }}>
                  <Text style={styles.infoLabel}>Team members ({selected.people.length})</Text>
                  {selected.people.map((p) => <Text key={p.key} style={styles.member}>{p.name}{p.role === 'leader' ? ' (leader)' : ''}{p.phone ? ` · ${p.phone}` : ''}</Text>)}
                </View>
              ) : null}
            </ScrollView>
            <View style={styles.sheetActions}>
              <TouchableOpacity style={[styles.btn, { backgroundColor: Brand.surfaceAlt }]} onPress={() => setSelectedId('')}><Text style={[styles.btnText, { color: Brand.textMuted }]}>Close</Text></TouchableOpacity>
              {markable ? (
                <TouchableOpacity style={[styles.btn, { backgroundColor: selected.done ? Brand.warningSoft : Brand.success }]} onPress={() => { mark(selected, !selected.done); setSelectedId(''); }}>
                  <Text style={[styles.btnText, { color: selected.done ? Brand.accentText : '#fff' }]}>{selected.done ? 'Mark as pending' : 'Mark as completed'}</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          </View>
        ) : null}
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F1ECFB' },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: Brand.canvas, gap: 10 },
  empty: { fontSize: 14.5, color: Brand.textMuted, textAlign: 'center' },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 8 },
  back: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.85)', borderWidth: 1, borderColor: '#E6E1F7' },
  title: { fontSize: 21, fontWeight: '800', color: Brand.text, letterSpacing: -0.4 },
  titleSub: { fontSize: 12.5, color: Brand.textMuted, marginTop: 1 },
  tools: { paddingHorizontal: 14, paddingBottom: 10, gap: 8, borderBottomWidth: 1, borderBottomColor: Brand.border },
  search: { flexDirection: 'row', alignItems: 'center', gap: 7, backgroundColor: Brand.surface, borderRadius: 12, paddingHorizontal: 12, height: 40, borderWidth: 1, borderColor: Brand.border },
  input: { flex: 1, fontSize: 13.5, color: Brand.text, paddingVertical: 0 },
  export: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 38, paddingHorizontal: 14, borderRadius: 12, backgroundColor: Brand.primary },
  exportText: { fontSize: 13.5, fontWeight: '800', color: '#fff' },
  filters: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  // Not `flex: 1`: TextTabs sets flexGrow 0, which wins over `flex` on phones and leaves no width.
  tabs: { flexGrow: 1, flexShrink: 1, flexBasis: 0 },
  filter: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: Brand.surface, borderWidth: 1, borderColor: Brand.border },
  filterOn: { backgroundColor: Brand.primary, borderColor: Brand.primary },
  chosen: { flexDirection: 'row', alignItems: 'center', gap: 5, alignSelf: 'flex-start', maxWidth: '100%', paddingVertical: 5, paddingHorizontal: 11, borderRadius: 10, backgroundColor: Brand.primarySoft },
  chosenText: { flexShrink: 1, fontSize: 12.5, fontWeight: '700', color: Brand.primary },
  option: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 11, paddingHorizontal: 10, borderRadius: 14 },
  optionOn: { backgroundColor: Brand.primarySoft },
  optionIcon: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: Brand.surfaceAlt },
  optionText: { fontSize: 15, fontWeight: '700', color: Brand.text },
  optionCount: { fontSize: 13, fontWeight: '700', color: Brand.textSubtle },
  hint: { fontSize: 12.5, color: Brand.textMuted },
  section: { paddingTop: 14, paddingBottom: 8 },
  sectionTitle: { fontSize: 15.5, fontWeight: '800', color: Brand.text },
  sectionSub: { fontSize: 12.5, color: Brand.textSubtle, marginTop: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: Brand.surface, borderRadius: 14, borderWidth: 1, borderColor: Brand.border, padding: 11, marginTop: 8 },
  rowDone: { backgroundColor: '#F6FBF8' },
  no: { minWidth: 20, textAlign: 'center', fontSize: 14, fontWeight: '800', color: Brand.textSubtle },
  name: { fontSize: 15, fontWeight: '700', color: Brand.text },
  sub: { fontSize: 12.5, color: Brand.textSubtle, marginTop: 1 },
  will: { fontSize: 13, color: Brand.textMuted, fontWeight: '600', marginTop: 3 },
  doneText: { fontSize: 12, fontWeight: '700', color: Brand.success, marginTop: 3 },
  mark: { flexDirection: 'row', alignItems: 'center', gap: 4, height: 36, paddingHorizontal: 11, borderRadius: 11, backgroundColor: Brand.primary },
  marked: { backgroundColor: Brand.successSoft },
  markOff: { opacity: 0.45 },
  markText: { fontSize: 12.5, fontWeight: '800', color: '#fff' },
  backdrop: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: Brand.overlay },
  sheet: { position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: Brand.surface, borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: 20, paddingTop: 10 },
  handle: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: Brand.borderStrong, marginBottom: 12 },
  sheetTitle: { fontSize: 20, fontWeight: '800', color: Brand.text },
  info: { flexDirection: 'row', justifyContent: 'space-between', gap: 14, paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: Brand.border },
  infoLabel: { fontSize: 13, color: Brand.textSubtle },
  infoValue: { flex: 1, textAlign: 'right', fontSize: 14, fontWeight: '700', color: Brand.text },
  member: { fontSize: 14, color: Brand.text, paddingVertical: 5 },
  sheetActions: { flexDirection: 'row', gap: 10, marginTop: 14 },
  btn: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 13, borderRadius: Radius.md },
  btnText: { fontSize: 14.5, fontWeight: '800' },
});
