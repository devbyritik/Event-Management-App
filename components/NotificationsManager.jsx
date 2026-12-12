// Invisible component mounted once in the root layout. While a user is signed in it:
//   - keeps the phone's "starting soon" reminders in sync with their registrations
//   - shows a "Results are out" notification when a new certificate arrives
//   - opens the right screen when a notification is tapped
// On sign-out it removes all scheduled reminders.
import * as Notifications from 'expo-notifications';
import { useRouter } from 'expo-router';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';
import { POSITION_META, toDate } from '../constants/rewards';
import { db } from '../firebaseConfig';
import {
  cancelAllEventReminders, configureNotifications, notifyNow, syncEventReminders,
} from '../lib/notifications';

const SUPPORTED = Platform.OS === 'android' || Platform.OS === 'ios';
const FRESH_MS = 30 * 60 * 1000; // only announce certificates issued in the last 30 min

export default function NotificationsManager({ uid }) {
  const router = useRouter();
  const handledResponse = useRef(null);
  const hadUser = useRef(false);

  useEffect(() => { configureNotifications(); }, []);

  // Reminders follow the user's registrations (live).
  useEffect(() => {
    if (!SUPPORTED) return undefined;
    if (!uid) {
      if (hadUser.current) cancelAllEventReminders();
      return undefined;
    }
    hadUser.current = true;
    let timer = null;
    const unsub = onSnapshot(
      query(collection(db, 'registrations'), where('userId', '==', uid)),
      (snap) => {
        const regs = snap.docs.map((d) => d.data());
        clearTimeout(timer);
        timer = setTimeout(() => syncEventReminders(regs), 800); // debounce bursts
      },
      (error) => console.warn('Reminder registrations error:', error?.message || error),
    );
    return () => { clearTimeout(timer); unsub(); };
  }, [uid]);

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
              : `Your participation certificate is ready. +${c.points || 10} points added.`,
            data: { kind: 'results', eventId: c.eventId, screen: 'certificates' },
          });
        });
      },
      (error) => console.warn('Certificate listener error:', error?.message || error),
    );
    return () => unsub();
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
      else if (data.eventId) router.push(`/event/${data.eventId}`);
    };
    // The app may have been opened by tapping a notification.
    Notifications.getLastNotificationResponseAsync().then(open).catch(() => {});
    const sub = Notifications.addNotificationResponseReceivedListener(open);
    return () => sub.remove();
  }, [uid, router]);

  return null;
}
