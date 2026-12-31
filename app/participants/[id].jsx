// Participants of an event (id = event id) — for the organiser, the event's Organisation Admin,
// System Admins and the event's team (Teachers / Volunteers). Lists every participant (team members included) with their check-in status,
// opens the QR scanner, and exports the list as Excel (.xlsx) or CSV.
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { collection, doc, onSnapshot, query, where } from 'firebase/firestore';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Linking, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View, Platform } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import ChipSelect from '../../components/ChipSelect';
import { Brand, HeaderOptions, Radius } from '../../constants/brand';
import { formatDateTime, toDate } from '../../constants/rewards';
import { eventActivities } from '../../constants/eventMeta';
import { canApproveEvent, canCreateEvents, isSysAdmin } from '../../constants/roles';
import { useAuth } from '../../context/Authcontext';
import { db } from '../../firebaseConfig';
import useNow from '../../hooks/useNow';
import { appAlert } from '../../lib/dialog';
import { ROW_LABEL, activitiesOf, buildParticipantRows, daysIn, exportParticipantRows, loadProfiles, profileIdsOf } from '../../lib/participants';
import { isEventCrew } from '../../lib/eventCrew';
import { eventTicketsQuery } from '../../lib/tickets';

// One labelled line in the participant details sheet (hidden when there is no value).
const InfoRow = ({ icon, label, value, onPress, actionIcon }) => (value ? (
  <View style={styles.infoRow}>
    <View style={styles.infoIcon}><Ionicons name={icon} size={15} color={Brand.primary} /></View>
    <View style={{ flex: 1 }}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={styles.infoValue} selectable>{value}</Text>
    </View>
    {onPress ? (
      <TouchableOpacity style={styles.infoAction} onPress={onPress} hitSlop={6} accessibilityLabel={`${label}: open`}>
        <Ionicons name={actionIcon} size={16} color={Brand.primary} />
      </TouchableOpacity>
    ) : null}
  </View>
) : null);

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
  const [activity, setActivity] = useState(''); // '' = every activity
  const [kind, setKind] = useState('all'); // all | individual | leader | member
  const [filterOpen, setFilterOpen] = useState(false);
  const [draft, setDraft] = useState({ filter: 'all', activity: '', kind: 'all' }); // inside the sheet
  const [selected, setSelected] = useState(null); // participant row whose details are open
  const insets = useSafeAreaInsets();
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
  // Activities: the event's own list, plus any older choice no longer offered.
  const offered = eventActivities(event);
  const activityList = [...offered, ...[...new Set(rows.flatMap((r) => r.activities))].filter((a) => !offered.includes(a))];
  const activityOn = activity && activityList.includes(activity) ? activity : '';
  const perActivity = (a) => rows.filter((r) => r.activities.includes(a)).length;
  const shown = rows.filter((r) => (filter === 'in' ? r.checkedIn : filter === 'out' ? !r.checkedIn : true)
    && (!activityOn || r.activities.includes(activityOn))
    && (kind === 'all' || r.role === kind)
    && (!q || r.name.toLowerCase().includes(q) || r.team.toLowerCase().includes(q) || r.phone.includes(q)
      || r.activities.some((a) => a.toLowerCase().includes(q))));

  const ended = (toDate(event?.endDate)?.getTime() ?? Infinity) <= now;
  const activeFilters = [
    filter !== 'all' && { key: 'filter', label: filter === 'in' ? 'Checked in' : 'Not checked in', clear: () => setFilter('all') },
    activityOn && { key: 'activity', label: activityOn, clear: () => setActivity('') },
    kind !== 'all' && { key: 'kind', label: ROW_LABEL[kind], clear: () => setKind('all') },
  ].filter(Boolean);
  const openFilters = () => { setDraft({ filter, activity: activityOn, kind }); setFilterOpen(true); };
  const applyFilters = () => { setFilter(draft.filter); setActivity(draft.activity); setKind(draft.kind); setFilterOpen(false); };
  // How many rows the sheet's current choice would show (search term included).
  const draftCount = rows.filter((r) => (draft.filter === 'in' ? r.checkedIn : draft.filter === 'out' ? !r.checkedIn : true)
    && (!draft.activity || r.activities.includes(draft.activity))
    && (draft.kind === 'all' || r.role === draft.kind)
    && (!q || r.name.toLowerCase().includes(q) || r.team.toLowerCase().includes(q) || r.phone.includes(q)
      || r.activities.some((a) => a.toLowerCase().includes(q)))).length;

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

  // Website: same data and actions, drawn for wide screens (see web/).
  if (Platform.OS === 'web') {
    const ParticipantsWeb = require('../../web/Participants').default;
    const picked = selected ? rows.find((r) => r.key === selected.key) || selected : null;
    const profile = (picked?.uid && profiles[picked.uid]) || {};
    return (
      <ParticipantsWeb
        state={!eventLoaded || (allowed && regLoading) ? 'loading' : event && allowed ? 'ok' : 'no'}
        event={event} rows={rows} shown={shown} registrations={registrations} checkedIn={checkedIn} profiles={profiles}
        term={term} setTerm={setTerm} filter={filter} setFilter={setFilter} kind={kind} setKind={setKind} activity={activityOn} setActivity={setActivity} activities={activityList}
        ended={ended} exporting={exporting} onExport={doExport} selected={selected} setSelected={setSelected} detail={picked} profile={profile}
        email={profile.email && !String(profile.email).endsWith('@techfest.app') ? profile.email : ''}
        teammates={picked?.team && !picked.joins ? rows.filter((r) => r.regId === picked.regId && r.key !== picked.key) : []}
      />
    );
  }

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
    <TouchableOpacity style={styles.row} onPress={() => setSelected(item)} activeOpacity={0.75} accessibilityLabel={`${item.name}, view details`}>
      <View style={styles.avatar}>
        <Text style={styles.avatarText}>{(item.name || 'P').charAt(0).toUpperCase()}</Text>
        <View style={[styles.dot, { backgroundColor: item.checkedIn ? Brand.success : Brand.borderStrong }]} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.name} numberOfLines={1}>{item.name}</Text>
        <Text style={styles.sub} numberOfLines={1}>
          {ROW_LABEL[item.role] || 'Participant'}{item.team && !item.joins ? ` · ${item.team}` : ''}{item.phone ? ` · ${item.phone}` : ''}
        </Text>
        {item.activities.length ? (
          <View style={styles.actRow}>
            <Ionicons name="layers-outline" size={11} color={Brand.primary} />
            <Text style={styles.actText} numberOfLines={1}>{activitiesOf(item).join(' · ')}</Text>
          </View>
        ) : null}
        {!item.ticketId && (item.joins || item.role !== 'member') ? <Text style={[styles.sub, { color: Brand.warning }]}>Ticket not issued yet</Text> : null}
      </View>
      {item.checkedIn ? (
        <View style={styles.inBadge}>
          <Ionicons name="checkmark" size={11} color={Brand.success} />
          <Text style={styles.inText}>IN</Text>
        </View>
      ) : null}
      <Ionicons name="chevron-forward" size={16} color={Brand.placeholder} />
    </TouchableOpacity>
  );

  // ---------- Participant details ----------
  const detail = selected ? rows.find((r) => r.key === selected.key) || selected : null; // live check-in status
  const prof = (detail?.uid && profiles[detail.uid]) || {};
  const email = prof.email && !String(prof.email).endsWith('@techfest.app') ? prof.email : '';
  const teammates = detail && detail.team && !detail.joins ? rows.filter((r) => r.regId === detail.regId && r.key !== detail.key) : [];
  const openLink = (url) => Linking.openURL(url).catch(() => appAlert('Could not open', 'No app was found for this action.'));

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom', 'left', 'right']}>
      {/* No header bar: compact top row instead. */}
      <Stack.Screen options={{ headerShown: false }} />
      <LinearGradient colors={['#ECE6FF', '#F6E8F3', '#F1E8FA', '#E3ECFF']} locations={[0, 0.35, 0.65, 1]} style={StyleSheet.absoluteFill} pointerEvents="none" />
      <View style={styles.topRow}>
        <TouchableOpacity style={styles.backRound} onPress={() => router.back()} hitSlop={8} accessibilityLabel="Back">
          <Ionicons name="arrow-back" size={20} color={Brand.text} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.topTitle} numberOfLines={1}>Participants</Text>
          <Text style={styles.topSub} numberOfLines={1}>{event.title}</Text>
        </View>
      </View>
      <FlatList
        data={shown}
        keyExtractor={(r) => r.key}
        renderItem={renderRow}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingHorizontal: 14, paddingTop: 2, paddingBottom: 20 }}
        ListHeaderComponent={
          <View>
            <View style={styles.whenRow}>
              <Ionicons name="calendar-outline" size={13} color={Brand.textSubtle} />
              <Text style={styles.meta} numberOfLines={1}>{formatDateTime(event.startDate)} → {formatDateTime(event.endDate)}</Text>
            </View>

            <View style={styles.stats}>
              <View style={styles.stat}><Text style={styles.statNum}>{registrations.length}</Text><Text style={styles.statLabel}>Registrations</Text></View>
              <View style={styles.stat}><Text style={styles.statNum}>{rows.length}</Text><Text style={styles.statLabel}>Participants</Text></View>
              <View style={styles.stat}><Text style={[styles.statNum, { color: Brand.success }]}>{checkedIn}</Text><Text style={styles.statLabel}>Checked in</Text></View>
            </View>

            {/* Scan + export in one row */}
            <View style={styles.actionRow}>
              {!ended ? (
                <TouchableOpacity style={styles.scanBtn} onPress={() => router.push(`/scanTickets/${event.id}`)} activeOpacity={0.85}>
                  <Ionicons name="scan" size={17} color={Brand.onPrimary} />
                  <Text style={styles.scanText}>Scan Tickets</Text>
                </TouchableOpacity>
              ) : (
                <View style={styles.endedNote}>
                  <Ionicons name="time-outline" size={15} color={Brand.textMuted} />
                  <Text style={styles.endedText} numberOfLines={1}>Event ended</Text>
                </View>
              )}
              <TouchableOpacity style={styles.exportBtn} onPress={() => doExport('xlsx')} disabled={!!exporting} activeOpacity={0.85} accessibilityLabel="Export Excel">
                {exporting === 'xlsx' ? <ActivityIndicator size="small" color={Brand.success} /> : <Ionicons name="grid-outline" size={16} color={Brand.success} />}
                <Text style={[styles.exportText, { color: Brand.success }]}>Excel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.exportBtn} onPress={() => doExport('csv')} disabled={!!exporting} activeOpacity={0.85} accessibilityLabel="Export CSV">
                {exporting === 'csv' ? <ActivityIndicator size="small" color={Brand.primary} /> : <Ionicons name="document-text-outline" size={16} color={Brand.primary} />}
                <Text style={[styles.exportText, { color: Brand.primary }]}>CSV</Text>
              </TouchableOpacity>
            </View>

            {/* Search + Filters */}
            <View style={styles.searchRow}>
              <View style={styles.searchBox}>
                <Ionicons name="search" size={15} color={Brand.placeholder} />
                <TextInput
                  style={styles.searchInput}
                  value={term}
                  onChangeText={setTerm}
                  placeholder={activityList.length ? 'Search name, team, phone, activity' : 'Search name, team or phone'}
                  placeholderTextColor={Brand.placeholder}
                  autoCorrect={false}
                />
                {term ? (
                  <TouchableOpacity onPress={() => setTerm('')} hitSlop={8} accessibilityLabel="Clear search">
                    <Ionicons name="close-circle" size={16} color={Brand.placeholder} />
                  </TouchableOpacity>
                ) : null}
              </View>
              <TouchableOpacity style={[styles.filterBtn, activeFilters.length > 0 && styles.filterBtnOn]} onPress={openFilters} activeOpacity={0.85} accessibilityLabel={`Filters${activeFilters.length ? `, ${activeFilters.length} on` : ''}`}>
                <Ionicons name="options-outline" size={17} color={activeFilters.length ? '#fff' : Brand.primary} />
                {activeFilters.length ? <View style={styles.filterCount}><Text style={styles.filterCountText}>{activeFilters.length}</Text></View> : null}
              </TouchableOpacity>
            </View>
            {activeFilters.length > 0 && (
              <View style={styles.activeRow}>
                {activeFilters.map((f) => (
                  <TouchableOpacity key={f.key} style={styles.activeChip} onPress={f.clear} activeOpacity={0.8} accessibilityLabel={`Remove filter ${f.label}`}>
                    <Text style={styles.activeChipText} numberOfLines={1}>{f.label}</Text>
                    <Ionicons name="close" size={13} color={Brand.primary} />
                  </TouchableOpacity>
                ))}
                <TouchableOpacity onPress={() => { setFilter('all'); setActivity(''); setKind('all'); }} hitSlop={6}>
                  <Text style={styles.clearAll}>Clear all</Text>
                </TouchableOpacity>
              </View>
            )}
            <Text style={styles.countLine}>Showing {shown.length} of {rows.length}</Text>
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

      {/* ---------- Filters sheet ---------- */}
      <Modal visible={filterOpen} transparent animationType="slide" onRequestClose={() => setFilterOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setFilterOpen(false)} />
        <View style={[styles.sheet, { paddingBottom: 16 + insets.bottom }]}>
          <View style={styles.handle} />
          <View style={styles.sheetHead}>
            <Text style={styles.sheetTitle}>Filters</Text>
            <TouchableOpacity onPress={() => setDraft({ filter: 'all', activity: '', kind: 'all' })} hitSlop={8}>
              <Text style={styles.clearAll}>Reset</Text>
            </TouchableOpacity>
          </View>
          <ScrollView style={{ maxHeight: 420 }} showsVerticalScrollIndicator={false}>
            <Text style={styles.sheetLabel}>Check-in</Text>
            <ChipSelect
              size="sm"
              value={draft.filter}
              onChange={(v) => setDraft((d) => ({ ...d, filter: v }))}
              options={[
                { value: 'all', label: `All (${rows.length})` },
                { value: 'in', label: `Checked in (${checkedIn})` },
                { value: 'out', label: `Not yet (${rows.length - checkedIn})` },
              ]}
            />
            <Text style={styles.sheetLabel}>Participant type</Text>
            <ChipSelect
              size="sm"
              value={draft.kind}
              onChange={(v) => setDraft((d) => ({ ...d, kind: v }))}
              options={[
                { value: 'all', label: 'All' },
                ...['individual', 'leader', 'member']
                  .filter((k) => rows.some((r) => r.role === k))
                  .map((k) => ({ value: k, label: `${ROW_LABEL[k]} (${rows.filter((r) => r.role === k).length})` })),
              ]}
            />
            {activityList.length > 0 && (
              <>
                <Text style={styles.sheetLabel}>Activity</Text>
                {[{ value: '', label: 'All activities', n: rows.length }, ...activityList.map((a) => ({ value: a, label: a, n: perActivity(a) }))].map((o) => {
                  const on = draft.activity === o.value;
                  return (
                    <TouchableOpacity key={o.value || '_all'} style={[styles.optRow, on && styles.optRowOn]} onPress={() => setDraft((d) => ({ ...d, activity: o.value }))} activeOpacity={0.8} accessibilityRole="radio" accessibilityState={{ checked: on }}>
                      <Ionicons name={on ? 'radio-button-on' : 'radio-button-off'} size={19} color={on ? Brand.primary : Brand.placeholder} />
                      <Text style={styles.optText} numberOfLines={1}>{o.label}</Text>
                      <Text style={styles.optCount}>{o.n}</Text>
                    </TouchableOpacity>
                  );
                })}
              </>
            )}
          </ScrollView>
          <TouchableOpacity style={styles.applyBtn} onPress={applyFilters} activeOpacity={0.85}>
            <Text style={styles.applyText}>Show {draftCount} participant{draftCount !== 1 ? 's' : ''}</Text>
          </TouchableOpacity>
        </View>
      </Modal>

      {/* ---------- Participant details sheet ---------- */}
      <Modal visible={!!detail} transparent animationType="slide" onRequestClose={() => setSelected(null)}>
        <Pressable style={styles.backdrop} onPress={() => setSelected(null)} />
        {detail ? (
          <View style={[styles.sheet, { paddingBottom: 16 + insets.bottom }]}>
            <View style={styles.handle} />
            <View style={styles.detailHead}>
              <View style={[styles.avatar, styles.avatarLg]}>
                <Text style={[styles.avatarText, { fontSize: 20 }]}>{(detail.name || 'P').charAt(0).toUpperCase()}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.sheetTitle} numberOfLines={2}>{detail.name}</Text>
                <Text style={styles.sub}>{ROW_LABEL[detail.role] || 'Participant'}{detail.team && !detail.joins ? ` · Team ${detail.team}` : ''}</Text>
              </View>
              <View style={[styles.statusPill, { backgroundColor: detail.checkedIn ? Brand.successSoft : Brand.surfaceAlt }]}>
                <Ionicons name={detail.checkedIn ? 'checkmark-circle' : 'time-outline'} size={13} color={detail.checkedIn ? Brand.success : Brand.textMuted} />
                <Text style={[styles.statusText, { color: detail.checkedIn ? Brand.success : Brand.textMuted }]}>{detail.checkedIn ? 'Checked in' : 'Not yet'}</Text>
              </View>
            </View>
            <ScrollView style={{ maxHeight: 440 }} showsVerticalScrollIndicator={false}>
              {detail.activities.length ? (
                <View style={styles.detailActs}>
                  {activitiesOf(detail).map((a) => (
                    <View key={a} style={styles.actChip}><Ionicons name="layers-outline" size={12} color={Brand.primary} /><Text style={styles.actChipText}>{a}</Text></View>
                  ))}
                </View>
              ) : null}
              {detail.details.length ? (
                <View style={styles.infoCard}>
                  {detail.details.map((d) => <InfoRow key={d.key} icon="musical-notes-outline" label={d.key} value={d.value} />)}
                </View>
              ) : null}
              <View style={styles.infoCard}>
                <InfoRow icon="call-outline" label="Phone" value={detail.phone || prof.phoneNumber || ''} actionIcon="call" onPress={() => openLink(`tel:${String(detail.phone || prof.phoneNumber).replace(/[^\d+]/g, '')}`)} />
                <InfoRow icon="mail-outline" label="Email" value={email} actionIcon="send" onPress={() => openLink(`mailto:${email}`)} />
                <InfoRow icon="card-outline" label="Institute ID" value={prof.instituteId || ''} />
                <InfoRow icon="git-branch-outline" label="Department" value={prof.department || ''} />
                <InfoRow icon="business-outline" label="Organisation" value={prof.orgName || ''} />
              </View>
              <View style={styles.infoCard}>
                <InfoRow icon="person-outline" label="Registered by" value={detail.registeredBy || ''} />
                <InfoRow icon="calendar-outline" label="Registered on" value={toDate(detail.registeredOn) ? formatDateTime(detail.registeredOn) : ''} />
                <InfoRow icon="qr-code-outline" label="Ticket" value={detail.ticketId ? `#${detail.ticketId.slice(-8).toUpperCase()}${detail.team && !detail.joins ? ' (team ticket)' : ''}` : 'Not issued yet'} />
                <InfoRow icon="checkmark-done-outline" label="Checked in" value={detail.checkedIn ? `${toDate(detail.checkedInAt) ? formatDateTime(detail.checkedInAt) : 'Yes'}${detail.checkedInBy ? ` · by ${detail.checkedInBy}` : ''}` : ''} />
                <InfoRow icon="calendar-number-outline" label="Days attended" value={daysIn(detail)} />
              </View>
              {teammates.length ? (
                <View style={styles.infoCard}>
                  <Text style={styles.sheetLabel}>Team members ({teammates.length + 1})</Text>
                  {teammates.map((m) => (
                    <TouchableOpacity key={m.key} style={styles.mateRow} onPress={() => setSelected(m)} activeOpacity={0.75}>
                      <View style={styles.avatar}><Text style={styles.avatarText}>{(m.name || 'M').charAt(0).toUpperCase()}</Text></View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.name} numberOfLines={1}>{m.name}</Text>
                        <Text style={styles.sub} numberOfLines={1}>{ROW_LABEL[m.role]}{m.phone ? ` · ${m.phone}` : ''}</Text>
                      </View>
                      <Ionicons name="chevron-forward" size={15} color={Brand.placeholder} />
                    </TouchableOpacity>
                  ))}
                </View>
              ) : null}
            </ScrollView>
            <TouchableOpacity style={[styles.applyBtn, styles.closeBtn]} onPress={() => setSelected(null)} activeOpacity={0.85}>
              <Text style={[styles.applyText, { color: Brand.textMuted }]}>Close</Text>
            </TouchableOpacity>
          </View>
        ) : null}
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F1ECFB' },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingTop: 8, paddingBottom: 8 },
  backRound: {
    width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.85)', borderWidth: 1, borderColor: '#E6E1F7',
  },
  topTitle: { fontSize: 21, fontWeight: '800', color: Brand.text, letterSpacing: -0.4 },
  topSub: { fontSize: 12.5, color: Brand.textMuted, marginTop: 1 },
  whenRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: Brand.canvas, gap: 10 },
  emptyText: { fontSize: 14.5, color: Brand.textMuted, textAlign: 'center' },
  meta: { flex: 1, fontSize: 12, color: Brand.textSubtle },
  // Small metric cards
  stats: { flexDirection: 'row', gap: 8, marginTop: 8 },
  stat: { flex: 1, backgroundColor: Brand.surface, borderRadius: 12, paddingVertical: 7, alignItems: 'center', borderWidth: 1, borderColor: Brand.border },
  statNum: { fontSize: 17, fontWeight: '800', color: Brand.text },
  statLabel: { fontSize: 10.5, color: Brand.textSubtle, fontWeight: '600', marginTop: 1 },
  // Scan + export row
  actionRow: { flexDirection: 'row', gap: 8, marginTop: 10 },
  scanBtn: { flex: 1.4, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: Brand.primary, height: 40, borderRadius: 12 },
  scanText: { color: Brand.onPrimary, fontWeight: '800', fontSize: 14 },
  endedNote: { flex: 1.4, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, backgroundColor: Brand.surfaceAlt, height: 40, borderRadius: 12 },
  endedText: { fontSize: 13, color: Brand.textMuted, fontWeight: '600' },
  exportBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, backgroundColor: Brand.surface, height: 40, borderRadius: 12, borderWidth: 1, borderColor: Brand.border },
  exportText: { fontWeight: '700', fontSize: 13.5 },
  // Search + filter
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10 },
  searchBox: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 7, backgroundColor: Brand.surface, borderRadius: 12, paddingHorizontal: 12, height: 40, borderWidth: 1, borderColor: Brand.border },
  searchInput: { flex: 1, fontSize: 13.5, color: Brand.text, paddingVertical: 0 },
  filterBtn: { width: 40, height: 40, borderRadius: 12, backgroundColor: Brand.primarySoft, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: Brand.primaryBorder },
  filterBtnOn: { backgroundColor: Brand.primary, borderColor: Brand.primary },
  filterCount: { position: 'absolute', top: -5, right: -5, minWidth: 16, height: 16, borderRadius: 8, paddingHorizontal: 3, backgroundColor: '#E5383B', alignItems: 'center', justifyContent: 'center' },
  filterCountText: { color: '#fff', fontSize: 9.5, fontWeight: '800' },
  activeRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6, marginTop: 8 },
  activeChip: { flexDirection: 'row', alignItems: 'center', gap: 4, maxWidth: 200, backgroundColor: Brand.primarySoft, paddingHorizontal: 10, paddingVertical: 5, borderRadius: Radius.pill },
  activeChipText: { fontSize: 12, fontWeight: '700', color: Brand.primary, flexShrink: 1 },
  clearAll: { fontSize: 12.5, fontWeight: '700', color: Brand.error },
  countLine: { fontSize: 11.5, color: Brand.textSubtle, fontWeight: '600', marginTop: 10, marginBottom: 2, marginLeft: 2 },
  // Participant card (compact)
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: Brand.surface, paddingVertical: 9, paddingHorizontal: 10, borderRadius: 14, borderWidth: 1, borderColor: Brand.border, marginTop: 6 },
  avatar: { width: 34, height: 34, borderRadius: 17, backgroundColor: Brand.primarySoft, alignItems: 'center', justifyContent: 'center' },
  avatarLg: { width: 48, height: 48, borderRadius: 24 },
  avatarText: { fontSize: 14, fontWeight: '800', color: Brand.primary },
  dot: { position: 'absolute', right: -1, bottom: -1, width: 11, height: 11, borderRadius: 6, borderWidth: 2, borderColor: Brand.surface },
  name: { fontSize: 14, fontWeight: '700', color: Brand.text },
  sub: { fontSize: 12, color: Brand.textSubtle, marginTop: 1 },
  inBadge: { flexDirection: 'row', alignItems: 'center', gap: 2, backgroundColor: Brand.successSoft, paddingHorizontal: 7, paddingVertical: 3, borderRadius: Radius.pill },
  inText: { fontSize: 10.5, fontWeight: '800', color: Brand.success },
  actRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 },
  actText: { flex: 1, fontSize: 11.5, color: Brand.primary, fontWeight: '600' },
  // Sheets
  backdrop: { flex: 1, backgroundColor: Brand.overlay },
  sheet: { backgroundColor: Brand.surface, borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: 16, paddingTop: 10 },
  handle: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: Brand.borderStrong, marginBottom: 12 },
  sheetHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 },
  sheetTitle: { fontSize: 18, fontWeight: '800', color: Brand.text },
  sheetLabel: { fontSize: 12.5, fontWeight: '800', color: Brand.textSubtle, marginTop: 12, marginBottom: 8, marginLeft: 2 },
  optRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 9, paddingHorizontal: 10, borderRadius: 12, marginBottom: 2 },
  optRowOn: { backgroundColor: Brand.primarySoft },
  optText: { flex: 1, fontSize: 14.5, fontWeight: '600', color: Brand.text },
  optCount: { fontSize: 12.5, fontWeight: '700', color: Brand.textSubtle },
  applyBtn: { marginTop: 12, height: 46, borderRadius: 14, backgroundColor: Brand.primary, alignItems: 'center', justifyContent: 'center' },
  applyText: { color: '#fff', fontWeight: '800', fontSize: 15 },
  closeBtn: { backgroundColor: Brand.surfaceAlt },
  // Participant details
  detailHead: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 10 },
  statusPill: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 9, paddingVertical: 4, borderRadius: Radius.pill },
  statusText: { fontSize: 11.5, fontWeight: '800' },
  detailActs: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 8 },
  actChip: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: Brand.primarySoft, paddingHorizontal: 10, paddingVertical: 5, borderRadius: Radius.pill },
  actChipText: { fontSize: 12.5, fontWeight: '700', color: Brand.primary },
  infoCard: { backgroundColor: Brand.surfaceAlt, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 4, marginTop: 8 },
  infoRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 },
  infoIcon: { width: 30, height: 30, borderRadius: 10, backgroundColor: Brand.surface, alignItems: 'center', justifyContent: 'center' },
  infoLabel: { fontSize: 11, fontWeight: '700', color: Brand.textSubtle },
  infoValue: { fontSize: 14, fontWeight: '600', color: Brand.text, marginTop: 1 },
  infoAction: { width: 32, height: 32, borderRadius: 16, backgroundColor: Brand.primarySoft, alignItems: 'center', justifyContent: 'center' },
  mateRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 7 },
});
