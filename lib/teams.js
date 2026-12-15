// Teams made of real HeckFest accounts.
//
// teams/{id}:
//   teamName, leaderId, leaderName,
//   memberIds: [leaderUid, ...memberUids]   (leader always first, at most MAX_TEAM people)
//   members:   [{ uid, name, orgName }]     (same order as memberIds)
//   invitedIds: [uid, ...]                   people invited by the leader, not answered yet
//   invites:   [{ uid, name, orgName, invitedAt }]  (same order as invitedIds)
//   createdAt, updatedAt
//
// Joining is by INVITATION: the leader adds people → they are invited (shown in their bell
// screen + a phone notification) → they Accept (moved into memberIds) or Decline. Members +
// invited people together are at most MAX_TEAM. Only accepted members are registered for events.
//
// Older teams stored members as { name, contact } (no accounts). They are "legacy": they can't be
// registered for events until the leader updates them — members are matched to accounts by
// their phone number, the rest must be replaced.
import { Timestamp, addDoc, collection, doc, getDocs, onSnapshot, query, runTransaction, serverTimestamp, where } from 'firebase/firestore';
import { useEffect, useState } from 'react';
import { db } from '../firebaseConfig';

// Largest team (members + pending invitations), leader included. 30 fits sports squads:
// cricket / football 11 + substitutes, kabaddi, volleyball… Must match firestore.rules.
export const MAX_TEAM = 30;

export const isLegacyTeam = (team) => !Array.isArray(team?.memberIds) || !team.memberIds.length;

// ---------- Team size allowed by an event ----------
// Team events store minTeamSize / maxTeamSize (1…MAX_TEAM). Older events have neither:
// any team of 1…MAX_TEAM people may register. Only ACCEPTED members count.
const clampInt = (v, lo, hi, fallback) => {
  const n = Number(v);
  return Number.isInteger(n) ? Math.min(hi, Math.max(lo, n)) : fallback;
};

export function teamSizeOf(event) {
  const min = clampInt(event?.minTeamSize, 1, MAX_TEAM, 1);
  const max = Math.max(min, clampInt(event?.maxTeamSize, 1, MAX_TEAM, MAX_TEAM));
  return { min, max, set: event?.minTeamSize != null || event?.maxTeamSize != null };
}

// "3 members" · "2–4 members" · "Up to 5 members"
export function teamSizeLabel(event) {
  const { min, max } = teamSizeOf(event);
  if (min === max) return `${min} member${min !== 1 ? 's' : ''} per team`;
  if (min <= 1) return `Up to ${max} members per team`;
  return `${min}–${max} members per team`;
}

// Can this team register for this event right now? → { ok, count, reason }
export function teamFit(team, event) {
  const count = (team?.memberIds || []).length;
  const { min, max } = teamSizeOf(event);
  if (count > max) {
    const extra = count - max;
    return { ok: false, count, tooBig: true, reason: `Max ${max} per team. Remove ${extra} member${extra !== 1 ? 's' : ''} to register.` };
  }
  if (count < min) {
    const need = min - count;
    return { ok: false, count, tooSmall: true, reason: `Needs at least ${min}. ${need} more member${need !== 1 ? 's' : ''} must join.` };
  }
  return { ok: true, count, reason: '' };
}

const last10 = (p) => String(p || '').replace(/\D/g, '').slice(-10);

// Teams I lead or belong to (live). Legacy teams are found by leaderId.
export function useMyTeams(uid) {
  const [state, setState] = useState({ uid: null, teams: [] });
  useEffect(() => {
    if (!uid) return undefined;
    const col = collection(db, 'teams');
    const src = { member: [], leader: [] };
    const seen = { member: false, leader: false };
    const merge = () => {
      const byId = new Map();
      [...src.leader, ...src.member].forEach((t) => byId.set(t.id, t));
      const teams = [...byId.values()].sort((a, b) => String(a.teamName).localeCompare(String(b.teamName)));
      if (seen.member && seen.leader) setState({ uid, teams });
    };
    const listen = (key, q) => onSnapshot(q, (snap) => {
      src[key] = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      seen[key] = true;
      merge();
    }, () => { seen[key] = true; merge(); });
    const unsubs = [
      listen('member', query(col, where('memberIds', 'array-contains', uid))),
      listen('leader', query(col, where('leaderId', '==', uid))),
    ];
    return () => unsubs.forEach((u) => u());
  }, [uid]);
  return { teams: state.uid === uid ? state.teams : [], loading: !!uid && state.uid !== uid };
}

// Find accounts by phone number (10 digits, with or without +91). → { last10: profile }
export async function matchUsersByPhone(contacts) {
  const wanted = [...new Set(contacts.map(last10).filter((c) => c.length === 10))];
  const found = {};
  const values = wanted.flatMap((c) => [c, `+91${c}`]);
  for (let i = 0; i < values.length; i += 30) {
    try {
      const snap = await getDocs(query(collection(db, 'users'), where('phoneNumber', 'in', values.slice(i, i + 30))));
      snap.docs.forEach((d) => {
        const u = { uid: d.id, ...d.data() };
        const key = last10(u.phoneNumber);
        if (!found[key]) found[key] = u;
      });
    } catch { /* skip this chunk */ }
  }
  return found;
}

export const memberSummary = (u) => ({
  uid: u.uid,
  name: u.fullName || u.name || 'Member',
  orgName: u.orgName || '',
});

// Invitations waiting for my answer (live): teams whose invitedIds contain me.
export function useTeamInvites(uid) {
  const [state, setState] = useState({ uid: null, invites: [] });
  useEffect(() => {
    if (!uid) return undefined;
    return onSnapshot(
      query(collection(db, 'teams'), where('invitedIds', 'array-contains', uid)),
      (snap) => setState({ uid, invites: snap.docs.map((d) => inviteFromTeam(d.id, d.data(), uid)) }),
      () => setState({ uid, invites: [] }),
    );
  }, [uid]);
  return { invites: state.uid === uid ? state.invites : [], loaded: !uid || state.uid === uid };
}

// One invitation, as shown in the bell screen / My Teams.
export function inviteFromTeam(teamId, t, uid) {
  const mine = (t.invites || []).find((i) => i.uid === uid) || {};
  return {
    teamId,
    teamName: t.teamName || 'Team',
    leaderId: t.leaderId,
    leaderName: t.leaderName || 'The team leader',
    members: (t.members || []).filter((m) => m.uid),
    invitedAt: mine.invitedAt || t.updatedAt || null,
  };
}

const plainMember = (m) => ({ uid: m.uid, name: m.name || 'Member', orgName: m.orgName || '' });

// Accept: move me from the invited list into the members.
export async function acceptTeamInvite(teamId, user) {
  const ref = doc(db, 'teams', teamId);
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) throw new Error('gone');
    const t = snap.data();
    const invitedIds = t.invitedIds || [];
    if (!invitedIds.includes(user.uid)) throw new Error('gone');
    const mine = (t.invites || []).find((i) => i.uid === user.uid) || {};
    const me = plainMember({ uid: user.uid, name: user.fullName || mine.name, orgName: user.orgName ?? mine.orgName });
    tx.update(ref, {
      memberIds: [...t.memberIds, user.uid],
      members: [...t.members, me],
      invitedIds: invitedIds.filter((x) => x !== user.uid),
      invites: (t.invites || []).filter((i) => i.uid !== user.uid),
      updatedAt: serverTimestamp(),
    });
    return t.teamName || 'the team';
  });
}

// Decline: just remove me from the invited list.
export async function declineTeamInvite(teamId, uid) {
  const ref = doc(db, 'teams', teamId);
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) return;
    const t = snap.data();
    if (!(t.invitedIds || []).includes(uid)) return;
    tx.update(ref, {
      invitedIds: t.invitedIds.filter((x) => x !== uid),
      invites: (t.invites || []).filter((i) => i.uid !== uid),
      updatedAt: serverTimestamp(),
    });
  });
}

// Create or save a team (leader only).
//   keepMemberIds — accepted members the leader kept (anyone removed is dropped)
//   invited       — people the leader wants invited ([{ uid, name, orgName }])
// Saved in a transaction against the latest team, so an invitation accepted / declined
// meanwhile is respected: someone who just accepted stays a member, someone who declined is
// only invited again if the leader added them again in this edit (`fresh`).
export async function saveTeam({ teamId, user, teamName, keepMemberIds, invited, fresh }) {
  const leader = plainMember({ uid: user.uid, name: user.fullName || 'Team leader', orgName: user.orgName });
  const stamp = Timestamp.now();
  const build = (cur) => {
    const curMembers = Array.isArray(cur?.memberIds) && cur.memberIds.length ? (cur.members || []) : [];
    const curInvites = cur?.invites || [];
    const curInvited = new Set(cur?.invitedIds || []);
    const invitedUids = new Set(invited.map((p) => p.uid));
    // Members: the ones the leader kept + invitees who accepted meanwhile.
    const members = [leader, ...curMembers
      .filter((m) => m.uid && m.uid !== user.uid && (keepMemberIds.includes(m.uid) || invitedUids.has(m.uid)))
      .map(plainMember)];
    const memberIds = members.map((m) => m.uid);
    const invites = invited
      .filter((p) => !memberIds.includes(p.uid) && (fresh.includes(p.uid) || curInvited.has(p.uid)))
      .map((p) => {
        const old = curInvites.find((i) => i.uid === p.uid);
        return { ...plainMember(p), invitedAt: old?.invitedAt || stamp };
      });
    return {
      teamName,
      leaderId: user.uid,
      leaderName: leader.name,
      memberIds,
      members,
      invitedIds: invites.map((i) => i.uid),
      invites,
      updatedAt: serverTimestamp(),
    };
  };
  if (!teamId) {
    const data = build(null);
    await addDoc(collection(db, 'teams'), { ...data, createdAt: serverTimestamp() });
    return data;
  }
  const ref = doc(db, 'teams', teamId);
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) throw new Error('gone');
    const data = build(snap.data());
    tx.update(ref, data);
    return data;
  });
}
