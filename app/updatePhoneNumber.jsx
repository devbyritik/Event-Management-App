// import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { doc, updateDoc } from "firebase/firestore";
import { useState, } from 'react';
import { ActivityIndicator, Alert, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '../context/Authcontext';
import { db, } from '../firebaseConfig';
// DEV-ONLY MOCK: Real Firebase imports are commented out for now.
// import { PhoneAuthProvider, signInWithCredential } from 'firebase/auth';
// import { FirebaseRecaptchaVerifierModal } from 'expo-firebase-recaptcha';

const UpdatePhoneNumberScreen = () => {
    const { user, refreshUserData } = useAuth();
    const router = useRouter();
    // DEV-ONLY MOCK: recaptchaVerifier is not needed for the mock flow.
    // const recaptchaVerifier = useRef(null);

    const [newPhoneNumber, setNewPhoneNumber] = useState('');
    // DEV-ONLY MOCK: We will use a hardcoded OTP instead of a real verificationId.
    // const [verificationId, setVerificationId] = useState(null);
    const [otpSent, setOtpSent] = useState(false);
    const [otp, setOtp] = useState('');
    const [loading, setLoading] = useState(false);
    
    // --- DEVELOPMENT-ONLY MOCK OTP FLOW ---
    const MOCK_OTP = "123456"; // Our fake OTP

    // Step 1: "Send" the mock OTP
    const sendOtp = async () => {
        if (!user?.phoneNumber) {
            Alert.alert("Error", "No existing phone number found.");
            return;
        }
        setLoading(true);
        // Simulate a network delay
        setTimeout(() => {
            setOtpSent(true);
            setLoading(false);
            Alert.alert(
                "DEV-ONLY: OTP Sent", 
                `Your verification code is: ${MOCK_OTP}`
            );
        }, 1000);
    };

    // Step 2: "Verify" the mock OTP and update the number
    const verifyAndUpdate = async () => {
        if (!newPhoneNumber.trim().startsWith('+')) {
            Alert.alert("Error", "Please enter the new phone number in the format +91XXXXXXXXXX.");
            return;
        }
        if (otp.trim() !== MOCK_OTP) {
            Alert.alert("Error", "The OTP is incorrect. Please use the one from the alert.");
            return;
        }

        setLoading(true);
        try {
            // Since the OTP is correct, we skip Firebase Auth and go straight to the database update.
            const userDocRef = doc(db, 'users', user.uid);
            await updateDoc(userDocRef, {
                phoneNumber: newPhoneNumber.trim(),
            });

            await refreshUserData();
            Alert.alert("Success", "Your phone number has been updated successfully.");
            router.back();

        } catch (error) {
            console.error("Update Error:", error);
            Alert.alert("Update Failed", `Could not update the database. ${error.message}`);
        } finally {
            setLoading(false);
        }
    };

    return (
        <SafeAreaView style={styles.container}>
            {/* DEV-ONLY MOCK: The reCAPTCHA modal is not needed for this flow.
            <FirebaseRecaptchaVerifierModal
                ref={recaptchaVerifier}
                firebaseConfig={auth.config}
                attemptInvisibleVerification={true}
            />
            */}

            <Text style={styles.title}>Update Phone Number</Text>

            {!otpSent ? (
                // --- View for sending OTP ---
                <View>
                    <Text style={styles.label}>Current Number</Text>
                    <Text style={styles.phoneNumber}>{user?.phoneNumber}</Text>
                    <Text style={styles.info}>We will send a verification code to your current number to confirm this change.</Text>
                    <TouchableOpacity style={styles.actionButton} onPress={sendOtp} disabled={loading}>
                        {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.actionButtonText}>Send OTP</Text>}
                    </TouchableOpacity>
                </View>
            ) : (
                // --- View for verifying and updating ---
                <View>
                    <Text style={styles.label}>New Phone Number</Text>
                    <TextInput
                        style={styles.input}
                        placeholder="+91 98765 43210"
                        keyboardType="phone-pad"
                        value={newPhoneNumber}
                        onChangeText={setNewPhoneNumber}
                    />
                    <Text style={styles.label}>Verification Code</Text>
                    <TextInput
                        style={styles.input}
                        placeholder="Enter 6-digit OTP from the alert"
                        keyboardType="number-pad"
                        maxLength={6}
                        value={otp}
                        onChangeText={setOtp}
                    />
                    <TouchableOpacity style={styles.actionButton} onPress={verifyAndUpdate} disabled={loading}>
                        {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.actionButtonText}>Verify & Update</Text>}
                    </TouchableOpacity>
                </View>
            )}
        </SafeAreaView>
    );
};

// --- STYLES MODIFIED HERE ---
const styles = StyleSheet.create({
    container: { 
        flex: 1, 
        backgroundColor: '#f8f9fa', // <-- Corrected the typo here
        padding: 20 
    },
    title: { 
        fontSize: 28, 
        fontWeight: 'bold', 
        color: '#5a33a3', 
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
        backgroundColor: '#5a33a3', 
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

