// Event Requests
//  - User:         "My Requests" — track status, cancel while pending, raise a new one
//                  (only users who belong to an organisation can raise requests).
//  - Head:         review requests from their own department in their organisation.
//  - Org Admin:    review requests from every department of their organisation.
//  - System Admin: review requests from external users (no organisation).
// Reviewers can turn a request into an event (opens the pre-filled form) or reject it with a note.
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { collection, deleteDoc, doc, onSnapshot, query, serverTimestamp, updateDoc, where } from 'firebase/firestore';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Modal, Pressable, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import ChipSelect from '../components/ChipSelect';
import { Brand, Radius, Shadow } from '../constants/brand';
import { formatDateTime, toDate } from '../constants/rewards';
import { canReviewRequests, isHead, isOrgAdmin, isSysAdmin, normalizeRole } from '../constants/roles';
import { useAuth } from '../context/Authcontext';
import { db } from '../firebaseConfig';
import { appAlert } from '../lib/dialog';
import { hasGeo, openInMaps } from '../lib/places';
import { teamSizeLabel } from '../lib/teams';
import { allowsMultipleActivities, eventActivities } from '../constants/eventMeta';

const STATUS = {
  pending: { label: 'PENDING', color: Brand.warning, bg: Brand.warningSoft, icon: 'time-outline' },
  accepted: { label: 'EVENT CREATED', color: Brand.success, bg: Brand.successSoft, icon: 'checkmark-circle-outline' },
  rejected: { label: 'REJECTED', color: Brand.error, bg: Brand.errorBg, icon: 'close-circle-outline' },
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

  const renderItem = ({ item }) => {
    const open = expanded === item.id;
    return (
      <View style={styles.card}>
        <TouchableOpacity activeOpacity={0.8} onPress={() => setExpanded(open ? null : item.id)}>
          <View style={styles.cardTop}>
            <StatusPill status={item.status} />
            <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={Brand.placeholder} />
          </View>
          <Text style={styles.cardTitle}>{item.title}</Text>
          {item.tagline ? <Text style={styles.tagline}>{item.tagline}</Text> : null}
          <View style={styles.metaRow}>
            <Ionicons name="calendar-outline" size={13} color={Brand.textSubtle} />
            <Text style={styles.meta}>{formatDateTime(item.startDate)}</Text>
          </View>
          {reviewer ? (
            <View style={styles.metaRow}>
              <Ionicons name="person-outline" size={13} color={Brand.textSubtle} />
              <Text style={styles.meta}>{item.requesterName}{item.requesterInstituteId ? ` · ${item.requesterInstituteId}` : ''} · {item.department || item.orgName || 'External user'}</Text>
            </View>
          ) : (
            <View style={styles.metaRow}>
              <Ionicons name="school-outline" size={13} color={Brand.textSubtle} />
              <Text style={styles.meta}>{item.orgId ? `Sent to Head of ${item.department} · ${item.orgName}` : 'Sent to the platform admins'}</Text>
            </View>
          )}
        </TouchableOpacity>

        {open && (
          <View style={styles.details}>
            <Text style={styles.description}>{item.description}</Text>
            <View style={styles.detailGrid}>
              <Text style={styles.detail}><Text style={styles.detailKey}>Venue: </Text>{item.location}</Text>
              <Text style={styles.detail}><Text style={styles.detailKey}>Type: </Text>{item.type === 'Team' ? `Team · ${teamSizeLabel(item)}` : item.type}</Text>
              {hasGeo(item) ? (
                <Text style={[styles.detail, { color: Brand.primary }]} onPress={() => openInMaps(item.geo, item.location)}>
                  <Text style={styles.detailKey}>Pinned: </Text>{item.geo.address || 'Open map'} ↗
                </Text>
              ) : null}
              <Text style={styles.detail}><Text style={styles.detailKey}>Fee: </Text>{item.fee > 0 ? `₹${item.fee}` : 'Free'}</Text>
              <Text style={styles.detail}><Text style={styles.detailKey}>Ends: </Text>{formatDateTime(item.endDate)}</Text>
              {item.maxParticipants ? <Text style={styles.detail}><Text style={styles.detailKey}>Expected: </Text>{item.maxParticipants}</Text> : null}
              {item.category ? <Text style={styles.detail}><Text style={styles.detailKey}>Category: </Text>{item.category}</Text> : null}
              {eventActivities(item).length ? (
                <Text style={styles.detail}>
                  <Text style={styles.detailKey}>Activities: </Text>{eventActivities(item).join(', ')}
                  {eventActivities(item).length > 1 ? ` (${allowsMultipleActivities(item) ? 'participants can pick several' : 'participants pick one'})` : ''}
                </Text>
              ) : null}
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
    return <View style={styles.centered}><ActivityIndicator size="large" color={Brand.primary} /></View>;
  }

  return (
    <SafeAreaView style={styles.container} edges={['bottom', 'left', 'right']}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>{reviewer ? 'Review Requests' : 'My Event Requests'}</Text>
        <Text style={styles.headerSub}>
          {reviewer
            ? sys ? 'Requests from external users (not in any organisation)'
              : isOrgAdmin(role) ? `Requests from all departments of ${user?.orgName || 'your organisation'}`
                : `Requests from ${user?.department || 'your department'} · ${user?.orgName || ''}`
            : 'Ideas you have pitched to your Department Head'}
        </Text>
        <ChipSelect
          size="sm"
          style={{ marginTop: 12 }}
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'pending', label: `Pending (${counts.pending})` },
            { value: 'accepted', label: `Accepted (${counts.accepted})` },
            { value: 'rejected', label: `Rejected (${counts.rejected})` },
            { value: 'all', label: `All (${counts.all})` },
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
          contentContainerStyle={{ padding: 16, paddingBottom: 100, flexGrow: 1 }}
          ListEmptyComponent={
            <View style={styles.centered}>
              <View style={styles.emptyIcon}><Ionicons name="file-tray-outline" size={32} color={Brand.primary} /></View>
              <Text style={styles.emptyText}>{reviewer ? 'Nothing here right now.' : "You haven't raised any requests yet."}</Text>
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
          <Ionicons name={myOrg ? 'add' : 'business-outline'} size={22} color={Brand.onPrimary} />
          <Text style={styles.fabText}>{myOrg ? 'New Request' : 'Join organisation to request'}</Text>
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
  container: { flex: 1, backgroundColor: Brand.canvas },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: Brand.canvas },
  header: { backgroundColor: Brand.surface, paddingHorizontal: 16, paddingTop: 14, paddingBottom: 14, borderBottomWidth: 1, borderBottomColor: Brand.border },
  headerTitle: { fontSize: 22, fontWeight: '800', color: Brand.text, letterSpacing: -0.3 },
  headerSub: { fontSize: 13.5, color: Brand.textSubtle, marginTop: 2 },
  card: { backgroundColor: Brand.surface, borderRadius: Radius.lg, padding: 16, marginBottom: 12, borderWidth: 1, borderColor: Brand.border, ...Shadow.sm },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  pill: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, paddingVertical: 3, borderRadius: Radius.pill },
  pillText: { fontSize: 10.5, fontWeight: '800', letterSpacing: 0.6, marginLeft: 4 },
  cardTitle: { fontSize: 17, fontWeight: '800', color: Brand.text },
  tagline: { fontSize: 13.5, color: Brand.textMuted, marginTop: 2 },
  metaRow: { flexDirection: 'row', alignItems: 'center', marginTop: 6 },
  meta: { fontSize: 12.5, color: Brand.textSubtle, marginLeft: 6, flex: 1 },
  details: { marginTop: 12, paddingTop: 12, borderTopWidth: 1, borderTopColor: Brand.border },
  description: { fontSize: 14, color: Brand.textMuted, lineHeight: 20 },
  detailGrid: { marginTop: 10 },
  detail: { fontSize: 13.5, color: Brand.text, marginTop: 4 },
  detailKey: { color: Brand.textSubtle, fontWeight: '600' },
  noteBox: { marginTop: 12, backgroundColor: Brand.errorBg, padding: 10, borderRadius: Radius.md },
  noteTitle: { fontSize: 12, fontWeight: '700', color: Brand.error },
  noteText: { fontSize: 13.5, color: Brand.text, marginTop: 2 },
  linkRow: { flexDirection: 'row', alignItems: 'center', marginTop: 12 },
  linkText: { color: Brand.primary, fontWeight: '700', marginLeft: 6, fontSize: 13.5 },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', marginTop: 14, gap: 10 },
  btn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingVertical: 10, paddingHorizontal: 16, borderRadius: Radius.md, minWidth: 100 },
  btnText: { fontWeight: '700', fontSize: 14, marginLeft: 4 },
  btnPrimary: { backgroundColor: Brand.primary },
  btnDanger: { backgroundColor: Brand.error },
  btnGhost: { backgroundColor: Brand.surfaceAlt },
  btnGhostDanger: { backgroundColor: Brand.errorBg, borderWidth: 1, borderColor: Brand.errorSoft },
  emptyIcon: { width: 70, height: 70, borderRadius: 35, backgroundColor: Brand.primarySoft, alignItems: 'center', justifyContent: 'center' },
  emptyText: { fontSize: 15, color: Brand.textMuted, marginTop: 14, textAlign: 'center' },
  fab: { position: 'absolute', right: 20, bottom: 24, flexDirection: 'row', alignItems: 'center', backgroundColor: Brand.primary, paddingHorizontal: 18, height: 52, borderRadius: 26, ...Shadow.lg, shadowColor: Brand.primary },
  fabText: { color: Brand.onPrimary, fontWeight: '700', fontSize: 15, marginLeft: 6 },
  backdrop: { flex: 1, backgroundColor: Brand.overlay, justifyContent: 'center', padding: 24 },
  dialog: { backgroundColor: Brand.surface, borderRadius: Radius.xl, padding: 20 },
  dialogTitle: { fontSize: 19, fontWeight: '800', color: Brand.text },
  dialogSub: { fontSize: 13.5, color: Brand.textSubtle, marginTop: 4 },
  noteInput: { marginTop: 14, minHeight: 90, textAlignVertical: 'top', backgroundColor: Brand.surfaceAlt, borderRadius: Radius.md, borderWidth: 1.5, borderColor: Brand.inputBorder, padding: 12, fontSize: 15, color: Brand.text },
});
