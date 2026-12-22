import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import ChipSelect from '../components/ChipSelect';
import RoleBadge from '../components/RoleBadge';
import { Brand, Radius, Shadow } from '../constants/brand';
import OrgPicker from '../components/OrgPicker';
import { useOrganization } from '../lib/organizations';
import { isHead, normalizeRole, roleMeta } from '../constants/roles';
import { useAuth } from '../context/Authcontext';
import { db } from '../firebaseConfig';
import { doc, updateDoc } from "firebase/firestore";
import { SafeAreaView } from 'react-native-safe-area-context';
import { appAlert } from '../lib/dialog';
import { nameSearchFields } from '../lib/userSearch';
import { ProfileAvatar, useProfilePhotoEditor } from '../components/ProfilePhoto';
const AccountSettingsScreen = () => {
    const { user, loading: userLoading, refreshUserData } = useAuth();
    const router = useRouter();

    const [fullName, setFullName] = useState(user?.fullName || '');
    const [instituteId, setInstituteId] = useState(user?.instituteId || '');
    const [org, setOrg] = useState({ orgId: user?.orgId || '', orgName: user?.orgName || '', chosen: true });
    const [department, setDepartment] = useState(user?.department || '');
    const [loading, setLoading] = useState(false);
    // Only normal users choose their own organisation / department.
    // Heads & admins are placed by an admin (it decides what they can approve / review).
    const canEditDepartment = normalizeRole(user?.role) === 'user';
    const orgDoc = useOrganization(org.orgId);
    const departments = orgDoc?.departments || [];

    // Profile picture — saved straight away (also shown on the dashboard and on ID cards).
    const photo = useProfilePhotoEditor();

    const handleUpdateProfile = async () => {
        if (!fullName.trim()) {
            appAlert("Error", "Name cannot be empty.");
            return;
        }
        if (canEditDepartment && org.orgId && !departments.includes(department)) {
            appAlert("Choose a department", `Pick your department in ${org.orgName}.`);
            return;
        }
        if (!user) return;

        setLoading(true);
        try {
            const userDocRef = doc(db, 'users', user.uid);
            await updateDoc(userDocRef, {
                fullName: fullName.trim(),
                ...nameSearchFields(fullName),
                instituteId: instituteId.trim(),
                ...(canEditDepartment ? {
                    orgId: org.orgId,
                    orgName: org.orgId ? (orgDoc?.name || org.orgName) : '',
                    department: org.orgId ? department : '',
                } : {}),
            });

            // Refresh the user data in the context after updating
            await refreshUserData();

            appAlert("Success", "Your profile has been updated.");
            router.back();
        } catch (error) {
            console.error("Error updating profile: ", error);
            appAlert("Update Failed", "Could not update your profile. Please try again.");
        } finally {
            setLoading(false);
        }
    };

    if (userLoading) {
        return <View style={styles.centered}><ActivityIndicator size="large" color={Brand.primary} /></View>;
    }

    return (
        <SafeAreaView style={styles.container} edges={['bottom', 'left', 'right']}>
            <ScrollView contentContainerStyle={styles.scrollContainer} keyboardShouldPersistTaps="handled">
                <Text style={styles.title}>Account Settings</Text>
                <Text style={styles.subtitle}>Keep your personal details up to date.</Text>

                <View style={[styles.card, styles.photoCard]}>
                    <TouchableOpacity onPress={photo.change} activeOpacity={0.85} disabled={!!photo.busy} style={styles.photoWrap}>
                        <ProfileAvatar user={user} size={84} maxInitials={2} fallbackStyle={styles.photoFallback} textStyle={styles.photoInitials} />
                        <View style={styles.photoBadge}>
                            {photo.busy === 'upload' ? <ActivityIndicator size="small" color="#fff" /> : <Ionicons name="camera" size={15} color="#fff" />}
                        </View>
                    </TouchableOpacity>
                    <View style={{ flex: 1, marginLeft: 16 }}>
                        <Text style={styles.securityTitle}>Profile Picture</Text>
                        <Text style={styles.roleHelp}>Shown on your profile and printed on your event ID cards. Use a clear photo of your face.</Text>
                        <View style={styles.photoActions}>
                            <TouchableOpacity style={styles.changePill} onPress={photo.change} disabled={!!photo.busy}>
                                <Text style={styles.changeButton}>{photo.busy === 'upload' ? 'Uploading…' : photo.hasPhoto ? 'Change photo' : 'Upload photo'}</Text>
                            </TouchableOpacity>
                            {photo.hasPhoto ? (
                                <TouchableOpacity onPress={photo.remove} disabled={!!photo.busy} hitSlop={6}>
                                    {photo.busy === 'remove' ? <ActivityIndicator size="small" color={Brand.error} /> : <Text style={styles.removePhoto}>Remove</Text>}
                                </TouchableOpacity>
                            ) : null}
                        </View>
                    </View>
                </View>

                <View style={styles.card}>
                    <Text style={styles.label}>Full Name</Text>
                    <TextInput
                        style={styles.input}
                        value={fullName}
                        onChangeText={setFullName}
                        placeholder="Enter your full name"
                        placeholderTextColor={Brand.placeholder}
                        selectionColor={Brand.primary}
                    />

                    <Text style={styles.label}>Institute ID</Text>
                    <TextInput
                        style={[styles.input, { marginBottom: 0 }]}
                        value={instituteId}
                        onChangeText={setInstituteId}
                        placeholder="Enter your institute ID"
                        placeholderTextColor={Brand.placeholder}
                        selectionColor={Brand.primary}
                        autoCapitalize="none"
                    />
                </View>

                <View style={styles.card}>
                    <View style={styles.roleRow}>
                        <Text style={[styles.label, { marginBottom: 0, flex: 1 }]}>Role</Text>
                        <RoleBadge role={user?.role} />
                    </View>
                    <Text style={styles.roleHelp}>{roleMeta(user?.role).label} · roles are assigned by admins.</Text>
                    {canEditDepartment ? (
                        <>
                            <View style={{ marginTop: 16 }}>
                                <OrgPicker
                                    label="Organisation"
                                    value={org}
                                    onChange={(o) => { setOrg(o); setDepartment(''); }}
                                />
                            </View>
                            {org.orgId ? (
                                <>
                                    <Text style={styles.label}>Department</Text>
                                    {departments.length ? (
                                        <ChipSelect size="sm" options={departments} value={department} onChange={setDepartment} />
                                    ) : (
                                        <Text style={styles.roleHelp}>No departments in this organisation yet.</Text>
                                    )}
                                </>
                            ) : (
                                <Text style={styles.roleHelp}>External participant · you can join events from any organisation.</Text>
                            )}
                        </>
                    ) : (
                        <>
                            <Text style={[styles.label, { marginTop: 16 }]}>Organisation</Text>
                            <Text style={styles.lockedValue}>{user?.orgName || 'Platform (no organisation)'}</Text>
                            <Text style={[styles.label, { marginTop: 12 }]}>Department</Text>
                            <Text style={styles.lockedValue}>
                                {user?.department || 'Not set'}{isHead(user?.role) ? ' · set by an admin' : ''}
                            </Text>
                        </>
                    )}
                </View>

                <View style={styles.card}>
                    <Text style={styles.label}>Phone Number</Text>
                    <View style={styles.phoneContainer}>
                        <View style={styles.phoneLeft}>
                            <View style={styles.phoneIcon}>
                                <Ionicons name="call-outline" size={18} color={Brand.primary} />
                            </View>
                            <Text style={styles.phoneNumber}>{user?.phoneNumber}</Text>
                        </View>
                        <TouchableOpacity onPress={() => router.push('/updatePhoneNumber')} style={styles.changePill}>
                            <Text style={styles.changeButton}>Change</Text>
                        </TouchableOpacity>
                    </View>
                </View>

                <TouchableOpacity style={[styles.card, styles.securityRow]} onPress={() => router.push('/changePassword')} activeOpacity={0.8}>
                    <View style={styles.phoneIcon}>
                        <Ionicons name="key-outline" size={18} color={Brand.primary} />
                    </View>
                    <View style={{ flex: 1 }}>
                        <Text style={styles.securityTitle}>Change Password</Text>
                        <Text style={styles.roleHelp}>Update the password you use to log in</Text>
                    </View>
                    <Ionicons name="chevron-forward" size={18} color={Brand.placeholder} />
                </TouchableOpacity>

                <TouchableOpacity style={styles.saveButton} onPress={handleUpdateProfile} disabled={loading} activeOpacity={0.85}>
                    {loading ? <ActivityIndicator color={Brand.onPrimary} /> : <Text style={styles.saveButtonText}>Update Profile</Text>}
                </TouchableOpacity>

            </ScrollView>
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
    centered: {
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center',
        backgroundColor: Brand.canvas,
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
    photoCard: { flexDirection: 'row', alignItems: 'center' },
    photoWrap: { width: 84, height: 84 },
    photoFallback: { backgroundColor: Brand.primary },
    photoInitials: { color: '#fff', fontSize: 28, fontWeight: '800' },
    photoBadge: { position: 'absolute', right: -2, bottom: -2, width: 30, height: 30, borderRadius: 15, backgroundColor: Brand.primary, alignItems: 'center', justifyContent: 'center', borderWidth: 2.5, borderColor: Brand.surface },
    photoActions: { flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 10 },
    removePhoto: { fontSize: 13.5, fontWeight: '700', color: Brand.error },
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
        marginBottom: 8,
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
        marginBottom: 16,
    },
    saveButton: {
        backgroundColor: Brand.primary,
        paddingVertical: 16,
        borderRadius: Radius.md,
        alignItems: 'center',
        marginTop: 8,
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
    roleRow: { flexDirection: 'row', alignItems: 'center' },
    securityRow: { flexDirection: 'row', alignItems: 'center' },
    securityTitle: { fontSize: 15.5, fontWeight: '700', color: Brand.text },
    roleHelp: { fontSize: 12.5, color: Brand.textSubtle, marginTop: 6 },
    lockedValue: { fontSize: 15, color: Brand.text, fontWeight: '600', backgroundColor: Brand.surfaceAlt, padding: 12, borderRadius: Radius.md },
    phoneContainer: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
    },
    phoneLeft: {
        flexDirection: 'row',
        alignItems: 'center',
        flex: 1,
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
    phoneNumber: {
        fontSize: 16,
        color: Brand.text,
        fontWeight: '600',
    },
    changePill: {
        backgroundColor: Brand.primarySoft,
        paddingHorizontal: 14,
        paddingVertical: 7,
        borderRadius: Radius.pill,
    },
    changeButton: {
        fontSize: 14,
        color: Brand.primary,
        fontWeight: '700',
    }
});

export default AccountSettingsScreen;
