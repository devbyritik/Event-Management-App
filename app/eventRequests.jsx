// Event Requests
//  - User:         "My Requests" — track status, cancel while pending, raise a new one
//                  (only users who belong to an organisation can raise requests).
//  - Head:         review requests from their own department in their organisation.
//  - Org Admin:    review requests from every department of their organisation.
//  - System Admin: review requests from external users (no organisation).
// Reviewers can turn a request into an event (opens the pre-filled form) or reject it with a note.
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { Stack, useRouter } from 'expo-router';
import { collection, deleteDoc, doc, onSnapshot, query, serverTimestamp, updateDoc, where } from 'firebase/firestore';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Modal, Pressable, StyleSheet, Text, TextInput, TouchableOpacity, View, Platform } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import TextTabs from '../components/TextTabs';
import { Brand, Radius, Shadow } from '../constants/brand';
import { formatDateTime, toDate } from '../constants/rewards';
import { canReviewRequests, isHead, isOrgAdmin, isSysAdmin, normalizeRole } from '../constants/roles';
import { useAuth } from '../context/Authcontext';
import { db } from '../firebaseConfig';
import { appAlert } from '../lib/dialog';
import { hasGeo, openInMaps } from '../lib/places';
import { eventPlan, modeLabel, timeLabel } from '../lib/activityPlan';
import { teamSizeLabel } from '../lib/teams';
import { allowsMultipleActivities, eventActivities } from '../constants/eventMeta';

const INK = '#1F1A3D';
const MUTED = '#6B6785';
const LINE = '#E9E5F5';

const STATUS = {
  pending: { label: 'Pending', color: Brand.warning, bg: Brand.warningSoft, icon: 'time-outline' },
  accepted: { label: 'Event created', color: Brand.success, bg: Brand.successSoft, icon: 'checkmark-circle-outline' },
  rejected: { label: 'Rejected', color: Brand.error, bg: Brand.errorBg, icon: 'close-circle-outline' },
};

function StatusPill({ status }) {
  const s = STATUS[status] || STATUS.pending;
  return (
    <View style={[styles.pill, { backgroundColor: s.bg }]}>
      <Ionicons name={s.icon} size={12} color={s.color} />
      <Text style={[styles.pillText, { color: s.color }]}>{s.label}</Text>
    </View>
  );
}

export default function EventRequestsScreen() {
  const { user } = useAuth();
  const router = useRouter();
  const role = normalizeRole(user?.role);
  const reviewer = canReviewRequests(role);
  const sys = isSysAdmin(role);
  const myOrg = user?.orgId || '';
  // Heads need an organisation + department, Org Admins an organisation, to receive requests.
  const headWithoutDept = (isHead(role) && (!user?.department || !myOrg)) || (isOrgAdmin(role) && !myOrg);

  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState(reviewer ? 'pending' : 'all');
  const [expanded, setExpanded] = useState(null);
  const [rejecting, setRejecting] = useState(null); // request being rejected
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!user || headWithoutDept) return;
    const col = collection(db, 'eventRequests');
    const q = !reviewer
      ? query(col, where('requesterId', '==', user.uid))
      : sys
        ? query(col, where('orgId', '==', ''))
        : isOrgAdmin(role)
          ? query(col, where('orgId', '==', myOrg))
          : query(col, where('orgId', '==', myOrg), where('department', '==', user.department));
    const unsub = onSnapshot(q, (snap) => {
      const rows = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      rows.sort((a, b) => (toDate(b.createdAt)?.getTime() || Date.now()) - (toDate(a.createdAt)?.getTime() || Date.now()));
      setRequests(rows);
      setLoading(false);
    }, (error) => {
      console.error('Requests error:', error);
      setLoading(false);
    });
    return () => unsub();
  }, [user, reviewer, role, headWithoutDept, sys, myOrg]);

  const counts = useMemo(() => ({
    all: requests.length,
    pending: requests.filter((r) => r.status === 'pending').length,
    accepted: requests.filter((r) => r.status === 'accepted').length,
    rejected: requests.filter((r) => r.status === 'rejected').length,
  }), [requests]);

  const visible = filter === 'all' ? requests : requests.filter((r) => r.status === filter);

  const cancelRequest = (r) => {
    appAlert('Cancel request?', `"${r.title}" will be withdrawn.`, [
      { text: 'Keep', style: 'cancel' },
      { text: 'Withdraw', style: 'destructive', onPress: async () => {
        try { await deleteDoc(doc(db, 'eventRequests', r.id)); }
        catch (e) { appAlert('Error', 'Could not cancel the request. ' + e.message); }
      } },
    ]);
  };

  const confirmReject = async () => {
    if (!rejecting) return;
    setBusy(true);
    try {
      await updateDoc(doc(db, 'eventRequests', rejecting.id), {
        status: 'rejected',
        reviewNote: note.trim(),
        reviewedBy: user.uid,
        reviewedByName: user.fullName || '',
        reviewedAt: serverTimestamp(),
      });
      setRejecting(null);
      setNote('');
    } catch (e) {
      appAlert('Error', 'Could not reject the request. ' + e.message);
    } finally {
      setBusy(false);
    }
  };

  // Website: same data and actions, drawn for wide screens (see web/).
  if (Platform.OS === 'web') {
    const EventRequestsWeb = require('../web/EventRequests').default;
    return (
      <EventRequestsWeb
        loading={loading} reviewer={reviewer} items={visible} filter={filter} setFilter={setFilter} counts={counts} myOrg={myOrg}
        blocked={!headWithoutDept ? '' : isOrgAdmin(role) ? 'Your account is not linked to an organisation yet. Ask the System Admin to assign you to one.' : 'Your organisation or department is not set. Ask your Organisation Admin to set it.'}
        sub={!reviewer ? 'Ideas pitched to your Department Head' : sys ? 'From users without an organisation' : isOrgAdmin(role) ? `All departments of ${user?.orgName || 'your organisation'}` : [user?.department || 'Your department', user?.orgName].filter(Boolean).join(', ')}
        onCancel={cancelRequest} rejecting={rejecting} setRejecting={setRejecting} note={note} setNote={setNote} busy={busy} confirmReject={confirmReject}
      />
    );
  }

  const renderItem = ({ item }) => {
    const open = expanded === item.id;
    return (
      <View style={styles.card}>
        <TouchableOpacity activeOpacity={0.8} onPress={() => setExpanded(open ? null : item.id)}>
          <View style={styles.cardTop}>
            <Text style={styles.cardTitle} numberOfLines={2}>{item.title}</Text>
            <StatusPill status={item.status} />
            <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={17} color={Brand.placeholder} style={{ marginLeft: 6 }} />
          </View>
          {item.tagline ? <Text style={styles.tagline} numberOfLines={open ? undefined : 1}>{item.tagline}</Text> : null}
          <View style={styles.metaRow}>
            <Ionicons name="calendar-outline" size={13} color={Brand.textSubtle} />
            <Text style={styles.meta} numberOfLines={1}>{formatDateTime(item.startDate)}</Text>
          </View>
          {reviewer ? (
            <View style={styles.metaRow}>
              <Ionicons name="person-outline" size={13} color={Brand.textSubtle} />
              <Text style={styles.meta} numberOfLines={1}>{item.requesterName}{item.requesterInstituteId ? ` · ${item.requesterInstituteId}` : ''} · {item.department || item.orgName || 'External user'}</Text>
            </View>
          ) : (
            <View style={styles.metaRow}>
              <Ionicons name="school-outline" size={13} color={Brand.textSubtle} />
              <Text style={styles.meta} numberOfLines={1}>{item.orgId ? `Sent to Head of ${item.department} · ${item.orgName}` : 'Sent to the platform admins'}</Text>
            </View>
          )}
        </TouchableOpacity>

        {open && (
          <View style={styles.details}>
            <Text style={styles.description}>{item.description}</Text>
            <View style={styles.detailGrid}>
              <View style={styles.venueRow}>
                <Text style={[styles.detail, { flexShrink: 1 }]}><Text style={styles.detailKey}>Venue: </Text>{item.location}</Text>
                {hasGeo(item) ? (
                  <TouchableOpacity style={styles.mapLink} onPress={() => openInMaps(item.geo, item.location)} hitSlop={10} accessibilityRole="link" accessibilityLabel={`Open ${item.location || 'the venue'} in maps`}>
                    <Ionicons name="location" size={14} color={Brand.primary} />
                    <Text style={styles.mapLinkText}>Open map</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
              <Text style={styles.detail}><Text style={styles.detailKey}>Type: </Text>{eventPlan(item).length ? 'Set for each activity' : eventActivities(item).length > 1 && item.type !== 'Team' ? 'Set when the event is created' : item.type === 'Team' ? `Team · ${teamSizeLabel(item)}` : item.type}</Text>
              <Text style={styles.detail}><Text style={styles.detailKey}>Fee: </Text>{item.fee > 0 ? `₹${item.fee}` : 'Free'}</Text>
              <Text style={styles.detail}><Text style={styles.detailKey}>Ends: </Text>{formatDateTime(item.endDate)}</Text>
              {item.maxParticipants ? <Text style={styles.detail}><Text style={styles.detailKey}>Expected: </Text>{item.maxParticipants}</Text> : null}
              {item.category ? <Text style={styles.detail}><Text style={styles.detailKey}>Category: </Text>{item.category}</Text> : null}
              {eventActivities(item).length ? (
                <Text style={styles.detail}>
                  <Text style={styles.detailKey}>Activities: </Text>{eventActivities(item).join(', ')}
                  {eventPlan(item).length ? ` (${allowsMultipleActivities(item) ? 'participants can pick several' : 'participants pick one'})` : ''}
                </Text>
              ) : null}
              {eventPlan(item).map((a) => (
                <Text key={a.id} style={styles.detail}><Text style={styles.detailKey}>{a.name}: </Text>{[modeLabel(a), timeLabel(a), a.venue, a.limit ? `limit ${a.limit}` : ''].filter(Boolean).join(' · ')}</Text>
              ))}
            </View>
            {item.motivation ? (
              <View style={{ marginTop: 10 }}>
                <Text style={styles.detailKey}>Why this event</Text>
                <Text style={styles.description}>{item.motivation}</Text>
              </View>
            ) : null}
            {item.resources ? (
              <View style={{ marginTop: 6 }}>
                <Text style={styles.detailKey}>Needs</Text>
                <Text style={styles.description}>{item.resources}</Text>
              </View>
            ) : null}
          </View>
        )}

        {item.status === 'rejected' && item.reviewNote ? (
          <View style={styles.noteBox}>
            <Text style={styles.noteTitle}>Note from {item.reviewedByName || 'reviewer'}</Text>
            <Text style={styles.noteText}>{item.reviewNote}</Text>
          </View>
        ) : null}
        {item.status === 'accepted' && item.eventId ? (
          <TouchableOpacity style={styles.linkRow} onPress={() => router.push(`/event/${item.eventId}`)}>
            <Ionicons name="open-outline" size={15} color={Brand.primary} />
            <Text style={styles.linkText}>View event{item.reviewedByName ? ` · created by ${item.reviewedByName}` : ''}</Text>
          </TouchableOpacity>
        ) : null}

        {item.status === 'pending' && (
          <View style={styles.actions}>
            {reviewer ? (
              <>
                <TouchableOpacity style={[styles.btn, styles.btnGhostDanger]} onPress={() => { setRejecting(item); setNote(''); }}>
                  <Ionicons name="close" size={16} color={Brand.error} />
                  <Text style={[styles.btnText, { color: Brand.error }]}>Reject</Text>
                </TouchableOpacity>
                <TouchableOpacity style={[styles.btn, styles.btnPrimary]} onPress={() => router.push({ pathname: '/organizeEvent', params: { requestId: item.id } })}>
                  <Ionicons name="add-circle-outline" size={16} color={Brand.onPrimary} />
                  <Text style={[styles.btnText, { color: Brand.onPrimary }]}>Create Event</Text>
                </TouchableOpacity>
              </>
            ) : (
              <TouchableOpacity style={[styles.btn, styles.btnGhostDanger]} onPress={() => cancelRequest(item)}>
                <Ionicons name="trash-outline" size={16} color={Brand.error} />
                <Text style={[styles.btnText, { color: Brand.error }]}>Withdraw</Text>
              </TouchableOpacity>
            )}
          </View>
        )}
      </View>
    );
  };

  if (loading && user && !headWithoutDept) {
    return <View style={[styles.centered, { backgroundColor: '#F1ECFB' }]}><ActivityIndicator size="large" color={Brand.primary} /></View>;
  }

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom', 'left', 'right']}>
      {/* No header bar: compact top row + text filters instead. */}
      <Stack.Screen options={{ headerShown: false }} />
      <LinearGradient colors={['#ECE6FF', '#F6E8F3', '#F1E8FA', '#E3ECFF']} locations={[0, 0.35, 0.65, 1]} style={StyleSheet.absoluteFill} pointerEvents="none" />
      <View style={styles.head}>
        <View style={styles.topRow}>
          <TouchableOpacity style={styles.backRound} onPress={() => router.back()} hitSlop={8} accessibilityLabel="Back">
            <Ionicons name="arrow-back" size={20} color={INK} />
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            <Text style={styles.title} numberOfLines={1}>{reviewer ? 'Review Requests' : 'My Event Requests'}</Text>
            <Text style={styles.subtitle} numberOfLines={1}>
              {reviewer
                ? sys ? 'From users without an organisation'
                  : isOrgAdmin(role) ? `All departments · ${user?.orgName || 'your organisation'}`
                    : `${user?.department || 'Your department'}${user?.orgName ? ` · ${user.orgName}` : ''}`
                : 'Ideas pitched to your Department Head'}
            </Text>
          </View>
        </View>
        <TextTabs
          style={styles.tabs}
          contentStyle={{ paddingHorizontal: 2 }}
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'pending', label: 'Pending', count: counts.pending, tone: reviewer ? 'alert' : undefined },
            { value: 'accepted', label: 'Accepted', count: counts.accepted },
            { value: 'rejected', label: 'Rejected', count: counts.rejected },
            { value: 'all', label: 'All', count: counts.all },
          ]}
        />
      </View>

      {headWithoutDept ? (
        <View style={styles.centered}>
          <Ionicons name="school-outline" size={40} color={Brand.textSubtle} />
          <Text style={styles.emptyText}>{isOrgAdmin(role) ? 'Your account is not linked to an organisation yet. Ask the System Admin to assign you to one.' : 'Your organisation or department is not set yet. Ask your Organisation Admin to assign them.'}</Text>
        </View>
      ) : (
        <FlatList
          data={visible}
          keyExtractor={(i) => i.id}
          renderItem={renderItem}
          contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: reviewer ? 24 : 96, flexGrow: 1 }}
          ListEmptyComponent={
            <View style={styles.centered}>
              <View style={styles.emptyIcon}><Ionicons name="file-tray-outline" size={32} color={Brand.primary} /></View>
              <Text style={styles.emptyTitle}>{filter === 'all' ? 'No requests yet' : `No ${filter} requests`}</Text>
              <Text style={styles.emptyText}>{reviewer ? 'New requests will show up here.' : myOrg ? 'Tap New Request to pitch an event idea.' : 'Join an organisation to pitch event ideas.'}</Text>
            </View>
          }
        />
      )}

      {!reviewer && (
        <TouchableOpacity
          style={styles.fab}
          onPress={() => router.push(myOrg ? '/organizeEvent' : '/joinOrganization')}
          activeOpacity={0.85}
        >
          <LinearGradient colors={['#7B5CFA', '#5B3FD9']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.fabInner}>
            <Ionicons name={myOrg ? 'add' : 'business-outline'} size={20} color="#fff" />
            <Text style={styles.fabText}>{myOrg ? 'New Request' : 'Join organisation to request'}</Text>
          </LinearGradient>
        </TouchableOpacity>
      )}

      <Modal transparent animationType="fade" visible={!!rejecting} onRequestClose={() => setRejecting(null)}>
        <Pressable style={styles.backdrop} onPress={() => !busy && setRejecting(null)}>
          <Pressable style={styles.dialog} onPress={() => {}}>
            <Text style={styles.dialogTitle}>Reject request</Text>
            <Text style={styles.dialogSub}>&quot;{rejecting?.title}&quot; by {rejecting?.requesterName}</Text>
            <TextInput
              style={styles.noteInput}
              placeholder="Reason (optional, visible to the requester)"
              placeholderTextColor={Brand.placeholder}
              value={note}
              onChangeText={setNote}
              multiline
              maxLength={300}
            />
            <View style={styles.actions}>
              <TouchableOpacity style={[styles.btn, styles.btnGhost]} onPress={() => setRejecting(null)} disabled={busy}>
                <Text style={[styles.btnText, { color: Brand.textMuted }]}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.btn, styles.btnDanger]} onPress={confirmReject} disabled={busy}>
                {busy ? <ActivityIndicator color="#fff" /> : <Text style={[styles.btnText, { color: '#fff' }]}>Reject</Text>}
              </TouchableOpacity>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F1ECFB' },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  // Top row + text filters
  head: { paddingHorizontal: 20, paddingTop: 8, borderBottomWidth: 1, borderBottomColor: LINE },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  backRound: {
    width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.85)', borderWidth: 1, borderColor: '#E6E1F7',
  },
  title: { fontSize: 22, fontWeight: '800', color: INK, letterSpacing: -0.5 },
  subtitle: { fontSize: 13, color: MUTED, marginTop: 1 },
  tabs: { marginTop: 12 },
  // Request card
  card: { backgroundColor: '#FFFFFF', borderRadius: 18, padding: 14, marginBottom: 10, borderWidth: 1, borderColor: LINE },
  cardTop: { flexDirection: 'row', alignItems: 'center' },
  pill: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, paddingVertical: 3, borderRadius: Radius.pill, marginLeft: 8 },
  pillText: { fontSize: 11, fontWeight: '800', marginLeft: 4 },
  cardTitle: { flex: 1, fontSize: 16, fontWeight: '800', color: INK, letterSpacing: -0.2 },
  tagline: { fontSize: 13, color: MUTED, marginTop: 3 },
  metaRow: { flexDirection: 'row', alignItems: 'center', marginTop: 5 },
  meta: { fontSize: 12.5, color: MUTED, marginLeft: 6, flex: 1 },
  details: { marginTop: 10, paddingTop: 10, borderTopWidth: 1, borderTopColor: LINE },
  description: { fontSize: 14, color: Brand.textMuted, lineHeight: 20 },
  detailGrid: { marginTop: 10 },
  venueRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  mapLink: { flexDirection: 'row', alignItems: 'center', gap: 3, flexShrink: 0, marginTop: 4 },
  mapLinkText: { fontSize: 13, fontWeight: '700', color: Brand.primary },
  detail: { fontSize: 13.5, color: Brand.text, marginTop: 4 },
  detailKey: { color: Brand.textSubtle, fontWeight: '600' },
  noteBox: { marginTop: 12, backgroundColor: Brand.errorBg, padding: 10, borderRadius: Radius.md },
  noteTitle: { fontSize: 12, fontWeight: '700', color: Brand.error },
  noteText: { fontSize: 13.5, color: Brand.text, marginTop: 2 },
  linkRow: { flexDirection: 'row', alignItems: 'center', marginTop: 12 },
  linkText: { color: Brand.primary, fontWeight: '700', marginLeft: 6, fontSize: 13.5 },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', marginTop: 12, gap: 8 },
  btn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingVertical: 9, paddingHorizontal: 14, borderRadius: 12, minWidth: 96 },
  btnText: { fontWeight: '700', fontSize: 14, marginLeft: 4 },
  btnPrimary: { backgroundColor: Brand.primary },
  btnDanger: { backgroundColor: Brand.error },
  btnGhost: { backgroundColor: Brand.surfaceAlt },
  btnGhostDanger: { backgroundColor: Brand.errorBg, borderWidth: 1, borderColor: Brand.errorSoft },
  emptyIcon: { width: 64, height: 64, borderRadius: 32, backgroundColor: 'rgba(124,108,230,0.10)', alignItems: 'center', justifyContent: 'center' },
  emptyTitle: { fontSize: 16, fontWeight: '800', color: INK, marginTop: 12 },
  emptyText: { fontSize: 13.5, color: MUTED, marginTop: 4, textAlign: 'center' },
  fab: { position: 'absolute', right: 20, bottom: 24, borderRadius: 26, ...Shadow.lg, shadowColor: Brand.primary },
  fabInner: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 18, height: 50, borderRadius: 25 },
  fabText: { color: '#fff', fontWeight: '700', fontSize: 15, marginLeft: 6 },
  backdrop: { flex: 1, backgroundColor: Brand.overlay, justifyContent: 'center', padding: 24 },
  dialog: { backgroundColor: Brand.surface, borderRadius: Radius.xl, padding: 20 },
  dialogTitle: { fontSize: 19, fontWeight: '800', color: Brand.text },
  dialogSub: { fontSize: 13.5, color: Brand.textSubtle, marginTop: 4 },
  noteInput: { marginTop: 14, minHeight: 90, textAlignVertical: 'top', backgroundColor: Brand.surfaceAlt, borderRadius: Radius.md, borderWidth: 1.5, borderColor: Brand.inputBorder, padding: 12, fontSize: 15, color: Brand.text },
});
