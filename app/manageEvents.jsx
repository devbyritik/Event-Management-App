// Manage Events — for Heads, Organisation Admins and System Admins, and for the Teachers /
// Volunteers an Organisation Admin put on an event's team (see lib/eventCrew.js).
//  Head:         events they created.
//  Anchor:       the events they host (only the anchor list, see lib/anchors.js).
//  Teacher / Volunteer: the events they help run (participants, export, QR check-in).
//  Org Admin:    every event of their organisation; can feature / un-feature them and
//                choose each event's team of Teachers and Volunteers.
//  System Admin: every event on the platform; can feature / un-feature any of them.
// Featuring is possible only while an event is upcoming or live. Featured events leave the
// dashboard carousel automatically when they end (and the flag is cleared here as well).
// Ended events show "Publish Results" to award certificates and points.
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { Stack, useRouter } from 'expo-router';
import { collection, doc, onSnapshot, query, updateDoc, where } from 'firebase/firestore';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, Text, TouchableOpacity, View, Platform } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import AnchorSheet from '../components/AnchorSheet';
import EventCrewSheet from '../components/EventCrewSheet';
import TextTabs from '../components/TextTabs';
import ManageEventCard from '../components/ManageEventCard';
import RaiseLimitSheet from '../components/RaiseLimitSheet';
import { Brand, Shadow } from '../constants/brand';
import { visibilityOf } from '../constants/eventMeta';
import { toDate } from '../constants/rewards';
import { canApproveEvent, canCreateEvents, isOrgAdmin, isSysAdmin } from '../constants/roles';
import { useAuth } from '../context/Authcontext';
import { db } from '../firebaseConfig';
import useNow from '../hooks/useNow';
import { hasEventEnded, hasResultsToPublish } from '../lib/results';
import { appAlert } from '../lib/dialog';
import { hasCount, hasLimit, startRegisteredCount } from '../lib/capacity';
import { canChooseAnchors, canOpenAnchorList } from '../lib/anchors';
import { isEventCrew, useMyCrewEvents } from '../lib/eventCrew';
import { exportEventParticipants } from '../lib/participants';

const INK = '#1F1A3D';
const MUTED = '#6B6785';
const LINE = '#E9E5F5';

export default function ManageEventsScreen() {
  const { user } = useAuth();
  const router = useRouter();
  const sys = isSysAdmin(user?.role);
  const orgAdmin = isOrgAdmin(user?.role);
  const myOrg = user?.orgId || '';
  const isApprover = sys || orgAdmin;
  const canFeature = (e) => sys || canApproveEvent(user, e);
  const noOrg = orgAdmin && !myOrg;
  const backfilled = useRef(new Set());
  const unfeatured = useRef(new Set());
  const counted = useRef(new Set());
  const creator = canCreateEvents(user?.role);
  // Events I was put on as Teacher / Volunteer or anchor (admins already see every event of theirs).
  const { events: crewEvents, loaded: crewLoaded } = useMyCrewEvents(isApprover ? null : user);
  const allowed = creator || crewEvents.length > 0;
  const [ownEvents, setOwnEvents] = useState([]);
  const [ownLoading, setOwnLoading] = useState(true);
  const loading = (creator && ownLoading) || !crewLoaded;
  const [crewFor, setCrewFor] = useState(null); // event whose team is being edited
  const [anchorFor, setAnchorFor] = useState(null); // event whose anchors are being chosen
  const [limitFor, setLimitFor] = useState(null); // event whose participant limit is being raised
  const events = useMemo(() => {
    const byId = new Map();
    [...crewEvents, ...ownEvents].forEach((e) => byId.set(e.id, e));
    return [...byId.values()].sort((a, b) => (toDate(b.startDate)?.getTime() || 0) - (toDate(a.startDate)?.getTime() || 0));
  }, [ownEvents, crewEvents]);
  // Organiser or responsible admin (crew members only run the event's internal work).
  const runsFully = (e) => sys || canApproveEvent(user, e) || e.organizerId === user?.uid;
  // Participants, tickets and ID cards: also the event's team, but not its anchors.
  const runsGate = (e) => runsFully(e) || isEventCrew(user, e);
  const [filter, setFilter] = useState('active');
  const [exportingId, setExportingId] = useState('');
  const now = useNow();

  useEffect(() => {
    if (!user || !creator || noOrg) return;
    const col = collection(db, 'events');
    const q = sys
      ? query(col)
      : orgAdmin
        ? query(col, where('orgId', '==', myOrg))
        : query(col, where('organizerId', '==', user.uid));
    const unsub = onSnapshot(q, (snap) => {
      const rows = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      rows.sort((a, b) => (toDate(b.startDate)?.getTime() || 0) - (toDate(a.startDate)?.getTime() || 0));
      setOwnEvents(rows);
      setOwnLoading(false);
      // One-time upgrade of events with a participant limit created before registrations were
      // counted: nobody can register for them until this is done.
      rows
        .filter((e) => hasLimit(e) && !hasCount(e) && !hasEventEnded(e) && !counted.current.has(e.id))
        .forEach((e) => {
          counted.current.add(e.id);
          startRegisteredCount(e.id).catch((err) => console.warn('Participant count failed:', e.id, err.message));
        });
      // One-time upgrade of events created before audiences existed: mark them public
      // so they keep showing in Discover (admins only — the rules allow exactly this).
      if (sys || orgAdmin) {
        rows
          .filter((e) => e.status === 'approved' && !e.visibility && !backfilled.current.has(e.id))
          .forEach((e) => {
            backfilled.current.add(e.id);
            updateDoc(doc(db, 'events', e.id), { visibility: 'public' }).catch((err) => console.warn('Visibility backfill failed:', e.id, err.message));
          });
        // Ended events stop being featured (the carousel already hides them; this keeps the data tidy).
        const t = Date.now();
        rows
          .filter((e) => e.isFeatured && hasEventEnded(e, t) && (sys || canApproveEvent(user, e)) && !unfeatured.current.has(e.id))
          .forEach((e) => {
            unfeatured.current.add(e.id);
            updateDoc(doc(db, 'events', e.id), { isFeatured: false }).catch((err) => console.warn('Auto un-feature failed:', e.id, err.message));
          });
      }
    }, (e) => { console.error('Manage events error:', e); setOwnLoading(false); });
    return () => unsub();
  }, [user, creator, sys, orgAdmin, myOrg, noOrg]);

  const needsResults = (e) => e.status === 'approved' && hasResultsToPublish(e, now) && runsFully(e);

  const lists = useMemo(() => ({
    results: events.filter(needsResults),
    pending: events.filter((e) => e.status === 'pending'),
    active: events.filter((e) => e.status === 'approved' && !hasEventEnded(e, now)),
    featured: events.filter((e) => e.status === 'approved' && e.isFeatured && !hasEventEnded(e, now)),
    completed: events.filter((e) => e.resultsPublished),
    all: events,
  }), [events, now, user]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggleVisibility = (e) => {
    const next = visibilityOf(e) === 'org' ? 'public' : 'org';
    // Events open to everyone are featured by default (while they haven't ended).
    const autoFeature = next === 'public' && !e.isFeatured && !hasEventEnded(e, now);
    appAlert(
      next === 'org' ? 'Members only?' : 'Open to everyone?',
      next === 'org'
        ? `Only members of ${e.orgName} will see "${e.title}". People from other organisations who already registered stay registered.`
        : `Every user on the platform will be able to see and join "${e.title}".${autoFeature ? ' It will also be featured on the dashboard — you can turn that off anytime.' : ''}`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Change', onPress: async () => {
          try { await updateDoc(doc(db, 'events', e.id), { visibility: next, ...(autoFeature ? { isFeatured: true } : {}) }); }
          catch (err) { appAlert('Error', 'Could not change the audience. ' + err.message); }
        } },
      ]
    );
  };

  const toggleFeatured = (e) => {
    const next = !e.isFeatured;
    if (next && hasEventEnded(e, now)) {
      appAlert('Event has ended', 'Only upcoming and live events can be featured.');
      return;
    }
    appAlert(
      next ? 'Feature this event?' : 'Remove from featured?',
      next
        ? `"${e.title}" will appear in the Featured carousel on the dashboard of everyone who can see it, until the event ends.`
        : `"${e.title}" will no longer appear in the Featured carousel.`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: next ? 'Feature' : 'Remove', style: next ? 'default' : 'destructive', onPress: async () => {
          try { await updateDoc(doc(db, 'events', e.id), { isFeatured: next }); }
          catch (err) { appAlert('Error', 'Could not update the event. ' + err.message); }
        } },
      ]
    );
  };

  const runExport = async (e, format) => {
    setExportingId(e.id);
    try {
      const n = await exportEventParticipants({ user, event: e, format });
      if (!n) appAlert('Nothing to export', 'No one has registered for this event yet.');
    } catch {
      appAlert('Export failed', 'The file could not be created or shared. Please try again.');
    } finally {
      setExportingId('');
    }
  };
  const askExport = (e) => {
    appAlert('Export participants', `Download the participant list of "${e.title}".`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'CSV', onPress: () => runExport(e, 'csv') },
      { text: 'Excel (.xlsx)', onPress: () => runExport(e, 'xlsx') },
    ], { type: 'info' });
  };

  // Website: same data and actions, drawn for wide screens (see web/).
  if (Platform.OS === 'web') {
    const ManageEventsWeb = require('../web/ManageEvents').default;
    const title = (v) => ({ active: 'Active', results: 'Needs results', pending: 'Pending', featured: 'Featured', completed: 'Completed', all: 'All' }[v]);
    return (
      <ManageEventsWeb
        state={noOrg ? 'no' : loading ? 'loading' : allowed ? 'ok' : 'no'}
        message={noOrg ? 'Your account is not linked to an organisation yet. Ask the System Admin to assign you to one.' : 'Only Heads, Admins and event teams (teachers, event co-ordinators and anchors) can manage events.'}
        events={lists[filter]} filter={filter} setFilter={setFilter} creator={creator} user={user} now={now}
        sub={sys ? 'All events on the platform' : orgAdmin ? `All events of ${user?.orgName || 'your organisation'}` : creator ? 'Events you created or help run' : 'Events you help run'}
        tabs={['active', 'results', 'pending', ...(isApprover ? ['featured'] : []), 'completed', 'all'].map((v) => ({ value: v, label: title(v), count: lists[v].length, alert: v === 'results' || v === 'pending' }))}
        emptyText={{ active: 'No upcoming or live events', results: 'No ended events are waiting for results', pending: 'Nothing is waiting for approval', featured: 'No featured events right now', completed: 'No events with published results yet', all: 'No events yet' }[filter]}
        propsFor={(item) => ({
          sys, isApprover, canApprove: canApproveEvent(user, item), canFeature: canFeature(item), fullAccess: runsFully(item), runsGate: runsGate(item), canAnchors: canChooseAnchors(user, item), anchorList: canOpenAnchorList(user, item), needsResults: needsResults(item), exporting: exportingId === item.id,
          onEditAnchors: () => setAnchorFor(item), onAnchorList: () => router.push(`/anchor/${item.id}`),
          onOpen: () => router.push(`/event/${item.id}`), onToggleFeatured: () => toggleFeatured(item), onToggleVisibility: () => toggleVisibility(item),
          onRaiseLimit: () => setLimitFor(item), onEditTeam: () => setCrewFor(item), onPublish: () => router.push(`/results/${item.id}`),
          onParticipants: () => router.push(`/participants/${item.id}`), onScan: () => router.push(`/scanTickets/${item.id}`), onExport: () => askExport(item), onIdCards: () => router.push(`/idCards/${item.id}`),
        })}
      >
        {crewFor ? <EventCrewSheet event={crewFor} onClose={() => setCrewFor(null)} /> : null}
        {anchorFor ? <AnchorSheet event={anchorFor} onClose={() => setAnchorFor(null)} /> : null}
        {limitFor ? <RaiseLimitSheet event={limitFor} onClose={() => setLimitFor(null)} /> : null}
      </ManageEventsWeb>
    );
  }

  if (noOrg) {
    return <View style={styles.centered}><Text style={styles.emptyText}>Your account is not linked to an organisation yet. Ask the System Admin to assign you to one.</Text></View>;
  }
  if (loading) {
    return <View style={styles.centered}><ActivityIndicator size="large" color={Brand.primary} /></View>;
  }
  if (!allowed) {
    return <View style={styles.centered}><Text style={styles.emptyText}>Only Heads, Admins and event teams (teachers, event co-ordinators & anchors) can manage events.</Text></View>;
  }

  const renderItem = ({ item }) => (
    <ManageEventCard
      item={item}
      user={user}
      now={now}
      sys={sys}
      isApprover={isApprover}
      canApprove={canApproveEvent(user, item)}
      canFeature={canFeature(item)}
      fullAccess={runsFully(item)}
      runsGate={runsGate(item)}
      canAnchors={canChooseAnchors(user, item)}
      anchorList={canOpenAnchorList(user, item)}
      onEditAnchors={() => setAnchorFor(item)}
      onAnchorList={() => router.push(`/anchor/${item.id}`)}
      needsResults={needsResults(item)}
      exporting={exportingId === item.id}
      onOpen={() => router.push(`/event/${item.id}`)}
      onToggleFeatured={() => toggleFeatured(item)}
      onToggleVisibility={() => toggleVisibility(item)}
      onRaiseLimit={() => setLimitFor(item)}
      onEditTeam={() => setCrewFor(item)}
      onPublish={() => router.push(`/results/${item.id}`)}
      onParticipants={() => router.push(`/participants/${item.id}`)}
      onScan={() => router.push(`/scanTickets/${item.id}`)}
      onExport={() => askExport(item)}
      onIdCards={() => router.push(`/idCards/${item.id}`)}
    />
  );

  const tabs = [
    { value: 'active', label: 'Active', count: lists.active.length },
    { value: 'results', label: 'Needs results', count: lists.results.length, tone: 'alert' },
    { value: 'pending', label: 'Pending', count: lists.pending.length, tone: 'alert' },
    ...(isApprover ? [{ value: 'featured', label: 'Featured', count: lists.featured.length }] : []),
    { value: 'completed', label: 'Completed', count: lists.completed.length },
    { value: 'all', label: 'All', count: lists.all.length },
  ];
  const EMPTY = {
    active: 'No upcoming or live events.',
    results: 'No ended events are waiting for results.',
    pending: 'Nothing is waiting for approval.',
    featured: 'No featured events right now.',
    completed: 'No events with published results yet.',
    all: 'No events yet.',
  };

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom', 'left', 'right']}>
      {/* No header bar: compact top row + text filters instead. */}
      <Stack.Screen options={{ headerShown: false }} />
      <LinearGradient colors={['#ECE6FF', '#F6E8F3', '#F1E8FA', '#E3ECFF']} locations={[0, 0.35, 0.65, 1]} style={StyleSheet.absoluteFill} pointerEvents="none" />
      <View style={styles.head}>
        <View style={styles.topRow}>
          <TouchableOpacity style={styles.backRound} onPress={() => router.back()} hitSlop={8} accessibilityLabel="Back">
            <Ionicons name="arrow-back" size={20} color={INK} />
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            <Text style={styles.title} numberOfLines={1}>Manage Events</Text>
            <Text style={styles.subtitle} numberOfLines={1}>
              {sys ? 'All events on the platform' : orgAdmin ? `All events · ${user?.orgName || 'your organisation'}`
                : creator ? (crewEvents.length ? 'Events you created or help run' : 'Events you created') : 'Events you help run'}
            </Text>
          </View>
        </View>
        <TextTabs style={styles.tabs} contentStyle={{ paddingHorizontal: 2 }} value={filter} onChange={setFilter} options={tabs} />
      </View>
      <FlatList
        data={lists[filter]}
        keyExtractor={(i) => i.id}
        renderItem={renderItem}
        contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: creator ? 92 : 24, flexGrow: 1 }}
        ListEmptyComponent={
          <View style={styles.listEmpty}>
            <View style={styles.emptyIcon}><Ionicons name="calendar-clear-outline" size={30} color={Brand.primary} /></View>
            <Text style={styles.emptyText}>{EMPTY[filter]}</Text>
          </View>
        }
      />
      {creator && (
        <TouchableOpacity style={styles.fab} onPress={() => router.push('/organizeEvent')} activeOpacity={0.85}>
          <LinearGradient colors={['#7B5CFA', '#5B3FD9']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.fabInner}>
            <Ionicons name="add" size={20} color="#fff" />
            <Text style={styles.fabText}>New Event</Text>
          </LinearGradient>
        </TouchableOpacity>
      )}
      {crewFor && <EventCrewSheet event={crewFor} onClose={() => setCrewFor(null)} />}
      {anchorFor && <AnchorSheet event={anchorFor} onClose={() => setAnchorFor(null)} />}
      {limitFor && <RaiseLimitSheet event={limitFor} onClose={() => setLimitFor(null)} />}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F1ECFB' },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: '#F1ECFB' },
  listEmpty: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  // Top row + text filters
  head: { paddingHorizontal: 20, paddingTop: 8, borderBottomWidth: 1, borderBottomColor: LINE },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  backRound: {
    width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.85)', borderWidth: 1, borderColor: '#E6E1F7',
  },
  title: { fontSize: 22, fontWeight: '800', color: INK, letterSpacing: -0.5 },
  subtitle: { fontSize: 13, color: MUTED, marginTop: 1 },
  tabs: { marginTop: 12 },
  emptyIcon: { width: 64, height: 64, borderRadius: 32, backgroundColor: 'rgba(124,108,230,0.10)', alignItems: 'center', justifyContent: 'center' },
  emptyText: { fontSize: 14, color: MUTED, marginTop: 12, textAlign: 'center' },
  fab: { position: 'absolute', right: 20, bottom: 24, borderRadius: 26, ...Shadow.lg, shadowColor: Brand.primary },
  fabInner: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 18, height: 50, borderRadius: 25 },
  fabText: { color: '#fff', fontWeight: '700', fontSize: 15, marginLeft: 6 },
});
