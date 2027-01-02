// app/event/[id].jsx — event details, registration, results.
import { Ionicons } from '@expo/vector-icons';
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { collection, doc, getDoc, getDocs, onSnapshot, query, serverTimestamp, where, writeBatch } from 'firebase/firestore';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Modal, Platform, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Brand, HeaderOptions, Radius, Shadow } from '../../constants/brand';
import { POSITION_META, certificateId, coordinatorCertificateId, formatDateTime, toDate, winnersAt } from '../../constants/rewards';
import { allowsMultipleActivities, chosenActivities, eventActivities, visibilityLabel, visibilityOf } from '../../constants/eventMeta';
import { canApproveEvent, canCreateEvents } from '../../constants/roles';
import EventHero from '../../components/EventHero';
import { useAuth } from '../../context/Authcontext';
import { db } from '../../firebaseConfig';
import useNow from '../../hooks/useNow';
import { hasEventEnded, hasResultsToPublish } from '../../lib/results';
import { appAlert } from '../../lib/dialog';
import { addTicketsToBatch } from '../../lib/tickets';
import { isAnchor } from '../../lib/anchors';
import { crewAmong, isEventCrew } from '../../lib/eventCrew';
import { entryRef } from '../../lib/registrations';
import { hasLimit, isFull, saveRegistration, spotsLeft, spotsProblem } from '../../lib/capacity';
import { isLegacyTeam, teamFit, teamSizeLabel, teamSizeOf, useMyTeams } from '../../lib/teams';
import { hasGeo, openDirections, openInMaps } from '../../lib/places';
import VenueMap from '../../components/VenueMap';
import ActivityPicker, { ActivityList } from '../../components/ActivityPicker';
import { DetailInputs, DetailLines } from '../../components/ActivityDetails';
import { detailFields, detailsOf, missingDetails, packDetails } from '../../lib/activityDetails';
import useActivityPicker from '../../hooks/useActivityPicker';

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
  // The registration I'm part of (my own, or my team's) — null when not registered.
  const [myRegId, setMyRegId] = useState(null);
  const isRegistered = !!myRegId;
  const [isRegistering, setIsRegistering] = useState(false);
  const [isTeamModalVisible, setIsTeamModalVisible] = useState(false);
  const { teams: myTeams } = useMyTeams(user?.uid);
  const userTeams = myTeams.filter((t) => t.leaderId === user?.uid);
  const memberOnlyTeams = myTeams.filter((t) => t.leaderId !== user?.uid);
  const [hasCertificate, setHasCertificate] = useState(false);
  // Set when the user leaves to create a team from the team picker, so the
  // picker re-opens (with the new team in it) when they come back.
  const reopenTeamPicker = useRef(false);
  const now = useNow();
  // Activities (subcategories): the participant chooses which ones they register for.
  const [activityOpen, setActivityOpen] = useState(false);
  const [activityPick, setActivityPick] = useState([]);
  const [activityError, setActivityError] = useState('');
  const chosenRef = useRef([]); // confirmed choice, used by handleRegistration
  const [myActivities, setMyActivities] = useState([]);
  // What they will perform (song, dance type…): { [activity]: { [question]: text } }
  const [answers, setAnswers] = useState({});
  const [missing, setMissing] = useState({});
  const [myDetails, setMyDetails] = useState({}); // as saved with my registration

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

  // Am I registered (myself, or as a member of a registered team)? Live, via my event entry;
  // older registrations (made before entries existed) are found by their owner.
  const uid = user?.uid;
  useEffect(() => {
    if (!id || !uid) return undefined;
    return onSnapshot(entryRef(String(id), uid), async (snap) => {
      if (snap.exists()) { setMyRegId(snap.data().registrationId); return; }
      try {
        const legacy = await getDocs(query(collection(db, 'registrations'), where('userId', '==', uid), where('eventId', '==', String(id))));
        setMyRegId(legacy.empty ? null : legacy.docs[0].id);
      } catch {
        setMyRegId(null);
      }
    }, () => setMyRegId(null));
  }, [id, uid]);

  // The activities of my registration (shown on the event page).
  useEffect(() => {
    if (!myRegId) return undefined;
    let alive = true;
    getDoc(doc(db, 'registrations', String(myRegId)))
      .then((r) => { if (alive) { setMyActivities(r.exists() ? chosenActivities(r.data()) : []); setMyDetails(r.data()?.details || {}); } })
      .catch(() => { if (alive) setMyActivities([]); });
    return () => { alive = false; };
  }, [myRegId]);

  // My certificate (every team member and co-ordinator gets their own). An event with an activity
  // plan can give several, one per activity.
  const publishedCount = Object.keys(event?.activityResults || {}).length;
  const hasPlan = !!event?.activityPlan?.length;
  useEffect(() => {
    if (!id || !uid) return;
    if (hasPlan) {
      getDocs(query(collection(db, 'certificates'), where('userId', '==', uid), where('eventId', '==', String(id))))
        .then((s) => setHasCertificate(!s.empty))
        .catch(() => setHasCertificate(false));
      return;
    }
    Promise.all([certificateId(String(id), uid), coordinatorCertificateId(String(id), uid)]
      .map((c) => getDoc(doc(db, 'certificates', c))))
      .then((found) => setHasCertificate(found.some((c) => c.exists())))
      .catch(() => setHasCertificate(false));
  }, [id, uid, event?.resultsPublished, hasPlan, publishedCount]);

  const ended = hasEventEnded(event, now);
  const started = toDate(event?.startDate) ? toDate(event.startDate).getTime() <= now : false;
  const canPublish = !!event && !!user && event.status === 'approved' && hasResultsToPublish(event, now)
    && (canApproveEvent(user, event) || (canCreateEvents(user.role) && event.organizerId === user.uid));

  // Registration closes the moment the event starts (live events can't be joined).
  const registrationClosed = ended || started;
  const full = isFull(event);
  // Teachers / co-ordinators run the event, so they can't take part in it (see lib/eventCrew.js).
  const onCrew = isEventCrew(user, event);
  const hosting = event?.status === 'approved' && isAnchor(user, event); // see lib/anchors.js
  // Event with an activity plan: activities are joined one by one, each alone or with a team.
  const picker = useActivityPicker({ event, user, teams: userTeams, closed: registrationClosed || onCrew });
  const ticketId = picker.planned ? `${event.id}_${uid}` : myRegId;

  // --- REGISTRATION HANDLERS ---
  const offered = eventActivities(event);
  const multiActivity = allowsMultipleActivities(event);

  // After the activities are chosen: pick a team (team events) or register.
  const continueRegister = () => {
    if (event.type === 'Team') setIsTeamModalVisible(true);
    else handleRegistration(null);
  };

  const handleRegisterPress = () => {
    if (registrationClosed || full || onCrew) return;
    if (picker.planned) { picker.start(); return; }
    if (offered.length > 1 || detailFields(offered[0]).length) {
      // Keep an earlier choice (e.g. they cancelled the team picker), dropping anything no longer offered.
      setActivityPick(offered.length > 1 ? chosenRef.current.filter((a) => offered.includes(a)) : offered);
      setMissing({});
      setActivityError('');
      setActivityOpen(true);
      return;
    }
    chosenRef.current = offered; // one activity (or none): nothing to choose or fill in
    continueRegister();
  };

  const toggleActivity = (a) => {
    if (offered.length === 1) return; // always chosen, only its questions are asked
    setActivityError('');
    if (!multiActivity) { setActivityPick([a]); return; }
    setActivityPick((cur) => (cur.includes(a) ? cur.filter((x) => x !== a) : [...cur, a]));
  };

  const answer = (name, label, text) => {
    setActivityError('');
    setMissing((cur) => ({ ...cur, [name]: { ...cur[name], [label]: false } }));
    setAnswers((cur) => ({ ...cur, [name]: { ...cur[name], [label]: text } }));
  };

  const confirmActivities = () => {
    const picked = offered.filter((a) => activityPick.includes(a)); // event's order, only offered ones
    if (!picked.length) {
      setActivityError(multiActivity ? 'Choose at least one activity' : 'Choose an activity');
      return;
    }
    const empty = Object.fromEntries(picked.map((a) => [a, missingDetails(a, answers[a])]).filter(([, m]) => Object.keys(m).length));
    setMissing(empty);
    if (Object.keys(empty).length) {
      setActivityError(`Fill in the details for ${Object.keys(empty).join(', ')}`);
      return;
    }
    chosenRef.current = multiActivity ? picked : picked.slice(0, 1);
    setActivityOpen(false);
    // Let the sheet close before the next sheet / dialog opens (iOS can't show two at once).
    setTimeout(continueRegister, Platform.OS === 'ios' ? 450 : 150);
  };

  // One registration per event per person:
  //   registrations/{eventId}_{myUid}  — the registration (for a team: every member's account)
  //   eventEntries/{eventId}_{uid}     — one per person, so nobody is registered twice
  // Events with a participant limit also count the spots taken (see lib/capacity.js).
  // Then the QR ticket (one per registration; a team ticket admits the whole team).
  // Create / edit a team with this event's team size applied.
  const teamScreenParams = (extra = {}) => {
    const { min, max } = teamSizeOf(event);
    return { ...extra, maxSize: String(max), minSize: String(min), eventName: event.title || '' };
  };

  const handleRegistration = async (team, { skipPendingCheck = false } = {}) => {
    if (registrationClosed) {
      setIsTeamModalVisible(false);
      appAlert('Registration closed', started && !ended ? 'This event has already started, so no one can join it now.' : 'This event has ended.');
      return;
    }
    const pending = team?.invites || [];
    if (team && !isLegacyTeam(team)) {
      const fit = teamFit(team, event);
      if (!fit.ok) {
        setIsTeamModalVisible(false);
        const waiting = fit.tooSmall && pending.length
          ? `\n\n${pending.length} invitation${pending.length !== 1 ? 's are' : ' is'} still waiting. Invited people count once they accept.`
          : '';
        appAlert(
          "Team size doesn't match",
          `"${team.teamName}" has ${fit.count} member${fit.count !== 1 ? 's' : ''}. This event allows ${teamSizeLabel(event).toLowerCase()}.\n\n${fit.reason}${waiting}`,
          [
            { text: 'OK', style: 'cancel' },
            { text: 'Edit team', onPress: () => { reopenTeamPicker.current = true; router.push({ pathname: '/createTeam', params: teamScreenParams({ id: team.id }) }); } },
          ],
          { type: 'warning' },
        );
        return;
      }
    }
    const crewIds = crewAmong(event, team ? team.memberIds || [] : [user.uid]);
    if (crewIds.length) {
      setIsTeamModalVisible(false);
      const names = crewIds.map((c) => (c === user.uid ? 'You' : (team?.members || []).find((m) => m.uid === c)?.name || 'A member'));
      appAlert('Event team can\'t take part', `Teachers and co-ordinators of an event can't register for it. On this event's team: ${names.join(', ')}.${team && !crewIds.includes(user.uid) ? '\n\nRemove them from your team, then register again.' : ''}`, undefined, { type: 'warning' });
      return;
    }
    const noRoom = team && isLegacyTeam(team) ? null : spotsProblem(event, team ? team.memberIds.length : 1);
    if (noRoom) {
      setIsTeamModalVisible(false);
      appAlert(noRoom.title, noRoom.message, undefined, { type: 'warning' });
      return;
    }
    if (team && !isLegacyTeam(team) && pending.length && !skipPendingCheck) {
      setIsTeamModalVisible(false);
      const names = pending.map((p) => p.name).filter(Boolean);
      appAlert('Invitations not accepted yet', `${names.slice(0, 4).join(', ')}${names.length > 4 ? ` and ${names.length - 4} more` : ''} ${pending.length !== 1 ? "haven't" : "hasn't"} accepted the invitation to "${team.teamName}". Only members who accepted will be registered, and they can't be added to this registration later.`, [
        { text: 'Wait', style: 'cancel' },
        { text: `Register ${team.memberIds.length} now`, onPress: () => handleRegistration(team, { skipPendingCheck: true }) },
      ], { type: 'warning' });
      return;
    }
    if (team && isLegacyTeam(team)) {
      setIsTeamModalVisible(false);
      appAlert('Update your team first', `Members of "${team.teamName}" must be linked to their HeckFest accounts before it can register.`, [
        { text: 'Later', style: 'cancel' },
        { text: 'Update team', onPress: () => router.push({ pathname: '/createTeam', params: teamScreenParams({ id: team.id }) }) },
      ], { type: 'warning' });
      return;
    }
    // Activities: only ones this event offers; one unless it allows several.
    const activities = offered.filter((a) => chosenRef.current.includes(a));
    const myActivityList = multiActivity ? activities : activities.slice(0, 1);
    if (offered.length > 1 && !myActivityList.length) {
      setIsTeamModalVisible(false);
      setActivityPick([]);
      setActivityError('');
      setTimeout(() => setActivityOpen(true), Platform.OS === 'ios' ? 450 : 150);
      return;
    }
    setIsRegistering(true);
    setIsTeamModalVisible(false);
    const registrationId = certificateId(event.id, user.uid);
    const memberIds = team ? team.memberIds : [user.uid];
    const teamMembers = team ? (team.members || []).map((m) => ({ uid: m.uid, name: m.name || 'Member' })) : [];

    // Friendly checks first (the Firestore rules enforce the important parts).
    try {
      const taken = [];
      await Promise.all(memberIds.map(async (m) => {
        const e = await getDoc(entryRef(event.id, m));
        if (e.exists()) taken.push(m === user.uid ? 'You are' : `${teamMembers.find((x) => x.uid === m)?.name || 'A member'} is`);
      }));
      if (taken.length) {
        setIsRegistering(false);
        appAlert('Already registered', `${taken.join(', ')} already registered for this event${team ? ' (individually or with another team)' : ''}.`, undefined, { type: 'warning' });
        return;
      }
      if (team && visibilityOf(event) === 'org') {
        const outsiders = [];
        await Promise.all(memberIds.map(async (m) => {
          const u = await getDoc(doc(db, 'users', m));
          if (!u.exists() || u.data().orgId !== event.orgId) outsiders.push(teamMembers.find((x) => x.uid === m)?.name || 'A member');
        }));
        if (outsiders.length) {
          setIsRegistering(false);
          appAlert('Members only event', `Only members of ${event.orgName} can take part. Not a member: ${outsiders.join(', ')}.`, undefined, { type: 'warning' });
          return;
        }
      }
    } catch {
      // continue — the server checks again
    }

    const registration = {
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
      memberIds,
      ...(team ? { teamId: team.id, teamName: team.teamName, teamMembers } : {}),
      ...(myActivityList.length ? { activities: myActivityList } : {}),
      ...packDetails(myActivityList, answers),
    };
    try {
      await saveRegistration({ event, registrationId, registration });
    } catch (error) {
      if (error.problem) appAlert(error.problem.title, error.problem.message, undefined, { type: 'warning' });
      else appAlert('Could not register', error.code === 'permission-denied'
        ? 'You or a team member may already be registered or be on the event team, the team changed, or registration for this event is closed.'
        : 'Registration failed. Please check your connection and try again.', undefined, { type: 'error' });
      setIsRegistering(false);
      return;
    }

    // Entry ticket. If this fails the registration still stands — the ticket screen
    // creates it on first open.
    try {
      const batch = writeBatch(db);
      await addTicketsToBatch(batch, { event, registration: { ...registration, id: registrationId }, user });
      await batch.commit();
    } catch {
      // retried from the ticket screen
    }
    setIsRegistering(false);
    setMyActivities(myActivityList);
    setMyDetails(registration.details || {});
    const forWhat = offered.length > 1 && myActivityList.length ? `\n\nActivit${myActivityList.length !== 1 ? 'ies' : 'y'}: ${myActivityList.join(', ')}` : '';
    appAlert(
      'Registered 🎉',
      (team
        ? `Team "${team.teamName}" is registered! All ${memberIds.length} members can open the team QR ticket from their own phone.`
        : 'You have registered for this event! Show your QR ticket at the entrance.') + forWhat,
      [{ text: 'Later', style: 'cancel' }, { text: team ? 'View team ticket' : 'View ticket', onPress: () => router.push(`/tickets/${registrationId}`) }],
      { type: 'success' },
    );
  };

  // Website: same data and actions, drawn for wide screens (see web/).
  if (Platform.OS === 'web') {
    const EventDetailsWeb = require('../../web/EventDetails').default;
    return (
      <EventDetailsWeb
        user={user} event={event} loading={loading} ended={ended} started={started} left={spotsLeft(event)}
        isRegistered={isRegistered} isRegistering={isRegistering} myRegId={ticketId} myActivities={myActivities}
        blocked={registrationClosed || full || onCrew}
        registerLabel={onCrew ? 'You are on the event team' : ended ? 'Registration closed' : started ? 'Registration closed, event is live' : full ? 'Event full' : 'Register for event'}
        onRegister={handleRegisterPress} picker={picker} canPublish={canPublish} hosting={hosting} hasCertificate={hasCertificate}
        offered={offered} multiActivity={multiActivity} activityOpen={activityOpen} activityPick={activityPick} activityError={activityError}
        answers={answers} missing={missing} answer={answer} myDetails={myDetails}
        toggleActivity={toggleActivity} confirmActivities={confirmActivities} closeActivities={() => setActivityOpen(false)}
        teamOpen={isTeamModalVisible} closeTeams={() => setIsTeamModalVisible(false)} userTeams={userTeams} memberOnlyTeams={memberOnlyTeams}
        registerTeam={(t) => handleRegistration(t)}
        createTeam={() => { setIsTeamModalVisible(false); reopenTeamPicker.current = true; router.push({ pathname: '/createTeam', params: teamScreenParams() }); }}
      />
    );
  }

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
  const size = teamSizeOf(event);
  const left = spotsLeft(event);
  const registerLabel = isRegistered ? 'Already Registered' : onCrew ? 'You are on the event team' : ended ? 'Registration Closed' : started ? 'Registration Closed — Event is Live' : full ? 'Event Full' : 'Register for Event';

  return (
    <SafeAreaView style={styles.container} edges={['left', 'right']}>
      {header}
      <ScrollView contentContainerStyle={styles.scrollContainer} showsVerticalScrollIndicator={false}>
        {event.status !== 'approved' && (
          <View style={[styles.statusBanner, { backgroundColor: event.status === 'rejected' ? Brand.errorBg : Brand.warningSoft }]}>
            <Ionicons name={event.status === 'rejected' ? 'close-circle-outline' : 'time-outline'} size={18} color={event.status === 'rejected' ? Brand.error : Brand.warning} />
            <Text style={[styles.statusText, { color: event.status === 'rejected' ? Brand.error : Brand.warning }]}>
              {event.status === 'rejected' ? 'This event was rejected by an admin.' : 'Awaiting approval from an Organisation Admin.'}
            </Text>
          </View>
        )}

        <EventHero event={event} size={size} ended={ended} started={started} />

        {event.resultsPublished && !picker.planned && (
          <View style={styles.sectionCard}>
            <Text style={styles.detailsTitle}>🏆 Results</Text>
            {[1, 2, 3].filter((p) => winnersAt(results, p).length).length === 0 ? (
              <Text style={styles.description}>Results are out — all participants received participation certificates.</Text>
            ) : [1, 2, 3].filter((p) => winnersAt(results, p).length).map((p) => {
              const winners = winnersAt(results, p);
              return (
                <View key={p} style={[styles.winnerRow, { backgroundColor: POSITION_META[p].bg }]}>
                  <Text style={{ fontSize: 22 }}>{POSITION_META[p].medal}</Text>
                  <View style={{ marginLeft: 10, flex: 1 }}>
                    <Text style={[styles.winnerPos, { color: POSITION_META[p].color, marginTop: 0 }]}>
                      {POSITION_META[p].label}{winners.length > 1 ? ` · ${winners.length} winners` : ''}
                    </Text>
                    {winners.map((w, i) => (
                      <View key={w.regId || i} style={i > 0 && styles.winnerNext}>
                        <Text style={styles.winnerName}>
                          {w.teamName ? `Team ${w.teamName}` : w.name}
                          {w.userId === user?.uid || (w.memberIds || []).includes(user?.uid) ? ' (you)' : ''}
                        </Text>
                        {w.teamName && (w.memberNames || []).length ? (
                          <Text style={styles.winnerMembers}>{w.memberNames.join(' · ')}</Text>
                        ) : null}
                      </View>
                    ))}
                  </View>
                </View>
              );
            })}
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

        {picker.planned && (
          <View style={styles.sectionCard}>
            <Text style={styles.detailsTitle}>Activities</Text>
            <ActivityList event={event} rows={picker.rows} uid={uid} />
            {hasCertificate && (
              <TouchableOpacity style={styles.certLink} onPress={() => router.push('/myCertificates')}>
                <Ionicons name="ribbon" size={16} color={Brand.primary} />
                <Text style={styles.certLinkText}>View my certificates</Text>
              </TouchableOpacity>
            )}
          </View>
        )}

        {!picker.planned && offered.length > 0 && (
          <View style={styles.sectionCard}>
            <Text style={styles.detailsTitle}>Activities</Text>
            <Text style={styles.activityNote}>
              {isRegistered && myActivities.length
                ? `You registered for ${myActivities.length === 1 ? 'this activity' : 'these activities'}:`
                : offered.length === 1 ? 'This event has one activity.'
                  : multiActivity ? 'Choose one or more when you register.' : 'Choose one when you register.'}
            </Text>
            <View style={styles.activityWrap}>
              {offered.map((a) => {
                const mine = isRegistered && myActivities.includes(a);
                const dim = isRegistered && myActivities.length > 0 && !mine;
                return (
                  <View key={a} style={[styles.activityChip, mine && styles.activityChipMine, dim && { opacity: 0.45 }]}>
                    {mine ? <Ionicons name="checkmark-circle" size={14} color={Brand.success} /> : null}
                    <Text style={[styles.activityChipText, mine && { color: Brand.success }]}>{a}</Text>
                  </View>
                );
              })}
            </View>
            {isRegistered ? myActivities.map((a) => <DetailLines key={a} items={detailsOf({ details: myDetails }, a).map((d) => ({ ...d, label: d.key }))} />) : null}
          </View>
        )}

        {hasGeo(event) && (
          <View style={styles.sectionCard}>
            <Text style={styles.detailsTitle}>Venue</Text>
            <VenueMap geo={event.geo} height={170} onPress={() => openInMaps(event.geo, event.location)} />
            <View style={styles.venueRow}>
              <Ionicons name="location" size={18} color={Brand.accent} />
              <View style={{ flex: 1 }}>
                <Text style={styles.venueName}>{event.location || 'Event venue'}</Text>
                {event.geo.address ? <Text style={styles.venueAddress} numberOfLines={3}>{event.geo.address}</Text> : null}
              </View>
            </View>
            <View style={styles.venueActions}>
              <TouchableOpacity style={[styles.venueBtn, styles.venueBtnPrimary]} onPress={() => openDirections(event.geo).catch(() => appAlert('Could not open maps', 'No maps app or browser was found.', undefined, { type: 'error' }))} activeOpacity={0.85}>
                <Ionicons name="navigate" size={17} color="#fff" />
                <Text style={[styles.venueBtnText, { color: '#fff' }]}>Directions</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.venueBtn} onPress={() => openInMaps(event.geo, event.location)} activeOpacity={0.85}>
                <Ionicons name="map-outline" size={17} color={Brand.primary} />
                <Text style={styles.venueBtnText}>Open in Maps</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        <View style={styles.sectionCard}>
          <Text style={styles.detailsTitle}>Event Details</Text>
          <DetailRow icon="cash-outline" label="Fee" value={event.fee > 0 ? `₹${event.fee}` : 'Free'} color={Brand.success} bg={Brand.successSoft} />
          <DetailRow icon="location-outline" label="Location" value={event.location || '—'} color={Brand.accentText} bg={Brand.accentSoft} />
          <DetailRow icon="people-outline" label="Type" value={picker.planned ? `${picker.rows.length} activities` : event.type === 'Team' ? `Team · ${teamSizeLabel(event)}` : event.type} color={Brand.violet} bg={Brand.violetSoft} />
          {hasLimit(event) ? <DetailRow icon="body-outline" label="Max participants" value={left === null ? String(event.maxParticipants) : `${event.maxParticipants} · ${left === 0 ? 'Full' : `${left} spot${left !== 1 ? 's' : ''} left`}`} color={Brand.info} bg={Brand.infoSoft} /> : null}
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
        {hosting && (
          <TouchableOpacity style={styles.addButton} onPress={() => router.push(`/anchor/${event.id}`)} activeOpacity={0.85}>
            <Ionicons name="mic-outline" size={19} color={Brand.primary} />
            <Text style={styles.addText}>Open anchor list</Text>
          </TouchableOpacity>
        )}
        {event.status === 'approved' && isRegistered && (
          <TouchableOpacity
            style={styles.ticketButton}
            onPress={() => router.push(`/tickets/${ticketId}`)}
            activeOpacity={0.85}
          >
            <Ionicons name="qr-code-outline" size={20} color={Brand.onPrimary} />
            <Text style={styles.registerButtonText}>{event.type === 'Team' && !picker.planned ? 'View Team Tickets' : 'View My Ticket'}</Text>
          </TouchableOpacity>
        )}
        {event.status === 'approved' && isRegistered && picker.planned && picker.canAdd && (
          <TouchableOpacity style={styles.addButton} onPress={picker.start} activeOpacity={0.85}>
            <Ionicons name="add" size={19} color={Brand.primary} />
            <Text style={styles.addText}>Join more activities</Text>
          </TouchableOpacity>
        )}
        {event.status === 'approved' && !isRegistered && (
          <TouchableOpacity
            style={[styles.registerButton, (isRegistered || isRegistering || registrationClosed || full || onCrew) && styles.disabledButton, isRegistered && styles.registeredButton]}
            onPress={handleRegisterPress}
            disabled={isRegistered || isRegistering || registrationClosed || full || onCrew}
            activeOpacity={0.85}
          >
            {isRegistering ? (
              <ActivityIndicator color={Brand.onPrimary} />
            ) : (
              <View style={styles.registerButtonContent}>
                <Ionicons name={isRegistered ? 'checkmark-circle' : onCrew ? 'people' : registrationClosed || full ? 'lock-closed' : 'ticket-outline'} size={20} color={isRegistered ? Brand.success : Brand.onPrimary} />
                <Text style={[styles.registerButtonText, isRegistered && { color: Brand.success }]}>{registerLabel}</Text>
              </View>
            )}
          </TouchableOpacity>
        )}
      </View>

      {picker.planned ? <ActivityPicker picker={picker} /> : null}

      {/* --- ACTIVITY SELECTION SHEET --- */}
      <Modal animationType="slide" transparent visible={activityOpen} onRequestClose={() => setActivityOpen(false)}>
        <KeyboardAvoidingView style={styles.modalContainer} behavior="padding">
          <TouchableOpacity style={{ flex: 1 }} activeOpacity={1} onPress={() => setActivityOpen(false)} accessibilityLabel="Close" />
          <View style={[styles.modalContent, { paddingBottom: 24 + insets.bottom, maxHeight: '92%' }]}>
            <View style={styles.modalHandle} />
            <Text style={styles.modalTitle}>{offered.length === 1 ? 'Tell us what you will perform' : `Choose ${multiActivity ? 'activities' : 'an activity'}`}</Text>
            <Text style={styles.modalSubtitle}>
              {offered.length === 1 ? 'The organiser needs this to plan the programme.' : multiActivity ? 'Select every activity you want to take part in.' : 'Select the activity you want to take part in.'}
              {event.type === 'Team' ? ' It applies to your whole team.' : ''}
            </Text>
            <FlatList
              data={offered}
              keyExtractor={(a) => a}
              style={{ maxHeight: 420, flexShrink: 1 }}
              keyboardShouldPersistTaps="handled"
              renderItem={({ item }) => {
                const on = activityPick.includes(item);
                return (
                  <View>
                  <TouchableOpacity
                    style={[styles.activityRow, on && styles.activityRowOn]}
                    onPress={() => toggleActivity(item)}
                    activeOpacity={0.8}
                    accessibilityRole={multiActivity ? 'checkbox' : 'radio'}
                    accessibilityState={{ checked: on }}
                  >
                    <View style={styles.teamIcon}><Ionicons name="layers-outline" size={17} color={Brand.primary} /></View>
                    <Text style={[styles.teamName, { flex: 1 }]} numberOfLines={2}>{item}</Text>
                    <Ionicons
                      name={multiActivity ? (on ? 'checkbox' : 'square-outline') : (on ? 'radio-button-on' : 'radio-button-off')}
                      size={21}
                      color={on ? Brand.primary : Brand.placeholder}
                    />
                  </TouchableOpacity>
                  {on ? <View style={styles.activityAsk}><DetailInputs activity={item} values={answers[item]} missing={missing[item]} onChange={answer} team={event.type === 'Team'} /></View> : null}
                  </View>
                );
              }}
            />
            {activityError ? <Text style={styles.activityError}>{activityError}</Text> : null}
            <TouchableOpacity style={[styles.modalButton, !activityPick.length && { opacity: 0.5 }]} onPress={confirmActivities}>
              <Ionicons name={event.type === 'Team' ? 'people' : 'ticket-outline'} size={18} color={Brand.onPrimary} />
              <Text style={styles.modalButtonText}>
                {event.type === 'Team' ? 'Continue to team' : 'Register'}{activityPick.length > 1 ? ` · ${activityPick.length} activities` : ''}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.modalButton, styles.cancelButton]} onPress={() => setActivityOpen(false)}>
              <Text style={[styles.modalButtonText, styles.cancelButtonText]}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* --- TEAM SELECTION MODAL --- */}
      <Modal animationType="slide" transparent visible={isTeamModalVisible} onRequestClose={() => setIsTeamModalVisible(false)}>
        <View style={styles.modalContainer}>
          <View style={[styles.modalContent, { paddingBottom: 30 + insets.bottom }]}>
            <View style={styles.modalHandle} />
            <Text style={styles.modalTitle}>Select a Team</Text>
            <Text style={styles.modalSubtitle}>Choose which of your teams to register. Every member gets the team ticket, and their own certificate and points.</Text>
            <View style={styles.sizeNote}>
              <Ionicons name="people-circle-outline" size={18} color={Brand.primary} />
              <Text style={styles.sizeNoteText}>This event: {teamSizeLabel(event).toLowerCase()} (leader included)</Text>
            </View>
            {userTeams.length > 0 ? (
              <FlatList
                data={userTeams}
                keyExtractor={(item) => item.id}
                style={{ maxHeight: 280 }}
                renderItem={({ item }) => {
                  const legacy = isLegacyTeam(item);
                  const fit = legacy ? { ok: true } : teamFit(item, event);
                  return (
                    <TouchableOpacity style={[styles.teamItem, !fit.ok && styles.teamItemOff]} onPress={() => handleRegistration(item)}>
                      <View style={[styles.teamIcon, !fit.ok && { backgroundColor: Brand.surfaceAlt }]}>
                        <Ionicons name={fit.ok ? 'people' : 'alert-circle'} size={18} color={fit.ok ? Brand.primary : Brand.warning} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.teamName, !fit.ok && { color: Brand.textMuted }]}>{item.teamName}</Text>
                        {legacy ? (
                          <Text style={[styles.teamMembers, { color: Brand.warning }]} numberOfLines={1}>Update members to register this team</Text>
                        ) : (
                          <Text style={styles.teamMembers} numberOfLines={1}>
                            {(item.members || []).length} member{(item.members || []).length !== 1 ? 's' : ''}
                            {` · ${(item.members || []).map((m) => m.name).join(', ')}`}
                          </Text>
                        )}
                        {!legacy && !fit.ok ? (
                          <Text style={[styles.teamMembers, { color: Brand.error }]} numberOfLines={2}>{fit.reason}</Text>
                        ) : null}
                        {!legacy && (item.invites || []).length ? (
                          <Text style={[styles.teamMembers, { color: Brand.warning }]} numberOfLines={1}>
                            {(item.invites || []).length} invitation{(item.invites || []).length !== 1 ? 's' : ''} not accepted yet
                          </Text>
                        ) : null}
                      </View>
                      {fit.ok && !legacy ? (
                        <View style={styles.fitPill}><Text style={styles.fitPillText}>FITS</Text></View>
                      ) : null}
                      <Ionicons name="chevron-forward" size={18} color={Brand.placeholder} />
                    </TouchableOpacity>
                  );
                }}
              />
            ) : (
              <Text style={styles.noTeamsText}>You don&apos;t lead any team yet. Create one with other HeckFest members.</Text>
            )}
            {memberOnlyTeams.length ? (
              <Text style={styles.memberHint}>
                You are a member of {memberOnlyTeams.map((t) => t.teamName).join(', ')}. Only a team&apos;s leader can register it.
              </Text>
            ) : null}
            <TouchableOpacity style={styles.modalButton} onPress={() => { setIsTeamModalVisible(false); reopenTeamPicker.current = true; router.push({ pathname: '/createTeam', params: teamScreenParams() }); }}>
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
  winnerRow: { flexDirection: 'row', alignItems: 'flex-start', padding: 12, borderRadius: Radius.md, marginBottom: 8 },
  winnerName: { fontSize: 15.5, fontWeight: '700', color: Brand.text },
  winnerPos: { fontSize: 12.5, fontWeight: '700', marginTop: 1 },
  certLink: { flexDirection: 'row', alignItems: 'center', marginTop: 6 },
  certLinkText: { color: Brand.primary, fontWeight: '700', marginLeft: 6 },
  // In normal flow (not absolute) so the screen's bottom safe area keeps it above the phone's
  // navigation buttons.
  ticketButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', backgroundColor: Brand.success, paddingVertical: 15, borderRadius: Radius.md },
  addButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: Brand.primarySoft, paddingVertical: 13, borderRadius: Radius.md },
  addText: { color: Brand.primary, fontWeight: '700', fontSize: 15.5 },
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
  teamItemOff: { backgroundColor: Brand.surfaceAlt, borderStyle: 'dashed' },
  fitPill: { backgroundColor: Brand.successSoft, paddingHorizontal: 7, paddingVertical: 3, borderRadius: Radius.pill, marginRight: 6 },
  fitPillText: { color: Brand.success, fontSize: 10, fontWeight: '800', letterSpacing: 0.5 },
  sizeNote: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'center', backgroundColor: Brand.primarySoft, paddingHorizontal: 12, paddingVertical: 7, borderRadius: Radius.pill, marginBottom: 14, marginTop: -4 },
  sizeNoteText: { color: Brand.primaryDark, fontSize: 13, fontWeight: '700' },
  venueRow: { flexDirection: 'row', gap: 8, marginTop: 12 },
  venueName: { fontSize: 15, fontWeight: '700', color: Brand.text },
  venueAddress: { fontSize: 13, color: Brand.textSubtle, marginTop: 2, lineHeight: 18 },
  venueActions: { flexDirection: 'row', gap: 10, marginTop: 14 },
  venueBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 12, borderRadius: Radius.md, backgroundColor: Brand.primarySoft },
  venueBtnPrimary: { backgroundColor: Brand.primary },
  venueBtnText: { fontSize: 14.5, fontWeight: '700', color: Brand.primary },
  teamIcon: { width: 36, height: 36, borderRadius: 10, backgroundColor: Brand.primarySoft, alignItems: 'center', justifyContent: 'center', marginRight: 12 },
  teamName: { fontSize: 16, fontWeight: '600', color: Brand.text },
  teamMembers: { fontSize: 12.5, color: Brand.textSubtle, marginTop: 2 },
  winnerMembers: { fontSize: 12.5, color: Brand.textMuted, marginTop: 2 },
  winnerNext: { marginTop: 6, paddingTop: 6, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(0,0,0,0.08)' },
  memberHint: { fontSize: 12.5, color: Brand.textSubtle, textAlign: 'center', marginTop: 4, marginBottom: 6 },
  noTeamsText: { textAlign: 'center', fontSize: 15, color: Brand.textSubtle, marginVertical: 20 },
  modalButton: { flexDirection: 'row', justifyContent: 'center', backgroundColor: Brand.primary, padding: 15, borderRadius: Radius.md, alignItems: 'center', marginTop: 10 },
  modalButtonText: { color: Brand.onPrimary, fontSize: 16, fontWeight: '700', marginLeft: 4 },
  cancelButton: { backgroundColor: Brand.surfaceAlt },
  cancelButtonText: { color: Brand.textMuted, marginLeft: 0 },
  activityNote: { fontSize: 13, color: Brand.textSubtle, marginTop: -4, marginBottom: 10 },
  activityWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  activityChip: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 12, paddingVertical: 7, borderRadius: Radius.pill, backgroundColor: Brand.primarySoft },
  activityChipMine: { backgroundColor: Brand.successSoft },
  activityChipText: { fontSize: 13, fontWeight: '700', color: Brand.primary },
  activityRow: { flexDirection: 'row', alignItems: 'center', padding: 12, borderRadius: Radius.md, borderWidth: 1.5, borderColor: Brand.border, marginBottom: 8 },
  activityRowOn: { borderColor: Brand.primary, backgroundColor: Brand.primarySoft },
  activityAsk: { marginTop: -4, marginBottom: 14, paddingHorizontal: 4 },
  activityError: { color: Brand.error, fontSize: 13, fontWeight: '600', textAlign: 'center', marginTop: 4 },
});

export default EventDetailScreen;
