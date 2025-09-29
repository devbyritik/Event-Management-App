// app/admin.js

import { Ionicons } from '@expo/vector-icons';
import { collection, doc, onSnapshot, query, updateDoc, where } from 'firebase/firestore';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { db } from '../firebaseConfig';

const AdminPanelScreen = () => {
    const [pendingEvents, setPendingEvents] = useState([]);
    const [loading, setLoading] = useState(true);

    // Fetch all events with 'pending' status in real-time
    useEffect(() => {
        const q = query(collection(db, "events"), where("status", "==", "pending"));
        const unsubscribe = onSnapshot(q, (snapshot) => {
            const events = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
            setPendingEvents(events);
            setLoading(false);
        });
        return () => unsubscribe(); // Cleanup listener
    }, []);

    const handleApproval = async (eventId, newStatus) => {
        const eventRef = doc(db, 'events', eventId);
        try {
            await updateDoc(eventRef, { status: newStatus });
            Alert.alert("Success", `Event has been ${newStatus}.`);
        } catch (error) {
            console.error("Error updating event status: ", error);
            Alert.alert("Error", "Could not update the event.");
        }
    };

    const renderPendingEventCard = ({ item }) => (
        <View style={styles.card}>
            <Text style={styles.cardTitle}>{item.title}</Text>
            <Text style={styles.cardOrganizer}>By: {item.organizerName}</Text>
            <Text style={styles.cardDescription}>{item.description}</Text>
            <View style={styles.buttonContainer}>
                <TouchableOpacity
                    style={[styles.button, styles.approveButton]}
                    onPress={() => handleApproval(item.id, 'approved')}
                >
                    <Text style={styles.buttonText}>Approve</Text>
                </TouchableOpacity>
                <TouchableOpacity
                    style={[styles.button, styles.rejectButton]}
                    onPress={() => handleApproval(item.id, 'rejected')}
                >
                    <Text style={styles.buttonText}>Reject</Text>
                </TouchableOpacity>
            </View>
        </View>
    );

    if (loading) {
        return <View style={styles.centered}><ActivityIndicator size="large" color="#5a33a3" /></View>;
    }

    return (
        <SafeAreaView style={styles.container}>
            {pendingEvents.length === 0 ? (
                <View style={styles.centered}>
                    <Ionicons name="checkmark-done-circle-outline" size={60} color="#ccc" />
                    <Text style={styles.emptyText}>No pending events to review.</Text>
                </View>
            ) : (
                <FlatList
                    data={pendingEvents}
                    renderItem={renderPendingEventCard}
                    keyExtractor={(item) => item.id}
                    contentContainerStyle={styles.listContainer}
                />
            )}
        </SafeAreaView>
    );
};

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: '#f8f9fa' },
    centered: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 20 },
    emptyText: { fontSize: 18, color: 'gray', marginTop: 16, textAlign: 'center' },
    listContainer: { padding: 16 },
    card: { backgroundColor: 'white', borderRadius: 12, padding: 16, marginBottom: 16, elevation: 3 },
    cardTitle: { fontSize: 18, fontWeight: 'bold' },
    cardOrganizer: { fontSize: 14, color: 'gray', marginVertical: 4 },
    cardDescription: { fontSize: 14, color: '#444', marginTop: 8 },
    buttonContainer: { flexDirection: 'row', justifyContent: 'flex-end', marginTop: 16, borderTopWidth: 1, borderTopColor: '#eee', paddingTop: 16 },
    button: { paddingVertical: 8, paddingHorizontal: 20, borderRadius: 8, marginLeft: 10 },
    approveButton: { backgroundColor: '#28a745' },
    rejectButton: { backgroundColor: '#dc3545' },
    buttonText: { color: 'white', fontWeight: 'bold' },
});

export default AdminPanelScreen;