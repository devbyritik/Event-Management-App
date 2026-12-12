// Keeps Firestore's real-time listeners healthy on phones.
// When the app comes back to the foreground after being in the background, the OS has often
// silently dropped the network connection; Firestore would only notice after a long timeout.
// Restarting the network layer right away makes every onSnapshot listener resync at once.
// Event driven (AppState) — no timers or polling.
import { disableNetwork, enableNetwork } from 'firebase/firestore';
import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';
import { db } from '../firebaseConfig';

export default function RealtimeConnection() {
  useEffect(() => {
    if (Platform.OS === 'web') return undefined;
    let last = AppState.currentState;
    let busy = false;
    const sub = AppState.addEventListener('change', async (next) => {
      const resumed = /inactive|background/.test(last) && next === 'active';
      last = next;
      if (!resumed || busy) return;
      busy = true;
      try {
        await disableNetwork(db);
        await enableNetwork(db);
      } catch (e) {
        console.warn('Firestore reconnect failed:', e?.message);
      } finally {
        busy = false;
      }
    });
    return () => sub.remove();
  }, []);
  return null;
}
