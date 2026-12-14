// app/event/[id].jsx — event details, registration, results.
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { collection, doc, getDoc, getDocs, onSnapshot, query, serverTimestamp, setDoc, where, writeBatch } from 'firebase/firestore';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Image, Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Brand, DeepGradient, HeaderOptions, Radius, Shadow } from '../../constants/brand';
import { POSITION_META, certificateId, formatDateTime, toDate } from '../../constants/rewards';
import { visibilityLabel, visibilityOf } from '../../constants/eventMeta';
import { canApproveEvent, canCreateEvents } from '../../constants/roles';
import { useAuth } from '../../context/Authcontext';
import { db } from '../../firebaseConfig';
import useNow from '../../hooks/useNow';
import { hasEventEnded } from '../../lib/results';
import { appAlert } from '../../lib/dialog';
import { addTicketsToBatch } from '../../lib/tickets';

// One labelled row (icon + label + value) in the Event Details card.
const DetailRow = ({ icon, label, value, color = Brand.primary, bg = Brand.primarySoft, last = false }) => (
  <View style={[styles.detailItem, last && { borderBottomWidth: 0 }]}>
    <View style={[styles.detailIcon, { backgroundColor: bg }]}>
      <Ionicons name={icon} size={20} color={color} />
    </View>
    <View style={{ flex: 1 }}>
      <Text style={styles.detailLabel}>{label}</Text>
      <Text style={styles.detailText}>{value}</Text>
    </View>
  </View>
);

const EventDetailScreen = () => {
  const { id } = useLocalSearchParams();
  const { user } = useAuth();
  const router = useRouter();
  // Room taken by the phone's own navigation (3 buttons / gesture bar) — keeps the team sheet above it.
  const insets = useSafeAreaInsets();

  const [event, setEvent] = useState(null);
  const [loading, setLoading] = useState(true);
  const [isRegistered, setIsRegistered] = useState(false);
  const [isRegistering, setIsRegistering] = useState(false);
  const [isTeamModalVisible, setIsTeamModalVisible] = useState(false);
  const [userTeams, setUserTeams] = useState([]);
  const [hasCertificate, setHasCertificate] = useState(false);
  const [imageFailed, setImageFailed] = useState(false);
  // Set when the user leaves to create a team from the team picker, so the
  // picker re-opens (with the new team in it) when they come back.
  const reopenTeamPicker = useRef(false);
  const now = useNow();

  // Live list of the user's teams — a team created while this screen is open
  // shows up in the picker straight away.
  useEffect(() => {
    if (!user) return;
    const unsub = onSnapshot(query(collection(db, 'teams'), where('leaderId', '==', user.uid)), (snap) => {
      setUserTeams(snap.docs.map((t) => ({ id: t.id, ...t.data() })));
    }, (error) => console.error('Failed to load teams:', error));
    return () => unsub();
  }, [user]);

  useFocusEffect(useCallback(() => {
    if (reopenTeamPicker.current) {
      reopenTeamPicker.current = false;
      setIsTeamModalVisible(true);
    }
  }, []));

  // Live event doc (so approval / published results show up immediately).
  useEffect(() => {
    if (!id) return;
    const unsub = onSnapshot(doc(db, 'events', String(id)), (snap) => {
      setEvent(snap.exists() ? { id: snap.id, ...snap.data() } : null);
      setLoading(false);
    }, (error) => {
      console.error('Failed to load event:', error);
      setLoading(false);
    });
    return () => unsub();
  }, [id]);

  // Registration status, teams, certificate.
  useEffect(() => {
    if (!id || !user) return;
    (async () => {
      try {
        const regQuery = query(collection(db, 'registrations'), where('userId', '==', user.uid), where('eventId', '==', id));
        const regSnapshot = await getDocs(regQuery);
        if (!regSnapshot.empty) setIsRegistered(true);

        const cert = await getDoc(doc(db, 'certificates', certificateId(String(id), user.uid)));
        setHasCertificate(cert.exists());
      } catch (error) {
        console.error('Failed to fetch registration data:', error);
      }
    })();
  }, [id, user, event?.resultsPublished]);

  const ended = hasEventEnded(event, now);
  const started = toDate(event?.startDate) ? toDate(event.startDate).getTime() <= now : false;
  const canPublish = !!event && !!user && event.status === 'approved' && ended && !event.resultsPublished
    && (canApproveEvent(user, event) || (canCreateEvents(user.role) && event.organizerId === user.uid));

  // --- REGISTRATION HANDLERS ---
  const handleRegisterPress = () => {
    if (ended) return;
    if (event.type === 'Team') setIsTeamModalVisible(true);
    else handleRegistration(null);
  };

  // One registration per user per event: the doc id is `${eventId}_${uid}`,
  // and the Firestore rules forbid overwriting it. Then one QR ticket per participant.
  const handleRegistration = async (team) => {
    setIsRegistering(true);
    setIsTeamModalVisible(false);
    const registrationId = certificateId(event.id, user.uid);
    try {
      await setDoc(doc(db, 'registrations', registrationId), {
        userId: user.uid,
        userName: user.fullName || '',
        userInstituteId: user.instituteId || '',
        eventId: event.id,
        eventName: event.title,
        eventStartDate: event.startDate || null,
        eventEndDate: event.endDate || null,
        location: event.location || '',
        registrationDate: serverTimestamp(),
        type: team ? 'Team' : 'Individual',
        ...(team ? {
          teamId: team.id,
          teamName: team.teamName,
          teamMembers: (team.members || []).map((m) => ({ name: m.name ?? '', contact: m.contact ?? '' })),
        } : {}),
      });
      setIsRegistered(true);
    } catch (error) {
      appAlert('Error', error.code === 'permission-denied'
        ? 'You are already registered, or registration for this event is closed.'
        : 'Registration failed. Please try again.');
      setIsRegistering(false);
      return;
    }

    // Entry tickets. If this fails the registration still stands — the ticket screen
    // creates them on first open.
    try {
      const batch = writeBatch(db);
      await addTicketsToBatch(batch, { event, registrationId, user, team });
      await batch.commit();
    } catch {
      // retried from the ticket screen
    }
    setIsRegistering(false);
    appAlert(
      'Registered 🎉',
      team
        ? `Team "${team.teamName}" has been registered! Every member has a QR entry ticket — open "View tickets" to show or share them.`
        : 'You have registered for this event! Show your QR ticket at the entrance.',
      [{ text: 'Later', style: 'cancel' }, { text: team ? 'View tickets' : 'View ticket', onPress: () => router.push(`/tickets/${registrationId}`) }],
      { type: 'success' },
    );
  };

  const header = (
    <Stack.Screen options={{ ...HeaderOptions, title: loading ? '' : (event?.title || 'Event Details') }} />
  );

  if (loading) {
    return <View style={styles.centered}>{header}<ActivityIndicator size="large" color={Brand.primary} /></View>;
  }
  if (!event) {
    return <View style={styles.centered}>{header}<Text style={styles.centeredText}>Event not found.</Text></View>;
  }

  const results = event.results || {};
  const registerLabel = isRegistered ? 'Already Registered' : ended ? 'Registration Closed' : started ? 'Join Now — Event is Live' : 'Register for Event';

  return (
    <SafeAreaView style={styles.container} edges={['left', 'right']}>
      {header}
      <ScrollView contentContainerStyle={styles.scrollContainer} showsVerticalScrollIndicator={false}>
        {event.image && !imageFailed ? (
          <Image source={{ uri: event.image }} style={styles.poster} onError={() => setImageFailed(true)} />
        ) : null}

        {event.status !== 'approved' && (
          <View style={[styles.statusBanner, { backgroundColor: event.status === 'rejected' ? Brand.errorBg : Brand.warningSoft }]}>
            <Ionicons name={event.status === 'rejected' ? 'close-circle-outline' : 'time-outline'} size={18} color={event.status === 'rejected' ? Brand.error : Brand.warning} />
            <Text style={[styles.statusText, { color: event.status === 'rejected' ? Brand.error : Brand.warning }]}>
              {event.status === 'rejected' ? 'This event was rejected by an admin.' : 'Awaiting approval from an Organisation Admin.'}
            </Text>
          </View>
        )}

        <LinearGradient colors={DeepGradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.header}>
          <View style={styles.headerGlow} pointerEvents="none" />
          <Text style={styles.title}>{event.title}</Text>
          {event.tagline ? <Text style={styles.tagline}>{event.tagline}</Text> : null}
          <View style={styles.chipRow}>
            <View style={styles.chip}>
              <Ionicons name={event.type === 'Team' ? 'people' : 'person'} size={12} color={Brand.heroText} />
              <Text style={styles.chipText}>{event.type}</Text>
            </View>
            <View style={[styles.chip, { backgroundColor: Brand.accent }]}>
              <Ionicons name="pricetag" size={12} color={Brand.onPrimary} />
              <Text style={styles.chipText}>{event.fee > 0 ? `₹${event.fee}` : 'Free'}</Text>
            </View>
            {ended ? (
              <View style={styles.chip}><Text style={[styles.chipText, { marginLeft: 0 }]}>ENDED</Text></View>
            ) : started ? (
              <View style={[styles.chip, { backgroundColor: Brand.success }]}><Text style={[styles.chipText, { marginLeft: 0 }]}>● LIVE</Text></View>
            ) : null}
          </View>
        </LinearGradient>

        {event.resultsPublished && (
          <View style={styles.sectionCard}>
            <Text style={styles.detailsTitle}>🏆 Results</Text>
            {[1, 2, 3].filter((p) => results[p]).length === 0 ? (
              <Text style={styles.description}>Results are out — all participants received participation certificates.</Text>
            ) : [1, 2, 3].filter((p) => results[p]).map((p) => (
              <View key={p} style={[styles.winnerRow, { backgroundColor: POSITION_META[p].bg }]}>
                <Text style={{ fontSize: 22 }}>{POSITION_META[p].medal}</Text>
                <View style={{ marginLeft: 10, flex: 1 }}>
                  <Text style={styles.winnerName}>{results[p].name}{results[p].userId === user?.uid ? ' (you)' : ''}</Text>
                  <Text style={[styles.winnerPos, { color: POSITION_META[p].color }]}>{POSITION_META[p].label}{results[p].teamName ? ` · ${results[p].teamName}` : ''}</Text>
                </View>
              </View>
            ))}
            {hasCertificate && (
              <TouchableOpacity style={styles.certLink} onPress={() => router.push('/myCertificates')}>
                <Ionicons name="ribbon" size={16} color={Brand.primary} />
                <Text style={styles.certLinkText}>View my certificate</Text>
              </TouchableOpacity>
            )}
          </View>
        )}

        <View style={styles.sectionCard}>
          <Text style={styles.detailsTitle}>About this event</Text>
          <Text style={styles.description}>{event.description}</Text>
        </View>

        <View style={styles.sectionCard}>
          <Text style={styles.detailsTitle}>Event Details</Text>
          <DetailRow icon="cash-outline" label="Fee" value={event.fee > 0 ? `₹${event.fee}` : 'Free'} color={Brand.success} bg={Brand.successSoft} />
          <DetailRow icon="location-outline" label="Location" value={event.location || '—'} color={Brand.accentText} bg={Brand.accentSoft} />
          <DetailRow icon="people-outline" label="Type" value={event.type} color={Brand.violet} bg={Brand.violetSoft} />
          {event.maxParticipants ? <DetailRow icon="body-outline" label="Max participants" value={String(event.maxParticipants)} color={Brand.info} bg={Brand.infoSoft} /> : null}
          <DetailRow icon="play-circle-outline" label="Starts" value={formatDateTime(event.startDate)} />
          <DetailRow icon="stop-circle-outline" label="Ends" value={formatDateTime(event.endDate)} color={Brand.info} bg={Brand.infoSoft} />
          <DetailRow icon="business-outline" label="Organisation" value={event.orgName || 'Open event (no organisation)'} color={Brand.primary} bg={Brand.primarySoft} />
          <DetailRow icon={visibilityOf(event) === 'org' ? 'lock-closed-outline' : 'globe-outline'} label="Open to" value={visibilityLabel(event)} color={Brand.warning} bg={Brand.warningSoft} />
          {event.category ? <DetailRow icon="pricetag-outline" label="Category" value={event.category} color={Brand.violet} bg={Brand.violetSoft} /> : null}
          <DetailRow icon="person-circle-outline" label="Organizer" value={`${event.organizerName || '—'}${event.department ? ` · ${event.department}` : ''}`} color={Brand.textMuted} bg={Brand.surfaceAlt} last />
        </View>
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: 12 + insets.bottom }]}>
        {canPublish && (
          <TouchableOpacity style={styles.publishButton} onPress={() => router.push(`/results/${event.id}`)} activeOpacity={0.85}>
            <Ionicons name="trophy" size={18} color="#fff" />
            <Text style={styles.publishText}>Publish Results & Certificates</Text>
          </TouchableOpacity>
        )}
        {event.status === 'approved' && isRegistered && (
          <TouchableOpacity
            style={styles.ticketButton}
            onPress={() => router.push(`/tickets/${certificateId(event.id, user.uid)}`)}
            activeOpacity={0.85}
          >
            <Ionicons name="qr-code-outline" size={20} color={Brand.onPrimary} />
            <Text style={styles.registerButtonText}>{event.type === 'Team' ? 'View Team Tickets' : 'View My Ticket'}</Text>
          </TouchableOpacity>
        )}
        {event.status === 'approved' && !isRegistered && (
          <TouchableOpacity
            style={[styles.registerButton, (isRegistered || isRegistering || ended) && styles.disabledButton, isRegistered && styles.registeredButton]}
            onPress={handleRegisterPress}
            disabled={isRegistered || isRegistering || ended}
            activeOpacity={0.85}
          >
            {isRegistering ? (
              <ActivityIndicator color={Brand.onPrimary} />
            ) : (
              <View style={styles.registerButtonContent}>
                <Ionicons name={isRegistered ? 'checkmark-circle' : ended ? 'lock-closed' : 'ticket-outline'} size={20} color={isRegistered ? Brand.success : Brand.onPrimary} />
                <Text style={[styles.registerButtonText, isRegistered && { color: Brand.success }]}>{registerLabel}</Text>
              </View>
            )}
          </TouchableOpacity>
        )}
      </View>

      {/* --- TEAM SELECTION MODAL --- */}
      <Modal animationType="slide" transparent visible={isTeamModalVisible} onRequestClose={() => setIsTeamModalVisible(false)}>
        <View style={styles.modalContainer}>
          <View style={[styles.modalContent, { paddingBottom: 30 + insets.bottom }]}>
            <View style={styles.modalHandle} />
            <Text style={styles.modalTitle}>Select a Team</Text>
            <Text style={styles.modalSubtitle}>Choose which team to register for this event.</Text>
            {userTeams.length > 0 ? (
              <FlatList
                data={userTeams}
                keyExtractor={(item) => item.id}
                style={{ maxHeight: 280 }}
                renderItem={({ item }) => (
                  <TouchableOpacity style={styles.teamItem} onPress={() => handleRegistration(item)}>
                    <View style={styles.teamIcon}><Ionicons name="people" size={18} color={Brand.primary} /></View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.teamName}>{item.teamName}</Text>
                      <Text style={styles.teamMembers} numberOfLines={1}>
                        {(item.members || []).length} member{(item.members || []).length !== 1 ? 's' : ''}
                        {(item.members || []).length ? ` · ${(item.members || []).map((m) => m.name).join(', ')}` : ''}
                      </Text>
                    </View>
                    <Ionicons name="chevron-forward" size={18} color={Brand.placeholder} />
                  </TouchableOpacity>
                )}
              />
            ) : (
              <Text style={styles.noTeamsText}>You have no teams. Please create one first.</Text>
            )}
            <TouchableOpacity style={styles.modalButton} onPress={() => { setIsTeamModalVisible(false); reopenTeamPicker.current = true; router.push('/createTeam'); }}>
              <Ionicons name="add" size={18} color={Brand.onPrimary} />
              <Text style={styles.modalButtonText}>Create New Team</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.modalButton, styles.cancelButton]} onPress={() => setIsTeamModalVisible(false)}>
              <Text style={[styles.modalButtonText, styles.cancelButtonText]}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Brand.canvas },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: Brand.canvas },
  centeredText: { fontSize: 16, color: Brand.textMuted },
  scrollContainer: { padding: 16, paddingBottom: 24 },
  poster: { width: '100%', height: 190, borderRadius: Radius.xl, marginBottom: 14, backgroundColor: Brand.heroAlt },
  statusBanner: { flexDirection: 'row', alignItems: 'center', padding: 12, borderRadius: Radius.md, marginBottom: 14 },
  statusText: { marginLeft: 8, fontWeight: '600', fontSize: 13.5, flex: 1 },
  header: { padding: 22, borderRadius: Radius.xl, overflow: 'hidden' },
  headerGlow: { position: 'absolute', top: -60, right: -40, width: 180, height: 180, borderRadius: 90, backgroundColor: 'rgba(249,115,22,0.16)' },
  title: { fontSize: 26, fontWeight: '800', color: Brand.heroText, letterSpacing: -0.4 },
  tagline: { fontSize: 15, color: Brand.heroTextMuted, marginTop: 6, lineHeight: 21 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 16, gap: 8 },
  chip: { flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(255,255,255,0.16)', paddingHorizontal: 10, paddingVertical: 5, borderRadius: Radius.pill },
  chipText: { color: Brand.heroText, fontSize: 12.5, fontWeight: '700', marginLeft: 5 },
  sectionCard: { backgroundColor: Brand.surface, borderRadius: Radius.lg, padding: 18, marginTop: 14, borderWidth: 1, borderColor: Brand.border, ...Shadow.sm },
  description: { fontSize: 15, lineHeight: 23, color: Brand.textMuted },
  detailsTitle: { fontSize: 17, fontWeight: '800', color: Brand.text, marginBottom: 10, letterSpacing: -0.2 },
  detailItem: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: Brand.border },
  detailIcon: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginRight: 14 },
  detailLabel: { fontSize: 12, color: Brand.textSubtle, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.6 },
  detailText: { fontSize: 15.5, color: Brand.text, fontWeight: '600', marginTop: 2 },
  winnerRow: { flexDirection: 'row', alignItems: 'center', padding: 12, borderRadius: Radius.md, marginBottom: 8 },
  winnerName: { fontSize: 15.5, fontWeight: '700', color: Brand.text },
  winnerPos: { fontSize: 12.5, fontWeight: '700', marginTop: 1 },
  certLink: { flexDirection: 'row', alignItems: 'center', marginTop: 6 },
  certLinkText: { color: Brand.primary, fontWeight: '700', marginLeft: 6 },
  // In normal flow (not absolute) so the screen's bottom safe area keeps it above the phone's
  // navigation buttons.
  ticketButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', backgroundColor: Brand.success, paddingVertical: 15, borderRadius: Radius.md },
  footer: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 12, backgroundColor: Brand.surface, borderTopWidth: 1, borderColor: Brand.border, gap: 10 },
  publishButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', backgroundColor: Brand.accent, paddingVertical: 14, borderRadius: Radius.md },
  publishText: { color: '#fff', fontWeight: '700', fontSize: 15.5, marginLeft: 8 },
  registerButton: { backgroundColor: Brand.primary, paddingVertical: 16, borderRadius: Radius.md, alignItems: 'center', shadowColor: Brand.primary, shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.3, shadowRadius: 12, elevation: 5 },
  registerButtonContent: { flexDirection: 'row', alignItems: 'center' },
  registerButtonText: { color: Brand.onPrimary, fontSize: 17, fontWeight: '700', marginLeft: 8 },
  disabledButton: { backgroundColor: Brand.primaryLight, shadowOpacity: 0, elevation: 0 },
  registeredButton: { backgroundColor: Brand.successSoft },
  modalContainer: { flex: 1, justifyContent: 'flex-end', backgroundColor: Brand.overlay },
  modalContent: { backgroundColor: Brand.surface, borderTopLeftRadius: 26, borderTopRightRadius: 26, padding: 20, paddingTop: 10, paddingBottom: 30 },
  modalHandle: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: Brand.borderStrong, marginBottom: 16 },
  modalTitle: { fontSize: 21, fontWeight: '800', color: Brand.text, textAlign: 'center' },
  modalSubtitle: { fontSize: 14, color: Brand.textSubtle, textAlign: 'center', marginTop: 4, marginBottom: 16 },
  teamItem: { flexDirection: 'row', alignItems: 'center', padding: 14, borderRadius: Radius.md, borderWidth: 1, borderColor: Brand.border, marginBottom: 8, backgroundColor: Brand.surface },
  teamIcon: { width: 36, height: 36, borderRadius: 10, backgroundColor: Brand.primarySoft, alignItems: 'center', justifyContent: 'center', marginRight: 12 },
  teamName: { fontSize: 16, fontWeight: '600', color: Brand.text },
  teamMembers: { fontSize: 12.5, color: Brand.textSubtle, marginTop: 2 },
  noTeamsText: { textAlign: 'center', fontSize: 15, color: Brand.textSubtle, marginVertical: 20 },
  modalButton: { flexDirection: 'row', justifyContent: 'center', backgroundColor: Brand.primary, padding: 15, borderRadius: Radius.md, alignItems: 'center', marginTop: 10 },
  modalButtonText: { color: Brand.onPrimary, fontSize: 16, fontWeight: '700', marginLeft: 4 },
  cancelButton: { backgroundColor: Brand.surfaceAlt },
  cancelButtonText: { color: Brand.textMuted, marginLeft: 0 },
});

export default EventDetailScreen;
