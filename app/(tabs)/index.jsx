// (tabs)/index.js

import { Ionicons } from '@expo/vector-icons';
import { Link } from 'expo-router';
import { collection, limit, onSnapshot, orderBy, query, where } from 'firebase/firestore';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Dimensions, FlatList, Image, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useAuth } from '../../context/Authcontext';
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
    if (!src || failed) return <View style={[style, { backgroundColor: '#18181B' }]} />;
    return <Image source={{ uri: src }} style={style} onError={() => setFailed(true)} />;
};

export default function HomeScreen() {
    const { user } = useAuth();
    const [featuredEvents, setFeaturedEvents] = useState([]);
    const [loadingFeatured, setLoadingFeatured] = useState(true);
    const [registeredEvents, setRegisteredEvents] = useState([]);
    const [loadingRegistered, setLoadingRegistered] = useState(true);
    
    
    // --- 1. NEW STATE FOR "UP NEXT" FEATURE ---
    const [upNextEvent, setUpNextEvent] = useState(null);
    const [loadingUpNext, setLoadingUpNext] = useState(true);
    const [countdown, setCountdown] = useState('');
    const [upNextTitle, setUpNextTitle] = useState('Up Next');

    // useEffect for Featured Events (no change)
    useEffect(() => {
         const eventsQuery = query(
        collection(db, "events"), 
        where("status", "==", "approved"), // Pehle check karo ki event approved hai
        where("isFeatured", "==", true),   // Fir check karo ki woh featured hai
        limit(5)
    );
        const unsubscribe = onSnapshot(eventsQuery, (snapshot) => {
            setFeaturedEvents(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })));
            setLoadingFeatured(false);
        });
        return () => unsubscribe();
    }, []);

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

   const renderFeaturedEvent = ({ item }) => (
        // href={`/event/${item.id}`} 
        <Link href={`/event/${item.id}`} asChild>
            <TouchableOpacity activeOpacity={0.8}>
                <View style={styles.featuredCard}>
                    <EventImage uri={item.image} style={styles.featuredCardImage} />
                    <View style={styles.featuredCardOverlay} />
                    <Text style={styles.featuredCardTitle}>{item.title}</Text>
                    <Text style={styles.featuredCardTagline}>{item.tagline}</Text>
                </View>
            </TouchableOpacity>
        </Link>
    );
    const renderRegisteredEvent = ({ item }) => (
    <View style={styles.registeredCard}>
        <Text style={styles.registeredCardTitle}>{item.eventName}</Text>
        <Text style={styles.registeredCardDate}>Ends: {item.eventEndDate.toDate().toLocaleDateString()}</Text>
    </View> );

    return (
        <ScrollView style={styles.container} showsVerticalScrollIndicator={false}>
            {/* Header */}
            <View style={styles.header}>
                <View>
                    <Text style={styles.greeting}>Hi, {user?.fullName || 'Guest'}! 👋</Text>
                    <Text style={styles.subGreeting}>Ready for a day of tech?</Text>
                </View>
                <View style={styles.headerIcons}>
                    <TouchableOpacity style={styles.iconButton}><Ionicons name="search-outline" size={24} color="#333" /></TouchableOpacity>
                    <TouchableOpacity style={styles.iconButton}><Ionicons name="notifications-outline" size={24} color="#333" /></TouchableOpacity>
                </View>
            </View>

            {/* --- 4. NEW "UP NEXT" CARD UI --- */}
            {!loadingUpNext && upNextEvent && (
                <View style={styles.upNextCard}>
                    <View style={styles.upNextHeader}>
                        <Text style={styles.upNextTitle}>Up Next</Text>
                        <Text style={styles.upNextCountdown}>{countdown}</Text>
                    </View>
                    <Text style={styles.upNextEventName}>{upNextEvent.eventName}</Text>
                    <View style={styles.upNextLocation}>
                        <Ionicons name="location-outline" size={16} color="#18181B" />
                        <Text style={styles.upNextLocationText}>{upNextEvent.location}</Text>
                    </View>
                </View>
            )}

            {/* Featured Events */}
            <View style={styles.section}>
                <Text style={styles.sectionTitle}>Featured Events</Text>
                {loadingFeatured ? <ActivityIndicator size="large" color="#18181B" style={{ height: 200 }}/> : <FlatList data={featuredEvents} renderItem={renderFeaturedEvent} keyExtractor={item => item.id} horizontal showsHorizontalScrollIndicator={false} snapToInterval={CARD_WIDTH + 20} decelerationRate="fast" contentContainerStyle={{ paddingHorizontal: 20 }} /> }
            </View>

            {/* Quick Actions */}
            <View style={styles.section}>
                <Text style={styles.sectionTitle}>Quick Actions</Text>
                <View style={styles.quickActionsContainer}>
                    <Link href="/(tabs)/events" asChild><TouchableOpacity style={styles.quickActionButton}><Ionicons name="list-outline" size={22} color="#f4511e" /><Text style={styles.quickActionButtonText}>Browse Events</Text></TouchableOpacity></Link>
                    <Link href="/createTeam" asChild><TouchableOpacity style={styles.quickActionButton}><Ionicons name="people-outline" size={22} color="#3498db" /><Text style={styles.quickActionButtonText}>Create Team</Text></TouchableOpacity></Link>
                    <Link href="/myCertificates" asChild><TouchableOpacity style={styles.quickActionButton}><Ionicons name="ribbon-outline" size={22} color="#2ecc71" /><Text style={styles.quickActionButtonText}>My Certificates</Text></TouchableOpacity></Link>
                </View>
            </View>

            {/* My Registered Events */}
            <View style={styles.section}>
                <Text style={styles.sectionTitle}>My Registered Events</Text>
                {loadingRegistered 
                ? <ActivityIndicator style={{ height: 100 }} />
                 : registeredEvents.length > 0 
                 ? <FlatList data={registeredEvents} 
                 renderItem={renderRegisteredEvent} 
                 keyExtractor={item => item.id} 
                 horizontal 
                 showsHorizontalScrollIndicator={false} 
                 contentContainerStyle={{ paddingHorizontal: 20,paddingVertical:5 }} /> 
                  : <Text style={styles.noEventsText}>You haven&apos;t registered for any events yet.</Text>}
            </View>

            {/* Announcements */}
            <View style={[styles.section, { marginBottom: 40 }]}>
                <Text style={styles.sectionTitle}>Announcements</Text>
                <View style={styles.announcementsContainer}>
                  {announcements.map((item) => ( 
                    <View key={item.id} style={styles.announcementItem}>
                      <Ionicons name="megaphone-outline" size={20} color="#555" style={{ marginRight: 10 }} />
                      <View>
                        <Text style={styles.announcementTitle}>{item.title}</Text>
                        <Text style={styles.announcementTime}>{item.timestamp}</Text>
                        </View>
                        </View> ))}
                        </View>
            </View>
        </ScrollView>
    );
}

// --- 5. ADD NEW STYLES FOR THE CARD ---
const styles = StyleSheet.create({
    // ... all your existing styles
    container: { flex: 1, backgroundColor: '#FAFAF9' },
    header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 20, paddingTop: 50, paddingBottom: 20 },
    greeting: { fontSize: 28, fontWeight: 'bold', color: '#333' },
    subGreeting: { fontSize: 16, color: 'gray' },
    headerIcons: { flexDirection: 'row' },
    iconButton: { marginLeft: 15 },
    section: { marginTop: 20 },
    sectionTitle: { fontSize: 20, fontWeight: 'bold', color: '#333', marginLeft: 20, marginBottom: 15 },
    // New Up Next Card Styles
    upNextCard: { backgroundColor: 'white', marginHorizontal: 20, marginTop: 20, padding: 16, borderRadius: 12, elevation: 4, shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.1, shadowRadius: 4 },
    upNextHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    upNextTitle: { fontSize: 16, fontWeight: 'bold', color: '#18181B' },
    upNextCountdown: { fontSize: 14, color: '#EA580C', fontWeight: '600' },
    upNextEventName: { fontSize: 22, fontWeight: 'bold', color: '#333', marginTop: 8 },
    upNextLocation: { flexDirection: 'row', alignItems: 'center', marginTop: 8 },
    upNextLocationText: { fontSize: 14, color: 'gray', marginLeft: 4 },
    // ... rest of the styles
    featuredCard: { width: CARD_WIDTH, height: 200, borderRadius: 16, marginRight: 20, overflow: 'hidden', justifyContent: 'flex-end' },
    featuredCardImage: { ...StyleSheet.absoluteFillObject, width: '100%', height: '100%' },
    featuredCardOverlay: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.4)' },
    featuredCardTitle: { fontSize: 22, fontWeight: 'bold', color: 'white', marginLeft: 15 },
    featuredCardTagline: { fontSize: 14, color: 'white', marginLeft: 15, marginBottom: 15 },
    quickActionsContainer: { flexDirection: 'row', justifyContent: 'space-around', paddingHorizontal: 20 },
    quickActionButton: { backgroundColor: 'white', padding: 15, borderRadius: 12, alignItems: 'center', flex: 1, marginHorizontal: 5, shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.1, shadowRadius: 4, elevation: 3 },
    quickActionButtonText: { marginTop: 8, fontWeight: '600', color: '#555' },
    registeredCard: { width: 150, backgroundColor: 'white', padding: 15, borderRadius: 12, marginRight: 15, justifyContent: 'center', shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.08, shadowRadius: 3, elevation: 2 },
    registeredCardTitle: { fontWeight: 'bold', fontSize: 14, color: '#333' },
    registeredCardDate: { fontSize: 12, color: 'gray', marginTop: 5 },
    noEventsText: { fontSize: 14, color: 'gray', paddingHorizontal: 20 },
    announcementsContainer: { backgroundColor: 'white', borderRadius: 12, marginHorizontal: 20, padding: 10, shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.08, shadowRadius: 3, elevation: 2 },
    announcementItem: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#f0f0f0' },
    announcementTitle: { flex: 1, color: '#333' },
    announcementTime: { fontSize: 12, color: 'gray', marginTop: 2 },
});