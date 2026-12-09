import { Ionicons } from '@expo/vector-icons';
// import { useRouter } from 'expo-router';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '../context/Authcontext';
import { db } from '../firebaseConfig';

const RegisteredEventsScreen = () => {
    const { user } = useAuth();
    const [upcomingEvents, setUpcomingEvents] = useState([]);
    const [expiredEvents, setExpiredEvents] = useState([]);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        if (!user) {
            setLoading(false);
            return;
        }

        // Query the 'registrations' collection for documents matching the current user's ID
        const registrationsQuery = query(collection(db, "registrations"), where("userId", "==", user.uid));

        const unsubscribe = onSnapshot(registrationsQuery, (snapshot) => {
            const now = new Date();
            const thirtyDaysAgo = new Date();
            thirtyDaysAgo.setDate(now.getDate() - 30);

            const upcoming = [];
            const expired = [];

            snapshot.forEach(doc => {
                const registration = { id: doc.id, ...doc.data() };
                
                // Convert Firestore Timestamps to JavaScript Date objects
                const eventEndDate = registration.eventEndDate.toDate();

                if (eventEndDate >= now) {
                    // If the event end date is in the future or today, it's upcoming/ongoing
                    upcoming.push(registration);
                } else if (eventEndDate >= thirtyDaysAgo) {
                    // If the event has ended but within the last 30 days, it's expired
                    expired.push(registration);
                }
                // Events that ended more than 30 days ago are automatically filtered out
            });
            
            setUpcomingEvents(upcoming);
            setExpiredEvents(expired);
            setLoading(false);
        });

        // Clean up the listener when the component unmounts
        return () => unsubscribe();
    }, [user]);

    if (loading) {
        return (
            <View style={styles.centered}>
                <ActivityIndicator size="large" color="#18181B" />
            </View>
        );
    }

    const renderEventItem = ({ item }) => (
        <View style={styles.card}>
            <Ionicons name="calendar-outline" size={30} color="#18181B" />
            <View style={styles.cardTextContainer}>
                <Text style={styles.eventName}>{item.eventName}</Text>
                <Text style={styles.date}>
                    Ends on: {item.eventEndDate.toDate().toLocaleDateString()}
                </Text>
            </View>
        </View>
    );

    return (
        <SafeAreaView style={styles.container}>
            <ScrollView>
                {upcomingEvents.length > 0 && (
                    <View style={styles.section}>
                        <Text style={styles.sectionTitle}>Upcoming & Ongoing</Text>
                        <FlatList
                            data={upcomingEvents}
                            renderItem={renderEventItem}
                            keyExtractor={(item) => item.id}
                            scrollEnabled={false} 
                        />
                    </View>
                )}

                {expiredEvents.length > 0 && (
                    <View style={styles.section}>
                        <Text style={styles.sectionTitle}>Expired</Text>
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
                        <Ionicons name="sad-outline" size={60} color="#ccc" />
                        <Text style={styles.emptyText}>You haven&apos;t registered for any events yet.</Text>
                    </View>
                )}
            </ScrollView>
        </SafeAreaView>
    );
};

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: '#FAFAF9' },
    centered: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 20, backgroundColor: '#FAFAF9' },
    section: { padding: 16 },
    sectionTitle: { fontSize: 22, fontWeight: 'bold', color: '#333', marginBottom: 16 },
    emptyText: { fontSize: 18, color: 'gray', marginTop: 16, textAlign: 'center' },
    card: { backgroundColor: 'white', borderRadius: 12, padding: 16, marginBottom: 12, flexDirection: 'row', alignItems: 'center', elevation: 2, shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.1, shadowRadius: 2, },
    cardTextContainer: { flex: 1, marginLeft: 16 },
    eventName: { fontSize: 18, fontWeight: 'bold', color: '#333' },
    date: { fontSize: 14, color: 'gray', marginTop: 4 },
});

export default RegisteredEventsScreen;
