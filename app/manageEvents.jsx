// Manage Events — for Heads, Organisation Admins and System Admins.
//  Head:         events they created.
//  Org Admin:    every event of their organisation; can feature / un-feature them.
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
import FilterTabs from '../components/FilterTabs';
import { Brand, Radius, Shadow } from '../constants/brand';
import { visibilityOf } from '../constants/eventMeta';
import { formatDateTime, toDate } from '../constants/rewards';
import { canApproveEvent, canCreateEvents, isOrgAdmin, isSysAdmin } from '../constants/roles';
import { useAuth } from '../context/Authcontext';
import { db } from '../firebaseConfig';
import useNow from '../hooks/useNow';
import { hasEventEnded } from '../lib/results';
import { appAlert } from '../lib/dialog';
import { exportEventParticipants } from '../lib/participants';

const STATUS = {
  pending: { label: 'PENDING', color: Brand.warning, bg: Brand.warningSoft },
  approved: { label: 'APPROVED', color: Brand.success, bg: Brand.successSoft },
  rejected: { label: 'REJECTED', color: Brand.error, bg: Brand.errorBg },
};

const phaseOf = (e, now) => {
  const s = toDate(e.startDate)?.getTime();
  const en = toDate(e.endDate)?.getTime();
  if (en && en < now) return 'ended';
  if (s && s <= now) return 'live';
  return 'upcoming';
};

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
  const allowed = canCreateEvents(user?.role);
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('active');
  const [exportingId, setExportingId] = useState('');
  const now = useNow();

  useEffect(() => {
    if (!user || !allowed || noOrg) return;
    const col = collection(db, 'events');
    const q = sys
      ? query(col)
      : orgAdmin
        ? query(col, where('orgId', '==', myOrg))
        : query(col, where('organizerId', '==', user.uid));
    const unsub = onSnapshot(q, (snap) => {
      const rows = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      rows.sort((a, b) => (toDate(b.startDate)?.getTime() || 0) - (toDate(a.startDate)?.getTime() || 0));
      setEvents(rows);
      setLoading(false);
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
    }, (e) => { console.error('Manage events error:', e); setLoading(false); });
    return () => unsub();
  }, [user, allowed, sys, orgAdmin, myOrg, noOrg]);

  const needsResults = (e) => e.status === 'approved' && hasEventEnded(e, now) && !e.resultsPublished;

  const lists = useMemo(() => ({
    results: events.filter(needsResults),
    pending: events.filter((e) => e.status === 'pending'),
    active: events.filter((e) => e.status === 'approved' && !hasEventEnded(e, now)),
    featured: events.filter((e) => e.status === 'approved' && e.isFeatured && !hasEventEnded(e, now)),
    completed: events.filter((e) => e.resultsPublished),
    all: events,
  }), [events, now]); // eslint-disable-line react-hooks/exhaustive-deps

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

  if (!allowed) {
    return <View style={styles.centered}><Text style={styles.emptyText}>Only Heads and Admins can manage events.</Text></View>;
  }
  if (noOrg) {
    return <View style={styles.centered}><Text style={styles.emptyText}>Your account is not linked to an organisation yet. Ask the System Admin to assign you to one.</Text></View>;
  }
  if (loading) {
    return <View style={styles.centered}><ActivityIndicator size="large" color={Brand.primary} /></View>;
  }

  const renderItem = ({ item }) => {
    const st = STATUS[item.status] || STATUS.pending;
    const phase = phaseOf(item, now);
    const approved = item.status === 'approved';
    const ended = phase === 'ended';
    const showStar = approved && !ended && canFeature(item);
    const canAudience = item.orgId && canApproveEvent(user, item);
    const exporting = exportingId === item.id;
    return (
      <View style={styles.card}>
        <View style={styles.topRow}>
          <View style={styles.pillRow}>
            {!approved && (
              <View style={[styles.pill, { backgroundColor: st.bg }]}><Text style={[styles.pillText, { color: st.color }]}>{st.label}</Text></View>
            )}
            {approved && (
              <View style={[styles.pill, { backgroundColor: phase === 'live' ? Brand.successSoft : phase === 'ended' ? Brand.surfaceAlt : Brand.primarySoft }]}>
                <Text style={[styles.pillText, { color: phase === 'live' ? Brand.success : phase === 'ended' ? Brand.textMuted : Brand.primary }]}>
                  {phase === 'live' ? '● LIVE' : phase.toUpperCase()}
                </Text>
              </View>
            )}
            {item.resultsPublished && (
              <View style={[styles.pill, { backgroundColor: Brand.violetSoft }]}><Text style={[styles.pillText, { color: Brand.violet }]}>RESULTS OUT</Text></View>
            )}
          </View>
          {showStar ? (
            <TouchableOpacity
              style={[styles.starBtn, item.isFeatured && styles.starBtnOn]}
              onPress={() => toggleFeatured(item)}
              hitSlop={6}
              accessibilityLabel={item.isFeatured ? 'Remove from featured' : 'Feature this event'}
            >
              <Ionicons name={item.isFeatured ? 'star' : 'star-outline'} size={16} color={item.isFeatured ? '#fff' : Brand.accentText} />
            </TouchableOpacity>
          ) : null}
        </View>

        <TouchableOpacity onPress={() => router.push(`/event/${item.id}`)} activeOpacity={0.8}>
          <Text style={styles.title} numberOfLines={2}>{item.title}</Text>
          <View style={styles.metaLine}>
            <Ionicons name="calendar-outline" size={13} color={Brand.textSubtle} />
            <Text style={styles.meta} numberOfLines={1}>{formatDateTime(item.startDate)} → {formatDateTime(item.endDate)}</Text>
          </View>
          {isApprover ? (
            <View style={styles.metaLine}>
              <Ionicons name="person-outline" size={13} color={Brand.textSubtle} />
              <Text style={styles.meta} numberOfLines={1}>
                {item.organizerName}{item.department ? ` · ${item.department}` : ''}{sys ? ` · ${item.orgName || 'Platform'}` : ''}
              </Text>
            </View>
          ) : null}
        </TouchableOpacity>

        {item.orgId ? (
          <View style={styles.metaLine}>
            <Ionicons name={visibilityOf(item) === 'org' ? 'lock-closed-outline' : 'globe-outline'} size={13} color={Brand.textSubtle} />
            <Text style={styles.meta} numberOfLines={1}>{visibilityOf(item) === 'org' ? `Only ${item.orgName} members` : 'Open to everyone'}</Text>
            {canAudience && approved ? (
              <TouchableOpacity onPress={() => toggleVisibility(item)} hitSlop={8}>
                <Text style={styles.linkText}>Change</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        ) : null}

        {needsResults(item) && (
          <TouchableOpacity style={styles.resultsBtn} onPress={() => router.push(`/results/${item.id}`)} activeOpacity={0.85}>
            <Ionicons name="trophy-outline" size={17} color="#fff" />
            <Text style={styles.resultsBtnText}>Publish Results & Certificates</Text>
          </TouchableOpacity>
        )}

        {approved && (
          <View style={styles.actionBar}>
            <TouchableOpacity style={styles.action} onPress={() => router.push(`/participants/${item.id}`)} activeOpacity={0.7}>
              <Ionicons name="people-outline" size={19} color={Brand.primary} />
              <Text style={styles.actionText}>Participants</Text>
            </TouchableOpacity>
            <View style={styles.actionDivider} />
            <TouchableOpacity
              style={[styles.action, ended && styles.actionDisabled]}
              onPress={() => (ended
                ? appAlert('Event has ended', 'Tickets expire when the event ends, so there is nothing to scan.')
                : router.push(`/scanTickets/${item.id}`))}
              activeOpacity={0.7}
            >
              <Ionicons name="scan-outline" size={19} color={ended ? Brand.placeholder : Brand.primary} />
              <Text style={[styles.actionText, ended && { color: Brand.placeholder }]}>Scan QR</Text>
            </TouchableOpacity>
            <View style={styles.actionDivider} />
            <TouchableOpacity style={styles.action} onPress={() => askExport(item)} disabled={exporting} activeOpacity={0.7}>
              {exporting ? <ActivityIndicator size="small" color={Brand.success} /> : <Ionicons name="download-outline" size={19} color={Brand.success} />}
              <Text style={[styles.actionText, { color: Brand.success }]}>{exporting ? 'Exporting…' : 'Export'}</Text>
            </TouchableOpacity>
          </View>
        )}
      </View>
    );
  };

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
        <Text style={styles.headerSub}>{sys ? 'All events on the platform' : orgAdmin ? `All events of ${user?.orgName || 'your organisation'}` : 'Events you have created'}</Text>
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
      <TouchableOpacity style={styles.fab} onPress={() => router.push('/organizeEvent')} activeOpacity={0.85}>
        <Ionicons name="add" size={22} color="#fff" />
        <Text style={styles.fabText}>New Event</Text>
      </TouchableOpacity>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Brand.canvas },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: Brand.canvas },
  header: { backgroundColor: Brand.surface, paddingTop: 12, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: Brand.border },
  headerSub: { fontSize: 13, color: Brand.textSubtle, paddingHorizontal: 16 },
  card: { backgroundColor: Brand.surface, borderRadius: Radius.lg, paddingTop: 14, paddingHorizontal: 14, marginBottom: 12, borderWidth: 1, borderColor: Brand.border, overflow: 'hidden', ...Shadow.sm },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  pillRow: { flex: 1, flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 },
  pill: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: Radius.pill },
  pillText: { fontSize: 10.5, fontWeight: '800', letterSpacing: 0.6 },
  starBtn: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: Brand.accentSoft, marginLeft: 8 },
  starBtnOn: { backgroundColor: Brand.accent },
  title: { fontSize: 16.5, fontWeight: '800', color: Brand.text },
  metaLine: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 5 },
  meta: { flex: 1, fontSize: 12.5, color: Brand.textSubtle },
  linkText: { fontSize: 12.5, fontWeight: '800', color: Brand.primary },
  resultsBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', backgroundColor: Brand.accent, paddingVertical: 11, borderRadius: Radius.md, marginTop: 12 },
  resultsBtnText: { color: '#fff', fontWeight: '700', marginLeft: 6, fontSize: 14.5 },
  actionBar: { flexDirection: 'row', alignItems: 'center', borderTopWidth: 1, borderTopColor: Brand.border, marginTop: 12, marginHorizontal: -14 },
  action: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 12 },
  actionDisabled: { opacity: 0.7 },
  actionText: { fontSize: 13, fontWeight: '700', color: Brand.primary },
  actionDivider: { width: 1, height: 22, backgroundColor: Brand.border },
  emptyIcon: { width: 70, height: 70, borderRadius: 35, backgroundColor: Brand.primarySoft, alignItems: 'center', justifyContent: 'center' },
  emptyText: { fontSize: 15, color: Brand.textMuted, marginTop: 14, textAlign: 'center' },
  fab: { position: 'absolute', right: 20, bottom: 24, flexDirection: 'row', alignItems: 'center', backgroundColor: Brand.primary, paddingHorizontal: 18, height: 52, borderRadius: 26, ...Shadow.lg, shadowColor: Brand.primary },
  fabText: { color: '#fff', fontWeight: '700', fontSize: 15, marginLeft: 6 },
});
