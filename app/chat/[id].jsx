// One conversation. Live messages (newest at the bottom), send, and edit your own message
// within 5 minutes of sending (long-press it). Edited messages show "edited" to both people.
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { doc, getDoc } from 'firebase/firestore';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator, FlatList, KeyboardAvoidingView, Platform, StyleSheet, Text, TextInput, TouchableOpacity, View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Avatar from '../../components/Avatar';
import { Brand, Radius } from '../../constants/brand';
import { toDate } from '../../constants/rewards';
import { roleMeta } from '../../constants/roles';
import { useAuth } from '../../context/Authcontext';
import { db } from '../../firebaseConfig';
import useNow from '../../hooks/useNow';
import {
  EDIT_WINDOW_MS, MESSAGE_MAX, canEditMessage, editMessage, isConversationUnread, messageTime, otherUidOf,
  sendMessage, useChatState, useConversation, useMessages,
} from '../../lib/chat';
import { appAlert } from '../../lib/dialog';

const PAGE = 40;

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
  const { user } = useAuth();
  const uid = user?.uid;
  const now = useNow(15000);
  const otherUid = String(params.uid || '') || otherUidOf(conversationId, uid);

  const [count, setCount] = useState(PAGE);
  const { conversation } = useConversation(conversationId);
  const { messages, loading, hasMore } = useMessages(conversationId, count);
  const { reads, markRead } = useChatState(uid);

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
  const [busy, setBusy] = useState(false);

  // Opening the chat / new incoming messages while it is open → mark as read.
  const unread = conversation ? isConversationUnread(conversation, uid, reads) : false;
  useEffect(() => {
    if (unread) markRead(conversationId);
  }, [unread, conversationId, markRead]);

  const startEdit = (m) => {
    if (m.senderId !== uid) return;
    if (!canEditMessage(m, uid, now)) {
      appAlert('Can\'t edit this message', `Messages can only be edited within ${EDIT_WINDOW_MS / 60000} minutes of sending.`, [{ text: 'OK' }], { type: 'info' });
      return;
    }
    appAlert('Your message', 'You can edit this message for a few more minutes.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Edit', onPress: () => { setEditing(m); setText(m.text); } },
    ], { type: 'info' });
  };

  const cancelEdit = () => { setEditing(null); setText(''); };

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
        setText('');
        await sendMessage({ conversationId, me: user, other, text: body });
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
    return (
      <View>
        {showDay ? <Text style={styles.day}>{dayLabel(sent, now)}</Text> : null}
        <View style={[styles.bubbleRow, mine ? styles.rowMine : styles.rowTheirs]}>
          <TouchableOpacity
            activeOpacity={0.85}
            onLongPress={() => startEdit(item)}
            delayLongPress={300}
            disabled={!mine}
            style={[styles.bubble, mine ? styles.bubbleMine : styles.bubbleTheirs, editing?.id === item.id && styles.bubbleEditing]}
          >
            <Text style={[styles.msgText, mine && { color: '#fff' }]}>{item.text}</Text>
            <View style={styles.metaRow}>
              {item.editedAt ? <Text style={[styles.meta, mine && styles.metaMine]}>edited · </Text> : null}
              <Text style={[styles.meta, mine && styles.metaMine]}>{messageTime(item.sentAt)}</Text>
              {mine ? (
                <Ionicons
                  name={item.pending ? 'time-outline' : 'checkmark'}
                  size={12}
                  color="rgba(255,255,255,0.8)"
                  style={{ marginLeft: 3 }}
                />
              ) : null}
            </View>
          </TouchableOpacity>
        </View>
      </View>
    );
  };

  const subtitle = [other.role && other.role !== 'user' ? roleMeta(other.role).label : null, other.orgName || null].filter(Boolean).join(' · ');

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom', 'left', 'right']}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} hitSlop={10} style={styles.back} accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color={Brand.text} />
        </TouchableOpacity>
        <Avatar name={other.name} id={other.uid} size={38} />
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
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Brand.canvas },
  header: {
    flexDirection: 'row', alignItems: 'center', paddingHorizontal: 10, paddingVertical: 10,
    backgroundColor: Brand.surface, borderBottomWidth: 1, borderBottomColor: Brand.border,
  },
  back: { marginRight: 4 },
  headerName: { fontSize: 16.5, fontWeight: '800', color: Brand.text },
  headerSub: { fontSize: 12, color: Brand.textSubtle, marginTop: 1 },
  list: { paddingHorizontal: 12, paddingVertical: 10 },
  emptyWrap: { flexGrow: 1 },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  emptyName: { fontSize: 18, fontWeight: '800', color: Brand.text, marginTop: 12 },
  emptySub: { fontSize: 13, color: Brand.textSubtle, marginTop: 2 },
  emptyHint: { fontSize: 13.5, color: Brand.textMuted, marginTop: 12, textAlign: 'center' },
  day: {
    alignSelf: 'center', fontSize: 11.5, fontWeight: '700', color: Brand.textSubtle, backgroundColor: Brand.surfaceAlt,
    paddingHorizontal: 10, paddingVertical: 3, borderRadius: Radius.pill, marginVertical: 10, overflow: 'hidden',
  },
  bubbleRow: { flexDirection: 'row', marginVertical: 2 },
  rowMine: { justifyContent: 'flex-end' },
  rowTheirs: { justifyContent: 'flex-start' },
  bubble: { maxWidth: '80%', paddingHorizontal: 12, paddingTop: 8, paddingBottom: 6, borderRadius: 18 },
  bubbleMine: { backgroundColor: Brand.primary, borderBottomRightRadius: 6 },
  bubbleTheirs: { backgroundColor: Brand.surface, borderBottomLeftRadius: 6, borderWidth: 1, borderColor: Brand.border },
  bubbleEditing: { opacity: 0.6 },
  msgText: { fontSize: 15, color: Brand.text, lineHeight: 20 },
  metaRow: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-end', marginTop: 3 },
  meta: { fontSize: 10.5, color: Brand.textSubtle },
  metaMine: { color: 'rgba(255,255,255,0.8)' },
  editBar: {
    flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 8,
    backgroundColor: Brand.primarySoft, borderTopWidth: 1, borderTopColor: Brand.primaryBorder,
  },
  editTitle: { fontSize: 12, fontWeight: '800', color: Brand.primary },
  editText: { fontSize: 13, color: Brand.textMuted },
  composer: {
    flexDirection: 'row', alignItems: 'flex-end', gap: 8, paddingHorizontal: 10, paddingVertical: 8,
    backgroundColor: Brand.surface, borderTopWidth: 1, borderTopColor: Brand.border,
  },
  input: {
    flex: 1, minHeight: 42, maxHeight: 120, paddingHorizontal: 14, paddingTop: 10, paddingBottom: 10,
    borderRadius: 21, backgroundColor: Brand.surfaceAlt, fontSize: 15, color: Brand.text,
  },
  send: { width: 42, height: 42, borderRadius: 21, backgroundColor: Brand.primary, alignItems: 'center', justifyContent: 'center' },
});
