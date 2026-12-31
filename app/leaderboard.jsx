// Leaderboard — individual people only (team members each earn their own points, so teams are
// never ranked). Everyone can see the ranking and their OWN rank.
// Dense ranking: equal points share a place (300, 300, 250 → 1st, 1st, 2nd), so ties for
// People who belong to an organisation also get a tab with only their organisation's ranking.
// 1st / 2nd / 3rd all get that place's medal. Points come from published event results.
//
// "Night stage" design: dark stage with spotlights and the podium (people sharing a place stand
// together), then a white sheet with your rank + medal counts, the points as small coins and the
// rest of the top 20.
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { Stack, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Modal, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, Ellipse, LinearGradient as SvgGradient, Polygon, RadialGradient, Rect, Stop } from 'react-native-svg';
import { Brand } from '../constants/brand';
import { POINTS } from '../constants/rewards';
import { useAuth } from '../context/Authcontext';
import { getMyRank, watchTop } from '../lib/leaderboard';

const TOP_N = 20;

const INK = '#1F1A3D';
const MUTED = '#6B6785';
const LINE = '#EEEAF7';
// Night stage: deep indigo at the top, a little lighter violet down at the podium.
const STAGE = ['#2B2178', '#3D2F9E', '#5142BE'];

// Podium places: avatar colours, block height and the coloured edge on top of the block.
const PLACE = {
  1: { size: 62, bg: ['#FFE08A', '#F5B323'], text: '#6B4300', edge: '#F5B83D', h: 70 },
  2: { size: 46, bg: ['#F4F2FF', '#DCD8F5'], text: '#3B2D9A', edge: '#D8D5EE', h: 50 },
  3: { size: 46, bg: ['#FFD9BF', '#F6A66E'], text: '#9A3F0E', edge: '#F2925A', h: 38 },
};

// Coins: the points each result is worth.
const COINS = [
  { key: 'gold', value: POINTS[1], label: '1st', bg: '#F7C948', border: '#E3A912', text: '#6B4A00' },
  { key: 'silver', value: POINTS[2], label: '2nd', bg: '#DADDEB', border: '#B7BBD0', text: '#454B66' },
  { key: 'bronze', value: POINTS[3], label: '3rd', bg: '#F4A974', border: '#DA8248', text: '#6B2E0B' },
  { key: 'joined', value: POINTS.participation, label: 'Joined', bg: '#8F80F2', border: '#6E5DE6', text: '#FFFFFF' },
];
const MEDAL = { gold: COINS[0], silver: COINS[1], bronze: COINS[2] };

const initials = (name) => {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  return (parts.length === 1 ? parts[0].slice(0, 2) : parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
};

// "2 gold · 1 silver · 4 bronze" — only the medals they actually have.
const medalList = (p) => ['gold', 'silver', 'bronze'].map((k) => [k, Number(p?.[k]) || 0]).filter(([, n]) => n > 0);

// Small medal coins with counts (list rows).
function MedalDots({ person }) {
  const list = medalList(person);
  if (!list.length) return null;
  return (
    <View style={styles.dots}>
      {list.map(([k, n]) => (
        <View key={k} style={styles.dotItem}>
          <View style={[styles.dot, { backgroundColor: MEDAL[k].bg, borderColor: MEDAL[k].border }]} />
          <Text style={styles.dotText}>{n}</Text>
        </View>
      ))}
    </View>
  );
}

// Stage backdrop: night gradient + three spotlight cones (narrow at the top, widening down onto
// 2nd, 1st and 3rd place) with a soft pool of light on the floor under each. Drawn in a 100 × 100
// box stretched over the whole stage, so it fits every screen size.
const CONES = [
  { top: [14, 24], bottom: [2, 42], pool: 22 },  // → 2nd (left)
  { top: [46, 54], bottom: [31, 69], pool: 50 }, // → 1st (centre)
  { top: [76, 86], bottom: [58, 98], pool: 78 }, // → 3rd (right)
];
function StageBackdrop() {
  return (
    <Svg style={StyleSheet.absoluteFill} viewBox="0 0 100 100" preserveAspectRatio="none" pointerEvents="none">
      <Defs>
        <SvgGradient id="night" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={STAGE[0]} />
          <Stop offset="0.55" stopColor={STAGE[1]} />
          <Stop offset="1" stopColor={STAGE[2]} />
        </SvgGradient>
        <SvgGradient id="beam" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#C9C0FF" stopOpacity="0.42" />
          <Stop offset="0.6" stopColor="#B3A8FF" stopOpacity="0.16" />
          <Stop offset="1" stopColor="#A89CFF" stopOpacity="0.02" />
        </SvgGradient>
        <RadialGradient id="pool" cx="50%" cy="50%" rx="50%" ry="50%">
          <Stop offset="0" stopColor="#D8D0FF" stopOpacity="0.28" />
          <Stop offset="1" stopColor="#D8D0FF" stopOpacity="0" />
        </RadialGradient>
      </Defs>
      <Rect x="0" y="0" width="100" height="100" fill="url(#night)" />
      {CONES.map((c) => (
        <Polygon key={c.pool} points={`${c.top[0]},0 ${c.top[1]},0 ${c.bottom[1]},74 ${c.bottom[0]},74`} fill="url(#beam)" />
      ))}
      {CONES.map((c) => (
        <Ellipse key={`p${c.pool}`} cx={c.pool} cy="74" rx="17" ry="7" fill="url(#pool)" />
      ))}
    </Svg>
  );
}

// One podium place: the people sharing it (up to 2 shown, then +n), their points and the block.
function PodiumSlot({ n, group, isMe, nameOf, onMore }) {
  const p = PLACE[n];
  const shown = group.slice(0, 2);
  return (
    <View style={styles.slot}>
      {n === 1 && group.length ? <MaterialCommunityIcons name="crown" size={22} color="#F5B83D" style={{ marginBottom: -2 }} /> : null}
      {group.length ? (
        <View style={styles.avatars}>
          {shown.map((r, i) => (
            <LinearGradient
              key={r.id}
              colors={p.bg}
              style={[styles.podAvatar, { width: p.size, height: p.size, borderRadius: p.size / 2, marginLeft: i ? -p.size * 0.28 : 0, zIndex: 2 - i }]}
            >
              <Text style={[styles.podInitials, { color: p.text, fontSize: n === 1 ? 20 : 15 }]}>{initials(r.fullName)}</Text>
            </LinearGradient>
          ))}
          {group.length > 2 ? (
              <TouchableOpacity style={styles.moreBubble} onPress={() => onMore(n)} hitSlop={10} activeOpacity={0.8} accessibilityLabel={`${group.length - 2} more tied at this place, show names`}>
                <Text style={styles.moreText}>+{group.length - 2}</Text>
              </TouchableOpacity>
            ) : null}
        </View>
      ) : (
        <View style={[styles.emptyAvatar, { width: p.size, height: p.size, borderRadius: p.size / 2 }]}>
          <Ionicons name="person-outline" size={n === 1 ? 24 : 18} color="rgba(255,255,255,0.75)" />
        </View>
      )}
      <Text style={[styles.podName, group.some(isMe) && { color: '#FFE08A' }]} numberOfLines={2}>
        {group.length ? shown.map(nameOf).join('\n') : 'No one yet'}
      </Text>
      <Text style={styles.podPts} numberOfLines={1}>
        {group.length ? `${group[0].points} points${group.length > 1 ? ` · ${group.length} tied` : ''}` : `${n === 1 ? '1st' : n === 2 ? '2nd' : '3rd'} place`}
      </Text>
      <LinearGradient colors={['rgba(132,116,235,0.95)', 'rgba(98,82,206,0.95)']} style={[styles.block, { height: p.h }]}>
        <View style={[styles.blockEdge, { backgroundColor: p.edge }]} />
        <Text style={styles.blockNum}>{n}</Text>
      </LinearGradient>
    </View>
  );
}

export default function LeaderboardScreen() {
  const { user } = useAuth();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const myOrg = user?.orgId || '';
  const [tab, setTab] = useState('global'); // 'org' | 'global'
  const orgId = tab === 'org' ? myOrg : '';
  const [board, setBoard] = useState({ orgId: null, rows: [] });
  const [standing, setStanding] = useState({ orgId: null, mine: null });
  const loading = board.orgId !== orgId;
  const rows = loading ? [] : board.rows;
  const mine = standing.orgId === orgId ? standing.mine : null;
  const [refreshing, setRefreshing] = useState(false);
  const [morePlace, setMorePlace] = useState(null); // podium place whose extra tied names are open

  const loadMine = useCallback(async () => {
    if (!user) return;
    try { setStanding({ orgId, mine: await getMyRank(user.uid, orgId) }); } catch (e) { console.error('Rank error:', e); }
  }, [user, orgId]);

  // Only while signed in: this screen can still be open behind the profile when you log out, and
  // the leaderboard can't be read without an account.
  const uid = user?.uid;
  useEffect(() => {
    if (!uid) return undefined;
    return watchTop({
      orgId,
      n: TOP_N,
      onRows: (best) => { setBoard({ orgId, rows: best }); loadMine(); },
      onError: (e) => { console.error('Leaderboard error:', e); setBoard({ orgId, rows: [] }); },
    });
  }, [uid, orgId, loadMine]);

  const onRefresh = async () => { setRefreshing(true); await loadMine(); setRefreshing(false); };

  const header = <Stack.Screen options={{ headerShown: false }} />;
  // Website: same data and actions, drawn for wide screens (see web/).
  if (Platform.OS === 'web') {
    const LeaderboardWeb = require('../web/Leaderboard').default;
    return <LeaderboardWeb rows={rows} mine={mine} uid={user?.uid} loading={loading} topN={TOP_N} tab={tab} setTab={setTab} orgName={myOrg ? user?.orgName || 'My organisation' : ''} />;
  }
  if (board.orgId === null) return <View style={styles.centered}>{header}<ActivityIndicator size="large" color="#fff" /></View>;

  // People sharing each podium place (ties included); everyone else is listed below.
  // You come first in a tie, so you're one of the 2 shown on the podium.
  const place = (n) => rows.filter((r) => r.rank === n).sort((a, b) => Number(b.id === user?.uid) - Number(a.id === user?.uid));
  const listRows = rows.filter((r) => r.rank > 3);
  const isMe = (r) => r.id === user?.uid;
  const nameOf = (r) => (isMe(r) ? 'You' : (r.fullName || 'Participant'));

  const myMedals = medalList(mine);
  const Header = (
    <View>
      {/* ---------- Stage ---------- */}
      <View style={[styles.stage, { paddingTop: insets.top + 6 }]}>
        <StageBackdrop />
        <View style={styles.topBar}>
          <TouchableOpacity style={styles.backBtn} onPress={() => router.back()} hitSlop={10} accessibilityLabel="Back">
            <Ionicons name="arrow-back" size={22} color="#fff" />
          </TouchableOpacity>
          <Text style={styles.topTitle}>Leaderboard</Text>
          <View style={styles.backBtn} />
        </View>
        {myOrg ? (
          <View style={styles.tabs} accessibilityRole="tablist">
            {[['org', 'My organisation'], ['global', 'Global']].map(([k, label]) => (
              <TouchableOpacity key={k} style={[styles.tab, tab === k && styles.tabOn]} onPress={() => setTab(k)} activeOpacity={0.85} accessibilityRole="tab" accessibilityState={{ selected: tab === k }}>
                <Text style={[styles.tabText, tab === k && styles.tabTextOn]}>{label}</Text>
              </TouchableOpacity>
            ))}
          </View>
        ) : null}
        <View style={styles.podium}>
          <PodiumSlot n={2} group={place(2)} isMe={isMe} nameOf={nameOf} onMore={setMorePlace} />
          <PodiumSlot n={1} group={place(1)} isMe={isMe} nameOf={nameOf} onMore={setMorePlace} />
          <PodiumSlot n={3} group={place(3)} isMe={isMe} nameOf={nameOf} onMore={setMorePlace} />
        </View>
      </View>

      {/* ---------- Sheet: my rank, coins, list title ---------- */}
      <View style={styles.sheetTop}>
        <Text style={styles.youTitle}>
          {mine?.rank ? `You are #${mine.rank} with ${mine.points} points` : 'You are not ranked yet'}
        </Text>
        {mine?.rank ? (
          myMedals.length ? (
            <View style={styles.youMedals}>
              {myMedals.map(([k, n], i) => (
                <View key={k} style={styles.youMedal}>
                  {i ? <Text style={styles.youSep}>·</Text> : null}
                  <View style={[styles.dot, { backgroundColor: MEDAL[k].bg, borderColor: MEDAL[k].border }]} />
                  <Text style={styles.youSub}>{n} {k}</Text>
                </View>
              ))}
            </View>
          ) : <Text style={styles.youSub}>No medals yet · win a top 3 place to earn one</Text>
        ) : (
          <Text style={styles.youSub}>{mine?.points ?? 0} points. Join an event to earn some</Text>
        )}

        <View style={styles.coins}>
          {COINS.map((c) => (
            <View key={c.key} style={styles.coinItem}>
              <View style={[styles.coin, { backgroundColor: c.bg, borderColor: c.border }]}>
                <Text style={[styles.coinText, { color: c.text }]}>{c.value}</Text>
              </View>
              <Text style={styles.coinLabel}>{c.label}</Text>
            </View>
          ))}
        </View>

        <View style={styles.listHead}>
          <Text style={styles.listTitle}>Top {TOP_N}</Text>
          <Text style={styles.listHint}>points</Text>
        </View>
      </View>
    </View>
  );

  return (
    <View style={styles.container}>
      {header}
      <FlatList
        data={listRows}
        keyExtractor={(i) => i.id}
        ListHeaderComponent={Header}
        contentContainerStyle={{ flexGrow: 1, backgroundColor: '#FFFFFF', paddingBottom: insets.bottom + 16 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#fff" colors={[Brand.primary]} />}
        showsVerticalScrollIndicator={false}
        renderItem={({ item, index }) => {
          const me = isMe(item);
          return (
            <View style={[styles.row, me && styles.rowMe]}>
              {index > 0 && !me && !isMe(listRows[index - 1]) ? <View style={styles.rowLine} /> : null}
              <Text style={[styles.rank, me && { color: Brand.primary }]}>{item.rank}</Text>
              {me ? (
                <View style={[styles.avatar, styles.avatarMe]}><Ionicons name="person" size={17} color="#fff" /></View>
              ) : (
                <View style={styles.avatar}><Text style={styles.avatarText}>{initials(item.fullName)}</Text></View>
              )}
              <View style={{ flex: 1 }}>
                <Text style={styles.name} numberOfLines={1}>{me ? 'You' : item.fullName || 'Participant'}</Text>
                <Text style={styles.meta} numberOfLines={1}>{[item.orgName || 'External', item.department].filter(Boolean).join(', ')}</Text>
              </View>
              <View style={styles.ptsCol}>
                <Text style={styles.pts}>{item.points}</Text>
                <MedalDots person={item} />
              </View>
            </View>
          );
        }}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Text style={styles.emptyTitle}>{rows.length ? `4th to ${TOP_N}th place are open` : 'The leaderboard is empty'}</Text>
            <Text style={styles.emptySub}>{rows.length ? 'Join an event and take a spot' : 'Points appear once event results are published'}</Text>
          </View>
        }
      />

      {/* Small pop-up: the other people tied at a podium place (the ones behind "+n"). */}
      <Modal visible={morePlace != null} transparent animationType="fade" onRequestClose={() => setMorePlace(null)}>
        <Pressable style={styles.popBackdrop} onPress={() => setMorePlace(null)}>
          {morePlace != null ? (() => {
            const group = place(morePlace);
            const hidden = group.slice(2);
            return (
              <Pressable style={styles.pop} onPress={() => {}}>
                <View style={styles.popHead}>
                  <Text style={styles.popTitle}>{hidden.length} more at {morePlace === 1 ? '1st' : morePlace === 2 ? '2nd' : '3rd'} place</Text>
                  <TouchableOpacity onPress={() => setMorePlace(null)} hitSlop={10} accessibilityLabel="Close">
                    <Ionicons name="close" size={18} color={MUTED} />
                  </TouchableOpacity>
                </View>
                <Text style={styles.popSub}>{group[0]?.points ?? 0} points · {group.length} tied</Text>
                <ScrollView style={{ maxHeight: 220 }} showsVerticalScrollIndicator={false}>
                  {hidden.map((r) => (
                    <View key={r.id} style={styles.popRow}>
                      <View style={styles.popAvatar}><Text style={styles.popInitials}>{initials(r.fullName)}</Text></View>
                      <Text style={[styles.popName, isMe(r) && { color: Brand.primary }]} numberOfLines={1}>{nameOf(r)}</Text>
                    </View>
                  ))}
                </ScrollView>
              </Pressable>
            );
          })() : null}
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: STAGE[0] },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: STAGE[1] },
  tabs: { flexDirection: 'row', alignSelf: 'center', gap: 4, padding: 4, marginTop: 10, marginBottom: 14, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.14)' },
  tab: { paddingHorizontal: 16, paddingVertical: 8, borderRadius: 999 },
  tabOn: { backgroundColor: '#FFFFFF' },
  tabText: { color: '#E4DFFF', fontSize: 13.5, fontWeight: '700' },
  tabTextOn: { color: '#3D2F9E' },
  // Stage
  stage: { paddingHorizontal: 12, paddingBottom: 26, overflow: 'hidden' },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 44 },
  backBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  topTitle: { color: '#fff', fontSize: 17, fontWeight: '800' },
  podium: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, marginTop: 8 },
  slot: { flex: 1, alignItems: 'center' },
  avatars: { flexDirection: 'row', alignItems: 'center' },
  podAvatar: { alignItems: 'center', justifyContent: 'center', borderWidth: 3, borderColor: '#FFFFFF' },
  podInitials: { fontWeight: '900', letterSpacing: 0.3 },
  moreBubble: { marginLeft: -8, minWidth: 24, height: 24, borderRadius: 12, paddingHorizontal: 4, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  moreText: { fontSize: 10.5, fontWeight: '800', color: STAGE[1] },
  emptyAvatar: { alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderStyle: 'dashed', borderColor: 'rgba(255,255,255,0.6)' },
  podName: { color: '#fff', fontSize: 11.5, fontWeight: '800', textAlign: 'center', marginTop: 5, lineHeight: 14 },
  podPts: { color: 'rgba(255,255,255,0.72)', fontSize: 10.5, fontWeight: '600', marginTop: 1, marginBottom: 6 },
  block: { alignSelf: 'stretch', borderTopLeftRadius: 10, borderTopRightRadius: 10, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  blockEdge: { position: 'absolute', top: 0, left: 0, right: 0, height: 4 },
  blockNum: { color: '#fff', fontSize: 22, fontWeight: '900' },
  // Sheet
  sheetTop: { backgroundColor: '#FFFFFF', borderTopLeftRadius: 24, borderTopRightRadius: 24, marginTop: -18, paddingTop: 16, paddingHorizontal: 16 },
  youTitle: { fontSize: 15.5, fontWeight: '800', color: INK, textAlign: 'center' },
  youMedals: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', flexWrap: 'wrap', marginTop: 4 },
  youMedal: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  youSep: { color: MUTED, marginHorizontal: 6 },
  youSub: { fontSize: 12.5, color: MUTED, textAlign: 'center', marginTop: 3 },
  coins: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 14, paddingHorizontal: 4 },
  coinItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  coin: { minWidth: 30, height: 30, borderRadius: 15, paddingHorizontal: 4, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  coinText: { fontSize: 11, fontWeight: '900' },
  coinLabel: { fontSize: 12, color: MUTED, fontWeight: '600' },
  listHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginTop: 16, marginBottom: 4 },
  listTitle: { fontSize: 15, fontWeight: '800', color: INK },
  listHint: { fontSize: 12, color: MUTED, fontWeight: '600' },
  // Rows
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, paddingHorizontal: 16, backgroundColor: '#FFFFFF' },
  rowMe: { backgroundColor: '#EFEBFF' },
  rowLine: { position: 'absolute', top: 0, left: 82, right: 16, height: 1, backgroundColor: LINE },
  rank: { width: 24, fontSize: 13.5, fontWeight: '800', color: MUTED, textAlign: 'center', marginRight: 8 },
  avatar: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#EFEBFF', alignItems: 'center', justifyContent: 'center', marginRight: 10 },
  avatarMe: { backgroundColor: Brand.primary },
  avatarText: { color: Brand.primary, fontWeight: '800', fontSize: 12.5 },
  name: { fontSize: 14, fontWeight: '700', color: INK },
  meta: { fontSize: 11.5, color: MUTED, marginTop: 1 },
  ptsCol: { alignItems: 'flex-end', marginLeft: 8 },
  pts: { fontSize: 15, fontWeight: '800', color: INK },
  dots: { flexDirection: 'row', gap: 6, marginTop: 2 },
  dotItem: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  dot: { width: 10, height: 10, borderRadius: 5, borderWidth: 1.5 },
  dotText: { fontSize: 10.5, fontWeight: '700', color: MUTED },
  empty: { alignItems: 'center', paddingVertical: 36, paddingHorizontal: 24 },
  emptyTitle: { fontSize: 14, fontWeight: '800', color: INK, textAlign: 'center' },
  emptySub: { fontSize: 12.5, color: MUTED, marginTop: 3, textAlign: 'center' },
  // "+n" pop-up
  popBackdrop: { flex: 1, backgroundColor: 'rgba(20,16,48,0.35)', alignItems: 'center', justifyContent: 'center', padding: 40 },
  pop: { width: 240, backgroundColor: '#FFFFFF', borderRadius: 18, paddingHorizontal: 14, paddingTop: 12, paddingBottom: 8, shadowColor: '#1F1A3D', shadowOpacity: 0.25, shadowRadius: 16, shadowOffset: { width: 0, height: 8 }, elevation: 10 },
  popHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  popTitle: { fontSize: 14, fontWeight: '800', color: INK },
  popSub: { fontSize: 11.5, color: MUTED, marginTop: 1, marginBottom: 6 },
  popRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6 },
  popAvatar: { width: 26, height: 26, borderRadius: 13, backgroundColor: '#EFEBFF', alignItems: 'center', justifyContent: 'center' },
  popInitials: { fontSize: 10, fontWeight: '800', color: Brand.primary },
  popName: { flex: 1, fontSize: 13.5, fontWeight: '600', color: INK },
});
