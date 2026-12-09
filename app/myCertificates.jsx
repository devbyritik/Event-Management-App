import { Ionicons } from '@expo/vector-icons';
// import { useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, Text, TouchableOpacity, View, Alert } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '../context/Authcontext';
// NOTE: We will add Firebase imports here when connecting to the database
// import { db } from '../firebaseConfig';
// import { collection, query, where, onSnapshot } from 'firebase/firestore';


// --- MOCK DATA ---
// Replace this with a real-time listener from Firebase later
const mockCertificates = [
    { id: '1', eventName: 'CodeStorm 2.0', dateIssued: '2025-09-08' },
    { id: '2', eventName: 'Designathon', dateIssued: '2025-08-22' },
    { id: '3', eventName: 'Tech Talk: AI', dateIssued: '2025-07-15' },
];


const MyCertificatesScreen = () => {
    const { user } = useAuth();
    // const router = useRouter();
    const [certificates, setCertificates] = useState([]);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        // This effect will fetch data from Firebase. For now, it uses mock data.
        if (!user) {
            setLoading(false);
            return;
        }

        // Simulating a fetch call
        setTimeout(() => {
            setCertificates(mockCertificates);
            setLoading(false);
        }, 1000); // 1-second delay to show loading indicator

    }, [user]);

    const handleDownload = (eventName) => {
        // In a real app, this would trigger a file download or open a link.
        Alert.alert("Download", `Downloading certificate for ${eventName}.`);
    };

    if (loading) {
        return (
            <View style={styles.centered}>
                <ActivityIndicator size="large" color="#18181B" />
            </View>
        );
    }

    const renderCertificateItem = ({ item }) => (
        <View style={styles.card}>
            <Ionicons name="ribbon" size={40} color="#18181B" />
            <View style={styles.cardTextContainer}>
                <Text style={styles.eventName}>{item.eventName}</Text>
                <Text style={styles.date}>Issued on: {new Date(item.dateIssued).toLocaleDateString()}</Text>
            </View>
            <TouchableOpacity style={styles.downloadButton} onPress={() => handleDownload(item.eventName)}>
                <Ionicons name="download-outline" size={24} color="#18181B" />
            </TouchableOpacity>
        </View>
    );

    return (
        <SafeAreaView style={styles.container}>
            {certificates.length === 0 ? (
                <View style={styles.centered}>
                    <Ionicons name="document-text-outline" size={60} color="#ccc" />
                    <Text style={styles.emptyText}>You haven&apos;t earned any certificates yet.</Text>
                </View>
            ) : (
                <FlatList
                    data={certificates}
                    renderItem={renderCertificateItem}
                    keyExtractor={(item) => item.id}
                    contentContainerStyle={styles.listContainer}
                />
            )}
        </SafeAreaView>
    );
};

const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: '#FAFAF9',
    },
    centered: {
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center',
        padding: 20,
        backgroundColor: '#FAFAF9', // <-- FIX: Added background color
    },
    listContainer: {
        padding: 16,
    },
    emptyText: {
        fontSize: 18,
        color: 'gray',
        marginTop: 16,
        textAlign: 'center',
    },
    card: {
        backgroundColor: 'white',
        borderRadius: 12,
        padding: 16,
        marginBottom: 12,
        flexDirection: 'row',
        alignItems: 'center',
        elevation: 3,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 1 },
        shadowOpacity: 0.15,
        shadowRadius: 2,
    },
    cardTextContainer: {
        flex: 1,
        marginLeft: 16,
    },
    eventName: {
        fontSize: 18,
        fontWeight: 'bold',
        color: '#333',
    },
    date: {
        fontSize: 14,
        color: 'gray',
        marginTop: 4,
    },
    downloadButton: {
        padding: 8,
    },
});

export default MyCertificatesScreen;

