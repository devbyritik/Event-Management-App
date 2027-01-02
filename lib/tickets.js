// Entry tickets (QR codes) — ONE per registration.
//
//   Individual registration → one ticket for that person.
//   Team registration       → one TEAM ticket; the single QR admits the whole team
//                             (leader + members), whoever shows it.
//   Ticket id = "<registrationId>_0".
//   Events with an activity plan → one ticket per PERSON for the whole event, whatever they joined
//                             (id "<eventId>_<uid>_0"); each person's own phone creates it.
//
// events/{id}.ticketScan = 'daily' (events over several days): the ticket works once every day.
// The days it was used are in tickets/{id}.scanDays as day numbers (see scanDay).
//
// Security (works on the free plan, no Cloud Functions):
//   - Every ticket has a 256-bit random SECRET made on the registering phone.
//   - tickets/{ticketId} stores only secretHash = SHA-256("<ticketId>:<secret>") — the ticket id
//     is the salt, so equal secrets never give equal hashes. Organisers can read the ticket but
//     NOT the secret, so they can't make a QR for anyone.
//   - ticketSecrets/{ticketId} holds the secret and is readable ONLY by the ticket's owner
//     (the person who registered), whose phone needs it to draw the QR.
//   - The QR = "HECKFEST-TICKET:1:<ticketId>:<secret>". At the gate the scanner sends the secret
//     with the check-in and the Firestore RULES hash it again and compare with secretHash, so a
//     QR made outside HeckFest (or an edited one) is rejected by the server itself.
//   - Check-in works only once per ticket and only until the event ends (rules check the event's
//     end time with the server clock), so tickets expire together with the event.
import * as Crypto from 'expo-crypto';
import {
  collection, doc, getDoc, onSnapshot, query, serverTimestamp, updateDoc, where,
} from 'firebase/firestore';
import { useCallback, useEffect, useState } from 'react';
import { db } from '../firebaseConfig';

export const TICKET_PREFIX = 'HECKFEST-TICKET';
const TICKET_VERSION = '1';
const PAYLOAD_RE = /^HECKFEST-TICKET:1:([A-Za-z0-9]+_[A-Za-z0-9]+_\d{1,3}):([0-9a-f]{64})$/;

// Number of the calendar day in India (the rules count days the same way).
const IST = 330 * 60000;
export const scanDay = (now = Date.now()) => Math.floor((now + IST) / 864e5);
export const scanDayLabel = (day) => new Date(day * 864e5).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });
export const isDaily = (event) => event?.ticketScan === 'daily';
// Can this ticket not be used (again) now?
export const isUsed = (ticket, event, now = Date.now()) => (isDaily(event)
  ? (ticket.scanDays || []).includes(scanDay(now))
  : !!ticket.checkedIn);

// Tickets of an event with a plan aren't tied to one activity.
export const personalTicket = (event, uid) => ({ id: `${event.id}_${uid}`, type: 'Individual', memberIds: [uid] });

export const ticketIdFor = (registrationId, index) => `${registrationId}_${index}`;

const toHex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
const newSecret = () => toHex(Crypto.getRandomBytes(32));

export async function hashTicketSecret(ticketId, secret) {
  const hex = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, `${ticketId}:${secret}`);
  return hex.toLowerCase();
}

export const ticketPayload = (ticketId, secret) => `${TICKET_PREFIX}:${TICKET_VERSION}:${ticketId}:${secret}`;

// → { ticketId, secret } or null when the QR wasn't made by HeckFest.
export function parseTicketPayload(data) {
  const m = PAYLOAD_RE.exec(String(data || '').trim());
  return m ? { ticketId: m[1], secret: m[2] } : null;
}

const last10 = (p) => String(p || '').replace(/\D/g, '').slice(-10);

// Everyone a team ticket admits: the leader + each member (the leader is not counted twice
// if they also added themselves as a member).
export function teamPeople(user, team) {
  const leaderPhone = last10(user?.phoneNumber);
  const members = (team?.members || [])
    .filter((m) => !(leaderPhone && last10(m.contact) === leaderPhone))
    .map((m) => String(m.name ?? '').slice(0, 100));
  return [String(user?.fullName || 'Team leader').slice(0, 100), ...members].slice(0, 50);
}

// Adds the single ticket (+ its secret) for a registration to a write batch.
//   registration: { id, type, teamName, memberIds?, teamMembers? } as saved in Firestore
//   legacyTeam:   for older team registrations without accounts ({ members: [{ name, contact }] })
// The ticket and its secret list every member account (memberIds), so each member can open
// the team QR on their own phone.
export async function addTicketsToBatch(batch, { event, registration, user, legacyTeam = null }) {
  const isTeam = registration.type === 'Team';
  const memberIds = Array.isArray(registration.memberIds) ? registration.memberIds : [];
  const accountNames = (registration.teamMembers || []).filter((m) => m.uid).map((m) => String(m.name || 'Member').slice(0, 100));
  const people = !isTeam ? [] : accountNames.length ? accountNames : teamPeople(user, legacyTeam || { members: registration.teamMembers || [] });
  const ticketId = ticketIdFor(registration.id, 0);
  const secret = newSecret();
  batch.set(doc(db, 'tickets', ticketId), {
    eventId: event.id,
    eventTitle: event.title || '',
    organizerId: event.organizerId || '',
    orgId: event.orgId || '',
    validUntil: event.endDate,
    registrationId: registration.id,
    ownerId: user.uid,
    ownerName: user.fullName || '',
    holderIndex: 0,
    holderName: user.fullName || 'Participant',
    holderPhone: user.phoneNumber || '',
    holderRole: isTeam ? 'team' : 'individual',
    teamName: isTeam ? registration.teamName || '' : '',
    teamSize: isTeam ? people.length : 1,
    memberNames: people,
    memberIds,
    secretHash: await hashTicketSecret(ticketId, secret),
    checkedIn: false,
    createdAt: serverTimestamp(),
  });
  batch.set(doc(db, 'ticketSecrets', ticketId), { ownerId: user.uid, secret, memberIds });
  return 1;
}

// The ticket of one registration (live) and its secret, so the QR can be drawn. Readable by
// the person who registered and by every member of a registered team.
export function useMyTickets(registrationId, uid) {
  const [state, setState] = useState({ key: null, tickets: [], secrets: {} });
  // Listening to a ticket that doesn't exist yet is refused by the rules and stops; reload()
  // starts again once it has been created.
  const [turn, setTurn] = useState(0);
  const reload = useCallback(() => setTurn((n) => n + 1), []);
  const key = registrationId && uid ? `${registrationId}|${uid}|${turn}` : null;
  useEffect(() => {
    if (!key) return undefined;
    let alive = true;
    const ticketId = ticketIdFor(registrationId, 0);
    const unsub = onSnapshot(doc(db, 'tickets', ticketId), async (snap) => {
      const tickets = snap.exists() ? [{ id: snap.id, ...snap.data() }] : [];
      const secrets = {};
      if (tickets.length) {
        try {
          const s = await getDoc(doc(db, 'ticketSecrets', ticketId));
          if (s.exists()) secrets[ticketId] = s.data().secret;
        } catch { /* not readable → no QR */ }
      }
      if (alive) setState({ key, tickets, secrets });
    }, () => alive && setState({ key, tickets: [], secrets: {} }));
    return () => { alive = false; unsub(); };
  }, [key, registrationId]);
  const loading = !!key && state.key !== key;
  return { tickets: loading ? [] : state.tickets, secrets: loading ? {} : state.secrets, loading, reload };
}

// The query an organiser / event team member may run for an event's tickets
// (must match the Firestore rules).
export function eventTicketsQuery(user, event) {
  const col = collection(db, 'tickets');
  const role = user?.role === 'admin' ? 'sysadmin' : user?.role;
  if (role === 'sysadmin') return query(col, where('eventId', '==', event.id));
  if (role === 'orgadmin' && event.orgId && event.orgId === user.orgId) {
    return query(col, where('eventId', '==', event.id), where('orgId', '==', event.orgId));
  }
  if (event.organizerId === user.uid) {
    return query(col, where('eventId', '==', event.id), where('organizerId', '==', user.uid));
  }
  // Teacher / Volunteer on the event's team: the rules check the event's staffIds.
  // Its anchors: the event's anchorIds (they only see who has arrived).
  if ((event.staffIds || []).includes(user.uid) || (event.anchorIds || []).includes(user.uid)) return query(col, where('eventId', '==', event.id));
  return query(col, where('eventId', '==', event.id), where('organizerId', '==', user.uid));
}

// Old registrations (made before tickets existed) have none — fetch the team to rebuild them.
export async function loadTeam(teamId) {
  if (!teamId) return null;
  try {
    const t = await getDoc(doc(db, 'teams', teamId));
    return t.exists() ? { id: t.id, ...t.data() } : null;
  } catch {
    return null;
  }
}

// Verify a scanned QR and check the person in.
// Returns { ok, code, ticket?, message }. code: invalid | wrong-event | fake | expired | used | ok
export async function checkInTicket({ data, event, user, now = Date.now() }) {
  const parsed = parseTicketPayload(data);
  if (!parsed) return { ok: false, code: 'invalid', message: 'This QR code was not issued by HeckFest.' };

  let snap;
  try {
    snap = await getDoc(doc(db, 'tickets', parsed.ticketId));
  } catch {
    return { ok: false, code: 'fake', message: 'This ticket could not be verified for your event.' };
  }
  if (!snap.exists()) return { ok: false, code: 'fake', message: 'No such ticket exists. This QR is not genuine.' };
  const ticket = { id: snap.id, ...snap.data() };

  if (ticket.holderIndex !== 0) {
    return { ok: false, code: 'invalid', ticket, message: 'This is an old member ticket. Ask the team to show their TEAM QR.' };
  }
  if (ticket.eventId !== event.id) {
    return { ok: false, code: 'wrong-event', ticket, message: `This ticket is for "${ticket.eventTitle}", not this event.` };
  }
  const hash = await hashTicketSecret(ticket.id, parsed.secret);
  if (hash !== ticket.secretHash) {
    return { ok: false, code: 'fake', ticket, message: 'The QR code has been altered or copied from a fake. Entry denied.' };
  }
  const end = event.endDate?.toDate ? event.endDate.toDate().getTime() : null;
  if (end && end <= now) return { ok: false, code: 'expired', ticket, message: 'This event has ended, so the ticket has expired.' };
  const daily = isDaily(event);
  const usedMessage = daily ? 'This ticket was already used today. It works again tomorrow.' : 'This ticket has already been used to check in.';
  if (isUsed(ticket, event, now)) return { ok: false, code: 'used', ticket, message: usedMessage };

  try {
    await updateDoc(doc(db, 'tickets', ticket.id), {
      checkedIn: true,
      checkedInAt: serverTimestamp(),
      checkedInBy: user.uid,
      checkedInByName: user.fullName || '',
      proof: parsed.secret,
      ...(daily ? { scanDays: [...(ticket.scanDays || []), scanDay(now)] } : {}),
    });
  } catch {
    // The rules re-check everything on the server: already used, expired or not genuine.
    const fresh = await getDoc(doc(db, 'tickets', ticket.id)).catch(() => null);
    if (fresh?.exists() && isUsed(fresh.data(), event, now)) return { ok: false, code: 'used', ticket: { ...ticket, ...fresh.data() }, message: usedMessage };
    return { ok: false, code: 'fake', ticket, message: 'The server rejected this ticket (expired or not genuine).' };
  }
  return { ok: true, code: 'ok', ticket, message: daily ? `Checked in for today (${scanDayLabel(scanDay(now))}).` : 'Checked in successfully.' };
}

export const HOLDER_ROLE_LABEL = { individual: 'Individual', team: 'Team ticket', leader: 'Team ticket', member: 'Team Member' };
