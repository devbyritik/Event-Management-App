// app/admin.js

import { Ionicons } from '@expo/vector-icons';
import { collection, doc, getDocs, onSnapshot, query, updateDoc, where } from 'firebase/firestore';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '../context/Authcontext';
import { db } from '../firebaseConfig';

// ---------------- Manage Admins ----------------
// Admins can promote other users to admin or demote admins back to user.
// Firestore rules (firestore.rules) enforce that only admins can change `role`.
const ManageAdmins = ({ currentUid }) => {
    const [admins, setAdmins] = useState([]);
    const [loadingAdmins, setLoadingAdmins] = useState(true);
    const [search, setSearch] = useState('');
    const [results, setResults] = useState(null); // null = no search yet
    const [searching, setSearching] = useState(false);
    const [busyUid, setBusyUid] = useState(null);

    // Live list of current admins
    useEffect(() => {
        const q = query(collection(db, 'users'), where('role', '==', 'admin'));
        const unsubscribe = onSnapshot(q, (snapshot) => {
            setAdmins(snapshot.docs.map(d => ({ id: d.id, ...d.data() })));
            setLoadingAdmins(false);
        }, (error) => {
            console.error('Load admins error:', error);
            setLoadingAdmins(false);
        });
        return () => unsubscribe();
    }, []);

    // Find a user by exact Institute ID or email
    const handleSearch = async () => {
        const term = search.trim();
        if (!term) {
            Alert.alert('Search', 'Enter an Institute ID or email.');
            return;
        }
        setSearching(true);
        try {
            const field = term.includes('@') ? 'email' : 'instituteId';
            const value = field === 'email' ? term.toLowerCase() : term;
            const snap = await getDocs(query(collection(db, 'users'), where(field, '==', value)));
            setResults(snap.docs.map(d => ({ id: d.id, ...d.data() })));
        } catch (error) {
            console.error('Search error:', error);
            Alert.alert('Error', 'Could not search users. ' + error.message);
        } finally {
            setSearching(false);
        }
    };

    const changeRole = (target, newRole) => {
        if (target.id === currentUid && newRole !== 'admin') {
            Alert.alert('Not Allowed', "You can't remove your own admin access. Ask another admin to do it.");
            return;
        }
        if (newRole !== 'admin' && admins.length <= 1) {
            Alert.alert('Not Allowed', 'There must always be at least one admin.');
            return;
        }
        const name = target.fullName || target.email || target.id;
        const action = newRole === 'admin' ? 'make this user an admin' : 'remove admin access from this user';
        Alert.alert('Confirm', `Are you sure you want to ${action}?\n\n${name}`, [
            { text: 'Cancel', style: 'cancel' },
            {
                text: 'Yes',
                style: newRole === 'admin' ? 'default' : 'destructive',
                onPress: async () => {
                    setBusyUid(target.id);
                    try {
                        await updateDoc(doc(db, 'users', target.id), { role: newRole });
                        setResults(prev => prev && prev.map(u => (u.id === target.id ? { ...u, role: newRole } : u)));
                        Alert.alert('Done', `${name} is now ${newRole === 'admin' ? 'an admin' : 'a regular user'}.`);
                    } catch (error) {
                        console.error('Change role error:', error);
                        Alert.alert('Error', 'Could not update role. ' + error.message);
                    } finally {
                        setBusyUid(null);
                    }
                },
            },
        ]);
    };

    const renderUserRow = (u) => {
        const isAdmin = u.role === 'admin';
        const isMe = u.id === currentUid;
        return (
            <View key={u.id} style={styles.userRow}>
                <View style={{ flex: 1 }}>
                    <Text style={styles.userName}>{u.fullName || 'Unnamed'}{isMe ? ' (you)' : ''}</Text>
                    <Text style={styles.userMeta}>{u.instituteId ? `ID: ${u.instituteId}` : ''}{u.email ? `  •  ${u.email}` : ''}</Text>
                    <Text style={[styles.roleBadge, isAdmin ? styles.roleAdmin : styles.roleUser]}>{isAdmin ? 'ADMIN' : 'USER'}</Text>
                </View>
                {busyUid === u.id ? (
                    <ActivityIndicator color="#18181B" />
                ) : isAdmin ? (
                    !isMe && (
                        <TouchableOpacity style={[styles.button, styles.rejectButton]} onPress={() => changeRole(u, 'user')}>
                            <Text style={styles.buttonText}>Remove</Text>
                        </TouchableOpacity>
                    )
                ) : (
                    <TouchableOpacity style={[styles.button, styles.approveButton]} onPress={() => changeRole(u, 'admin')}>
                        <Text style={styles.buttonText}>Make Admin</Text>
                    </TouchableOpacity>
                )}
            </View>
        );
    };

    return (
        <ScrollView contentContainerStyle={styles.listContainer} keyboardShouldPersistTaps="handled">
            <Text style={styles.sectionTitle}>Find a user</Text>
            <View style={styles.searchRow}>
                <TextInput
                    style={styles.searchInput}
                    placeholder="Institute ID or email"
                    placeholderTextColor="#888"
                    autoCapitalize="none"
                    value={search}
                    onChangeText={setSearch}
                    onSubmitEditing={handleSearch}
                    returnKeyType="search"
                />
                <TouchableOpacity style={styles.searchButton} onPress={handleSearch} disabled={searching}>
                    {searching ? <ActivityIndicator color="#fff" /> : <Ionicons name="search" size={20} color="#fff" />}
                </TouchableOpacity>
            </View>
            {results !== null && (
                <View style={styles.card}>
                    {results.length === 0
                        ? <Text style={styles.userMeta}>No user found with that Institute ID or email.</Text>
                        : results.map(renderUserRow)}
                </View>
            )}

            <Text style={styles.sectionTitle}>Current admins ({admins.length})</Text>
            <View style={styles.card}>
                {loadingAdmins
                    ? <ActivityIndicator color="#18181B" />
                    : admins.length === 0
                        ? <Text style={styles.userMeta}>No admins found.</Text>
                        : admins.map(renderUserRow)}
            </View>
        </ScrollView>
    );
};

const AdminPanelScreen = () => {
    const { user } = useAuth();
    const isAdmin = user?.role === 'admin';
    const [tab, setTab] = useState('events'); // 'events' | 'admins'
    const [pendingEvents, setPendingEvents] = useState([]);
    const [loading, setLoading] = useState(true);

    // Fetch all events with 'pending' status in real-time
    useEffect(() => {
        if (!isAdmin) return;
        const q = query(collection(db, "events"), where("status", "==", "pending"));
        const unsubscribe = onSnapshot(q, (snapshot) => {
            const events = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
            setPendingEvents(events);
            setLoading(false);
        });
        return () => unsubscribe(); // Cleanup listener
    }, [isAdmin]);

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

    // Block non-admins (the menu link is hidden for them, but the route is still reachable)
    if (!isAdmin) {
        return (
            <View style={styles.centered}>
                <Ionicons name="lock-closed-outline" size={60} color="#ccc" />
                <Text style={styles.emptyText}>Only admins can open this page.</Text>
            </View>
        );
    }

    const tabs = (
        <View style={styles.tabBar}>
            {[['events', 'Pending Events'], ['admins', 'Manage Admins']].map(([key, label]) => (
                <TouchableOpacity key={key} style={[styles.tab, tab === key && styles.tabActive]} onPress={() => setTab(key)}>
                    <Text style={[styles.tabText, tab === key && styles.tabTextActive]}>{label}</Text>
                </TouchableOpacity>
            ))}
        </View>
    );

    if (tab === 'admins') {
        return (
            <SafeAreaView style={styles.container} edges={['bottom', 'left', 'right']}>
                {tabs}
                <ManageAdmins currentUid={user.uid} />
            </SafeAreaView>
        );
    }

    if (loading) {
        return (
            <SafeAreaView style={styles.container} edges={['bottom', 'left', 'right']}>
                {tabs}
                <View style={styles.centered}><ActivityIndicator size="large" color="#18181B" /></View>
            </SafeAreaView>
        );
    }

    return (
        <SafeAreaView style={styles.container} edges={['bottom', 'left', 'right']}>
            {tabs}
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
    container: { flex: 1, backgroundColor: '#FAFAF9' },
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
    // tabs
    tabBar: { flexDirection: 'row', backgroundColor: 'white', borderBottomWidth: 1, borderBottomColor: '#eee' },
    tab: { flex: 1, paddingVertical: 14, alignItems: 'center', borderBottomWidth: 3, borderBottomColor: 'transparent' },
    tabActive: { borderBottomColor: '#18181B' },
    tabText: { fontSize: 15, color: 'gray', fontWeight: '600' },
    tabTextActive: { color: '#18181B' },
    // manage admins
    sectionTitle: { fontSize: 16, fontWeight: 'bold', color: '#333', marginBottom: 10, marginTop: 8 },
    searchRow: { flexDirection: 'row', marginBottom: 16 },
    searchInput: { flex: 1, backgroundColor: 'white', borderRadius: 10, borderWidth: 1, borderColor: '#ddd', paddingHorizontal: 14, paddingVertical: 12, fontSize: 15, color: '#000' },
    searchButton: { backgroundColor: '#18181B', borderRadius: 10, paddingHorizontal: 16, justifyContent: 'center', marginLeft: 8 },
    userRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#f0f0f0' },
    userName: { fontSize: 16, fontWeight: '600' },
    userMeta: { fontSize: 13, color: 'gray', marginTop: 2 },
    roleBadge: { alignSelf: 'flex-start', marginTop: 6, fontSize: 11, fontWeight: 'bold', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6, overflow: 'hidden' },
    roleAdmin: { backgroundColor: '#F4F4F5', color: '#18181B' },
    roleUser: { backgroundColor: '#eee', color: '#666' },
});

export default AdminPanelScreen;