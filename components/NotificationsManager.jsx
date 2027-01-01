// Invisible component mounted once in the root layout. While a user is signed in it:
//   - keeps the phone's "starting soon" reminders in sync with their registrations
//   - shows a "Results are out" notification when a new certificate arrives
//   - shows a "Team invite" notification when someone invites them to a team
//   - shows a notification when a problem you reported is answered (while the app runs)
//   - opens the right screen when a notification is tapped
// On sign-out it removes all scheduled reminders.
import * as Notifications from 'expo-notifications';
import { useRouter } from 'expo-router';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';
import { POSITION_META, toDate } from '../constants/rewards';
import { statusOf } from '../constants/queryTopics';
import { db } from '../firebaseConfig';
import { useMyRegistrations } from '../lib/registrations';
import {
  CHANNELS, cancelAllEventReminders, configureNotifications, notifyNow, syncEventReminders,
} from '../lib/notifications';

const SUPPORTED = Platform.OS === 'android' || Platform.OS === 'ios';
const FRESH_MS = 30 * 60 * 1000; // only announce certificates issued in the last 30 min

export default function NotificationsManager({ uid }) {
  const router = useRouter();
  const handledResponse = useRef(null);
  const hadUser = useRef(false);

  useEffect(() => { configureNotifications(); }, []);

  // My registrations — my own and my teams' (live).
  const { items: myRegs, loaded: regsLoaded } = useMyRegistrations(uid);

  // Reminders follow the user's registrations (live).
  useEffect(() => {
    if (!SUPPORTED) return undefined;
    if (!uid) {
      if (hadUser.current) cancelAllEventReminders();
      return undefined;
    }
    hadUser.current = true;
    if (!regsLoaded) return undefined;
    const timer = setTimeout(() => syncEventReminders(myRegs), 800); // debounce bursts
    return () => clearTimeout(timer);
  }, [uid, myRegs, regsLoaded]);

  // "Results are out" — a NEW certificate for me appeared.
  useEffect(() => {
    if (!SUPPORTED || !uid) return undefined;
    let first = true;
    const announced = new Set();
    const unsub = onSnapshot(
      query(collection(db, 'certificates'), where('userId', '==', uid)),
      (snap) => {
        if (first) { first = false; return; } // existing certificates are not news
        const now = Date.now();
        snap.docChanges().forEach((ch) => {
          if (ch.type !== 'added' || announced.has(ch.doc.id)) return;
          const c = ch.doc.data();
          const issued = toDate(c.issuedAt)?.getTime();
          if (issued && now - issued > FRESH_MS) return;
          announced.add(ch.doc.id);
          const pos = c.position ? POSITION_META[c.position] : null;
          notifyNow({
            title: `🏆 Results are out: ${c.eventName || 'your event'}`,
            body: pos
              ? `${pos.medal} You won ${pos.label}! +${c.points} points. Your certificate is ready.`
              : c.type === 'coordinator'
                ? 'Your Event Co-ordinator certificate is ready.'
                : `Your participation certificate is ready.${c.points === 0 ? '' : ` +${c.points || 10} points added.`}`,
            data: { kind: 'results', eventId: c.eventId, screen: 'certificates' },
          });
        });
      },
      (error) => console.warn('Certificate listener error:', error?.message || error),
    );
    return () => unsub();
  }, [uid]);

  // "Team invite" — a NEW invitation for me appeared (existing ones at start-up are not news).
  useEffect(() => {
    if (!SUPPORTED || !uid) return undefined;
    let first = true;
    const announced = new Set();
    const unsub = onSnapshot(
      query(collection(db, 'teams'), where('invitedIds', 'array-contains', uid)),
      (snap) => {
        if (first) {
          first = false;
          snap.docs.forEach((d) => announced.add(d.id));
          return;
        }
        snap.docChanges().forEach((ch) => {
          if (ch.type !== 'added' || announced.has(ch.doc.id)) return;
          announced.add(ch.doc.id);
          const t = ch.doc.data();
          notifyNow({
            title: `👥 Team invite: ${t.teamName || 'a team'}`,
            body: `${t.leaderName || 'A team leader'} invited you to join their team. Tap to accept or decline.`,
            data: { kind: 'invite', screen: 'teams', teamId: ch.doc.id },
            channel: CHANNELS.invites,
          });
        });
        // Forget answered invitations so a new invite to the same team is announced again.
        const live = new Set(snap.docs.map((d) => d.id));
        [...announced].forEach((id) => { if (!live.has(id)) announced.delete(id); });
      },
      (error) => console.warn('Invite listener error:', error?.message || error),
    );
    return () => unsub();
  }, [uid]);

  // "Your query has an answer" — one of my queries became unread.
  useEffect(() => {
    if (!SUPPORTED || !uid) return undefined;
    let known = null; // query id → how many messages + status, when last seen
    return onSnapshot(
      query(collection(db, 'userQueries'), where('uid', '==', uid)),
      (snap) => {
        const next = new Map(snap.docs.map((d) => [d.id, `${(d.data().messages || []).length}${d.data().status}`]));
        if (known) {
          snap.docs.forEach((d) => {
            const q = d.data();
            if (!q.userUnread || known.get(d.id) === next.get(d.id)) return;
            const last = (q.messages || [])[(q.messages || []).length - 1];
            notifyNow({
              title: `💬 Your query: ${statusOf(q).mine}`,
              body: last?.from === 'admin' ? last.text.slice(0, 140) : 'Tap to see it.',
              data: { kind: 'query', screen: 'query', queryId: d.id },
              channel: CHANNELS.queries,
            });
          });
        }
        known = next;
      },
      (error) => console.warn('Query listener error:', error?.message || error),
    );
  }, [uid]);

  // Tapping a notification opens the event (or the certificates screen).
  useEffect(() => {
    if (!SUPPORTED || !uid) return undefined;
    const open = (response) => {
      if (!response) return;
      const id = response.notification.request.identifier + ':' + response.notification.date;
      if (handledResponse.current === id) return;
      handledResponse.current = id;
      const data = response.notification.request.content.data || {};
      if (data.screen === 'certificates') router.push('/myCertificates');
      else if (data.screen === 'teams') router.push('/myTeams');
      else if (data.screen === 'query' && data.queryId) router.push(`/query/${data.queryId}`);
      else if (data.eventId) router.push(`/event/${data.eventId}`);
    };
    // The app may have been opened by tapping a notification.
    Notifications.getLastNotificationResponseAsync().then(open).catch(() => {});
    const sub = Notifications.addNotificationResponseReceivedListener(open);
    return () => sub.remove();
  }, [uid, router]);

  return null;
}
