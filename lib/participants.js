// Participants of an event: one row per person (team members included), with the check-in status
// of their registration's ticket, and the Excel / CSV export. Used by the Participants screen and
// by the Export button on Manage Events.
import { collection, doc, getDoc, getDocs, query, where } from 'firebase/firestore';
import { chosenActivities, eventActivities } from '../constants/eventMeta';
import { formatDateTime, toDate } from '../constants/rewards';
import { db } from '../firebaseConfig';
import { detailFields, detailsOf } from './activityDetails';
import { exportTable, fileSafeName } from './exportSheet';
import { eventTicketsQuery, scanDayLabel } from './tickets';

export const ROW_LABEL = { individual: 'Individual', leader: 'Team Leader', member: 'Team Member' };
const last10 = (p) => String(p || '').replace(/\D/g, '').slice(-10);
const fmt = (ts) => (toDate(ts) ? formatDateTime(ts) : '');

// A registration has ONE ticket (a team ticket admits the whole team), so every person of a team
// shares that ticket and its check-in status. Team members come from the list saved with the
// registration (or the names on the ticket for older registrations).
export function buildParticipantRows(registrations, tickets, profiles = {}) {
  const ticketOf = {};
  tickets.forEach((t) => { if (t.holderIndex === 0) ticketOf[t.registrationId] = t; });
  const rows = [];
  // Events with an activity plan: one row per person, with every activity they joined.
  const joined = registrations.filter((r) => r.activityId);
  if (joined.length) rows.push(...peopleOfActivities(joined, tickets, profiles));
  registrations.filter((r) => !r.activityId).forEach((r) => {
    const t = ticketOf[r.id];
    const shared = {
      regId: r.id,
      team: r.teamName || '',
      activities: chosenActivities(r), // a team's choice applies to every member
      details: chosenActivities(r).flatMap((a) => detailsOf(r, a)),
      registeredBy: r.userName || '',
      registrantUid: r.userId,
      registeredOn: r.registrationDate,
      ticketId: t?.id || '',
      checkedIn: !!t?.checkedIn,
      checkedInAt: t?.checkedInAt || null,
      checkedInBy: t?.checkedInByName || '',
      scanDays: t?.scanDays || [],
    };
    const isTeam = r.type === 'Team';
    const leaderPhone = profiles[r.userId]?.phoneNumber || t?.holderPhone || '';
    rows.push({ ...shared, key: `${r.id}_0`, uid: r.userId, name: profiles[r.userId]?.fullName || r.userName || t?.holderName || 'Participant', role: isTeam ? 'leader' : 'individual', phone: leaderPhone });
    if (!isTeam) return;
    // Account-based teams: every member is an account (phone etc. from their profile).
    const accounts = (r.teamMembers || []).filter((m) => m.uid && m.uid !== r.userId);
    if (accounts.length) {
      accounts.forEach((m) => rows.push({
        ...shared, key: `${r.id}_${m.uid}`, uid: m.uid, name: profiles[m.uid]?.fullName || m.name || 'Member', role: 'member', phone: profiles[m.uid]?.phoneNumber || '',
      }));
      return;
    }
    // Older teams: names + phone numbers saved with the registration.
    const saved = (r.teamMembers || []).filter((m) => !(last10(leaderPhone) && last10(m.contact) === last10(leaderPhone)));
    const members = saved.length
      ? saved.map((m) => ({ name: m.name || '', phone: m.contact || '' }))
      : (t?.memberNames || []).slice(1).map((n) => ({ name: n, phone: '' }));
    members.forEach((m, i) => rows.push({ ...shared, key: `${r.id}_m${i}`, uid: null, name: m.name, role: 'member', phone: m.phone }));
  });
  return rows;
}

// joins: [{ activity, team, role }]. Everyone has their own ticket for the whole event.
function peopleOfActivities(registrations, tickets, profiles) {
  const ticketOf = {};
  tickets.forEach((t) => { ticketOf[t.ownerId] = t; });
  const people = new Map();
  const startOf = (r) => toDate(r.activityStart)?.getTime() ?? 0;
  [...registrations].sort((a, b) => startOf(a) - startOf(b)).forEach((r) => {
    const team = r.type === 'Team' ? r.teamName || 'Team' : '';
    (r.memberIds || [r.userId]).forEach((uid) => {
      const role = !team ? 'individual' : uid === r.userId ? 'leader' : 'member';
      if (!people.has(uid)) {
        const t = ticketOf[uid];
        people.set(uid, {
          key: uid,
          uid,
          regId: r.id,
          name: profiles[uid]?.fullName || (r.teamMembers || []).find((m) => m.uid === uid)?.name || r.userName || 'Participant',
          phone: profiles[uid]?.phoneNumber || '',
          registeredBy: r.userName || '',
          registrantUid: r.userId,
          registeredOn: r.registrationDate,
          ticketId: t?.id || '',
          checkedIn: !!t?.checkedIn,
          checkedInAt: t?.checkedInAt || null,
          checkedInBy: t?.checkedInByName || '',
          scanDays: t?.scanDays || [],
          joins: [],
          details: [],
        });
      }
      people.get(uid).joins.push({ activity: (r.activities || [])[0] || 'Activity', team, role });
      people.get(uid).details.push(...(r.activities || []).flatMap((a) => detailsOf(r, a)));
    });
  });
  return [...people.values()].map((p) => ({
    ...p,
    activities: p.joins.map((j) => j.activity),
    team: [...new Set(p.joins.map((j) => j.team).filter(Boolean))].join(', '),
    role: ['leader', 'member'].find((k) => p.joins.some((j) => j.role === k)) || 'individual',
  }));
}

// 'Cricket (Team Alpha)', or just the names for events without a plan.
export const activitiesOf = (row) => (row.joins
  ? row.joins.map((j) => (j.team ? `${j.activity} (Team ${j.team})` : j.activity))
  : row.activities || []);

// Days a daily ticket was used: '9 Jan, 10 Jan'.
export const daysIn = (row) => (row.scanDays || []).map(scanDayLabel).join(', ');

// One column per question that somebody answered ("Solo Dance: Song"), in the event's order.
function detailColumns(event, rows) {
  const used = new Set(rows.flatMap((r) => (r.details || []).map((d) => d.key)));
  const inOrder = eventActivities(event).flatMap((a) => detailFields(a).map((f) => `${a}: ${f.label}`)).filter((k) => used.has(k));
  return [...new Set([...inOrder, ...used])].map((k) => ({ key: `detail ${k}`, label: k, width: 28 }));
}

// Everyone whose profile the list needs: registrants + team member accounts.
export const profileIdsOf = (registrations) => registrations.flatMap((r) => [r.userId, ...(r.memberIds || [])]);

export async function loadProfiles(uids) {
  const found = {};
  await Promise.all([...new Set(uids.filter(Boolean))].map(async (u) => {
    try {
      const s = await getDoc(doc(db, 'users', u));
      if (s.exists()) found[u] = s.data();
    } catch { /* skip */ }
  }));
  return found;
}

const COLUMNS = [
  { key: 'sno', label: 'S.No', width: 6 },
  { key: 'name', label: 'Participant Name', width: 24 },
  { key: 'type', label: 'Participant Type', width: 15 },
  { key: 'team', label: 'Team', width: 18 },
  { key: 'activities', label: 'Activities', width: 30 },
  { key: 'phone', label: 'Phone', width: 14 },
  { key: 'registeredBy', label: 'Registered By', width: 22 },
  { key: 'email', label: 'Email', width: 28 },
  { key: 'instituteId', label: 'Institute ID', width: 14 },
  { key: 'department', label: 'Department', width: 18 },
  { key: 'organisation', label: 'Organisation', width: 24 },
  { key: 'registeredOn', label: 'Registered On', width: 20 },
  { key: 'ticket', label: 'Ticket', width: 16 },
  { key: 'status', label: 'Check-in Status', width: 15 },
  { key: 'checkedInAt', label: 'Checked In At', width: 20 },
  { key: 'checkedInBy', label: 'Checked In By', width: 20 },
];

// Write rows (from buildParticipantRows) to an Excel / CSV file and open the share sheet.
// Returns the number of rows exported (0 = nothing to export).
export async function exportParticipantRows({ event, rows, profiles, format }) {
  if (!rows.length) return 0;
  const data = rows.map((r, i) => {
    // Each person's own profile (team members have accounts now); older members have none.
    const p = (r.uid && profiles[r.uid]) || {};
    return {
      sno: i + 1,
      name: r.name,
      type: ROW_LABEL[r.role] || 'Participant',
      team: r.team,
      activities: activitiesOf(r).join(', '),
      ...Object.fromEntries((r.details || []).map((d) => [`detail ${d.key}`, d.value])),
      phone: r.phone || p.phoneNumber || '',
      registeredBy: r.registeredBy,
      email: p.email && !String(p.email).endsWith('@techfest.app') ? p.email : '',
      instituteId: p.instituteId || '',
      department: p.department || '',
      organisation: p.orgName || '',
      registeredOn: fmt(r.registeredOn),
      ticket: r.ticketId ? `#${r.ticketId.slice(-8).toUpperCase()}${r.team && !r.joins ? ' (team)' : ''}` : 'Not issued',
      status: r.checkedIn ? 'Checked in' : 'Not checked in',
      days: daysIn(r),
      checkedInAt: fmt(r.checkedInAt),
      checkedInBy: r.checkedInBy || '',
    };
  });
  const day = new Date().toISOString().slice(0, 10);
  // The days column only for events whose ticket is scanned every day.
  const columns = COLUMNS.flatMap((c) => (c.key === 'status' && event.ticketScan === 'daily' ? [c, { key: 'days', label: 'Days Attended', width: 20 }]
    : c.key === 'activities' ? [c, ...detailColumns(event, rows)] : [c]));
  await exportTable({
    format,
    fileName: `${fileSafeName(event.title)}-participants-${day}`,
    sheetName: 'Participants',
    columns,
    rows: data,
  });
  return rows.length;
}

// Load everything fresh and export (used from Manage Events, without opening the list).
export async function exportEventParticipants({ user, event, format }) {
  const regSnap = await getDocs(query(collection(db, 'registrations'), where('eventId', '==', event.id)));
  const registrations = regSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  let tickets = [];
  try {
    const tSnap = await getDocs(eventTicketsQuery(user, event));
    tickets = tSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  } catch { /* export without check-in data */ }
  const profiles = await loadProfiles(profileIdsOf(registrations));
  const rows = buildParticipantRows(registrations, tickets, profiles);
  return exportParticipantRows({ event, rows, profiles, format });
}
