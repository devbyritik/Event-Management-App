// lib/readState.js — which announcements the user has read.
//
// Stored privately per user in notificationState/{uid} (only that user can read/write it),
// so the unread count is the same on every device they use:
//   readAt   — "Mark all as read" time: everything created before it counts as read
//   readIds  — items read one by one (pruned to what is still in the feed, max 300)
import { doc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore';
import { useCallback, useEffect, useRef, useState } from 'react';
import { toDate } from '../constants/rewards';
import { db } from '../firebaseConfig';

const MAX_IDS = 300;
const MAX_AGE = 30 * 24 * 3600 * 1000; // older than 30 days never counts as unread

export function useReadState(uid) {
  const [state, setState] = useState({ uid: null, readAt: 0, readIds: [] });
  const latest = useRef(state);
  useEffect(() => { latest.current = state; }, [state]);

  useEffect(() => {
    if (!uid) return undefined;
    return onSnapshot(
      doc(db, 'notificationState', uid),
      (snap) => {
        const d = snap.exists() ? snap.data({ serverTimestamps: 'estimate' }) : {};
        setState({
          uid,
          readAt: toDate(d.readAt)?.getTime() || 0,
          readIds: Array.isArray(d.readIds) ? d.readIds : [],
        });
      },
      (error) => {
        console.error('Read state error:', error);
        setState({ uid, readAt: 0, readIds: [] });
      },
    );
  }, [uid]);

  const ready = !!uid && state.uid === uid;

  // Is this feed item unread? (Your own posts are never "unread" for you.)
  const isUnread = useCallback((item, now) => {
    if (!ready) return false;
    if (item.authorId && item.authorId === uid) return false;
    if (state.readIds.includes(item.id)) return false;
    if (item.auto && item.kind !== 'results') return true; // live / starting soon reminders
    const t = toDate(item.createdAt)?.getTime();
    if (!t) return false; // still being saved
    if (now - t > MAX_AGE) return false;
    return t > state.readAt;
  }, [ready, uid, state.readIds, state.readAt]);

  // Mark one item as read. `feedIds` = ids currently in the feed (used to prune old ids).
  const markRead = useCallback(async (id, feedIds = []) => {
    if (!uid || latest.current.readIds.includes(id)) return;
    const keep = new Set(feedIds);
    const readIds = [...latest.current.readIds.filter((x) => keep.has(x)), id].slice(-MAX_IDS);
    try {
      await setDoc(doc(db, 'notificationState', uid), {
        readAt: latest.current.readAt ? new Date(latest.current.readAt) : new Date(0),
        readIds,
        updatedAt: serverTimestamp(),
      });
    } catch (e) {
      console.error('Mark as read failed:', e);
    }
  }, [uid]);

  // Mark everything as read. Reminders (no creation time) are stored by id.
  const markAllRead = useCallback(async (items = []) => {
    if (!uid) return;
    const readIds = items.filter((a) => a.auto && a.kind !== 'results').map((a) => a.id).slice(-MAX_IDS);
    try {
      await setDoc(doc(db, 'notificationState', uid), {
        readAt: serverTimestamp(),
        readIds,
        updatedAt: serverTimestamp(),
      });
    } catch (e) {
      console.error('Mark all as read failed:', e);
    }
  }, [uid]);

  return { ready, isUnread, markRead, markAllRead };
}
