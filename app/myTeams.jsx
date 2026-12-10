import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Brand, Radius, Shadow } from '../constants/brand';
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
                <ActivityIndicator size="large" color={Brand.primary} />
            </View>
        );
    }

    // --- Render function for the FlatList ---
    const renderTeamItem = ({ item }) => (
        <TouchableOpacity style={styles.teamCard} activeOpacity={0.8} onPress={() => {/* Navigate to team details later */}}>
            <View style={styles.teamInfo}>
                <View style={styles.teamAvatar}>
                    <Text style={styles.teamAvatarText}>{(item.teamName || '?').charAt(0).toUpperCase()}</Text>
                </View>
                <View style={styles.teamText}>
                    <Text style={styles.teamName}>{item.teamName}</Text>
                    <View style={styles.teamMetaRow}>
                        <Ionicons name="people-outline" size={13} color={Brand.textSubtle} />
                        <Text style={styles.teamMeta}>
                            {item.members.length} Member{item.members.length !== 1 ? 's' : ''}
                        </Text>
                    </View>
                </View>
            </View>
            <Ionicons name="chevron-forward" size={20} color={Brand.placeholder} />
        </TouchableOpacity>
    );

    return (
        <SafeAreaView style={styles.container} edges={['bottom', 'left', 'right']}>
            {teams.length === 0 ? (
                <View style={styles.centered}>
                    <View style={styles.emptyIcon}>
                        <Ionicons name="people-outline" size={34} color={Brand.primary} />
                    </View>
                    <Text style={styles.emptyText}>You haven&apos;t created any teams yet.</Text>
                    <TouchableOpacity onPress={() => router.push('/createTeam')} style={styles.createButton}>
                        <Ionicons name="add" size={18} color={Brand.onPrimary} />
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
        backgroundColor: Brand.canvas,
    },
    centered: {
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center',
        padding: 20,
        backgroundColor: Brand.canvas,
    },
    listContainer: {
        padding: 16,
    },
    emptyIcon: {
        width: 76,
        height: 76,
        borderRadius: 38,
        backgroundColor: Brand.primarySoft,
        alignItems: 'center',
        justifyContent: 'center',
    },
    emptyText: {
        fontSize: 16,
        color: Brand.textMuted,
        marginTop: 16,
        textAlign: 'center',
    },
    createButton: {
        flexDirection: 'row',
        alignItems: 'center',
        marginTop: 20,
        backgroundColor: Brand.primary,
        paddingVertical: 12,
        paddingHorizontal: 22,
        borderRadius: Radius.md,
        ...Shadow.md,
    },
    createButtonText: {
        color: Brand.onPrimary,
        fontSize: 15.5,
        fontWeight: '700',
        marginLeft: 6,
    },
    teamCard: {
        backgroundColor: Brand.surface,
        borderRadius: Radius.lg,
        padding: 14,
        marginBottom: 12,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        borderWidth: 1,
        borderColor: Brand.border,
        ...Shadow.sm,
    },
    teamInfo: {
        flexDirection: 'row',
        alignItems: 'center',
        flex: 1,
    },
    teamAvatar: {
        width: 46,
        height: 46,
        borderRadius: 14,
        backgroundColor: Brand.primarySoft,
        alignItems: 'center',
        justifyContent: 'center',
    },
    teamAvatarText: {
        fontSize: 19,
        fontWeight: '800',
        color: Brand.primary,
    },
    teamText: {
        marginLeft: 14,
        flex: 1,
    },
    teamName: {
        fontSize: 16.5,
        fontWeight: '700',
        color: Brand.text,
    },
    teamMetaRow: {
        flexDirection: 'row',
        alignItems: 'center',
        marginTop: 4,
    },
    teamMeta: {
        fontSize: 13,
        color: Brand.textSubtle,
        marginLeft: 4,
    },
});

export default MyTeamsScreen;
