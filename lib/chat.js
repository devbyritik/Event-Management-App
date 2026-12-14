// lib/chat.js — one-to-one messages between any two people who have an account.
//
// Firestore:
//   conversations/{dm_<uidA>_<uidB>}      (uids sorted → one conversation per pair, never duplicated)
//     type: 'direct', participantIds: [uidA, uidB],
//     participants: { uid: { name, role } }       ← names for the list
//     lastMessage: { id, text, senderId, sentAt, edited }, lastMessageAt
//   conversations/{id}/messages/{messageId}
//     senderId, senderName, text, sentAt, (editedAt)
//   chatState/{uid}                         (private)
//     reads: { conversationId: time I last read it }   ← unread badges
//     recentSearches: [ person, … ]  (newest first, max 10)
//
// Rules (firestore.rules): only the two people in a conversation can read or write it;
// a message can be edited only by its sender, only within 5 minutes of sending.
// The conversation document is created together with its first message.
import {
  collection, doc, limit, onSnapshot, orderBy, query, serverTimestamp, setDoc, where, writeBatch,
} from 'firebase/firestore';
import { useEffect, useMemo, useState } from 'react';
import { toDate } from '../constants/rewards';
import { normalizeRole } from '../constants/roles';
import { db } from '../firebaseConfig';

export const MESSAGE_MAX = 2000;
export const EDIT_WINDOW_MS = 5 * 60 * 1000;
const RECENT_MAX = 10;
const SNAP = { serverTimestamps: 'estimate' }; // pending server times show as "now"

export const directConversationId = (a, b) => `dm_${[a, b].sort().join('_')}`;
export const otherUidOf = (conversationId, myUid) =>
  String(conversationId || '').replace(/^dm_/, '').split('_').find((u) => u && u !== myUid) || null;

const timeOf = (v) => toDate(v)?.getTime() ?? 0;

// ---------- Conversations list (live, most recent first) ----------
export function useConversations(uid) {
  const [state, setState] = useState({ items: [], loading: true });
  useEffect(() => {
    if (!uid) return undefined;
    const q = query(collection(db, 'conversations'), where('participantIds', 'array-contains', uid));
    return onSnapshot(q, (snap) => {
      const items = snap.docs
        .map((d) => ({ id: d.id, ...d.data(SNAP) }))
        .sort((a, b) => timeOf(b.lastMessageAt) - timeOf(a.lastMessageAt));
      setState({ items, loading: false });
    }, (e) => {
      console.warn('Conversations listener:', e?.code);
      setState({ items: [], loading: false });
    });
  }, [uid]);
  return uid ? state : { items: [], loading: false };
}

// ---------- One conversation's document (live; null until the first message) ----------
export function useConversation(conversationId) {
  const [state, setState] = useState({ conversation: null, loading: true });
  useEffect(() => {
    if (!conversationId) return undefined;
    return onSnapshot(doc(db, 'conversations', conversationId), (snap) => {
      setState({ conversation: snap.exists() ? { id: snap.id, ...snap.data(SNAP) } : null, loading: false });
    }, (e) => {
      console.warn('Conversation listener:', e?.code);
      setState({ conversation: null, loading: false });
    });
  }, [conversationId]);
  return state;
}

// ---------- Messages (live, newest first, `count` most recent) ----------
export function useMessages(conversationId, count = 40) {
  const [state, setState] = useState({ messages: [], loading: true, hasMore: false });
  useEffect(() => {
    if (!conversationId) return undefined;
    const q = query(collection(db, 'conversations', conversationId, 'messages'), orderBy('sentAt', 'desc'), limit(count));
    return onSnapshot(q, (snap) => {
      setState({
        messages: snap.docs.map((d) => ({ id: d.id, ...d.data(SNAP), pending: d.metadata.hasPendingWrites })),
        loading: false,
        hasMore: snap.size >= count,
      });
    }, (e) => {
      console.warn('Messages listener:', e?.code);
      setState({ messages: [], loading: false, hasMore: false });
    });
  }, [conversationId, count]);
  return state;
}

const personEntry = (p) => ({ name: p.name || p.fullName || 'User', role: normalizeRole(p.role) || 'user' });

// ---------- Send ----------
// me: the signed-in user (uid, fullName, role); other: { uid, name, role }
export async function sendMessage({ conversationId, me, other, text }) {
  const body = String(text || '').trim();
  if (!body) return;
  const batch = writeBatch(db);
  const msgRef = doc(collection(db, 'conversations', conversationId, 'messages'));
  batch.set(msgRef, {
    senderId: me.uid,
    senderName: me.fullName || '',
    text: body.slice(0, MESSAGE_MAX),
    sentAt: serverTimestamp(),
  });
  // merge → the same write creates the conversation the first time and updates it after.
  batch.set(doc(db, 'conversations', conversationId), {
    type: 'direct',
    participantIds: [me.uid, other.uid].sort(),
    participants: { [me.uid]: personEntry({ name: me.fullName, role: me.role }), [other.uid]: personEntry(other) },
    lastMessage: { id: msgRef.id, text: body.slice(0, 200), senderId: me.uid, sentAt: serverTimestamp(), edited: false },
    lastMessageAt: serverTimestamp(),
  }, { merge: true });
  await batch.commit();
}

// ---------- Edit (own message, within 5 minutes) ----------
export const canEditMessage = (message, myUid, now) =>
  !!message && message.senderId === myUid && !message.pending
  && now - timeOf(message.sentAt) < EDIT_WINDOW_MS;

export async function editMessage({ conversationId, conversation, message, text }) {
  const body = String(text || '').trim().slice(0, MESSAGE_MAX);
  if (!body) throw new Error('empty');
  const batch = writeBatch(db);
  batch.update(doc(db, 'conversations', conversationId, 'messages', message.id), {
    text: body,
    editedAt: serverTimestamp(),
  });
  // Keep the chat list preview in sync when the edited message is the latest one.
  if (conversation?.lastMessage?.id === message.id) {
    batch.update(doc(db, 'conversations', conversationId), {
      lastMessage: { ...conversation.lastMessage, text: body.slice(0, 200), edited: true },
    });
  }
  await batch.commit();
}

// ---------- Private chat state: read markers + recent searches ----------
export function useChatState(uid) {
  const [state, setState] = useState({ reads: {}, recentSearches: [] });
  useEffect(() => {
    if (!uid) return undefined;
    return onSnapshot(doc(db, 'chatState', uid), (snap) => {
      const d = snap.exists() ? snap.data(SNAP) : {};
      setState({ reads: d.reads || {}, recentSearches: Array.isArray(d.recentSearches) ? d.recentSearches : [] });
    }, (e) => console.warn('Chat state listener:', e?.code));
  }, [uid]);

  return useMemo(() => {
    const ref = uid ? doc(db, 'chatState', uid) : null;
    const write = (data) => ref && setDoc(ref, { ...data, updatedAt: serverTimestamp() }, { merge: true })
      .catch((e) => console.warn('Chat state write failed:', e?.code));
    const saveRecents = (list) => write({ recentSearches: list.slice(0, RECENT_MAX) });
    return {
      ...state,
      markRead: (conversationId) => write({ reads: { [conversationId]: serverTimestamp() } }),
      addRecentSearch: (person) => saveRecents([person, ...state.recentSearches.filter((p) => p.uid !== person.uid)]),
      removeRecentSearch: (personUid) => saveRecents(state.recentSearches.filter((p) => p.uid !== personUid)),
      clearRecentSearches: () => saveRecents([]),
    };
  }, [uid, state]);
}

// Is this conversation unread for me?
export const isConversationUnread = (conversation, myUid, reads) => {
  const last = conversation?.lastMessage;
  if (!last || last.senderId === myUid) return false;
  return timeOf(conversation.lastMessageAt) > timeOf(reads?.[conversation.id]);
};

// "now", "5m", "3h", "Yesterday", "Mon", "12 Dec"
export const chatListTime = (value, now) => {
  const d = toDate(value);
  if (!d) return '';
  const diff = now - d.getTime();
  if (diff < 60000) return 'now';
  if (diff < 3600000) return `${Math.floor(diff / 60000)}m`;
  const today = new Date(now);
  if (d.toDateString() === today.toDateString()) return d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
  const yest = new Date(now - 86400000);
  if (d.toDateString() === yest.toDateString()) return 'Yesterday';
  if (diff < 6 * 86400000) return d.toLocaleDateString('en-IN', { weekday: 'short' });
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
};

export const messageTime = (value) => toDate(value)?.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }) || '';
