import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  ActivityIndicator,
  Alert,
  Image,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  Linking,
} from "react-native";

// --- Import the custom hook and Firebase services ---
import { signOut } from "firebase/auth";
import { collection, onSnapshot, query, where } from "firebase/firestore";
import { useAuth } from "../../context/Authcontext";
import { auth, db } from "../../firebaseConfig";

const ProfileScreen = () => {
  const { user, loading } = useAuth();
  const router = useRouter();

  const [teamCount, setTeamCount] = useState(0);
  // --- 1. State to hold the count of user's certificates ---
  const [certificateCount, setCertificateCount] = useState(0);
  const [eventsJoinedCount, setEventsJoinedCount] = useState(0);

  // --- Effect to fetch the number of teams in real-time ---
  useEffect(() => {
    if (!user) return;

    const teamsQuery = query(collection(db, "teams"), where("leaderId", "==", user.uid));
    
    const unsubscribeTeams = onSnapshot(teamsQuery, (snapshot) => {
      setTeamCount(snapshot.size);
    });

    // --- 2. Effect to fetch the number of certificates in real-time ---
    // Assuming certificates are stored in a "certificates" collection
    // and each document has a "userId" field.
    const certsQuery = query(collection(db, "certificates"), where("userId", "==", user.uid));

    const unsubscribeCerts = onSnapshot(certsQuery, (snapshot) => {
        setCertificateCount(snapshot.size);
    });
     const regsQuery = query(collection(db, "registrations"), where("userId", "==", user.uid));
    const unsubscribeRegs = onSnapshot(regsQuery, (snapshot) => {
        setEventsJoinedCount(snapshot.size); // snapshot.size se total count mil jaayega
    });

    // Clean up both listeners when the component unmounts
    return () => {
        unsubscribeTeams();
        unsubscribeCerts();
        unsubscribeRegs(); 
    };
  }, [user]);


  const handleLogout = async () => {
    try {
      await signOut(auth);
      router.replace("/(auth)/login");
    } catch (error) {
      console.error("Logout Error:", error);
      Alert.alert(
        "Logout Failed",
        "An error occurred while logging out. Please try again."
      );
    }
  };
   const handleHelpPress = async () => {
        const email = 'support@heckfest.app'; // Aapki support email
        const subject = 'HeckFest App Support Request';
        const url = `mailto:${email}?subject=${subject}`;

        // Check if the user has an email app
        const canOpen = await Linking.canOpenURL(url);

        if (canOpen) {
            await Linking.openURL(url);
        } else {
            Alert.alert(
                "Cannot Open Email",
                "Please send an email to support@heckfest.app for assistance."
            );
        }
    };

  if (loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color="#18181B" />
      </View>
    );
  }

  if (!user) {
    return (
      <View style={styles.centered}>
        <Text>No user profile found. Please log in.</Text>
        <TouchableOpacity
          onPress={() => router.replace("/(auth)/login")}
          style={styles.loginButton}
        >
          <Text style={styles.loginButtonText}>Go to Login</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView showsVerticalScrollIndicator={false}>
        <View style={styles.profileHeader}>
          <Image
            source={{
              uri: `https://ui-avatars.com/api/?name=${user.fullName.replace(
                " ",
                "+"
              )}&background=5a33a3&color=fff&size=128`,
            }}
            style={styles.avatar}
          />
          <Text style={styles.userName}>{user.fullName}</Text>
          <Text style={styles.userId}>{user.instituteId}</Text>
        </View>

        <View style={styles.statsContainer}>
          <View style={styles.statBox}>
            <Text style={styles.statNumber}>
              {eventsJoinedCount}
            </Text>
            <Text style={styles.statLabel}>Events Joined</Text>
          </View>
          <View style={styles.statBox}>
            <Text style={styles.statNumber}>{teamCount}</Text>
            <Text style={styles.statLabel}>My Teams</Text>
          </View>
          <View style={styles.statBox}>
            {/* --- 3. Show dynamic certificate count --- */}
            <Text style={styles.statNumber}>{certificateCount}</Text>
            <Text style={styles.statLabel}>Certificates</Text>
          </View>
        </View>

        <View style={styles.menuContainer}>
          <TouchableOpacity style={styles.menuItem}>
            <Ionicons name="calendar-outline" size={24} color="#18181B" />
            <Text style={styles.menuItemText} onPress={() => router.push('/registeredEvents')}>My Registered Events</Text>
            <Ionicons name="chevron-forward-outline" size={22} color="gray" />
          </TouchableOpacity>

          <TouchableOpacity style={styles.menuItem} onPress={() => router.push('/myTeams')}>
            <Ionicons name="people-outline" size={24} color="#18181B" />
            <Text style={styles.menuItemText}>My Teams</Text>
            <Ionicons name="chevron-forward-outline" size={22} color="gray" />
          </TouchableOpacity>

          <TouchableOpacity style={styles.menuItem} onPress={() => router.push('/myCertificates')}>
            <Ionicons name="ribbon-outline" size={24} color="#18181B" />
            <Text style={styles.menuItemText}>My Certificates</Text>
            <Ionicons name="chevron-forward-outline" size={22} color="gray" />
          </TouchableOpacity>

          <TouchableOpacity style={styles.menuItem} onPress={() => router.push('/accountSettings')}
            >
            <Ionicons name="settings-outline" size={24} color="#18181B" />
            <Text style={styles.menuItemText}>Account Settings</Text>
            <Ionicons name="chevron-forward-outline" size={22} color="gray" />
          </TouchableOpacity>
           {user?.role === 'admin' && (
                        <TouchableOpacity style={styles.menuItem} onPress={() => router.push('/admin')}>
                            <Ionicons name="shield-checkmark-outline" size={24} color="#18181B" />
                            <Text style={styles.menuItemText}>Admin Panel</Text>
                            <Ionicons name="chevron-forward-outline" size={22} color="gray" />
                        </TouchableOpacity>
            )}
          <TouchableOpacity style={styles.menuItem} onPress={handleHelpPress}>
            <Ionicons name="help-circle-outline" size={24} color="#18181B" />
            <Text style={styles.menuItemText}>Help & Support</Text>
            <Ionicons name="chevron-forward-outline" size={22} color="gray" />
          </TouchableOpacity>
        </View>

        <TouchableOpacity style={styles.logoutButton} onPress={handleLogout}>
          <Ionicons name="log-out-outline" size={24} color="#fff" />
          <Text style={styles.logoutButtonText}>Logout</Text>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  centered: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "#f8f9fa",
    padding: 20,
  },
  loginButton: {
    marginTop: 20,
    backgroundColor: "#18181B",
    paddingVertical: 12,
    paddingHorizontal: 30,
    borderRadius: 10,
  },
  loginButtonText: {
    color: "white",
    fontSize: 16,
    fontWeight: "bold",
  },
  container: {
    flex: 1,
    backgroundColor: "#f8f9fa",
  },
  profileHeader: {
    alignItems: "center",
    paddingVertical: 30,
    backgroundColor: "white",
    borderBottomWidth: 1,
    borderBottomColor: "#eee",
  },
  avatar: {
    width: 100,
    height: 100,
    borderRadius: 50,
    marginBottom: 12,
  },
  userName: {
    fontSize: 22,
    fontWeight: "bold",
    color: "#333",
  },
  userId: {
    fontSize: 16,
    color: "gray",
    width:100,
  },
  statsContainer: {
    flexDirection: "row",
    justifyContent: "space-around",
    paddingVertical: 20,
    backgroundColor: "white",
    marginHorizontal: 16,
    borderRadius: 12,
    marginTop: -20,
    elevation: 4,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
  },
  statBox: {
    alignItems: "center",
    flex: 1,
  },
  statNumber: {
    fontSize: 20,
    fontWeight: "bold",
    color: "#18181B",
  },
  statLabel: {
    fontSize: 14,
    color: "gray",
    marginTop: 4,
    textAlign: "center",
    width:100
  },
  menuContainer: {
    marginTop: 20,
    marginHorizontal: 16,
    backgroundColor: "white",
    borderRadius: 12,
    overflow: "hidden",
    elevation: 2,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
  },
  menuItem: {
    flexDirection: "row",
    alignItems: "center",
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: "#f1f3f5",
  },
  menuItemText: {
    flex: 1,
    marginLeft: 16,
    fontSize: 16,
    color: "#343a40",
  },
  logoutButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    marginHorizontal: 16,
    marginTop: 30,
    marginBottom: 20,
    backgroundColor: "#18181B",
    paddingVertical: 14,
    borderRadius: 12,
  },
  logoutButtonText: {
    color: "#fff",
    marginLeft: 8,
    fontSize: 16,
    fontWeight: "bold",
  },
});

export default ProfileScreen;

