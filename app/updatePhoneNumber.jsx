import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { EmailAuthProvider, reauthenticateWithCredential } from 'firebase/auth';
import { collection, doc, getDocs, query, updateDoc, where } from "firebase/firestore";
import { useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Brand, Radius, Shadow } from '../constants/brand';
import { useAuth } from '../context/Authcontext';
import { auth, db } from '../firebaseConfig';
import { normalizeIndianMobile } from '../utils/phone';
import { appAlert } from '../lib/dialog';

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
            appAlert('Error', 'You must be logged in to change your phone number.');
            return;
        }

        // 1. Validate the new number
        const phone = normalizeIndianMobile(newPhoneNumber);
        if (!phone) {
            appAlert('Invalid Number', 'Enter a valid 10-digit Indian mobile number (starting with 6, 7, 8 or 9).');
            return;
        }
        if (normalizeIndianMobile(user?.phoneNumber) === phone) {
            appAlert('No Change', 'This is already your current phone number.');
            return;
        }
        if (!password) {
            appAlert('Password Required', 'Enter your account password to confirm this change.');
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
                appAlert('Number In Use', 'This phone number is already linked to another account.');
                return;
            }

            // 4. Update ONLY the logged-in user's own document (uid comes from Firebase Auth,
            //    not from anything the user typed). Firestore rules enforce this server-side too.
            await updateDoc(doc(db, 'users', currentUser.uid), { phoneNumber: phone });

            await refreshUserData();
            appAlert('Success', 'Your phone number has been updated.');
            router.back();
        } catch (error) {
            console.error('Update phone error:', error);
            const friendly = authErrorMessage(error.code);
            appAlert('Update Failed', friendly || error.message);
        } finally {
            setPassword('');
            setLoading(false);
        }
    };

    return (
        <SafeAreaView style={styles.container} edges={['bottom', 'left', 'right']}>
            <Text style={styles.title}>Update Phone Number</Text>
            <Text style={styles.subtitle}>Link a new mobile number to your account.</Text>

            <View style={styles.card}>
                <Text style={styles.label}>Current Number</Text>
                <View style={styles.currentRow}>
                    <View style={styles.phoneIcon}>
                        <Ionicons name="call-outline" size={18} color={Brand.primary} />
                    </View>
                    <Text style={styles.phoneNumber}>{user?.phoneNumber || 'Not set'}</Text>
                </View>
            </View>

            <View style={styles.card}>
                <Text style={styles.label}>New Phone Number</Text>
                <TextInput
                    style={styles.input}
                    placeholder="98765 43210"
                    placeholderTextColor={Brand.placeholder}
                    selectionColor={Brand.primary}
                    keyboardType="phone-pad"
                    maxLength={16}
                    value={newPhoneNumber}
                    onChangeText={setNewPhoneNumber}
                />

                <Text style={styles.label}>Account Password</Text>
                <TextInput
                    style={[styles.input, { marginBottom: 12 }]}
                    placeholder="Enter your password to confirm"
                    placeholderTextColor={Brand.placeholder}
                    selectionColor={Brand.primary}
                    secureTextEntry
                    autoCapitalize="none"
                    value={password}
                    onChangeText={setPassword}
                />
                <View style={styles.infoRow}>
                    <Ionicons name="shield-checkmark-outline" size={16} color={Brand.info} />
                    <Text style={styles.info}>For your security, we need your password to confirm it&apos;s really you.</Text>
                </View>
            </View>

            <TouchableOpacity style={styles.actionButton} onPress={handleUpdate} disabled={loading} activeOpacity={0.85}>
                {loading ? <ActivityIndicator color={Brand.onPrimary} /> : <Text style={styles.actionButtonText}>Update Number</Text>}
            </TouchableOpacity>
        </SafeAreaView>
    );
};

const styles = StyleSheet.create({
    container: { 
        flex: 1, 
        backgroundColor: Brand.canvas,
        padding: 20 
    },
    title: { 
        fontSize: 26, 
        fontWeight: '800', 
        color: Brand.text, 
        letterSpacing: -0.4,
    },
    subtitle: {
        fontSize: 14.5,
        color: Brand.textSubtle,
        marginTop: 4,
        marginBottom: 22,
    },
    card: {
        backgroundColor: Brand.surface,
        borderRadius: Radius.lg,
        padding: 16,
        marginBottom: 16,
        borderWidth: 1,
        borderColor: Brand.border,
        ...Shadow.sm,
    },
    label: { 
        fontSize: 13, 
        fontWeight: '600',
        color: Brand.text, 
        marginBottom: 8 
    },
    currentRow: {
        flexDirection: 'row',
        alignItems: 'center',
    },
    phoneIcon: {
        width: 36,
        height: 36,
        borderRadius: 10,
        backgroundColor: Brand.primarySoft,
        alignItems: 'center',
        justifyContent: 'center',
        marginRight: 12,
    },
    infoRow: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        backgroundColor: Brand.infoSoft,
        padding: 12,
        borderRadius: Radius.md,
    },
    info: { 
        flex: 1,
        fontSize: 13, 
        color: Brand.textMuted, 
        marginLeft: 8,
        lineHeight: 19 
    },
    phoneNumber: { 
        fontSize: 17, 
        fontWeight: '600',
        color: Brand.text,
    },
    input: { 
        backgroundColor: Brand.surfaceAlt, 
        paddingHorizontal: 14,
        paddingVertical: 13,
        borderRadius: Radius.md, 
        fontSize: 15.5, 
        color: Brand.text,
        borderWidth: 1.5, 
        borderColor: Brand.inputBorder, 
        marginBottom: 16 
    },
    actionButton: { 
        backgroundColor: Brand.primary, 
        paddingVertical: 16, 
        borderRadius: Radius.md, 
        alignItems: 'center',
        marginTop: 4,
        shadowColor: Brand.primary,
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.3,
        shadowRadius: 12,
        elevation: 5,
    },
    actionButtonText: { 
        color: Brand.onPrimary, 
        fontSize: 17, 
        fontWeight: '700' 
    },
});

export default UpdatePhoneNumberScreen;
