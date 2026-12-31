// Joining the activities of an event that has an activity plan (see lib/activityPlan.js).
//
//   registrations/{eventId}_{uid}_{activityId}   one per activity; for a team it is the leader's and
//                                                 lists every member (memberIds), as for other events
//   eventEntries/{eventId}_{uid}                  one per person: { …, activities: { [activityId]: registrationId } },
//                                                 so a person's activities (and clashes) are known from one read
//   events/{id}.registeredCount                   people in the event, each counted once however many
//                                                 activities they join (only when the event has a limit)
//   events/{id}.activityCounts.{activityId}       people in that activity
//   tickets/{eventId}_{uid}_0                     ONE ticket per person for the whole event
//
// Every activity is joined in its own transaction, which reads the latest entries of everyone
// joining: nobody can end up in two activities that share time, even from two phones at once.
import { doc, getDoc, increment, runTransaction, serverTimestamp } from 'firebase/firestore';
import { toDate } from '../constants/rewards';
import { visibilityOf } from '../constants/eventMeta';
import { db } from '../firebaseConfig';
import { clash, eventPlan } from './activityPlan';
import { hasLimit, spotsProblem } from './capacity';
import { crewAmong } from './eventCrew';
import { packDetails } from './activityDetails';
import { entryRef } from './registrations';
import { isLegacyTeam, teamFit } from './teams';

export const isPlanned = (event) => eventPlan(event).length > 0;

// Spots left in one activity (null = no limit of its own).
export const activitySpots = (event, a) => (a.limit ? Math.max(0, a.limit - (event?.activityCounts?.[a.id] || 0)) : null);

const names = (list) => list.map((a) => a.name).join(', ');

// Why this activity can't be chosen now, in a few words ('' = it can).
//   joined / picked: activities (from the plan) the person already has / has ticked now
export function blockReason(event, activity, joined, picked) {
  if (joined.some((a) => a.id === activity.id)) return '';
  if (event.multipleActivities !== true && joined.length) return 'Only one activity per person';
  const hit = [...joined, ...picked].find((a) => a.id !== activity.id && clash(a, activity));
  if (hit) return `Same time as ${hit.name}`;
  if (activitySpots(event, activity) === 0) return 'Full';
  return '';
}

// Why this team can't join this activity ('' = it can).
export function teamProblem(team, activity, event) {
  if (isLegacyTeam(team)) return 'Update the members of this team first';
  const fit = teamFit(team, { minTeamSize: activity.min, maxTeamSize: activity.max });
  if (!fit.ok) return fit.reason;
  const crew = crewAmong(event, team.memberIds);
  if (crew.length) return `On the event team: ${team.members.filter((m) => crew.includes(m.uid)).map((m) => m.name).join(', ')}`;
  return '';
}

// Refused for a reason the person can understand.
class JoinError extends Error {}

const outsidersOf = async (event, team) => {
  if (!team || visibilityOf(event) !== 'org') return [];
  const found = await Promise.all(team.members.map(async (m) => {
    const u = await getDoc(doc(db, 'users', m.uid));
    return u.exists() && u.data().orgId === event.orgId ? null : m.name || 'A member';
  }));
  return found.filter(Boolean);
};

// Join one activity, alone (team = null) or with a team I lead.
// answers: { [question]: text }, what they will perform (see lib/activityDetails.js).
async function joinActivity({ event, activityId, team, answers, user }) {
  const outsiders = await outsidersOf(event, team);
  if (outsiders.length) throw new JoinError(`Only members of ${event.orgName} can take part. Not a member: ${outsiders.join(', ')}.`);

  const memberIds = team ? team.memberIds : [user.uid];
  const nameOf = (uid) => (uid === user.uid ? 'You' : team?.members.find((m) => m.uid === uid)?.name || 'A member');
  const eventRef = doc(db, 'events', event.id);
  const registrationId = `${event.id}_${user.uid}_${activityId}`;

  await runTransaction(db, async (tx) => {
    const [eventSnap, ...entries] = await Promise.all([eventRef, ...memberIds.map((m) => entryRef(event.id, m))].map((r) => tx.get(r)));
    const latest = { id: event.id, ...eventSnap.data() };
    const plan = eventPlan(latest);
    const activity = plan.find((a) => a.id === activityId);
    if (!activity) throw new JoinError('This activity is no longer part of the event.');
    if (toDate(latest.startDate)?.getTime() <= Date.now()) throw new JoinError('Registration is closed because the event has started.');

    // Everyone's other activities: nobody may be in two at the same time.
    const newIds = [];
    entries.forEach((entry, i) => {
      const uid = memberIds[i];
      if (!entry.exists()) { newIds.push(uid); return; }
      const mine = plan.filter((a) => entry.data().activities?.[a.id]);
      const who = nameOf(uid);
      if (mine.some((a) => a.id === activityId)) throw new JoinError(`${who} already joined ${activity.name}.`);
      if (latest.multipleActivities !== true && mine.length) throw new JoinError(`${who} already joined ${names(mine)}. This event allows one activity per person.`);
      const hit = mine.filter((a) => clash(a, activity));
      if (hit.length) throw new JoinError(`${who} already joined ${names(hit)}, which is at the same time.`);
    });

    const left = activitySpots(latest, activity);
    if (left !== null && memberIds.length > left) {
      throw new JoinError(left ? `Only ${left} spot${left !== 1 ? 's' : ''} left in ${activity.name}.` : `${activity.name} is full.`);
    }
    const noRoom = newIds.length ? spotsProblem(latest, newIds.length) : null;
    if (noRoom) {
      const room = latest.maxParticipants - latest.registeredCount;
      throw new JoinError(room > 0 ? `Only ${room} spot${room !== 1 ? 's' : ''} left in this event.` : noRoom.message);
    }

    tx.set(doc(db, 'registrations', registrationId), {
      userId: user.uid,
      userName: user.fullName || '',
      userInstituteId: user.instituteId || '',
      eventId: event.id,
      eventName: latest.title,
      eventStartDate: latest.startDate,
      eventEndDate: latest.endDate,
      location: latest.location || '',
      registrationDate: serverTimestamp(),
      type: team ? 'Team' : 'Individual',
      memberIds,
      ...(team ? { teamId: team.id, teamName: team.teamName, teamMembers: team.members.map((m) => ({ uid: m.uid, name: m.name || 'Member' })) } : {}),
      activities: [activity.name],
      ...packDetails([activity.name], { [activity.name]: answers }),
      activityId,
      // Where the activity is in the event's plan; the Firestore rules can't search a list.
      activityIndex: latest.activityPlan.findIndex((a) => a.id === activityId),
      activityStart: latest.activityPlan.find((a) => a.id === activityId).start,
      activityEnd: latest.activityPlan.find((a) => a.id === activityId).end,
      newIds, // the people who were not in this event yet
    });
    entries.forEach((entry, i) => {
      const uid = memberIds[i];
      if (entry.exists()) tx.update(entryRef(event.id, uid), { [`activities.${activityId}`]: registrationId, lastActivity: activityId });
      else tx.set(entryRef(event.id, uid), { eventId: event.id, uid, registrationId, activities: { [activityId]: registrationId }, lastActivity: activityId });
    });
    // Counted only when something is limited, so an open event isn't one busy document.
    if (hasLimit(latest) || activity.limit) {
      tx.update(eventRef, {
        ...(hasLimit(latest) ? { registeredCount: increment(newIds.length) } : {}),
        [`activityCounts.${activityId}`]: increment(memberIds.length),
        lastActivity: activityId,
      });
    }
  });
}

// Join several activities, one after the other. picks: [{ activity, team | null, answers }]
// → { joined: [name], failed: [{ name, reason }] }
export async function joinActivities({ event, picks, user }) {
  const joined = [];
  const failed = [];
  for (const { activity, team, answers } of picks) {
    try {
      await joinActivity({ event, activityId: activity.id, team, answers, user });
      joined.push(activity.name);
    } catch (error) {
      if (!(error instanceof JoinError)) console.warn('Join activity:', error?.message || error);
      failed.push({
        name: activity.name,
        reason: error instanceof JoinError ? error.message
          : error.code === 'permission-denied' ? 'Not allowed. The event may have started, or the team or its spots changed.'
            : 'No connection. Please try again.',
      });
    }
  }
  return { joined, failed };
}
