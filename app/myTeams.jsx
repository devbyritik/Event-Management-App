import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '../context/Authcontext';
import { db } from '../firebaseConfig';

const MyTeamsScreen = () => {
    const { user } = useAuth();
    const router = useRouter();
    const [teams, setTeams] = useState([]);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        if (!user) {
            setLoading(false);
            return;
        }

        // Create a query to get teams where leaderId matches the current user's ID
        const teamsQuery = query(collection(db, "teams"), where("leaderId", "==", user.uid));

        // Set up a real-time listener
        const unsubscribe = onSnapshot(teamsQuery, (snapshot) => {
            const teamsData = snapshot.docs.map(doc => ({
                id: doc.id,
                ...doc.data()
            }));
            setTeams(teamsData);
            setLoading(false);
        }, (error) => {
            console.error("Error fetching teams: ", error);
            setLoading(false);
        });

        // Cleanup the listener when the component unmounts
        return () => unsubscribe();
    }, [user]);

    if (loading) {
        return (
            <View style={styles.centered}>
                <ActivityIndicator size="large" color="#5a33a3" />
            </View>
        );
    }

    // --- Render function for the FlatList ---
    const renderTeamItem = ({ item }) => (
        <TouchableOpacity style={styles.teamCard} onPress={() => {/* Navigate to team details later */}}>
            <View style={styles.teamInfo}>
                <Ionicons name="people-circle-outline" size={40} color="#5a33a3" />
                <View style={styles.teamText}>
                    <Text style={styles.teamName}>{item.teamName}</Text>
                    <Text style={styles.teamMeta}>
                        {item.members.length} Member{item.members.length !== 1 ? 's' : ''}
                    </Text>
                </View>
            </View>
            <Ionicons name="chevron-forward-outline" size={24} color="gray" />
        </TouchableOpacity>
    );

    return (
        <SafeAreaView style={styles.container}>
            {teams.length === 0 ? (
                <View style={styles.centered}>
                    <Ionicons name="sad-outline" size={60} color="#ccc" />
                    <Text style={styles.emptyText}>You haven&apos;t created any teams yet.</Text>
                    <TouchableOpacity onPress={() => router.push('/createTeam')} style={styles.createButton}>
                        <Text style={styles.createButtonText}>Create Your First Team</Text>
                    </TouchableOpacity>
                </View>
            ) : (
                <FlatList
                    data={teams}
                    renderItem={renderTeamItem}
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
        backgroundColor: '#f8f9fa',
    },
    centered: {
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center',
        padding: 20,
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
    createButton: {
        marginTop: 20,
        backgroundColor: '#5a33a3',
        paddingVertical: 12,
        paddingHorizontal: 24,
        borderRadius: 10,
    },
    createButtonText: {
        color: 'white',
        fontSize: 16,
        fontWeight: 'bold',
    },
    teamCard: {
        backgroundColor: 'white',
        borderRadius: 12,
        padding: 16,
        marginBottom: 12,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        elevation: 2,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 1 },
        shadowOpacity: 0.1,
        shadowRadius: 2,
    },
    teamInfo: {
        flexDirection: 'row',
        alignItems: 'center',
    },
    teamText: {
        marginLeft: 12,
    },
    teamName: {
        fontSize: 18,
        fontWeight: 'bold',
        color: '#333',
    },
    teamMeta: {
        fontSize: 14,
        color: 'gray',
        marginTop: 2,
    },
});

export default MyTeamsScreen;
