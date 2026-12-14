// Entry tickets (QR codes) — ONE per registration.
//
//   Individual registration → one ticket for that person.
//   Team registration       → one TEAM ticket; the single QR admits the whole team
//                             (leader + members), whoever shows it.
//   Ticket id = "<registrationId>_0".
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
  collection, doc, getDoc, getDocs, onSnapshot, query, serverTimestamp, updateDoc, where,
} from 'firebase/firestore';
import { useEffect, useState } from 'react';
import { db } from '../firebaseConfig';

export const TICKET_PREFIX = 'HECKFEST-TICKET';
const TICKET_VERSION = '1';
const PAYLOAD_RE = /^HECKFEST-TICKET:1:([A-Za-z0-9]+_[A-Za-z0-9]+_\d{1,3}):([0-9a-f]{64})$/;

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
export async function addTicketsToBatch(batch, { event, registrationId, user, team }) {
  const holders = [{
    index: 0,
    name: user?.fullName || 'Participant',
    phone: user?.phoneNumber || '',
    role: team ? 'team' : 'individual',
  }];
  const people = team ? teamPeople(user, team) : [];
  for (const h of holders) {
    const ticketId = ticketIdFor(registrationId, h.index);
    const secret = newSecret();
    batch.set(doc(db, 'tickets', ticketId), {
      eventId: event.id,
      eventTitle: event.title || '',
      organizerId: event.organizerId || '',
      orgId: event.orgId || '',
      validUntil: event.endDate,
      registrationId,
      ownerId: user.uid,
      ownerName: user.fullName || '',
      holderIndex: h.index,
      holderName: h.name,
      holderPhone: h.phone,
      holderRole: h.role,
      teamName: team?.teamName || '',
      teamSize: team ? people.length : 1,
      memberNames: people,
      secretHash: await hashTicketSecret(ticketId, secret),
      checkedIn: false,
      createdAt: serverTimestamp(),
    });
    batch.set(doc(db, 'ticketSecrets', ticketId), { ownerId: user.uid, secret });
  }
  return holders.length;
}

// Your tickets for one registration (live), with their secrets so the QR can be drawn.
export function useMyTickets(registrationId, uid) {
  const [state, setState] = useState({ tickets: [], secrets: {}, loading: true });
  useEffect(() => {
    if (!registrationId || !uid) return undefined;
    let alive = true;
    const q = query(collection(db, 'tickets'), where('ownerId', '==', uid), where('registrationId', '==', registrationId));
    const unsub = onSnapshot(q, async (snap) => {
      // One QR per registration: ticket 0 (older per-member tickets are ignored).
      const tickets = snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((t) => t.holderIndex === 0);
      const secrets = {};
      await Promise.all(tickets.map(async (t) => {
        try {
          const s = await getDoc(doc(db, 'ticketSecrets', t.id));
          if (s.exists()) secrets[t.id] = s.data().secret;
        } catch { /* not readable → no QR for this one */ }
      }));
      if (alive) setState({ tickets, secrets, loading: false });
    }, () => alive && setState((s) => ({ ...s, loading: false })));
    return () => { alive = false; unsub(); };
  }, [registrationId, uid]);
  return state;
}

// The query an organiser may run for an event's tickets (must match the Firestore rules).
export function eventTicketsQuery(user, event) {
  const col = collection(db, 'tickets');
  const role = user?.role === 'admin' ? 'sysadmin' : user?.role;
  if (role === 'sysadmin') return query(col, where('eventId', '==', event.id));
  if (role === 'orgadmin' && event.orgId && event.orgId === user.orgId) {
    return query(col, where('eventId', '==', event.id), where('orgId', '==', event.orgId));
  }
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

export async function registrationHasTickets(registrationId, uid) {
  const q = query(collection(db, 'tickets'), where('ownerId', '==', uid), where('registrationId', '==', registrationId));
  return !(await getDocs(q)).empty;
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
  if (ticket.checkedIn) return { ok: false, code: 'used', ticket, message: 'This ticket has already been used to check in.' };

  try {
    await updateDoc(doc(db, 'tickets', ticket.id), {
      checkedIn: true,
      checkedInAt: serverTimestamp(),
      checkedInBy: user.uid,
      checkedInByName: user.fullName || '',
      proof: parsed.secret,
    });
  } catch {
    // The rules re-check everything on the server: already used, expired or not genuine.
    const fresh = await getDoc(doc(db, 'tickets', ticket.id)).catch(() => null);
    if (fresh?.data()?.checkedIn) return { ok: false, code: 'used', ticket: { ...ticket, ...fresh.data() }, message: 'This ticket has already been used to check in.' };
    return { ok: false, code: 'fake', ticket, message: 'The server rejected this ticket (expired or not genuine).' };
  }
  return { ok: true, code: 'ok', ticket, message: 'Checked in successfully.' };
}

export const HOLDER_ROLE_LABEL = { individual: 'Individual', team: 'Team ticket', leader: 'Team ticket', member: 'Team Member' };
