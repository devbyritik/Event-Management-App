// Manage Events — for Heads, Organisation Admins and System Admins, and for the Teachers /
// Volunteers an Organisation Admin put on an event's team (see lib/eventCrew.js).
//  Head:         events they created.
//  Teacher / Volunteer: the events they help run (participants, export, QR check-in).
//  Org Admin:    every event of their organisation; can feature / un-feature them and
//                choose each event's team of Teachers and Volunteers.
//  System Admin: every event on the platform; can feature / un-feature any of them.
// Featuring is possible only while an event is upcoming or live. Featured events leave the
// dashboard carousel automatically when they end (and the flag is cleared here as well).
// Ended events show "Publish Results" to award certificates and points.
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { collection, doc, onSnapshot, query, updateDoc, where } from 'firebase/firestore';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import EventCrewSheet from '../components/EventCrewSheet';
import FilterTabs from '../components/FilterTabs';
import ManageEventCard from '../components/ManageEventCard';
import RaiseLimitSheet from '../components/RaiseLimitSheet';
import { Brand, Shadow } from '../constants/brand';
import { visibilityOf } from '../constants/eventMeta';
import { toDate } from '../constants/rewards';
import { canApproveEvent, canCreateEvents, isOrgAdmin, isSysAdmin } from '../constants/roles';
import { useAuth } from '../context/Authcontext';
import { db } from '../firebaseConfig';
import useNow from '../hooks/useNow';
import { hasEventEnded } from '../lib/results';
import { appAlert } from '../lib/dialog';
import { hasCount, hasLimit, startRegisteredCount } from '../lib/capacity';
import { useMyCrewEvents } from '../lib/eventCrew';
import { exportEventParticipants } from '../lib/participants';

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
  // Events I was put on as Teacher / Volunteer (admins already see every event of theirs).
  const { events: crewEvents, loaded: crewLoaded } = useMyCrewEvents(isApprover ? null : user);
  const allowed = creator || crewEvents.length > 0;
  const [ownEvents, setOwnEvents] = useState([]);
  const [ownLoading, setOwnLoading] = useState(true);
  const loading = (creator && ownLoading) || !crewLoaded;
  const [crewFor, setCrewFor] = useState(null); // event whose team is being edited
  const [limitFor, setLimitFor] = useState(null); // event whose participant limit is being raised
  const events = useMemo(() => {
    const byId = new Map();
    [...crewEvents, ...ownEvents].forEach((e) => byId.set(e.id, e));
    return [...byId.values()].sort((a, b) => (toDate(b.startDate)?.getTime() || 0) - (toDate(a.startDate)?.getTime() || 0));
  }, [ownEvents, crewEvents]);
  // Organiser or responsible admin (crew members only run the event's internal work).
  const runsFully = (e) => sys || canApproveEvent(user, e) || e.organizerId === user?.uid;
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

  const needsResults = (e) => e.status === 'approved' && hasEventEnded(e, now) && !e.resultsPublished && runsFully(e);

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

  if (noOrg) {
    return <View style={styles.centered}><Text style={styles.emptyText}>Your account is not linked to an organisation yet. Ask the System Admin to assign you to one.</Text></View>;
  }
  if (loading) {
    return <View style={styles.centered}><ActivityIndicator size="large" color={Brand.primary} /></View>;
  }
  if (!allowed) {
    return <View style={styles.centered}><Text style={styles.emptyText}>Only Heads, Admins and event teams (teachers & event co-ordinators) can manage events.</Text></View>;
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
    ...(isApprover ? [{ value: 'featured', label: 'Featured', icon: 'star-outline', count: lists.featured.length }] : []),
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
    <SafeAreaView style={styles.container} edges={['bottom', 'left', 'right']}>
      <View style={styles.header}>
        <Text style={styles.headerSub}>
          {sys ? 'All events on the platform' : orgAdmin ? `All events of ${user?.orgName || 'your organisation'}`
            : creator ? (crewEvents.length ? 'Events you created or help run' : 'Events you have created') : 'Events you help run as a teacher / event co-ordinator'}
        </Text>
        <FilterTabs style={{ marginTop: 10 }} value={filter} onChange={setFilter} options={tabs} />
      </View>
      <FlatList
        data={lists[filter]}
        keyExtractor={(i) => i.id}
        renderItem={renderItem}
        contentContainerStyle={{ padding: 16, paddingBottom: 96, flexGrow: 1 }}
        ListEmptyComponent={
          <View style={styles.centered}>
            <View style={styles.emptyIcon}><Ionicons name="calendar-clear-outline" size={30} color={Brand.primary} /></View>
            <Text style={styles.emptyText}>{EMPTY[filter]}</Text>
          </View>
        }
      />
      {creator && (
        <TouchableOpacity style={styles.fab} onPress={() => router.push('/organizeEvent')} activeOpacity={0.85}>
          <Ionicons name="add" size={22} color="#fff" />
          <Text style={styles.fabText}>New Event</Text>
        </TouchableOpacity>
      )}
      {crewFor && <EventCrewSheet event={crewFor} onClose={() => setCrewFor(null)} />}
      {limitFor && <RaiseLimitSheet event={limitFor} onClose={() => setLimitFor(null)} />}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Brand.canvas },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: Brand.canvas },
  header: { backgroundColor: Brand.surface, paddingTop: 12, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: Brand.border },
  headerSub: { fontSize: 13, color: Brand.textSubtle, paddingHorizontal: 16 },
  emptyIcon: { width: 70, height: 70, borderRadius: 35, backgroundColor: Brand.primarySoft, alignItems: 'center', justifyContent: 'center' },
  emptyText: { fontSize: 15, color: Brand.textMuted, marginTop: 14, textAlign: 'center' },
  fab: { position: 'absolute', right: 20, bottom: 24, flexDirection: 'row', alignItems: 'center', backgroundColor: Brand.primary, paddingHorizontal: 18, height: 52, borderRadius: 26, ...Shadow.lg, shadowColor: Brand.primary },
  fabText: { color: '#fff', fontWeight: '700', fontSize: 15, marginLeft: 6 },
});
