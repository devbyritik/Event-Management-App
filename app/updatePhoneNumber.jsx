import { useRouter } from 'expo-router';
import { EmailAuthProvider, reauthenticateWithCredential } from 'firebase/auth';
import { collection, doc, getDocs, query, updateDoc, where } from "firebase/firestore";
import { useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, Text, TextInput, TouchableOpacity } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '../context/Authcontext';
import { auth, db } from '../firebaseConfig';
import { normalizeIndianMobile } from '../utils/phone';

// Firebase Auth error codes -> friendly messages
const authErrorMessage = (code) => {
    switch (code) {
        case 'auth/wrong-password':
        case 'auth/invalid-credential':
        case 'auth/invalid-login-credentials':
            return 'Incorrect password. Please try again.';
        case 'auth/too-many-requests':
            return 'Too many failed attempts. Please wait a few minutes and try again.';
        case 'auth/network-request-failed':
            return 'Network error. Check your internet connection.';
        default:
            return null;
    }
};

const UpdatePhoneNumberScreen = () => {
    const { user, refreshUserData } = useAuth();
    const router = useRouter();

    const [newPhoneNumber, setNewPhoneNumber] = useState('');
    const [password, setPassword] = useState('');
    const [loading, setLoading] = useState(false);

    const handleUpdate = async () => {
        const currentUser = auth.currentUser;
        if (!currentUser?.email) {
            Alert.alert('Error', 'You must be logged in to change your phone number.');
            return;
        }

        // 1. Validate the new number
        const phone = normalizeIndianMobile(newPhoneNumber);
        if (!phone) {
            Alert.alert('Invalid Number', 'Enter a valid 10-digit Indian mobile number (starting with 6, 7, 8 or 9).');
            return;
        }
        if (normalizeIndianMobile(user?.phoneNumber) === phone) {
            Alert.alert('No Change', 'This is already your current phone number.');
            return;
        }
        if (!password) {
            Alert.alert('Password Required', 'Enter your account password to confirm this change.');
            return;
        }

        setLoading(true);
        try {
            // 2. Prove the person holding the phone is the account owner (free, no SMS).
            //    Firebase rate-limits wrong guesses (auth/too-many-requests).
            const credential = EmailAuthProvider.credential(currentUser.email, password);
            await reauthenticateWithCredential(currentUser, credential);

            // 3. Make sure no other account already uses this number.
            //    Both formats are checked because older records may include +91.
            const usersRef = collection(db, 'users');
            const snap = await getDocs(query(usersRef, where('phoneNumber', 'in', [phone, `+91${phone}`])));
            if (snap.docs.some((d) => d.id !== currentUser.uid)) {
                Alert.alert('Number In Use', 'This phone number is already linked to another account.');
                return;
            }

            // 4. Update ONLY the logged-in user's own document (uid comes from Firebase Auth,
            //    not from anything the user typed). Firestore rules enforce this server-side too.
            await updateDoc(doc(db, 'users', currentUser.uid), { phoneNumber: phone });

            await refreshUserData();
            Alert.alert('Success', 'Your phone number has been updated.');
            router.back();
        } catch (error) {
            console.error('Update phone error:', error);
            const friendly = authErrorMessage(error.code);
            Alert.alert('Update Failed', friendly || error.message);
        } finally {
            setPassword('');
            setLoading(false);
        }
    };

    return (
        <SafeAreaView style={styles.container}>
            <Text style={styles.title}>Update Phone Number</Text>

            <Text style={styles.label}>Current Number</Text>
            <Text style={styles.phoneNumber}>{user?.phoneNumber || 'Not set'}</Text>

            <Text style={styles.label}>New Phone Number</Text>
            <TextInput
                style={styles.input}
                placeholder="98765 43210"
                keyboardType="phone-pad"
                maxLength={16}
                value={newPhoneNumber}
                onChangeText={setNewPhoneNumber}
            />

            <Text style={styles.label}>Account Password</Text>
            <TextInput
                style={styles.input}
                placeholder="Enter your password to confirm"
                secureTextEntry
                autoCapitalize="none"
                value={password}
                onChangeText={setPassword}
            />
            <Text style={styles.info}>For your security, we need your password to confirm it&apos;s really you.</Text>

            <TouchableOpacity style={styles.actionButton} onPress={handleUpdate} disabled={loading}>
                {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.actionButtonText}>Update Number</Text>}
            </TouchableOpacity>
        </SafeAreaView>
    );
};

// --- STYLES MODIFIED HERE ---
const styles = StyleSheet.create({
    container: { 
        flex: 1, 
        backgroundColor: '#FAFAF9', // <-- Corrected the typo here
        padding: 20 
    },
    title: { 
        fontSize: 28, 
        fontWeight: 'bold', 
        color: '#18181B', 
        marginBottom: 30 
    },
    label: { 
        fontSize: 16, 
        color: 'gray', 
        marginBottom: 8 
    },
    info: { 
        fontSize: 14, 
        color: 'gray', 
        marginBottom: 20, 
        lineHeight: 20 
    },
    phoneNumber: { 
        fontSize: 18, 
        marginBottom: 10, 
        padding: 15, 
        backgroundColor: '#fff', 
        borderRadius: 10, 
        overflow: 'hidden' 
    },
    input: { 
        backgroundColor: 'white', 
        padding: 15, 
        borderRadius: 10, 
        fontSize: 16, 
        borderWidth: 1, 
        borderColor: '#ddd', 
        marginBottom: 20 
    },
    actionButton: { 
        backgroundColor: '#18181B', 
        padding: 18, 
        borderRadius: 12, 
        alignItems: 'center' 
    },
    actionButtonText: { 
        color: 'white', 
        fontSize: 18, 
        fontWeight: 'bold' 
    },
});

export default UpdatePhoneNumberScreen;

