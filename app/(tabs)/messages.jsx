// Messages tab — your conversations, most recent first, updated live.
// Header: your name on the left; search + "new conversation" buttons on the right.
// Search filters your conversations by name or message; "Search everyone" continues in New Message.
// Long-press a chat → Pin / Mute / Mark as unread / Delete (all private to you).
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { useState } from 'react';
import { ActivityIndicator, FlatList, Keyboard, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import ActionMenu from '../../components/ActionMenu';
import Avatar from '../../components/Avatar';
import { Brand, Radius } from '../../constants/brand';
import { roleMeta } from '../../constants/roles';
import { useAuth } from '../../context/Authcontext';
import useNow from '../../hooks/useNow';
import {
  chatListTime, isConversationUnread, otherUidOf, useChatState, useConversations, visibleConversations,
} from '../../lib/chat';
import { appAlert } from '../../lib/dialog';

export default function MessagesScreen() {
  const { user } = useAuth();
  const router = useRouter();
  const now = useNow(60000);
  const uid = user?.uid;
  const { items: allItems, loading } = useConversations(uid);
  const chatState = useChatState(uid);
  const { reads, pinned, muted } = chatState;
  const items = visibleConversations(allItems, chatState);
  const [menuFor, setMenuFor] = useState(null); // the long-pressed chat

  const [searchOpen, setSearchOpen] = useState(false);
  const [term, setTerm] = useState('');
  const query = term.trim().toLowerCase();
  const nameOf = (c) => c.participants?.[otherUidOf(c.id, uid)]?.name || '';
  const shown = query
    ? items.filter((c) => nameOf(c).toLowerCase().includes(query)
        || (c.lastMessage?.text || '').toLowerCase().includes(query))
    : items;

  const closeSearch = () => { setSearchOpen(false); setTerm(''); Keyboard.dismiss(); };
  const searchEveryone = () => {
    const q = term.trim();
    closeSearch();
    router.push(q ? { pathname: '/newMessage', params: { q } } : '/newMessage');
  };

  const openConversation = (c) => {
    const otherUid = otherUidOf(c.id, uid);
    const other = c.participants?.[otherUid] || {};
    router.push({ pathname: '/chat/[id]', params: { id: c.id, uid: otherUid, name: other.name || '', role: other.role || '' } });
  };

  const openMenu = (c) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setMenuFor(c);
  };

  const confirmDelete = (c) => {
    const name = c.participants?.[otherUidOf(c.id, uid)]?.name || 'this person';
    appAlert('Delete chat?', `This deletes the chat and its messages for you only. ${name} will still see them. If they message you again, the chat comes back.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => chatState.deleteChat(c.id) },
    ]);
  };

  const menuActions = (c) => {
    if (!c) return [];
    const unread = isConversationUnread(c, uid, reads);
    const fromOther = c.lastMessage && c.lastMessage.senderId !== uid;
    return [
      { key: 'pin', label: pinned[c.id] ? 'Unpin' : 'Pin', icon: pinned[c.id] ? 'pin' : 'pin-outline', onPress: () => chatState.togglePin(c.id) },
      unread
        ? { key: 'read', label: 'Mark as read', icon: 'mail-open-outline', onPress: () => chatState.markRead(c.id) }
        : fromOther
          ? { key: 'unread', label: 'Mark as unread', icon: 'mail-unread-outline', onPress: () => chatState.markUnread(c.id) }
          : null,
      muted[c.id]
        ? { key: 'mute', label: 'Unmute messages', icon: 'notifications-outline', onPress: () => chatState.toggleMute(c.id) }
        : { key: 'mute', label: 'Mute messages', icon: 'notifications-off-outline', hint: 'Not counted in your unread badge', onPress: () => chatState.toggleMute(c.id) },
      { key: 'delete', label: 'Delete', icon: 'trash-outline', destructive: true, onPress: () => confirmDelete(c) },
    ];
  };

  const renderItem = ({ item }) => {
    const otherUid = otherUidOf(item.id, uid);
    const other = item.participants?.[otherUid] || {};
    const unread = isConversationUnread(item, uid, reads);
    const last = item.lastMessage;
    const mine = last?.senderId === uid;
    const isMuted = !!muted[item.id];
    return (
      <TouchableOpacity
        style={[styles.row, menuFor?.id === item.id && { backgroundColor: Brand.surfaceAlt }]}
        activeOpacity={0.7}
        onPress={() => openConversation(item)}
        onLongPress={() => openMenu(item)}
        delayLongPress={350}
      >
        <Avatar name={other.name} id={otherUid} size={50} />
        <View style={styles.rowBody}>
          <View style={styles.rowTop}>
            <Text style={[styles.name, unread && styles.nameUnread]} numberOfLines={1}>{other.name || 'User'}</Text>
            {isMuted ? <Ionicons name="notifications-off" size={14} color={Brand.placeholder} style={{ marginRight: 6 }} /> : null}
            {pinned[item.id] ? <Ionicons name="pin" size={14} color={Brand.primary} style={{ marginRight: 6 }} /> : null}
            <Text style={[styles.time, unread && { color: Brand.primary, fontWeight: '700' }]}>{chatListTime(item.lastMessageAt, now)}</Text>
          </View>
          <View style={styles.rowTop}>
            <Text style={[styles.preview, unread && styles.previewUnread]} numberOfLines={1}>
              {mine ? 'You: ' : ''}{last?.text || ''}
            </Text>
            {unread ? <View style={[styles.unreadDot, isMuted && { backgroundColor: Brand.placeholder }]} /> : null}
          </View>
          {other.role && other.role !== 'user' ? (
            <Text style={[styles.role, { color: roleMeta(other.role).color }]}>{roleMeta(other.role).label}</Text>
          ) : null}
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <View style={styles.header}>
        <Avatar name={user?.fullName} id={uid} size={40} />
        <View style={{ flex: 1, marginLeft: 12 }}>
          <Text style={styles.headerName} numberOfLines={1}>{user?.fullName || 'Messages'}</Text>
          <Text style={styles.headerSub}>Messages</Text>
        </View>
        <TouchableOpacity
          style={[styles.newBtn, { marginRight: 10 }, searchOpen && { backgroundColor: Brand.primary }]}
          onPress={() => (searchOpen ? closeSearch() : setSearchOpen(true))}
          accessibilityLabel={searchOpen ? 'Close search' : 'Search conversations'}
          hitSlop={6}
        >
          <Ionicons name="search" size={20} color={searchOpen ? Brand.onPrimary : Brand.primary} />
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.newBtn}
          onPress={() => router.push('/newMessage')}
          accessibilityLabel="Start a new conversation"
          hitSlop={6}
        >
          <Ionicons name="create-outline" size={22} color={Brand.primary} />
        </TouchableOpacity>
      </View>

      {searchOpen ? (
        <View style={styles.searchWrap}>
          <View style={styles.searchBox}>
            <Ionicons name="search" size={17} color={Brand.placeholder} />
            <TextInput
              style={styles.searchInput}
              value={term}
              onChangeText={setTerm}
              placeholder="Search chats by name or message"
              placeholderTextColor={Brand.placeholder}
              autoFocus
              autoCorrect={false}
              autoCapitalize="none"
              returnKeyType="search"
            />
            {term ? (
              <TouchableOpacity onPress={() => setTerm('')} hitSlop={10} accessibilityLabel="Clear search">
                <Ionicons name="close-circle" size={18} color={Brand.placeholder} />
              </TouchableOpacity>
            ) : null}
          </View>
        </View>
      ) : null}

      {loading ? (
        <View style={styles.centered}><ActivityIndicator size="large" color={Brand.primary} /></View>
      ) : (
        <FlatList
          data={shown}
          keyboardShouldPersistTaps="handled"
          keyExtractor={(c) => c.id}
          renderItem={renderItem}
          ItemSeparatorComponent={() => <View style={styles.separator} />}
          contentContainerStyle={shown.length === 0 ? { flexGrow: 1 } : { paddingBottom: 20 }}
          ListFooterComponent={query ? (
            <TouchableOpacity style={styles.everyoneRow} onPress={searchEveryone} activeOpacity={0.7}>
              <View style={styles.everyoneIcon}><Ionicons name="people-outline" size={20} color={Brand.primary} /></View>
              <Text style={styles.everyoneText} numberOfLines={1}>Search everyone for “{term.trim()}”</Text>
              <Ionicons name="chevron-forward" size={18} color={Brand.placeholder} />
            </TouchableOpacity>
          ) : null}
          ListEmptyComponent={query ? (
            <View style={styles.noMatch}>
              <Text style={styles.noMatchText}>No chats match “{term.trim()}”</Text>
            </View>
          ) : (
            <View style={styles.centered}>
              <View style={styles.emptyIcon}><Ionicons name="chatbubbles-outline" size={34} color={Brand.primary} /></View>
              <Text style={styles.emptyTitle}>No messages yet</Text>
              <Text style={styles.emptyText}>Start a conversation with anyone on HeckFest.</Text>
              <TouchableOpacity style={styles.emptyBtn} onPress={() => router.push('/newMessage')} activeOpacity={0.85}>
                <Ionicons name="create-outline" size={17} color={Brand.onPrimary} />
                <Text style={styles.emptyBtnText}>New message</Text>
              </TouchableOpacity>
            </View>
          )}
        />
      )}

      <ActionMenu
        visible={!!menuFor}
        title={menuFor ? menuFor.participants?.[otherUidOf(menuFor.id, uid)]?.name || 'User' : ''}
        actions={menuActions(menuFor)}
        onClose={() => setMenuFor(null)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Brand.surface },
  header: {
    flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12,
    borderBottomWidth: 1, borderBottomColor: Brand.border,
  },
  headerName: { fontSize: 18, fontWeight: '800', color: Brand.text, letterSpacing: -0.3 },
  headerSub: { fontSize: 12.5, color: Brand.textSubtle, fontWeight: '600' },
  newBtn: { width: 42, height: 42, borderRadius: 21, backgroundColor: Brand.primarySoft, alignItems: 'center', justifyContent: 'center' },
  searchWrap: { paddingHorizontal: 16, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: Brand.border },
  searchBox: {
    flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: Brand.canvas,
    borderRadius: Radius.pill, paddingHorizontal: 14, height: 42, borderWidth: 1, borderColor: Brand.border,
  },
  searchInput: { flex: 1, fontSize: 14.5, color: Brand.text, paddingVertical: 0 },
  everyoneRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 14, borderTopWidth: 1, borderTopColor: Brand.border },
  everyoneIcon: { width: 40, height: 40, borderRadius: 20, backgroundColor: Brand.primarySoft, alignItems: 'center', justifyContent: 'center', marginRight: 12 },
  everyoneText: { flex: 1, fontSize: 14.5, fontWeight: '700', color: Brand.primary },
  noMatch: { paddingVertical: 28, alignItems: 'center' },
  noMatchText: { fontSize: 14, color: Brand.textMuted },
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12 },
  rowBody: { flex: 1, marginLeft: 12, minWidth: 0 },
  rowTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  name: { flex: 1, fontSize: 15.5, fontWeight: '600', color: Brand.text, marginRight: 8 },
  nameUnread: { fontWeight: '800' },
  time: { fontSize: 12, color: Brand.textSubtle },
  preview: { flex: 1, fontSize: 13.5, color: Brand.textSubtle, marginTop: 3, marginRight: 8 },
  previewUnread: { color: Brand.text, fontWeight: '700' },
  unreadDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: Brand.primary },
  role: { fontSize: 11, fontWeight: '700', marginTop: 2 },
  separator: { height: 1, backgroundColor: Brand.border, marginLeft: 78 },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  emptyIcon: { width: 72, height: 72, borderRadius: 36, backgroundColor: Brand.primarySoft, alignItems: 'center', justifyContent: 'center' },
  emptyTitle: { fontSize: 17, fontWeight: '800', color: Brand.text, marginTop: 14 },
  emptyText: { fontSize: 14, color: Brand.textMuted, marginTop: 6, textAlign: 'center' },
  emptyBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 16, backgroundColor: Brand.primary, paddingHorizontal: 18, paddingVertical: 11, borderRadius: Radius.pill },
  emptyBtnText: { color: Brand.onPrimary, fontWeight: '800', fontSize: 14.5 },
});
