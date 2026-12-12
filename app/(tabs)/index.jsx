// (tabs)/index.js

import { Ionicons } from '@expo/vector-icons';
import { Link, useFocusEffect, useRouter } from 'expo-router';
import { collection, limit, onSnapshot, orderBy, query, where } from 'firebase/firestore';
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Dimensions, FlatList, Image, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Brand, DeepGradient, ImageScrimGradient, Radius, Shadow } from '../../constants/brand';
import { canCreateEvents } from '../../constants/roles';
import { useAuth } from '../../context/Authcontext';
import { getMyRank } from '../../lib/leaderboard';
import { db } from '../../firebaseConfig';

// Mock data (can be removed later)
const announcements = [
    { id: '1', title: 'Keynote speaker announced!', timestamp: '2h ago' },
    { id: '2', title: 'RoboWars registrations closing soon.', timestamp: '8h ago' },
    { id: '3', title: 'CodeStorm 2.0 registrations closing soon.', timestamp: '8h ago' }
];

const { width } = Dimensions.get('window');
const CARD_WIDTH = width * 0.8;

// React Native's <Image> can't render SVG, and placehold.co returns SVG unless
// a raster extension is given, so request PNG instead.
const toRenderableUri = (uri) => {
    if (typeof uri !== 'string' || !uri) return null;
    const m = uri.match(/^(https?:\/\/placehold\.co\/[^?]*?)(\?.*)?$/);
    if (m && !/\.(png|jpe?g|webp|gif)$/i.test(m[1])) return `${m[1]}.png${m[2] || ''}`;
    return uri;
};

// Event image that falls back to a solid placeholder if the URL is missing or fails
// (e.g. Firebase Storage returning 402 when the project's billing is disabled).
const EventImage = ({ uri, style }) => {
    const [failed, setFailed] = useState(false);
    const src = toRenderableUri(uri);
    if (!src || failed) return <View style={[style, { backgroundColor: Brand.heroAlt }]} />;
    return <Image source={{ uri: src }} style={style} onError={() => setFailed(true)} />;
};

export default function HomeScreen() {
    const { user } = useAuth();
    const router = useRouter();
    const [rank, setRank] = useState(null);
    const uid = user?.uid;
    const [featuredEvents, setFeaturedEvents] = useState([]);
    const [loadingFeatured, setLoadingFeatured] = useState(true);
    const [registeredEvents, setRegisteredEvents] = useState([]);
    const [loadingRegistered, setLoadingRegistered] = useState(true);
    
    
    // --- 1. NEW STATE FOR "UP NEXT" FEATURE ---
    const [upNextEvent, setUpNextEvent] = useState(null);
    const [loadingUpNext, setLoadingUpNext] = useState(true);
    const [countdown, setCountdown] = useState('');
    const [upNextTitle, setUpNextTitle] = useState('Up Next');

    // Featured events: public ones from every organisation + featured events of MY
    // organisation (which may be "members only"). Two queries so the security rules
    // can verify each one.
    const myOrgId = user?.orgId || '';
    useEffect(() => {
        const col = collection(db, 'events');
        const sources = { public: [], mine: [] };
        let waiting = myOrgId ? 2 : 1;
        const done = () => { waiting -= 1; if (waiting <= 0) setLoadingFeatured(false); };
        const listen = (key, q) => {
            let first = true;
            return onSnapshot(q, (snapshot) => {
                sources[key] = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
                const byId = new Map();
                [...sources.mine, ...sources.public].forEach((e) => byId.set(e.id, e));
                setFeaturedEvents([...byId.values()].slice(0, 5));
                if (first) { first = false; done(); }
            }, (error) => {
                console.error(`Featured ${key} events error:`, error);
                if (first) { first = false; done(); }
            });
        };
        const unsubs = [listen('public', query(col, where('status', '==', 'approved'), where('isFeatured', '==', true), where('visibility', '==', 'public'), limit(5)))];
        if (myOrgId) unsubs.push(listen('mine', query(col, where('status', '==', 'approved'), where('isFeatured', '==', true), where('orgId', '==', myOrgId), limit(5))));
        return () => unsubs.forEach((u) => u());
    }, [myOrgId]);

    // --- 2. MODIFIED useEffect FOR REGISTERED EVENTS & "UP NEXT" ---
    useEffect(() => {
        if (!user) {
            setLoadingRegistered(false);
            setLoadingUpNext(false);
            return;
        }

        // Fetch "Up Next" event
          const upNextQuery = query(
        collection(db, "registrations"),
        where("userId", "==", user.uid),
        where("eventEndDate", ">=", new Date()), // Fetch events that haven't ended yet
        orderBy("eventEndDate", "asc"),         // Jiska end time sabse paas hai, usko pehle lao
        limit(1)
    );
        const unsubscribeUpNext = onSnapshot(upNextQuery, (snapshot) => {
            const nextEvent = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
            setUpNextEvent(nextEvent[0] || null); // Set the event or null if none
            setLoadingUpNext(false);
        });
        
        // Fetch recent registered events for the horizontal list
        const regQuery = query(collection(db, "registrations"), where("userId", "==", user.uid), limit(5));
        const unsubscribeRegistered = onSnapshot(regQuery, (snapshot) => {
            setRegisteredEvents(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })));
            setLoadingRegistered(false);
        });
        
        // Cleanup both listeners
        return () => {
            unsubscribeUpNext();
            unsubscribeRegistered();
        };
    }, [user]);

    // --- 3. NEW useEffect FOR COUNTDOWN TIMER ---
    // useEffect(() => {
    //     if (!upNextEvent) return;

    //     const calculateCountdown = () => {
    //         const now = new Date();
    //         const eventStart = upNextEvent.eventStartDate.toDate();
    //         const eventEnd = upNextEvent.eventEndDate.toDate();

    //         // Case 1: Event abhi shuru nahi hua hai
    //         if (now < eventStart) {
    //             setUpNextTitle('Up Next'); // Title set karo
    //             const diff = eventStart.getTime() - now.getTime();
    //             const minutes = Math.floor((diff / 1000 / 60) % 60);
    //             const hours = Math.floor((diff / 1000 / 60 / 60) % 24);
    //             const days = Math.floor(diff / 1000 / 60 / 60 / 24);

    //             if (days > 1) setCountdown(`Starts in ${days} days`);
    //             else if (days === 1) setCountdown(`Starts tomorrow`);
    //             else if (hours > 0) setCountdown(`Starts in ${hours}h ${minutes}m`);
    //             else setCountdown(`Starts in ${minutes}m`);
                
    //         // Case 2: Event abhi live hai
    //         } else if (now >= eventStart && now < eventEnd) {
    //             setUpNextTitle('🎉 Happening Now!'); // Title set karo
    //             const diff = eventEnd.getTime() - now.getTime();
    //             const minutes = Math.floor((diff / 1000 / 60) % 60);
    //             const hours = Math.floor(diff / 1000 / 60 / 60);
                
    //             if (hours > 0) setCountdown(`Ends in ${hours}h ${minutes}m`);
    //             else setCountdown(`Ends in ${minutes}m`);
            
    //         // Case 3: Event abhi-abhi khatam hua (yeh case query ki vajah se nahi aana chahiye)
    //         } else {
    //             setCountdown('Event Ended');
    //         }
    //     };

    //     calculateCountdown();
    //     const timer = setInterval(calculateCountdown, 60000);

    //     return () => clearInterval(timer);
    // }, [upNextEvent]);
    useEffect(() => {
    // --- YEH NAYA CHECK ADD HUA HAI ---
    // Agar event ya uski dates मौजूद nahi hain, to kuch mat karo
    if (!upNextEvent || !upNextEvent.eventStartDate || !upNextEvent.eventEndDate) {
        setCountdown(''); // Countdown ko khaali kar do
        return;
    }

    const calculateCountdown = () => {
        const now = new Date();
        // Ab humein pata hai ki yeh fields मौजूद hain
        const eventStart = upNextEvent.eventStartDate.toDate();
        const eventEnd = upNextEvent.eventEndDate.toDate();
        
        // ... baaki ka countdown logic same rahega ...
        const diff = eventStart.getTime() - now.getTime();

        if (now < eventStart) {
            setUpNextTitle('Up Next');
            const diff = eventStart.getTime() - now.getTime();
            const minutes = Math.floor((diff / 1000 / 60) % 60);
            const hours = Math.floor((diff / 1000 / 60 / 60) % 24);
            const days = Math.floor(diff / 1000 / 60 / 60 / 24);

            if (days > 1) setCountdown(`Starts in ${days} days`);
            else if (days === 1) setCountdown(`Starts tomorrow`);
            else if (hours > 0) setCountdown(`Starts in ${hours}h ${minutes}m`);
            else setCountdown(`Starts in ${minutes}m`);
        } else if (now >= eventStart && now < eventEnd) {
            setUpNextTitle('🎉 Happening Now!');
            const diff = eventEnd.getTime() - now.getTime();
            const minutes = Math.floor((diff / 1000 / 60) % 60);
            const hours = Math.floor(diff / 1000 / 60 / 60);
            
            if (hours > 0) setCountdown(`Ends in ${hours}h ${minutes}m`);
            else setCountdown(`Ends in ${minutes}m`);
        } else {
            setCountdown('Event Ended');
        }
    };

    calculateCountdown();
    const timer = setInterval(calculateCountdown, 60000);

    return () => clearInterval(timer);
}, [upNextEvent]);

    useFocusEffect(useCallback(() => {
        if (!uid) return;
        getMyRank(uid).then(setRank).catch((e) => console.error('Rank error:', e));
    }, [uid]));

    const openSearch = () => router.push({ pathname: '/events', params: { focus: String(Date.now()) } });

   const renderFeaturedEvent = ({ item }) => (
        // href={`/event/${item.id}`} 
        <Link href={`/event/${item.id}`} asChild>
            <TouchableOpacity activeOpacity={0.85}>
                <View style={styles.featuredCard}>
                    <EventImage uri={item.image} style={styles.featuredCardImage} />
                    <LinearGradient colors={ImageScrimGradient} style={styles.featuredCardOverlay} />
                    <View style={styles.featuredBadge}>
                        <Ionicons name="star" size={11} color={Brand.onPrimary} />
                        <Text style={styles.featuredBadgeText}>FEATURED</Text>
                    </View>
                    <View style={styles.featuredCardBody}>
                        <Text style={styles.featuredCardTitle} numberOfLines={1}>{item.title}</Text>
                        <Text style={styles.featuredCardTagline} numberOfLines={2}>{item.tagline}</Text>
                    </View>
                </View>
            </TouchableOpacity>
        </Link>
    );
    const renderRegisteredEvent = ({ item }) => (
    <TouchableOpacity style={styles.registeredCard} activeOpacity={0.85} onPress={() => item.eventId && router.push(`/event/${item.eventId}`)}>
        <View style={styles.registeredIcon}>
            <Ionicons name="calendar" size={16} color={Brand.primary} />
        </View>
        <Text style={styles.registeredCardTitle} numberOfLines={2}>{item.eventName}</Text>
        <Text style={styles.registeredCardDate}>Ends: {item.eventEndDate?.toDate ? item.eventEndDate.toDate().toLocaleDateString() : '—'}</Text>
    </TouchableOpacity> );

    return (
        <ScrollView style={styles.container} showsVerticalScrollIndicator={false}>
            {/* Header */}
            <LinearGradient colors={DeepGradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.header}>
                <View style={styles.headerGlow} pointerEvents="none" />
                <View style={styles.headerRow}>
                    <View style={{ flex: 1 }}>
                        <Text style={styles.greeting} numberOfLines={1}>Hi, {user?.fullName || 'Guest'}! 👋</Text>
                        <Text style={styles.subGreeting}>Ready for a day of tech?</Text>
                    </View>
                    <View style={styles.headerIcons}>
                        <TouchableOpacity style={styles.iconButton} onPress={() => router.push('/leaderboard')} accessibilityLabel="Leaderboard"><Ionicons name="trophy-outline" size={20} color={Brand.heroText} /></TouchableOpacity>
                    </View>
                </View>
                <TouchableOpacity style={styles.searchPill} onPress={openSearch} activeOpacity={0.85} accessibilityRole="search">
                    <Ionicons name="search-outline" size={18} color={Brand.heroTextMuted} />
                    <Text style={styles.searchPillText}>Search events, venues, organisers…</Text>
                </TouchableOpacity>
            </LinearGradient>

            {/* --- "UP NEXT" CARD --- */}
            {!loadingUpNext && upNextEvent && (
                <View style={styles.upNextCard}>
                    <View style={styles.upNextHeader}>
                        <View style={styles.upNextLabel}>
                            <View style={styles.upNextDot} />
                            <Text style={styles.upNextTitle}>{upNextTitle.toUpperCase()}</Text>
                        </View>
                        {countdown ? (
                            <View style={styles.countdownPill}>
                                <Ionicons name="time-outline" size={13} color={Brand.accentText} />
                                <Text style={styles.upNextCountdown}>{countdown}</Text>
                            </View>
                        ) : null}
                    </View>
                    <Text style={styles.upNextEventName}>{upNextEvent.eventName}</Text>
                    <View style={styles.upNextLocation}>
                        <Ionicons name="location-outline" size={16} color={Brand.textSubtle} />
                        <Text style={styles.upNextLocationText}>{upNextEvent.location}</Text>
                    </View>
                </View>
            )}

            {/* My rank */}
            <TouchableOpacity style={styles.rankCard} onPress={() => router.push('/leaderboard')} activeOpacity={0.85}>
                <View style={styles.rankIcon}><Text style={{ fontSize: 22 }}>🏆</Text></View>
                <View style={{ flex: 1 }}>
                    <Text style={styles.rankLabel}>YOUR RANK</Text>
                    <Text style={styles.rankValue}>{rank?.rank ? `#${rank.rank}` : 'Not ranked yet'} <Text style={styles.rankPts}>· {rank?.points ?? 0} pts</Text></Text>
                </View>
                <Text style={styles.rankLink}>Leaderboard</Text>
                <Ionicons name="chevron-forward" size={16} color={Brand.primary} />
            </TouchableOpacity>

            {/* Featured Events */}
            <View style={styles.section}>
                <Text style={styles.sectionTitle}>Featured Events</Text>
                {loadingFeatured ? <ActivityIndicator size="large" color={Brand.primary} style={{ height: 200 }}/> : <FlatList data={featuredEvents} renderItem={renderFeaturedEvent} keyExtractor={item => item.id} horizontal showsHorizontalScrollIndicator={false} snapToInterval={CARD_WIDTH + 16} decelerationRate="fast" contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 6 }} /> }
            </View>

            {/* Quick Actions */}
            <View style={styles.section}>
                <Text style={styles.sectionTitle}>Quick Actions</Text>
                <View style={styles.quickActionsContainer}>
                    {[
                        { href: '/events', icon: 'compass-outline', label: 'Discover', color: Brand.primary, bg: Brand.primarySoft },
                        user?.orgId || canCreateEvents(user?.role)
                            ? { href: '/organizeEvent', icon: 'add-circle-outline', label: canCreateEvents(user?.role) ? 'Host Event' : 'Request Event', color: Brand.accent, bg: Brand.accentSoft }
                            : { href: '/joinOrganization', icon: 'business-outline', label: 'Join Org', color: Brand.accent, bg: Brand.accentSoft },
                        { href: '/myCertificates', icon: 'ribbon-outline', label: 'Certificates', color: Brand.success, bg: Brand.successSoft },
                        { href: '/createTeam', icon: 'people-outline', label: 'New Team', color: Brand.violet, bg: Brand.violetSoft },
                    ].map((a) => (
                        <Link key={a.label} href={a.href} asChild>
                            <TouchableOpacity style={styles.quickActionButton} activeOpacity={0.85}>
                                <View style={[styles.quickActionIcon, { backgroundColor: a.bg }]}><Ionicons name={a.icon} size={22} color={a.color} /></View>
                                <Text style={styles.quickActionButtonText} numberOfLines={1}>{a.label}</Text>
                            </TouchableOpacity>
                        </Link>
                    ))}
                </View>
            </View>

            {/* My Registered Events */}
            <View style={styles.section}>
                <Text style={styles.sectionTitle}>My Registered Events</Text>
                {loadingRegistered 
                ? <ActivityIndicator color={Brand.primary} style={{ height: 100 }} />
                 : registeredEvents.length > 0 
                 ? <FlatList data={registeredEvents} 
                 renderItem={renderRegisteredEvent} 
                 keyExtractor={item => item.id} 
                 horizontal 
                 showsHorizontalScrollIndicator={false} 
                 contentContainerStyle={{ paddingHorizontal: 20, paddingVertical: 6 }} /> 
                  : (
                    <View style={styles.emptyCard}>
                        <Ionicons name="calendar-clear-outline" size={22} color={Brand.textSubtle} />
                        <Text style={styles.noEventsText}>You haven&apos;t registered for any events yet.</Text>
                    </View>
                  )}
            </View>

            {/* Announcements */}
            <View style={[styles.section, { marginBottom: 40 }]}>
                <Text style={styles.sectionTitle}>Announcements</Text>
                <View style={styles.announcementsContainer}>
                  {announcements.map((item, index) => ( 
                    <View key={item.id} style={[styles.announcementItem, index === announcements.length - 1 && { borderBottomWidth: 0 }]}>
                      <View style={styles.announcementIcon}>
                        <Ionicons name="megaphone-outline" size={18} color={Brand.accent} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.announcementTitle}>{item.title}</Text>
                        <Text style={styles.announcementTime}>{item.timestamp}</Text>
                      </View>
                    </View> ))}
                </View>
            </View>
        </ScrollView>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: Brand.canvas },
    // Header
    header: { paddingHorizontal: 20, paddingTop: 56, paddingBottom: 40, borderBottomLeftRadius: 28, borderBottomRightRadius: 28, overflow: 'hidden' },
    headerGlow: { position: 'absolute', top: -80, right: -60, width: 220, height: 220, borderRadius: 110, backgroundColor: 'rgba(249,115,22,0.14)' },
    headerRow: { flexDirection: 'row', alignItems: 'center' },
    greeting: { fontSize: 26, fontWeight: '800', color: Brand.heroText, letterSpacing: -0.4 },
    subGreeting: { fontSize: 15, color: Brand.heroTextMuted, marginTop: 4 },
    headerIcons: { flexDirection: 'row' },
    searchPill: { flexDirection: 'row', alignItems: 'center', marginTop: 18, height: 46, borderRadius: 23, paddingHorizontal: 16, backgroundColor: 'rgba(255,255,255,0.12)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.18)' },
    searchPillText: { color: Brand.heroTextMuted, fontSize: 14.5, marginLeft: 10 },
    rankCard: { flexDirection: 'row', alignItems: 'center', marginHorizontal: 20, marginTop: 16, padding: 14, borderRadius: Radius.lg, backgroundColor: Brand.surface, borderWidth: 1, borderColor: Brand.border, ...Shadow.sm },
    rankIcon: { width: 44, height: 44, borderRadius: 14, backgroundColor: Brand.accentSoft, alignItems: 'center', justifyContent: 'center', marginRight: 12 },
    rankLabel: { fontSize: 11, fontWeight: '800', color: Brand.textSubtle, letterSpacing: 1 },
    rankValue: { fontSize: 20, fontWeight: '800', color: Brand.text, marginTop: 1 },
    rankPts: { fontSize: 14, fontWeight: '700', color: Brand.accentText },
    rankLink: { color: Brand.primary, fontWeight: '700', fontSize: 13, marginRight: 2 },
    iconButton: { marginLeft: 10, width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.12)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.16)' },
    section: { marginTop: 28 },
    sectionTitle: { fontSize: 19, fontWeight: '800', color: Brand.text, marginLeft: 20, marginBottom: 14, letterSpacing: -0.3 },
    // Up Next Card
    upNextCard: { backgroundColor: Brand.surface, marginHorizontal: 20, marginTop: -24, padding: 18, borderRadius: Radius.lg, borderLeftWidth: 4, borderLeftColor: Brand.primary, ...Shadow.lg },
    upNextHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    upNextLabel: { flexDirection: 'row', alignItems: 'center' },
    upNextDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: Brand.primary, marginRight: 8 },
    upNextTitle: { fontSize: 12, fontWeight: '800', color: Brand.primary, letterSpacing: 1.2 },
    countdownPill: { flexDirection: 'row', alignItems: 'center', backgroundColor: Brand.accentSoft, paddingHorizontal: 10, paddingVertical: 4, borderRadius: Radius.pill },
    upNextCountdown: { fontSize: 12.5, color: Brand.accentText, fontWeight: '700', marginLeft: 4 },
    upNextEventName: { fontSize: 21, fontWeight: '800', color: Brand.text, marginTop: 10, letterSpacing: -0.3 },
    upNextLocation: { flexDirection: 'row', alignItems: 'center', marginTop: 8 },
    upNextLocationText: { fontSize: 14, color: Brand.textMuted, marginLeft: 4 },
    // Featured
    featuredCard: { width: CARD_WIDTH, height: 210, borderRadius: Radius.xl, marginRight: 16, overflow: 'hidden', justifyContent: 'flex-end', backgroundColor: Brand.hero },
    featuredCardImage: { ...StyleSheet.absoluteFillObject, width: '100%', height: '100%' },
    featuredCardOverlay: { ...StyleSheet.absoluteFillObject },
    featuredBadge: { position: 'absolute', top: 14, left: 14, flexDirection: 'row', alignItems: 'center', backgroundColor: Brand.accent, paddingHorizontal: 9, paddingVertical: 4, borderRadius: Radius.pill },
    featuredBadgeText: { color: Brand.onPrimary, fontSize: 10.5, fontWeight: '800', letterSpacing: 1, marginLeft: 4 },
    featuredCardBody: { padding: 16 },
    featuredCardTitle: { fontSize: 21, fontWeight: '800', color: '#FFFFFF', letterSpacing: -0.3 },
    featuredCardTagline: { fontSize: 13.5, color: 'rgba(255,255,255,0.85)', marginTop: 4, lineHeight: 19 },
    // Quick actions
    quickActionsContainer: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 16 },
    quickActionButton: { backgroundColor: Brand.surface, paddingVertical: 14, paddingHorizontal: 4, borderRadius: Radius.lg, alignItems: 'center', flex: 1, marginHorizontal: 4, borderWidth: 1, borderColor: Brand.border, ...Shadow.sm },
    quickActionIcon: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center' },
    quickActionButtonText: { marginTop: 8, fontWeight: '700', fontSize: 12, color: Brand.text, textAlign: 'center' },
    // Registered
    registeredCard: { width: 160, backgroundColor: Brand.surface, padding: 14, borderRadius: Radius.lg, marginRight: 12, borderWidth: 1, borderColor: Brand.border, ...Shadow.sm },
    registeredIcon: { width: 32, height: 32, borderRadius: 10, backgroundColor: Brand.primarySoft, alignItems: 'center', justifyContent: 'center', marginBottom: 10 },
    registeredCardTitle: { fontWeight: '700', fontSize: 14.5, color: Brand.text },
    registeredCardDate: { fontSize: 12, color: Brand.textSubtle, marginTop: 6 },
    emptyCard: { flexDirection: 'row', alignItems: 'center', marginHorizontal: 20, padding: 16, borderRadius: Radius.lg, backgroundColor: Brand.surface, borderWidth: 1, borderColor: Brand.border, borderStyle: 'dashed' },
    noEventsText: { fontSize: 14, color: Brand.textMuted, marginLeft: 10, flex: 1 },
    // Announcements
    announcementsContainer: { backgroundColor: Brand.surface, borderRadius: Radius.lg, marginHorizontal: 20, paddingHorizontal: 14, borderWidth: 1, borderColor: Brand.border, ...Shadow.sm },
    announcementItem: { flexDirection: 'row', alignItems: 'center', paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: Brand.border },
    announcementIcon: { width: 36, height: 36, borderRadius: 18, backgroundColor: Brand.accentSoft, alignItems: 'center', justifyContent: 'center', marginRight: 12 },
    announcementTitle: { color: Brand.text, fontSize: 14.5, fontWeight: '600' },
    announcementTime: { fontSize: 12, color: Brand.textSubtle, marginTop: 3 },
});
