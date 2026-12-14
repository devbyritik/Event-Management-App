// Participants of an event: one row per person (team members included), with the check-in status
// of their registration's ticket, and the Excel / CSV export. Used by the Participants screen and
// by the Export button on Manage Events.
import { collection, doc, getDoc, getDocs, query, where } from 'firebase/firestore';
import { formatDateTime, toDate } from '../constants/rewards';
import { db } from '../firebaseConfig';
import { exportTable, fileSafeName } from './exportSheet';
import { eventTicketsQuery } from './tickets';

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
  registrations.forEach((r) => {
    const t = ticketOf[r.id];
    const shared = {
      regId: r.id,
      team: r.teamName || '',
      registeredBy: r.userName || '',
      registrantUid: r.userId,
      registeredOn: r.registrationDate,
      ticketId: t?.id || '',
      checkedIn: !!t?.checkedIn,
      checkedInAt: t?.checkedInAt || null,
      checkedInBy: t?.checkedInByName || '',
    };
    const isTeam = r.type === 'Team';
    const leaderPhone = profiles[r.userId]?.phoneNumber || t?.holderPhone || '';
    rows.push({ ...shared, key: `${r.id}_0`, name: r.userName || t?.holderName || 'Participant', role: isTeam ? 'leader' : 'individual', phone: leaderPhone });
    if (!isTeam) return;
    const saved = (r.teamMembers || []).filter((m) => !(last10(leaderPhone) && last10(m.contact) === last10(leaderPhone)));
    const members = saved.length
      ? saved.map((m) => ({ name: m.name || '', phone: m.contact || '' }))
      : (t?.memberNames || []).slice(1).map((n) => ({ name: n, phone: '' }));
    members.forEach((m, i) => rows.push({ ...shared, key: `${r.id}_m${i}`, name: m.name, role: 'member', phone: m.phone }));
  });
  return rows;
}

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
  { key: 'phone', label: 'Phone', width: 14 },
  { key: 'registeredBy', label: 'Registered By', width: 22 },
  { key: 'email', label: 'Registrant Email', width: 28 },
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
    const p = profiles[r.registrantUid] || {};
    const isRegistrant = r.role !== 'member';
    return {
      sno: i + 1,
      name: r.name,
      type: ROW_LABEL[r.role] || 'Participant',
      team: r.team,
      phone: r.phone || (isRegistrant ? p.phoneNumber || '' : ''),
      registeredBy: r.registeredBy,
      email: p.email && !String(p.email).endsWith('@techfest.app') ? p.email : '',
      instituteId: p.instituteId || '',
      department: p.department || '',
      organisation: p.orgName || '',
      registeredOn: fmt(r.registeredOn),
      ticket: r.ticketId ? `#${r.ticketId.slice(-8).toUpperCase()}${r.team ? ' (team)' : ''}` : 'Not issued',
      status: r.checkedIn ? 'Checked in' : 'Not checked in',
      checkedInAt: fmt(r.checkedInAt),
      checkedInBy: r.checkedInBy || '',
    };
  });
  const day = new Date().toISOString().slice(0, 10);
  await exportTable({
    format,
    fileName: `${fileSafeName(event.title)}-participants-${day}`,
    sheetName: 'Participants',
    columns: COLUMNS,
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
  const profiles = await loadProfiles(registrations.map((r) => r.userId));
  const rows = buildParticipantRows(registrations, tickets, profiles);
  return exportParticipantRows({ event, rows, profiles, format });
}
