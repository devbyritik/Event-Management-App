import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { ActivityIndicator, FlatList, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Brand, Radius, Shadow } from '../constants/brand';
import { useAuth } from '../context/Authcontext';
import useNow from '../hooks/useNow';
import { useMyRegistrations } from '../lib/registrations';

const DAY = 24 * 60 * 60 * 1000;

const RegisteredEventsScreen = () => {
    const { user } = useAuth();
    const router = useRouter();
    const now = useNow(60000);
    // My registrations — my own and the ones my teams made for me (live).
    const { items, loaded } = useMyRegistrations(user?.uid);

    const endOf = (r) => (r.eventEndDate?.toDate ? r.eventEndDate.toDate().getTime() : null);
    // Upcoming & ongoing first; ended in the last 30 days below. Older ones are hidden.
    const upcomingEvents = items
        .filter((r) => { const e = endOf(r); return !e || e >= now; })
        .sort((a, b) => (a.eventStartDate?.toMillis?.() || 0) - (b.eventStartDate?.toMillis?.() || 0));
    const expiredEvents = items
        .filter((r) => { const e = endOf(r); return e && e < now && e >= now - 30 * DAY; })
        .sort((a, b) => (endOf(b) || 0) - (endOf(a) || 0));

    if (!loaded && user) {
        return (
            <View style={styles.centered}>
                <ActivityIndicator size="large" color={Brand.primary} />
            </View>
        );
    }

    const formatDate = (ts) => (ts?.toDate ? ts.toDate().toLocaleDateString() : null);

    const renderEventItem = ({ item }) => {
        const start = formatDate(item.eventStartDate);
        const end = formatDate(item.eventEndDate);
        return (
            <TouchableOpacity
                style={styles.card}
                activeOpacity={0.8}
                disabled={!item.eventId}
                onPress={() => router.push(`/event/${item.eventId}`)}
            >
                <View style={styles.iconBox}>
                    <Ionicons name={item.type === 'Team' ? 'people' : 'calendar'} size={22} color={Brand.primary} />
                </View>
                <View style={styles.cardTextContainer}>
                    <Text style={styles.eventName} numberOfLines={2}>{item.eventName}</Text>
                    {(start || end) && (
                        <Text style={styles.date}>
                            {start && end && start !== end ? `${start} – ${end}` : (end ? `Ends on ${end}` : `Starts ${start}`)}
                        </Text>
                    )}
                    {!!item.location && (
                        <View style={styles.metaRow}>
                            <Ionicons name="location-outline" size={13} color={Brand.textSubtle} />
                            <Text style={styles.meta} numberOfLines={1}>{item.location}</Text>
                        </View>
                    )}
                    {!!item.teamName && (
                        <View style={styles.metaRow}>
                            <Ionicons name="people-outline" size={13} color={Brand.textSubtle} />
                            <Text style={styles.meta} numberOfLines={1}>Team: {item.teamName}</Text>
                        </View>
                    )}
                </View>
                {!!item.eventId && (
                    <TouchableOpacity
                        style={styles.ticketBtn}
                        onPress={() => router.push(`/tickets/${item.id}`)}
                        hitSlop={6}
                        accessibilityLabel="View entry ticket"
                    >
                        <Ionicons name="qr-code-outline" size={16} color={Brand.primary} />
                        <Text style={styles.ticketBtnText}>Ticket</Text>
                    </TouchableOpacity>
                )}
            </TouchableOpacity>
        );
    };

    return (
        <SafeAreaView style={styles.container} edges={['bottom', 'left', 'right']}>
            <ScrollView contentContainerStyle={{ flexGrow: 1 }}>
                {upcomingEvents.length > 0 && (
                    <View style={styles.section}>
                        <View style={styles.sectionHeader}>
                            <View style={[styles.sectionDot, { backgroundColor: Brand.success }]} />
                            <Text style={styles.sectionTitle}>Upcoming & Ongoing</Text>
                        </View>
                        <FlatList
                            data={upcomingEvents}
                            renderItem={renderEventItem}
                            keyExtractor={(item) => item.id}
                            scrollEnabled={false} 
                        />
                    </View>
                )}

                {expiredEvents.length > 0 && (
                    <View style={[styles.section, styles.expiredSection]}>
                        <View style={styles.sectionHeader}>
                            <View style={[styles.sectionDot, { backgroundColor: Brand.placeholder }]} />
                            <Text style={styles.sectionTitle}>Expired</Text>
                        </View>
                        <FlatList
                            data={expiredEvents}
                            renderItem={renderEventItem}
                            keyExtractor={(item) => item.id}
                            scrollEnabled={false}
                        />
                    </View>
                )}

                {upcomingEvents.length === 0 && expiredEvents.length === 0 && (
                    <View style={styles.centered}>
                        <View style={styles.emptyIcon}>
                            <Ionicons name="calendar-clear-outline" size={34} color={Brand.primary} />
                        </View>
                        <Text style={styles.emptyText}>You haven&apos;t registered for any events yet.</Text>
                    </View>
                )}
            </ScrollView>
        </SafeAreaView>
    );
};

const styles = StyleSheet.create({
    ticketBtn: { alignItems: 'center', justifyContent: 'center', backgroundColor: Brand.primarySoft, paddingHorizontal: 10, paddingVertical: 8, borderRadius: Radius.md, marginLeft: 8 },
    ticketBtnText: { fontSize: 11, fontWeight: '800', color: Brand.primary, marginTop: 2 },
    container: { flex: 1, backgroundColor: Brand.canvas },
    centered: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 20, backgroundColor: Brand.canvas },
    section: { padding: 16, paddingBottom: 4 },
    expiredSection: { opacity: 0.75 },
    sectionHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 12 },
    sectionDot: { width: 8, height: 8, borderRadius: 4, marginRight: 8 },
    sectionTitle: { fontSize: 17, fontWeight: '800', color: Brand.text, letterSpacing: -0.2 },
    emptyIcon: { width: 76, height: 76, borderRadius: 38, backgroundColor: Brand.primarySoft, alignItems: 'center', justifyContent: 'center' },
    emptyText: { fontSize: 16, color: Brand.textMuted, marginTop: 16, textAlign: 'center' },
    card: { backgroundColor: Brand.surface, borderRadius: Radius.lg, padding: 14, marginBottom: 12, flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: Brand.border, ...Shadow.sm },
    iconBox: { width: 46, height: 46, borderRadius: 14, backgroundColor: Brand.primarySoft, alignItems: 'center', justifyContent: 'center' },
    cardTextContainer: { flex: 1, marginLeft: 14 },
    eventName: { fontSize: 16.5, fontWeight: '700', color: Brand.text },
    date: { fontSize: 13, color: Brand.textSubtle, marginTop: 4 },
    metaRow: { flexDirection: 'row', alignItems: 'center', marginTop: 3 },
    meta: { fontSize: 12.5, color: Brand.textSubtle, marginLeft: 4, flex: 1 },
});

export default RegisteredEventsScreen;
