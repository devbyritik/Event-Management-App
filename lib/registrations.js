// Registrations I'm part of — as the person who registered (userId) or as a member of a
// registered team (memberIds). One live hook used by the dashboard, Registered Events,
// reminders, the announcement feed and the profile.
//
// eventEntries/{eventId}_{uid} = { eventId, uid, registrationId }: one per person per event, so
// nobody can be registered for the same event twice (individually or through two teams).
import { collection, doc, onSnapshot, query, where } from 'firebase/firestore';
import { useEffect, useState } from 'react';
import { db } from '../firebaseConfig';

export const entryId = (eventId, uid) => `${eventId}_${uid}`;
export const entryRef = (eventId, uid) => doc(db, 'eventEntries', entryId(eventId, uid));

export function useMyRegistrations(uid) {
  const [state, setState] = useState({ uid: null, items: [] });
  useEffect(() => {
    if (!uid) return undefined;
    const col = collection(db, 'registrations');
    const src = { own: [], member: [] };
    const seen = { own: false, member: false };
    const merge = () => {
      if (!seen.own || !seen.member) return;
      const byId = new Map();
      [...src.own, ...src.member].forEach((r) => byId.set(r.id, r));
      setState({ uid, items: [...byId.values()] });
    };
    const listen = (key, q) => onSnapshot(q, (snap) => {
      src[key] = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      seen[key] = true;
      merge();
    }, () => { seen[key] = true; merge(); });
    const unsubs = [
      listen('own', query(col, where('userId', '==', uid))),
      listen('member', query(col, where('memberIds', 'array-contains', uid))),
    ];
    return () => unsubs.forEach((u) => u());
  }, [uid]);
  const loaded = !uid || state.uid === uid;
  return { items: loaded && uid ? state.items : [], loaded };
}
