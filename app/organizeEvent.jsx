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
import { useLocalSearchParams, useRouter } from 'expo-router';
import { addDoc, collection, doc, getDoc, serverTimestamp, updateDoc } from 'firebase/firestore';
import * as ImageManipulator from 'expo-image-manipulator';
import { getDownloadURL, ref } from 'firebase/storage';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Image, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import ChipSelect from '../components/ChipSelect';
import DateTimeField from '../components/DateTimeField';
import FeatureToggle from '../components/FeatureToggle';
import LocationPicker from '../components/LocationPicker';
import VenueMap from '../components/VenueMap';
import { Brand, Radius, Shadow } from '../constants/brand';
import { CATEGORIES } from '../constants/eventMeta';
import { toDate } from '../constants/rewards';
import { canApproveEvent, canCreateEvents, normalizeRole } from '../constants/roles';
import { useAuth } from '../context/Authcontext';
import { db, storage } from '../firebaseConfig';
import { uploadLocalImage } from '../lib/profilePhoto';
import { appAlert } from '../lib/dialog';
import { MAX_TEAM } from '../lib/teams';

const at = (daysFromNow, hour) => {
  const d = new Date();
  d.setDate(d.getDate() + daysFromNow);
  d.setHours(hour, 0, 0, 0);
  return d;
};

// Labelled text input with error + optional character counter.
function Field({ label, error, hint, max, value, style, inputStyle, ...props }) {
  return (
    <View style={[{ marginBottom: 14 }, style]}>
      <View style={styles.fieldLabelRow}>
        <Text style={styles.label}>{label}</Text>
        {max ? <Text style={styles.counter}>{(value || '').length}/{max}</Text> : null}
      </View>
      <TextInput
        style={[styles.input, error && { borderColor: Brand.error, backgroundColor: Brand.surface }, inputStyle]}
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

// − value + control for team size; the number can also be typed.
function Stepper({ label, value, min, max, onChange }) {
  // While typing, keep the text locally; apply it when the field is left / submitted
  // (so typing "11" doesn't pass through 1 first).
  const [draft, setDraft] = useState(null);
  const commit = () => {
    const n = parseInt(String(draft ?? ''), 10);
    if (Number.isInteger(n)) onChange(Math.min(max, Math.max(min, n)));
    setDraft(null);
  };
  const btn = (delta, icon) => {
    const next = value + delta;
    const off = next < min || next > max;
    return (
      <TouchableOpacity style={[styles.stepBtn, off && { opacity: 0.35 }]} disabled={off} onPress={() => onChange(next)} hitSlop={6} accessibilityLabel={`${label} ${delta > 0 ? 'more' : 'fewer'}`}>
        <Ionicons name={icon} size={18} color={Brand.primary} />
      </TouchableOpacity>
    );
  };
  return (
    <View style={styles.stepper}>
      <Text style={styles.stepLabel}>{label}</Text>
      <View style={styles.stepRow}>
        {btn(-1, 'remove')}
        <TextInput
          style={styles.stepValue}
          value={draft ?? String(value)}
          keyboardType="number-pad"
          returnKeyType="done"
          maxLength={2}
          selectTextOnFocus
          selectionColor={Brand.primary}
          accessibilityLabel={`${label} team size`}
          onFocus={() => setDraft(String(value))}
          onChangeText={(t) => setDraft(t.replace(/[^0-9]/g, ''))}
          onBlur={commit}
          onSubmitEditing={commit}
        />
        {btn(1, 'add')}
      </View>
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

  const clear = (key) => errors[key] && setErrors((e) => ({ ...e, [key]: undefined }));

  const handleImagePick = async () => {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [16, 9],
      quality: 0.7,
    });
    if (!result.canceled) setImage(result.assets[0].uri);
  };

  const validate = () => {
    const next = {};
    if (title.trim().length < 3) next.title = 'Give your event a title (at least 3 characters)';
    if (description.trim().length < 10) next.description = 'Describe the event (at least 10 characters)';
    if (!location.trim()) next.location = 'Where will it happen?';
    if (type === 'Team' && !(minTeam >= 1 && maxTeam <= MAX_TEAM && minTeam <= maxTeam)) next.teamSize = `Team size must be between 1 and ${MAX_TEAM}, minimum ≤ maximum`;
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
    if (!isRequestMode && autoApprove && myOrgId && !audience) next.audience = 'Choose who can see this event';
    if (isRequestMode && motivation.trim().length < 20) next.motivation = 'Tell the reviewers why this event matters (at least 20 characters)';
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const eventFields = () => ({
    title: title.trim(),
    tagline: tagline.trim(),
    description: description.trim(),
    location: location.trim(),
    geo: geo ? { lat: geo.lat, lng: geo.lng, address: String(geo.address || '').slice(0, 300) } : null,
    type,
    minTeamSize: type === 'Team' ? minTeam : null,
    maxTeamSize: type === 'Team' ? maxTeam : null,
    category,
    fee: pricing === 'Paid' ? Number(fee) : 0,
    maxParticipants: maxParticipants.trim() ? Number(maxParticipants) : null,
    startDate,
    endDate,
  });

  const submitRequest = async () => {
    if (myOrgId && !user.department) {
      appAlert(
        'Department needed',
        'Requests are sent to your Department Head. Please set your department in Account Settings first.',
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
    ? { icon: 'paper-plane-outline', color: Brand.info, bg: Brand.infoSoft, text: user?.department ? `Your request will be sent to the Head of ${user.department} at ${myOrgName}.` : 'Set your department in Account Settings so your request reaches the right Head.' }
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
    : null;

  return (
    <SafeAreaView style={styles.container} edges={['bottom', 'left', 'right']}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.scrollContainer} keyboardShouldPersistTaps="handled">
          <Text style={styles.title}>{isRequestMode ? 'Request an Event' : sourceRequest ? 'Create Event from Request' : 'Create a New Event'}</Text>
          <Text style={styles.subtitle}>
            {isRequestMode ? 'Pitch your event idea. Your Department Head can turn it into a real event.' : 'Fill in the details below to set up your event.'}
          </Text>

          <View style={styles.progressWrap}>
            <View style={styles.progressTrack}>
              <View style={[styles.progressFill, { width: `${Math.round(progress * 100)}%` }, progress === 1 && { backgroundColor: Brand.success }]} />
            </View>
            <Text style={[styles.progressText, progress === 1 && { color: Brand.success }]}>
              {progress === 1 ? 'Ready to submit' : `${Math.round(progress * 100)}% complete`}
            </Text>
          </View>

          <View style={[styles.banner, { backgroundColor: banner.bg }]}>
            <Ionicons name={banner.icon} size={18} color={banner.color} />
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

          {reviewSteps && (
            <>
              <Text style={styles.sectionLabel}>HOW IT WORKS</Text>
              <View style={styles.card}><ReviewPath steps={reviewSteps} /></View>
            </>
          )}

          <Text style={styles.sectionLabel}>1 · BASIC INFO</Text>
          <View style={styles.card}>
            <Field label="Event title" placeholder="e.g. CodeStorm 3.0" value={title} max={60} error={errors.title}
              onChangeText={(t) => { setTitle(t); clear('title'); }} />
            <Text style={styles.label}>Category</Text>
            <ChipSelect size="sm" options={CATEGORIES} value={category} onChange={setCategory} style={{ marginBottom: 16 }} />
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
              <TouchableOpacity style={styles.mapBtn} onPress={() => setPickerOpen(true)} activeOpacity={0.85}>
                <View style={styles.mapBtnIcon}><Ionicons name="map" size={20} color={Brand.primary} /></View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.mapBtnTitle}>Pin the venue on the map</Text>
                  <Text style={styles.mapBtnHint}>Optional · search the place or drag the map. Participants get directions.</Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={Brand.placeholder} />
              </TouchableOpacity>
            )}
          </View>

          <Text style={styles.sectionLabel}>2 · PARTICIPATION</Text>
          <View style={styles.card}>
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
            <Field label={isRequestMode ? 'Expected participants' : 'Max participants'} placeholder="Leave empty for no limit" keyboardType="number-pad" value={maxParticipants}
              error={errors.maxParticipants} style={{ marginBottom: 0 }}
              onChangeText={(t) => { setMaxParticipants(t.replace(/[^0-9]/g, '')); clear('maxParticipants'); }} />
          </View>

          <Text style={styles.sectionLabel}>3 · SCHEDULE</Text>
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
              <Ionicons name="hourglass-outline" size={14} color={Brand.textSubtle} />
              <Text style={styles.durationText}>
                Duration: {Math.max(0, Math.round((endDate - startDate) / 36e5 * 10) / 10)} hours
              </Text>
            </View>
          </View>

          {!isRequestMode && autoApprove && (
            <>
              <Text style={styles.sectionLabel}>4 · AUDIENCE & PROMOTION</Text>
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

          {isRequestMode && (
            <>
              <Text style={styles.sectionLabel}>4 · YOUR PITCH</Text>
              <View style={styles.card}>
                <Field label="Why should this event happen?" placeholder="Who is it for, what will people gain, have you run something similar before…" value={motivation} max={600}
                  multiline inputStyle={styles.multilineSm} error={errors.motivation}
                  onChangeText={(t) => { setMotivation(t); clear('motivation'); }} />
                <Field label="What will you need? (optional)" placeholder="Venue, budget, equipment, volunteers, judges…" value={resources} max={300}
                  multiline inputStyle={styles.multilineSm} style={{ marginBottom: 0 }} onChangeText={setResources} />
              </View>
            </>
          )}

          <TouchableOpacity style={[styles.saveButton, submitting && { opacity: 0.7 }]} onPress={handleSubmit} disabled={submitting} activeOpacity={0.85}>
            {submitting ? (
              <ActivityIndicator color={Brand.onPrimary} />
            ) : (
              <>
                <Ionicons name={isRequestMode ? 'paper-plane' : 'checkmark-circle'} size={20} color={Brand.onPrimary} />
                <Text style={styles.saveButtonText}>{isRequestMode ? 'Send Request' : autoApprove ? 'Publish Event' : 'Submit for Approval'}</Text>
              </>
            )}
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
      <LocationPicker
        visible={pickerOpen}
        initial={geo}
        onClose={() => setPickerOpen(false)}
        onPick={(p) => {
          setGeo({ lat: p.lat, lng: p.lng, address: p.address });
          if (!location.trim()) { setLocation(String(p.name || p.address).slice(0, 80)); clear('location'); }
          setPickerOpen(false);
        }}
      />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Brand.canvas },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: Brand.canvas },
  scrollContainer: { padding: 20, paddingBottom: 40 },
  title: { fontSize: 26, fontWeight: '800', color: Brand.text, letterSpacing: -0.4 },
  subtitle: { fontSize: 14.5, color: Brand.textSubtle, marginTop: 4, marginBottom: 16, lineHeight: 20 },
  banner: { flexDirection: 'row', alignItems: 'center', padding: 12, borderRadius: Radius.md, marginBottom: 16 },
  bannerText: { flex: 1, marginLeft: 8, fontSize: 13.5, fontWeight: '600', lineHeight: 19 },
  requestInfo: { flexDirection: 'row', alignItems: 'center', backgroundColor: Brand.primarySoft, padding: 12, borderRadius: Radius.md, marginBottom: 16 },
  requestInfoText: { marginLeft: 8, color: Brand.primaryDark, fontSize: 13.5, flex: 1 },
  sectionLabel: { fontSize: 11.5, fontWeight: '800', color: Brand.textSubtle, letterSpacing: 1.2, marginBottom: 8, marginLeft: 4 },
  card: { backgroundColor: Brand.surface, borderRadius: Radius.lg, padding: 16, marginBottom: 20, borderWidth: 1, borderColor: Brand.border, ...Shadow.sm },
  fieldLabelRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  label: { fontSize: 13, fontWeight: '600', color: Brand.text, marginBottom: 8, marginLeft: 2 },
  counter: { fontSize: 11.5, color: Brand.placeholder, marginBottom: 8 },
  input: { backgroundColor: Brand.surfaceAlt, paddingHorizontal: 14, paddingVertical: 12, borderRadius: Radius.md, fontSize: 15.5, color: Brand.text, borderWidth: 1.5, borderColor: Brand.inputBorder },
  multiline: { minHeight: 110, textAlignVertical: 'top' },
  blocked: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28, backgroundColor: Brand.canvas },
  blockedIcon: { width: 76, height: 76, borderRadius: 38, backgroundColor: Brand.primarySoft, alignItems: 'center', justifyContent: 'center', marginBottom: 16 },
  blockedTitle: { fontSize: 20, fontWeight: '800', color: Brand.text, textAlign: 'center' },
  blockedText: { fontSize: 14.5, color: Brand.textMuted, textAlign: 'center', lineHeight: 21, marginTop: 8 },
  blockedBtn: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 22, backgroundColor: Brand.primary, paddingHorizontal: 22, paddingVertical: 14, borderRadius: Radius.md },
  blockedBtnText: { color: '#fff', fontWeight: '700', fontSize: 15.5 },
  multilineSm: { minHeight: 84, textAlignVertical: 'top' },
  progressWrap: { flexDirection: 'row', alignItems: 'center', marginBottom: 14 },
  progressTrack: { flex: 1, height: 6, borderRadius: 3, backgroundColor: Brand.surfaceAlt, overflow: 'hidden' },
  progressFill: { height: '100%', borderRadius: 3, backgroundColor: Brand.primary },
  progressText: { marginLeft: 10, fontSize: 12, fontWeight: '700', color: Brand.textSubtle, minWidth: 96, textAlign: 'right' },
  pathRow: { flexDirection: 'row' },
  pathDot: { width: 28, height: 28, borderRadius: 14, backgroundColor: Brand.primarySoft, alignItems: 'center', justifyContent: 'center', marginRight: 12 },
  pathLine: { width: 2, flex: 1, backgroundColor: Brand.primaryBorder, marginRight: 12, marginVertical: 2 },
  pathTitle: { fontSize: 14, fontWeight: '700', color: Brand.text, marginTop: 4 },
  pathDesc: { fontSize: 12.5, color: Brand.textSubtle, marginTop: 2, lineHeight: 17 },
  pitchBox: { backgroundColor: Brand.accentSoft, borderRadius: Radius.md, padding: 12, marginBottom: 12 },
  pitchTitle: { fontSize: 12, fontWeight: '800', color: Brand.accentText, letterSpacing: 0.4, marginBottom: 4 },
  pitchText: { fontSize: 13.5, color: Brand.text, lineHeight: 19 },
  error: { color: Brand.error, fontSize: 12.5, marginTop: 6, marginLeft: 2 },
  hint: { color: Brand.textSubtle, fontSize: 12, marginTop: 6, marginLeft: 2 },
  imagePicker: { height: 190, width: '100%', backgroundColor: Brand.primarySoft, justifyContent: 'center', alignItems: 'center', borderRadius: Radius.xl, marginBottom: 22, overflow: 'hidden', borderWidth: 1.5, borderColor: Brand.primaryBorder, borderStyle: 'dashed' },
  imagePreview: { height: '100%', width: '100%' },
  changePoster: { position: 'absolute', right: 12, bottom: 12, flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(15,23,42,0.7)', paddingHorizontal: 10, paddingVertical: 6, borderRadius: Radius.pill },
  changePosterText: { color: '#fff', fontWeight: '700', fontSize: 12.5, marginLeft: 4 },
  imagePlaceholder: { alignItems: 'center' },
  cameraCircle: { width: 54, height: 54, borderRadius: 27, backgroundColor: Brand.surface, alignItems: 'center', justifyContent: 'center', ...Shadow.sm },
  placeholderText: { marginTop: 10, color: Brand.primary, fontWeight: '700', fontSize: 15 },
  placeholderHint: { marginTop: 2, color: Brand.textSubtle, fontSize: 12.5 },
  mapBtn: { flexDirection: 'row', alignItems: 'center', padding: 12, borderRadius: Radius.md, borderWidth: 1.5, borderStyle: 'dashed', borderColor: Brand.primaryBorder, backgroundColor: Brand.primarySoft },
  mapBtnIcon: { width: 40, height: 40, borderRadius: 12, backgroundColor: Brand.surface, alignItems: 'center', justifyContent: 'center', marginRight: 12 },
  mapBtnTitle: { fontSize: 14.5, fontWeight: '700', color: Brand.primary },
  mapBtnHint: { fontSize: 12, color: Brand.textSubtle, marginTop: 2, lineHeight: 16 },
  geoRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 6, marginTop: 10 },
  geoText: { flex: 1, fontSize: 13, color: Brand.textMuted, lineHeight: 18 },
  geoActions: { flexDirection: 'row', gap: 10, marginTop: 10 },
  geoBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 12, paddingVertical: 8, borderRadius: Radius.pill, backgroundColor: Brand.surfaceAlt },
  geoBtnText: { fontSize: 13, fontWeight: '700', color: Brand.primary },
  teamSizeBox: { marginBottom: 16, marginTop: -4 },
  stepperRow: { flexDirection: 'row', gap: 10 },
  stepper: { flex: 1, backgroundColor: Brand.surfaceAlt, borderRadius: Radius.md, padding: 10, borderWidth: 1, borderColor: Brand.inputBorder },
  stepLabel: { fontSize: 11.5, fontWeight: '700', color: Brand.textSubtle, letterSpacing: 0.4, textTransform: 'uppercase', textAlign: 'center' },
  stepRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 6 },
  stepBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: Brand.surface, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: Brand.primaryBorder },
  stepValue: { fontSize: 22, fontWeight: '800', color: Brand.text, minWidth: 44, textAlign: 'center', paddingVertical: 2 },
  presetRow: { gap: 8, paddingBottom: 10 },
  preset: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: Radius.pill, backgroundColor: Brand.surfaceAlt, borderWidth: 1, borderColor: Brand.border },
  presetOn: { backgroundColor: Brand.primary, borderColor: Brand.primary },
  presetText: { fontSize: 12.5, fontWeight: '700', color: Brand.textMuted },
  presetTextOn: { color: '#fff' },
  durationRow: { flexDirection: 'row', alignItems: 'center', marginTop: -2 },
  durationText: { marginLeft: 6, fontSize: 12.5, color: Brand.textSubtle, fontWeight: '600' },
  saveButton: { flexDirection: 'row', justifyContent: 'center', backgroundColor: Brand.primary, paddingVertical: 16, borderRadius: Radius.md, alignItems: 'center', shadowColor: Brand.primary, shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.3, shadowRadius: 12, elevation: 5 },
  saveButtonText: { color: Brand.onPrimary, fontSize: 17, fontWeight: '700', marginLeft: 8 },
});

export default OrganizeEventScreen;
