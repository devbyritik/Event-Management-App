import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
// --- Import Firebase services and auth hook ---
import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { Brand, Radius, Shadow } from '../constants/brand';
import { useAuth } from '../context/Authcontext';
import { db } from '../firebaseConfig';
import { appAlert } from '../lib/dialog';

// Indian mobile number: exactly 10 digits, starting with 6, 7, 8 or 9.
const MOBILE_RE = /^[6-9]\d{9}$/;
const contactError = (contact) => {
  if (!contact) return 'Enter a 10-digit mobile number';
  if (contact.length < 10) return `Enter all 10 digits (${contact.length}/10)`;
  if (!MOBILE_RE.test(contact)) return 'Mobile numbers start with 6, 7, 8 or 9';
  return null;
};

const CreateTeamScreen = () => {
  const { user } = useAuth(); // Get the currently logged-in user
  const router = useRouter();

  const [teamName, setTeamName] = useState('');
  const [members, setMembers] = useState([{ name: '', contact: '' }]);
  const [loading, setLoading] = useState(false);
  const [showErrors, setShowErrors] = useState(false); // highlight problems after the first Save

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
    // Contact: digits only. The field itself (maxLength) stops input at 10 characters.
    const value = field === 'contact' ? text.replace(/\D/g, '') : text;
    setMembers((prev) => prev.map((m, i) => (i === index ? { ...m, [field]: value } : m)));
  };

  // Problems per member: { name, contact } messages (null = fine).
  const memberErrors = members.map((m, i) => {
    let contact = contactError(m.contact);
    if (!contact && members.findIndex((x) => x.contact === m.contact) !== i) contact = 'This number is already used by another member';
    return { name: m.name.trim() ? null : 'Enter the member\'s name', contact };
  });

  // --- Function to save the team to Firebase ---
  const handleSaveTeam = async () => {
    if (!teamName.trim()) {
      appAlert("Error", "Please enter a team name.");
      return;
    }
    const firstBad = memberErrors.findIndex((e) => e.name || e.contact);
    if (firstBad !== -1) {
      setShowErrors(true);
      const e = memberErrors[firstBad];
      appAlert(
        e.contact && !e.name ? 'Check the mobile number' : 'Complete member details',
        `Member ${firstBad + 1}: ${e.name || e.contact}.`
      );
      return;
    }
    if (!user) {
      appAlert("Error", "You must be logged in to create a team.");
      return;
    }

    setLoading(true);
    try {
      // Add a new document with a generated ID to the "teams" collection.
      await addDoc(collection(db, "teams"), {
        teamName: teamName.trim(),
        members: members.map((m) => ({ name: m.name.trim(), contact: m.contact })),
        leaderId: user.uid, // Link the team to the user who created it
        leaderName: user.fullName,
        createdAt: serverTimestamp(),
      });

      appAlert("Success", "Your team has been created successfully!");
      router.back(); // Go back to the previous screen

    } catch (error) {
      console.error("Error creating team: ", error);
      appAlert("Error", "Could not create team. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.container} edges={['bottom', 'left', 'right']}>
      <ScrollView contentContainerStyle={styles.scrollContainer} keyboardShouldPersistTaps="handled">
        <View style={styles.introIcon}>
          <Ionicons name="people" size={28} color={Brand.primary} />
        </View>
        <Text style={styles.subtitle}>Assemble your squad for the next big event!</Text>
        
        <Text style={styles.label}>Team Name</Text>
        <View style={styles.inputContainer}>
            <TextInput
            style={styles.input}
            placeholder="Enter Team Name"
            placeholderTextColor={Brand.placeholder}
            selectionColor={Brand.primary}
            value={teamName}
            onChangeText={setTeamName}
            required
            />
        </View>

        <View style={styles.membersHeaderRow}>
          <Text style={styles.membersHeader}>Team Members</Text>
          <View style={styles.countPill}>
            <Text style={styles.countPillText}>{members.length}</Text>
          </View>
        </View>

        {members.map((member, index) => (
          <View key={index} style={styles.memberContainer}>
            <View style={styles.memberTitleRow}>
              <View style={styles.memberBadge}>
                <Text style={styles.memberBadgeText}>{index + 1}</Text>
              </View>
              <Text style={styles.memberTitle}>Member {index + 1}</Text>
            </View>
            <View style={[styles.memberInputRow, showErrors && memberErrors[index].name && styles.inputRowError]}>
              <Ionicons name="person-outline" size={18} color={Brand.textSubtle} style={styles.icon} />
              <TextInput
                style={styles.memberInput}
                placeholder={`Member ${index + 1} Name`}
                placeholderTextColor={Brand.placeholder}
                selectionColor={Brand.primary}
                value={member.name}
                onChangeText={(text) => handleMemberChange(text, index, 'name')}
              />
            </View>
            {showErrors && memberErrors[index].name ? <Text style={styles.fieldError}>{memberErrors[index].name}</Text> : null}
            <View style={[styles.memberInputRow, { marginBottom: 0 }, showErrors && memberErrors[index].contact && styles.inputRowError]}>
                <Ionicons name="call-outline" size={18} color={Brand.textSubtle} style={styles.icon} />
                <Text style={styles.prefix}>+91</Text>
                <TextInput
                    style={styles.memberInput}
                    placeholder="10-digit mobile number"
                    placeholderTextColor={Brand.placeholder}
                    selectionColor={Brand.primary}
                    value={member.contact}
                    onChangeText={(text) => handleMemberChange(text, index, 'contact')}
                    keyboardType="number-pad"
                    inputMode="numeric"
                    maxLength={10}
                    textContentType="telephoneNumber"
                    autoComplete="tel"
                />
                <Text style={[styles.counter, member.contact.length === 10 && { color: Brand.success }]}>{member.contact.length}/10</Text>
            </View>
            {showErrors && memberErrors[index].contact ? <Text style={[styles.fieldError, { marginTop: 6, marginBottom: 0 }]}>{memberErrors[index].contact}</Text> : null}
            {members.length > 1 && (
              <TouchableOpacity onPress={() => removeMember(index)} style={styles.removeButton}>
                <Ionicons name="trash-outline" size={18} color={Brand.error} />
              </TouchableOpacity>
            )}
          </View>
        ))}

        <TouchableOpacity onPress={addMember} style={styles.addButton}>
            <Ionicons name="add-circle-outline" size={22} color={Brand.primary} />
            <Text style={styles.addButtonText}>Add Another Member</Text>
        </TouchableOpacity>

      </ScrollView>

      <View style={styles.footer}>
       <TouchableOpacity style={styles.saveButton} onPress={handleSaveTeam} disabled={loading} activeOpacity={0.85}>
          {loading ? (
            <ActivityIndicator color={Brand.onPrimary} />
          ) : (
            <Text style={styles.saveButtonText}>Save Team</Text>
          )}
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: Brand.canvas,
    },
    scrollContainer: {
        padding: 20,
    },
    introIcon: {
        alignSelf: 'center',
        width: 60,
        height: 60,
        borderRadius: 30,
        backgroundColor: Brand.primarySoft,
        alignItems: 'center',
        justifyContent: 'center',
        marginBottom: 12,
    },
    subtitle: {
        fontSize: 15,
        color: Brand.textMuted,
        textAlign: 'center',
        marginBottom: 26,
    },
    label: {
        fontSize: 13,
        fontWeight: '600',
        color: Brand.text,
        marginBottom: 8,
    },
    inputContainer: {
        marginBottom: 24,
    },
    input: {
        backgroundColor: Brand.surface,
        paddingHorizontal: 14,
        paddingVertical: 13,
        borderRadius: Radius.md,
        fontSize: 15.5,
        color: Brand.text,
        borderWidth: 1.5,
        borderColor: Brand.inputBorder,
    },
    membersHeaderRow: {
        flexDirection: 'row',
        alignItems: 'center',
        marginBottom: 12,
    },
    membersHeader: {
        fontSize: 18,
        fontWeight: '800',
        color: Brand.text,
        letterSpacing: -0.2,
    },
    countPill: {
        marginLeft: 8,
        backgroundColor: Brand.primarySoft,
        paddingHorizontal: 9,
        paddingVertical: 2,
        borderRadius: Radius.pill,
    },
    countPillText: {
        color: Brand.primary,
        fontWeight: '800',
        fontSize: 12.5,
    },
    memberContainer: {
        backgroundColor: Brand.surface,
        borderRadius: Radius.lg,
        padding: 16,
        marginBottom: 14,
        borderWidth: 1,
        borderColor: Brand.border,
        position: 'relative',
        ...Shadow.sm,
    },
    memberTitleRow: {
        flexDirection: 'row',
        alignItems: 'center',
        marginBottom: 12,
    },
    memberBadge: {
        width: 24,
        height: 24,
        borderRadius: 12,
        backgroundColor: Brand.primary,
        alignItems: 'center',
        justifyContent: 'center',
        marginRight: 8,
    },
    memberBadgeText: {
        color: Brand.onPrimary,
        fontSize: 12,
        fontWeight: '800',
    },
    memberTitle: {
        fontSize: 14,
        fontWeight: '700',
        color: Brand.text,
    },
    memberInputRow: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: Brand.surfaceAlt,
        borderRadius: Radius.md,
        paddingHorizontal: 12,
        marginBottom: 10,
    },
    icon: {
        marginRight: 8,
    },
    memberInput: {
        flex: 1,
        fontSize: 15,
        height: 46,
        color: Brand.text,
    },
    inputRowError: {
        borderWidth: 1.5,
        borderColor: Brand.error,
        backgroundColor: Brand.errorBg,
    },
    fieldError: {
        color: Brand.error,
        fontSize: 12.5,
        marginTop: -4,
        marginBottom: 8,
        marginLeft: 4,
    },
    prefix: {
        fontSize: 15,
        fontWeight: '600',
        color: Brand.textMuted,
        marginRight: 6,
    },
    counter: {
        fontSize: 12,
        fontWeight: '600',
        color: Brand.placeholder,
        marginLeft: 6,
    },
    removeButton: {
        position: 'absolute',
        top: 12,
        right: 12,
        width: 34,
        height: 34,
        borderRadius: 17,
        backgroundColor: Brand.errorBg,
        alignItems: 'center',
        justifyContent: 'center',
    },
    addButton: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: Brand.primarySoft,
        borderWidth: 1.5,
        borderColor: Brand.primaryBorder,
        borderStyle: 'dashed',
        paddingVertical: 14,
        borderRadius: Radius.md,
        marginTop: 4,
    },
    addButtonText: {
        marginLeft: 8,
        color: Brand.primary,
        fontWeight: '700',
        fontSize: 15,
    },
    footer: {
        paddingHorizontal: 20,
        paddingTop: 12,
        paddingBottom: 12,
        backgroundColor: Brand.surface,
        borderTopWidth: 1,
        borderTopColor: Brand.border,
    },
    saveButton: {
        backgroundColor: Brand.primary,
        paddingVertical: 16,
        borderRadius: Radius.md,
        alignItems: 'center',
        shadowColor: Brand.primary,
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.3,
        shadowRadius: 12,
        elevation: 5,
    },
    saveButtonText: {
        color: Brand.onPrimary,
        fontSize: 17,
        fontWeight: '700',
    },
});

export default CreateTeamScreen;
