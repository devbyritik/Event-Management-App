// Participants of an event (id = event id) — for the organiser, the event's Organisation Admin,
// System Admins and the event's team (Teachers / Volunteers). Lists every participant (team members included) with their check-in status,
// opens the QR scanner, and exports the list as Excel (.xlsx) or CSV.
import { Ionicons } from '@expo/vector-icons';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { collection, doc, onSnapshot, query, where } from 'firebase/firestore';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import ChipSelect from '../../components/ChipSelect';
import { Brand, HeaderOptions, Radius, Shadow } from '../../constants/brand';
import { formatDateTime, toDate } from '../../constants/rewards';
import { canApproveEvent, canCreateEvents, isSysAdmin } from '../../constants/roles';
import { useAuth } from '../../context/Authcontext';
import { db } from '../../firebaseConfig';
import useNow from '../../hooks/useNow';
import { appAlert } from '../../lib/dialog';
import { ROW_LABEL, buildParticipantRows, exportParticipantRows, loadProfiles, profileIdsOf } from '../../lib/participants';
import { isEventCrew } from '../../lib/eventCrew';
import { eventTicketsQuery } from '../../lib/tickets';

export default function ParticipantsScreen() {
  const { id } = useLocalSearchParams();
  const eventId = String(id || '');
  const { user } = useAuth();
  const router = useRouter();
  const now = useNow(30000);

  const [event, setEvent] = useState(null);
  const [eventLoaded, setEventLoaded] = useState(false);
  const [registrations, setRegistrations] = useState([]);
  const [tickets, setTickets] = useState([]);
  const [regLoading, setRegLoading] = useState(true);
  const [term, setTerm] = useState('');
  const [filter, setFilter] = useState('all');
  const [exporting, setExporting] = useState('');

  const allowed = !!event && !!user && (isSysAdmin(user.role) || canApproveEvent(user, event)
    || (canCreateEvents(user.role) && event.organizerId === user.uid)
    || isEventCrew(user, event)); // Teacher / Volunteer on the event's team

  useEffect(() => {
    if (!eventId) return undefined;
    return onSnapshot(doc(db, 'events', eventId), (s) => {
      setEvent(s.exists() ? { id: s.id, ...s.data() } : null);
      setEventLoaded(true);
    }, () => setEventLoaded(true));
  }, [eventId]);

  useEffect(() => {
    if (!allowed) return undefined;
    return onSnapshot(query(collection(db, 'registrations'), where('eventId', '==', eventId)), (snap) => {
      setRegistrations(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
      setRegLoading(false);
    }, () => setRegLoading(false));
  }, [allowed, eventId]);

  const uid = user?.uid;
  const role = user?.role;
  const myOrg = user?.orgId;
  const evOrg = event?.orgId || '';
  const evOrganizer = event?.organizerId || '';
  const evStaff = (event?.staffIds || []).join(',');
  useEffect(() => {
    if (!allowed) return undefined;
    const q = eventTicketsQuery({ uid, role, orgId: myOrg }, { id: eventId, orgId: evOrg, organizerId: evOrganizer, staffIds: evStaff ? evStaff.split(',') : [] });
    return onSnapshot(q, (snap) => {
      setTickets(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    }, () => setTickets([]));
  }, [allowed, eventId, uid, role, myOrg, evOrg, evOrganizer, evStaff]);

  // Registrants' profiles (phone, email, department…) — loaded once per person.
  const [profiles, setProfiles] = useState({});
  const uidKey = [...new Set(profileIdsOf(registrations).filter(Boolean))].sort().join(',');
  useEffect(() => {
    if (!uidKey) return;
    let alive = true;
    loadProfiles(uidKey.split(',')).then((found) => { if (alive) setProfiles(found); });
    return () => { alive = false; };
  }, [uidKey]);

  const rows = useMemo(() => buildParticipantRows(registrations, tickets, profiles), [registrations, tickets, profiles]);
  const checkedIn = rows.filter((r) => r.checkedIn).length;
  const q = term.trim().toLowerCase();
  const shown = rows.filter((r) => (filter === 'in' ? r.checkedIn : filter === 'out' ? !r.checkedIn : true)
    && (!q || r.name.toLowerCase().includes(q) || r.team.toLowerCase().includes(q) || r.phone.includes(q)));

  const ended = (toDate(event?.endDate)?.getTime() ?? Infinity) <= now;

  const doExport = async (format) => {
    if (!rows.length) {
      appAlert('Nothing to export', 'No one has registered for this event yet.');
      return;
    }
    setExporting(format);
    try {
      await exportParticipantRows({ event, rows, profiles, format });
    } catch {
      appAlert('Export failed', 'The file could not be created or shared. Please try again.');
    } finally {
      setExporting('');
    }
  };

  const header = <Stack.Screen options={{ ...HeaderOptions, title: 'Participants' }} />;

  if (!eventLoaded) return <View style={styles.centered}>{header}<ActivityIndicator size="large" color={Brand.primary} /></View>;
  if (!event || !allowed) {
    return (
      <View style={styles.centered}>
        {header}
        <Ionicons name="lock-closed-outline" size={36} color={Brand.placeholder} />
        <Text style={styles.emptyText}>{event ? 'Only the people running this event can see its participants.' : 'Event not found.'}</Text>
      </View>
    );
  }

  const renderRow = ({ item }) => (
    <View style={styles.row}>
      <View style={[styles.dot, { backgroundColor: item.checkedIn ? Brand.success : Brand.border }]} />
      <View style={{ flex: 1 }}>
        <Text style={styles.name} numberOfLines={1}>{item.name}</Text>
        <Text style={styles.sub} numberOfLines={1}>
          {ROW_LABEL[item.role] || 'Participant'}{item.team ? ` · ${item.team}` : ''}{item.phone ? ` · ${item.phone}` : ''}
        </Text>
        {!item.ticketId && item.role !== 'member' ? <Text style={[styles.sub, { color: Brand.warning }]}>Ticket not issued yet</Text> : null}
      </View>
      {item.checkedIn ? (
        <View style={styles.inBadge}>
          <Ionicons name="checkmark" size={12} color={Brand.success} />
          <Text style={styles.inText}>IN</Text>
        </View>
      ) : null}
    </View>
  );

  return (
    <SafeAreaView style={styles.container} edges={['bottom', 'left', 'right']}>
      {header}
      <FlatList
        data={shown}
        keyExtractor={(r) => r.key}
        renderItem={renderRow}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: 16, paddingBottom: 32 }}
        ListHeaderComponent={
          <View>
            <Text style={styles.title}>{event.title}</Text>
            <Text style={styles.meta}>{formatDateTime(event.startDate)} → {formatDateTime(event.endDate)}</Text>

            <View style={styles.stats}>
              <View style={styles.stat}><Text style={styles.statNum}>{registrations.length}</Text><Text style={styles.statLabel}>Registrations</Text></View>
              <View style={styles.stat}><Text style={styles.statNum}>{rows.length}</Text><Text style={styles.statLabel}>Participants</Text></View>
              <View style={styles.stat}><Text style={[styles.statNum, { color: Brand.success }]}>{checkedIn}</Text><Text style={styles.statLabel}>Checked in</Text></View>
            </View>

            {!ended ? (
              <TouchableOpacity style={styles.scanBtn} onPress={() => router.push(`/scanTickets/${event.id}`)} activeOpacity={0.85}>
                <Ionicons name="scan" size={20} color={Brand.onPrimary} />
                <Text style={styles.scanText}>Scan QR Tickets</Text>
              </TouchableOpacity>
            ) : (
              <View style={styles.endedNote}>
                <Ionicons name="time-outline" size={16} color={Brand.textMuted} />
                <Text style={styles.endedText}>Event ended — all tickets have expired.</Text>
              </View>
            )}

            <View style={styles.exportRow}>
              <TouchableOpacity style={styles.exportBtn} onPress={() => doExport('xlsx')} disabled={!!exporting} activeOpacity={0.85}>
                {exporting === 'xlsx' ? <ActivityIndicator size="small" color={Brand.success} /> : <Ionicons name="grid-outline" size={17} color={Brand.success} />}
                <Text style={[styles.exportText, { color: Brand.success }]}>Export Excel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.exportBtn} onPress={() => doExport('csv')} disabled={!!exporting} activeOpacity={0.85}>
                {exporting === 'csv' ? <ActivityIndicator size="small" color={Brand.primary} /> : <Ionicons name="document-text-outline" size={17} color={Brand.primary} />}
                <Text style={[styles.exportText, { color: Brand.primary }]}>Export CSV</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.searchBox}>
              <Ionicons name="search" size={16} color={Brand.placeholder} />
              <TextInput
                style={styles.searchInput}
                value={term}
                onChangeText={setTerm}
                placeholder="Search name, team or phone"
                placeholderTextColor={Brand.placeholder}
                autoCorrect={false}
              />
            </View>
            <ChipSelect
              size="sm"
              style={{ marginTop: 10, marginBottom: 6 }}
              value={filter}
              onChange={setFilter}
              options={[
                { value: 'all', label: `All (${rows.length})` },
                { value: 'in', label: `Checked in (${checkedIn})` },
                { value: 'out', label: `Not yet (${rows.length - checkedIn})` },
              ]}
            />
          </View>
        }
        ListEmptyComponent={
          regLoading ? <ActivityIndicator style={{ marginTop: 30 }} color={Brand.primary} /> : (
            <Text style={[styles.emptyText, { textAlign: 'center', marginTop: 30 }]}>
              {rows.length ? 'No participants match.' : 'No registrations yet.'}
            </Text>
          )
        }
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Brand.canvas },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: Brand.canvas, gap: 10 },
  emptyText: { fontSize: 14.5, color: Brand.textMuted, textAlign: 'center' },
  title: { fontSize: 19, fontWeight: '800', color: Brand.text },
  meta: { fontSize: 12.5, color: Brand.textSubtle, marginTop: 4 },
  stats: { flexDirection: 'row', gap: 10, marginTop: 14 },
  stat: { flex: 1, backgroundColor: Brand.surface, borderRadius: Radius.md, paddingVertical: 12, alignItems: 'center', borderWidth: 1, borderColor: Brand.border, ...Shadow.sm },
  statNum: { fontSize: 22, fontWeight: '800', color: Brand.text },
  statLabel: { fontSize: 11.5, color: Brand.textSubtle, fontWeight: '600', marginTop: 2 },
  scanBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: Brand.primary, paddingVertical: 14, borderRadius: Radius.md, marginTop: 14 },
  scanText: { color: Brand.onPrimary, fontWeight: '800', fontSize: 15.5 },
  endedNote: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: Brand.surfaceAlt, padding: 12, borderRadius: Radius.md, marginTop: 14 },
  endedText: { fontSize: 13, color: Brand.textMuted },
  exportRow: { flexDirection: 'row', gap: 10, marginTop: 10 },
  exportBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: Brand.surface, paddingVertical: 12, borderRadius: Radius.md, borderWidth: 1, borderColor: Brand.border },
  exportText: { fontWeight: '700', fontSize: 14 },
  searchBox: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: Brand.surface, borderRadius: Radius.pill, paddingHorizontal: 14, height: 42, borderWidth: 1, borderColor: Brand.border, marginTop: 14 },
  searchInput: { flex: 1, fontSize: 14, color: Brand.text, paddingVertical: 0 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: Brand.surface, padding: 12, borderRadius: Radius.md, borderWidth: 1, borderColor: Brand.border, marginTop: 8 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  name: { fontSize: 15, fontWeight: '700', color: Brand.text },
  sub: { fontSize: 12.5, color: Brand.textSubtle, marginTop: 2 },
  inBadge: { flexDirection: 'row', alignItems: 'center', gap: 3, backgroundColor: Brand.successSoft, paddingHorizontal: 8, paddingVertical: 4, borderRadius: Radius.pill },
  inText: { fontSize: 11, fontWeight: '800', color: Brand.success },
});
