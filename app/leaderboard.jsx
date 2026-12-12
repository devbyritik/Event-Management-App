// Leaderboard — everyone can see the ranking and their OWN rank.
// Points come from published event results (see constants/rewards.js).
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { collection, limit, onSnapshot, orderBy, query } from 'firebase/firestore';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Brand, DeepGradient, Radius, Shadow } from '../constants/brand';
import { POINTS } from '../constants/rewards';
import { useAuth } from '../context/Authcontext';
import { db } from '../firebaseConfig';
import { getMyRank, withRanks } from '../lib/leaderboard';

const TOP_N = 50;
const PODIUM = { 1: { medal: '🥇', color: '#B7791F', h: 110 }, 2: { medal: '🥈', color: '#64748B', h: 86 }, 3: { medal: '🥉', color: '#B45309', h: 70 } };

export default function LeaderboardScreen() {
  const { user } = useAuth();
  const [rows, setRows] = useState([]);
  const [mine, setMine] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const loadMine = useCallback(async () => {
    if (!user) return;
    try { setMine(await getMyRank(user.uid)); } catch (e) { console.error('Rank error:', e); }
  }, [user]);

  useEffect(() => {
    const q = query(collection(db, 'leaderboard'), orderBy('points', 'desc'), limit(TOP_N));
    const unsub = onSnapshot(q, (snap) => {
      setRows(withRanks(snap.docs.map((d) => ({ id: d.id, ...d.data() }))));
      setLoading(false);
      loadMine();
    }, (e) => { console.error('Leaderboard error:', e); setLoading(false); });
    return () => unsub();
  }, [loadMine]);

  const onRefresh = async () => { setRefreshing(true); await loadMine(); setRefreshing(false); };

  if (loading) return <View style={styles.centered}><ActivityIndicator size="large" color={Brand.primary} /></View>;

  const top3 = rows.slice(0, 3);
  const rest = rows.slice(3);

  const Header = (
    <View>
      <LinearGradient colors={DeepGradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.myCard}>
        <View style={styles.glow} />
        <Text style={styles.myLabel}>YOUR RANK</Text>
        <View style={styles.myRow}>
          <Text style={[styles.myRank, !mine?.rank && { fontSize: 26 }]}>{mine?.rank ? `#${mine.rank}` : 'Unranked'}</Text>
          <View style={{ marginLeft: 14, flex: 1 }}>
            <Text style={styles.myPoints}>{mine?.points ?? 0} points</Text>
            <Text style={styles.mySub}>
              {mine?.ranked ? `out of ${mine.total} ranked participant${mine.total === 1 ? '' : 's'}` : 'Join an event — you get points once its results are published'}
            </Text>
          </View>
        </View>
        <View style={styles.myStats}>
          {[['🎖️', mine?.eventsParticipated || 0, 'Events'], ['🥇', mine?.gold || 0, 'Gold'], ['🥈', mine?.silver || 0, 'Silver'], ['🥉', mine?.bronze || 0, 'Bronze']].map(([e, v, l]) => (
            <View key={l} style={styles.myStat}>
              <Text style={styles.myStatNum}>{e} {v}</Text>
              <Text style={styles.myStatLabel}>{l}</Text>
            </View>
          ))}
        </View>
      </LinearGradient>

      {top3.length > 0 && (
        <View style={styles.podium}>
          {[top3[1], top3[0], top3[2]].map((r, i) => {
            if (!r) return <View key={`e${i}`} style={{ flex: 1 }} />;
            const p = PODIUM[Math.min(r.rank, 3)];
            const me = r.id === user?.uid;
            return (
              <View key={r.id} style={styles.podiumCol}>
                <Text style={{ fontSize: 26 }}>{p.medal}</Text>
                <Text style={[styles.podiumName, me && { color: Brand.primary }]} numberOfLines={1}>{me ? 'You' : r.fullName}</Text>
                <Text style={styles.podiumPts}>{r.points} pts</Text>
                <View style={[styles.podiumBar, { height: p.h, backgroundColor: p.color }]}>
                  <Text style={styles.podiumRank}>{r.rank}</Text>
                </View>
              </View>
            );
          })}
        </View>
      )}

      <View style={styles.howCard}>
        <Ionicons name="information-circle-outline" size={18} color={Brand.primary} />
        <Text style={styles.howText}>
          Earn points when event results are published: 🥇 {POINTS[1]} · 🥈 {POINTS[2]} · 🥉 {POINTS[3]} · participation {POINTS.participation}
        </Text>
      </View>
      {rest.length > 0 && <Text style={styles.section}>TOP {TOP_N}</Text>}
    </View>
  );

  return (
    <SafeAreaView style={styles.container} edges={['bottom', 'left', 'right']}>
      <FlatList
        data={rest}
        keyExtractor={(i) => i.id}
        ListHeaderComponent={Header}
        contentContainerStyle={{ padding: 16, paddingBottom: 30 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Brand.primary} />}
        renderItem={({ item }) => {
          const me = item.id === user?.uid;
          return (
            <View style={[styles.row, me && styles.rowMe]}>
              <Text style={[styles.rank, me && { color: Brand.primary }]}>{item.rank}</Text>
              <View style={styles.avatar}><Text style={styles.avatarText}>{(item.fullName || '?').charAt(0).toUpperCase()}</Text></View>
              <View style={{ flex: 1 }}>
                <Text style={styles.name} numberOfLines={1}>{item.fullName}{me ? ' (you)' : ''}</Text>
                <Text style={styles.meta} numberOfLines={1}>{[item.orgName || 'External', item.department].filter(Boolean).join(' · ')} · {item.eventsParticipated || 0} events</Text>
              </View>
              <Text style={styles.pts}>{item.points}</Text>
            </View>
          );
        }}
        ListEmptyComponent={rows.length === 0 ? (
          <View style={{ alignItems: 'center', padding: 30 }}>
            <Ionicons name="trophy-outline" size={40} color={Brand.textSubtle} />
            <Text style={styles.emptyText}>The leaderboard is empty. Points appear once event results are published.</Text>
          </View>
        ) : null}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Brand.canvas },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: Brand.canvas },
  myCard: { borderRadius: Radius.xl, padding: 20, overflow: 'hidden' },
  glow: { position: 'absolute', top: -60, right: -40, width: 180, height: 180, borderRadius: 90, backgroundColor: 'rgba(249,115,22,0.18)' },
  myLabel: { color: Brand.heroTextMuted, fontSize: 11.5, fontWeight: '800', letterSpacing: 1.4 },
  myRow: { flexDirection: 'row', alignItems: 'center', marginTop: 6 },
  myRank: { color: '#fff', fontSize: 44, fontWeight: '800', letterSpacing: -1 },
  myPoints: { color: Brand.heroAccent, fontSize: 18, fontWeight: '800' },
  mySub: { color: Brand.heroTextMuted, fontSize: 12.5, marginTop: 2 },
  myStats: { flexDirection: 'row', marginTop: 16, backgroundColor: 'rgba(255,255,255,0.1)', borderRadius: Radius.md, paddingVertical: 10 },
  myStat: { flex: 1, alignItems: 'center' },
  myStatNum: { color: '#fff', fontWeight: '800', fontSize: 14 },
  myStatLabel: { color: Brand.heroTextMuted, fontSize: 11, marginTop: 2 },
  podium: { flexDirection: 'row', alignItems: 'flex-end', marginTop: 22, gap: 10 },
  podiumCol: { flex: 1, alignItems: 'center' },
  podiumName: { fontSize: 13, fontWeight: '700', color: Brand.text, marginTop: 4, maxWidth: '100%' },
  podiumPts: { fontSize: 12, color: Brand.textSubtle, marginBottom: 6 },
  podiumBar: { width: '100%', borderTopLeftRadius: 12, borderTopRightRadius: 12, alignItems: 'center', paddingTop: 8 },
  podiumRank: { color: '#fff', fontSize: 22, fontWeight: '800' },
  howCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: Brand.primarySoft, padding: 12, borderRadius: Radius.md, marginTop: 16 },
  howText: { flex: 1, marginLeft: 8, color: Brand.primaryDark, fontSize: 12.5, lineHeight: 18 },
  section: { fontSize: 12, fontWeight: '800', color: Brand.textSubtle, letterSpacing: 1, marginTop: 20, marginBottom: 10 },
  row: { flexDirection: 'row', alignItems: 'center', backgroundColor: Brand.surface, padding: 12, borderRadius: Radius.md, marginBottom: 8, borderWidth: 1, borderColor: Brand.border, ...Shadow.sm },
  rowMe: { borderColor: Brand.primary, backgroundColor: Brand.primarySoft },
  rank: { width: 30, fontSize: 15, fontWeight: '800', color: Brand.textMuted },
  avatar: { width: 36, height: 36, borderRadius: 18, backgroundColor: Brand.primarySoft, alignItems: 'center', justifyContent: 'center', marginRight: 10 },
  avatarText: { color: Brand.primary, fontWeight: '800' },
  name: { fontSize: 15, fontWeight: '700', color: Brand.text },
  meta: { fontSize: 12, color: Brand.textSubtle, marginTop: 1 },
  pts: { fontSize: 16, fontWeight: '800', color: Brand.primary, marginLeft: 8 },
  emptyText: { fontSize: 14.5, color: Brand.textMuted, marginTop: 12, textAlign: 'center' },
});
