// lib/announcements.js — real-time announcements.
//
// Firestore collection "announcements", one doc per announcement:
//   title, message, priority ('normal' | 'important'),
//   scope   'public' → everyone on the platform
//           <orgId>  → only members of that organisation
//   orgId / orgName of the author ('' = platform / System Admin),
//   authorId, authorName, authorRole, createdAt (server time).
//
// Who can post (enforced by firestore.rules):
//   System Admin        → everyone
//   Organisation Admin  → their organisation, or everyone
//   Department Head     → their organisation
//
// Reading uses two simple equality queries (public + my organisation) so no
// composite index is needed and the security rules can verify each query.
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
  const [state, setState] = useState({ items: [], loading: true, error: null });

  useEffect(() => {
    if (!uid) return undefined;
    const col = collection(db, 'announcements');
    const sources = { public: [], mine: [] };
    const pending = new Set(myOrgId ? ['public', 'mine'] : ['public']);
    let error = null;

    const publish = () => {
      const byId = new Map();
      [...sources.public, ...sources.mine].forEach((a) => byId.set(a.id, a));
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
    return () => unsubs.forEach((u) => u());
  }, [uid, myOrgId]);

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
export const audienceOptions = (user) => {
  if (!user) return [];
  if (isSysAdmin(user.role)) return [{ key: 'public', label: 'Everyone', icon: 'globe-outline' }];
  const org = { key: user.orgId, label: user.orgName || 'My organisation', icon: 'business-outline' };
  if (isOrgAdmin(user.role)) return [org, { key: 'public', label: 'Everyone', icon: 'globe-outline' }];
  return [org];
};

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
export const audienceLabel = (a) => (a.scope === 'public' ? 'Everyone' : (a.orgName || 'Members'));
