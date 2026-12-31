// Publishing results for a finished event.
//
// Every registered participant gets exactly one certificate:
//   - 1st / 2nd / 3rd  → a position certificate ("Certificate of Excellence")
//   - everyone else    → a participation certificate
// Every Event Co-ordinator of the event gets a co-ordinator certificate (no points).
// Certificates always use an uploaded design (lib/certificateTemplates.js); there is no default.
// Points are added to the public leaderboard at the same time.
//
// Events with an activity plan (lib/activityPlan.js): results are published for one ACTIVITY at a
// time, as soon as it has ended. Winner points count for every activity, participation points only
// once per event; co-ordinators get their certificate with the last activity.
//
// Safe to retry: certificate ids are `${eventId}_${userId}`, and users who
// already have a certificate for this event are skipped, so nobody is ever
// awarded twice.
import {
  collection, doc, getDoc, getDocs, increment, query, serverTimestamp, setDoc, where, writeBatch,
} from 'firebase/firestore';
import { normalizeRole } from '../constants/roles';
import { POINTS, POSITION_META, activityCertificateId, certificateId, coordinatorCertificateId, toDate, winnersAt } from '../constants/rewards';
import { db } from '../firebaseConfig';
import { eventPlan } from './activityPlan';
import { TemplateError, loadTemplate } from './certificateTemplates';
import { crewOf } from './eventCrew';
import { matchUsersByPhone } from './teams';

// Users per batch (each user = certificate + leaderboard write; Firestore max is 500 writes).
const CHUNK = 200;

export const hasEventEnded = (event, now = Date.now()) => {
  const end = toDate(event?.endDate);
  return !!end && end.getTime() < now;
};

// The activities of an event with a plan and where each one stands ([] = no plan).
// people: { [activityId]: number of entries } once the registrations are loaded.
//   'published' · 'empty' (nobody joined) · 'running' (not ended yet) · 'ready' (publish now)
export const activityStates = (event, now = Date.now(), counts = null) => eventPlan(event).map((a) => ({
  ...a,
  state: event.activityResults?.[a.id] ? 'published'
    : counts && !counts[a.id] ? 'empty'
      : a.end && a.end.getTime() < now ? 'ready' : 'running',
}));

// Can the organiser publish something for this event now?
export const hasResultsToPublish = (event, now = Date.now()) => {
  if (!event || event.resultsPublished) return false;
  const activities = activityStates(event, now);
  if (!activities.length) return hasEventEnded(event, now);
  // All activities are published but the event isn't finished: the co-ordinators still wait for theirs.
  return activities.some((a) => a.state === 'ready')
    || (activities.every((a) => a.state === 'published') && hasEventEnded(event, now));
};

async function profileOf(uid) {
  try {
    const u = await getDoc(doc(db, 'users', uid));
    return u.exists() ? u.data() : null;
  } catch {
    return null;
  }
}

const personFrom = (uid, profile, fallbackName) => ({
  userId: uid,
  name: profile?.fullName || fallbackName || 'Participant',
  instituteId: profile?.instituteId || '',
  department: profile?.department || '',
  orgId: profile?.orgId || '',
  orgName: profile?.orgName || '',
});

// Everyone registered for an event, grouped by registration ("entry"):
//   individual → one person · team → every member (each with their own account).
// Older team registrations (members saved as name + phone) are linked to accounts by phone
// number where possible; members without an account can't receive a certificate.
// → [{ regId, type, teamName, leaderId, people: [person], unlinked: [names] }]
export async function loadEntries(eventId) {
  const regSnap = await getDocs(query(collection(db, 'registrations'), where('eventId', '==', eventId)));
  const regs = regSnap.docs.map((d) => ({ id: d.id, ...d.data() }));

  // Older team registrations: match member phone numbers to accounts.
  const legacyContacts = regs
    .filter((r) => r.type === 'Team' && !(r.memberIds || []).length)
    .flatMap((r) => (r.teamMembers || []).map((m) => m.contact).filter(Boolean));
  const byPhone = legacyContacts.length ? await matchUsersByPhone(legacyContacts) : {};
  // Someone in several activities is looked up once.
  const profiles = {};
  const profile = (uid) => { profiles[uid] = profiles[uid] || profileOf(uid); return profiles[uid]; };
  const last10 = (p) => String(p || '').replace(/\D/g, '').slice(-10);

  const entries = await Promise.all(regs.map(async (r) => {
    const isTeam = r.type === 'Team';
    const names = {};
    (r.teamMembers || []).forEach((m) => { if (m.uid) names[m.uid] = m.name; });
    names[r.userId] = names[r.userId] || r.userName;

    let ids = (r.memberIds || []).length ? [...r.memberIds] : [r.userId];
    const unlinked = [];
    if (isTeam && !(r.memberIds || []).length) {
      (r.teamMembers || []).forEach((m) => {
        const u = byPhone[last10(m.contact)];
        if (u) { if (!ids.includes(u.uid)) { ids.push(u.uid); names[u.uid] = u.fullName || m.name; } }
        else if (m.name) unlinked.push(m.name);
      });
    }
    ids = ids.filter(Boolean);
    const people = await Promise.all(ids.map(async (u) => personFrom(u, await profile(u), names[u])));
    return {
      regId: r.id,
      activityId: r.activityId || null,
      type: isTeam ? 'Team' : 'Individual',
      teamName: isTeam ? r.teamName || 'Team' : null,
      leaderId: r.userId,
      people,
      unlinked,
    };
  }));
  return entries.sort((a, b) => (a.teamName || a.people[0]?.name || '').localeCompare(b.teamName || b.people[0]?.name || ''));
}

// The event's co-ordinators (Manage Events → event team), without its teachers.
export async function loadCoordinators(event) {
  const crew = crewOf(event).filter((s) => s.kind !== 'teacher');
  return Promise.all(crew.map(async (s) => personFrom(s.uid, await profileOf(s.uid), s.name)));
}

// positions: { 1: [regId], 2: [regId], 3: [regId] } — each place can have SEVERAL winners (ties).
// A WHOLE entry wins: every member of a winning team gets that position's certificate, points
// and medal, so the leaderboard always ranks individual people, never teams.
// (A single regId per place, the older format, is still accepted.)
// templateIds = { winner, participation, coordinator } — the design for each kind of certificate.
// activity = the activity these entries belong to (events with a plan); last = nothing is left to
// publish after it, so the co-ordinators get their certificates and the event is finished.
// Event with a plan and no activity (entries = []): only finishes the event, for when no activity
// is left to do that (nobody joined any, or the last two were published at the same moment).
export async function publishResults({ event, entries, coordinators: crew = [], positions, actor, templateIds = {}, activity = null, last = true }) {
  const coordinators = last ? crew : [];
  const finishing = !activity && eventPlan(event).length > 0;
  const regsAt = (p) => [].concat(positions?.[p] || []).filter(Boolean);
  const positionOfReg = {};
  // Best place wins if an entry was somehow picked twice: go 3 → 1 so 1st overwrites.
  [3, 2, 1].forEach((p) => { regsAt(p).forEach((regId) => { positionOfReg[regId] = p; }); });

  // One certificate per person. If someone somehow appears twice, keep their best position.
  const byUser = new Map();
  entries.forEach((e) => {
    const position = positionOfReg[e.regId] || null;
    e.people.forEach((person) => {
      const prev = byUser.get(person.userId);
      const better = !prev || (position && (!prev.position || position < prev.position));
      if (better) byUser.set(person.userId, { ...person, position, teamName: e.teamName });
    });
  });
  const people = [...byUser.values()];

  // Everyone who gets a certificate, with its id and kind.
  const recipients = [
    ...people.map((p) => ({ ...p, certId: activity ? activityCertificateId(event.id, p.userId, activity.id) : certificateId(event.id, p.userId), type: p.position ? 'winner' : 'participation' })),
    ...coordinators.map((p) => ({ ...p, certId: coordinatorCertificateId(event.id, p.userId), type: 'coordinator', position: null, teamName: null })),
  ];

  // Every kind needs a design that really exists — checked before anything is written.
  const designs = new Set(recipients.map((r) => templateIds[r.type] || ''));
  if (designs.has('')) throw new TemplateError('Upload a certificate design first.');
  await Promise.all([...designs].map((id) => loadTemplate(id)));

  // Skip anyone who already has a certificate for this event (makes retries safe).
  const existing = await getDocs(query(collection(db, 'certificates'), where('eventId', '==', event.id)));
  const alreadyIssued = new Set(existing.docs.map((d) => d.id));
  const todo = recipients.filter((p) => !alreadyIssued.has(p.certId));
  // Event with a plan: who already counted as taking part, and who has the participation points.
  const took = existing.docs.map((d) => d.data()).filter((c) => activity && c.type !== 'coordinator');
  const counted = new Set(took.map((c) => c.userId));
  const hasJoinPoints = new Set(took.filter((c) => c.type === 'participation' && c.points > 0).map((c) => c.userId));
  const activityFields = activity ? {
    activityId: activity.id,
    activityIndex: event.activityPlan.findIndex((a) => a.id === activity.id),
    activityName: activity.name,
  } : {};

  for (let i = 0; i < todo.length; i += CHUNK) {
    const batch = writeBatch(db);
    todo.slice(i, i + CHUNK).forEach((p) => {
      const { position } = p;
      const points = position ? POINTS[position]
        : p.type === 'participation' && hasJoinPoints.has(p.userId) ? 0 : POINTS[p.type];
      const inActivity = activity && p.type !== 'coordinator';

      batch.set(doc(db, 'certificates', p.certId), {
        userId: p.userId,
        eventId: event.id,
        // "Solo Singing, Annual Function": the activity shows everywhere the event's name does,
        // also on the certificate, with the activity's own date.
        eventName: inActivity ? `${activity.name}, ${event.title || 'Event'}` : event.title || 'Event',
        eventStartDate: (inActivity ? activity.start : event.startDate) || null,
        eventEndDate: (inActivity ? activity.end : event.endDate) || null,
        ...(inActivity ? activityFields : {}),
        organizerName: event.organizerName || '',
        recipientName: p.name,
        recipientInstituteId: p.instituteId || '',
        recipientOrgName: p.orgName || '',
        teamName: p.teamName || null,
        type: p.type,
        templateId: templateIds[p.type],
        position,
        points,
        issuedBy: actor.uid,
        issuedByName: actor.fullName || '',
        issuedAt: serverTimestamp(),
      });

      if (p.type === 'coordinator') return; // no points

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
          eventsParticipated: increment(counted.has(p.userId) ? 0 : 1),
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

  // Store the podium on the event so everyone can see the winners — a list per place.
  const results = {};
  [1, 2, 3].forEach((p) => {
    const winners = entries
      .filter((e) => positionOfReg[e.regId] === p)
      .map((e) => {
        const leader = e.people.find((x) => x.userId === e.leaderId) || e.people[0];
        return {
          regId: e.regId,
          userId: e.leaderId,
          name: leader?.name || '',
          teamName: e.teamName || null,
          memberIds: e.people.map((x) => x.userId),
          memberNames: e.people.map((x) => x.name),
        };
      });
    if (winners.length) results[p] = winners;
  });
  const finalBatch = writeBatch(db);
  finalBatch.update(doc(db, 'events', event.id), activity ? {
    [`activityResults.${activity.id}`]: { results, people: people.length, publishedAt: serverTimestamp() },
    lastResults: { id: activity.id, index: activityFields.activityIndex },
    ...(last ? { resultsPublished: true, resultsPublishedAt: serverTimestamp(), resultsPublishedBy: actor.uid } : {}),
  } : {
    resultsPublished: true,
    ...(finishing ? {} : { results }),
    resultsPublishedAt: serverTimestamp(),
    resultsPublishedBy: actor.uid,
  });
  await finalBatch.commit();

  // Announce it automatically to the event's audience. Best effort: publishing has
  // already succeeded, so a failure here must not turn it into an error.
  if (!finishing) await postResultsAnnouncement({ event, results, participantCount: people.length, actor, activity });

  return { issued: todo.length, skipped: recipients.length - todo.length };
}

// One automatic "Results are out" announcement per event (doc id results_<eventId>), or per
// activity (results_<eventId>_<activityId>), so it can never be posted twice). Sent to the same audience as the event:
// "members only" events → that organisation, everything else → everyone.
async function postResultsAnnouncement({ event, results, participantCount, actor, activity }) {
  try {
    const orgOnly = event.visibility === 'org' && !!event.orgId;
    const podium = [1, 2, 3]
      .filter((p) => winnersAt(results, p).length)
      .map((p) => `${POSITION_META[p].medal} ${winnersAt(results, p)
        .map((w) => (w.teamName ? `Team ${w.teamName} (${(w.memberNames || [w.name]).join(', ')})` : w.name))
        .join(', ')}`)
      .join('\n');
    const message = [
      podium ? `Congratulations to the winners!\n${podium}` : '',
      `Certificates have been issued to all ${participantCount} participant${participantCount !== 1 ? 's' : ''}. Check My Certificates.`,
    ].filter(Boolean).join('\n\n').slice(0, 1000);

    await setDoc(doc(db, 'announcements', `results_${event.id}${activity ? `_${activity.id}` : ''}`), {
      type: 'results',
      eventId: event.id,
      ...(activity ? { activityId: activity.id } : {}),
      title: `Results are out: ${activity ? `${activity.name}, ` : ''}${event.title || 'Event'}`.slice(0, 100),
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
