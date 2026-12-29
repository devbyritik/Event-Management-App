// One conversation. Live messages (newest at the bottom), send, and long-press a message →
// Reply / Copy / Edit (your own, only within 5 minutes of sending) / Delete (for me, or unsend
// your own for both). Edited messages show "edited" to both people.
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { doc, getDoc } from 'firebase/firestore';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator, FlatList, KeyboardAvoidingView, Platform, StyleSheet, Text, TextInput, ToastAndroid,
  TouchableOpacity, View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import ActionMenu from '../../components/ActionMenu';
import Avatar from '../../components/Avatar';
import { Brand, Radius } from '../../constants/brand';
import { toDate } from '../../constants/rewards';
import { roleMeta } from '../../constants/roles';
import { useAuth } from '../../context/Authcontext';
import { db } from '../../firebaseConfig';
import useNow from '../../hooks/useNow';
import {
  EDIT_WINDOW_MS, MESSAGE_MAX, canEditMessage, editMessage, isConversationUnread, markConversationSeen,
  messageStatus, messageTime, needsSeenReceipt, otherUidOf, seenLabel, sendMessage, unsendMessage, useChatState,
  useConversation, useMessages, visibleMessages,
} from '../../lib/chat';
import { appAlert } from '../../lib/dialog';

const PAGE = 40;
const clock = () => Date.now();

const dayLabel = (d, now) => {
  const today = new Date(now);
  if (d.toDateString() === today.toDateString()) return 'Today';
  if (d.toDateString() === new Date(now - 86400000).toDateString()) return 'Yesterday';
  return d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: d.getFullYear() === today.getFullYear() ? undefined : 'numeric' });
};

export default function ChatScreen() {
  const params = useLocalSearchParams();
  const conversationId = String(params.id || '');
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const uid = user?.uid;
  const now = useNow(15000);
  const otherUid = String(params.uid || '') || otherUidOf(conversationId, uid);

  const [count, setCount] = useState(PAGE);
  const { conversation } = useConversation(conversationId);
  const { messages: allMessages, loading, hasMore } = useMessages(conversationId, count);
  const chatState = useChatState(uid);
  const { reads, markRead } = chatState;
  // Hide messages from before "Delete chat" and ones I deleted for me.
  const messages = visibleMessages(allMessages, conversationId, chatState);

  // The other person's profile (name / role / organisation) for the header.
  const [other, setOther] = useState({ uid: otherUid, name: String(params.name || ''), role: String(params.role || 'user') });
  useEffect(() => {
    if (!otherUid) return;
    getDoc(doc(db, 'users', otherUid)).then((snap) => {
      if (snap.exists()) {
        const d = snap.data();
        setOther({ uid: otherUid, name: d.fullName || 'User', role: d.role || 'user', orgName: d.orgName || '', department: d.department || '' });
      }
    }).catch(() => {});
  }, [otherUid]);

  const [text, setText] = useState('');
  const [editing, setEditing] = useState(null); // the message being edited
  const [replyTo, setReplyTo] = useState(null); // the message being replied to
  const [menuFor, setMenuFor] = useState(null); // the long-pressed message
  const [busy, setBusy] = useState(false);

  // Opening the chat / new incoming messages while it is open → mark as read.
  const unread = conversation ? isConversationUnread(conversation, uid, reads) : false;
  useEffect(() => {
    if (unread) markRead(conversationId);
  }, [unread, conversationId, markRead]);

  // …and tell the sender I've seen it ("Seen …" under their message).
  const seenPending = conversation ? needsSeenReceipt(conversation, uid) : false;
  const seenFor = conversation?.lastMessage?.id;
  useEffect(() => {
    if (seenPending && uid) markConversationSeen(conversationId, uid);
  }, [seenPending, seenFor, conversationId, uid]);

  const startEdit = (m) => {
    if (!canEditMessage(m, uid, clock())) {
      appAlert('Can\'t edit this message', `Messages can only be edited within ${EDIT_WINDOW_MS / 60000} minutes of sending.`, [{ text: 'OK' }], { type: 'info' });
      return;
    }
    setReplyTo(null);
    setEditing(m);
    setText(m.text);
  };

  const cancelEdit = () => { setEditing(null); setText(''); };

  const nameOfSender = (senderId) => (senderId === uid ? 'You' : other.name || 'User');

  const openMenu = (m) => {
    if (m.pending) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setMenuFor({ ...m, openedAt: clock() }); // Edit is offered if still within 5 minutes now
  };

  const copyMessage = async (m) => {
    try {
      await Clipboard.setStringAsync(m.text || '');
      if (Platform.OS === 'android') ToastAndroid.show('Message copied', ToastAndroid.SHORT);
    } catch {
      appAlert('Could not copy', 'Please try again.', [{ text: 'OK' }], { type: 'error' });
    }
  };

  const deleteForMe = (m) => {
    if (replyTo?.id === m.id) setReplyTo(null);
    chatState.hideMessage(conversationId, m.id);
  };

  const unsend = async (m) => {
    if (editing?.id === m.id) cancelEdit();
    if (replyTo?.id === m.id) setReplyTo(null);
    try {
      await unsendMessage({ conversationId, conversation, message: m });
    } catch (e) {
      appAlert('Could not unsend', e?.code === 'permission-denied'
        ? 'Make sure the latest Firestore rules are published.'
        : 'Please check your connection and try again.', [{ text: 'OK' }], { type: 'error' });
    }
  };

  const confirmDelete = (m) => {
    if (m.senderId === uid) {
      appAlert('Delete message?', 'Unsend removes it for both of you. Delete for me hides it only on your side.', [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete for me', onPress: () => deleteForMe(m) },
        { text: 'Unsend', style: 'destructive', onPress: () => unsend(m) },
      ]);
    } else {
      appAlert('Delete message?', `It will be deleted for you only. ${other.name || 'They'} will still see it.`, [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete for me', style: 'destructive', onPress: () => deleteForMe(m) },
      ]);
    }
  };

  // Edit appears only for my own message, only within 5 minutes of sending.
  const menuActions = (m) => (m ? [
    { key: 'reply', label: 'Reply', icon: 'arrow-undo-outline', onPress: () => { cancelEdit(); setReplyTo(m); } },
    { key: 'copy', label: 'Copy', icon: 'copy-outline', onPress: () => copyMessage(m) },
    canEditMessage(m, uid, m.openedAt)
      ? { key: 'edit', label: 'Edit', icon: 'create-outline', onPress: () => startEdit(m) }
      : null,
    { key: 'delete', label: m.senderId === uid ? 'Delete / Unsend' : 'Delete', icon: 'trash-outline', destructive: true, onPress: () => confirmDelete(m) },
  ] : []);

  const submit = async () => {
    const body = text.trim();
    if (!body || busy || !uid || !otherUid) return;
    setBusy(true);
    try {
      if (editing) {
        if (body !== editing.text) {
          await editMessage({ conversationId, conversation, message: editing, text: body });
        }
        cancelEdit();
      } else {
        const quoted = replyTo;
        setText('');
        setReplyTo(null);
        try {
          await sendMessage({ conversationId, me: user, other, text: body, replyTo: quoted });
        } catch (e) {
          setReplyTo(quoted);
          throw e;
        }
      }
    } catch (e) {
      if (editing) {
        appAlert('Could not edit', e?.code === 'permission-denied'
          ? `The ${EDIT_WINDOW_MS / 60000}-minute edit window has passed.`
          : 'Please check your connection and try again.', [{ text: 'OK' }], { type: 'error' });
        cancelEdit();
      } else {
        setText(body); // give the text back so nothing is lost
        appAlert('Message not sent', e?.code === 'permission-denied'
          ? 'You can\'t send messages in this conversation. Make sure the latest Firestore rules are published.'
          : 'Please check your connection and try again.', [{ text: 'OK' }], { type: 'error' });
      }
    } finally {
      setBusy(false);
    }
  };

  const renderItem = ({ item, index }) => {
    const mine = item.senderId === uid;
    const sent = toDate(item.sentAt);
    const older = messages[index + 1]; // list is inverted: next item is the older one
    const olderDay = older ? toDate(older.sentAt)?.toDateString() : null;
    const showDay = sent && sent.toDateString() !== olderDay;
    const status = mine ? messageStatus(item, conversation, otherUid) : null;
    // "Seen …" only under my latest message, when it is the last one in the chat.
    const showSeen = mine && index === 0 && status === 'read';
    return (
      <View>
        {showDay ? <Text style={styles.day}>{dayLabel(sent, now)}</Text> : null}
        <View style={[styles.bubbleRow, mine ? styles.rowMine : styles.rowTheirs]}>
          <TouchableOpacity
            activeOpacity={0.85}
            onLongPress={() => openMenu(item)}
            delayLongPress={300}
            style={[
              styles.bubble, mine ? styles.bubbleMine : styles.bubbleTheirs,
              (editing?.id === item.id || menuFor?.id === item.id) && styles.bubbleEditing,
            ]}
          >
            {item.replyTo ? (
              <View style={[styles.quote, mine ? styles.quoteMine : styles.quoteTheirs]}>
                <Text style={[styles.quoteName, mine && { color: '#fff' }]} numberOfLines={1}>
                  {nameOfSender(item.replyTo.senderId)}
                </Text>
                <Text style={[styles.quoteText, mine && { color: 'rgba(255,255,255,0.85)' }]} numberOfLines={2}>
                  {item.replyTo.text}
                </Text>
              </View>
            ) : null}
            <Text style={[styles.msgText, mine && { color: '#fff' }]}>{item.text}</Text>
            <View style={styles.metaRow}>
              {item.editedAt ? <Text style={[styles.meta, mine && styles.metaMine]}>edited · </Text> : null}
              <Text style={[styles.meta, mine && styles.metaMine]}>{messageTime(item.sentAt)}</Text>
              {mine ? (
                <Ionicons
                  name={status === 'pending' ? 'time-outline' : status === 'sent' ? 'checkmark' : 'checkmark-done'}
                  size={status === 'sent' || status === 'pending' ? 12 : 14}
                  color={status === 'read' ? '#7DF9FF' : 'rgba(255,255,255,0.8)'}
                  style={{ marginLeft: 3 }}
                  accessibilityLabel={status === 'read' ? 'Seen' : status === 'delivered' ? 'Delivered' : status === 'sent' ? 'Sent' : 'Sending'}
                />
              ) : null}
            </View>
          </TouchableOpacity>
        </View>
        {showSeen ? <Text style={styles.seen}>{seenLabel(conversation?.readAt?.[otherUid], now)}</Text> : null}
      </View>
    );
  };

  const subtitle = [other.role && other.role !== 'user' ? roleMeta(other.role).label : null, other.orgName || null].filter(Boolean).join(' · ');

  // Website: same data and actions, drawn for wide screens (see web/).
  if (Platform.OS === 'web') {
    const { ChatWeb } = require('../../web/Messages');
    return (
      <ChatWeb
        id={conversationId} uid={uid} other={other} otherUid={otherUid} subtitle={subtitle} conversation={conversation}
        messages={messages} loading={loading} hasMore={hasMore} loadMore={() => setCount((c) => c + PAGE)}
        menuActions={menuActions} now={now} dayLabel={dayLabel} nameOfSender={nameOfSender}
        replyTo={editing ? null : replyTo} cancelReply={() => setReplyTo(null)} editing={editing} cancelEdit={cancelEdit}
        text={text} setText={setText} submit={submit} busy={busy} max={MESSAGE_MAX}
      />
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={['bottom', 'left', 'right']}>
      {/* Pastel canvas (same as Home): lavender → pink → soft blue, peach glow top-right. */}
      <LinearGradient colors={['#ECE6FF', '#F6E8F3', '#F1E8FA', '#E3ECFF']} locations={[0, 0.35, 0.65, 1]} style={StyleSheet.absoluteFill} pointerEvents="none" />
      <LinearGradient colors={['rgba(255,212,192,0.8)', 'rgba(255,212,192,0)']} start={{ x: 1, y: 0 }} end={{ x: 0.35, y: 0.3 }} style={StyleSheet.absoluteFill} pointerEvents="none" />
      <View style={[styles.header, { paddingTop: insets.top + 10 }]}>
        <TouchableOpacity onPress={() => router.back()} hitSlop={10} style={styles.back} accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={22} color={Brand.primary} />
        </TouchableOpacity>
        <Avatar name={other.name} id={other.uid} size={42} />
        <View style={{ flex: 1, marginLeft: 10 }}>
          <Text style={styles.headerName} numberOfLines={1}>{other.name || 'User'}</Text>
          {subtitle ? <Text style={styles.headerSub} numberOfLines={1}>{subtitle}</Text> : null}
        </View>
      </View>

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        {loading ? (
          <View style={styles.centered}><ActivityIndicator color={Brand.primary} /></View>
        ) : (
          <FlatList
            data={messages}
            keyExtractor={(m) => m.id}
            renderItem={renderItem}
            inverted={messages.length > 0}
            contentContainerStyle={messages.length ? styles.list : styles.emptyWrap}
            onEndReached={() => hasMore && setCount((c) => c + PAGE)}
            onEndReachedThreshold={0.3}
            keyboardShouldPersistTaps="handled"
            ListEmptyComponent={
              <View style={styles.centered}>
                <Avatar name={other.name} id={other.uid} size={72} />
                <Text style={styles.emptyName}>{other.name || 'User'}</Text>
                {subtitle ? <Text style={styles.emptySub}>{subtitle}</Text> : null}
                <Text style={styles.emptyHint}>Say hello 👋 — your messages are only visible to the two of you.</Text>
              </View>
            }
          />
        )}

        {replyTo && !editing ? (
          <View style={styles.editBar}>
            <Ionicons name="arrow-undo" size={16} color={Brand.primary} />
            <View style={{ flex: 1, marginLeft: 8 }}>
              <Text style={styles.editTitle}>Replying to {replyTo.senderId === uid ? 'yourself' : other.name || 'User'}</Text>
              <Text style={styles.editText} numberOfLines={1}>{replyTo.text}</Text>
            </View>
            <TouchableOpacity onPress={() => setReplyTo(null)} hitSlop={10} accessibilityLabel="Cancel reply">
              <Ionicons name="close" size={20} color={Brand.textSubtle} />
            </TouchableOpacity>
          </View>
        ) : null}

        {editing ? (
          <View style={styles.editBar}>
            <Ionicons name="create-outline" size={16} color={Brand.primary} />
            <View style={{ flex: 1, marginLeft: 8 }}>
              <Text style={styles.editTitle}>Editing message</Text>
              <Text style={styles.editText} numberOfLines={1}>{editing.text}</Text>
            </View>
            <TouchableOpacity onPress={cancelEdit} hitSlop={10} accessibilityLabel="Cancel editing">
              <Ionicons name="close" size={20} color={Brand.textSubtle} />
            </TouchableOpacity>
          </View>
        ) : null}

        <View style={styles.composer}>
          <TextInput
            style={styles.input}
            value={text}
            onChangeText={setText}
            placeholder="Message"
            placeholderTextColor={Brand.placeholder}
            selectionColor={Brand.primary}
            multiline
            maxLength={MESSAGE_MAX}
          />
          <TouchableOpacity
            style={[styles.send, (!text.trim() || busy) && { opacity: 0.45 }]}
            onPress={submit}
            disabled={!text.trim() || busy}
            accessibilityLabel={editing ? 'Save edit' : 'Send message'}
          >
            {busy ? <ActivityIndicator size="small" color="#fff" /> : <Ionicons name={editing ? 'checkmark' : 'send'} size={18} color="#fff" />}
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>

      <ActionMenu
        visible={!!menuFor}
        title={menuFor ? nameOfSender(menuFor.senderId) : ''}
        subtitle={menuFor ? messageTime(menuFor.sentAt) : ''}
        preview={menuFor?.text}
        actions={menuActions(menuFor)}
        onClose={() => setMenuFor(null)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F3EEFC' },
  // Light header on the pastel background
  header: {
    flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingBottom: 12,
    borderBottomWidth: 1, borderBottomColor: 'rgba(124,108,230,0.12)',
  },
  back: {
    width: 40, height: 40, borderRadius: 20, marginRight: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF',
    shadowColor: '#5B3FD9', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.1, shadowRadius: 8, elevation: 2,
  },
  headerName: { fontSize: 17, fontWeight: '800', color: '#1F1A3D' },
  headerSub: { fontSize: 12, color: '#6B6785', marginTop: 1 },
  list: { paddingHorizontal: 12, paddingVertical: 10 },
  emptyWrap: { flexGrow: 1 },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  emptyName: { fontSize: 18, fontWeight: '800', color: '#1F1A3D', marginTop: 12 },
  emptySub: { fontSize: 13, color: Brand.textSubtle, marginTop: 2 },
  emptyHint: { fontSize: 13.5, color: Brand.textMuted, marginTop: 12, textAlign: 'center' },
  day: {
    alignSelf: 'center', fontSize: 11.5, fontWeight: '700', color: '#5B3FD9', backgroundColor: 'rgba(124,108,230,0.12)',
    paddingHorizontal: 12, paddingVertical: 4, borderRadius: Radius.pill, marginVertical: 10, overflow: 'hidden',
  },
  bubbleRow: { flexDirection: 'row', marginVertical: 2 },
  rowMine: { justifyContent: 'flex-end' },
  rowTheirs: { justifyContent: 'flex-start' },
  bubble: { maxWidth: '80%', paddingHorizontal: 13, paddingTop: 8, paddingBottom: 6, borderRadius: 20 },
  bubbleMine: {
    backgroundColor: '#6A4BEF', borderBottomRightRadius: 6,
    shadowColor: '#5B3FD9', shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.2, shadowRadius: 6, elevation: 2,
  },
  bubbleTheirs: {
    backgroundColor: '#FFFFFF', borderBottomLeftRadius: 6, borderWidth: 1, borderColor: '#ECE8F6',
    shadowColor: '#1E1B4B', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.05, shadowRadius: 4, elevation: 1,
  },
  bubbleEditing: { opacity: 0.6 },
  quote: { borderLeftWidth: 3, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 5, marginBottom: 6 },
  quoteMine: { borderLeftColor: 'rgba(255,255,255,0.8)', backgroundColor: 'rgba(255,255,255,0.16)' },
  quoteTheirs: { borderLeftColor: Brand.primary, backgroundColor: '#EFEBFF' },
  quoteName: { fontSize: 12, fontWeight: '800', color: Brand.primary },
  quoteText: { fontSize: 13, color: Brand.textMuted, marginTop: 1 },
  msgText: { fontSize: 15, color: '#1F1A3D', lineHeight: 20 },
  metaRow: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-end', marginTop: 3 },
  meta: { fontSize: 10.5, color: Brand.textSubtle },
  metaMine: { color: 'rgba(255,255,255,0.8)' },
  seen: { alignSelf: 'flex-end', fontSize: 11, fontWeight: '600', color: Brand.textSubtle, marginTop: 2, marginRight: 4 },
  editBar: {
    flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 8, marginHorizontal: 10, marginBottom: 4,
    backgroundColor: '#FFFFFF', borderRadius: 16, borderLeftWidth: 3, borderLeftColor: Brand.primary,
  },
  editTitle: { fontSize: 12, fontWeight: '800', color: Brand.primary },
  editText: { fontSize: 13, color: Brand.textMuted },
  // Composer floats on the pastel background.
  composer: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, paddingHorizontal: 10, paddingTop: 6, paddingBottom: 10 },
  input: {
    flex: 1, minHeight: 44, maxHeight: 120, paddingHorizontal: 16, paddingTop: 11, paddingBottom: 11,
    borderRadius: 22, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E4DEFA', fontSize: 15, color: Brand.text,
  },
  send: {
    width: 44, height: 44, borderRadius: 22, backgroundColor: '#6A4BEF', alignItems: 'center', justifyContent: 'center',
    shadowColor: '#5B3FD9', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.3, shadowRadius: 8, elevation: 4,
  },
});
