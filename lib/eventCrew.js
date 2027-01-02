// lib/eventCrew.js — the people who run an event's internal work ("event team").
//
// The Organisation Admin picks members of their organisation for an event as
//   • Teacher   — faculty in charge of the event
//   • Volunteer — helps on the ground
// Both can manage the event's internal work, just like the organiser:
// see it in Manage Events, open the participants list, export it and scan QR tickets.
// (Approving, featuring, editing and publishing results stay with the organiser / admin.)
//
// Stored on the event:
//   staff    — [{ uid, name, kind: 'teacher' | 'volunteer', department }]
//   staffIds — [uid, …] (same people; used by the Firestore rules)
//   idCardEditors — [uid, …] teachers the admin lets customise the event's ID cards
//
// The event team are not participants: they can't register for the event they run (alone or in a
// team), so they never take one of its spots (maxParticipants). And someone who is registered
// can't be added to the team.
import { collection, doc, getDocsFromServer, onSnapshot, query, updateDoc, where } from 'firebase/firestore';
import { useEffect, useState } from 'react';
import { Brand } from '../constants/brand';
import { canApproveEvent, isSysAdmin } from '../constants/roles';
import { db } from '../firebaseConfig';

export const CREW_MAX = 40;

export const CREW_KINDS = {
  teacher: { label: 'Teacher', plural: 'Teachers', icon: 'school-outline', color: Brand.violet, bg: Brand.violetSoft },
  volunteer: { label: 'Event Co-ordinator', short: 'Co-ordinator', plural: 'Event Co-ordinators', icon: 'hand-left-outline', color: Brand.success, bg: Brand.successSoft },
};

export const crewOf = (event) => (Array.isArray(event?.staff) ? event.staff.filter((s) => s && s.uid) : []);

// Is this user on the event's team? Returns 'teacher' | 'volunteer' | null.
export const crewKindOf = (user, event) => {
  if (!user?.uid || !event) return null;
  if (!(event.staffIds || []).includes(user.uid)) return null;
  return crewOf(event).find((s) => s.uid === user.uid)?.kind || 'volunteer';
};
export const isEventCrew = (user, event) => !!crewKindOf(user, event);

// Which of these people (uids) are on the event's team?
export const crewAmong = (event, uids) => uids.filter((uid) => (event?.staffIds || []).includes(uid));

// Everyone registered for an event, individually or in a team → Set of uids (staff only).
export async function loadParticipantIds(eventId) {
  const snap = await getDocsFromServer(query(collection(db, 'registrations'), where('eventId', '==', eventId)));
  return new Set(snap.docs.flatMap((d) => [d.data().userId, ...(d.data().memberIds || [])]).filter(Boolean));
}

// ---------- ID card design ----------
// The Organisation Admin (or a System Admin) decides how the event's ID cards look and may let
// chosen teachers of the event team do it too. Everyone else can only download the cards.
export const canManageIdCards = (user, event) => !!user && !!event && (isSysAdmin(user.role) || canApproveEvent(user, event));
export const canCustomiseIdCards = (user, event) => canManageIdCards(user, event)
  || (crewKindOf(user, event) === 'teacher' && (event.idCardEditors || []).includes(user.uid));

// "Teachers: Asha, Ravi · Volunteers: 4"
export const crewSummary = (event) => {
  const crew = crewOf(event);
  const t = crew.filter((s) => s.kind === 'teacher');
  const v = crew.filter((s) => s.kind !== 'teacher');
  const names = (list) => (list.length <= 2 ? list.map((s) => s.name || 'Member').join(', ') : `${list.length}`);
  return [t.length ? `Teachers: ${names(t)}` : '', v.length ? `Co-ordinators: ${names(v)}` : ''].filter(Boolean).join(' · ');
};

// Save the event's team (Organisation Admin of the event's organisation).
// editors = the event's current idCardEditors; anyone who is no longer a teacher loses that right.
export async function saveEventCrew(eventId, crew, editors = []) {
  const clean = crew
    .filter((s) => s && s.uid && (s.kind === 'teacher' || s.kind === 'volunteer'))
    .slice(0, CREW_MAX)
    .map((s) => ({ uid: s.uid, name: s.name || '', kind: s.kind, department: s.department || '' }));
  const teachers = clean.filter((s) => s.kind === 'teacher').map((s) => s.uid);
  await updateDoc(doc(db, 'events', eventId), {
    staff: clean,
    staffIds: clean.map((s) => s.uid),
    ...(editors.length ? { idCardEditors: editors.filter((uid) => teachers.includes(uid)) } : {}),
  });
}

// Approved events of my organisation on which I am a Teacher / Volunteer, or an anchor (live).
// Queried by organisation (which the rules already let members read) and filtered here.
export function useMyCrewEvents(user) {
  const uid = user?.uid || '';
  const org = user?.orgId || '';
  const key = uid && org ? `${uid}:${org}` : '';
  const [state, setState] = useState({ key: '', events: [] });
  useEffect(() => {
    if (!key) return undefined;
    return onSnapshot(
      query(collection(db, 'events'), where('status', '==', 'approved'), where('orgId', '==', org)),
      (snap) => setState({
        key,
        events: snap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .filter((e) => (e.staffIds || []).includes(uid) || (e.anchorIds || []).includes(uid)),
      }),
      (error) => {
        console.error('Crew events error:', error);
        setState({ key, events: [] });
      },
    );
  }, [key, uid, org]);
  return { events: key && state.key === key ? state.events : [], loaded: !key || state.key === key };
}
