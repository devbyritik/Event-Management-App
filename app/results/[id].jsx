// Publish Results — pick 1st / 2nd / 3rd for an ended event, then issue certificates
// (position or participation) and award leaderboard points. Each place can have SEVERAL winners
// (ties). For team events whole TEAMS are picked: every member gets that position's
// certificate, points and medal, so the leaderboard ranks people, not teams.
// Events with an activity plan: first the list of activities; each one is published on its own once
// it has ended.
import { Ionicons } from '@expo/vector-icons';
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { doc, getDoc } from 'firebase/firestore';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Brand, HeaderOptions, Radius, Shadow } from '../../constants/brand';
import { POINTS, POSITION_META } from '../../constants/rewards';
import { canApproveEvent, canCreateEvents } from '../../constants/roles';
import { useAuth } from '../../context/Authcontext';
import { db } from '../../firebaseConfig';
import useNow from '../../hooks/useNow';
import { timeLabel } from '../../lib/activityPlan';
import { activityStates, hasEventEnded, loadCoordinators, loadEntries, publishResults } from '../../lib/results';
import { appAlert } from '../../lib/dialog';
import CertificateDesignPicker from '../../components/CertificateDesignPicker';
import { sampleCertificate, takePendingPick } from '../../lib/certificateTemplates';

const STATES = {
  ready: { text: 'Ready to publish', color: Brand.primary, bg: Brand.primarySoft },
  published: { text: 'Published', color: Brand.success, bg: Brand.successSoft },
  running: { text: 'Not ended yet', color: Brand.textMuted, bg: Brand.surfaceAlt },
  empty: { text: 'No one joined', color: Brand.textMuted, bg: Brand.surfaceAlt },
};

// Nothing left to publish: only the co-ordinators' certificates.
const FINISH = 'finish';

export default function PublishResultsScreen() {
  const { id } = useLocalSearchParams();
  const { user } = useAuth();
  const router = useRouter();
  const now = useNow(30000);

  const [event, setEvent] = useState(null);
  const [allEntries, setAllEntries] = useState([]);
  const [activityId, setActivityId] = useState(null); // the activity being published, or FINISH
  const [crew, setCrew] = useState([]);
  const [positions, setPositions] = useState({ 1: [], 2: [], 3: [] });
  const [loading, setLoading] = useState(true);
  const [publishing, setPublishing] = useState(false);
  const [error, setError] = useState('');
  const [design, setDesign] = useState({ mode: 'single', single: null, winner: null, participation: null, coordinator: null });

  // A design just uploaded from here ("Upload new design") is selected automatically.
  useFocusEffect(useCallback(() => {
    const pick = takePendingPick();
    if (!pick) return;
    setDesign((d) => ({ ...d, mode: pick.slot === 'single' ? 'single' : 'separate', [pick.slot]: pick.id }));
  }, []));

  // Template id per kind of certificate.
  const templateIds = design.mode === 'single'
    ? { winner: design.single, participation: design.single, coordinator: design.single }
    : { winner: design.winner, participation: design.participation, coordinator: design.coordinator };

  useEffect(() => {
    if (!id || !user) return;
    (async () => {
      try {
        const snap = await getDoc(doc(db, 'events', String(id)));
        if (!snap.exists()) { setError('Event not found.'); return; }
        const e = { id: snap.id, ...snap.data() };
        setEvent(e);
        const allowed = canApproveEvent(user, e) || (canCreateEvents(user.role) && e.organizerId === user.uid);
        if (!allowed) { setError('Only the event organizer or an admin can publish results.'); return; }
        if (e.resultsPublished) { setError('Results for this event are already published.'); return; }
        const planned = activityStates(e).length > 0;
        if (!planned && !hasEventEnded(e)) { setError('Results can be published after the event ends.'); return; }
        const [people, staff] = await Promise.all([loadEntries(e.id), loadCoordinators(e)]);
        setAllEntries(people);
        setCrew(staff);
      } catch (err) {
        console.error('Load results error:', err);
        setError('Could not load participants. ' + err.message);
      } finally {
        setLoading(false);
      }
    })();
  }, [id, user]);

  // Activities and where each one stands ([] = the event has no plan).
  const counts = {};
  allEntries.forEach((e) => { if (e.activityId) counts[e.activityId] = (counts[e.activityId] || 0) + 1; });
  const activities = activityStates(event, now, counts).sort((a, b) => a.start - b.start);
  const activity = activities.find((a) => a.id === activityId) || null;
  // The last one also finishes the event and gives the co-ordinators their certificates.
  const last = !activities.length || activities.every((a) => a.id === activityId || a.state === 'published' || a.state === 'empty');
  const finishing = activityId === FINISH;
  const canFinish = activities.length > 0 && hasEventEnded(event, now) && activities.every((a) => a.state === 'published' || a.state === 'empty');
  const entries = finishing ? [] : activity ? allEntries.filter((e) => e.activityId === activity.id) : allEntries;
  const coordinators = last ? crew : [];
  // What the certificates and the design check use: the activity's name and time.
  const shownEvent = activity ? { ...event, title: `${activity.name}, ${event.title}`, activityName: activity.name, startDate: activity.start, endDate: activity.end } : event;

  const openActivity = (a) => {
    setPositions({ 1: [], 2: [], 3: [] });
    setActivityId(a.id);
  };

  const positionOf = (regId) => [1, 2, 3].find((p) => positions[p].includes(regId)) || null;
  const winnersOf = (p) => positions[p].map((regId) => entries.find((x) => x.regId === regId)).filter(Boolean);
  const entryLabel = (e) => (e ? (e.teamName ? `Team ${e.teamName}` : e.people[0]?.name || 'Participant') : '');
  const peopleCount = new Set(entries.flatMap((e) => e.people.map((x) => x.userId))).size;
  const isTeamEvent = entries.some((e) => e.type === 'Team');

  // Several teams / people can share a place; each one can hold only ONE place.
  const toggle = (regId, p) => {
    setPositions((prev) => {
      const had = prev[p].includes(regId);
      const next = { 1: [], 2: [], 3: [] };
      [1, 2, 3].forEach((k) => { next[k] = prev[k].filter((r) => r !== regId); });
      if (!had) next[p] = [...next[p], regId];
      return next;
    });
  };

  // Certificates with real names from this event, for the design previews.
  const sampleFor = (kind, person, entry) => ({
    ...sampleCertificate(kind, { event: kind === 'coordinator' ? event : shownEvent, team: isTeamEvent }),
    ...(person ? { recipientName: person.name, recipientOrgName: person.orgName, teamName: entry?.teamName || null } : {}),
  });
  const topPlace = [1, 2, 3].find((p) => positions[p].length);
  const firstWinner = topPlace ? winnersOf(topPlace)[0] : entries[0];
  const firstOther = entries.find((e) => !positionOf(e.regId)) || entries[0];
  const samples = {
    winner: { ...sampleFor('winner', firstWinner?.people[0], firstWinner), position: topPlace || 1 },
    participation: sampleFor('participation', firstOther?.people[0], firstOther),
    coordinator: sampleFor('coordinator', coordinators[0]),
  };
  const nobody = !finishing && entries.length === 0 && coordinators.length === 0;

  const winnersCount = [1, 2, 3].reduce((n, p) => n + positions[p].length, 0);
  const winnerWord = isTeamEvent ? 'team' : 'winner';

  const confirmPublish = () => {
    // Certificates are always printed on an uploaded design — there is no default one.
    const winners = new Set([1, 2, 3].flatMap((p) => winnersOf(p).flatMap((e) => e.people.map((x) => x.userId))));
    const needed = [
      winners.size > 0 && 'winner',
      peopleCount > winners.size && 'participation',
      coordinators.length > 0 && 'coordinator',
    ].filter((k) => k && !templateIds[k]);
    if (needed.length) {
      const names = needed.map((k) => ({ winner: 'winners', participation: 'participants', coordinator: 'co-ordinators' }[k]));
      const list = names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0];
      const slot = design.mode === 'single' ? 'single' : needed[0];
      return appAlert(
        'Certificate design required',
        `Results can't be published yet because no certificate has been uploaded for ${design.mode === 'single' ? 'this event' : list}. Upload your certificate, or choose one you have already saved.`,
        [
          { text: 'Not now', style: 'cancel' },
          { text: 'Upload certificate', onPress: () => router.push({ pathname: '/certificateDesigner', params: { pickFor: slot, team: isTeamEvent ? '1' : '0' } }) },
        ],
        { type: 'warning' },
      );
    }
    const needsDesign = entries.length > 0 || coordinators.length > 0;
    const missing = [1, 2, 3].filter((p) => !positions[p].length && entries.length >= p);
    const lines = [
      finishing ? '' : `${peopleCount} participant${peopleCount !== 1 ? 's' : ''} will receive a certificate.`,
      ...[1, 2, 3].filter((p) => positions[p].length).map((p) => {
        const list = winnersOf(p)
          .map((e) => `${entryLabel(e)}${e.teamName ? ` (${e.people.length} member${e.people.length !== 1 ? 's' : ''})` : ''}`)
          .join(', ');
        return `${POSITION_META[p].medal} ${list}`;
      }),
      missing.length ? `\nNo winner chosen for: ${missing.map((p) => POSITION_META[p].label).join(', ')}.` : '',
      coordinators.length ? `🤝 ${coordinators.length} co-ordinator${coordinators.length !== 1 ? 's' : ''} will receive a certificate.` : '',
      needsDesign && `\nDesign: ${design.mode === 'single' ? 'one for all' : 'separate for winners, participants and co-ordinators'}. Have you checked the preview?`,
      '\nThis cannot be undone.',
    ].filter(Boolean);
    appAlert(activity ? `Publish results of ${activity.name}?` : finishing ? 'Finish this event?' : 'Publish results?', lines.join('\n'), [
      { text: 'Cancel', style: 'cancel' },
      { text: finishing ? 'Finish' : 'Publish', onPress: doPublish },
    ], { type: 'confirm' });
  };

  const doPublish = async () => {
    setPublishing(true);
    try {
      const { issued } = await publishResults({ event, entries, coordinators, positions, actor: user, templateIds, activity, last });
      appAlert(
        activity ? `${activity.name}: results published 🎉` : finishing ? 'Event finished' : 'Results published 🎉',
        `${issued} certificate${issued !== 1 ? 's' : ''} issued${finishing ? '' : ' and points added to the leaderboard'}.${activity && last ? ' That was the last activity, so the event is finished.' : ''}`,
      );
      if (last) { router.back(); return; }
      setEvent((e) => ({ ...e, activityResults: { ...e.activityResults, [activity.id]: { people: peopleCount } } }));
      setActivityId(null);
    } catch (err) {
      console.error('Publish results error:', err);
      appAlert('Could not publish results', 'Nothing was lost — you can safely try again.\n\n' + err.message, undefined, { type: 'error' });
    } finally {
      setPublishing(false);
    }
  };

  const header = <Stack.Screen options={{ ...HeaderOptions, title: 'Publish Results', headerTitleAlign: 'center' }} />;

  if (loading) {
    return <View style={styles.centered}>{header}<ActivityIndicator size="large" color={Brand.primary} /></View>;
  }
  if (error) {
    return (
      <View style={styles.centered}>
        {header}
        <View style={styles.emptyIcon}><Ionicons name="alert-circle-outline" size={32} color={Brand.warning} /></View>
        <Text style={styles.emptyText}>{error}</Text>
      </View>
    );
  }

  if (activities.length && !activity && !finishing) {
    return (
      <SafeAreaView style={styles.container} edges={['bottom', 'left', 'right']}>
        {header}
        <FlatList
          data={activities}
          keyExtractor={(a) => a.id}
          contentContainerStyle={{ padding: 16 }}
          ListHeaderComponent={
            <View style={{ marginBottom: 16 }}>
              <Text style={styles.title}>{event.title}</Text>
              <Text style={styles.sub}>Choose an activity to declare its results. You can publish each one as soon as it has ended, or all of them after the whole event.</Text>
            </View>
          }
          renderItem={({ item: a }) => {
            const look = STATES[a.state];
            const n = counts[a.id] || 0;
            return (
              <TouchableOpacity style={[styles.row, a.state !== 'ready' && { opacity: 0.75 }]} onPress={() => openActivity(a)} disabled={a.state !== 'ready'} activeOpacity={0.8} accessibilityRole="button" accessibilityLabel={`${a.name}, ${look.text}`}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.name}>{a.name}</Text>
                  <Text style={styles.meta}>{timeLabel(a)}</Text>
                  {n ? <Text style={styles.meta}>{n} {a.mode === 'solo' ? 'participant' : 'entr'}{a.mode === 'solo' ? (n !== 1 ? 's' : '') : (n !== 1 ? 'ies' : 'y')}</Text> : null}
                </View>
                <View style={[styles.state, { backgroundColor: look.bg }]}><Text style={[styles.stateText, { color: look.color }]}>{look.text}</Text></View>
                {a.state === 'ready' ? <Ionicons name="chevron-forward" size={18} color={Brand.primary} style={{ marginLeft: 6 }} /> : null}
              </TouchableOpacity>
            );
          }}
          ListFooterComponent={canFinish ? (
            <TouchableOpacity style={styles.finish} onPress={() => setActivityId(FINISH)} activeOpacity={0.85} accessibilityRole="button">
              <Text style={styles.finishText}>{crew.length ? 'Give co-ordinators their certificates' : 'Finish the event'}</Text>
            </TouchableOpacity>
          ) : null}
        />
      </SafeAreaView>
    );
  }

  const renderItem = ({ item }) => {
    const pos = positionOf(item.regId);
    const team = !!item.teamName;
    return (
      <View style={[styles.row, pos && { borderColor: POSITION_META[pos].color, backgroundColor: POSITION_META[pos].bg }]}>
        <View style={{ flex: 1 }}>
          <Text style={styles.name}>{entryLabel(item)}</Text>
          {team ? (
            <Text style={styles.meta} numberOfLines={3}>
              {item.people.length} member{item.people.length !== 1 ? 's' : ''} · {item.people.map((x) => x.name).join(', ')}
            </Text>
          ) : (
            <Text style={styles.meta}>{[item.people[0]?.instituteId, item.people[0]?.orgName].filter(Boolean).join(' · ') || 'Individual'}</Text>
          )}
          {item.unlinked?.length ? (
            <Text style={[styles.meta, { color: Brand.warning }]} numberOfLines={2}>
              No account (no certificate): {item.unlinked.join(', ')}
            </Text>
          ) : null}
        </View>
        {[1, 2, 3].map((p) => {
          const active = positions[p].includes(item.regId);
          return (
            <TouchableOpacity
              key={p}
              onPress={() => toggle(item.regId, p)}
              style={[styles.medalBtn, active && { backgroundColor: POSITION_META[p].color, borderColor: POSITION_META[p].color }]}
              accessibilityLabel={`Set ${entryLabel(item)} as ${POSITION_META[p].label}`}
            >
              <Text style={[styles.medalText, active && { color: '#fff' }]}>{p}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.container} edges={['bottom', 'left', 'right']}>
      {header}
      <FlatList
        data={entries}
        keyExtractor={(i) => i.regId}
        renderItem={renderItem}
        contentContainerStyle={{ padding: 16, paddingBottom: 24, flexGrow: 1 }}
        ListHeaderComponent={
          <View>
            {activity || finishing ? (
              <TouchableOpacity style={styles.all} onPress={() => setActivityId(null)} disabled={publishing} hitSlop={8} accessibilityRole="button">
                <Ionicons name="arrow-back" size={16} color={Brand.primary} />
                <Text style={styles.allText}>All activities</Text>
              </TouchableOpacity>
            ) : null}
            <Text style={styles.title}>{shownEvent.title}</Text>
            {finishing ? <Text style={styles.sub}>Every activity is done. This gives the co-ordinators their certificates and finishes the event.</Text> : (
            <Text style={styles.sub}>
              {isTeamEvent
                ? 'Tap 1, 2 or 3 to choose the winning teams. A place can have more than one team, and every member gets that place’s points. Everyone else gets a participation certificate.'
                : 'Tap 1, 2 or 3 to choose the winners. A place can have more than one person. Everyone else gets a participation certificate.'}
            </Text>
            )}
            {finishing ? null : <View style={styles.podium}>
              {[1, 2, 3].map((p) => {
                const who = winnersOf(p);
                return (
                  <View key={p} style={[styles.podiumSlot, { backgroundColor: POSITION_META[p].bg }]}>
                    <Text style={styles.podiumMedal}>{POSITION_META[p].medal}</Text>
                    <Text style={[styles.podiumName, { color: who.length ? Brand.text : Brand.placeholder }]} numberOfLines={1}>
                      {who.length ? entryLabel(who[0]) : 'Not set'}
                    </Text>
                    {who.length > 1 ? (
                      <Text style={[styles.podiumMore, { color: POSITION_META[p].color }]} numberOfLines={1}>
                        +{who.length - 1} more · {who.length} {winnerWord}s
                      </Text>
                    ) : null}
                    <Text style={[styles.podiumPts, { color: POSITION_META[p].color }]}>+{POINTS[p]} pts{isTeamEvent ? ' each' : ''}</Text>
                  </View>
                );
              })}
            </View>}
            {finishing ? null : <View style={styles.infoRow}>
              <Ionicons name="ribbon-outline" size={15} color={Brand.primary} />
              <Text style={styles.infoText}>Participation: +{POINTS.participation} pts each{activity ? ', once for the whole event' : ''}</Text>
            </View>}
            <View style={styles.infoRow}>
              <Ionicons name="people-outline" size={15} color={Brand.primary} />
              <Text style={[styles.infoText, { flex: 1 }]}>
                {!last ? 'Co-ordinators get their certificate with the last activity.' : coordinators.length
                  ? `Co-ordinators who get a certificate: ${coordinators.map((c) => c.name).join(', ')}`
                  : 'No event co-ordinators added. Add them in Manage Events → event team to give them certificates.'}
              </Text>
            </View>
            <CertificateDesignPicker user={user} event={shownEvent} isTeamEvent={isTeamEvent} samples={samples} value={design} onChange={setDesign} />
            {finishing ? null : <Text style={styles.section}>
              {isTeamEvent ? `TEAMS & PARTICIPANTS (${entries.length} · ${peopleCount} people)` : `PARTICIPANTS (${peopleCount})`}
            </Text>}
          </View>
        }
        ListEmptyComponent={finishing ? null :
          <View style={styles.centered}>
            <Ionicons name="people-outline" size={36} color={Brand.textSubtle} />
            <Text style={styles.emptyText}>No one registered for this event.</Text>
          </View>
        }
      />
      <View style={styles.footer}>
        <TouchableOpacity
          style={[styles.publishBtn, (publishing || nobody) && { opacity: 0.5 }]}
          disabled={publishing || nobody}
          onPress={confirmPublish}
          activeOpacity={0.85}
        >
          {publishing ? <ActivityIndicator color="#fff" /> : (
            <>
              <Ionicons name="trophy" size={18} color="#fff" />
              <Text style={styles.publishText}>{finishing ? 'Finish event' : `Publish results · ${winnersCount} ${winnerWord}${winnersCount !== 1 ? 's' : ''}`}</Text>
            </>
          )}
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  finish: { backgroundColor: Brand.primary, borderRadius: Radius.md, paddingVertical: 14, alignItems: 'center', marginTop: 8 },
  finishText: { color: Brand.onPrimary, fontWeight: '700', fontSize: 15.5 },
  all: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 12 },
  allText: { color: Brand.primary, fontWeight: '700', fontSize: 14 },
  state: { borderRadius: Radius.pill, paddingHorizontal: 10, paddingVertical: 5, marginLeft: 8 },
  stateText: { fontSize: 12, fontWeight: '700' },
  container: { flex: 1, backgroundColor: Brand.canvas },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: Brand.canvas },
  emptyIcon: { width: 70, height: 70, borderRadius: 35, backgroundColor: Brand.warningSoft, alignItems: 'center', justifyContent: 'center' },
  emptyText: { fontSize: 15, color: Brand.textMuted, marginTop: 14, textAlign: 'center', lineHeight: 21 },
  title: { fontSize: 22, fontWeight: '800', color: Brand.text },
  sub: { fontSize: 13.5, color: Brand.textSubtle, marginTop: 4, lineHeight: 19 },
  podium: { flexDirection: 'row', gap: 8, marginTop: 16 },
  podiumSlot: { flex: 1, borderRadius: Radius.lg, padding: 12, alignItems: 'center' },
  podiumMedal: { fontSize: 26 },
  podiumName: { fontSize: 13, fontWeight: '700', marginTop: 4 },
  podiumPts: { fontSize: 11.5, fontWeight: '800', marginTop: 2 },
  podiumMore: { fontSize: 11, fontWeight: '700', marginTop: 1 },
  infoRow: { flexDirection: 'row', alignItems: 'center', marginTop: 12, backgroundColor: Brand.primarySoft, padding: 10, borderRadius: Radius.md },
  infoText: { marginLeft: 6, color: Brand.primaryDark, fontWeight: '600', fontSize: 13 },
  section: { fontSize: 12, fontWeight: '800', color: Brand.textSubtle, letterSpacing: 1, marginTop: 20, marginBottom: 10 },
  row: { flexDirection: 'row', alignItems: 'center', backgroundColor: Brand.surface, padding: 12, borderRadius: Radius.md, borderWidth: 1.5, borderColor: Brand.border, marginBottom: 8, ...Shadow.sm },
  name: { fontSize: 15, fontWeight: '700', color: Brand.text },
  meta: { fontSize: 12.5, color: Brand.textSubtle, marginTop: 2 },
  medalBtn: { width: 34, height: 34, borderRadius: 17, borderWidth: 1.5, borderColor: Brand.borderStrong, alignItems: 'center', justifyContent: 'center', marginLeft: 6, backgroundColor: Brand.surface },
  medalText: { fontWeight: '800', color: Brand.textMuted },
  footer: { padding: 16, paddingTop: 12, backgroundColor: Brand.surface, borderTopWidth: 1, borderTopColor: Brand.border },
  publishBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', backgroundColor: Brand.accent, paddingVertical: 15, borderRadius: Radius.md },
  publishText: { color: '#fff', fontWeight: '700', fontSize: 16, marginLeft: 8 },
});
