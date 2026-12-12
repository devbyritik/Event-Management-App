import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { collection, deleteDoc, doc, onSnapshot, query, where } from 'firebase/firestore';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Linking, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Brand, Radius, Shadow } from '../constants/brand';
import { useAuth } from '../context/Authcontext';
import { db } from '../firebaseConfig';
import { appAlert } from '../lib/dialog';

const MyTeamsScreen = () => {
    const { user } = useAuth();
    const router = useRouter();
    const [teams, setTeams] = useState([]);
    const [loading, setLoading] = useState(true);
    const [expandedId, setExpandedId] = useState(null);

    const confirmDelete = (team) => {
        appAlert('Delete team?', `"${team.teamName}" will be removed. Events it is already registered for are not affected.`, [
            { text: 'Cancel', style: 'cancel' },
            {
                text: 'Delete', style: 'destructive', onPress: async () => {
                    try {
                        await deleteDoc(doc(db, 'teams', team.id));
                    } catch (error) {
                        console.error('Error deleting team: ', error);
                        appAlert('Error', 'Could not delete the team. Please try again.');
                    }
                },
            },
        ]);
    };

    useEffect(() => {
        if (!user) return;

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

    if (loading && user) {
        return (
            <View style={styles.centered}>
                <ActivityIndicator size="large" color={Brand.primary} />
            </View>
        );
    }

    // --- Render function for the FlatList ---
    const renderTeamItem = ({ item }) => {
        const members = item.members || [];
        const open = expandedId === item.id;
        return (
            <View style={styles.teamCard}>
                <TouchableOpacity style={styles.teamHeader} activeOpacity={0.8} onPress={() => setExpandedId(open ? null : item.id)}>
                    <View style={styles.teamInfo}>
                        <View style={styles.teamAvatar}>
                            <Text style={styles.teamAvatarText}>{(item.teamName || '?').charAt(0).toUpperCase()}</Text>
                        </View>
                        <View style={styles.teamText}>
                            <Text style={styles.teamName}>{item.teamName}</Text>
                            <View style={styles.teamMetaRow}>
                                <Ionicons name="people-outline" size={13} color={Brand.textSubtle} />
                                <Text style={styles.teamMeta}>
                                    {members.length} Member{members.length !== 1 ? 's' : ''}
                                </Text>
                            </View>
                        </View>
                    </View>
                    <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={20} color={Brand.placeholder} />
                </TouchableOpacity>

                {open && (
                    <View style={styles.details}>
                        {!!item.leaderName && (
                            <Text style={styles.leaderText}>Team leader: <Text style={styles.leaderName}>{item.leaderName}</Text></Text>
                        )}
                        {members.length === 0 ? (
                            <Text style={styles.noMembers}>No members added.</Text>
                        ) : members.map((m, i) => (
                            <View key={i} style={styles.memberRow}>
                                <View style={styles.memberBadge}>
                                    <Text style={styles.memberBadgeText}>{i + 1}</Text>
                                </View>
                                <View style={{ flex: 1 }}>
                                    <Text style={styles.memberName}>{m.name || 'Unnamed'}</Text>
                                    {!!m.contact && <Text style={styles.memberContact}>{m.contact}</Text>}
                                </View>
                                {!!m.contact && (
                                    <TouchableOpacity style={styles.callButton} onPress={() => Linking.openURL(`tel:${m.contact}`)}>
                                        <Ionicons name="call" size={16} color={Brand.primary} />
                                    </TouchableOpacity>
                                )}
                            </View>
                        ))}
                        <TouchableOpacity style={styles.deleteButton} onPress={() => confirmDelete(item)}>
                            <Ionicons name="trash-outline" size={16} color={Brand.error} />
                            <Text style={styles.deleteText}>Delete Team</Text>
                        </TouchableOpacity>
                    </View>
                )}
            </View>
        );
    };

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
                    ListFooterComponent={(
                        <TouchableOpacity onPress={() => router.push('/createTeam')} style={styles.newTeamButton}>
                            <Ionicons name="add-circle-outline" size={20} color={Brand.primary} />
                            <Text style={styles.newTeamText}>Create Another Team</Text>
                        </TouchableOpacity>
                    )}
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
        borderWidth: 1,
        borderColor: Brand.border,
        ...Shadow.sm,
    },
    teamHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
    },
    details: {
        marginTop: 14,
        paddingTop: 12,
        borderTopWidth: 1,
        borderTopColor: Brand.border,
    },
    leaderText: { fontSize: 13, color: Brand.textSubtle, marginBottom: 10 },
    leaderName: { color: Brand.text, fontWeight: '700' },
    noMembers: { fontSize: 14, color: Brand.textSubtle, marginBottom: 8 },
    memberRow: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: Brand.surfaceAlt,
        borderRadius: Radius.md,
        padding: 10,
        marginBottom: 8,
    },
    memberBadge: {
        width: 26, height: 26, borderRadius: 13,
        backgroundColor: Brand.primary,
        alignItems: 'center', justifyContent: 'center',
        marginRight: 10,
    },
    memberBadgeText: { color: Brand.onPrimary, fontSize: 12, fontWeight: '800' },
    memberName: { fontSize: 15, fontWeight: '600', color: Brand.text },
    memberContact: { fontSize: 13, color: Brand.textSubtle, marginTop: 1 },
    callButton: {
        width: 34, height: 34, borderRadius: 17,
        backgroundColor: Brand.primarySoft,
        alignItems: 'center', justifyContent: 'center',
    },
    deleteButton: {
        flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
        marginTop: 6, paddingVertical: 10,
        borderRadius: Radius.md, backgroundColor: Brand.errorBg,
    },
    deleteText: { color: Brand.error, fontWeight: '700', marginLeft: 6, fontSize: 14 },
    newTeamButton: {
        flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
        paddingVertical: 14, borderRadius: Radius.md,
        borderWidth: 1.5, borderStyle: 'dashed',
        borderColor: Brand.primaryBorder, backgroundColor: Brand.primarySoft,
        marginTop: 4,
    },
    newTeamText: { marginLeft: 8, color: Brand.primary, fontWeight: '700', fontSize: 15 },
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
