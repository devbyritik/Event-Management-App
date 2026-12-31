// Registrations I'm part of — as the person who registered (userId) or as a member of a
// registered team (memberIds). One live hook used by the dashboard, Registered Events,
// reminders, the announcement feed and the profile.
//
// eventEntries/{eventId}_{uid} = { eventId, uid, registrationId }: one per person per event, so
// nobody can be registered for the same event twice (individually or through two teams).
//
// Events with an activity plan have one registration per ACTIVITY (lib/activityJoin.js). Here they
// become ONE item per event: id = "<eventId>_<uid>" (also the id of my ticket), activities = every
// activity I joined, joins = the registrations themselves.
import { collection, doc, onSnapshot, query, where } from 'firebase/firestore';
import { useEffect, useState } from 'react';
import { db } from '../firebaseConfig';

export const entryId = (eventId, uid) => `${eventId}_${uid}`;
export const entryRef = (eventId, uid) => doc(db, 'eventEntries', entryId(eventId, uid));

// My team in each activity: 'Cricket (Team Alpha)'.
export const joinLabel = (r) => `${r.activities?.[0] || 'Activity'}${r.teamName ? ` (Team ${r.teamName})` : ''}`;

export function groupByEvent(registrations, uid) {
  const out = [];
  const events = new Map();
  registrations.forEach((r) => {
    if (!r.activityId) { out.push(r); return; }
    if (!events.has(r.eventId)) {
      const { teamId, teamName, teamMembers, ...common } = r;
      const item = { ...common, id: entryId(r.eventId, uid), type: 'Individual', joins: [] };
      events.set(r.eventId, item);
      out.push(item);
    }
    events.get(r.eventId).joins.push(r);
  });
  const ms = (t) => t?.toMillis?.() ?? 0;
  events.forEach((item) => {
    item.joins.sort((a, b) => ms(a.activityStart) - ms(b.activityStart));
    item.activities = item.joins.flatMap((r) => r.activities || []);
  });
  return out;
}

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
      setState({ uid, items: groupByEvent([...byId.values()], uid) });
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
