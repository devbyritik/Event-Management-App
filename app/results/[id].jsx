// Publish Results — pick 1st / 2nd / 3rd for an ended event, then issue certificates
// (position or participation) and award leaderboard points. For team events a whole TEAM is
// picked: every member gets that position's certificate, points and medal.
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
import { hasEventEnded, loadEntries, publishResults } from '../../lib/results';
import { appAlert } from '../../lib/dialog';
import CertificateDesignPicker from '../../components/CertificateDesignPicker';
import { takePendingPick } from '../../lib/certificateTemplates';

export default function PublishResultsScreen() {
  const { id } = useLocalSearchParams();
  const { user } = useAuth();
  const router = useRouter();

  const [event, setEvent] = useState(null);
  const [entries, setEntries] = useState([]);
  const [positions, setPositions] = useState({ 1: null, 2: null, 3: null });
  const [loading, setLoading] = useState(true);
  const [publishing, setPublishing] = useState(false);
  const [error, setError] = useState('');
  const [design, setDesign] = useState({ mode: 'default', single: null, winner: null, participation: null });

  // A design just uploaded from here ("Upload new design") is selected automatically.
  useFocusEffect(useCallback(() => {
    const pick = takePendingPick();
    if (!pick) return;
    setDesign((d) => ({ ...d, mode: pick.slot === 'single' ? 'single' : 'separate', [pick.slot]: pick.id }));
  }, []));

  // Template id per kind of certificate (null = built-in design).
  const templateIds = design.mode === 'single'
    ? { winner: design.single, participation: design.single }
    : design.mode === 'separate'
      ? { winner: design.winner, participation: design.participation }
      : { winner: null, participation: null };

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
        if (!hasEventEnded(e)) { setError('Results can be published after the event ends.'); return; }
        setEntries(await loadEntries(e.id));
      } catch (err) {
        console.error('Load results error:', err);
        setError('Could not load participants. ' + err.message);
      } finally {
        setLoading(false);
      }
    })();
  }, [id, user]);

  const positionOf = (regId) => [1, 2, 3].find((p) => positions[p] === regId) || null;
  const entryLabel = (e) => (e ? (e.teamName ? `Team ${e.teamName}` : e.people[0]?.name || 'Participant') : '');
  const peopleCount = new Set(entries.flatMap((e) => e.people.map((x) => x.userId))).size;
  const isTeamEvent = entries.some((e) => e.type === 'Team');

  const toggle = (regId, p) => {
    setPositions((prev) => {
      const next = { ...prev };
      // A team / person can hold only one position.
      [1, 2, 3].forEach((k) => { if (next[k] === regId) next[k] = null; });
      if (prev[p] !== regId) next[p] = regId;
      return next;
    });
  };

  const winnersCount = [1, 2, 3].filter((p) => positions[p]).length;

  const confirmPublish = () => {
    if (design.mode === 'single' && !design.single) {
      return appAlert('Choose a design', 'Select the certificate design for everyone, or switch to the Default design.', undefined, { type: 'warning' });
    }
    if (design.mode === 'separate' && (!design.winner || !design.participation)) {
      return appAlert('Choose both designs', 'Select a design for winners and one for participants, or switch to “One for all”.', undefined, { type: 'warning' });
    }
    const missing = [1, 2, 3].filter((p) => !positions[p] && entries.length >= p);
    const lines = [
      `${peopleCount} participant${peopleCount !== 1 ? 's' : ''} will receive a certificate.`,
      ...[1, 2, 3].filter((p) => positions[p]).map((p) => {
        const e = entries.find((x) => x.regId === positions[p]);
        return `${POSITION_META[p].medal} ${entryLabel(e)}${e?.teamName ? ` — all ${e.people.length} members` : ''}`;
      }),
      missing.length ? `\nNo winner chosen for: ${missing.map((p) => POSITION_META[p].label).join(', ')}.` : '',
      `\nDesign: ${design.mode === 'default' ? 'Default HeckFest certificate' : design.mode === 'single' ? 'Your design (one for all)' : 'Separate winner & participation designs'}`,
      '\nThis cannot be undone.',
    ];
    appAlert('Publish results?', lines.join('\n'), [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Publish', onPress: doPublish },
    ], { type: 'confirm' });
  };

  const doPublish = async () => {
    setPublishing(true);
    try {
      const { issued } = await publishResults({ event, entries, positions, actor: user, templateIds });
      appAlert('Results published 🎉', `${issued} certificate${issued !== 1 ? 's' : ''} issued and points added to the leaderboard.`);
      router.back();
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
          const active = positions[p] === item.regId;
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
            <Text style={styles.title}>{event.title}</Text>
            <Text style={styles.sub}>
              {isTeamEvent
                ? 'Tap 1, 2 or 3 to choose the winning teams — every member of a team gets its position. Everyone else gets a participation certificate.'
                : 'Tap 1, 2 or 3 to choose the winners. Everyone else gets a participation certificate.'}
            </Text>
            <View style={styles.podium}>
              {[1, 2, 3].map((p) => {
                const who = entries.find((x) => x.regId === positions[p]);
                return (
                  <View key={p} style={[styles.podiumSlot, { backgroundColor: POSITION_META[p].bg }]}>
                    <Text style={styles.podiumMedal}>{POSITION_META[p].medal}</Text>
                    <Text style={[styles.podiumName, { color: who ? Brand.text : Brand.placeholder }]} numberOfLines={1}>{who ? entryLabel(who) : 'Not set'}</Text>
                    <Text style={[styles.podiumPts, { color: POSITION_META[p].color }]}>+{POINTS[p]} pts</Text>
                  </View>
                );
              })}
            </View>
            <View style={styles.infoRow}>
              <Ionicons name="ribbon-outline" size={15} color={Brand.primary} />
              <Text style={styles.infoText}>Participation: +{POINTS.participation} pts each</Text>
            </View>
            <CertificateDesignPicker user={user} value={design} onChange={setDesign} />
            <Text style={styles.section}>
              {isTeamEvent ? `TEAMS & PARTICIPANTS (${entries.length} · ${peopleCount} people)` : `PARTICIPANTS (${peopleCount})`}
            </Text>
          </View>
        }
        ListEmptyComponent={
          <View style={styles.centered}>
            <Ionicons name="people-outline" size={36} color={Brand.textSubtle} />
            <Text style={styles.emptyText}>No one registered for this event, so there are no certificates to issue.</Text>
          </View>
        }
      />
      <View style={styles.footer}>
        <TouchableOpacity
          style={[styles.publishBtn, (publishing || entries.length === 0) && { opacity: 0.5 }]}
          disabled={publishing || entries.length === 0}
          onPress={confirmPublish}
          activeOpacity={0.85}
        >
          {publishing ? <ActivityIndicator color="#fff" /> : (
            <>
              <Ionicons name="trophy" size={18} color="#fff" />
              <Text style={styles.publishText}>Publish results · {winnersCount}/3 winners</Text>
            </>
          )}
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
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
