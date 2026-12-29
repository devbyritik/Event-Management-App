// Messages on the website: the chat list on the left, the open conversation on the right.
import { useState } from 'react';
import { Stack } from 'expo-router';
import { useAuth } from '../context/Authcontext';
import useNow from '../hooks/useNow';
import { toDate } from '../constants/rewards';
import { roleMeta } from '../constants/roles';
import { chatListTime, isConversationUnread, messageStatus, messageTime, otherUidOf, seenLabel, useChatState, useConversations, visibleConversations } from '../lib/chat';
import { appAlert } from '../lib/dialog';
import { A, Avatar, Btn, Empty, Icon, Loading, Menu, SITE, Search } from './kit';

function ChatList({ openId }) {
  const { user } = useAuth();
  const uid = user?.uid;
  const now = useNow(60000);
  const { items, loading } = useConversations(uid);
  const state = useChatState(uid);
  const [term, setTerm] = useState('');
  const q = term.trim().toLowerCase();
  const nameOf = (c) => c.participants?.[otherUidOf(c.id, uid)]?.name || 'User';
  const all = visibleConversations(items, state);
  const shown = q ? all.filter((c) => nameOf(c).toLowerCase().includes(q) || (c.lastMessage?.text || '').toLowerCase().includes(q)) : all;
  const remove = (c) => appAlert('Delete chat?', `This deletes the chat and its messages for you only. ${nameOf(c)} will still see them. If they message you again, the chat comes back.`, [
    { text: 'Cancel', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: () => state.deleteChat(c.id) },
  ]);
  return (
    <div className="w-chatlist">
      <Search value={term} onChange={setTerm} placeholder="Search chats" />
      <div className="w-chatscroll">
        {loading ? <Loading /> : shown.map((c) => {
          const other = c.participants?.[otherUidOf(c.id, uid)] || {};
          const unread = isConversationUnread(c, uid, state.reads);
          const fromOther = c.lastMessage && c.lastMessage.senderId !== uid;
          return (
            <A key={c.id} href={`/chat/${c.id}`} className="w-chatrow" aria-current={openId === c.id ? 'page' : undefined}>
              <div className="w-person">
                <Avatar name={other.name} size={44} />
                <div className="w-grow">
                  <div className="w-person" style={{ gap: 6 }}><span className="w-strong w-cut w-grow">{other.name || 'User'}</span>{state.muted[c.id] ? <Icon n="mute" s={14} c="#8A86A0" /> : null}{state.pinned[c.id] ? <Icon n="pinned" s={14} c="#4F46E5" /> : null}<span className="w-sub">{chatListTime(c.lastMessageAt, now)}</span></div>
                  <div className="w-person" style={{ gap: 6 }}><span className={`w-sub w-cut w-grow${unread ? ' w-ink w-strong' : ''}`}>{c.lastMessage?.senderId === uid ? 'You: ' : ''}{c.lastMessage?.text || ''}</span>{unread ? <span aria-label="Unread" style={{ width: 10, height: 10, borderRadius: 5, background: state.muted[c.id] ? '#9A94B8' : '#C93621' }} /> : null}</div>
                </div>
              </div>
              <Menu label={`Options for ${other.name || 'chat'}`} actions={[
                { label: state.pinned[c.id] ? 'Unpin' : 'Pin', onPress: () => state.togglePin(c.id) },
                unread ? { label: 'Mark as read', onPress: () => state.markRead(c.id) } : fromOther ? { label: 'Mark as unread', onPress: () => state.markUnread(c.id) } : null,
                { label: state.muted[c.id] ? 'Unmute messages' : 'Mute messages', onPress: () => state.toggleMute(c.id) },
                { label: 'Delete chat', destructive: true, onPress: () => remove(c) },
              ]} />
            </A>
          );
        })}
        {q ? <A href={`/newMessage?q=${encodeURIComponent(term.trim())}`} className="w-chatrow"><span className="w-link">Search everyone for “{term.trim()}”</span></A> : null}
        {!loading && !shown.length && !q ? <p className="w-sub" style={{ padding: '10px 18px' }}>No messages yet.</p> : null}
      </div>
    </div>
  );
}

function Frame({ openId, title, children }) {
  return (
    <div className="w-scroll" style={{ overflow: 'hidden' }}>
      <Stack.Screen options={{ headerShown: false, title: `${title} · ${SITE}` }} />
      <main className="w-page" style={{ height: '100%', gap: 18, paddingBottom: 24 }}>
        <div className="w-pagehead"><h1>Messages</h1><Btn icon="edit" href="/newMessage">New message</Btn></div>
        <div className="w-chat" data-open={!!openId}><ChatList openId={openId} /><div className="w-chatmain">{children}</div></div>
      </main>
    </div>
  );
}

export function MessagesWeb() {
  return <Frame title="Messages"><div style={{ margin: 'auto' }}><Empty icon="chat" title="Choose a chat" text="Pick a conversation on the left, or start a new one."><Btn icon="edit" href="/newMessage">New message</Btn></Empty></div></Frame>;
}

export function ChatWeb({ id, uid, other, subtitle, conversation, otherUid, messages, loading, hasMore, loadMore, menuActions, now, dayLabel, nameOfSender, replyTo, cancelReply, editing, cancelEdit, text, setText, submit, busy, max }) {
  const onKey = (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); submit(); }
    if (e.key === 'Escape') { if (editing) cancelEdit(); else if (replyTo) cancelReply(); }
  };
  return (
    <Frame openId={id} title={other.name || 'Chat'}>
      <div className="w-chathead">
        <Btn kind="n" icon="back" label="Back to chats" href="/messages" className="w-btn w-btn-n w-iconbtn w-menubtn" />
        <Avatar name={other.name} size={44} />
        <div className="w-grow"><div className="w-strong w-cut">{other.name || 'User'}</div><div className="w-sub w-cut">{subtitle || (other.role && other.role !== 'user' ? roleMeta(other.role).label : other.department || '')}</div></div>
      </div>
      <div className="w-msgs" onScroll={(e) => { const t = e.currentTarget; if (hasMore && t.scrollHeight + t.scrollTop - t.clientHeight < 200) loadMore(); }}>
        {loading ? <Loading /> : !messages.length ? <p className="w-mut" style={{ textAlign: 'center', margin: 'auto' }}>Say hello. Your messages are only visible to the two of you.</p> : messages.map((m, i) => {
          const mine = m.senderId === uid;
          const sent = toDate(m.sentAt);
          const older = messages[i + 1];
          const showDay = sent && sent.toDateString() !== (older ? toDate(older.sentAt)?.toDateString() : null);
          const status = mine ? messageStatus(m, conversation, otherUid) : null;
          const label = { pending: 'Sending', sent: 'Sent', delivered: 'Delivered', read: 'Seen' }[status];
          // The list is drawn bottom-up, so the day label comes after its first message here.
          return [
            <div key={m.id} className={`w-msg${mine ? ' w-out' : ''}`}>
              <div className="w-bubble">
                {m.replyTo ? <div className="w-quote"><b>{nameOfSender(m.replyTo.senderId)}</b>{m.replyTo.text}</div> : null}
                {m.text}
                <small>{[m.editedAt ? 'edited' : '', messageTime(m.sentAt), mine && i === 0 && status === 'read' ? seenLabel(conversation?.readAt?.[otherUid], now) : label].filter(Boolean).join(' · ')}</small>
              </div>
              {m.pending ? null : <Menu label="Message options" actions={menuActions({ ...m, openedAt: now })} />}
            </div>,
            showDay ? <div key={`${m.id}-day`} className="w-day">{dayLabel(sent, now)}</div> : null,
          ];
        })}
      </div>
      {editing || replyTo ? (
        <div className="w-replybar"><Icon n={editing ? 'edit' : 'reply'} s={16} c="#4F46E5" /><div className="w-grow"><div className="w-strong">{editing ? 'Editing message' : `Replying to ${replyTo.senderId === uid ? 'yourself' : other.name || 'User'}`}</div><div className="w-sub w-cut">{(editing || replyTo).text}</div></div><Btn kind="n" small icon="x" label="Cancel" onClick={editing ? cancelEdit : cancelReply} /></div>
      ) : null}
      <div className="w-composer">
        <textarea className="w-input" aria-label="Message" placeholder="Message" value={text} maxLength={max} rows={1} autoFocus onChange={(e) => setText(e.target.value)} onKeyDown={onKey} />
        <Btn icon={editing ? 'check' : 'send'} busy={busy} disabled={!text.trim()} onClick={submit}>{editing ? 'Save' : 'Send'}</Btn>
      </div>
    </Frame>
  );
}
