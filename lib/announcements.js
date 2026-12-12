// lib/announcements.js — real-time announcements.
//
// Firestore collection "announcements", one doc per announcement:
//   title, message, priority ('normal' | 'important'),
//   scope   'public'           → everyone on the platform
//           <orgId>            → all members of that organisation
//           'heads:<orgId>'    → the Heads and Organisation Admin of that organisation
//           'orgadmin:<orgId>' → only the Organisation Admin(s) of that organisation
//           'heads'            → every Head and Organisation Admin on the platform
//           'orgadmins'        → every Organisation Admin on the platform
//   targetOrgId / targetOrgName → the organisation a System Admin addressed (if any)
//   orgId / orgName of the author ('' = platform / System Admin),
//   authorId, authorName, authorRole, createdAt (server time).
//
// Who can post (enforced by firestore.rules):
//   System Admin        → everyone · one organisation · Heads & Admins of one organisation ·
//                         Org Admins of one organisation · all Heads & Org Admins · all Org Admins
//   Organisation Admin  → their Heads · their organisation · everyone
//   Department Head     → their organisation · everyone
//
// Reading uses simple equality queries (one per scope the user can receive, plus the
// user's own posts) so no composite index is needed and the security rules can verify
// each query.
// Sorting by time is done on the device.
import { collection, deleteDoc, doc, onSnapshot, query, where } from 'firebase/firestore';
import { useEffect, useState } from 'react';
import { isOrgAdmin, isSysAdmin, normalizeRole } from '../constants/roles';
import { toDate } from '../constants/rewards';
import { db } from '../firebaseConfig';

export const ANNOUNCEMENT_LIMITS = { title: 100, message: 1000 };

// A just-posted announcement has createdAt === null until the server confirms it,
// so treat it as "newest".
const timeOf = (a) => toDate(a.createdAt)?.getTime() ?? Number.MAX_SAFE_INTEGER;

// Live announcements visible to `user`, newest first.
export function useAnnouncements(user) {
  const uid = user?.uid;
  const myOrgId = user?.orgId || '';
  const role = normalizeRole(user?.role);
  const orgStaff = !!myOrgId && (role === 'head' || role === 'orgadmin'); // receives Heads of their org
  const orgAdmin = !!myOrgId && role === 'orgadmin';                     // receives Org-Admin scopes
  const anyStaff = orgStaff || role === 'sysadmin';                     // receives "All Heads"
  const poster = anyStaff;                                              // sees own posts
  const [state, setState] = useState({ items: [], loading: true, error: null });

  useEffect(() => {
    if (!uid) return undefined;
    const col = collection(db, 'announcements');
    const sources = { public: [], mine: [], orgHeads: [], allHeads: [], myAdmins: [], allAdmins: [], own: [] };
    const pending = new Set(['public']);
    if (myOrgId) pending.add('mine');
    if (orgStaff) pending.add('orgHeads');
    if (anyStaff) pending.add('allHeads');
    if (orgAdmin) { pending.add('myAdmins'); pending.add('allAdmins'); }
    if (poster) pending.add('own');
    let error = null;

    const publish = () => {
      const byId = new Map();
      Object.values(sources).flat().forEach((a) => byId.set(a.id, a));
      const items = [...byId.values()].sort((a, b) => timeOf(b) - timeOf(a));
      setState({ items, loading: pending.size > 0, error });
    };

    const listen = (key, q) => onSnapshot(q, (snap) => {
      sources[key] = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      pending.delete(key);
      publish();
    }, (err) => {
      console.error(`Announcements (${key}) error:`, err);
      error = err;
      pending.delete(key);
      publish();
    });

    const unsubs = [listen('public', query(col, where('scope', '==', 'public')))];
    if (myOrgId) unsubs.push(listen('mine', query(col, where('scope', '==', myOrgId))));
    if (orgStaff) unsubs.push(listen('orgHeads', query(col, where('scope', '==', `heads:${myOrgId}`))));
    if (anyStaff) unsubs.push(listen('allHeads', query(col, where('scope', '==', 'heads'))));
    if (orgAdmin) {
      unsubs.push(listen('myAdmins', query(col, where('scope', '==', `orgadmin:${myOrgId}`))));
      unsubs.push(listen('allAdmins', query(col, where('scope', '==', 'orgadmins'))));
    }
    if (poster) unsubs.push(listen('own', query(col, where('authorId', '==', uid))));
    return () => unsubs.forEach((u) => u());
  }, [uid, myOrgId, orgStaff, orgAdmin, anyStaff, poster]);

  return uid ? state : { items: [], loading: false, error: null };
}

// Can this user post announcements at all?
export const canPostAnnouncements = (user) => {
  if (!user) return false;
  const role = normalizeRole(user.role);
  if (role === 'sysadmin') return true;
  return (role === 'orgadmin' || role === 'head') && !!user.orgId;
};

// Audience choices offered to this user when posting.
// Audience choices offered to this user when posting. `needsOrg` = the System Admin
// must also pick an organisation.
export const audienceOptions = (user) => {
  if (!user) return [];
  const everyone = { key: 'public', label: 'Everyone', icon: 'globe-outline', hint: 'Every user on the platform' };
  if (isSysAdmin(user.role)) {
    return [
      everyone,
      { key: 'org', label: 'An organisation', icon: 'business-outline', hint: 'All members of the organisation you choose', needsOrg: true },
      { key: 'orgHeads', label: 'Heads & Admin of an organisation', icon: 'people-outline', hint: 'Department Heads and the Organisation Admin of the organisation you choose', needsOrg: true },
      { key: 'orgAdmins', label: 'Admin of an organisation', icon: 'person-circle-outline', hint: 'Only the Organisation Admin of the organisation you choose', needsOrg: true },
      { key: 'allHeads', label: 'All Heads & Org Admins', icon: 'shield-checkmark-outline', hint: 'Every Department Head and Organisation Admin on the platform' },
      { key: 'allOrgAdmins', label: 'All Org Admins', icon: 'shield-outline', hint: 'Every Organisation Admin on the platform' },
    ];
  }
  const orgName = user.orgName || 'My organisation';
  const org = { key: 'org', label: orgName, icon: 'business-outline', hint: `All members of ${orgName}` };
  if (isOrgAdmin(user.role)) {
    return [{ key: 'orgHeads', label: 'Heads', icon: 'people-outline', hint: `Only the Department Heads of ${orgName}` }, org, everyone];
  }
  return [org, everyone]; // Department Head
};

// The fields to store for an audience choice. `org` = { orgId, orgName } picked by a
// System Admin (others always address their own organisation).
export const audienceFields = (user, key, org) => {
  const sys = isSysAdmin(user?.role);
  const orgId = sys ? org?.orgId || '' : user?.orgId || '';
  const orgName = sys ? org?.orgName || '' : user?.orgName || '';
  const target = sys && orgId ? { targetOrgId: orgId, targetOrgName: orgName } : {};
  switch (key) {
    case 'public': return { scope: 'public' };
    case 'org': return { scope: orgId, ...target };
    case 'orgHeads': return { scope: `heads:${orgId}`, ...target };
    case 'orgAdmins': return { scope: `orgadmin:${orgId}`, ...target };
    case 'allHeads': return { scope: 'heads' };
    case 'allOrgAdmins': return { scope: 'orgadmins' };
    default: return null;
  }
};

export const isHeadsScope = (scope) => scope === 'heads' || String(scope || '').startsWith('heads:');
const isAdminScope = (scope) => scope === 'orgadmins' || String(scope || '').startsWith('orgadmin:');

// Author, System Admin, or the Admin of the author's organisation can delete.
export const canDeleteAnnouncement = (user, a) => {
  if (!user || !a) return false;
  if (a.authorId === user.uid || isSysAdmin(user.role)) return true;
  return isOrgAdmin(user.role) && !!user.orgId && a.orgId === user.orgId;
};

export const deleteAnnouncement = (id) => deleteDoc(doc(db, 'announcements', id));

// "just now", "5m ago", "3h ago", "2d ago", then a date.
export const timeAgo = (value, now) => {
  const d = toDate(value);
  if (!d) return 'just now';
  const s = Math.max(0, Math.floor((now - d.getTime()) / 1000));
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 7 * 86400) return `${Math.floor(s / 86400)}d ago`;
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
};

// Who it was sent to, for display.
export const audienceLabel = (a) => {
  const org = a.targetOrgName || a.orgName || '';
  if (a.scope === 'public') return 'Everyone';
  if (a.scope === 'heads') return 'All Heads & Org Admins';
  if (a.scope === 'orgadmins') return 'All Org Admins';
  if (isHeadsScope(a.scope)) return a.targetOrgName ? `${a.targetOrgName} · Heads & Admin` : 'Heads';
  if (isAdminScope(a.scope)) return `${org || 'Organisation'} · Admin`;
  return org || 'Members';
};
export const audienceIcon = (a) => {
  if (a.scope === 'public') return 'globe-outline';
  if (isHeadsScope(a.scope)) return 'people-outline';
  if (isAdminScope(a.scope)) return 'shield-outline';
  return 'business-outline';
};
