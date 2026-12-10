// Create Event (Head / Org Admin / System Admin) or Request Event (User).
//
//  Every event belongs to the organisation of the staff member who creates it
//  (orgId '' = platform event, created by a System Admin / staff without org).
//  - User (in an org)   → request goes to their department Head + Org Admin.
//  - External user      → request goes to the System Admin.
//  - Head               → event waits for THEIR Organisation Admin's approval.
//  - Org Admin          → own-organisation event, live immediately.
//  - System Admin       → platform event, live immediately.
//  - Opened with ?requestId=… by a reviewer → form is pre-filled from that
//    request, and submitting creates the event and marks the request accepted.
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { addDoc, collection, doc, getDoc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator, Alert, Image, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import ChipSelect from '../components/ChipSelect';
import DateTimeField from '../components/DateTimeField';
import { Brand, Radius, Shadow } from '../constants/brand';
import { CATEGORIES, VISIBILITY } from '../constants/eventMeta';
import { toDate } from '../constants/rewards';
import { canApproveEvent, canCreateEvents, isHead, normalizeRole } from '../constants/roles';
import { useAuth } from '../context/Authcontext';
import { db, storage } from '../firebaseConfig';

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

// "Who can see this event" — two big option cards.
function AudiencePicker({ value, onChange, orgName }) {
  return (
    <View style={{ gap: 10 }}>
      {['public', 'org'].map((key) => {
        const v = VISIBILITY[key];
        const active = value === key;
        return (
          <TouchableOpacity key={key} style={[styles.audienceOption, active && styles.audienceActive]} onPress={() => onChange(key)} activeOpacity={0.85}>
            <View style={[styles.audienceIcon, active && { backgroundColor: Brand.primary }]}>
              <Ionicons name={v.icon} size={18} color={active ? '#fff' : Brand.primary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.audienceTitle}>{key === 'org' ? `Only ${orgName || 'my organisation'}` : v.label}</Text>
              <Text style={styles.audienceDesc}>{key === 'org' ? `Only members of ${orgName || 'this organisation'} can see and join` : v.desc}</Text>
            </View>
            <Ionicons name={active ? 'radio-button-on' : 'radio-button-off'} size={20} color={active ? Brand.primary : Brand.placeholder} />
          </TouchableOpacity>
        );
      })}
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

  const [title, setTitle] = useState('');
  const [tagline, setTagline] = useState('');
  const [description, setDescription] = useState('');
  const [location, setLocation] = useState('');
  const [type, setType] = useState('Individual');
  const [pricing, setPricing] = useState('Free');
  const [fee, setFee] = useState('');
  const [maxParticipants, setMaxParticipants] = useState('');
  const [startDate, setStartDate] = useState(at(1, 10));
  const [endDate, setEndDate] = useState(at(1, 17));
  const [image, setImage] = useState(null);
  const [category, setCategory] = useState('Technical');
  const [visibility, setVisibility] = useState('public');
  const [motivation, setMotivation] = useState('');
  const [resources, setResources] = useState('');
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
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
          setPricing(r.fee > 0 ? 'Paid' : 'Free');
          setFee(r.fee > 0 ? String(r.fee) : '');
          setMaxParticipants(r.maxParticipants ? String(r.maxParticipants) : '');
          if (r.category) setCategory(r.category);
          if (r.audience === 'org' || r.audience === 'public') setVisibility(r.audience);
          if (toDate(r.startDate)) setStartDate(toDate(r.startDate));
          if (toDate(r.endDate)) setEndDate(toDate(r.endDate));
        }
      } catch (e) {
        console.error('Load request error:', e);
        Alert.alert('Error', 'Could not load the event request.');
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
    if (isRequestMode && motivation.trim().length < 20) next.motivation = 'Tell the reviewers why this event matters (at least 20 characters)';
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const eventFields = () => ({
    title: title.trim(),
    tagline: tagline.trim(),
    description: description.trim(),
    location: location.trim(),
    type,
    category,
    fee: pricing === 'Paid' ? Number(fee) : 0,
    maxParticipants: maxParticipants.trim() ? Number(maxParticipants) : null,
    startDate,
    endDate,
  });

  const submitRequest = async () => {
    if (myOrgId && !user.department) {
      Alert.alert(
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
      audience: myOrgId ? visibility : 'public',
      orgId: myOrgId,
      orgName: myOrgName,
      department: myOrgId ? user.department : '',
      status: 'pending',
      createdAt: serverTimestamp(),
    });
    Alert.alert('Request sent', myOrgId
      ? `Your request was sent to the Head of ${user.department} at ${myOrgName}. You can track it in Event Requests.`
      : 'Your request was sent to the platform admins. You can track it in Event Requests.');
    router.back();
  };

  const submitEvent = async () => {
    // Poster upload is optional: if Storage fails (e.g. billing disabled),
    // the event is still created and shows a placeholder instead.
    let imageUrl = null;
    let posterFailed = false;
    if (image) {
      try {
        const blob = await (await fetch(image)).blob();
        const storageRef = ref(storage, `events/${new Date().getTime()}-${user.uid}`);
        await uploadBytes(storageRef, blob);
        imageUrl = await getDownloadURL(storageRef);
      } catch (e) {
        console.warn('Poster upload failed:', e);
        posterFailed = true;
      }
    }

    const eventRef = await addDoc(collection(db, 'events'), {
      ...eventFields(),
      image: imageUrl,
      organizerId: user.uid,
      organizerName: user.fullName || '',
      organizerRole: role,
      department: user.department || '',
      orgId: myOrgId,
      orgName: myOrgName,
      // Org events: chosen audience (an Org Admin confirms it while approving).
      // Platform events are always public.
      visibility: myOrgId ? visibility : 'public',
      status: autoApprove ? 'approved' : 'pending',
      isFeatured: false,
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
      ? 'Your event is live in Discover.'
      : `Your event was sent to the Organisation Admin of ${myOrgName || 'your organisation'} for approval.`;
    Alert.alert('Event created', posterFailed ? `${msg}\n\nThe poster could not be uploaded, so a placeholder will be shown.` : msg);
    router.back();
  };

  const handleSubmit = async () => {
    if (!user) return;
    if (!validate()) {
      Alert.alert('Check the form', 'Some fields need your attention.');
      return;
    }
    setSubmitting(true);
    try {
      if (isRequestMode) await submitRequest();
      else await submitEvent();
    } catch (error) {
      console.error('Submit error:', error);
      Alert.alert('Error', 'Could not submit. Please try again.\n\n' + (error.message || ''));
    } finally {
      setSubmitting(false);
    }
  };

  if (loadingRequest) {
    return <View style={styles.centered}><ActivityIndicator size="large" color={Brand.primary} /></View>;
  }

  const banner = isRequestMode
    ? { icon: 'paper-plane-outline', color: Brand.info, bg: Brand.infoSoft, text: !myOrgId
      ? 'You are an external user, so your request will be reviewed by the platform admins.'
      : user?.department ? `Your request will be sent to the Head of ${user.department} at ${myOrgName}.` : 'Set your department in Account Settings so your request reaches the right Head.' }
    : autoApprove
      ? { icon: 'flash-outline', color: Brand.success, bg: Brand.successSoft, text: myOrgId ? `As the Organisation Admin, your ${myOrgName} event goes live immediately.` : 'As a System Admin, your platform event goes live immediately.' }
      : myOrgId
        ? { icon: 'time-outline', color: Brand.warning, bg: Brand.warningSoft, text: `Your event will be reviewed by the Organisation Admin of ${myOrgName} before it goes live.` }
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
    ? (myOrgId
      ? [
        { icon: 'paper-plane', title: 'You send the request', desc: 'Your pitch, schedule and preferred audience' },
        { icon: 'person-outline', title: `Head of ${user?.department || 'your department'}`, desc: `Reviews it and can turn it into an event (or your ${myOrgName} Org Admin can)` },
        { icon: 'shield-checkmark-outline', title: `${myOrgName} Organisation Admin`, desc: 'Approves the event and decides who can see it' },
        { icon: 'megaphone-outline', title: 'Event goes live', desc: 'Visible in Discover — you get notified in Event Requests' },
      ]
      : [
        { icon: 'paper-plane', title: 'You send the request', desc: 'Your pitch and preferred schedule' },
        { icon: 'shield-checkmark-outline', title: 'Platform admins', desc: 'A System Admin reviews it and can create the event' },
        { icon: 'megaphone-outline', title: 'Event goes live', desc: 'Open to everyone in Discover' },
      ])
    : null;

  const audienceLabel = isRequestMode
    ? 'Who should this event be for?'
    : autoApprove ? 'Who can see this event?' : 'Preferred audience';
  const audienceHint = isRequestMode
    ? 'A suggestion — the Organisation Admin makes the final call when approving.'
    : autoApprove ? 'You can change this later from Manage Events.'
      : isHead(role) ? `Your ${myOrgName} Organisation Admin confirms or changes this while approving.` : '';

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
            <Field label="Location / Venue" placeholder="e.g. Main Auditorium, Block A" value={location} max={80} error={errors.location} style={{ marginBottom: 0 }}
              onChangeText={(t) => { setLocation(t); clear('location'); }} />
          </View>

          <Text style={styles.sectionLabel}>2 · PARTICIPATION</Text>
          <View style={styles.card}>
            <Text style={styles.label}>Event type</Text>
            <ChipSelect
              options={[{ value: 'Individual', label: 'Individual', icon: 'person-outline' }, { value: 'Team', label: 'Team', icon: 'people-outline' }]}
              value={type}
              onChange={setType}
              style={{ marginBottom: 16 }}
            />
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

          {myOrgId ? (
            <>
              <Text style={styles.sectionLabel}>4 · AUDIENCE</Text>
              <View style={styles.card}>
                <Text style={styles.label}>{audienceLabel}</Text>
                <AudiencePicker value={visibility} onChange={setVisibility} orgName={myOrgName} />
                {audienceHint ? <Text style={[styles.hint, { marginTop: 10 }]}>{audienceHint}</Text> : null}
              </View>
            </>
          ) : null}

          {isRequestMode && (
            <>
              <Text style={styles.sectionLabel}>{myOrgId ? 5 : 4} · YOUR PITCH</Text>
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
  multilineSm: { minHeight: 84, textAlignVertical: 'top' },
  progressWrap: { flexDirection: 'row', alignItems: 'center', marginBottom: 14 },
  progressTrack: { flex: 1, height: 6, borderRadius: 3, backgroundColor: Brand.surfaceAlt, overflow: 'hidden' },
  progressFill: { height: '100%', borderRadius: 3, backgroundColor: Brand.primary },
  progressText: { marginLeft: 10, fontSize: 12, fontWeight: '700', color: Brand.textSubtle, minWidth: 96, textAlign: 'right' },
  audienceOption: { flexDirection: 'row', alignItems: 'center', padding: 12, borderRadius: Radius.md, borderWidth: 1.5, borderColor: Brand.border },
  audienceActive: { borderColor: Brand.primary, backgroundColor: Brand.primarySoft },
  audienceIcon: { width: 36, height: 36, borderRadius: 10, backgroundColor: Brand.primarySoft, alignItems: 'center', justifyContent: 'center', marginRight: 12 },
  audienceTitle: { fontSize: 14.5, fontWeight: '700', color: Brand.text },
  audienceDesc: { fontSize: 12.5, color: Brand.textSubtle, marginTop: 1 },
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
  durationRow: { flexDirection: 'row', alignItems: 'center', marginTop: -2 },
  durationText: { marginLeft: 6, fontSize: 12.5, color: Brand.textSubtle, fontWeight: '600' },
  saveButton: { flexDirection: 'row', justifyContent: 'center', backgroundColor: Brand.primary, paddingVertical: 16, borderRadius: Radius.md, alignItems: 'center', shadowColor: Brand.primary, shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.3, shadowRadius: 12, elevation: 5 },
  saveButtonText: { color: Brand.onPrimary, fontSize: 17, fontWeight: '700', marginLeft: 8 },
});

export default OrganizeEventScreen;
