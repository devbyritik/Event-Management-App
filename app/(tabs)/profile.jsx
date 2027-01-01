import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useFocusEffect, useRouter } from 'expo-router';
import { signOut } from 'firebase/auth';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TouchableOpacity, View, Platform } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ProfileAvatar, useProfilePhotoEditor } from '../../components/ProfilePhoto';
import { Brand } from '../../constants/brand';
import { canApproveEvents, canCreateEvents, canReviewRequests, isOrgAdmin, isSysAdmin } from '../../constants/roles';
import { canManageDesigns } from '../../lib/certificateTemplates';
import { useMyCrewEvents } from '../../lib/eventCrew';
import { useAuth } from '../../context/Authcontext';
import { auth, db } from '../../firebaseConfig';
import { getMyRank } from '../../lib/leaderboard';
import { useMyRegistrations } from '../../lib/registrations';
import { useMyTeams } from '../../lib/teams';
import { appAlert } from '../../lib/dialog';
import { useQueryCount } from '../../lib/queries';

// Profile palette (soft, like Home).
const C = {
  ink: '#1F1A3D',
  muted: '#5B5678',
  violet: '#4F46E5',
  trophy: '#C2410C',
  logout: '#C4262C',
  rowIcon: '#4B4570',
  line: '#E9E5F5',
};

// One menu row: plain outlined icon, label (+ optional line under it), chevron.
// The thin line between rows starts after the icon.
const MenuItem = ({ icon, label, sub, count, onPress, last }) => (
  <TouchableOpacity style={styles.menuItem} onPress={onPress} activeOpacity={0.7}>
    <Ionicons name={icon} size={22} color={C.rowIcon} style={styles.menuIcon} />
    <View style={[styles.menuBody, !last && styles.menuBodyLine]}>
      <View style={{ flex: 1 }}>
        <Text style={styles.menuItemText}>{label}</Text>
        {sub ? <Text style={styles.menuItemSub} numberOfLines={1}>{sub}</Text> : null}
      </View>
      {count ? <View style={styles.menuCount}><Text style={styles.menuCountText} allowFontScaling={false}>{count > 99 ? '99+' : count}</Text></View> : null}
      <Ionicons name="chevron-forward" size={17} color="#A39DC0" />
    </View>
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
  const queryCount = useQueryCount(user); // new queries (System Admin) / unread answers (everyone else)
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
          // The auth gate in app/_layout.jsx opens the login page as soon as the user is signed out.
          await signOut(auth);
        } catch (error) {
          console.error('Logout Error:', error);
          appAlert('Logout Failed', 'An error occurred while logging out. Please try again.');
        }
      } },
    ]);
  };

  if (loading) {
    return <View style={styles.centered}><ActivityIndicator size="large" color={Brand.primary} /></View>;
  }

  // Just logged out: plain background for the moment the login page takes to open.
  if (!user) return <View style={styles.container} />;

  const name = user.fullName || 'User';
  const staff = canCreateEvents(user.role);

  const placeLine = [user.department, user.orgName || (isSysAdmin(user.role) ? 'Platform' : 'External user')].filter(Boolean).join(', ');

  // Website: same data and actions, drawn for wide screens (see web/).
  if (Platform.OS === 'web') {
    const ProfileWeb = require('../../web/Profile').default;
    return (
      <ProfileWeb
        user={user} place={placeLine} photo={photo} rank={rank} queryCount={queryCount} onLogout={handleLogout}
        stats={[[eventsJoinedCount, eventsJoinedCount === 1 ? 'Event' : 'Events', '/registeredEvents'], [teamCount, teamCount === 1 ? 'Team' : 'Teams', '/myTeams'], [certificateCount, certificateCount === 1 ? 'Certificate' : 'Certificates', '/myCertificates']]}
      />
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      {/* Pastel canvas (same as Home). */}
      <LinearGradient colors={['#ECE6FF', '#F6E8F3', '#F1E8FA', '#E3ECFF']} locations={[0, 0.35, 0.65, 1]} style={StyleSheet.absoluteFill} pointerEvents="none" />
      <LinearGradient colors={['rgba(255,212,192,0.8)', 'rgba(255,212,192,0)']} start={{ x: 1, y: 0 }} end={{ x: 0.35, y: 0.3 }} style={StyleSheet.absoluteFill} pointerEvents="none" />

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 28 }}>
        {/* ---------- Photo + stats ---------- */}
        <View style={styles.identityRow}>
          {/* Tap the picture to upload / change / remove it. */}
          <TouchableOpacity style={styles.avatarRing} onPress={photo.openMenu} activeOpacity={0.85} disabled={!!photo.busy}
            accessibilityLabel={photo.hasPhoto ? 'Change profile picture' : 'Upload profile picture'}>
            <ProfileAvatar user={user} size={80} maxInitials={2} fallbackStyle={styles.avatarFallback} textStyle={styles.avatarInitials} />
            <View style={styles.cameraBadge}>
              {photo.busy ? <ActivityIndicator size="small" color="#fff" /> : <Ionicons name="camera" size={14} color="#fff" />}
            </View>
          </TouchableOpacity>
          <View style={styles.statsRow}>
            {[
              [eventsJoinedCount, eventsJoinedCount === 1 ? 'Event' : 'Events', () => router.push('/registeredEvents')],
              [teamCount, teamCount === 1 ? 'Team' : 'Teams', () => router.push('/myTeams')],
              [certificateCount, certificateCount === 1 ? 'Certificate' : 'Certificates', () => router.push('/myCertificates')],
            ].map(([value, label, onPress]) => (
              <TouchableOpacity key={label} style={styles.statBox} onPress={onPress} activeOpacity={0.7}>
                <Text style={styles.statNumber}>{value}</Text>
                <Text style={styles.statLabel} numberOfLines={1}>{label}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        {/* ---------- Name · department, organisation · id ---------- */}
        <View style={styles.identityText}>
          <View style={styles.nameRow}>
            <Text style={[styles.userName, { flexShrink: 1 }]} numberOfLines={1}>{name}</Text>
            <TouchableOpacity style={styles.editBtn} onPress={() => router.push('/accountSettings')} hitSlop={10} accessibilityLabel="Edit profile">
              <Ionicons name="create-outline" size={16} color={C.violet} />
            </TouchableOpacity>
          </View>
          {placeLine ? <Text style={styles.userWhere} numberOfLines={1}>{placeLine}</Text> : null}
          <Text style={styles.userId} numberOfLines={1}>{user.instituteId || user.email}</Text>
        </View>

        {/* ---------- Leaderboard ---------- */}
        <TouchableOpacity style={styles.rankRow} onPress={() => router.push('/leaderboard')} activeOpacity={0.8} accessibilityLabel="Open leaderboard">
          <Ionicons name="trophy-outline" size={19} color={C.trophy} />
          <Text style={styles.rankText} numberOfLines={1}>
            {rank?.rank ? <><Text style={styles.rankStrong}>Rank #{rank.rank}</Text> on the leaderboard</> : <Text style={styles.rankStrong}>Not ranked yet</Text>}
          </Text>
          <Text style={styles.rankPoints}>{rank?.points ?? 0} points</Text>
          <Ionicons name="chevron-forward" size={16} color="#A39DC0" />
        </TouchableOpacity>

        <Text style={styles.menuHeading}>My activity</Text>
        <View style={styles.menuContainer}>
          <MenuItem icon="calendar-outline" label="My Registered Events" onPress={() => router.push('/registeredEvents')} />
          <MenuItem icon="people-outline" label="My Teams" onPress={() => router.push('/myTeams')} />
          <MenuItem icon="ribbon-outline" label="My Certificates" onPress={() => router.push('/myCertificates')} last />
        </View>

        <Text style={styles.menuHeading}>Events</Text>
        <View style={styles.menuContainer}>
          {canReviewRequests(user.role) ? (
            <MenuItem icon="file-tray-full-outline" label="Review Event Requests"
              sub={isSysAdmin(user.role) ? 'From external users' : isOrgAdmin(user.role) ? `From all departments of ${user.orgName || 'your organisation'}` : `From ${user.department || 'your department'}`}
              onPress={() => router.push('/eventRequests')} />
          ) : (
            user.orgId ? (
              <MenuItem icon="paper-plane-outline" label="My Event Requests" sub="Pitch an event to your Head" onPress={() => router.push('/eventRequests')} />
            ) : (
              <MenuItem icon="business-outline" label="Join your organisation" sub="Needed to request events" onPress={() => router.push('/joinOrganization')} />
            )
          )}
          {staff && (
            <MenuItem icon="construct-outline" label="Manage Events" sub="Publish results & certificates" onPress={() => router.push('/manageEvents')} />
          )}
          {!staff && crewCount > 0 && (
            <MenuItem icon="construct-outline" label="Manage Events" sub={`${crewCount} event${crewCount !== 1 ? 's' : ''} you help run · participants & QR check-in`} onPress={() => router.push('/manageEvents')} />
          )}
          {canManageDesigns(user) && (
            <MenuItem icon="color-palette-outline" label="Certificate Designs" sub="Upload & reuse PNG / JPG certificates" onPress={() => router.push('/certificateDesigns')} />
          )}
          {canApproveEvents(user.role) && (
            <MenuItem icon="shield-checkmark-outline" label="Admin Panel" sub="Approvals, users & roles" onPress={() => router.push('/admin')} />
          )}
          {isSysAdmin(user.role) && (
            <MenuItem icon="business-outline" label="Organisations" sub="Colleges, schools & companies" onPress={() => router.push('/organizations')} />
          )}
          {isSysAdmin(user.role) && (
            <MenuItem icon="chatbox-ellipses-outline" label="User Queries" sub="Problems people reported" count={queryCount} onPress={() => router.push('/userQueries')} />
          )}
          {isOrgAdmin(user.role) && user.orgId ? (
            <MenuItem icon="business-outline" label={user.orgName || 'My Organisation'} sub="Departments & staff" onPress={() => router.push(`/organization/${user.orgId}`)} />
          ) : null}
          {(staff || user.orgId) ? (
            <MenuItem icon="add-circle-outline" label={staff ? 'Create Event' : 'Request an Event'} onPress={() => router.push('/organizeEvent')} last />
          ) : (
            <MenuItem icon="compass-outline" label="Discover events" sub="Join public events of every organisation" onPress={() => router.push('/events')} last />
          )}
        </View>

        <Text style={styles.menuHeading}>Account</Text>
        <View style={styles.menuContainer}>
          <MenuItem icon="person-circle-outline" label="Personal Information" onPress={() => router.push('/accountSettings')} />
          <MenuItem icon="key-outline" label="Change Password" onPress={() => router.push('/changePassword')} last={isSysAdmin(user.role)} />
          {isSysAdmin(user.role) ? null : (
            <MenuItem icon="help-circle-outline" label="Report a problem" sub={queryCount ? 'You have a new answer' : 'Get help and see my queries'} count={queryCount} onPress={() => router.push('/help')} last />
          )}
        </View>

        <TouchableOpacity style={styles.logoutButton} onPress={handleLogout} hitSlop={8}>
          <Ionicons name="log-out-outline" size={20} color={C.logout} />
          <Text style={styles.logoutButtonText}>Logout</Text>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: Brand.canvas, padding: 20 },
  container: { flex: 1, backgroundColor: '#F1ECFB' },

  // Edit: icon-only round button next to the name
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  editBtn: {
    width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center',
    backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: C.line,
  },

  // Photo + stats
  identityRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, marginTop: 14 },
  avatarRing: {
    width: 86, height: 86, borderRadius: 43, borderWidth: 3, borderColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center',
    shadowColor: '#5B3FD9', shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.12, shadowRadius: 12, elevation: 3, backgroundColor: '#FFFFFF',
  },
  avatarFallback: { backgroundColor: '#E4DEFF' },
  avatarInitials: { color: C.violet, fontSize: 26, fontWeight: '800' },
  cameraBadge: {
    position: 'absolute', right: -4, bottom: -2, width: 28, height: 28, borderRadius: 14, backgroundColor: C.violet,
    alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: '#FFFFFF',
  },
  statsRow: { flex: 1, flexDirection: 'row', marginLeft: 12 },
  statBox: { flex: 1, alignItems: 'center', paddingVertical: 6 },
  statNumber: { fontSize: 21, fontWeight: '800', color: C.ink },
  statLabel: { fontSize: 12.5, color: C.muted, marginTop: 1 },

  // Name · where · id
  identityText: { paddingHorizontal: 20, marginTop: 12 },
  userName: { fontSize: 21, fontWeight: '800', color: C.ink, letterSpacing: -0.3 },
  userWhere: { fontSize: 14.5, color: C.ink, marginTop: 3 },
  userId: { fontSize: 12.5, color: C.muted, marginTop: 2 },

  // Leaderboard card
  rankRow: {
    flexDirection: 'row', alignItems: 'center', gap: 8, marginHorizontal: 20, marginTop: 14, height: 46, paddingHorizontal: 14,
    borderRadius: 14, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: C.line,
  },
  rankText: { flex: 1, fontSize: 14, color: C.ink },
  rankStrong: { fontWeight: '800' },
  rankPoints: { fontSize: 13.5, color: C.muted },

  // Menu cards
  menuHeading: { fontSize: 16, fontWeight: '800', color: C.ink, marginTop: 22, marginBottom: 10, marginHorizontal: 22 },
  menuContainer: { marginHorizontal: 20, backgroundColor: '#FFFFFF', borderRadius: 22, borderWidth: 1, borderColor: C.line, overflow: 'hidden' },
  menuItem: { flexDirection: 'row', alignItems: 'center', paddingLeft: 16 },
  menuIcon: { width: 24, marginRight: 14 },
  menuBody: { flex: 1, flexDirection: 'row', alignItems: 'center', minHeight: 56, paddingVertical: 10, paddingRight: 14 },
  menuBodyLine: { borderBottomWidth: 1, borderBottomColor: C.line },
  menuItemText: { fontSize: 15.5, fontWeight: '500', color: C.ink },
  menuCount: { minWidth: 22, height: 22, borderRadius: 11, paddingHorizontal: 6, marginRight: 8, backgroundColor: '#E5383B', alignItems: 'center', justifyContent: 'center' },
  menuCountText: { color: '#fff', fontSize: 12, fontWeight: '800', includeFontPadding: false },
  menuItemSub: { fontSize: 12.5, color: C.muted, marginTop: 1 },

  // Logout: plain red text button
  logoutButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', alignSelf: 'center', marginTop: 22, paddingVertical: 10, paddingHorizontal: 20 },
  logoutButtonText: { color: C.logout, marginLeft: 8, fontSize: 16, fontWeight: '700' },
});

export default ProfileScreen;
