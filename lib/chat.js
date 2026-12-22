// lib/chat.js — one-to-one messages between any two people who have an account.
//
// Firestore:
//   conversations/{dm_<uidA>_<uidB>}      (uids sorted → one conversation per pair, never duplicated)
//     type: 'direct', participantIds: [uidA, uidB],
//     participants: { uid: { name, role } }       ← names for the list
//     lastMessage: { id, text, senderId, sentAt, edited }, lastMessageAt
//     deliveredAt: { uid: time } ← when that person's app last received the conversation (✓✓)
//     readAt:      { uid: time } ← when that person last opened it ("Seen 2m ago")
//   conversations/{id}/messages/{messageId}
//     senderId, senderName, text, sentAt, (editedAt), (replyTo: { id, text, senderId, senderName })
//   chatState/{uid}                         (private)
//     reads: { conversationId: time I last read it }   ← unread badges
//     recentSearches: [ person, … ]  (newest first, max 10)
//     pinned:  { conversationId: time pinned }          ← pinned chats on top
//     muted:   { conversationId: true }                 ← not counted in the Messages badge
//     cleared: { conversationId: time I deleted it }    ← "Delete chat" (for me only): the chat and
//                                                          its older messages are hidden until a new message
//     hidden:  { conversationId: [messageId, …] }       ← "Delete for me" on single messages
//
// Rules (firestore.rules): only the two people in a conversation can read or write it;
// a message can be edited only by its sender, only within 5 minutes of sending.
// The conversation document is created together with its first message.
import {
  arrayUnion, collection, deleteField, doc, limit, onSnapshot, orderBy, query, serverTimestamp, setDoc, updateDoc,
  where, writeBatch,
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

// ---------- Delivery / read receipts ----------
// Each person writes only their own entry (see firestore.rules).
const deliveredSent = new Map(); // conversationId → lastMessage.id already marked delivered

const markDelivered = (conversationId, uid) => updateDoc(doc(db, 'conversations', conversationId), {
  [`deliveredAt.${uid}`]: serverTimestamp(),
}).catch((e) => console.warn('Delivery receipt failed:', e?.code));

export const markConversationSeen = (conversationId, uid) => updateDoc(doc(db, 'conversations', conversationId), {
  [`deliveredAt.${uid}`]: serverTimestamp(),
  [`readAt.${uid}`]: serverTimestamp(),
}).catch((e) => console.warn('Read receipt failed:', e?.code));

// Is the latest message from the other person not yet marked as received by me?
const needsDelivery = (c, uid) => {
  const last = c?.lastMessage;
  return !!last?.id && last.senderId !== uid && timeOf(c.lastMessageAt) > timeOf(c.deliveredAt?.[uid]);
};

// Has the other person not yet seen the latest message (sent to me)?
export const needsSeenReceipt = (c, uid) => {
  const last = c?.lastMessage;
  return !!last?.id && last.senderId !== uid && timeOf(c.lastMessageAt) > timeOf(c.readAt?.[uid]);
};

// My message → 'pending' (clock), 'sent' (✓), 'delivered' (✓✓) or 'read' (✓✓ + Seen).
export const messageStatus = (message, conversation, otherUid) => {
  if (!message || message.pending) return 'pending';
  const sent = timeOf(message.sentAt);
  if (otherUid && timeOf(conversation?.readAt?.[otherUid]) >= sent) return 'read';
  if (otherUid && timeOf(conversation?.deliveredAt?.[otherUid]) >= sent) return 'delivered';
  return 'sent';
};

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'} ago`;

// "Seen now", "Seen 1m ago", "Seen 2 hours ago", "Seen yesterday", "Seen Monday",
// "Seen 1 week ago", "Seen 3 weeks ago", "Seen 1 month ago", "Seen 2 years ago"
export const seenLabel = (value, now) => {
  const d = toDate(value);
  if (!d) return '';
  const diff = Math.max(0, now - d.getTime());
  if (diff < 60000) return 'Seen now';
  if (diff < 3600000) return `Seen ${Math.floor(diff / 60000)}m ago`;
  const today = new Date(now);
  if (d.toDateString() === today.toDateString()) return `Seen ${plural(Math.floor(diff / 3600000), 'hour')}`;
  if (d.toDateString() === new Date(now - 86400000).toDateString()) return 'Seen yesterday';
  const days = Math.floor(diff / 86400000);
  if (days < 7) return `Seen ${d.toLocaleDateString('en-IN', { weekday: 'long' })}`;
  if (days < 30) return `Seen ${plural(Math.floor(days / 7), 'week')}`;
  if (days < 365) return `Seen ${plural(Math.max(1, Math.floor(days / 30)), 'month')}`;
  return `Seen ${plural(Math.floor(days / 365), 'year')}`;
};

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
      // New messages reached my app → tell the sender they were delivered (✓✓).
      items.forEach((c) => {
        if (needsDelivery(c, uid) && deliveredSent.get(c.id) !== c.lastMessage.id) {
          deliveredSent.set(c.id, c.lastMessage.id);
          markDelivered(c.id, uid);
        }
      });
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
// replyTo (optional): the message being replied to.
export async function sendMessage({ conversationId, me, other, text, replyTo }) {
  const body = String(text || '').trim();
  if (!body) return;
  const batch = writeBatch(db);
  const msgRef = doc(collection(db, 'conversations', conversationId, 'messages'));
  batch.set(msgRef, {
    senderId: me.uid,
    senderName: me.fullName || '',
    text: body.slice(0, MESSAGE_MAX),
    sentAt: serverTimestamp(),
    ...(replyTo?.id ? {
      replyTo: {
        id: replyTo.id,
        text: String(replyTo.text || '').slice(0, 200),
        senderId: replyTo.senderId || '',
        senderName: replyTo.senderName || '',
      },
    } : {}),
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

// ---------- Unsend (own message, for both people) ----------
export async function unsendMessage({ conversationId, conversation, message }) {
  const batch = writeBatch(db);
  batch.delete(doc(db, 'conversations', conversationId, 'messages', message.id));
  // The chat list preview shows that the latest message was unsent.
  if (conversation?.lastMessage?.id === message.id) {
    batch.update(doc(db, 'conversations', conversationId), {
      lastMessage: { ...conversation.lastMessage, text: 'Unsent a message', unsent: true, edited: false },
    });
  }
  await batch.commit();
}

// ---------- Private chat state: read markers, recent searches, pin / mute / delete ----------
export function useChatState(uid) {
  const [state, setState] = useState({ reads: {}, recentSearches: [], pinned: {}, muted: {}, cleared: {}, hidden: {} });
  useEffect(() => {
    if (!uid) return undefined;
    return onSnapshot(doc(db, 'chatState', uid), (snap) => {
      const d = snap.exists() ? snap.data(SNAP) : {};
      setState({
        reads: d.reads || {},
        recentSearches: Array.isArray(d.recentSearches) ? d.recentSearches : [],
        pinned: d.pinned || {},
        muted: d.muted || {},
        cleared: d.cleared || {},
        hidden: d.hidden || {},
      });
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
      markUnread: (conversationId) => write({ reads: { [conversationId]: deleteField() } }),
      togglePin: (conversationId) => write({
        pinned: { [conversationId]: state.pinned[conversationId] ? deleteField() : serverTimestamp() },
      }),
      toggleMute: (conversationId) => write({
        muted: { [conversationId]: state.muted[conversationId] ? deleteField() : true },
      }),
      // Delete chat (for me only): hide it and its messages until someone sends a new one.
      deleteChat: (conversationId) => write({
        cleared: { [conversationId]: serverTimestamp() },
        reads: { [conversationId]: serverTimestamp() },
        pinned: { [conversationId]: deleteField() },
        hidden: { [conversationId]: deleteField() },
      }),
      // Delete one message for me only.
      hideMessage: (conversationId, messageId) => write({ hidden: { [conversationId]: arrayUnion(messageId) } }),
      addRecentSearch: (person) => saveRecents([person, ...state.recentSearches.filter((p) => p.uid !== person.uid)]),
      removeRecentSearch: (personUid) => saveRecents(state.recentSearches.filter((p) => p.uid !== personUid)),
      clearRecentSearches: () => saveRecents([]),
    };
  }, [uid, state]);
}

// Chats I haven't deleted (or that got a new message after I deleted them); pinned first.
export const visibleConversations = (items, chatState) => {
  const { cleared = {}, pinned = {} } = chatState || {};
  return items
    .filter((c) => !cleared[c.id] || timeOf(c.lastMessageAt) > timeOf(cleared[c.id]))
    .sort((a, b) => {
      const pa = pinned[a.id] ? timeOf(pinned[a.id]) || Date.now() : 0;
      const pb = pinned[b.id] ? timeOf(pinned[b.id]) || Date.now() : 0;
      if (!!pa !== !!pb) return pa ? -1 : 1;
      if (pa && pb && pa !== pb) return pb - pa;
      return timeOf(b.lastMessageAt) - timeOf(a.lastMessageAt);
    });
};

// Messages I can see in a chat: newer than "Delete chat" and not deleted for me.
export const visibleMessages = (messages, conversationId, chatState) => {
  const after = timeOf(chatState?.cleared?.[conversationId]);
  const hidden = new Set(chatState?.hidden?.[conversationId] || []);
  return messages.filter((m) => !hidden.has(m.id) && (!after || m.pending || timeOf(m.sentAt) > after));
};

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
