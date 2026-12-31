// Gate scanner (id = event id) — for the organiser, the event's Organisation Admin and System Admins.
// Scans HeckFest QR tickets and checks people in. Every scan is verified:
//   not a HeckFest QR → rejected · ticket for another event → rejected · secret doesn't match
//   (fake / edited QR) → rejected · event ended → expired · already used → rejected.
// The Firestore rules repeat the secret, time and "only once" checks on the server.
import { Ionicons } from '@expo/vector-icons';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Haptics from 'expo-haptics';
import { Stack, useLocalSearchParams } from 'expo-router';
import { doc, onSnapshot } from 'firebase/firestore';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Brand, HeaderOptions, Radius } from '../../constants/brand';
import { formatDateTime } from '../../constants/rewards';
import { canApproveEvent, canCreateEvents, isSysAdmin } from '../../constants/roles';
import { useAuth } from '../../context/Authcontext';
import { db } from '../../firebaseConfig';
import { isEventCrew } from '../../lib/eventCrew';
import { HOLDER_ROLE_LABEL, checkInTicket, isDaily } from '../../lib/tickets';

const RESULT_STYLE = {
  ok: { color: Brand.success, bg: Brand.successSoft, icon: 'checkmark-circle', title: 'Entry allowed' },
  used: { color: Brand.warning, bg: Brand.warningSoft, icon: 'alert-circle', title: 'Already checked in' },
  expired: { color: Brand.error, bg: Brand.errorBg, icon: 'time', title: 'Ticket expired' },
  'wrong-event': { color: Brand.error, bg: Brand.errorBg, icon: 'swap-horizontal', title: 'Wrong event' },
  fake: { color: Brand.error, bg: Brand.errorBg, icon: 'close-circle', title: 'Invalid ticket' },
  invalid: { color: Brand.error, bg: Brand.errorBg, icon: 'ban', title: 'Not a HeckFest ticket' },
};

export default function ScanTicketsScreen() {
  const { id } = useLocalSearchParams();
  const eventId = String(id || '');
  const { user } = useAuth();
  const insets = useSafeAreaInsets();
  const [permission, requestPermission] = useCameraPermissions();

  const [event, setEvent] = useState(null);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [admitted, setAdmitted] = useState(0);
  const handling = useRef(false);

  useEffect(() => {
    if (!eventId) return undefined;
    return onSnapshot(doc(db, 'events', eventId), (s) => {
      setEvent(s.exists() ? { id: s.id, ...s.data() } : null);
      setLoaded(true);
    }, () => setLoaded(true));
  }, [eventId]);

  const allowed = !!event && !!user && (isSysAdmin(user.role) || canApproveEvent(user, event)
    || (canCreateEvents(user.role) && event.organizerId === user.uid)
    || isEventCrew(user, event)); // Teacher / Volunteer on the event's team

  const onScanned = async ({ data }) => {
    if (handling.current || result) return;
    handling.current = true;
    setBusy(true);
    try {
      const r = await checkInTicket({ data, event, user });
      setResult(r);
      if (r.ok) setAdmitted((n) => n + 1);
      if (Platform.OS !== 'web') {
        Haptics.notificationAsync(r.ok ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Error).catch(() => {});
      }
    } catch {
      setResult({ ok: false, code: 'fake', message: 'Could not verify this ticket. Check your connection and try again.' });
    } finally {
      setBusy(false);
      handling.current = false;
    }
  };

  // Website: the computer's camera, or a picture of the ticket (see web/).
  if (Platform.OS === 'web') {
    const ScanTicketsWeb = require('../../web/ScanTickets').default;
    const style = result ? RESULT_STYLE[result.code] || RESULT_STYLE.fake : null;
    return (
      <ScanTicketsWeb
        state={!loaded ? 'loading' : event && allowed ? 'ok' : 'no'} event={event} busy={busy} result={result} look={style}
        admitted={admitted} onScanned={onScanned} onNext={() => setResult(null)}
      />
    );
  }

  const header = <Stack.Screen options={{ ...HeaderOptions, title: 'Scan Tickets' }} />;

  if (!loaded || !permission) {
    return <View style={styles.centered}>{header}<ActivityIndicator size="large" color={Brand.primary} /></View>;
  }
  if (!event || !allowed) {
    return (
      <View style={styles.centered}>
        {header}
        <Ionicons name="lock-closed-outline" size={36} color={Brand.placeholder} />
        <Text style={styles.msg}>{event ? 'Only the people running this event can scan its tickets.' : 'Event not found.'}</Text>
      </View>
    );
  }
  if (!permission.granted) {
    return (
      <View style={styles.centered}>
        {header}
        <Ionicons name="camera-outline" size={40} color={Brand.primary} />
        <Text style={styles.msg}>Allow camera access to scan participants&apos; QR tickets.</Text>
        <TouchableOpacity style={styles.primaryBtn} onPress={requestPermission}>
          <Text style={styles.primaryText}>Allow camera</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const rs = result ? RESULT_STYLE[result.code] || RESULT_STYLE.fake : null;
  const t = result?.ticket;

  return (
    <View style={styles.container}>
      {header}
      <CameraView
        style={StyleSheet.absoluteFill}
        facing="back"
        barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
        onBarcodeScanned={result || busy ? undefined : onScanned}
      />

      <View style={styles.topBar}>
        <Text style={styles.eventName} numberOfLines={1}>{event.title}</Text>
        <Text style={styles.eventSub}>Ends {formatDateTime(event.endDate)}{isDaily(event) ? ' · One scan per day' : ''} · Admitted this session: {admitted}</Text>
      </View>

      <View style={styles.frameWrap} pointerEvents="none">
        <View style={styles.frame} />
        <Text style={styles.hint}>{busy ? 'Verifying…' : 'Point the camera at a ticket QR'}</Text>
      </View>

      {result ? (
        <View style={[styles.sheet, { paddingBottom: 20 + insets.bottom }]}>
          <View style={[styles.resultIcon, { backgroundColor: rs.bg }]}>
            <Ionicons name={rs.icon} size={40} color={rs.color} />
          </View>
          <Text style={[styles.resultTitle, { color: rs.color }]}>{rs.title}</Text>
          {t && result.code !== 'wrong-event' ? (
            <>
              <Text style={styles.holder}>{t.teamName ? `Team ${t.teamName}` : t.holderName}</Text>
              <Text style={styles.holderSub}>
                {t.teamName
                  ? `Admits ${t.teamSize || 1} ${(t.teamSize || 1) === 1 ? 'person' : 'people'} · Leader ${t.holderName}`
                  : HOLDER_ROLE_LABEL[t.holderRole] || 'Individual'}
              </Text>
              {t.teamName && (t.memberNames || []).length ? (
                <Text style={styles.memberList} numberOfLines={3}>{t.memberNames.join(' · ')}</Text>
              ) : null}
            </>
          ) : null}
          <Text style={styles.resultMsg}>
            {result.code === 'used' && t?.checkedInAt && !isDaily(event)
              ? `Checked in ${formatDateTime(t.checkedInAt)}${t.checkedInByName ? ` by ${t.checkedInByName}` : ''}.`
              : result.message}
          </Text>
          <TouchableOpacity style={[styles.primaryBtn, { alignSelf: 'stretch' }]} onPress={() => setResult(null)} activeOpacity={0.85}>
            <Ionicons name="scan" size={18} color={Brand.onPrimary} />
            <Text style={styles.primaryText}>Scan next</Text>
          </TouchableOpacity>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000' },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 12, backgroundColor: Brand.canvas },
  msg: { fontSize: 14.5, color: Brand.textMuted, textAlign: 'center' },
  primaryBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: Brand.primary, paddingHorizontal: 20, paddingVertical: 14, borderRadius: Radius.md, marginTop: 6 },
  primaryText: { color: Brand.onPrimary, fontWeight: '800', fontSize: 15.5 },
  topBar: { backgroundColor: 'rgba(0,0,0,0.55)', paddingHorizontal: 16, paddingVertical: 12 },
  eventName: { color: '#fff', fontSize: 16, fontWeight: '800' },
  eventSub: { color: 'rgba(255,255,255,0.8)', fontSize: 12, marginTop: 2 },
  frameWrap: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  frame: { width: 250, height: 250, borderRadius: 24, borderWidth: 3, borderColor: '#fff' },
  hint: { color: '#fff', marginTop: 16, fontWeight: '700', fontSize: 14, backgroundColor: 'rgba(0,0,0,0.45)', paddingHorizontal: 12, paddingVertical: 6, borderRadius: Radius.pill, overflow: 'hidden' },
  sheet: { position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: Brand.surface, borderTopLeftRadius: 26, borderTopRightRadius: 26, padding: 20, alignItems: 'center' },
  resultIcon: { width: 72, height: 72, borderRadius: 36, alignItems: 'center', justifyContent: 'center' },
  resultTitle: { fontSize: 20, fontWeight: '800', marginTop: 10 },
  holder: { fontSize: 18, fontWeight: '800', color: Brand.text, marginTop: 10 },
  holderSub: { fontSize: 13, color: Brand.textSubtle, marginTop: 2 },
  memberList: { fontSize: 13, color: Brand.text, textAlign: 'center', marginTop: 6 },
  resultMsg: { fontSize: 14, color: Brand.textMuted, textAlign: 'center', marginTop: 10, marginBottom: 8 },
});
