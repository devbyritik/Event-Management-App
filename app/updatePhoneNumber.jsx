import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { Stack, useRouter } from 'expo-router';
import { EmailAuthProvider, reauthenticateWithCredential } from 'firebase/auth';
import { collection, doc, getDocs, query, updateDoc, where } from "firebase/firestore";
import { useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Brand } from '../constants/brand';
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

const INK = '#1F1A3D';
const MUTED = '#5B5678';
const LINE = '#E9E5F5';

// Text field with a leading icon; the border turns violet while typing.
function IconField({ icon, label, ...props }) {
    const [focused, setFocused] = useState(false);
    return (
        <View style={styles.fieldWrap}>
            <Text style={styles.label}>{label}</Text>
            <View style={[styles.inputRow, focused && styles.inputRowFocused]}>
                <Ionicons name={icon} size={18} color={focused ? Brand.primary : '#8A86A0'} />
                <TextInput
                    style={styles.input}
                    placeholderTextColor={Brand.placeholder}
                    selectionColor={Brand.primary}
                    onFocus={() => setFocused(true)}
                    onBlur={() => setFocused(false)}
                    {...props}
                />
            </View>
        </View>
    );
}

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
        <SafeAreaView style={styles.container} edges={['top', 'bottom', 'left', 'right']}>
            {/* No header bar: compact top row instead. */}
            <Stack.Screen options={{ headerShown: false }} />
            {Platform.OS !== 'web' && <LinearGradient colors={['#ECE6FF', '#F6E8F3', '#F1E8FA', '#E3ECFF']} locations={[0, 0.35, 0.65, 1]} style={StyleSheet.absoluteFill} pointerEvents="none" />}

            <View style={styles.topRow}>
                <TouchableOpacity style={styles.backRound} onPress={() => router.back()} hitSlop={8} accessibilityLabel="Back">
                    <Ionicons name="arrow-back" size={20} color={INK} />
                </TouchableOpacity>
                <View style={{ flex: 1 }}>
                    <Text style={styles.title} numberOfLines={1}>Phone Number</Text>
                    <Text style={styles.subtitle} numberOfLines={1}>Link a new mobile number to your account</Text>
                </View>
            </View>

            <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
                <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
                    {/* Current number */}
                    <View style={[styles.card, styles.currentRow]}>
                        <View style={styles.phoneIcon}>
                            <Ionicons name="call" size={17} color={Brand.primary} />
                        </View>
                        <View style={{ flex: 1 }}>
                            <Text style={styles.currentLabel}>Current number</Text>
                            <Text style={styles.phoneNumber}>{user?.phoneNumber || 'Not set'}</Text>
                        </View>
                    </View>

                    {/* New number + password */}
                    <View style={[styles.card, { marginTop: 12 }]}>
                        <IconField
                            icon="phone-portrait-outline"
                            label="New phone number"
                            placeholder="98765 43210"
                            keyboardType="phone-pad"
                            maxLength={16}
                            value={newPhoneNumber}
                            onChangeText={setNewPhoneNumber}
                        />
                        <IconField
                            icon="lock-closed-outline"
                            label="Account password"
                            placeholder="Enter your password to confirm"
                            secureTextEntry
                            autoCapitalize="none"
                            value={password}
                            onChangeText={setPassword}
                        />
                        <View style={styles.infoRow}>
                            <Ionicons name="shield-checkmark-outline" size={15} color={Brand.primary} />
                            <Text style={styles.info}>Your password confirms it&apos;s really you.</Text>
                        </View>
                    </View>
                </ScrollView>

                {/* Fixed button */}
                <View style={styles.footer}>
                    <TouchableOpacity style={[styles.actionButton, loading && { opacity: 0.7 }]} onPress={handleUpdate} disabled={loading} activeOpacity={0.85}>
                        <LinearGradient colors={['#7B5CFA', '#5B3FD9']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.actionInner}>
                            {loading ? <ActivityIndicator color={Brand.onPrimary} /> : (
                                <>
                                    <Ionicons name="checkmark-circle" size={19} color="#fff" />
                                    <Text style={styles.actionButtonText}>Update Number</Text>
                                </>
                            )}
                        </LinearGradient>
                    </TouchableOpacity>
                </View>
            </KeyboardAvoidingView>
        </SafeAreaView>
    );
};

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: Platform.OS === 'web' ? Brand.canvas : '#F1ECFB' },
    topRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 20, paddingTop: 10, paddingBottom: 6 },
    backRound: {
        width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center',
        backgroundColor: 'rgba(255,255,255,0.85)', borderWidth: 1, borderColor: '#E6E1F7',
    },
    title: { fontSize: 22, fontWeight: '800', color: INK, letterSpacing: -0.5 },
    subtitle: { fontSize: 13, color: MUTED, marginTop: 1 },
    scroll: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 16 },
    card: { backgroundColor: '#FFFFFF', borderRadius: 22, padding: 14, borderWidth: 1, borderColor: LINE },
    currentRow: { flexDirection: 'row', alignItems: 'center' },
    phoneIcon: { width: 40, height: 40, borderRadius: 13, backgroundColor: '#EFEBFF', alignItems: 'center', justifyContent: 'center', marginRight: 12 },
    currentLabel: { fontSize: 12, color: MUTED },
    phoneNumber: { fontSize: 16.5, fontWeight: '700', color: INK, marginTop: 1 },
    fieldWrap: { marginBottom: 12 },
    label: { fontSize: 12.5, fontWeight: '700', color: MUTED, marginBottom: 6, marginLeft: 2 },
    inputRow: {
        flexDirection: 'row', alignItems: 'center', gap: 10, height: 48, paddingHorizontal: 14,
        borderRadius: 14, backgroundColor: '#F8F6FE', borderWidth: 1.5, borderColor: '#E6E1F7',
    },
    inputRowFocused: { borderColor: Brand.primary, backgroundColor: '#FFFFFF' },
    input: { flex: 1, fontSize: 15, color: INK, paddingVertical: 0 },
    infoRow: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: 'rgba(124,108,230,0.08)', paddingHorizontal: 12, paddingVertical: 10, borderRadius: 14 },
    info: { flex: 1, fontSize: 12.5, color: MUTED, lineHeight: 17 },
    footer: { paddingHorizontal: 20, paddingTop: 10, paddingBottom: 12, backgroundColor: Platform.OS === 'web' ? Brand.canvas : 'rgba(255,255,255,0.9)', borderTopWidth: 1, borderTopColor: LINE },
    actionButton: { borderRadius: 18, shadowColor: '#5B3FD9', shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.3, shadowRadius: 14, elevation: 6 },
    actionInner: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 15, borderRadius: 18 },
    actionButtonText: { color: Brand.onPrimary, fontSize: 16.5, fontWeight: '800' },
});

export default UpdatePhoneNumberScreen;
