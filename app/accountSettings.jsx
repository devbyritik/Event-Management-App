import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { Stack, useRouter } from 'expo-router';
import React, { useState } from 'react';
import { ActivityIndicator, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import DepartmentPicker from '../components/DepartmentPicker';
import RoleBadge from '../components/RoleBadge';
import { Brand, Radius } from '../constants/brand';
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

// Small section heading above a card.
const Heading = ({ children }) => <Text style={styles.heading}>{children}</Text>;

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
        <SafeAreaView style={styles.container} edges={['top', 'bottom', 'left', 'right']}>
            {/* No header bar: the screen has its own compact top row. */}
            <Stack.Screen options={{ headerShown: false }} />
            {Platform.OS !== 'web' && <LinearGradient colors={['#ECE6FF', '#F6E8F3', '#F1E8FA', '#E3ECFF']} locations={[0, 0.35, 0.65, 1]} style={StyleSheet.absoluteFill} pointerEvents="none" />}

            {/* ---------- Top row ---------- */}
            <View style={styles.topRow}>
                <TouchableOpacity style={styles.backRound} onPress={() => router.back()} hitSlop={8} accessibilityLabel="Back">
                    <Ionicons name="arrow-back" size={20} color={INK} />
                </TouchableOpacity>
                <View style={{ flex: 1 }}>
                    <Text style={styles.title} numberOfLines={1}>Personal Information</Text>
                    <Text style={styles.subtitle} numberOfLines={1}>Keep your details up to date</Text>
                </View>
            </View>

            <ScrollView contentContainerStyle={styles.scrollContainer} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
                {/* ---------- Photo ---------- */}
                <View style={[styles.card, styles.photoCard]}>
                    <TouchableOpacity onPress={photo.change} activeOpacity={0.85} disabled={!!photo.busy} style={styles.photoWrap}
                        accessibilityLabel={photo.hasPhoto ? 'Change profile picture' : 'Upload profile picture'}>
                        <ProfileAvatar user={user} size={68} maxInitials={2} fallbackStyle={styles.photoFallback} textStyle={styles.photoInitials} />
                        <View style={styles.photoBadge}>
                            {photo.busy === 'upload' ? <ActivityIndicator size="small" color="#fff" /> : <Ionicons name="camera" size={13} color="#fff" />}
                        </View>
                    </TouchableOpacity>
                    <View style={{ flex: 1, marginLeft: 14 }}>
                        <Text style={styles.cardTitle}>Profile picture</Text>
                        <Text style={styles.help}>Shown on your profile and ID cards</Text>
                        <View style={styles.photoActions}>
                            <TouchableOpacity style={styles.changePill} onPress={photo.change} disabled={!!photo.busy}>
                                <Ionicons name="camera-outline" size={14} color={Brand.primary} />
                                <Text style={styles.changeButton}>{photo.busy === 'upload' ? 'Uploading…' : photo.hasPhoto ? 'Change' : 'Upload'}</Text>
                            </TouchableOpacity>
                            {photo.hasPhoto ? (
                                <TouchableOpacity style={styles.removePill} onPress={photo.remove} disabled={!!photo.busy} hitSlop={6}>
                                    {photo.busy === 'remove' ? <ActivityIndicator size="small" color={Brand.error} /> : (
                                        <>
                                            <Ionicons name="trash-outline" size={14} color={Brand.error} />
                                            <Text style={styles.removePhoto}>Remove</Text>
                                        </>
                                    )}
                                </TouchableOpacity>
                            ) : null}
                        </View>
                    </View>
                </View>

                {/* ---------- Basic details ---------- */}
                <Heading>Basic details</Heading>
                <View style={styles.card}>
                    <IconField icon="person-outline" label="Full name" value={fullName} onChangeText={setFullName} placeholder="Enter your full name" />
                    <IconField icon="id-card-outline" label="Institute ID" value={instituteId} onChangeText={setInstituteId} placeholder="Enter your institute ID" autoCapitalize="none" />
                </View>

                {/* ---------- Organisation ---------- */}
                <Heading>Organisation</Heading>
                <View style={styles.card}>
                    {/* Role is shown to staff only (Heads / admins), not to normal users. */}
                    {!canEditDepartment ? (
                        <>
                            <View style={styles.roleRow}>
                                <Ionicons name="shield-outline" size={18} color="#8A86A0" />
                                <Text style={styles.roleText}>Role</Text>
                                <RoleBadge role={user?.role} />
                            </View>
                            <Text style={[styles.help, { marginTop: 4 }]}>{roleMeta(user?.role).label} · assigned by admins</Text>
                            <View style={styles.divider} />
                        </>
                    ) : null}
                    {canEditDepartment ? (
                        <>
                            <OrgPicker
                                label="Organisation"
                                value={org}
                                onChange={(o) => { setOrg(o); setDepartment(''); }}
                            />
                            {org.orgId ? (
                                departments.length ? (
                                    <DepartmentPicker options={departments} value={department} onChange={setDepartment} />
                                ) : (
                                    <Text style={styles.help}>No departments in this organisation yet.</Text>
                                )
                            ) : (
                                <Text style={styles.help}>External participant · you can join events from any organisation.</Text>
                            )}
                        </>
                    ) : (
                        <>
                            <View style={styles.lockedRow}>
                                <Ionicons name="business-outline" size={18} color="#8A86A0" />
                                <View style={{ flex: 1 }}>
                                    <Text style={styles.lockedLabel}>Organisation</Text>
                                    <Text style={styles.lockedValue} numberOfLines={1}>{user?.orgName || 'Platform (no organisation)'}</Text>
                                </View>
                                <Ionicons name="lock-closed-outline" size={15} color="#A39DC0" />
                            </View>
                            <View style={[styles.lockedRow, { marginTop: 12 }]}>
                                <Ionicons name="git-branch-outline" size={18} color="#8A86A0" />
                                <View style={{ flex: 1 }}>
                                    <Text style={styles.lockedLabel}>Department</Text>
                                    <Text style={styles.lockedValue} numberOfLines={1}>
                                        {user?.department || 'Not set'}{isHead(user?.role) ? ' · set by an admin' : ''}
                                    </Text>
                                </View>
                                <Ionicons name="lock-closed-outline" size={15} color="#A39DC0" />
                            </View>
                        </>
                    )}
                </View>

                {/* ---------- Contact & security ---------- */}
                <Heading>Contact & security</Heading>
                <View style={[styles.card, styles.listCard]}>
                    <TouchableOpacity style={styles.listRow} onPress={() => router.push('/updatePhoneNumber')} activeOpacity={0.7}>
                        <Ionicons name="call-outline" size={20} color="#4B4570" />
                        <View style={[styles.listBody, styles.listBodyLine]}>
                            <View style={{ flex: 1 }}>
                                <Text style={styles.listTitle}>Phone number</Text>
                                <Text style={styles.listSub} numberOfLines={1}>{user?.phoneNumber || 'Not added'}</Text>
                            </View>
                            <Text style={styles.listAction}>Change</Text>
                        </View>
                    </TouchableOpacity>
                    <TouchableOpacity style={styles.listRow} onPress={() => router.push('/changePassword')} activeOpacity={0.7}>
                        <Ionicons name="key-outline" size={20} color="#4B4570" />
                        <View style={styles.listBody}>
                            <View style={{ flex: 1 }}>
                                <Text style={styles.listTitle}>Change password</Text>
                                <Text style={styles.listSub} numberOfLines={1}>Update the password you log in with</Text>
                            </View>
                            <Ionicons name="chevron-forward" size={17} color="#A39DC0" />
                        </View>
                    </TouchableOpacity>
                </View>
            </ScrollView>

            {/* ---------- Save (always in reach) ---------- */}
            <View style={styles.footer}>
                <TouchableOpacity style={[styles.saveButton, loading && { opacity: 0.7 }]} onPress={handleUpdateProfile} disabled={loading} activeOpacity={0.85}>
                    <LinearGradient colors={['#7B5CFA', '#5B3FD9']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.saveInner}>
                        {loading ? <ActivityIndicator color={Brand.onPrimary} /> : (
                            <>
                                <Ionicons name="checkmark-circle" size={19} color="#fff" />
                                <Text style={styles.saveButtonText}>Save Changes</Text>
                            </>
                        )}
                    </LinearGradient>
                </TouchableOpacity>
            </View>
        </SafeAreaView>
    );
};

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: Platform.OS === 'web' ? Brand.canvas : '#F1ECFB' },
    centered: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: Brand.canvas },

    // Top row
    topRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 20, paddingTop: 10, paddingBottom: 6 },
    backRound: {
        width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center',
        backgroundColor: 'rgba(255,255,255,0.85)', borderWidth: 1, borderColor: '#E6E1F7',
    },
    title: { fontSize: 22, fontWeight: '800', color: INK, letterSpacing: -0.5 },
    subtitle: { fontSize: 13, color: MUTED, marginTop: 1 },

    scrollContainer: { paddingHorizontal: 20, paddingTop: 10, paddingBottom: 16 },
    heading: { fontSize: 15, fontWeight: '800', color: INK, marginTop: 18, marginBottom: 8, marginLeft: 2 },
    card: { backgroundColor: '#FFFFFF', borderRadius: 22, padding: 14, borderWidth: 1, borderColor: LINE },
    cardTitle: { fontSize: 15.5, fontWeight: '700', color: INK },
    help: { fontSize: 12.5, color: MUTED, marginTop: 2 },
    divider: { height: 1, backgroundColor: LINE, marginVertical: 12 },

    // Photo
    photoCard: { flexDirection: 'row', alignItems: 'center' },
    photoWrap: { width: 72, height: 72, borderRadius: 36, borderWidth: 2, borderColor: '#EFEBFF', alignItems: 'center', justifyContent: 'center' },
    photoFallback: { backgroundColor: '#E4DEFF' },
    photoInitials: { color: Brand.primary, fontSize: 24, fontWeight: '800' },
    photoBadge: { position: 'absolute', right: -3, bottom: -3, width: 26, height: 26, borderRadius: 13, backgroundColor: Brand.primary, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: '#FFFFFF' },
    photoActions: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8 },
    changePill: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: '#EFEBFF', paddingHorizontal: 12, paddingVertical: 6, borderRadius: Radius.pill },
    changeButton: { fontSize: 13, color: Brand.primary, fontWeight: '700' },
    removePill: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: Brand.errorBg, paddingHorizontal: 12, paddingVertical: 6, borderRadius: Radius.pill },
    removePhoto: { fontSize: 13, fontWeight: '700', color: Brand.error },

    // Fields
    fieldWrap: { marginBottom: 12 },
    label: { fontSize: 12.5, fontWeight: '700', color: MUTED, marginBottom: 6, marginLeft: 2 },
    inputRow: {
        flexDirection: 'row', alignItems: 'center', gap: 10, height: 48, paddingHorizontal: 14,
        borderRadius: 14, backgroundColor: '#F8F6FE', borderWidth: 1.5, borderColor: '#E6E1F7',
    },
    inputRowFocused: { borderColor: Brand.primary, backgroundColor: '#FFFFFF' },
    input: { flex: 1, fontSize: 15, color: INK, paddingVertical: 0 },

    // Role / locked organisation
    roleRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    roleText: { flex: 1, fontSize: 15, fontWeight: '700', color: INK },
    lockedRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    lockedLabel: { fontSize: 12, color: MUTED },
    lockedValue: { fontSize: 15, color: INK, fontWeight: '600', marginTop: 1 },

    // Contact & security list
    listCard: { padding: 0, overflow: 'hidden' },
    listRow: { flexDirection: 'row', alignItems: 'center', paddingLeft: 16 },
    listBody: { flex: 1, flexDirection: 'row', alignItems: 'center', minHeight: 58, paddingVertical: 10, paddingRight: 14, marginLeft: 14 },
    listBodyLine: { borderBottomWidth: 1, borderBottomColor: LINE },
    listTitle: { fontSize: 15, fontWeight: '600', color: INK },
    listSub: { fontSize: 12.5, color: MUTED, marginTop: 1 },
    listAction: { fontSize: 13.5, fontWeight: '700', color: Brand.primary },

    // Save
    footer: { paddingHorizontal: 20, paddingTop: 10, paddingBottom: 12, backgroundColor: Platform.OS === 'web' ? Brand.canvas : 'rgba(255,255,255,0.9)', borderTopWidth: 1, borderTopColor: LINE },
    saveButton: { borderRadius: 18, shadowColor: '#5B3FD9', shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.3, shadowRadius: 14, elevation: 6 },
    saveInner: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 15, borderRadius: 18 },
    saveButtonText: { color: Brand.onPrimary, fontSize: 16.5, fontWeight: '800' },
});

export default AccountSettingsScreen;
