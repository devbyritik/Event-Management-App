// Create Event (Head / Org Admin / System Admin) or Request Event (User).
//
//  Every event belongs to the organisation of the staff member who creates it
//  (orgId '' = platform event, created by a System Admin / staff without org).
//  - User (in an org)   → request goes to their department Head (+ Org Admin).
//  - External user      → can't request events; asked to join their organisation first.
//  - Head               → event waits for THEIR Organisation Admin's approval; the Org Admin
//                         decides the audience (members only / everyone) while approving.
//  - Org Admin          → own-organisation event, live immediately; picks the audience and
//                         "featured" in the form (featured is on by default for events open to everyone).
//  - System Admin       → platform event (no organisation), live immediately, always public.
//  - Opened with ?requestId=… by a reviewer → form is pre-filled from that
//    request, and submitting creates the event and marks the request accepted.
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { LinearGradient } from 'expo-linear-gradient';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { addDoc, collection, doc, getDoc, serverTimestamp, updateDoc } from 'firebase/firestore';
import * as ImageManipulator from 'expo-image-manipulator';
import { getDownloadURL, ref } from 'firebase/storage';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import ActivityPlanEditor from '../components/ActivityPlanEditor';
import ChipSelect from '../components/ChipSelect';
import DateTimeField from '../components/DateTimeField';
import FeatureToggle from '../components/FeatureToggle';
import LocationPicker from '../components/LocationPicker';
import { useOrganization } from '../lib/organizations';
import SelectSheet from '../components/SelectSheet';
import Stepper from '../components/Stepper';
import VenueMap from '../components/VenueMap';
import { Brand, Radius } from '../constants/brand';
import { CATEGORIES, MAX_ACTIVITIES, MAX_ACTIVITY_LENGTH, activityOptions, cleanActivities } from '../constants/eventMeta';
import { toDate } from '../constants/rewards';
import { canApproveEvent, canCreateEvents, normalizeRole } from '../constants/roles';
import { useAuth } from '../context/Authcontext';
import { db, storage } from '../firebaseConfig';
import { isMultiDay, planErrors, planToForm, planToSave, syncPlan } from '../lib/activityPlan';
import { uploadLocalImage } from '../lib/profilePhoto';
import { appAlert } from '../lib/dialog';
import { hasGeo, orgPlace, toGeo } from '../lib/places';
import { MAX_TEAM } from '../lib/teams';

const at = (daysFromNow, hour) => {
  const d = new Date();
  d.setDate(d.getDate() + daysFromNow);
  d.setHours(hour, 0, 0, 0);
  return d;
};

// Labelled text input with error + optional character counter.
function Field({ label, error, hint, max, value, style, inputStyle, onFocus, onBlur, ...props }) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={[{ marginBottom: 14 }, style]}>
      <View style={styles.fieldLabelRow}>
        <Text style={styles.label}>{label}</Text>
        {max ? <Text style={styles.counter}>{(value || '').length}/{max}</Text> : null}
      </View>
      <TextInput
        style={[styles.input, focused && styles.inputFocused, error && { borderColor: Brand.error }, inputStyle]}
        onFocus={(e) => { setFocused(true); onFocus?.(e); }}
        onBlur={(e) => { setFocused(false); onBlur?.(e); }}
        placeholderTextColor={Brand.placeholder}
        selectionColor={Brand.primary}
        value={value}
        maxLength={max}
        {...props}
      />
      {error ? <Text style={styles.error}>{error}</Text> : hint ? <Text style={styles.hint}>{hint}</Text> : null}
    </View>
  );
}

// One-tap team sizes for common formats (the organiser can still adjust both numbers).
const TEAM_PRESETS = [
  { label: 'Duo', min: 2, max: 2 },
  { label: 'Trio', min: 3, max: 3 },
  { label: 'Hackathon', min: 2, max: 4 },
  { label: 'Basketball', min: 5, max: 12 },
  { label: 'Volleyball', min: 6, max: 12 },
  { label: 'Kabaddi', min: 7, max: 12 },
  { label: 'Cricket', min: 11, max: 15 },
  { label: 'Football', min: 11, max: 16 },
];

// Section heading: numbered violet badge, title and a short line under it.
function SectionHead({ n, icon, title, sub }) {
  return (
    <View style={styles.sectionHead}>
      <LinearGradient colors={['#7B5CFA', '#5B3FD9']} style={styles.sectionBadge}>
        {n ? <Text style={styles.sectionBadgeText}>{n}</Text> : <Ionicons name={icon} size={15} color="#fff" />}
      </LinearGradient>
      <View style={{ flex: 1 }}>
        <Text style={styles.sectionTitle}>{title}</Text>
        {sub ? <Text style={styles.sectionSub}>{sub}</Text> : null}
      </View>
    </View>
  );
}

// Vertical "what happens next" timeline.
function ReviewPath({ steps }) {
  return (
    <View>
      {steps.map((st, i) => (
        <View key={st.title} style={styles.pathRow}>
          <View style={{ alignItems: 'center' }}>
            <View style={[styles.pathDot, i === 0 && { backgroundColor: Brand.primary }]}>
              <Ionicons name={st.icon} size={14} color={i === 0 ? '#fff' : Brand.primary} />
            </View>
            {i < steps.length - 1 && <View style={styles.pathLine} />}
          </View>
          <View style={{ flex: 1, paddingBottom: i < steps.length - 1 ? 14 : 0 }}>
            <Text style={styles.pathTitle}>{st.title}</Text>
            <Text style={styles.pathDesc}>{st.desc}</Text>
          </View>
        </View>
      ))}
    </View>
  );
}

const OrganizeEventScreen = () => {
  const { user } = useAuth();
  const router = useRouter();
  const { requestId } = useLocalSearchParams();

  const role = normalizeRole(user?.role);
  const isStaff = canCreateEvents(role);
  const myOrgId = user?.orgId || '';
  const myOrgName = myOrgId ? (user?.orgName || '') : '';
  // Only the admin responsible for this organisation's events may publish directly.
  const autoApprove = canApproveEvent(user, { orgId: myOrgId });
  const isRequestMode = !isStaff;
  const myOrg = useOrganization(myOrgId); // its saved location is offered as the venue

  const [title, setTitle] = useState('');
  const [tagline, setTagline] = useState('');
  const [description, setDescription] = useState('');
  const [location, setLocation] = useState('');
  const [type, setType] = useState('Individual');
  // Team events: how many people (leader included) a team must / may have.
  const [minTeam, setMinTeam] = useState(2);
  const [maxTeam, setMaxTeam] = useState(4);
  // Venue pinned on the map: { lat, lng, address } or null.
  const [geo, setGeo] = useState(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pricing, setPricing] = useState('Free');
  const [fee, setFee] = useState('');
  const [maxParticipants, setMaxParticipants] = useState('');
  const [startDate, setStartDate] = useState(at(1, 10));
  const [endDate, setEndDate] = useState(at(1, 17));
  const [image, setImage] = useState(null);
  const [category, setCategory] = useState('Technical');
  // Subcategories ("activities") the event offers; participants pick from them when registering.
  const [activities, setActivities] = useState([]);
  const [activityMode, setActivityMode] = useState('single'); // 'single' | 'multiple' per participant
  // 2 or more activities: each has its own time, solo / team setting, venue and limit.
  const [plan, setPlan] = useState([]);
  const [ticketScan, setTicketScan] = useState('once'); // 'once' | 'daily' (events over several days)
  const [motivation, setMotivation] = useState('');
  const [resources, setResources] = useState('');
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  // Publishing their own event (Org Admin / System Admin) = approving it, so they choose the
  // audience and whether it is featured here. Events for everyone are featured by default.
  const [audience, setAudience] = useState(null);
  const [featureChoice, setFeatureChoice] = useState(null); // null = automatic
  const [sourceRequest, setSourceRequest] = useState(null);
  const [loadingRequest, setLoadingRequest] = useState(!!requestId && isStaff);

  // Reviewer converting a user's request → pre-fill the form.
  useEffect(() => {
    if (!requestId || !isStaff) return;
    (async () => {
      try {
        const snap = await getDoc(doc(db, 'eventRequests', String(requestId)));
        if (snap.exists()) {
          const r = { id: snap.id, ...snap.data() };
          setSourceRequest(r);
          setTitle(r.title || '');
          setTagline(r.tagline || '');
          setDescription(r.description || '');
          setLocation(r.location || '');
          setType(r.type === 'Team' ? 'Team' : 'Individual');
          if (Number.isInteger(r.minTeamSize)) setMinTeam(r.minTeamSize);
          if (Number.isInteger(r.maxTeamSize)) setMaxTeam(r.maxTeamSize);
          if (Number.isFinite(r.geo?.lat) && Number.isFinite(r.geo?.lng)) setGeo({ lat: r.geo.lat, lng: r.geo.lng, address: r.geo.address || '' });
          setPricing(r.fee > 0 ? 'Paid' : 'Free');
          setFee(r.fee > 0 ? String(r.fee) : '');
          setMaxParticipants(r.maxParticipants ? String(r.maxParticipants) : '');
          if (r.category) setCategory(r.category);
          setActivities(cleanActivities(r.activities));
          setActivityMode(r.multipleActivities === true ? 'multiple' : 'single');
          setPlan(syncPlan(planToForm(r), cleanActivities(r.activities)));
          setTicketScan(r.ticketScan === 'daily' ? 'daily' : 'once');
          if (toDate(r.startDate)) setStartDate(toDate(r.startDate));
          if (toDate(r.endDate)) setEndDate(toDate(r.endDate));
        }
      } catch (e) {
        console.error('Load request error:', e);
        appAlert('Error', 'Could not load the event request.');
      } finally {
        setLoadingRequest(false);
      }
    })();
  }, [requestId, isStaff]);

  const planned = activities.length > 1;
  // Someone requesting an event only picks its activities. Their time, solo / team setting and the
  // rest are set by the Head or admin who creates the event from the request.
  const setsPlan = planned && !isRequestMode;
  const multiDay = isMultiDay(startDate, endDate);

  const clear = (key) => errors[key] && setErrors((e) => ({ ...e, [key]: undefined }));

  // Pin a place, and name the venue after it unless a name was already typed.
  const setVenue = (p) => {
    setGeo(toGeo(p));
    if (!location.trim()) { setLocation(String(p.name || p.address).slice(0, 80)); clear('location'); }
  };
  const pinMyOrg = () => setVenue(orgPlace(myOrg, myOrgId));

  const handleImagePick = async () => {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [16, 9],
      quality: 0.7,
    });
    if (!result.canceled) setImage(result.assets[0].uri);
  };

  const findErrors = () => {
    const next = {};
    if (title.trim().length < 3) next.title = 'Give your event a title (at least 3 characters)';
    if (description.trim().length < 10) next.description = 'Describe the event (at least 10 characters)';
    if (!location.trim()) next.location = 'Where will it happen?';
    if (activities.length > MAX_ACTIVITIES) next.activities = `Up to ${MAX_ACTIVITIES} activities`;
    if (!planned && type === 'Team' && !(minTeam >= 1 && maxTeam <= MAX_TEAM && minTeam <= maxTeam)) next.teamSize = `Team size must be between 1 and ${MAX_TEAM}, minimum ≤ maximum`;
    if (pricing === 'Paid') {
      const n = Number(fee);
      if (!fee.trim() || isNaN(n) || n <= 0) next.fee = 'Enter a fee greater than 0';
    }
    if (maxParticipants.trim()) {
      const n = Number(maxParticipants);
      if (!Number.isInteger(n) || n <= 0) next.maxParticipants = 'Enter a whole number greater than 0';
    }
    if (startDate.getTime() < new Date().getTime()) next.startDate = 'Start time must be in the future';
    if (endDate.getTime() <= startDate.getTime()) next.endDate = 'End time must be after the start time';
    if (setsPlan) {
      const bad = planErrors(plan, startDate, endDate);
      if (bad) next.plan = bad;
    }
    if (!isRequestMode && autoApprove && myOrgId && !audience) next.audience = 'Choose who can see this event';
    if (isRequestMode && motivation.trim().length < 20) next.motivation = 'Tell the reviewers why this event matters (at least 20 characters)';
    return next;
  };

  const validate = () => {
    const next = findErrors();
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  // ---------- Wizard ----------
  // Same form, split into steps. "Next" checks only the current step's fields;
  // submitting still checks everything (and jumps back to the first step with a problem).
  const steps = [
    { key: 'basic', title: 'Basic info', icon: 'document-text-outline', fields: ['title', 'activities', 'description', 'location'] },
    { key: 'people', title: 'People', icon: 'people-outline', fields: ['teamSize', 'fee', 'maxParticipants'] },
    { key: 'schedule', title: 'Schedule', icon: 'calendar-outline', fields: ['startDate', 'endDate'] },
    ...(setsPlan ? [{ key: 'plan', title: 'Activities', icon: 'layers-outline', fields: ['plan'] }] : []),
    ...(isRequestMode
      ? [{ key: 'pitch', title: 'Your pitch', icon: 'bulb-outline', fields: ['motivation'] }]
      : autoApprove ? [{ key: 'audience', title: 'Audience', icon: 'megaphone-outline', fields: ['audience'] }] : []),
  ];
  const [step, setStep] = useState(0);
  const [howOpen, setHowOpen] = useState(false); // "How it works" pop-up (requests)
  const scrollRef = useRef(null);
  const cur = steps[Math.min(step, steps.length - 1)].key;
  const isLast = step >= steps.length - 1;
  const goTo = (i) => {
    setStep(i);
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  };
  const goNext = () => {
    const all = findErrors();
    const mine = Object.fromEntries(steps[step].fields.filter((f) => all[f]).map((f) => [f, all[f]]));
    setErrors(mine);
    if (Object.keys(mine).length) return;
    goTo(step + 1);
  };
  const goBack = () => { setErrors({}); goTo(step - 1); };

  const eventFields = () => ({
    title: title.trim(),
    tagline: tagline.trim(),
    description: description.trim(),
    location: location.trim(),
    geo: geo ? { lat: geo.lat, lng: geo.lng, address: String(geo.address || '').slice(0, 300) } : null,
    // Planned activities each have their own solo / team setting; 'Team' only if all need a team.
    type: isRequestMode && planned ? 'Individual' : planned ? (plan.every((a) => a.mode === 'team') ? 'Team' : 'Individual') : type,
    minTeamSize: !planned && type === 'Team' ? minTeam : null,
    maxTeamSize: !planned && type === 'Team' ? maxTeam : null,
    category,
    // [] = no activities (registration works as before).
    activities: cleanActivities(activities),
    multipleActivities: activityMode === 'multiple' && cleanActivities(activities).length > 1,
    ...(setsPlan ? { activityPlan: planToSave(plan) } : {}),
    ticketScan: multiDay ? ticketScan : 'once',
    fee: pricing === 'Paid' ? Number(fee) : 0,
    maxParticipants: maxParticipants.trim() ? Number(maxParticipants) : null,
    startDate,
    endDate,
  });

  const submitRequest = async () => {
    if (myOrgId && !user.department) {
      appAlert(
        'Department needed',
        'Requests are sent to your Department Head. Please set your department in Personal Information first.',
        [{ text: 'Cancel', style: 'cancel' }, { text: 'Open Settings', onPress: () => router.push('/accountSettings') }]
      );
      return;
    }
    await addDoc(collection(db, 'eventRequests'), {
      ...eventFields(),
      requesterId: user.uid,
      requesterName: user.fullName || '',
      requesterInstituteId: user.instituteId || '',
      motivation: motivation.trim(),
      resources: resources.trim(),
      orgId: myOrgId,
      orgName: myOrgName,
      department: myOrgId ? user.department : '',
      status: 'pending',
      createdAt: serverTimestamp(),
    });
    appAlert('Request sent', myOrgId
      ? `Your request was sent to the Head of ${user.department} at ${myOrgName}. You can track it in Event Requests.`
      : 'Your request was sent to the platform admins. You can track it in Event Requests.');
    router.back();
  };

  // visibility: decided by the Org Admin when publishing their own event; Heads' events
  // stay 'org' until the Org Admin chooses while approving; platform events are public.
  const submitEvent = async (visibility = myOrgId ? 'org' : 'public', featured = false) => {
    // Poster upload is optional: if Storage fails (e.g. billing disabled),
    // the event is still created and shows a placeholder instead.
    let imageUrl = null;
    let posterFailed = false;
    if (image) {
      try {
        // Read the picture straight from the phone (fetch() of a local file returned
        // "File not found", which was then uploaded instead of the poster). As a JPEG,
        // at most 1600 px wide, so it stays well under the 5 MB limit in storage.rules.
        let poster = await ImageManipulator.manipulateAsync(image, [], { compress: 0.85, format: ImageManipulator.SaveFormat.JPEG });
        if (poster.width > 1600) {
          poster = await ImageManipulator.manipulateAsync(poster.uri, [{ resize: { width: 1600 } }], { compress: 0.85, format: ImageManipulator.SaveFormat.JPEG });
        }
        const path = `events/${new Date().getTime()}-${user.uid}`;
        await uploadLocalImage(path, poster.uri, 'image/jpeg');
        imageUrl = await getDownloadURL(ref(storage, path));
      } catch (e) {
        console.warn('Poster upload failed:', e);
        posterFailed = true;
      }
    }

    const eventRef = await addDoc(collection(db, 'events'), {
      ...eventFields(),
      ...(maxParticipants.trim() ? { registeredCount: 0 } : {}), // spots taken, see lib/capacity.js
      image: imageUrl,
      organizerId: user.uid,
      organizerName: user.fullName || '',
      organizerRole: role,
      department: user.department || '',
      orgId: myOrgId,
      orgName: myOrgName,
      visibility: myOrgId ? visibility : 'public',
      status: autoApprove ? 'approved' : 'pending',
      isFeatured: autoApprove && featured,
      resultsPublished: false,
      requestId: sourceRequest?.id || null,
      requestedBy: sourceRequest?.requesterId || null,
      requestedByName: sourceRequest?.requesterName || null,
      createdAt: serverTimestamp(),
    });

    if (sourceRequest) {
      await updateDoc(doc(db, 'eventRequests', sourceRequest.id), {
        status: 'accepted',
        eventId: eventRef.id,
        reviewedBy: user.uid,
        reviewedByName: user.fullName || '',
        reviewedAt: serverTimestamp(),
      });
    }

    const msg = autoApprove
      ? (myOrgId && visibility === 'org' ? `Your event is live for ${myOrgName} members.` : 'Your event is live in Discover for everyone.')
        + (featured ? ' It is featured on the dashboard until it ends.' : '')
      : `Your event was sent to the Organisation Admin of ${myOrgName || 'your organisation'} for approval.`;
    appAlert('Event created', posterFailed ? `${msg}\n\nThe poster could not be uploaded, so a placeholder will be shown.` : msg);
    router.back();
  };

  const handleSubmit = async () => {
    if (!user) return;
    if (!validate()) {
      const all = findErrors();
      const bad = steps.findIndex((st) => st.fields.some((f) => all[f]));
      if (bad >= 0 && bad !== step) goTo(bad);
      appAlert('Check the form', 'Some fields need your attention.');
      return;
    }
    runSubmit();
  };

  // Audience + featured for an event that is published (approved) right away.
  const publishVisibility = myOrgId ? (audience || 'org') : 'public';
  const publishFeatured = featureChoice ?? (publishVisibility === 'public' && (!myOrgId || !!audience));

  const runSubmit = async () => {
    setSubmitting(true);
    try {
      if (isRequestMode) await submitRequest();
      else if (autoApprove) await submitEvent(publishVisibility, publishFeatured);
      else await submitEvent();
    } catch (error) {
      console.error('Submit error:', error);
      appAlert('Error', 'Could not submit. Please try again.\n\n' + (error.message || ''));
    } finally {
      setSubmitting(false);
    }
  };

  // Users who don't belong to a registered organisation can't request events.
  if (isRequestMode && !myOrgId) {
    return (
      <View style={styles.blocked}>
        <View style={styles.blockedIcon}><Ionicons name="business-outline" size={34} color={Brand.primary} /></View>
        <Text style={styles.blockedTitle}>Join your organisation first</Text>
        <Text style={styles.blockedText}>
          Event requests go to the Department Head of your college, school or company. You are signed up as an
          external user, so there is no Head to send it to. You can still join events from every organisation in Discover.
        </Text>
        <TouchableOpacity style={styles.blockedBtn} onPress={() => router.replace('/joinOrganization')} activeOpacity={0.85}>
          <Ionicons name="enter-outline" size={18} color="#fff" />
          <Text style={styles.blockedBtnText}>Join an organisation</Text>
        </TouchableOpacity>
      </View>
    );
  }

  if (loadingRequest) {
    return <View style={styles.centered}><ActivityIndicator size="large" color={Brand.primary} /></View>;
  }

  const banner = isRequestMode
    ? { icon: 'paper-plane-outline', color: Brand.info, bg: Brand.infoSoft, text: user?.department ? `Your request will be sent to the Head of ${user.department} at ${myOrgName}.` : 'Set your department in Personal Information so your request reaches the right Head.' }
    : autoApprove
      ? { icon: 'flash-outline', color: Brand.success, bg: Brand.successSoft, text: myOrgId ? `As the Organisation Admin, your event goes live immediately — choose its audience and whether to feature it below.` : 'As a System Admin, your platform event goes live immediately for everyone — you can feature it below.' }
      : myOrgId
        ? { icon: 'time-outline', color: Brand.warning, bg: Brand.warningSoft, text: `The Organisation Admin of ${myOrgName} will approve this event and decide whether it is for ${myOrgName} members only or for everyone.` }
        : { icon: 'time-outline', color: Brand.warning, bg: Brand.warningSoft, text: 'You are not linked to an organisation, so a System Admin will review this event.' };

  // Form completeness (required fields only).
  const checks = [
    title.trim().length >= 3,
    description.trim().length >= 10,
    !!location.trim(),
    pricing === 'Free' || Number(fee) > 0,
    endDate > startDate,
    ...(setsPlan ? [!planErrors(plan, startDate, endDate)] : []),
    ...(isRequestMode ? [motivation.trim().length >= 20] : []),
  ];
  const progress = checks.filter(Boolean).length / checks.length;

  const reviewSteps = isRequestMode
    ? [
      { icon: 'paper-plane', title: 'You send the request', desc: 'Your pitch and preferred schedule' },
      { icon: 'person-outline', title: `Head of ${user?.department || 'your department'}`, desc: 'Reviews it and creates the event' },
      { icon: 'shield-checkmark-outline', title: `${myOrgName} Organisation Admin`, desc: `Approves the event — for ${myOrgName} members only, or for everyone` },
      { icon: 'megaphone-outline', title: 'Event goes live', desc: 'It appears in Discover and people can register' },
    ]
    // Create Event: same pop-up, explaining what happens after you submit (matches the banner).
    : autoApprove
      ? [
        { icon: 'create-outline', title: 'You fill in the event', desc: myOrgId ? 'Details, schedule, audience and featured' : 'Details, schedule and featured' },
        { icon: 'flash-outline', title: 'Live immediately', desc: myOrgId ? `No approval needed — visible to ${myOrgName} members or everyone, as you chose` : 'No approval needed — platform events are open to everyone' },
        { icon: 'star-outline', title: 'Featured (optional)', desc: 'Shown on the dashboard carousel until the event ends' },
        { icon: 'people-outline', title: 'People register', desc: 'Manage it any time from Manage Events' },
      ]
      : myOrgId
        ? [
          { icon: 'create-outline', title: 'You submit the event', desc: 'Details and schedule' },
          { icon: 'shield-checkmark-outline', title: `${myOrgName} Organisation Admin`, desc: `Approves it and decides: ${myOrgName} members only, or everyone` },
          { icon: 'megaphone-outline', title: 'Event goes live', desc: 'It appears in Discover and people can register' },
        ]
        : [
          { icon: 'create-outline', title: 'You submit the event', desc: 'Details and schedule' },
          { icon: 'shield-checkmark-outline', title: 'System Admin', desc: 'Reviews and approves it' },
          { icon: 'megaphone-outline', title: 'Event goes live', desc: 'It appears in Discover and people can register' },
        ];

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom', 'left', 'right']}>
      {/* The form draws its own compact top row (back · title · ⓘ), so the empty header bar is hidden. */}
      <Stack.Screen options={{ headerShown: false }} />
      {Platform.OS !== 'web' && <LinearGradient colors={['#ECE6FF', '#F6E8F3', '#F1E8FA', '#E3ECFF']} locations={[0, 0.35, 0.65, 1]} style={StyleSheet.absoluteFill} pointerEvents="none" />}
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView ref={scrollRef} contentContainerStyle={styles.scrollContainer} keyboardShouldPersistTaps="handled">
          {/* ---------- Hero ---------- */}
          <View style={styles.hero}>
            <TouchableOpacity style={styles.backRound} onPress={() => router.back()} hitSlop={8} accessibilityLabel="Back">
              <Ionicons name="arrow-back" size={20} color={INK} />
            </TouchableOpacity>
            <View style={{ flex: 1 }}>
              <Text style={styles.title} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
                {isRequestMode ? 'Request an Event' : sourceRequest ? 'Create Event from Request' : 'Create a New Event'}
              </Text>
              <Text style={styles.subtitle} numberOfLines={1}>
                {isRequestMode ? 'Pitch your event idea' : 'Set up your event'}
              </Text>
            </View>
            {reviewSteps && (
              <TouchableOpacity style={styles.infoBtn} onPress={() => setHowOpen(true)} hitSlop={10} accessibilityLabel="How it works">
                <Ionicons name="information-circle-outline" size={22} color={Brand.primary} />
              </TouchableOpacity>
            )}
          </View>

          {/* Steps */}
          <View style={styles.progressCard}>
            <View style={styles.progressTop}>
              <Text style={styles.progressLabel}>Step {step + 1} of {steps.length} · <Text style={{ color: Brand.primary }}>{steps[step].title}</Text></Text>
              <View style={[styles.progressPill, progress === 1 && { backgroundColor: Brand.successSoft }]}>
                {progress === 1 ? <Ionicons name="checkmark-circle" size={13} color={Brand.success} /> : null}
                <Text style={[styles.progressText, progress === 1 && { color: Brand.success }]}>
                  {progress === 1 ? 'Ready' : `${Math.round(progress * 100)}%`}
                </Text>
              </View>
            </View>
            <View style={styles.stepsRow}>
              {steps.map((st, i) => {
                const done = i < step;
                const on = i === step;
                return (
                  <View key={st.key} style={styles.stepItem}>
                    {i > 0 ? <View style={[styles.stepLine, i <= step && styles.stepLineOn]} /> : null}
                    <TouchableOpacity
                      disabled={i >= step}
                      onPress={() => { setErrors({}); goTo(i); }}
                      accessibilityLabel={`Step ${i + 1}, ${st.title}${done ? ', done' : on ? ', current' : ''}`}
                      hitSlop={6}
                    >
                      {on ? (
                        <LinearGradient colors={['#7B5CFA', '#5B3FD9']} style={styles.stepDot}>
                          <Ionicons name={st.icon} size={16} color="#fff" />
                        </LinearGradient>
                      ) : (
                        <View style={[styles.stepDot, done ? styles.stepDotDone : styles.stepDotTodo]}>
                          <Ionicons name={done ? 'checkmark' : st.icon} size={done ? 17 : 15} color={done ? '#fff' : '#A39DC0'} />
                        </View>
                      )}
                    </TouchableOpacity>
                    <Text style={[styles.stepName, (on || done) && styles.stepNameOn]} numberOfLines={1}>{st.title}</Text>
                  </View>
                );
              })}
            </View>
          </View>

          {cur === 'basic' && (
          <>
          <View style={[styles.banner, { backgroundColor: banner.bg }]}>
            <View style={styles.bannerIcon}><Ionicons name={banner.icon} size={17} color={banner.color} /></View>
            <Text style={[styles.bannerText, { color: banner.color }]}>{banner.text}</Text>
          </View>

          {sourceRequest?.motivation ? (
            <View style={styles.pitchBox}>
              <Text style={styles.pitchTitle}>Why the requester wants this event</Text>
              <Text style={styles.pitchText}>{sourceRequest.motivation}</Text>
              {sourceRequest.resources ? <Text style={[styles.pitchText, { marginTop: 6 }]}><Text style={{ fontWeight: '700' }}>Needs: </Text>{sourceRequest.resources}</Text> : null}
            </View>
          ) : null}

          {sourceRequest ? (
            <View style={styles.requestInfo}>
              <Ionicons name="person-circle-outline" size={18} color={Brand.primary} />
              <Text style={styles.requestInfoText}>Requested by <Text style={{ fontWeight: '700' }}>{sourceRequest.requesterName}</Text> · {[sourceRequest.orgName || 'External', sourceRequest.department].filter(Boolean).join(' · ')}</Text>
            </View>
          ) : null}

          {!isRequestMode && (
            <TouchableOpacity style={styles.imagePicker} onPress={handleImagePick} activeOpacity={0.85}>
              {image ? (
                <>
                  <Image source={{ uri: image }} style={styles.imagePreview} />
                  <View style={styles.changePoster}>
                    <Ionicons name="camera-outline" size={14} color="#fff" />
                    <Text style={styles.changePosterText}>Change</Text>
                  </View>
                </>
              ) : (
                <View style={styles.imagePlaceholder}>
                  <View style={styles.cameraCircle}>
                    <Ionicons name="image-outline" size={26} color={Brand.primary} />
                  </View>
                  <Text style={styles.placeholderText}>Add Event Poster</Text>
                  <Text style={styles.placeholderHint}>Optional · 16:9 works best</Text>
                </View>
              )}
            </TouchableOpacity>
          )}


          <SectionHead n="1" title="Basic info" sub="Name, category, activities and venue" />
          <View style={styles.card}>
            <Field label="Event title" placeholder="e.g. CodeStorm 3.0" value={title} max={60} error={errors.title}
              onChangeText={(t) => { setTitle(t); clear('title'); }} />
            <SelectSheet
              label="Category"
              placeholder="Choose a category"
              icon="pricetag-outline"
              options={CATEGORIES}
              value={category}
              searchPlaceholder="Search categories"
              onChange={(c) => {
                // Activities are not tied to the category, so the chosen ones stay.
                setCategory(c);
              }}
            />
            <SelectSheet
              label="Activities"
              placeholder="Optional · choose or add activities"
              icon="layers-outline"
              sheetTitle="Activities"
              multiple
              allowCustom
              maxSelected={MAX_ACTIVITIES}
              maxLength={MAX_ACTIVITY_LENGTH}
              options={activityOptions(category)}
              value={activities}
              searchPlaceholder="Search activities"
              emptyText="No suggestions. Type a name to add your own."
              error={errors.activities}
              hint={activities.length ? (planned ? (isRequestMode ? 'Just choose them. Your Head sets the time and solo / team of each one.' : 'You set the time and solo / team of each one in a later step.') : 'The event has this one activity.') : 'Leave empty if the event has a single activity.'}
              onChange={(list) => {
                const next = cleanActivities(list);
                setActivities(next);
                setPlan((p) => syncPlan(p, next));
                if (next.length < 2) setActivityMode('single');
                clear('activities');
              }}
            />
            {setsPlan && (
              <View style={styles.activityModeBox}>
                <Text style={styles.label}>Each participant can choose</Text>
                <ChipSelect
                  size="sm"
                  options={[
                    { value: 'single', label: 'One activity', icon: 'radio-button-on-outline' },
                    { value: 'multiple', label: 'Multiple activities', icon: 'checkbox-outline' },
                  ]}
                  value={activityMode}
                  onChange={setActivityMode}
                />
                <Text style={styles.hint}>
                  {activityMode === 'multiple'
                    ? 'Participants can join several activities, as long as their times do not overlap.'
                    : `Participants pick one of the ${activities.length} activities.`}
                </Text>
              </View>
            )}
            <Field label="Tagline" placeholder="e.g. The ultimate 24-hour coding showdown" value={tagline} max={80} hint="A one-line hook shown on the event card" onChangeText={setTagline} />
            <Field label="Description" placeholder="What will participants do? Rules, prizes, eligibility…" value={description} max={1000}
              multiline inputStyle={styles.multiline} error={errors.description}
              onChangeText={(t) => { setDescription(t); clear('description'); }} />
            <Field label="Location / Venue" placeholder="e.g. Main Auditorium, Block A" value={location} max={80} error={errors.location} style={{ marginBottom: 10 }}
              onChangeText={(t) => { setLocation(t); clear('location'); }} />
            {geo ? (
              <View>
                <VenueMap geo={geo} height={150} onPress={() => setPickerOpen(true)} />
                <View style={styles.geoRow}>
                  <Ionicons name="location" size={16} color={Brand.accent} />
                  <Text style={styles.geoText} numberOfLines={2}>{geo.address}</Text>
                </View>
                <View style={styles.geoActions}>
                  <TouchableOpacity style={styles.geoBtn} onPress={() => setPickerOpen(true)}>
                    <Ionicons name="create-outline" size={15} color={Brand.primary} />
                    <Text style={styles.geoBtnText}>Change pin</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.geoBtn} onPress={() => setGeo(null)}>
                    <Ionicons name="trash-outline" size={15} color={Brand.error} />
                    <Text style={[styles.geoBtnText, { color: Brand.error }]}>Remove</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ) : (
              <>
              {hasGeo(myOrg) ? (
                <TouchableOpacity style={styles.orgLoc} onPress={pinMyOrg} activeOpacity={0.85} accessibilityRole="button">
                  <Ionicons name="business" size={17} color={Brand.primary} />
                  <Text style={styles.orgLocText} numberOfLines={1}>Use {myOrg.shortName || myOrg.name} location</Text>
                </TouchableOpacity>
              ) : null}
              <TouchableOpacity style={styles.mapBtn} onPress={() => setPickerOpen(true)} activeOpacity={0.85}>
                <View style={styles.mapBtnIcon}><Ionicons name="map" size={20} color={Brand.primary} /></View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.mapBtnTitle}>Pin the venue on the map</Text>
                  <Text style={styles.mapBtnHint}>Optional · search the place or drag the map. Participants get directions.</Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={Brand.placeholder} />
              </TouchableOpacity>
              </>
            )}
          </View>

          </>
          )}

          {cur === 'people' && (
          <>
          <SectionHead n="2" title="Participation" sub={planned ? 'Entry fee and number of people' : 'Who takes part, entry fee and limit'} />
          <View style={styles.card}>
            {/* Several activities: each has its own solo / team setting. */}
            {planned ? null : (
            <>
            <Text style={styles.label}>Event type</Text>
            <ChipSelect
              options={[{ value: 'Individual', label: 'Individual', icon: 'person-outline' }, { value: 'Team', label: 'Team', icon: 'people-outline' }]}
              value={type}
              onChange={(v) => { setType(v); clear('teamSize'); }}
              style={{ marginBottom: 16 }}
            />
            {type === 'Team' && (
              <View style={styles.teamSizeBox}>
                <Text style={styles.label}>Team size (including the leader)</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.presetRow} keyboardShouldPersistTaps="handled">
                  {TEAM_PRESETS.map((p) => {
                    const on = p.min === minTeam && p.max === maxTeam;
                    return (
                      <TouchableOpacity key={p.label} style={[styles.preset, on && styles.presetOn]} onPress={() => { setMinTeam(p.min); setMaxTeam(p.max); clear('teamSize'); }}>
                        <Text style={[styles.presetText, on && styles.presetTextOn]}>{p.label} · {p.min === p.max ? p.min : `${p.min}–${p.max}`}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>
                <View style={styles.stepperRow}>
                  <Stepper label="Minimum" value={minTeam} min={1} max={MAX_TEAM}
                    onChange={(v) => { setMinTeam(v); if (v > maxTeam) setMaxTeam(v); clear('teamSize'); }} />
                  <Stepper label="Maximum" value={maxTeam} min={1} max={MAX_TEAM}
                    onChange={(v) => { setMaxTeam(v); if (v < minTeam) setMinTeam(v); clear('teamSize'); }} />
                </View>
                {errors.teamSize ? <Text style={styles.error}>{errors.teamSize}</Text> : (
                  <Text style={styles.hint}>
                    {minTeam === maxTeam ? `Every team must have exactly ${minTeam} member${minTeam !== 1 ? 's' : ''}.` : `Teams of ${minTeam} to ${maxTeam} members can register${minTeam >= 5 ? ` (${minTeam} players + up to ${maxTeam - minTeam} substitutes)` : ''}.`}
                    {` Up to ${MAX_TEAM} per team. Only members who accepted their invitation count.`}
                  </Text>
                )}
              </View>
            )}
            </>
            )}
            <Text style={styles.label}>Entry fee</Text>
            <ChipSelect
              options={[{ value: 'Free', label: 'Free', icon: 'leaf-outline' }, { value: 'Paid', label: 'Paid', icon: 'wallet-outline' }]}
              value={pricing}
              onChange={(v) => { setPricing(v); clear('fee'); }}
              style={{ marginBottom: 14 }}
            />
            {pricing === 'Paid' && (
              <Field label="Fee amount (₹)" placeholder="e.g. 200" keyboardType="number-pad" value={fee} error={errors.fee}
                onChangeText={(t) => { setFee(t.replace(/[^0-9]/g, '')); clear('fee'); }} />
            )}
            <Field label={isRequestMode ? 'Expected participants' : planned ? 'Max participants (whole event)' : 'Max participants'} placeholder="Leave empty for no limit" keyboardType="number-pad" value={maxParticipants}
              error={errors.maxParticipants} style={{ marginBottom: 0 }}
              onChangeText={(t) => { setMaxParticipants(t.replace(/[^0-9]/g, '')); clear('maxParticipants'); }} />
          </View>

          </>
          )}

          {cur === 'schedule' && (
          <>
          <SectionHead n="3" title="Schedule" sub="When it starts and ends" />
          <View style={styles.card}>
            <DateTimeField
              label="Starts"
              icon="play-circle-outline"
              value={startDate}
              minimumDate={new Date()}
              error={errors.startDate}
              onChange={(d) => {
                setStartDate(d);
                clear('startDate');
                // Keep the end after the start automatically.
                if (endDate.getTime() <= d.getTime()) setEndDate(new Date(d.getTime() + 2 * 60 * 60 * 1000));
              }}
            />
            <DateTimeField
              label="Ends"
              icon="flag-outline"
              accent={Brand.accent}
              value={endDate}
              minimumDate={startDate}
              error={errors.endDate}
              onChange={(d) => { setEndDate(d); clear('endDate'); }}
            />
            <View style={styles.durationRow}>
              <Ionicons name="hourglass-outline" size={14} color={Brand.primary} />
              <Text style={styles.durationText}>
                Duration: {Math.max(0, Math.round((endDate - startDate) / 36e5 * 10) / 10)} hours
              </Text>
            </View>
            {multiDay && (
              <View style={[styles.activityModeBox, { marginTop: 16, marginBottom: 0 }]}>
                <Text style={styles.label}>Entry ticket can be scanned</Text>
                <ChipSelect
                  size="sm"
                  options={[
                    { value: 'once', label: 'One time', icon: 'ticket-outline' },
                    { value: 'daily', label: 'Once every day', icon: 'calendar-outline' },
                  ]}
                  value={ticketScan}
                  onChange={setTicketScan}
                />
                <Text style={styles.hint}>
                  {ticketScan === 'daily'
                    ? 'The same ticket works again on each day of the event, once per day.'
                    : 'The ticket is checked once, on the first visit. Good for one entry for the whole event.'}
                </Text>
              </View>
            )}
          </View>

          </>
          )}

          {cur === 'plan' && (
            <>
              <SectionHead n={step + 1} title="Activities" sub="Time and solo or team, for each activity" />
              <ActivityPlanEditor
                plan={plan}
                onChange={(next) => { setPlan(next); clear('plan'); }}
                errors={errors.plan}
                eventStart={startDate}
                eventEnd={endDate}
                venue={location}
                severalAllowed={activityMode === 'multiple'}
              />
            </>
          )}

          {cur === 'audience' && (
            <>
              <SectionHead n={step + 1} title="Audience & promotion" sub="Who can see it and whether to feature it" />
              <View style={styles.card}>
                {myOrgId ? (
                  <>
                    <Text style={styles.label}>Who can see and join?</Text>
                    <ChipSelect
                      value={audience}
                      onChange={(v) => { setAudience(v); clear('audience'); }}
                      options={[
                        { value: 'org', label: `Only ${myOrgName}`, icon: 'lock-closed-outline' },
                        { value: 'public', label: 'Everyone', icon: 'globe-outline' },
                      ]}
                    />
                    {errors.audience ? <Text style={styles.error}>{errors.audience}</Text> : (
                      <Text style={styles.hint}>
                        {audience === 'org' ? `Only ${myOrgName} members and Heads can see it.` : audience === 'public' ? 'Users of every organisation and external users can see it.' : 'Choose members only or everyone.'}
                      </Text>
                    )}
                  </>
                ) : (
                  <Text style={styles.hint}>Platform events are open to every user.</Text>
                )}
                <FeatureToggle
                  style={{ marginTop: 12 }}
                  value={publishFeatured}
                  onChange={setFeatureChoice}
                  disabled={!!myOrgId && !audience}
                  hint={featureChoice === null
                    ? (publishVisibility === 'public' && (!myOrgId || audience)
                      ? 'On by default for events open to everyone. Hidden automatically when the event ends.'
                      : myOrgId && !audience ? 'Choose the audience first — events for everyone are featured by default.' : `Featured events are shown to ${myOrgName} members until the event ends.`)
                    : 'Shown in the Featured carousel until the event ends. You can change this later in Manage Events.'}
                />
              </View>
            </>
          )}

          {cur === 'pitch' && (
            <>
              <SectionHead n={step + 1} title="Your pitch" sub="Convince your Head why it should happen" />
              <View style={styles.card}>
                <Field label="Why should this event happen?" placeholder="Who is it for, what will people gain, have you run something similar before…" value={motivation} max={600}
                  multiline inputStyle={styles.multilineSm} error={errors.motivation}
                  onChangeText={(t) => { setMotivation(t); clear('motivation'); }} />
                <Field label="What will you need? (optional)" placeholder="Venue, budget, equipment, volunteers, judges…" value={resources} max={300}
                  multiline inputStyle={styles.multilineSm} style={{ marginBottom: 0 }} onChangeText={setResources} />
              </View>
            </>
          )}

        </ScrollView>

        {/* ---------- Wizard buttons ---------- */}
        <View style={styles.footer}>
          {step > 0 ? (
            <TouchableOpacity style={styles.backBtn} onPress={goBack} disabled={submitting} activeOpacity={0.8} accessibilityLabel="Previous step">
              <Ionicons name="arrow-back" size={18} color={Brand.primary} />
              <Text style={styles.backBtnText}>Back</Text>
            </TouchableOpacity>
          ) : null}
          {isLast ? (
            <TouchableOpacity style={[styles.saveButton, { flex: 1 }, submitting && { opacity: 0.7 }]} onPress={handleSubmit} disabled={submitting} activeOpacity={0.85}>
              <LinearGradient colors={['#7B5CFA', '#5B3FD9']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.saveInner}>
                {submitting ? (
                  <ActivityIndicator color={Brand.onPrimary} />
                ) : (
                  <>
                    <Ionicons name={isRequestMode ? 'paper-plane' : 'checkmark-circle'} size={19} color={Brand.onPrimary} />
                    <Text style={styles.saveButtonText}>{isRequestMode ? 'Send Request' : autoApprove ? 'Publish Event' : 'Submit for Approval'}</Text>
                  </>
                )}
              </LinearGradient>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity style={[styles.saveButton, { flex: 1 }]} onPress={goNext} activeOpacity={0.85} accessibilityLabel="Next step">
              <LinearGradient colors={['#7B5CFA', '#5B3FD9']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.saveInner}>
                <Text style={[styles.saveButtonText, { marginLeft: 0, marginRight: 8 }]}>Next · {steps[step + 1].title}</Text>
                <Ionicons name="arrow-forward" size={18} color={Brand.onPrimary} />
              </LinearGradient>
            </TouchableOpacity>
          )}
        </View>
      </KeyboardAvoidingView>

      {/* "How it works" pop-up, opened from the ⓘ button. */}
      {reviewSteps && (
        <Modal visible={howOpen} transparent animationType="fade" onRequestClose={() => setHowOpen(false)}>
          <Pressable style={styles.howBackdrop} onPress={() => setHowOpen(false)}>
            <Pressable style={styles.howCard} onPress={() => {}}>
              <View style={styles.howHeader}>
                <LinearGradient colors={['#7B5CFA', '#5B3FD9']} style={styles.sectionBadge}>
                  <Ionicons name="git-network-outline" size={15} color="#fff" />
                </LinearGradient>
                <View style={{ flex: 1 }}>
                  <Text style={styles.sectionTitle}>How it works</Text>
                  <Text style={styles.sectionSub}>{isRequestMode ? 'Where your request goes after you send it' : 'What happens after you submit'}</Text>
                </View>
                <TouchableOpacity onPress={() => setHowOpen(false)} hitSlop={10} accessibilityLabel="Close">
                  <Ionicons name="close" size={22} color={MUTED} />
                </TouchableOpacity>
              </View>
              <ReviewPath steps={reviewSteps} />
              <TouchableOpacity style={styles.howDone} onPress={() => setHowOpen(false)} activeOpacity={0.85}>
                <Text style={styles.howDoneText}>Got it</Text>
              </TouchableOpacity>
            </Pressable>
          </Pressable>
        </Modal>
      )}
      <LocationPicker
        visible={pickerOpen}
        initial={geo}
        onClose={() => setPickerOpen(false)}
        onPick={(p) => {
          setVenue(p);
          setPickerOpen(false);
        }}
      />
    </SafeAreaView>
  );
};

const INK = '#1F1A3D';
const MUTED = '#6B6785';

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Platform.OS === 'web' ? Brand.canvas : '#F1ECFB' },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: Brand.canvas },
  scrollContainer: { paddingHorizontal: 20, paddingTop: 10, paddingBottom: 24 },
  hero: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 14 },
  backRound: {
    width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.85)', borderWidth: 1, borderColor: '#E6E1F7',
  },
  title: { fontSize: 22, fontWeight: '800', color: INK, letterSpacing: -0.5 },
  subtitle: { fontSize: 13, color: MUTED, marginTop: 1 },
  banner: { flexDirection: 'row', alignItems: 'center', padding: 12, borderRadius: 18, marginBottom: 18 },
  bannerIcon: { width: 34, height: 34, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.75)', alignItems: 'center', justifyContent: 'center' },
  bannerText: { flex: 1, marginLeft: 10, fontSize: 13, fontWeight: '600', lineHeight: 18 },
  requestInfo: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#EFEBFF', padding: 12, borderRadius: 16, marginBottom: 16 },
  requestInfoText: { marginLeft: 8, color: Brand.primaryDark, fontSize: 13.5, flex: 1 },
  infoBtn: {
    width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.85)', borderWidth: 1, borderColor: '#E6E1F7',
  },
  howBackdrop: { flex: 1, backgroundColor: 'rgba(20,16,48,0.45)', justifyContent: 'center', padding: 24 },
  howCard: { backgroundColor: '#FFFFFF', borderRadius: 24, padding: 18 },
  howHeader: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 16 },
  howDone: { marginTop: 18, backgroundColor: '#EFEBFF', borderRadius: 14, paddingVertical: 12, alignItems: 'center' },
  howDoneText: { color: Brand.primary, fontWeight: '800', fontSize: 15 },
  sectionHead: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 10, marginLeft: 2 },
  sectionBadge: { width: 30, height: 30, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  sectionBadgeText: { color: '#fff', fontWeight: '800', fontSize: 14 },
  sectionTitle: { fontSize: 16.5, fontWeight: '800', color: INK, letterSpacing: -0.2 },
  sectionSub: { fontSize: 12, color: MUTED, marginTop: 1 },
  card: {
    backgroundColor: '#FFFFFF', borderRadius: 22, padding: 16, marginBottom: 24, borderWidth: 1, borderColor: '#ECE8F6',
    shadowColor: '#5B3FD9', shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.07, shadowRadius: 14, elevation: 2,
  },
  fieldLabelRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  label: { fontSize: 13, fontWeight: '700', color: INK, marginBottom: 8, marginLeft: 2 },
  counter: { fontSize: 11.5, color: Brand.placeholder, marginBottom: 8 },
  input: { backgroundColor: '#F8F6FE', paddingHorizontal: 14, paddingVertical: 12, borderRadius: 14, fontSize: 15, color: INK, borderWidth: 1.5, borderColor: '#E6E1F7' },
  inputFocused: { borderColor: Brand.primary, backgroundColor: '#FFFFFF' },
  multiline: { minHeight: 110, textAlignVertical: 'top' },
  blocked: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28, backgroundColor: Brand.canvas },
  blockedIcon: { width: 76, height: 76, borderRadius: 38, backgroundColor: Brand.primarySoft, alignItems: 'center', justifyContent: 'center', marginBottom: 16 },
  blockedTitle: { fontSize: 20, fontWeight: '800', color: Brand.text, textAlign: 'center' },
  blockedText: { fontSize: 14.5, color: Brand.textMuted, textAlign: 'center', lineHeight: 21, marginTop: 8 },
  blockedBtn: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 22, backgroundColor: Brand.primary, paddingHorizontal: 22, paddingVertical: 14, borderRadius: Radius.md },
  blockedBtnText: { color: '#fff', fontWeight: '700', fontSize: 15.5 },
  multilineSm: { minHeight: 84, textAlignVertical: 'top' },
  progressCard: { backgroundColor: 'rgba(255,255,255,0.8)', borderRadius: 18, padding: 12, marginBottom: 12, borderWidth: 1, borderColor: '#ECE8F6' },
  progressTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
  // Step indicator
  stepsRow: { flexDirection: 'row' },
  stepItem: { flex: 1, alignItems: 'center' },
  stepLine: { position: 'absolute', top: 17, right: '50%', left: '-50%', height: 2, marginHorizontal: 20, backgroundColor: '#E6E1F7' },
  stepLineOn: { backgroundColor: Brand.primary },
  stepDot: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  stepDotDone: { backgroundColor: Brand.primary },
  stepDotTodo: { backgroundColor: '#F3F0FD', borderWidth: 1.5, borderColor: '#E6E1F7' },
  stepName: { fontSize: 11, fontWeight: '600', color: '#A39DC0', marginTop: 6 },
  stepNameOn: { color: INK, fontWeight: '800' },
  // Fixed Back / Next bar
  footer: {
    flexDirection: 'row', gap: 10, paddingHorizontal: 20, paddingTop: 12, paddingBottom: 12,
    backgroundColor: Platform.OS === 'web' ? Brand.canvas : 'rgba(255,255,255,0.9)', borderTopWidth: 1, borderTopColor: '#ECE8F6',
  },
  backBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 18, borderRadius: 18,
    backgroundColor: '#FFFFFF', borderWidth: 1.5, borderColor: '#D6CCFA',
  },
  backBtnText: { fontSize: 15.5, fontWeight: '800', color: Brand.primary },
  progressLabel: { fontSize: 13.5, fontWeight: '800', color: INK },
  progressPill: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#EFEBFF', paddingHorizontal: 9, paddingVertical: 3, borderRadius: Radius.pill },
  progressText: { fontSize: 11.5, fontWeight: '800', color: Brand.primary },
  pathRow: { flexDirection: 'row' },
  pathDot: { width: 30, height: 30, borderRadius: 15, backgroundColor: '#EFEBFF', alignItems: 'center', justifyContent: 'center', marginRight: 12 },
  pathLine: { width: 2, flex: 1, backgroundColor: '#DCD4FB', marginRight: 12, marginVertical: 3 },
  pathTitle: { fontSize: 14, fontWeight: '700', color: INK, marginTop: 5 },
  pathDesc: { fontSize: 12.5, color: Brand.textSubtle, marginTop: 2, lineHeight: 17 },
  pitchBox: { backgroundColor: Brand.accentSoft, borderRadius: 16, padding: 12, marginBottom: 12 },
  pitchTitle: { fontSize: 12, fontWeight: '800', color: Brand.accentText, letterSpacing: 0.4, marginBottom: 4 },
  pitchText: { fontSize: 13.5, color: Brand.text, lineHeight: 19 },
  error: { color: Brand.error, fontSize: 12.5, marginTop: 6, marginLeft: 2 },
  hint: { color: Brand.textSubtle, fontSize: 12, marginTop: 6, marginLeft: 2 },
  activityModeBox: { marginTop: -2, marginBottom: 16, padding: 12, borderRadius: 16, backgroundColor: 'rgba(124,108,230,0.06)', borderWidth: 1, borderColor: '#E6E1F7' },
  orgLoc: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 13, paddingHorizontal: 14, borderRadius: Radius.md, backgroundColor: Brand.primarySoft, marginBottom: 10 },
  orgLocText: { color: Brand.primary, fontWeight: '700', fontSize: 14.5, flexShrink: 1 },
  imagePicker: { height: 190, width: '100%', backgroundColor: 'rgba(255,255,255,0.7)', justifyContent: 'center', alignItems: 'center', borderRadius: 24, marginBottom: 24, overflow: 'hidden', borderWidth: 1.5, borderColor: '#CFC4F8', borderStyle: 'dashed' },
  imagePreview: { height: '100%', width: '100%' },
  changePoster: { position: 'absolute', right: 12, bottom: 12, flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(15,23,42,0.7)', paddingHorizontal: 10, paddingVertical: 6, borderRadius: Radius.pill },
  changePosterText: { color: '#fff', fontWeight: '700', fontSize: 12.5, marginLeft: 4 },
  imagePlaceholder: { alignItems: 'center' },
  cameraCircle: { width: 56, height: 56, borderRadius: 28, backgroundColor: '#EFEBFF', alignItems: 'center', justifyContent: 'center' },
  placeholderText: { marginTop: 10, color: Brand.primary, fontWeight: '700', fontSize: 15 },
  placeholderHint: { marginTop: 2, color: Brand.textSubtle, fontSize: 12.5 },
  mapBtn: { flexDirection: 'row', alignItems: 'center', padding: 12, borderRadius: 16, borderWidth: 1.5, borderStyle: 'dashed', borderColor: '#CFC4F8', backgroundColor: '#F8F6FE' },
  mapBtnIcon: { width: 40, height: 40, borderRadius: 12, backgroundColor: '#EFEBFF', alignItems: 'center', justifyContent: 'center', marginRight: 12 },
  mapBtnTitle: { fontSize: 14.5, fontWeight: '700', color: Brand.primary },
  mapBtnHint: { fontSize: 12, color: Brand.textSubtle, marginTop: 2, lineHeight: 16 },
  geoRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 6, marginTop: 10 },
  geoText: { flex: 1, fontSize: 13, color: Brand.textMuted, lineHeight: 18 },
  geoActions: { flexDirection: 'row', gap: 10, marginTop: 10 },
  geoBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 12, paddingVertical: 8, borderRadius: Radius.pill, backgroundColor: '#F3F0FD' },
  geoBtnText: { fontSize: 13, fontWeight: '700', color: Brand.primary },
  teamSizeBox: { marginBottom: 16, marginTop: -4 },
  stepperRow: { flexDirection: 'row', gap: 10 },
  presetRow: { gap: 8, paddingBottom: 10 },
  preset: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: Radius.pill, backgroundColor: '#F3F0FD', borderWidth: 1, borderColor: '#E6E1F7' },
  presetOn: { backgroundColor: Brand.primary, borderColor: Brand.primary },
  presetText: { fontSize: 12.5, fontWeight: '700', color: Brand.textMuted },
  presetTextOn: { color: '#fff' },
  durationRow: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', marginTop: -2, backgroundColor: '#EFEBFF', paddingHorizontal: 10, paddingVertical: 5, borderRadius: Radius.pill },
  durationText: { marginLeft: 6, fontSize: 12.5, color: Brand.primary, fontWeight: '700' },
  saveButton: { borderRadius: 18, shadowColor: '#5B3FD9', shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.32, shadowRadius: 14, elevation: 6 },
  saveInner: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', paddingVertical: 16, borderRadius: 18 },
  saveButtonText: { color: Brand.onPrimary, fontSize: 16.5, fontWeight: '800', marginLeft: 8, letterSpacing: 0.2 },
});

export default OrganizeEventScreen;
