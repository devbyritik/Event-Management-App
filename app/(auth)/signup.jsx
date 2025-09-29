import { Ionicons } from '@expo/vector-icons';
import { Link, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform,  StatusBar, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
// --- Import Firebase services ---
import { createUserWithEmailAndPassword } from 'firebase/auth';
import { auth, db } from '../../firebaseConfig';
// Import additional Firestore functions for querying
import { collection, doc, getDocs, query, setDoc, where } from "firebase/firestore";

// --- SECRET ADMIN CODE ---
const SECRET_ADMIN_CODE = "TECHFEST_ADMIN_2025";
// A single animated shape component
const AnimatedShape = ({ size, color, style }) => {
  const rotation = useSharedValue(0);

  useEffect(() => {
    rotation.value = withRepeat(
      withTiming(360, { duration: 20000, easing: Easing.linear }),
      -1,
      false
    );
  }, [rotation]);

  const animatedStyle = useAnimatedStyle(() => {
    return {
      transform: [{ rotate: `${rotation.value}deg` }],
    };
  });

  return <Animated.View style={[styles.shape, { width: size, height: size, backgroundColor: color }, style, animatedStyle]} />;
};

// The animated background component (re-used from login)
const AnimatedBackground = () => {
  return (
    <View style={styles.backgroundContainer}>
      <AnimatedShape size={200} color="#5a33a3" style={{ top: '5%', left: '-10%' }} />
      <AnimatedShape size={100} color="rgba(255, 255, 255, 0.2)" style={{ top: '20%', left: '70%' }} />
      <AnimatedShape size={150} color="#5a33a3" style={{ top: '60%', left: '80%' }} />
      <AnimatedShape size={80} color="rgba(255, 255, 255, 0.2)" style={{ top: '80%', left: '10%' }} />
      <AnimatedShape size={250} color="rgba(255, 255, 255, 0.1)" style={{ top: '40%', left: '-20%' }} />
    </View>
  );
};

export default function SignUpScreen() {
  const router = useRouter();

  // --- State for user inputs and loading indicator ---
  const [fullName, setFullName] = useState('');
  const [instituteId, setInstituteId] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [adminCode, setAdminCode] = useState('');

  // --- Handle Sign Up Logic ---
  // const handleSignUp = async () => {
  //   // Basic validation
  //   if (!fullName || !instituteId || !phoneNumber || !password || !confirmPassword) {
  //     Alert.alert("Error", "Please fill in all fields.");
  //     return;
  //   }
  //   if (password !== confirmPassword) {
  //     Alert.alert("Error", "Passwords do not match.");
  //     return;
  //   }

  //   setLoading(true);

  //   try {
  //     // --- NEW: Check if instituteId already exists ---
  //     const usersRef = collection(db, "users");
  //     const q = query(usersRef, where("instituteId", "==", instituteId.trim()));
  //     const querySnapshot = await getDocs(q);

  //     if (!querySnapshot.empty) {
  //       // If the query returns any documents, an account exists.
  //       Alert.alert(
  //         "Account Exists",
  //         "An account with this Institute ID already exists. Please log in.",
  //         [{ text: "OK" }]
  //       );
  //       return; // Stop the function here
  //     }
      
  //     // If no account exists, proceed with creating the new user
  //     const email = `${instituteId.trim()}@techfest.app`;
  //     const userCredential = await createUserWithEmailAndPassword(auth, email, password);
  //     const user = userCredential.user;
  //     let userRole = 'user'; // By default, har koi 'user' hai
  //           if (adminCode.trim() === SECRET_ADMIN_CODE) {
  //               userRole = 'admin'; // Agar code sahi hai, to 'admin' bana do
  //           }

  //     // Save user's additional details to Firestore
  //     await setDoc(doc(db, "users", user.uid), {
  //       uid: user.uid,
  //       fullName: fullName,
  //       instituteId: instituteId.trim(),
  //       email: email,
  //       phoneNumber: phoneNumber, 
  //       role: userRole, // Save the role (user/admin)
  //     });
      
  //     Alert.alert(
  //       "Account Created!",
  //       "You have successfully registered. Please log in to continue.",
  //       [
  //         { 
  //           text: "OK", 
  //           onPress: () => router.replace('/login') 
  //         }
  //       ]
  //     );

  //   } catch (error) {
  //     // Handle other potential errors, like weak password
  //     console.error("Sign up error:", error);
  //     Alert.alert("Sign Up Failed", error.message);
  //   } finally {
  //     setLoading(false);
  //   }
  // };
  // (auth)/signup.jsx

// ... baaki ke imports aur component ka code ...

  // --- Handle Sign Up Logic ---
  const handleSignUp = async () => {
    // Basic validation
    if (!fullName || !instituteId || !phoneNumber || !password || !confirmPassword) {
      Alert.alert("Error", "Please fill in all fields.");
      return;
    }
    if (password !== confirmPassword) {
      Alert.alert("Error", "Passwords do not match.");
      return;
    }

    setLoading(true);

    try {
      // --- YEH CODE BLOCK HUMNE HATA DIYA HAI ---
      // const usersRef = collection(db, "users");
      // const q = query(usersRef, where("instituteId", "==", instituteId.trim()));
      // const querySnapshot = await getDocs(q);
      // if (!querySnapshot.empty) { ... }
      // -------------------------------------------
      
      const email = `${instituteId.trim()}@techfest.app`;
      const userCredential = await createUserWithEmailAndPassword(auth, email, password);
      const user = userCredential.user;

      let userRole = 'user';
      if (adminCode.trim() === SECRET_ADMIN_CODE) {
          userRole = 'admin';
      }

      // Save user's additional details to Firestore
      await setDoc(doc(db, "users", user.uid), {
        uid: user.uid,
        fullName: fullName.trim(),
        instituteId: instituteId.trim(),
        email: email,
        phoneNumber: phoneNumber, 
        role: userRole,
      });
      
      Alert.alert(
        "Account Created!",
        "You have successfully registered. Please log in to continue.",
        [{ text: "OK", onPress: () => router.replace('/login') }]
      );

    } catch (error) {
      // --- CATCH BLOCK KO UPDATE KIYA GAYA HAI ---
      // Ab hum specific error check karenge
      if (error.code === 'auth/email-already-in-use') {
        Alert.alert(
          "Account Exists",
          "An account with this Institute ID already exists. Please log in."
        );
      } else {
        // Baaki errors ke liye general message
        console.error("Sign up error:", error);
        Alert.alert("Sign Up Failed", error.message);
      }
    } finally {
      setLoading(false);
    }
  };

// ... baaki ka component code (return statement, styles, etc.)

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" />
      <AnimatedBackground />

      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        style={styles.contentContainer}
      >
        <View style={styles.formContainer}>
          <Text style={styles.title}>Create Account</Text>
          <Text style={styles.subtitle}>Get started with the HeckFest app</Text>

          <View style={styles.inputContainer}>
            <Ionicons name="person-outline" size={24} color="gray" style={styles.inputIcon} />
            <TextInput 
              style={styles.input} 
              placeholder="Full Name" 
              placeholderTextColor="#888" 
              value={fullName}
              onChangeText={setFullName}
            />
          </View>

          <View style={styles.inputContainer}>
            <Ionicons name="person-circle-outline" size={24} color="gray" style={styles.inputIcon} />
            <TextInput 
              style={styles.input} 
              placeholder="Institute ID" 
              placeholderTextColor="#888" 
              autoCapitalize="none"
              value={instituteId}
              onChangeText={setInstituteId}
            />
          </View>
          
          <View style={styles.inputContainer}>
            <Ionicons name="call-outline" size={22} color="gray" style={styles.inputIcon} />
            <TextInput 
              style={styles.input} 
              placeholder="Phone Number" 
              placeholderTextColor="#888" 
              keyboardType="phone-pad"
              value={phoneNumber}
              onChangeText={setPhoneNumber}
            />
          </View>

          <View style={styles.inputContainer}>
            <Ionicons name="lock-closed-outline" size={24} color="gray" style={styles.inputIcon} />
            <TextInput 
              style={styles.input} 
              placeholder="Password" 
              placeholderTextColor="#888" 
              secureTextEntry 
              value={password}
              onChangeText={setPassword}
            />
          </View>
          
           <View style={styles.inputContainer}>
            <Ionicons name="lock-closed-outline" size={24} color="gray" style={styles.inputIcon} />
            <TextInput 
              style={styles.input} 
              placeholder="Confirm Password" 
              placeholderTextColor="#888" 
              secureTextEntry 
              value={confirmPassword}
              onChangeText={setConfirmPassword}
            />
          </View>
          <View style={styles.inputContainer}>
                            <Ionicons name="shield-checkmark-outline" size={24} color="gray" style={styles.inputIcon} />
                            <TextInput
                                style={styles.input}
                                placeholder="Admin Code (Optional)"
                                placeholderTextColor="#888"
                                secureTextEntry
                                value={adminCode}
                                onChangeText={setAdminCode}
                            />
                        </View>

          <TouchableOpacity style={styles.signupButton} onPress={handleSignUp} disabled={loading}>
            {loading ? (
              <ActivityIndicator size="small" color="#5a33a3" />
            ) : (
              <Text style={styles.signupButtonText}>Sign Up</Text>
            )}
          </TouchableOpacity>

          <View style={styles.loginTextContainer}>
            <Text style={styles.loginText}>Already have an account? </Text>
            <Link href="/login" asChild>
              <TouchableOpacity>
                <Text style={styles.loginLink}>Login</Text>
              </TouchableOpacity>
            </Link>
          </View>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

// NOTE: Most styles are identical to LoginScreen for consistency
const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#1c0f3a',
  },
  backgroundContainer: {
    ...StyleSheet.absoluteFillObject,
    overflow: 'hidden',
  },
  shape: {
    position: 'absolute',
    borderRadius: 1000,
    opacity: 0.3,
  },
  contentContainer: {
    flex: 1,
    justifyContent: 'center',
    padding: 24,
  },
  formContainer: {
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    borderRadius: 20,
    padding: 24,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.2)',
  },
  title: {
    fontSize: 32,
    fontWeight: 'bold',
    color: 'white',
    textAlign: 'center',
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 16,
    color: '#ccc',
    textAlign: 'center',
    marginBottom: 32,
  },
  inputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.2)',
    borderRadius: 12,
    marginBottom: 16,
    paddingHorizontal: 12,
  },
  inputIcon: {
    marginRight: 8,
  },
  input: {
    flex: 1,
    height: 50,
    color: 'white',
    fontSize: 16,
  },
  signupButton: {
    backgroundColor: '#fff',
    borderRadius: 12,
    paddingVertical: 16,
    alignItems: 'center',
    marginTop: 16,
  },
  signupButtonText: {
    color: '#5a33a3',
    fontSize: 18,
    fontWeight: 'bold',
  },
  loginTextContainer: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 24,
  },
  loginText: {
    color: '#ccc',
    fontSize: 14,
     width: 190,
  },
  loginLink: {
    color: 'white',
    fontSize: 14,
    fontWeight: 'bold',
  },
});

