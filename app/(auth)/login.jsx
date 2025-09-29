import { Ionicons } from '@expo/vector-icons';
import { Link, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, StatusBar, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
// --- Import Firebase services ---
import { signInWithEmailAndPassword } from 'firebase/auth';
import { auth } from '../../firebaseConfig';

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

// The animated background component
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


export default function LoginScreen() {
  const router = useRouter();

  // --- State for user inputs and loading indicator ---
  const [instituteId, setInstituteId] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);

  // --- Handle Login Logic ---
  const handleLogin = async () => {
    // 1. Basic validation
    if (!instituteId || !password) {
      Alert.alert("Error", "Please fill in all fields.");
      return;
    }

    setLoading(true);

    try {
      // 2. Sign in with Firebase Auth
      const email = `${instituteId.trim()}@techfest.app`;
      await signInWithEmailAndPassword(auth, email, password);

      // 3. Navigate to the main app on success
      router.replace('/(tabs)');

    } catch (error) {
      // 4. Handle errors with a user-friendly message
      console.error("Login error:", error);
      Alert.alert("Login Failed", "Invalid credentials. Please check your Institute ID and password and try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" />
      <AnimatedBackground />

      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        style={styles.contentContainer}
      >
        <View style={styles.formContainer}>
          <Text style={styles.title}>Welcome Back!</Text>
          <Text style={styles.subtitle}>Sign in to continue to HeckFest</Text>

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
          
          <TouchableOpacity style={styles.loginButton} onPress={handleLogin} disabled={loading}>
            {loading ? (
              <ActivityIndicator size="small" color="#5a33a3" />
            ) : (
              <Text style={styles.loginButtonText}>Login</Text>
            )}
          </TouchableOpacity>

          <View style={styles.signupTextContainer}>
            <Text style={styles.signupText}>Don&#39;t have an account? </Text>
            <Link href="/signup" asChild>
              <TouchableOpacity>
                <Text style={styles.signupLink}>Sign Up</Text>
              </TouchableOpacity>
            </Link>
          </View>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#1c0f3a', // Dark purple background
  },
  backgroundContainer: {
    ...StyleSheet.absoluteFillObject,
    overflow: 'hidden',
  },
  shape: {
    position: 'absolute',
    borderRadius: 1000, // Large value to ensure circles
    opacity: 0.3,
  },
  contentContainer: {
    flex: 1,
    justifyContent: 'center',
    padding: 24,
  },
  formContainer: {
    backgroundColor: 'rgba(255, 255, 255, 0.1)', // Glassmorphism effect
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
  loginButton: {
    backgroundColor: '#fff',
    borderRadius: 12,
    paddingVertical: 16,
    alignItems: 'center',
    marginTop: 16,
  },
  loginButtonText: {
    color: '#5a33a3',
    fontSize: 18,
    fontWeight: 'bold',
  },
  signupTextContainer: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 24,
  },
  signupText: {
    color: '#ccc',
    fontSize: 14,
    width: 170,
  },
  signupLink: {
    color: 'white',
    fontSize: 14,
    fontWeight: 'bold',
  },
});

