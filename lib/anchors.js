// lib/anchors.js — the people who host (anchor) an event on stage.
//
// The event's organiser or its Organisation Admin chooses them from the members of the event's
// organisation: the SAME anchors for every activity, or different ones for each activity.
// An anchor opens the event's Anchor list (app/anchor/[id].jsx): who performs, with their details,
// marks each performance as completed, and downloads the list. An anchor sees only the activities
// they host. They may also be on the event team or take part themselves.
//
// Stored on the event:
//   anchorOf  — { all: [uid, …] }  or  { a1: [uid, …], a2: [uid] }   (ids from activityPlan)
//   anchors   — [{ uid, name, department }]   everyone in anchorOf, once
//   anchorIds — [uid, …]                      the same people; used by the Firestore rules
// Stored on a registration (one per person or team, and per activity) once it is done:
//   performance — { by, byName, at }          no such field = pending
import { deleteField, doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { formatDateTime, toDate } from '../constants/rewards';
import { canApproveEvent, canCreateEvents, isSysAdmin } from '../constants/roles';
import { chosenActivities } from '../constants/eventMeta';
import { db } from '../firebaseConfig';
import { eventPlan, timeLabel } from './activityPlan';
import { detailsOf } from './activityDetails';
import { exportTable, fileSafeName } from './exportSheet';
import { exportListPdf } from './listPdf';
import { buildParticipantRows } from './participants';

export const ALL = 'all';
export const ANCHORS_MAX = 5; // for one activity (or for the whole event)

export const anchorsOf = (event) => (Array.isArray(event?.anchors) ? event.anchors.filter((a) => a?.uid) : []);
export const isAnchor = (user, event) => !!user?.uid && (event?.anchorIds || []).includes(user.uid);
// Does the event have different anchors for each activity?
export const anchorsDiffer = (event) => !!event?.anchorOf && !event.anchorOf[ALL] && Object.keys(event.anchorOf).length > 0;

const organises = (user, event) => !!user && !!event
  && (canApproveEvent(user, event) || (canCreateEvents(user.role) && event.organizerId === user.uid));

export const canChooseAnchors = (user, event) => organises(user, event) && !!event.orgId && event.status !== 'rejected';
export const canOpenAnchorList = (user, event) => !!user && !!event && (isSysAdmin(user.role) || organises(user, event) || isAnchor(user, event));

// May this person see / mark the performances of this activity ('' = event without a plan)?
export function hostsActivity(user, event, activityId) {
  if (isSysAdmin(user?.role) || organises(user, event)) return true;
  const slots = event?.anchorOf || {};
  return !!user?.uid && ((slots[ALL] || []).includes(user.uid) || (slots[activityId] || []).includes(user.uid));
}

// 'Anchor: Asha' · 'Anchors: Asha, Ravi' · 'Anchors: 5 people'
export function anchorSummary(event) {
  const people = anchorsOf(event);
  if (!people.length) return '';
  const who = people.length <= 2 ? people.map((a) => a.name || 'Member').join(', ') : `${people.length} people`;
  return `${people.length === 1 ? 'Anchor' : 'Anchors'}: ${who}${anchorsDiffer(event) ? ' (by activity)' : ''}`;
}

// picks: { all: [person] } or { [activityId]: [person] }, person = { uid, name, department }
export async function saveAnchors(eventId, picks) {
  const people = new Map();
  const anchorOf = {};
  Object.entries(picks).forEach(([slot, list]) => {
    const chosen = list.slice(0, ANCHORS_MAX);
    if (!chosen.length) return;
    anchorOf[slot] = chosen.map((p) => p.uid);
    chosen.forEach((p) => people.set(p.uid, { uid: p.uid, name: p.name || '', department: p.department || '' }));
  });
  await updateDoc(doc(db, 'events', eventId), { anchorOf, anchors: [...people.values()], anchorIds: [...people.keys()] });
}

// ---------- The list ----------
// One row per performance: a person, or a whole team, in one activity. In the order of the
// programme (activity time), then the order they registered in.
export function buildPerformances(event, registrations, tickets, profiles) {
  const plan = eventPlan(event);
  const byOwner = {};
  const byRegistration = {};
  tickets.forEach((t) => { byOwner[t.ownerId] = t; byRegistration[t.registrationId] = t; });
  const order = (v) => toDate(v)?.getTime() ?? Infinity;
  const place = (id) => { const i = plan.findIndex((a) => a.id === id); return i < 0 ? plan.length : i; };
  return registrations.map((r) => {
    const a = plan.find((x) => x.id === r.activityId);
    const mine = r.activityId ? (r.memberIds || [r.userId]).map((u) => byOwner[u]) : [byRegistration[r.id]];
    const people = buildParticipantRows([r], mine.filter(Boolean), profiles);
    const lead = people.find((p) => p.uid === r.userId) || people[0];
    const team = r.type === 'Team' ? r.teamName || 'Team' : '';
    const activities = a ? [a.name] : chosenActivities(r);
    return {
      id: r.id,
      activityId: r.activityId || '',
      activities,
      start: a?.start || toDate(r.activityStart),
      end: a?.end || toDate(r.activityEnd),
      place: place(r.activityId),
      name: team || lead?.name || r.userName || 'Participant',
      team,
      lead,
      people,
      details: activities.flatMap((name) => detailsOf(r, name)),
      arrived: people.filter((p) => p.checkedIn).length,
      registeredOn: r.registrationDate,
      done: !!r.performance,
      doneAt: r.performance?.at || null,
      doneBy: r.performance?.byName || '',
    };
  }).sort((x, y) => order(x.start) - order(y.start) || x.place - y.place || order(x.registeredOn) - order(y.registeredOn) || x.id.localeCompare(y.id));
}

export const arrivedLabel = (row) => (row.people.length > 1
  ? row.arrived === row.people.length ? 'All arrived' : `${row.arrived} of ${row.people.length} arrived`
  : row.arrived ? 'Arrived' : 'Not arrived');

// People are marked only once the event has started (registration is closed by then).
export const canMarkNow = (event, now) => event?.status === 'approved' && (toDate(event?.startDate)?.getTime() ?? Infinity) <= now;

export const markPerformance = (registrationId, done, user) => updateDoc(doc(db, 'registrations', registrationId), {
  performance: done ? { by: user.uid, byName: String(user.fullName || '').slice(0, 100), at: serverTimestamp() } : deleteField(),
});

// ---------- Download: Excel, CSV or PDF ----------
const when = (v) => (toDate(v) ? formatDateTime(v) : '');
const realEmail = (p) => (p?.email && !String(p.email).endsWith('@techfest.app') ? p.email : '');
const phoneOf = (row, profiles) => row.lead?.phone || profiles[row.lead?.uid]?.phoneNumber || '';
const others = (row) => row.people.filter((p) => p !== row.lead);

const SHEET = [
  ['sno', 'S.No', 6], ['name', 'Participant / Team', 26], ['activity', 'Activity', 22], ['time', 'Activity Time', 32], ['type', 'Type', 11], ['leader', 'Team Leader', 22], ['members', 'Team Members', 44],
  ['phone', 'Phone', 15], ['email', 'Email', 28], ['instituteId', 'Institute ID', 14], ['department', 'Department', 18], ['organisation', 'Organisation', 26],
  ['registeredOn', 'Registered On', 20], ['arrived', 'Arrival', 16], ['status', 'Status', 12], ['doneAt', 'Completed At', 20], ['doneBy', 'Marked By', 20],
].map(([key, label, width]) => ({ key, label, width }));

// `rows` = what the anchor sees right now, so the filters also decide what is in the file.
// note: the filters in words ('Solo Singing, pending'), printed on the PDF.
export async function exportPerformances({ event, rows, profiles, format, note = '' }) {
  const fileName = `${fileSafeName(event.title)}-anchor-list-${new Date().toISOString().slice(0, 10)}`;
  const timeOf = (r) => (r.start && r.end ? timeLabel(r) : '');
  const answers = (r, line) => r.details.map((d) => `${r.activities.length > 1 ? d.key : d.label}: ${d.value}`).join(line);
  if (format === 'pdf') {
    const done = rows.filter((r) => r.done).length;
    const many = new Set(rows.map((r) => r.activities.join())).size > 1;
    await exportListPdf({
      fileName,
      title: event.title,
      subtitle: [`Anchor list${note ? `: ${note}` : ''}`, when(event.startDate), event.location, `${rows.length} in the list, ${done} completed`].filter(Boolean).join('  |  '),
      columns: [
        { key: 'sno', label: 'No.', width: 4 }, { key: 'name', label: 'Participant / Team', width: 19, bold: true }, { key: 'activity', label: many ? 'Activity' : 'Activity and time', width: 18 },
        { key: 'will', label: 'Will perform', width: 22 }, { key: 'members', label: 'Team members', width: 20 }, { key: 'phone', label: 'Phone', width: 11 }, { key: 'department', label: 'Department', width: 13 }, { key: 'status', label: 'Status', width: 11 },
      ],
      rows: rows.map((r, i) => ({
        sno: i + 1,
        name: r.name,
        activity: [r.activities.join(', '), timeOf(r)].filter(Boolean).join('\n'),
        will: answers(r, '\n'),
        members: r.team ? r.people.map((p) => p.name).join(', ') : '',
        phone: phoneOf(r, profiles),
        department: profiles[r.lead?.uid]?.department || '',
        status: r.done ? { text: 'Completed', tone: 'done' } : { text: 'Pending', tone: 'wait' },
      })),
    });
    return;
  }
  // One column per question somebody answered, after the activity's own columns.
  const asked = [...new Set(rows.flatMap((r) => r.details.map((d) => d.key)))];
  const columns = SHEET.flatMap((c) => (c.key === 'members' ? [c, ...asked.map((k) => ({ key: `detail ${k}`, label: k, width: 28 }))] : [c]));
  await exportTable({
    format,
    fileName,
    sheetName: 'Anchor list',
    columns,
    rows: rows.map((r, i) => {
      const p = profiles[r.lead?.uid] || {};
      return {
        sno: i + 1,
        name: r.name,
        activity: r.activities.join(', '),
        time: timeOf(r),
        type: r.team ? 'Team' : 'Individual',
        leader: r.team ? r.lead?.name || '' : '',
        members: r.team ? others(r).map((m) => `${m.name}${m.phone ? ` (${m.phone})` : ''}`).join(', ') : '',
        ...Object.fromEntries(r.details.map((d) => [`detail ${d.key}`, d.value])),
        phone: phoneOf(r, profiles),
        email: realEmail(p),
        instituteId: p.instituteId || '',
        department: p.department || '',
        organisation: p.orgName || '',
        registeredOn: when(r.registeredOn),
        arrived: arrivedLabel(r),
        status: r.done ? 'Completed' : 'Pending',
        doneAt: when(r.doneAt),
        doneBy: r.doneBy,
      };
    }),
  });
}
