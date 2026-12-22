// The "Max participants" limit of an event.
//
// The limit counts PEOPLE, not registrations: a team of 4 takes 4 spots, the same way the
// Participants list and the results count them. Invited people who haven't accepted don't count.
//
// events/{id}.registeredCount = people registered so far. Only events with a limit have it:
//   - it starts at 0 when the event is created (organizeEvent),
//   - every registration raises it in the same transaction that saves the registration, so two
//     people can never both take the last spot (the Firestore rules check the same thing),
//   - events created before it existed get it once from Manage Events (startRegisteredCount).
//     Until then nobody can register for them, because the app can't tell how full they are.
//
// Until the event starts, the people who run it can raise the limit from Manage Events (never
// lower it, so nobody who is registered loses their spot).
import {
  collection, doc, getDocFromServer, getDocsFromServer, increment, query, runTransaction, where, writeBatch,
} from 'firebase/firestore';
import { toDate } from '../constants/rewards';
import { db } from '../firebaseConfig';
import { buildParticipantRows, loadProfiles } from './participants';
import { entryRef } from './registrations';

export const hasLimit = (event) => Number(event?.maxParticipants) > 0;
export const hasCount = (event) => Number.isInteger(event?.registeredCount);

// Spots still free, or null when there is no limit or the count isn't known yet.
export const spotsLeft = (event) => (hasLimit(event) && hasCount(event)
  ? Math.max(0, event.maxParticipants - event.registeredCount)
  : null);

export const isFull = (event) => spotsLeft(event) === 0;

// Why `people` more can't register → { title, message }, or null when they fit.
export function spotsProblem(event, people) {
  if (!hasLimit(event)) return null;
  if (!hasCount(event)) {
    return {
      title: 'Registration not open yet',
      message: 'The number of spots left is not known yet. Ask the organiser to open Manage Events once, then try again.',
    };
  }
  const left = spotsLeft(event);
  if (people <= left) return null;
  if (left === 0) {
    return { title: 'Event is full', message: `All ${event.maxParticipants} spots for this event are taken.` };
  }
  return {
    title: 'Not enough spots left',
    message: `Only ${left} spot${left !== 1 ? 's are' : ' is'} left, but your team has ${people} members. Every member takes one spot.`,
  };
}

// Thrown when a registration or a new limit is refused. `problem` is what to show.
class SpotsError extends Error {
  constructor(problem) {
    super(problem.title);
    this.problem = problem;
  }
}

// Save a registration, one entry per person and, for events with a limit, the spots they take.
export async function saveRegistration({ event, registrationId, registration }) {
  const { memberIds } = registration;
  const write = (w) => {
    w.set(doc(db, 'registrations', registrationId), registration);
    memberIds.forEach((m) => w.set(entryRef(event.id, m), { eventId: event.id, uid: m, registrationId }));
  };
  if (!hasLimit(event)) {
    const batch = writeBatch(db);
    write(batch);
    await batch.commit();
    return;
  }

  const eventRef = doc(db, 'events', event.id);
  try {
    await runTransaction(db, async (tx) => {
      const problem = spotsProblem((await tx.get(eventRef)).data(), memberIds.length);
      if (problem) throw new SpotsError(problem);
      write(tx);
      // increment, not a fixed number: the rules then compare with the latest count, so losing a
      // race is retried instead of being refused.
      tx.update(eventRef, { registeredCount: increment(memberIds.length) });
    });
  } catch (error) {
    // The rules refuse a registration that no longer fits. Say so instead of a general error.
    if (error.code === 'permission-denied') {
      const latest = await getDocFromServer(eventRef).catch(() => null);
      const problem = latest?.exists() ? spotsProblem(latest.data(), memberIds.length) : null;
      if (problem) throw new SpotsError(problem);
    }
    throw error;
  }
}

// Can the limit still be raised? Only for an event that has one and hasn't started.
export const canRaiseLimit = (event, now = Date.now()) => hasLimit(event)
  && event.status !== 'rejected' && toDate(event.startDate)?.getTime() > now;

// Raise the limit. Checked against the latest event, so it can't undo a higher limit someone
// else just saved.
export async function raiseLimit(eventId, limit) {
  const ref = doc(db, 'events', eventId);
  await runTransaction(db, async (tx) => {
    const event = (await tx.get(ref)).data();
    if (!canRaiseLimit(event)) {
      throw new SpotsError({ title: 'Limit not changed', message: 'The limit can only be raised before the event starts.' });
    }
    if (limit <= event.maxParticipants) {
      throw new SpotsError({ title: 'Limit not changed', message: `The limit is already ${event.maxParticipants}. Enter a higher number.` });
    }
    tx.update(ref, { maxParticipants: limit });
  });
}

// Event with a limit from before registeredCount existed: count its people once (organiser /
// admin only, they can read all registrations). Nobody can register meanwhile, so it is exact.
export async function startRegisteredCount(eventId) {
  const snap = await getDocsFromServer(query(collection(db, 'registrations'), where('eventId', '==', eventId)));
  const registrations = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  // Older teams have no accounts; the leader's phone tells if they also listed themselves.
  const older = registrations.filter((r) => r.type === 'Team' && !(r.memberIds || []).length);
  const profiles = await loadProfiles(older.map((r) => r.userId));
  const people = buildParticipantRows(registrations, [], profiles).length;
  const ref = doc(db, 'events', eventId);
  await runTransaction(db, async (tx) => {
    const event = await tx.get(ref);
    if (event.exists() && !hasCount(event.data())) tx.update(ref, { registeredCount: people });
  });
}
