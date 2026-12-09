import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Alert,ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
// --- Import Firebase services and auth hook ---
import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { useAuth } from '../context/Authcontext';
import { db } from '../firebaseConfig';

const CreateTeamScreen = () => {
  const { user } = useAuth(); // Get the currently logged-in user
  const router = useRouter();

  const [teamName, setTeamName] = useState('');
  const [members, setMembers] = useState([{ name: '', contact: '' }]);
  const [loading, setLoading] = useState(false);

  // --- Function to add a new member input field ---
  const addMember = () => {
    setMembers([...members, { name: '', contact: '' }]);
  };

  // --- Function to remove a member input field ---
  const removeMember = (index) => {
    const newMembers = [...members];
    newMembers.splice(index, 1);
    setMembers(newMembers);
  };

  // --- Function to update a member's details ---
  const handleMemberChange = (text, index, field) => {
    const newMembers = [...members];
    newMembers[index][field] = text;
    setMembers(newMembers);
  };

  // --- Function to save the team to Firebase ---
  const handleSaveTeam = async () => {
    if (!teamName.trim()) {
      Alert.alert("Error", "Please enter a team name.");
      return;
    }
    if (members.some(m => !m.name.trim() || !m.contact.trim())) {
      Alert.alert("Error", "Please fill in all details for every member.");
      return;
    }
    if (!user) {
      Alert.alert("Error", "You must be logged in to create a team.");
      return;
    }

    setLoading(true);
    try {
      // Add a new document with a generated ID to the "teams" collection.
      await addDoc(collection(db, "teams"), {
        teamName: teamName.trim(),
        members: members,
        leaderId: user.uid, // Link the team to the user who created it
        leaderName: user.fullName,
        createdAt: serverTimestamp(),
      });

      Alert.alert("Success", "Your team has been created successfully!");
      router.back(); // Go back to the previous screen

    } catch (error) {
      console.error("Error creating team: ", error);
      Alert.alert("Error", "Could not create team. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.scrollContainer}>
        {/* <Text style={styles.title}>Create a New Team</Text> */}
        <Text style={styles.subtitle}>Assemble your squad for the next big event!</Text>
        
        <View style={styles.inputContainer}>
            <TextInput
            style={styles.input}
            placeholder="Enter Team Name"
            value={teamName}
            onChangeText={setTeamName}
            required
            />
        </View>

        <Text style={styles.membersHeader}>Team Members</Text>

        {members.map((member, index) => (
          <View key={index} style={styles.memberContainer}>
            <View style={styles.memberInputRow}>
              <Ionicons name="person-outline" size={20} color="gray" style={styles.icon} />
              <TextInput
                style={styles.memberInput}
                placeholder={`Member ${index + 1} Name`}
                value={member.name}
                onChangeText={(text) => handleMemberChange(text, index, 'name')}
              />
            </View>
            <View style={styles.memberInputRow}>
                <Ionicons name="call-outline" size={20} color="gray" style={styles.icon} />
                <TextInput
                    style={styles.memberInput}
                    placeholder={`Member ${index + 1} Contact`}
                    value={member.contact}
                    onChangeText={(text) => handleMemberChange(text, index, 'contact')}
                    keyboardType="phone-pad"
                />
            </View>
            {members.length > 1 && (
              <TouchableOpacity onPress={() => removeMember(index)} style={styles.removeButton}>
                <Ionicons name="trash-outline" size={20} color="#e91e63" />
              </TouchableOpacity>
            )}
          </View>
        ))}

        <TouchableOpacity onPress={addMember} style={styles.addButton}>
            <Ionicons name="add-circle-outline" size={22} color="#18181B" />
            <Text style={styles.addButtonText}>Add Another Member</Text>
        </TouchableOpacity>

      </ScrollView>

       <TouchableOpacity style={styles.saveButton} onPress={handleSaveTeam} disabled={loading}>
          {loading ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={styles.saveButtonText}>Save Team</Text>
          )}
        </TouchableOpacity>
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
    title: {
        fontSize: 28,
        fontWeight: 'bold',
        color: '#18181B',
        textAlign: 'center',
    },
    subtitle: {
        fontSize: 16,
        color: 'gray',
        textAlign: 'center',
        marginBottom: 30,
    },
    inputContainer: {
        marginBottom: 20,
    },
    input: {
        backgroundColor: 'white',
        padding: 15,
        borderRadius: 10,
        fontSize: 16,
        borderWidth: 1,
        borderColor: '#ddd',
    },
    membersHeader: {
        fontSize: 20,
        fontWeight: 'bold',
        color: '#18181B',
        marginBottom: 10,
    },
    memberContainer: {
        backgroundColor: 'white',
        borderRadius: 10,
        padding: 15,
        marginBottom: 15,
        borderWidth: 1,
        borderColor: '#ddd',
        position: 'relative',
    },
    memberInputRow: {
        flexDirection: 'row',
        alignItems: 'center',
        borderBottomWidth: 1,
        borderBottomColor: '#eee',
        paddingVertical: 5,
        marginBottom: 10,
    },
    icon: {
        marginRight: 10,
    },
    memberInput: {
        flex: 1,
        fontSize: 16,
        height: 40,
    },
    removeButton: {
        position: 'absolute',
        top: 10,
        right: 10,
        padding: 5,
    },
    addButton: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: '#e8e6ff',
        paddingVertical: 12,
        borderRadius: 10,
        marginTop: 10,
    },
    addButtonText: {
        marginLeft: 8,
        color: '#18181B',
        fontWeight: 'bold',
        fontSize: 16,
    },
    saveButton: {
        backgroundColor: '#18181B',
        padding: 18,
        margin: 20,
        borderRadius: 12,
        alignItems: 'center',
    },
    saveButtonText: {
        color: 'white',
        fontSize: 18,
        fontWeight: 'bold',
    },
});

export default CreateTeamScreen;
