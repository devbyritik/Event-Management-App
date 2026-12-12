// Publishing results for a finished event.
//
// Every registered participant gets exactly one certificate:
//   - 1st / 2nd / 3rd  → a position certificate ("Certificate of Excellence")
//   - everyone else    → a participation certificate
// Points are added to the public leaderboard at the same time.
//
// Safe to retry: certificate ids are `${eventId}_${userId}`, and users who
// already have a certificate for this event are skipped, so nobody is ever
// awarded twice.
import {
  collection, doc, getDoc, getDocs, increment, query, serverTimestamp, setDoc, where, writeBatch,
} from 'firebase/firestore';
import { normalizeRole } from '../constants/roles';
import { POINTS, POSITION_META, certificateId, toDate } from '../constants/rewards';
import { db } from '../firebaseConfig';

// Users per batch (each user = certificate + leaderboard write; Firestore max is 500 writes).
const CHUNK = 200;

export const hasEventEnded = (event, now = Date.now()) => {
  const end = toDate(event?.endDate);
  return !!end && end.getTime() < now;
};

// Load everyone registered for an event, one entry per user, with display names.
export async function loadParticipants(eventId) {
  const regSnap = await getDocs(query(collection(db, 'registrations'), where('eventId', '==', eventId)));
  const byUser = new Map();
  regSnap.docs.forEach((d) => {
    const r = d.data();
    if (r.userId && !byUser.has(r.userId)) byUser.set(r.userId, { regId: d.id, ...r });
  });

  const participants = await Promise.all(
    [...byUser.values()].map(async (r) => {
      let profile = {};
      try {
        const u = await getDoc(doc(db, 'users', r.userId));
        if (u.exists()) profile = u.data();
      } catch {
        // fall back to what the registration stored
      }
      return {
        userId: r.userId,
        name: profile.fullName || r.userName || 'Participant',
        instituteId: profile.instituteId || r.userInstituteId || '',
        department: profile.department || '',
        orgId: profile.orgId || '',
        orgName: profile.orgName || '',
        teamName: r.teamName || null,
        type: r.type || 'Individual',
      };
    })
  );
  return participants.sort((a, b) => a.name.localeCompare(b.name));
}

// positions: { 1: userId | null, 2: userId | null, 3: userId | null }
// templateIds = { winner, participation } — custom certificate designs (null = built-in design).
export async function publishResults({ event, participants, positions, actor, templateIds = {} }) {
  const positionOf = {};
  [1, 2, 3].forEach((p) => { if (positions[p]) positionOf[positions[p]] = p; });

  // Skip anyone who already has a certificate for this event (makes retries safe).
  const existing = await getDocs(query(collection(db, 'certificates'), where('eventId', '==', event.id)));
  const alreadyIssued = new Set(existing.docs.map((d) => d.data().userId));
  const todo = participants.filter((p) => !alreadyIssued.has(p.userId));

  for (let i = 0; i < todo.length; i += CHUNK) {
    const batch = writeBatch(db);
    todo.slice(i, i + CHUNK).forEach((p) => {
      const position = positionOf[p.userId] || null;
      const points = position ? POINTS[position] : POINTS.participation;

      batch.set(doc(db, 'certificates', certificateId(event.id, p.userId)), {
        userId: p.userId,
        eventId: event.id,
        eventName: event.title || 'Event',
        eventStartDate: event.startDate || null,
        eventEndDate: event.endDate || null,
        organizerName: event.organizerName || '',
        recipientName: p.name,
        recipientInstituteId: p.instituteId || '',
        teamName: p.teamName || null,
        type: position ? 'winner' : 'participation',
        templateId: (position ? templateIds.winner : templateIds.participation) || null,
        position,
        points,
        issuedBy: actor.uid,
        issuedByName: actor.fullName || '',
        issuedAt: serverTimestamp(),
      });

      const medal = position ? POSITION_META[position].key : null;
      batch.set(
        doc(db, 'leaderboard', p.userId),
        {
          uid: p.userId,
          fullName: p.name,
          department: p.department || '',
          orgId: p.orgId || '',
          orgName: p.orgName || '',
          points: increment(points),
          eventsParticipated: increment(1),
          gold: increment(medal === 'gold' ? 1 : 0),
          silver: increment(medal === 'silver' ? 1 : 0),
          bronze: increment(medal === 'bronze' ? 1 : 0),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    });
    await batch.commit();
  }

  // Store the podium on the event so everyone can see the winners.
  const results = {};
  [1, 2, 3].forEach((p) => {
    const uid = positions[p];
    if (!uid) return;
    const who = participants.find((x) => x.userId === uid);
    results[p] = { userId: uid, name: who?.name || '', teamName: who?.teamName || null };
  });
  const finalBatch = writeBatch(db);
  finalBatch.update(doc(db, 'events', event.id), {
    resultsPublished: true,
    results,
    resultsPublishedAt: serverTimestamp(),
    resultsPublishedBy: actor.uid,
  });
  await finalBatch.commit();

  // Announce it automatically to the event's audience. Best effort: publishing has
  // already succeeded, so a failure here must not turn it into an error.
  await postResultsAnnouncement({ event, results, participantCount: participants.length, actor });

  return { issued: todo.length, skipped: participants.length - todo.length };
}

// One automatic "Results are out" announcement per event (doc id results_<eventId>,
// so it can never be posted twice). Sent to the same audience as the event:
// "members only" events → that organisation, everything else → everyone.
async function postResultsAnnouncement({ event, results, participantCount, actor }) {
  try {
    const orgOnly = event.visibility === 'org' && !!event.orgId;
    const podium = [1, 2, 3]
      .filter((p) => results[p])
      .map((p) => `${POSITION_META[p].medal} ${results[p].teamName ? `${results[p].teamName} (${results[p].name})` : results[p].name}`)
      .join('\n');
    const message = [
      podium ? `Congratulations to the winners!\n${podium}` : '',
      `Certificates have been issued to all ${participantCount} participant${participantCount !== 1 ? 's' : ''}. Check My Certificates.`,
    ].filter(Boolean).join('\n\n').slice(0, 1000);

    await setDoc(doc(db, 'announcements', `results_${event.id}`), {
      type: 'results',
      eventId: event.id,
      title: `Results are out: ${event.title || 'Event'}`.slice(0, 100),
      message,
      priority: 'normal',
      scope: orgOnly ? event.orgId : 'public',
      orgId: actor.orgId || '',
      orgName: actor.orgName || '',
      authorId: actor.uid,
      authorName: actor.fullName || '',
      authorRole: normalizeRole(actor.role),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    console.warn('Results announcement not posted:', err?.message || err);
  }
}
