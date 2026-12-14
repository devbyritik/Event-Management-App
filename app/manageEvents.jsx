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
import ChipSelect from '../components/ChipSelect';
import { Brand, Radius, Shadow } from '../constants/brand';
import { visibilityOf } from '../constants/eventMeta';
import { formatDateTime, toDate } from '../constants/rewards';
import { canApproveEvent, canCreateEvents, isOrgAdmin, isSysAdmin } from '../constants/roles';
import { useAuth } from '../context/Authcontext';
import { db } from '../firebaseConfig';
import useNow from '../hooks/useNow';
import { hasEventEnded } from '../lib/results';
import { appAlert } from '../lib/dialog';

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
  const [filter, setFilter] = useState('results');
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
    const autoFeature = next === 'public' && !e.isFeatured && !hasEventEnded(e, Date.now());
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
    if (next && hasEventEnded(e, Date.now())) {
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
    return (
      <View style={styles.card}>
        <View style={styles.pillRow}>
          <View style={[styles.pill, { backgroundColor: st.bg }]}><Text style={[styles.pillText, { color: st.color }]}>{st.label}</Text></View>
          {item.status === 'approved' && (
            <View style={[styles.pill, { backgroundColor: phase === 'live' ? Brand.accentSoft : Brand.surfaceAlt }]}>
              <Text style={[styles.pillText, { color: phase === 'live' ? Brand.accentText : Brand.textMuted }]}>{phase.toUpperCase()}</Text>
            </View>
          )}
          {item.resultsPublished && (
            <View style={[styles.pill, { backgroundColor: Brand.primarySoft }]}><Text style={[styles.pillText, { color: Brand.primary }]}>RESULTS OUT</Text></View>
          )}
          {item.isFeatured && item.status === 'approved' && phase !== 'ended' && (
            <View style={[styles.pill, { backgroundColor: Brand.accentSoft, flexDirection: 'row', alignItems: 'center', gap: 3 }]}>
              <Ionicons name="star" size={10} color={Brand.accentText} />
              <Text style={[styles.pillText, { color: Brand.accentText }]}>FEATURED</Text>
            </View>
          )}
        </View>
        <TouchableOpacity onPress={() => router.push(`/event/${item.id}`)} activeOpacity={0.8}>
          <Text style={styles.title}>{item.title}</Text>
          <Text style={styles.meta}>{formatDateTime(item.startDate)} → {formatDateTime(item.endDate)}</Text>
          {item.orgId ? (
            <Text style={styles.meta}>
              <Ionicons name={visibilityOf(item) === 'org' ? 'lock-closed-outline' : 'globe-outline'} size={12} color={Brand.textSubtle} />
              {' '}{visibilityOf(item) === 'org' ? `Only ${item.orgName} members` : 'Everyone'}
            </Text>
          ) : null}
          {isApprover ? <Text style={styles.meta}>By {item.organizerName}{item.department ? ` · ${item.department}` : ''}{sys ? ` · ${item.orgName || 'Platform'}` : ''}</Text> : null}
        </TouchableOpacity>
        {item.status === 'approved' && ((item.orgId && canApproveEvent(user, item)) || (canFeature(item) && phase !== 'ended')) && (
          <View style={styles.actionRow}>
            {item.orgId && canApproveEvent(user, item) && (
              <TouchableOpacity style={styles.audienceBtn} onPress={() => toggleVisibility(item)} activeOpacity={0.85}>
                <Ionicons name={visibilityOf(item) === 'org' ? 'globe-outline' : 'lock-closed-outline'} size={15} color={Brand.primary} />
                <Text style={styles.audienceBtnText}>{visibilityOf(item) === 'org' ? 'Open to everyone' : 'Make members only'}</Text>
              </TouchableOpacity>
            )}
            {canFeature(item) && phase !== 'ended' && (
              <TouchableOpacity
                style={[styles.audienceBtn, styles.featureBtn, item.isFeatured && styles.featureBtnOn]}
                onPress={() => toggleFeatured(item)}
                activeOpacity={0.85}
              >
                <Ionicons name={item.isFeatured ? 'star' : 'star-outline'} size={15} color={item.isFeatured ? '#fff' : Brand.accentText} />
                <Text style={[styles.audienceBtnText, { color: item.isFeatured ? '#fff' : Brand.accentText }]}>{item.isFeatured ? 'Featured' : 'Feature'}</Text>
              </TouchableOpacity>
            )}
          </View>
        )}
        {item.status === 'approved' && (
          <View style={styles.actionRow}>
            <TouchableOpacity style={[styles.audienceBtn, styles.peopleBtn]} onPress={() => router.push(`/participants/${item.id}`)} activeOpacity={0.85}>
              <Ionicons name="people-outline" size={15} color={Brand.success} />
              <Text style={[styles.audienceBtnText, { color: Brand.success }]}>Participants & Export</Text>
            </TouchableOpacity>
            {phase !== 'ended' && (
              <TouchableOpacity style={styles.audienceBtn} onPress={() => router.push(`/scanTickets/${item.id}`)} activeOpacity={0.85}>
                <Ionicons name="scan-outline" size={15} color={Brand.primary} />
                <Text style={styles.audienceBtnText}>Scan Tickets</Text>
              </TouchableOpacity>
            )}
          </View>
        )}
        {needsResults(item) && (
          <TouchableOpacity style={styles.resultsBtn} onPress={() => router.push(`/results/${item.id}`)} activeOpacity={0.85}>
            <Ionicons name="trophy-outline" size={17} color="#fff" />
            <Text style={styles.resultsBtnText}>Publish Results & Certificates</Text>
          </TouchableOpacity>
        )}
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.container} edges={['bottom', 'left', 'right']}>
      <View style={styles.header}>
        <Text style={styles.headerSub}>{sys ? 'All events on the platform' : orgAdmin ? `All events of ${user?.orgName || 'your organisation'}` : 'Events you have created'}</Text>
        <ChipSelect
          size="sm"
          style={{ marginTop: 10 }}
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'results', label: `Needs results (${lists.results.length})` },
            { value: 'active', label: `Active (${lists.active.length})` },
            ...(isApprover ? [{ value: 'featured', label: `Featured (${lists.featured.length})` }] : []),
            { value: 'pending', label: `Pending (${lists.pending.length})` },
            { value: 'completed', label: `Completed (${lists.completed.length})` },
            { value: 'all', label: `All (${lists.all.length})` },
          ]}
        />
      </View>
      <FlatList
        data={lists[filter]}
        keyExtractor={(i) => i.id}
        renderItem={renderItem}
        contentContainerStyle={{ padding: 16, flexGrow: 1 }}
        ListEmptyComponent={
          <View style={styles.centered}>
            <View style={styles.emptyIcon}><Ionicons name="calendar-clear-outline" size={30} color={Brand.primary} /></View>
            <Text style={styles.emptyText}>No events here.</Text>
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
  header: { backgroundColor: Brand.surface, padding: 16, paddingTop: 12, borderBottomWidth: 1, borderBottomColor: Brand.border },
  headerSub: { fontSize: 13.5, color: Brand.textSubtle },
  audienceBtn: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 6, backgroundColor: Brand.primarySoft, paddingHorizontal: 12, paddingVertical: 7, borderRadius: Radius.pill },
  audienceBtnText: { fontSize: 13, fontWeight: '700', color: Brand.primary },
  card: { backgroundColor: Brand.surface, borderRadius: Radius.lg, padding: 16, marginBottom: 12, borderWidth: 1, borderColor: Brand.border, ...Shadow.sm },
  pillRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6, marginBottom: 8 },
  pill: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: Radius.pill },
  pillText: { fontSize: 10.5, fontWeight: '800', letterSpacing: 0.6 },
  actionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
  peopleBtn: { backgroundColor: Brand.successSoft },
  featureBtn: { backgroundColor: Brand.accentSoft, borderWidth: 1, borderColor: Brand.accent + '55' },
  featureBtnOn: { backgroundColor: Brand.accent, borderColor: Brand.accent },
  title: { fontSize: 17, fontWeight: '800', color: Brand.text },
  meta: { fontSize: 12.5, color: Brand.textSubtle, marginTop: 4 },
  resultsBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', backgroundColor: Brand.accent, paddingVertical: 11, borderRadius: Radius.md, marginTop: 14 },
  resultsBtnText: { color: '#fff', fontWeight: '700', marginLeft: 6, fontSize: 14.5 },
  emptyIcon: { width: 70, height: 70, borderRadius: 35, backgroundColor: Brand.primarySoft, alignItems: 'center', justifyContent: 'center' },
  emptyText: { fontSize: 15, color: Brand.textMuted, marginTop: 14, textAlign: 'center' },
  fab: { position: 'absolute', right: 20, bottom: 24, flexDirection: 'row', alignItems: 'center', backgroundColor: Brand.primary, paddingHorizontal: 18, height: 52, borderRadius: 26, ...Shadow.lg, shadowColor: Brand.primary },
  fabText: { color: '#fff', fontWeight: '700', fontSize: 15, marginLeft: 6 },
});
