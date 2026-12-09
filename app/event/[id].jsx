// app/event/[id].js

import { Ionicons } from '@expo/vector-icons';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { addDoc, collection, doc, getDoc, getDocs, query, serverTimestamp, where } from 'firebase/firestore';
// import React from  'react';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '../../context/Authcontext';
import { db } from '../../firebaseConfig';

const EventDetailScreen = () => {
    // --- 1. SET UP STATE AND HOOKS ---
    const { id } = useLocalSearchParams();
    const { user } = useAuth();
    const router = useRouter();

    const [event, setEvent] = useState(null);
    const [loading, setLoading] = useState(true);
    
    // New state for registration logic
    const [isRegistered, setIsRegistered] = useState(false);
    const [isRegistering, setIsRegistering] = useState(false);
    const [isTeamModalVisible, setIsTeamModalVisible] = useState(false);
    const [userTeams, setUserTeams] = useState([]);

    // --- 2. FETCH EVENT, REGISTRATION STATUS, AND USER TEAMS ---
    useEffect(() => {
        if (!id || !user) return;

        const fetchData = async () => {
            try {
                // Fetch event details
                const docRef = doc(db, 'events', id);
                const docSnap = await getDoc(docRef);
                if (docSnap.exists()) {
                    setEvent({ id: docSnap.id, ...docSnap.data() });
                }

                // Check registration status
                const regQuery = query(collection(db, "registrations"), where("userId", "==", user.uid), where("eventId", "==", id));
                const regSnapshot = await getDocs(regQuery);
                if (!regSnapshot.empty) {
                    setIsRegistered(true);
                }

                // Fetch user's teams
                const teamsQuery = query(collection(db, "teams"), where("leaderId", "==", user.uid));
                const teamsSnapshot = await getDocs(teamsQuery);
                const teamsData = teamsSnapshot.docs.map(teamDoc => ({ id: teamDoc.id, ...teamDoc.data() }));
                setUserTeams(teamsData);

            } catch (error) {
                console.error("Failed to fetch event data:", error);
                Alert.alert("Error", "Could not load event details.");
            } finally {
                // This will run whether the fetch succeeds or fails, guaranteeing the loading stops.
                setLoading(false);
            }
        };
        fetchData();
    }, [id, user]);

    // --- 3. REGISTRATION HANDLERS ---
    const handleRegisterPress = () => {
        if (event.type === 'Individual') {
            handleIndividualRegistration();
        } else if (event.type === 'Team') {
            setIsTeamModalVisible(true);
        }
    };
    
    const handleIndividualRegistration = async () => {
        setIsRegistering(true);
        try {
            await addDoc(collection(db, "registrations"), {
    userId: user.uid,
    eventId: event.id,
    eventName: event.title,
    eventStartDate: event.startDate, // <-- YEH ADD KAREIN
    eventEndDate: event.endDate,
    location: event.location, // <-- YEH ADD KAREIN
    registrationDate: serverTimestamp(),
    type: 'Individual',
            });

            Alert.alert("Success", "You have registered for this event!");
            setIsRegistered(true);
        } catch (error) {
            console.error("Registration failed: ", error);
            Alert.alert("Error", "Registration failed. Please try again.");
        } finally {
            setIsRegistering(false);
        }
    };

    const handleTeamRegistration = async (team) => {
        setIsRegistering(true);
        setIsTeamModalVisible(false);
        try {
            await addDoc(collection(db, "registrations"), {
    userId: user.uid,
    eventId: event.id,
    eventName: event.title,
    eventStartDate: event.startDate, // <-- YEH ADD KAREIN
    eventEndDate: event.endDate,
    location: event.location, // <-- YEH ADD KAREIN
    registrationDate: serverTimestamp(),
    type: 'Team',
    teamId: team.id,
    teamName: team.teamName,
            });

            Alert.alert("Success", `Team "${team.teamName}" has been registered!`);
            setIsRegistered(true);
        } catch (error) {
            console.error("Team registration failed: ", error);
            Alert.alert("Error", "Registration failed. Please try again.");
        } finally {
            setIsRegistering(false);
        }
    };

    // --- RENDER LOGIC ---
    if (loading) {
        return <View style={styles.centered}><ActivityIndicator size="large" color="#18181B" /></View>;
    }
    if (!event) {
        return <View style={styles.centered}><Text>Event not found.</Text></View>;
    }
    const formatDate = (timestamp) => {
        if (!timestamp) return 'Not specified';
        return timestamp.toDate().toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
    };

    return (
        <SafeAreaView style={styles.container}>
             <Stack.Screen
                options={{
                    // Loading ke waqt title khaali rakhein, aur header ka background white
                    title: loading ? '' : (event?.title || 'Event Details'),
                    headerStyle: { backgroundColor: '#fff' },
                    headerTintColor: '#18181B', // Back button ka color
                    headerShadowVisible: false, // Loading ke waqt shadow hata dein
                    headerTitleStyle: { fontWeight: 'bold' },
                }}
            />
            {loading ? (
                <View style={styles.centered}>
                    <ActivityIndicator size="large" color="#18181B" />
                </View>
            ) : !event ? (
                <View style={styles.centered}>
                    <Text>Event not found.</Text>
                </View>
            ) : (
                <>
            
            <ScrollView contentContainerStyle={styles.scrollContainer}>
                {/* ... existing event details UI ... */}
                <View style={styles.header}>
                    {/* <Text style={styles.title}>{event.title}</Text> */}
                    <Text style={styles.tagline}>{event.tagline}</Text>
                </View>
                <View style={styles.descriptionContainer}>
                    <Text style={styles.description}>{event.description}</Text>
                </View>
                <View style={styles.detailsContainer}>
                    <Text style={styles.detailsTitle}>Event Details</Text>
                    <View style={styles.detailItem}><Ionicons name="cash-outline" size={24} color="#18181B" /><Text style={styles.detailText}>Fee: {event.fee === 0 ? 'Free' : `₹${event.fee}`}</Text></View>
                    <View style={styles.detailItem}><Ionicons name="location-outline" size={24} color="#18181B" /><Text style={styles.detailText}>Location: {event.location}</Text></View>
                    <View style={styles.detailItem}><Ionicons name="people-outline" size={24} color="#18181B" /><Text style={styles.detailText}>Type: {event.type}</Text></View>
                    <View style={styles.detailItem}><Ionicons name="play-forward-circle-outline" size={24} color="#18181B" /><Text style={styles.detailText}>Starts: {formatDate(event.startDate)}</Text></View>
                    <View style={styles.detailItem}><Ionicons name="stop-circle-outline" size={24} color="#18181B" /><Text style={styles.detailText}>Ends: {formatDate(event.endDate)}</Text></View>
                </View>
            </ScrollView>

            {/* --- 4. DYNAMIC REGISTRATION BUTTON --- */}
            <View style={styles.footer}>
                <TouchableOpacity
                    style={[styles.registerButton, (isRegistered || isRegistering) && styles.disabledButton]}
                    onPress={handleRegisterPress}
                    disabled={isRegistered || isRegistering}
                >
                    {isRegistering ? (
                        <ActivityIndicator color="#fff" />
                    ) : (
                        <Text style={styles.registerButtonText}>
                            {isRegistered ? 'Already Registered' : 'Register for Event'}
                        </Text>
                    )}
                </TouchableOpacity>
            </View>

            {/* --- 5. TEAM SELECTION MODAL --- */}
            <Modal
                animationType="slide"
                transparent={true}
                visible={isTeamModalVisible}
                onRequestClose={() => setIsTeamModalVisible(false)}
            >
                <View style={styles.modalContainer}>
                    <View style={styles.modalContent}>
                        <Text style={styles.modalTitle}>Select a Team</Text>
                        {userTeams.length > 0 ? (
                            <FlatList
                                data={userTeams}
                                keyExtractor={(item) => item.id}
                                renderItem={({ item }) => (
                                    <TouchableOpacity style={styles.teamItem} onPress={() => handleTeamRegistration(item)}>
                                        <Text style={styles.teamName}>{item.teamName}</Text>
                                    </TouchableOpacity>
                                )}
                            />
                        ) : (
                            <Text style={styles.noTeamsText}>You have no teams. Please create one first.</Text>
                        )}
                        <TouchableOpacity style={styles.modalButton} onPress={() => { setIsTeamModalVisible(false); router.push('/createTeam'); }}>
                            <Text style={styles.modalButtonText}>Create New Team</Text>
                        </TouchableOpacity>
                        <TouchableOpacity style={[styles.modalButton, styles.cancelButton]} onPress={() => setIsTeamModalVisible(false)}>
                            <Text style={styles.modalButtonText}>Cancel</Text>
                        </TouchableOpacity>
                    </View>
                </View>
            </Modal>
            </>
            )}
        </SafeAreaView>
    );
};

// --- 6. ADD NEW STYLES ---
const styles = StyleSheet.create({
    // ... existing styles
    container: { flex: 1, backgroundColor: '#FAFAF9' },
    centered: { flex: 1, justifyContent: 'center', alignItems: 'center' ,  backgroundColor: '#FAFAF9', },
    scrollContainer: { paddingBottom: 100 }, // Increased padding for button
    header: { backgroundColor: 'white', padding: 20, borderBottomWidth: 1, borderBottomColor: '#eee' },
    title: { fontSize: 28, fontWeight: 'bold', color: '#333' },
    tagline: { fontSize: 16, color: 'black', marginTop: 4, textAlign: 'center' },
    descriptionContainer: { padding: 20, backgroundColor: '#fff', margin: 0, borderRadius: 12 },
    description: { fontSize: 16, lineHeight: 24, color: '#444' },
    detailsContainer: { marginHorizontal: 16, marginTop: 10 },
    detailsTitle: { fontSize: 20, fontWeight: 'bold', color: '#333', marginBottom: 15, paddingLeft: 5 },
    detailItem: { flexDirection: 'row', alignItems: 'center', backgroundColor: 'white', padding: 15, borderRadius: 10, marginBottom: 10 },
    detailText: { fontSize: 16, marginLeft: 15, color: '#333', flex: 1 },
    // Footer and Button Styles
    footer: { position: 'absolute', bottom: 0, left: 0, right: 0, padding: 20, backgroundColor: '#FAFAF9', borderTopWidth: 1, borderColor: '#eee' },
    registerButton: { backgroundColor: '#18181B', padding: 18, borderRadius: 12, alignItems: 'center' },
    registerButtonText: { color: 'white', fontSize: 18, fontWeight: 'bold' },
    disabledButton: { backgroundColor: '#a991d4' },
    // Modal Styles
    modalContainer: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.5)' },
    modalContent: { backgroundColor: 'white', borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 20 },
    modalTitle: { fontSize: 22, fontWeight: 'bold', textAlign: 'center', marginBottom: 20 },
    teamItem: { padding: 15, borderBottomWidth: 1, borderBottomColor: '#eee' },
    teamName: { fontSize: 18 },
    noTeamsText: { textAlign: 'center', fontSize: 16, color: 'gray', marginVertical: 20 },
    modalButton: { backgroundColor: '#18181B', padding: 15, borderRadius: 10, alignItems: 'center', marginTop: 10 },
    modalButtonText: { color: 'white', fontSize: 16, fontWeight: 'bold' },
    cancelButton: { backgroundColor: 'gray' },
});

export default EventDetailScreen;