// Entry tickets for one registration (id = registration id "<eventId>_<uid>").
// ONE QR per registration: your own for an individual event, a single TEAM QR that admits the
// whole team for a team event. It can be shared (as an image) with team members.
// Event with an activity plan (id = "<eventId>_<uid>"): one ticket per person for everything they
// joined, listed on it. Tickets made before this feature existed are created the first time this screen opens.
import { Ionicons } from '@expo/vector-icons';
import { File, Paths } from 'expo-file-system';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { doc, getDoc, onSnapshot, writeBatch } from 'firebase/firestore';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Brand, Radius, Shadow } from '../../constants/brand';
import { formatDateTime, toDate } from '../../constants/rewards';
import { useAuth } from '../../context/Authcontext';
import { db } from '../../firebaseConfig';
import useNow from '../../hooks/useNow';
import { appAlert } from '../../lib/dialog';
import { chosenActivities } from '../../constants/eventMeta';
import { joinLabel, useMyRegistrations } from '../../lib/registrations';
import { eventPlan, timeLabel } from '../../lib/activityPlan';
import {
  HOLDER_ROLE_LABEL, addTicketsToBatch, isDaily, isUsed, loadTeam, personalTicket, ticketPayload, useMyTickets,
} from '../../lib/tickets';

export default function TicketsScreen() {
  const { id } = useLocalSearchParams();
  const registrationId = String(id || '');
  const { user } = useAuth();
  const router = useRouter();
  const now = useNow(30000);
  const uid = user?.uid;

  const [registration, setRegistration] = useState(null);
  const [regLoaded, setRegLoaded] = useState(false);
  const [event, setEvent] = useState(null);
  const [generating, setGenerating] = useState(false);
  const [genFailed, setGenFailed] = useState(false);
  const tried = useRef(false);
  const qrRefs = useRef({});
  const { tickets, secrets, loading, reload } = useMyTickets(registrationId, uid);

  useEffect(() => {
    if (!registrationId || !uid) return;
    (async () => {
      const reg = await getDoc(doc(db, 'registrations', registrationId)).catch(() => null);
      if (reg?.exists()) return { id: reg.id, ...reg.data() };
      // Activities: no registration has this id, but my entry in the event does.
      const entry = await getDoc(doc(db, 'eventEntries', registrationId)).catch(() => null);
      if (!entry?.data()?.activities || entry.data().uid !== uid) return null;
      const { eventId } = entry.data();
      return { ...personalTicket({ id: eventId }, uid), eventId, userId: uid, planned: true };
    })().then(setRegistration).finally(() => setRegLoaded(true));
  }, [registrationId, uid]);

  const { items: myRegistrations } = useMyRegistrations(registration?.planned ? uid : null);
  const joins = myRegistrations.find((r) => r.id === registrationId)?.joins || [];
  const plan = eventPlan(event);
  const activities = joins.map((r) => {
    const a = plan.find((x) => x.id === r.activityId);
    return { id: r.id, label: joinLabel(r), when: a ? timeLabel(a) : '', venue: a?.venue || '' };
  });

  useEffect(() => {
    if (!registration?.eventId) return undefined;
    return onSnapshot(doc(db, 'events', registration.eventId), (s) => {
      setEvent(s.exists() ? { id: s.id, ...s.data() } : null);
    }, () => setEvent(null));
  }, [registration?.eventId]);

  const endMs = toDate(event?.endDate)?.getTime() ?? toDate(registration?.eventEndDate)?.getTime() ?? null;
  const ended = endMs != null && endMs <= now;

  // Registrations from before tickets existed: create the tickets once.
  useEffect(() => {
    if (loading || tried.current || !registration || !event || !user || tickets.length > 0) return;
    if (endMs == null || ended || registration.userId !== user.uid) return; // only the registrant creates it
    tried.current = true;
    (async () => {
      setGenerating(true);
      try {
        let legacyTeam = null;
        if (registration.type === 'Team' && !(registration.memberIds || []).length) {
          legacyTeam = (await loadTeam(registration.teamId)) || { members: registration.teamMembers || [] };
        }
        const batch = writeBatch(db);
        await addTicketsToBatch(batch, { event, registration, user, legacyTeam });
        await batch.commit();
        reload();
      } catch {
        setGenFailed(true);
      } finally {
        setGenerating(false);
      }
    })();
  }, [loading, registration, event, user, tickets.length, registrationId, endMs, ended, reload]);

  const retry = () => { tried.current = false; setGenFailed(false); setRegistration((r) => (r ? { ...r } : r)); };

  const shareQr = (ticket) => {
    const ref = qrRefs.current[ticket.id];
    if (!ref?.toDataURL) {
      appAlert('Can\'t share', 'The QR code is not ready yet. Please try again.');
      return;
    }
    ref.toDataURL(async (base64) => {
      try {
        const name = `ticket-${(ticket.teamName || ticket.holderName).replace(/[^A-Za-z0-9]+/g, '-').slice(0, 30) || 'member'}.png`;
        if (Platform.OS === 'web') {
          require('../../lib/webFiles').saveBase64(base64, name, 'image/png');
          return;
        }
        const file = new File(Paths.cache, name);
        if (file.exists) file.delete();
        file.create();
        await file.write(base64, { encoding: 'base64' });
        await Sharing.shareAsync(file.uri, { mimeType: 'image/png', dialogTitle: ticket.teamName ? `Team ${ticket.teamName} ticket` : `Ticket for ${ticket.holderName}` });
      } catch {
        appAlert('Can\'t share', 'Sharing is not available right now. Please try again.');
      }
    });
  };

  // Website: same data and actions, drawn for wide screens (see web/).
  if (Platform.OS === 'web') {
    const TicketWeb = require('../../web/Ticket').default;
    return (
      <TicketWeb
        user={user} ready={regLoaded && !(registration && loading)} registration={registration} activities={activities} event={event} tickets={tickets} secrets={secrets}
        ended={ended} generating={generating} genFailed={genFailed} retry={retry} qrRefs={qrRefs} onShare={shareQr}
      />
    );
  }

  if (!regLoaded || (registration && loading)) {
    return <View style={styles.centered}><ActivityIndicator size="large" color={Brand.primary} /></View>;
  }
  if (!registration) {
    return (
      <View style={styles.centered}>
        <Ionicons name="ticket-outline" size={40} color={Brand.placeholder} />
        <Text style={styles.emptyText}>Registration not found.</Text>
      </View>
    );
  }

  const isTeam = registration.type === 'Team';

  return (
    <SafeAreaView style={styles.container} edges={['bottom', 'left', 'right']}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <TouchableOpacity style={styles.eventCard} activeOpacity={0.8} onPress={() => router.push(`/event/${registration.eventId}`)}>
          <Text style={styles.eventTitle}>{registration.eventName || event?.title}</Text>
          {isTeam ? <Text style={styles.eventMeta}>Team: {registration.teamName}</Text> : null}
          {activities.map((a) => (
            <View key={a.id} style={styles.activity}>
              <Text style={styles.activityName}>{a.label}</Text>
              <Text style={styles.eventMeta}>{[a.when, a.venue].filter(Boolean).join(' · ')}</Text>
            </View>
          ))}
          {chosenActivities(registration).length ? (
            <Text style={styles.eventMeta}>Activit{chosenActivities(registration).length !== 1 ? 'ies' : 'y'}: {chosenActivities(registration).join(', ')}</Text>
          ) : null}
          <Text style={styles.eventMeta}>
            {ended ? 'Ended' : 'Valid until'} {formatDateTime(event?.endDate || registration.eventEndDate)}
          </Text>
          {registration.location || event?.location ? <Text style={styles.eventMeta}>📍 {registration.location || event.location}</Text> : null}
        </TouchableOpacity>

        {!ended && tickets.length > 0 ? (
          <View style={styles.note}>
            <Ionicons name="shield-checkmark-outline" size={18} color={Brand.primary} />
            <Text style={styles.noteText}>
              {isTeam
                ? 'This one QR admits your whole team — scan it once at the entrance with everyone together.'
                : 'Show this QR at the entrance.'}
              {' '}It works {isDaily(event) ? 'once every day' : 'once'}, only for this event, and expires when the event ends. Don&apos;t post it publicly.
            </Text>
          </View>
        ) : null}

        {generating ? (
          <View style={styles.genBox}>
            <ActivityIndicator color={Brand.primary} />
            <Text style={styles.genText}>Creating your entry tickets…</Text>
          </View>
        ) : null}

        {!generating && tickets.length === 0 ? (
          <View style={styles.genBox}>
            <Ionicons name={ended ? 'time-outline' : 'alert-circle-outline'} size={28} color={Brand.placeholder} />
            <Text style={styles.genText}>
              {ended ? 'This event has ended — tickets are no longer issued.'
                : genFailed ? 'The ticket could not be created. Check your connection and try again.'
                  : registration.userId !== user?.uid
                    ? `Your team leader (${registration.userName || 'the leader'}) needs to open this ticket once to create it.`
                    : 'No ticket yet.'}
            </Text>
            {!ended && genFailed ? (
              <TouchableOpacity style={styles.retryBtn} onPress={retry}><Text style={styles.retryText}>Try again</Text></TouchableOpacity>
            ) : null}
          </View>
        ) : null}

        {tickets.map((t) => {
          const secret = secrets[t.id];
          const used = isUsed(t, event, now);
          const status = used
            ? { label: isDaily(event) ? 'IN TODAY' : 'CHECKED IN', color: Brand.success, bg: Brand.successSoft, icon: 'checkmark-circle' }
            : ended
              ? { label: 'EXPIRED', color: Brand.error, bg: Brand.errorBg, icon: 'close-circle' }
              : { label: 'VALID', color: Brand.primary, bg: Brand.primarySoft, icon: 'shield-checkmark' };
          return (
            <View key={t.id} style={styles.ticket}>
              <View style={styles.ticketTop}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.holder}>{isTeam ? `Team ${t.teamName || registration.teamName || ''}` : t.holderName}</Text>
                  <Text style={styles.role}>
                    {isTeam
                      ? `${HOLDER_ROLE_LABEL.team} · admits ${t.teamSize || (t.memberNames || []).length || 1} ${(t.teamSize || 1) === 1 ? 'person' : 'people'}`
                      : HOLDER_ROLE_LABEL.individual}
                  </Text>
                </View>
                <View style={[styles.badge, { backgroundColor: status.bg }]}>
                  <Ionicons name={status.icon} size={12} color={status.color} />
                  <Text style={[styles.badgeText, { color: status.color }]}>{status.label}</Text>
                </View>
              </View>

              <View style={styles.qrWrap}>
                {ended && !used ? (
                  <View style={styles.qrGone}>
                    <Ionicons name="time-outline" size={44} color={Brand.placeholder} />
                    <Text style={styles.qrGoneText}>Expired with the event</Text>
                  </View>
                ) : secret ? (
                  <View style={used && { opacity: 0.25 }}>
                    <QRCode
                      value={ticketPayload(t.id, secret)}
                      size={210}
                      ecl="M"
                      quietZone={10}
                      backgroundColor="#FFFFFF"
                      getRef={(c) => { qrRefs.current[t.id] = c; }}
                    />
                  </View>
                ) : (
                  <View style={styles.qrGone}>
                    <Ionicons name="lock-closed-outline" size={40} color={Brand.placeholder} />
                    <Text style={styles.qrGoneText}>QR not available</Text>
                  </View>
                )}
                {used ? (
                  <View style={styles.usedStamp}>
                    <Ionicons name="checkmark-circle" size={40} color={Brand.success} />
                    <Text style={styles.usedText}>{isDaily(event) ? 'Checked in today' : 'Checked in'}</Text>
                    {t.checkedInAt ? <Text style={styles.usedSub}>{formatDateTime(t.checkedInAt)}</Text> : null}
                  </View>
                ) : null}
              </View>

              {isTeam && (t.memberNames || []).length ? (
                <View style={styles.members}>
                  {(t.memberNames || []).map((n, i) => (
                    <Text key={`${n}-${i}`} style={styles.memberName} numberOfLines={1}>
                      {i === 0 ? '★ ' : '• '}{n}{i === 0 ? ' (leader)' : ''}
                    </Text>
                  ))}
                </View>
              ) : null}

              <View style={styles.ticketBottom}>
                <Text style={styles.ticketId} numberOfLines={1}>Ticket #{t.id.slice(-8).toUpperCase()}</Text>
                {secret && !ended && !used && Platform.OS !== 'web' ? (
                  <TouchableOpacity style={styles.shareBtn} onPress={() => shareQr(t)} activeOpacity={0.85}>
                    <Ionicons name="share-social-outline" size={15} color={Brand.primary} />
                    <Text style={styles.shareText}>Share</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            </View>
          );
        })}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  activity: { marginTop: 10 },
  activityName: { fontSize: 15, fontWeight: '700', color: Brand.text },
  container: { flex: 1, backgroundColor: Brand.canvas },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: Brand.canvas },
  emptyText: { fontSize: 15, color: Brand.textMuted, marginTop: 10 },
  scroll: { padding: 16, paddingBottom: 32 },
  eventCard: { backgroundColor: Brand.surface, borderRadius: Radius.lg, padding: 16, borderWidth: 1, borderColor: Brand.border, ...Shadow.sm },
  eventTitle: { fontSize: 18, fontWeight: '800', color: Brand.text },
  eventMeta: { fontSize: 13, color: Brand.textSubtle, marginTop: 4 },
  note: { flexDirection: 'row', gap: 8, backgroundColor: Brand.primarySoft, padding: 12, borderRadius: Radius.md, marginTop: 12 },
  noteText: { flex: 1, fontSize: 12.5, color: Brand.primary, lineHeight: 18 },
  genBox: { alignItems: 'center', padding: 24, gap: 10 },
  genText: { fontSize: 14, color: Brand.textMuted, textAlign: 'center' },
  retryBtn: { backgroundColor: Brand.primary, paddingHorizontal: 18, paddingVertical: 10, borderRadius: Radius.pill },
  retryText: { color: Brand.onPrimary, fontWeight: '700' },
  ticket: { backgroundColor: Brand.surface, borderRadius: Radius.lg, marginTop: 14, borderWidth: 1, borderColor: Brand.border, overflow: 'hidden', ...Shadow.sm },
  ticketTop: { flexDirection: 'row', alignItems: 'center', padding: 14, borderBottomWidth: 1, borderBottomColor: Brand.border, borderStyle: 'dashed' },
  holder: { fontSize: 16, fontWeight: '800', color: Brand.text },
  role: { fontSize: 12.5, color: Brand.textSubtle, marginTop: 2 },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 4, borderRadius: Radius.pill },
  badgeText: { fontSize: 10.5, fontWeight: '800', letterSpacing: 0.5 },
  qrWrap: { alignItems: 'center', justifyContent: 'center', paddingVertical: 18, minHeight: 250 },
  qrGone: { width: 210, height: 210, borderRadius: Radius.md, backgroundColor: Brand.surfaceAlt, alignItems: 'center', justifyContent: 'center', gap: 8 },
  qrGoneText: { fontSize: 13, color: Brand.textMuted, fontWeight: '600' },
  usedStamp: { position: 'absolute', alignItems: 'center' },
  usedText: { fontSize: 16, fontWeight: '800', color: Brand.success, marginTop: 4 },
  usedSub: { fontSize: 12, color: Brand.textMuted, marginTop: 2 },
  members: { marginHorizontal: 14, marginBottom: 12, padding: 12, borderRadius: Radius.md, backgroundColor: Brand.surfaceAlt, gap: 3 },
  memberName: { fontSize: 13.5, color: Brand.text },
  ticketBottom: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, paddingBottom: 14 },
  ticketId: { flex: 1, fontSize: 12, color: Brand.textSubtle, fontWeight: '600', letterSpacing: 0.5 },
  shareBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: Brand.primarySoft, paddingHorizontal: 12, paddingVertical: 7, borderRadius: Radius.pill },
  shareText: { color: Brand.primary, fontWeight: '700', fontSize: 13 },
});
