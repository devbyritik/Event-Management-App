// Registered Events — my registrations (my own + the ones my teams made for me), live.
// Pastel background, compact top row (back · title · count), then Discover-style text tabs
// with small red counts:
//   Upcoming — not started yet, soonest first.
//   Live     — started and not ended yet, ending soonest first.
//   Expired  — ended in the last 30 days, most recent first (older ones are hidden).
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { Stack, useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, Text, TouchableOpacity, View, Platform } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Brand, Radius } from '../constants/brand';
import { useAuth } from '../context/Authcontext';
import useNow from '../hooks/useNow';
import { joinLabel, useMyRegistrations } from '../lib/registrations';

const DAY = 24 * 60 * 60 * 1000;
const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const INK = '#1F1A3D';
const MUTED = '#6B6785';
const LIVE_RED = '#E5383B';

const toJs = (ts) => (ts?.toDate ? ts.toDate() : null);
const timeOf = (d) => d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
const dayOf = (d) => d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });

// "2d 4h" / "3h 20m" / "45m"
const durationText = (ms) => {
    const mins = Math.max(1, Math.floor(ms / 60000));
    const d = Math.floor(mins / 1440);
    const h = Math.floor((mins % 1440) / 60);
    const m = mins % 60;
    if (d > 0) return h ? `${d}d ${h}h` : `${d}d`;
    if (h > 0) return m ? `${h}h ${m}m` : `${h}h`;
    return `${m}m`;
};

const RegisteredEventsScreen = () => {
    const { user } = useAuth();
    const router = useRouter();
    const now = useNow(60000);
    const [filter, setFilter] = useState('upcoming'); // 'upcoming' | 'expired'
    // My registrations — my own and the ones my teams made for me (live).
    const { items, loaded } = useMyRegistrations(user?.uid);

    const endOf = (r) => (r.eventEndDate?.toDate ? r.eventEndDate.toDate().getTime() : null);
    const startOf = (r) => (r.eventStartDate?.toDate ? r.eventStartDate.toDate().getTime() : null);
    // Not ended yet (same rule as before), split into "not started" and "happening now".
    const notEnded = items.filter((r) => { const e = endOf(r); return !e || e >= now; });
    const isLive = (r) => { const st = startOf(r); return st !== null && st <= now; };
    const upcomingEvents = notEnded
        .filter((r) => !isLive(r))
        .sort((a, b) => (startOf(a) || 0) - (startOf(b) || 0));
    const liveEvents = notEnded
        .filter(isLive)
        .sort((a, b) => (endOf(a) ?? Infinity) - (endOf(b) ?? Infinity));
    // Expired: ended in the last 30 days. Older ones are hidden.
    const expiredEvents = items
        .filter((r) => { const e = endOf(r); return e && e < now && e >= now - 30 * DAY; })
        .sort((a, b) => (endOf(b) || 0) - (endOf(a) || 0));

    const data = filter === 'upcoming' ? upcomingEvents : filter === 'live' ? liveEvents : expiredEvents;

    const filters = [
        { value: 'upcoming', label: 'Upcoming', count: upcomingEvents.length },
        { value: 'live', label: 'Live', count: liveEvents.length },
        { value: 'expired', label: 'Expired', count: expiredEvents.length },
    ];

    // Website: same data and actions, drawn for wide screens (see web/).
    if (Platform.OS === 'web') {
        const MyEventsWeb = require('../web/MyEvents').default;
        return <MyEventsWeb items={data} loaded={loaded} filter={filter} setFilter={setFilter} filters={filters} now={now} durationText={durationText} />;
    }

    const renderEventItem = ({ item, index }) => {
        const start = toJs(item.eventStartDate);
        const end = toJs(item.eventEndDate);
        const live = !!start && start.getTime() <= now && (!end || end.getTime() > now);
        const ended = !!end && end.getTime() < now;
        const sameDay = start && end && start.toDateString() === end.toDateString();
        const when = start
            ? `${dayOf(start)}, ${timeOf(start)}${end ? ` – ${sameDay ? timeOf(end) : `${dayOf(end)}, ${timeOf(end)}`}` : ''}`
            : end ? `Ends ${dayOf(end)}, ${timeOf(end)}` : 'Date to be announced';
        const status = live
            ? { text: end ? `Live · ends in ${durationText(end.getTime() - now)}` : 'Live now', color: LIVE_RED, bg: '#FDECEE', icon: 'radio-outline' }
            : ended
                ? { text: `Ended ${dayOf(end)}`, color: '#8A86A0', bg: '#F1EFF6', icon: 'checkmark-done-outline' }
                : start
                    ? { text: `Starts in ${durationText(start.getTime() - now)}`, color: Brand.primary, bg: '#EFEBFF', icon: 'hourglass-outline' }
                    : null;
        return (
            <TouchableOpacity
                style={[styles.card, index === 0 && styles.cardFirst, index === data.length - 1 && styles.cardLast]}
                activeOpacity={0.85}
                disabled={!item.eventId}
                onPress={() => router.push(`/event/${item.eventId}`)}
            >
                {index > 0 ? <View style={styles.cardDivider} /> : null}
                <View style={[styles.cardInner, ended && styles.faded]}>
                    <View style={[styles.dateBlock, live && styles.dateBlockLive, ended && styles.dateBlockEnded]}>
                        {live ? (
                            <>
                                <Ionicons name="radio-outline" size={20} color={LIVE_RED} />
                                <Text style={styles.liveText}>Live</Text>
                            </>
                        ) : start ? (
                            <>
                                <Text style={[styles.dateMonth, ended && { color: '#8A86A0' }]}>{MONTH_SHORT[start.getMonth()]}</Text>
                                <Text style={[styles.dateDay, ended && { color: '#8A86A0' }]}>{start.getDate()}</Text>
                            </>
                        ) : (
                            <Ionicons name="calendar-outline" size={20} color={Brand.primary} />
                        )}
                    </View>

                    <View style={styles.cardBody}>
                        <Text style={styles.eventName} numberOfLines={2}>{item.eventName}</Text>
                        <View style={styles.metaRow}>
                            <Ionicons name="time-outline" size={13} color={MUTED} />
                            <Text style={styles.meta} numberOfLines={1}>{when}</Text>
                        </View>
                        {!!item.location && (
                            <View style={styles.metaRow}>
                                <Ionicons name="location-outline" size={13} color={MUTED} />
                                <Text style={styles.meta} numberOfLines={1}>{item.location}</Text>
                            </View>
                        )}
                        <View style={styles.metaRow}>
                            <Ionicons name={item.type === 'Team' ? 'people-outline' : 'person-outline'} size={13} color={Brand.primary} />
                            <Text style={[styles.meta, { color: Brand.primary, fontWeight: '700' }]} numberOfLines={1}>
                                {item.joins ? item.joins.map(joinLabel).join(', ') : item.teamName ? `Team: ${item.teamName}` : item.type === 'Team' ? 'Team' : 'Solo'}
                            </Text>
                        </View>
                        {status ? (
                            <View style={[styles.statusPill, { backgroundColor: status.bg }]}>
                                <Ionicons name={status.icon} size={12} color={status.color} />
                                <Text style={[styles.statusText, { color: status.color }]}>{status.text}</Text>
                            </View>
                        ) : null}
                    </View>

                    {!!item.eventId && (
                        <TouchableOpacity
                            style={styles.ticketBtn}
                            onPress={() => router.push(`/tickets/${item.id}`)}
                            hitSlop={6}
                            accessibilityLabel="View entry ticket"
                        >
                            <Ionicons name="qr-code-outline" size={18} color={Brand.primary} />
                            <Text style={styles.ticketBtnText}>Ticket</Text>
                        </TouchableOpacity>
                    )}
                </View>
            </TouchableOpacity>
        );
    };

    const empty = filter === 'upcoming'
        ? { icon: 'calendar-clear-outline', title: 'No upcoming events', text: items.length ? 'Find something new to join in Discover.' : 'You haven\u2019t registered for any events yet.' }
        : filter === 'live'
            ? { icon: 'radio-outline', title: 'Nothing live right now', text: 'Events you joined show up here while they are happening.' }
            : { icon: 'time-outline', title: 'No expired events', text: 'Events you joined that ended in the last 30 days show up here.' };

    return (
        <SafeAreaView style={styles.container} edges={['top', 'bottom', 'left', 'right']}>
            {/* Own compact top row instead of the header bar. */}
            <Stack.Screen options={{ headerShown: false }} />
            <LinearGradient colors={['#ECE6FF', '#F6E8F3', '#F1E8FA', '#E3ECFF']} locations={[0, 0.35, 0.65, 1]} style={StyleSheet.absoluteFill} pointerEvents="none" />

            {/* ---------- Top row + text tabs (on the pastel background) ---------- */}
            <View style={styles.top}>
                <View style={styles.header}>
                    <TouchableOpacity style={styles.backRound} onPress={() => router.back()} hitSlop={8} accessibilityLabel="Back">
                        <Ionicons name="arrow-back" size={20} color={INK} />
                    </TouchableOpacity>
                    <View style={{ flex: 1 }}>
                        <Text style={styles.title} numberOfLines={1}>Registered Events</Text>
                        <Text style={styles.subtitle} numberOfLines={1}>
                            {loaded ? `${items.length} registration${items.length !== 1 ? 's' : ''}` : 'Loading…'}
                        </Text>
                    </View>
                </View>

                {/* Text tabs: active one bold violet + violet underline, count in a tiny red circle. */}
                <View style={styles.tabs}>
                    {filters.map((f, i) => {
                        const on = filter === f.value;
                        return (
                            <TouchableOpacity
                                key={f.value}
                                // Three equal columns: first on the left, middle exactly centred, last on the right.
                                style={[styles.tab, { alignItems: i === 0 ? 'flex-start' : i === filters.length - 1 ? 'flex-end' : 'center' }]}
                                onPress={() => setFilter(f.value)}
                                activeOpacity={0.75}
                                accessibilityRole="tab"
                                accessibilityState={{ selected: on }}
                                accessibilityLabel={`${f.label}, ${f.count}`}
                            >
                                <View>
                                    <View style={styles.tabLabelRow}>
                                        <Text style={[styles.tabText, on && styles.tabTextOn]}>{f.label}</Text>
                                        {f.count > 0 ? (
                                            <View style={styles.countDot}><Text style={styles.countDotText}>{f.count > 99 ? '99+' : f.count}</Text></View>
                                        ) : null}
                                    </View>
                                    <View style={[styles.tabUnderline, on && styles.tabUnderlineOn]} />
                                </View>
                            </TouchableOpacity>
                        );
                    })}
                </View>
            </View>

            {!loaded && user ? (
                <View style={styles.centered}><ActivityIndicator size="large" color={Brand.primary} /></View>
            ) : (
                <FlatList
                    data={data}
                    renderItem={renderEventItem}
                    keyExtractor={(item) => item.id}
                    contentContainerStyle={data.length ? styles.list : { flexGrow: 1 }}
                    showsVerticalScrollIndicator={false}
                    ListHeaderComponent={data.length && filter === 'expired' ? (
                        <Text style={styles.listNote}>Ended in the last 30 days</Text>
                    ) : null}
                    ListEmptyComponent={
                        <View style={styles.centered}>
                            <View style={styles.emptyIcon}><Ionicons name={empty.icon} size={32} color={Brand.primary} /></View>
                            <Text style={styles.emptyTitle}>{empty.title}</Text>
                            <Text style={styles.emptyText}>{empty.text}</Text>
                            {filter !== 'expired' ? (
                                <TouchableOpacity style={styles.emptyBtn} onPress={() => router.push('/events')} activeOpacity={0.85}>
                                    <Ionicons name="compass-outline" size={17} color="#fff" />
                                    <Text style={styles.emptyBtnText}>Discover events</Text>
                                </TouchableOpacity>
                            ) : null}
                        </View>
                    }
                />
            )}
        </SafeAreaView>
    );
};

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: '#F1ECFB' },
    centered: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 },

    // Top row
    top: { paddingHorizontal: 20, paddingTop: 10, borderBottomWidth: 1, borderBottomColor: 'rgba(124,108,230,0.14)' },
    header: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    backRound: {
        width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center',
        backgroundColor: 'rgba(255,255,255,0.85)', borderWidth: 1, borderColor: '#E6E1F7',
    },
    title: { fontSize: 22, fontWeight: '800', color: INK, letterSpacing: -0.5 },
    subtitle: { fontSize: 13, color: MUTED, marginTop: 1 },

    // Text tabs (same as Discover)
    tabs: { flexDirection: 'row', paddingTop: 14 },
    tab: { flex: 1, paddingTop: 2 },
    tabLabelRow: { flexDirection: 'row', alignItems: 'flex-start' },
    tabText: { fontSize: 15, fontWeight: '600', color: '#8A86A0' },
    tabTextOn: { color: Brand.primary, fontWeight: '800' },
    tabUnderline: { height: 3, borderRadius: 2, marginTop: 8, marginBottom: -1, backgroundColor: 'transparent' },
    tabUnderlineOn: { backgroundColor: Brand.primary },
    // Very small red circle with just the count.
    countDot: {
        minWidth: 16, height: 16, borderRadius: 8, paddingHorizontal: 3, marginLeft: 3, marginTop: -4,
        backgroundColor: LIVE_RED, alignItems: 'center', justifyContent: 'center',
    },
    countDotText: { color: '#FFFFFF', fontSize: 9.5, fontWeight: '800' },

    // List: one white rounded panel, rows split by thin lines.
    list: { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 24 },
    listNote: { fontSize: 12.5, fontWeight: '700', color: MUTED, marginBottom: 8, marginLeft: 4 },
    card: { backgroundColor: '#FFFFFF', borderLeftWidth: 1, borderRightWidth: 1, borderColor: '#ECE8F6' },
    cardFirst: { borderTopWidth: 1, borderTopLeftRadius: 22, borderTopRightRadius: 22 },
    cardLast: { borderBottomWidth: 1, borderBottomLeftRadius: 22, borderBottomRightRadius: 22 },
    cardDivider: { position: 'absolute', top: 0, left: 14, right: 14, height: 1, backgroundColor: '#EEEAF6' },
    cardInner: { flexDirection: 'row', gap: 14, paddingHorizontal: 14, paddingVertical: 14 },
    faded: { opacity: 0.6 },
    dateBlock: { width: 58, height: 62, alignSelf: 'center', borderRadius: 16, backgroundColor: '#EFEBFF', alignItems: 'center', justifyContent: 'center' },
    dateBlockLive: { backgroundColor: '#FDECEE' },
    dateBlockEnded: { backgroundColor: '#F1EFF6' },
    dateMonth: { fontSize: 13, fontWeight: '700', color: Brand.primary },
    dateDay: { fontSize: 22, fontWeight: '800', color: INK, marginTop: -2 },
    liveText: { fontSize: 13, fontWeight: '800', color: LIVE_RED, marginTop: 2 },
    cardBody: { flex: 1, minWidth: 0 },
    eventName: { fontSize: 16, fontWeight: '800', color: INK, letterSpacing: -0.2 },
    metaRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 4 },
    meta: { flex: 1, fontSize: 12.5, color: MUTED },
    statusPill: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 4, marginTop: 8, paddingHorizontal: 9, paddingVertical: 3, borderRadius: Radius.pill },
    statusText: { fontSize: 11.5, fontWeight: '800' },
    ticketBtn: {
        alignSelf: 'center', alignItems: 'center', justifyContent: 'center', width: 56, paddingVertical: 10,
        borderRadius: 16, backgroundColor: '#EFEBFF', borderWidth: 1, borderColor: '#E0D8FC',
    },
    ticketBtnText: { fontSize: 11, fontWeight: '800', color: Brand.primary, marginTop: 3 },

    // Empty state
    emptyIcon: { width: 72, height: 72, borderRadius: 36, backgroundColor: '#EFEBFF', alignItems: 'center', justifyContent: 'center' },
    emptyTitle: { fontSize: 17, fontWeight: '800', color: INK, marginTop: 14 },
    emptyText: { fontSize: 14, color: MUTED, marginTop: 6, textAlign: 'center', lineHeight: 20 },
    emptyBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 16, backgroundColor: Brand.primary, paddingHorizontal: 18, paddingVertical: 11, borderRadius: Radius.pill },
    emptyBtnText: { color: '#fff', fontWeight: '800', fontSize: 14.5 },
});

export default RegisteredEventsScreen;
