import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useFocusEffect, useRouter } from 'expo-router';
import { signOut } from 'firebase/auth';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Linking, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ProfileAvatar, useProfilePhotoEditor } from '../../components/ProfilePhoto';
import RoleBadge from '../../components/RoleBadge';
import { Brand, DeepGradient, Radius, Shadow } from '../../constants/brand';
import { canApproveEvents, canCreateEvents, canReviewRequests, isOrgAdmin, isSysAdmin } from '../../constants/roles';
import { canManageDesigns } from '../../lib/certificateTemplates';
import { useMyCrewEvents } from '../../lib/eventCrew';
import { useAuth } from '../../context/Authcontext';
import { auth, db } from '../../firebaseConfig';
import { getMyRank } from '../../lib/leaderboard';
import { useMyRegistrations } from '../../lib/registrations';
import { useMyTeams } from '../../lib/teams';
import { appAlert } from '../../lib/dialog';

// Colored rounded-square icon used in the profile menu rows.
const MenuIcon = ({ name, color = Brand.primary, bg = Brand.primarySoft }) => (
  <View style={[styles.menuIcon, { backgroundColor: bg }]}>
    <Ionicons name={name} size={20} color={color} />
  </View>
);

const MenuItem = ({ icon, color, bg, label, sub, onPress, last }) => (
  <TouchableOpacity style={[styles.menuItem, last && styles.menuItemLast]} onPress={onPress} activeOpacity={0.7}>
    <MenuIcon name={icon} color={color} bg={bg} />
    <View style={{ flex: 1, marginLeft: 14 }}>
      <Text style={styles.menuItemText}>{label}</Text>
      {sub ? <Text style={styles.menuItemSub}>{sub}</Text> : null}
    </View>
    <Ionicons name="chevron-forward" size={18} color={Brand.placeholder} />
  </TouchableOpacity>
);

const ProfileScreen = () => {
  const { user, loading } = useAuth();
  const router = useRouter();

  const [certificateCount, setCertificateCount] = useState(0);
  const [rank, setRank] = useState(null);
  const uid = user?.uid;
  const teamCount = useMyTeams(uid).teams.length;
  const eventsJoinedCount = useMyRegistrations(uid).items.length;
  // Events I run as a Teacher / Volunteer (chosen by the Organisation Admin).
  const photo = useProfilePhotoEditor();
  const crewCount = useMyCrewEvents(canCreateEvents(user?.role) ? null : user).events.length;

  useEffect(() => {
    if (!user) return;
    return onSnapshot(query(collection(db, 'certificates'), where('userId', '==', user.uid)), (s) => setCertificateCount(s.size));
  }, [user]);

  // Refresh rank each time the tab is opened.
  useFocusEffect(useCallback(() => {
    if (!uid) return;
    getMyRank(uid).then(setRank).catch((e) => console.error('Rank error:', e));
  }, [uid]));

  const handleLogout = () => {
    appAlert('Log out?', 'You will need to sign in again.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Log out', style: 'destructive', onPress: async () => {
        try {
          await signOut(auth);
          router.replace('/(auth)/login');
        } catch (error) {
          console.error('Logout Error:', error);
          appAlert('Logout Failed', 'An error occurred while logging out. Please try again.');
        }
      } },
    ]);
  };

  const handleHelpPress = async () => {
    const url = 'mailto:support@heckfest.app?subject=HeckFest App Support Request';
    if (await Linking.canOpenURL(url)) await Linking.openURL(url);
    else appAlert('Cannot Open Email', 'Please send an email to support@heckfest.app for assistance.');
  };

  if (loading) {
    return <View style={styles.centered}><ActivityIndicator size="large" color={Brand.primary} /></View>;
  }

  if (!user) {
    return (
      <View style={styles.centered}>
        <Ionicons name="person-circle-outline" size={64} color={Brand.borderStrong} />
        <Text style={styles.centeredText}>No user profile found. Please log in.</Text>
        <TouchableOpacity onPress={() => router.replace('/(auth)/login')} style={styles.loginButton}>
          <Text style={styles.loginButtonText}>Go to Login</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const name = user.fullName || 'User';
  const staff = canCreateEvents(user.role);

  return (
    <SafeAreaView style={styles.container} edges={['left', 'right']}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 28 }}>
        {/* Profile card: identity + all stats together */}
        <LinearGradient colors={DeepGradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.profileCard}>
          <View style={styles.headerGlow} pointerEvents="none" />
          <View style={styles.identityRow}>
            {/* Tap the picture to upload / change / remove it. */}
            <TouchableOpacity style={styles.avatarRing} onPress={photo.openMenu} activeOpacity={0.85} disabled={!!photo.busy}
              accessibilityLabel={photo.hasPhoto ? 'Change profile picture' : 'Upload profile picture'}>
              <ProfileAvatar user={user} size={68} maxInitials={2} fallbackStyle={styles.avatarFallback} textStyle={styles.avatarInitials} />
              <View style={styles.cameraBadge}>
                {photo.busy ? <ActivityIndicator size="small" color="#fff" /> : <Ionicons name="camera" size={13} color="#fff" />}
              </View>
            </TouchableOpacity>
            <View style={{ flex: 1, marginLeft: 14 }}>
              <View style={styles.nameRow}>
                <Text style={[styles.userName, { flexShrink: 1 }]} numberOfLines={1}>{name}</Text>
                <TouchableOpacity style={styles.editBtn} onPress={() => router.push('/accountSettings')} hitSlop={8} accessibilityLabel="Edit profile">
                  <Ionicons name="create-outline" size={14} color="#fff" />
                  <Text style={styles.editBtnText}>Edit</Text>
                </TouchableOpacity>
              </View>
              <View style={styles.idRow}>
                <Ionicons name="id-card-outline" size={13} color={Brand.heroTextMuted} />
                <Text style={styles.userId} numberOfLines={1}>{user.instituteId || user.email}</Text>
              </View>
              <View style={styles.orgRow}>
                <Ionicons name={user.orgId ? 'business-outline' : 'globe-outline'} size={13} color={Brand.heroTextMuted} />
                <Text style={styles.userId} numberOfLines={1}>{user.orgName || (isSysAdmin(user.role) ? 'Platform' : 'External user')}</Text>
              </View>
              <View style={styles.badgeRow}>
                <RoleBadge role={user.role} onDark />
                {user.department ? (
                  <View style={styles.deptPill}><Text style={styles.deptText} numberOfLines={1}>{user.department}</Text></View>
                ) : null}
              </View>
            </View>
          </View>

          <View style={styles.statsRow}>
            {[
              [eventsJoinedCount, 'Events Joined', () => router.push('/registeredEvents')],
              [teamCount, 'My Teams', () => router.push('/myTeams')],
              [certificateCount, 'Certificates', () => router.push('/myCertificates')],
            ].map(([value, label, onPress], i) => (
              <TouchableOpacity key={label} style={[styles.statBox, i > 0 && styles.statDivider]} onPress={onPress} activeOpacity={0.7}>
                <Text style={styles.statNumber}>{value}</Text>
                <Text style={styles.statLabel}>{label}</Text>
              </TouchableOpacity>
            ))}
          </View>

          <TouchableOpacity style={styles.rankRow} onPress={() => router.push('/leaderboard')} activeOpacity={0.8}>
            <Ionicons name="trophy" size={18} color={Brand.heroAccent} />
            <Text style={styles.rankText}>
              {rank?.rank ? <>Rank <Text style={styles.rankStrong}>#{rank.rank}</Text></> : <Text style={styles.rankStrong}>Not ranked yet</Text>}
              {'  ·  '}
              <Text style={styles.rankStrong}>{rank?.points ?? 0}</Text> points
            </Text>
            <Ionicons name="chevron-forward" size={16} color={Brand.heroTextMuted} />
          </TouchableOpacity>
        </LinearGradient>

        <Text style={styles.menuHeading}>MY ACTIVITY</Text>
        <View style={styles.menuContainer}>
          <MenuItem icon="calendar-outline" label="My Registered Events" onPress={() => router.push('/registeredEvents')} />
          <MenuItem icon="people-outline" color={Brand.violet} bg={Brand.violetSoft} label="My Teams" onPress={() => router.push('/myTeams')} />
          <MenuItem icon="ribbon-outline" color={Brand.success} bg={Brand.successSoft} label="My Certificates" onPress={() => router.push('/myCertificates')} />
          <MenuItem icon="trophy-outline" color={Brand.accentText} bg={Brand.accentSoft} label="Leaderboard" sub="See where you stand" onPress={() => router.push('/leaderboard')} last />
        </View>

        <Text style={styles.menuHeading}>EVENTS</Text>
        <View style={styles.menuContainer}>
          {canReviewRequests(user.role) ? (
            <MenuItem icon="file-tray-full-outline" color={Brand.info} bg={Brand.infoSoft} label="Review Event Requests"
              sub={isSysAdmin(user.role) ? 'From external users' : isOrgAdmin(user.role) ? `From all departments of ${user.orgName || 'your organisation'}` : `From ${user.department || 'your department'}`}
              onPress={() => router.push('/eventRequests')} />
          ) : (
            user.orgId ? (
              <MenuItem icon="paper-plane-outline" color={Brand.info} bg={Brand.infoSoft} label="My Event Requests" sub="Pitch an event to your Head" onPress={() => router.push('/eventRequests')} />
            ) : (
              <MenuItem icon="business-outline" color={Brand.info} bg={Brand.infoSoft} label="Join your organisation" sub="Needed to request events" onPress={() => router.push('/joinOrganization')} />
            )
          )}
          {staff && (
            <MenuItem icon="construct-outline" label="Manage Events" sub="Publish results & certificates" onPress={() => router.push('/manageEvents')} />
          )}
          {!staff && crewCount > 0 && (
            <MenuItem icon="construct-outline" label="Manage Events" sub={`${crewCount} event${crewCount !== 1 ? 's' : ''} you help run · participants & QR check-in`} onPress={() => router.push('/manageEvents')} />
          )}
          {canManageDesigns(user) && (
            <MenuItem icon="color-palette-outline" color={Brand.violet} bg={Brand.violetSoft} label="Certificate Designs" sub="Upload & reuse PNG / JPG certificates" onPress={() => router.push('/certificateDesigns')} />
          )}
          {canApproveEvents(user.role) && (
            <MenuItem icon="shield-checkmark-outline" color={Brand.error} bg={Brand.errorBg} label="Admin Panel" sub="Approvals, users & roles" onPress={() => router.push('/admin')} />
          )}
          {isSysAdmin(user.role) && (
            <MenuItem icon="business-outline" color={Brand.accentText} bg={Brand.accentSoft} label="Organisations" sub="Colleges, schools & companies" onPress={() => router.push('/organizations')} />
          )}
          {isOrgAdmin(user.role) && user.orgId ? (
            <MenuItem icon="business-outline" color={Brand.accentText} bg={Brand.accentSoft} label={user.orgName || 'My Organisation'} sub="Departments & staff" onPress={() => router.push(`/organization/${user.orgId}`)} />
          ) : null}
          {(staff || user.orgId) ? (
            <MenuItem icon="add-circle-outline" color={Brand.success} bg={Brand.successSoft} label={staff ? 'Create Event' : 'Request an Event'} onPress={() => router.push('/organizeEvent')} last />
          ) : (
            <MenuItem icon="compass-outline" color={Brand.success} bg={Brand.successSoft} label="Discover events" sub="Join public events of every organisation" onPress={() => router.push('/events')} last />
          )}
        </View>

        <Text style={styles.menuHeading}>ACCOUNT</Text>
        <View style={styles.menuContainer}>
          <MenuItem icon="settings-outline" color={Brand.textMuted} bg={Brand.surfaceAlt} label="Account Settings" onPress={() => router.push('/accountSettings')} />
          <MenuItem icon="key-outline" color={Brand.primary} bg={Brand.primarySoft} label="Change Password" onPress={() => router.push('/changePassword')} />
          <MenuItem icon="help-circle-outline" color={Brand.info} bg={Brand.infoSoft} label="Help & Support" onPress={handleHelpPress} last />
        </View>

        <TouchableOpacity style={styles.logoutButton} onPress={handleLogout}>
          <Ionicons name="log-out-outline" size={20} color={Brand.error} />
          <Text style={styles.logoutButtonText}>Logout</Text>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: Brand.canvas, padding: 20 },
  centeredText: { fontSize: 15, color: Brand.textMuted, marginTop: 12 },
  loginButton: { marginTop: 20, backgroundColor: Brand.primary, paddingVertical: 12, paddingHorizontal: 30, borderRadius: Radius.md },
  loginButtonText: { color: Brand.onPrimary, fontSize: 16, fontWeight: '700' },
  container: { flex: 1, backgroundColor: Brand.canvas },
  profileCard: { marginHorizontal: 16, marginTop: 4, borderRadius: Radius.xl, padding: 18, overflow: 'hidden', ...Shadow.lg },
  headerGlow: { position: 'absolute', top: -70, right: -50, width: 200, height: 200, borderRadius: 100, backgroundColor: 'rgba(249,115,22,0.14)' },
  identityRow: { flexDirection: 'row', alignItems: 'center' },
  avatarRing: { padding: 3, borderRadius: 40, backgroundColor: 'rgba(255,255,255,0.14)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.22)' },
  avatarFallback: { backgroundColor: Brand.primary },
  avatarInitials: { color: '#fff', fontSize: 24, fontWeight: '800' },
  cameraBadge: { position: 'absolute', right: -2, bottom: -2, width: 26, height: 26, borderRadius: 13, backgroundColor: Brand.accent, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: Brand.hero },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  editBtn: { flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.16)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.25)' },
  editBtnText: { color: '#fff', fontSize: 11.5, fontWeight: '700' },
  userName: { fontSize: 21, fontWeight: '800', color: Brand.heroText, letterSpacing: -0.3 },
  idRow: { flexDirection: 'row', alignItems: 'center', marginTop: 3 },
  orgRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 3 },
  userId: { fontSize: 13, color: Brand.heroTextMuted, fontWeight: '600', marginLeft: 5, flex: 1 },
  badgeRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6, marginTop: 8 },
  deptPill: { backgroundColor: 'rgba(255,255,255,0.1)', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, maxWidth: 170 },
  deptText: { color: Brand.heroTextMuted, fontSize: 11, fontWeight: '700' },
  statsRow: { flexDirection: 'row', marginTop: 18, backgroundColor: 'rgba(255,255,255,0.08)', borderRadius: Radius.md, paddingVertical: 12, borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)' },
  statBox: { flex: 1, alignItems: 'center' },
  statDivider: { borderLeftWidth: 1, borderLeftColor: 'rgba(255,255,255,0.14)' },
  statNumber: { fontSize: 22, fontWeight: '800', color: '#FFFFFF' },
  statLabel: { fontSize: 11.5, color: Brand.heroTextMuted, marginTop: 2, fontWeight: '600', textAlign: 'center' },
  rankRow: { flexDirection: 'row', alignItems: 'center', marginTop: 12, backgroundColor: 'rgba(249,115,22,0.16)', borderRadius: Radius.md, paddingHorizontal: 12, paddingVertical: 10 },
  rankText: { flex: 1, color: Brand.heroTextMuted, marginLeft: 8, fontSize: 13.5 },
  rankStrong: { color: '#FFFFFF', fontWeight: '800' },
  menuHeading: { fontSize: 11.5, fontWeight: '800', color: Brand.textSubtle, letterSpacing: 1.2, marginTop: 24, marginBottom: 10, marginHorizontal: 24 },
  menuContainer: { marginHorizontal: 16, backgroundColor: Brand.surface, borderRadius: Radius.lg, overflow: 'hidden', borderWidth: 1, borderColor: Brand.border, ...Shadow.sm },
  menuItem: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12, paddingHorizontal: 14, borderBottomWidth: 1, borderBottomColor: Brand.border },
  menuItemLast: { borderBottomWidth: 0 },
  menuIcon: { width: 38, height: 38, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  menuItemText: { fontSize: 15.5, fontWeight: '600', color: Brand.text },
  menuItemSub: { fontSize: 12, color: Brand.textSubtle, marginTop: 1 },
  logoutButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginHorizontal: 16, marginTop: 24, backgroundColor: Brand.errorBg, borderWidth: 1, borderColor: Brand.errorSoft, paddingVertical: 14, borderRadius: Radius.md },
  logoutButtonText: { color: Brand.error, marginLeft: 8, fontSize: 16, fontWeight: '700' },
});

export default ProfileScreen;
