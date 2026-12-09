// import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useAuth } from '../context/Authcontext';
import { db } from '../firebaseConfig';
import { doc, updateDoc } from "firebase/firestore";
import { SafeAreaView } from 'react-native-safe-area-context';
const AccountSettingsScreen = () => {
    const { user, loading: userLoading, refreshUserData } = useAuth();
    const router = useRouter();

    const [fullName, setFullName] = useState(user?.fullName || '');
    const [instituteId, setInstituteId] = useState(user?.instituteId || '');
    const [loading, setLoading] = useState(false);

    const handleUpdateProfile = async () => {
        if (!fullName.trim() || !instituteId.trim()) {
            Alert.alert("Error", "Fields cannot be empty.");
            return;
        }
        if (!user) return;

        setLoading(true);
        try {
            const userDocRef = doc(db, 'users', user.uid);
            await updateDoc(userDocRef, {
                fullName: fullName.trim(),
                instituteId: instituteId.trim(),
            });

            // Refresh the user data in the context after updating
            await refreshUserData();

            Alert.alert("Success", "Your profile has been updated.");
            router.back();
        } catch (error) {
            console.error("Error updating profile: ", error);
            Alert.alert("Update Failed", "Could not update your profile. Please try again.");
        } finally {
            setLoading(false);
        }
    };

    if (userLoading) {
        return <View style={styles.centered}><ActivityIndicator size="large" color="#18181B" /></View>;
    }

    return (
        <SafeAreaView style={styles.container}>
            <ScrollView contentContainerStyle={styles.scrollContainer}>
                <Text style={styles.title}>Account Settings</Text>
                
                <Text style={styles.label}>Full Name</Text>
                <TextInput
                    style={styles.input}
                    value={fullName}
                    onChangeText={setFullName}
                    placeholder="Enter your full name"
                />

                <Text style={styles.label}>Institute ID</Text>
                <TextInput
                    style={styles.input}
                    value={instituteId}
                    onChangeText={setInstituteId}
                    placeholder="Enter your institute ID"
                    autoCapitalize="none"
                />

                

              

                <Text style={styles.label}>Phone Number</Text>
                <View style={styles.phoneContainer}>
                    <Text style={styles.phoneNumber}>{user?.phoneNumber}</Text>
                    <TouchableOpacity onPress={() => router.push('/updatePhoneNumber')}>
                        <Text style={styles.changeButton}>Change</Text>
                    </TouchableOpacity>
                </View>
                  <View style={styles.divider} />
                <TouchableOpacity style={styles.saveButton} onPress={handleUpdateProfile} disabled={loading}>
                    {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.saveButtonText}>Update Profile</Text>}
                </TouchableOpacity>

            </ScrollView>
        </SafeAreaView>
    );
};

const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: '#FAFAF9',
    },
    scrollContainer: {
        padding: 20,
    },
    centered: {
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center',
    },
    title: {
        fontSize: 28,
        fontWeight: 'bold',
        color: '#18181B',
        marginBottom: 30,
    },
    label: {
        fontSize: 16,
        color: 'gray',
        marginBottom: 8,
    },
    input: {
        backgroundColor: 'white',
        padding: 15,
        borderRadius: 10,
        fontSize: 16,
        borderWidth: 1,
        borderColor: '#ddd',
        marginBottom: 20,
    },
    saveButton: {
        backgroundColor: '#18181B',
        padding: 18,
        borderRadius: 12,
        alignItems: 'center',
    },
    saveButtonText: {
        color: 'white',
        fontSize: 18,
        fontWeight: 'bold',
    },
    divider: {
        height: 1,
        backgroundColor: '#e0e0e0',
        marginVertical: 30,
    },
    phoneContainer: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        backgroundColor: 'white',
        padding: 15,
        borderRadius: 10,
        borderWidth: 1,
        borderColor: '#ddd',
    },
    phoneNumber: {
        fontSize: 16,
    },
    changeButton: {
        fontSize: 16,
        color: '#18181B',
        fontWeight: 'bold',
    }
});

export default AccountSettingsScreen;
