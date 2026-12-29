// New message — find anyone with a HeckFest account and open a conversation.
// Search is debounced: Firestore is queried only once the user stops typing (350 ms).
// With an empty box it shows recent searches (synced to the account) and recent chats.
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Keyboard, Platform, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import Avatar from '../components/Avatar';
import { Brand } from '../constants/brand';
import { roleMeta } from '../constants/roles';
import { useAuth } from '../context/Authcontext';
import { directConversationId, otherUidOf, useChatState, useConversations } from '../lib/chat';
import { searchPeople } from '../lib/userSearch';

const DEBOUNCE_MS = 350;

// Bold the part of the name that matches what was typed.
function Highlighted({ text, term, style }) {
  const t = term.trim().toLowerCase();
  const i = t ? String(text).toLowerCase().indexOf(t) : -1;
  if (i < 0) return <Text style={style} numberOfLines={1}>{text}</Text>;
  return (
    <Text style={style} numberOfLines={1}>
      {text.slice(0, i)}<Text style={{ fontWeight: '900', color: Brand.primary }}>{text.slice(i, i + t.length)}</Text>{text.slice(i + t.length)}
    </Text>
  );
}

const subtitleOf = (p) => [
  p.role && p.role !== 'user' ? roleMeta(p.role).label : null,
  p.orgName || null,
  p.department || null,
].filter(Boolean).join(' · ') || 'HeckFest member';

export default function NewMessageScreen() {
  const { user } = useAuth();
  const router = useRouter();
  const uid = user?.uid;
  const { recentSearches, addRecentSearch, removeRecentSearch, clearRecentSearches } = useChatState(uid);
  const { items: conversations } = useConversations(uid);

  // Opened from the Messages search with text already typed → search for it straight away.
  const { q } = useLocalSearchParams();
  const [term, setTerm] = useState(typeof q === 'string' ? q : '');
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [searchedFor, setSearchedFor] = useState('');
  const latest = useRef(0);

  // Debounced search: wait until typing stops, ignore answers to older searches.
  useEffect(() => {
    const t = term.trim();
    if (!t) return undefined;
    const ticket = latest.current + 1;
    latest.current = ticket;
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const found = await searchPeople(t, { excludeUid: uid });
        if (latest.current === ticket) { setResults(found); setSearchedFor(t); }
      } finally {
        if (latest.current === ticket) setSearching(false);
      }
    }, DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [term, uid]);

  const openChat = (person) => {
    if (!person?.uid || person.uid === uid) return;
    Keyboard.dismiss();
    addRecentSearch(person);
    router.replace({
      pathname: '/chat/[id]',
      params: { id: directConversationId(uid, person.uid), uid: person.uid, name: person.name, role: person.role || '' },
    });
  };

  const recentChats = conversations.slice(0, 6).map((c) => {
    const otherUid = otherUidOf(c.id, uid);
    const p = c.participants?.[otherUid] || {};
    return { uid: otherUid, name: p.name || 'User', role: p.role || 'user', orgName: '', department: '' };
  });

  const typing = term.trim().length > 0;
  const showingStale = typing && (searching || searchedFor !== term.trim());

  const renderPerson = ({ item }, { onRemove, highlight } = {}) => (
    <TouchableOpacity style={styles.row} activeOpacity={0.7} onPress={() => openChat(item)}>
      <Avatar name={item.name} id={item.uid} size={44} />
      <View style={styles.rowBody}>
        {highlight ? <Highlighted text={item.name} term={term} style={styles.name} /> : <Text style={styles.name} numberOfLines={1}>{item.name}</Text>}
        <Text style={styles.sub} numberOfLines={1}>{subtitleOf(item)}</Text>
      </View>
      {onRemove ? (
        <TouchableOpacity onPress={() => onRemove(item.uid)} hitSlop={10} accessibilityLabel={`Remove ${item.name} from recent searches`}>
          <Ionicons name="close" size={18} color={Brand.placeholder} />
        </TouchableOpacity>
      ) : (
        <Ionicons name="chatbubble-ellipses-outline" size={18} color={Brand.placeholder} />
      )}
    </TouchableOpacity>
  );

  return (
    <SafeAreaView style={styles.container} edges={['bottom', 'left', 'right']}>
      {/* Pastel canvas (same as Home): lavender → pink → soft blue, peach glow top-right. */}
      {Platform.OS !== 'web' && <LinearGradient colors={['#ECE6FF', '#F6E8F3', '#F1E8FA', '#E3ECFF']} locations={[0, 0.35, 0.65, 1]} style={StyleSheet.absoluteFill} pointerEvents="none" />}
      {Platform.OS !== 'web' && <LinearGradient colors={['rgba(255,212,192,0.8)', 'rgba(255,212,192,0)']} start={{ x: 1, y: 0 }} end={{ x: 0.35, y: 0.3 }} style={StyleSheet.absoluteFill} pointerEvents="none" />}
      <View style={styles.top}>
      <View style={styles.searchBox}>
        <Ionicons name="search" size={18} color={Brand.textSubtle} />
        <TextInput
          style={styles.input}
          value={term}
          onChangeText={setTerm}
          placeholder="Search people by name or email"
          placeholderTextColor={Brand.placeholder}
          selectionColor={Brand.primary}
          autoFocus
          autoCorrect={false}
          autoCapitalize="none"
          returnKeyType="search"
        />
        {searching ? <ActivityIndicator size="small" color={Brand.primary} /> : null}
        {typing && !searching ? (
          <TouchableOpacity onPress={() => setTerm('')} hitSlop={10} accessibilityLabel="Clear search">
            <Ionicons name="close-circle" size={18} color={Brand.placeholder} />
          </TouchableOpacity>
        ) : null}
      </View>
      </View>

      {typing ? (
        <FlatList
          data={results}
          keyExtractor={(p) => p.uid}
          renderItem={(info) => renderPerson(info, { highlight: true })}
          keyboardShouldPersistTaps="handled"
          ListHeaderComponent={results.length ? <Text style={styles.section}>PEOPLE</Text> : null}
          ListEmptyComponent={showingStale ? null : (
            <View style={styles.empty}>
              <Ionicons name="person-outline" size={28} color={Brand.placeholder} />
              <Text style={styles.emptyText}>No one found for “{term.trim()}”</Text>
              <Text style={styles.emptyHint}>Try their first name, last name or email.</Text>
            </View>
          )}
        />
      ) : (
        <FlatList
          data={recentSearches}
          keyExtractor={(p) => `recent-${p.uid}`}
          renderItem={(info) => renderPerson(info, { onRemove: removeRecentSearch })}
          keyboardShouldPersistTaps="handled"
          ListHeaderComponent={recentSearches.length ? (
            <View style={styles.sectionRow}>
              <Text style={styles.section}>RECENT SEARCHES</Text>
              <TouchableOpacity onPress={clearRecentSearches} hitSlop={8}><Text style={styles.clear}>Clear all</Text></TouchableOpacity>
            </View>
          ) : null}
          ListFooterComponent={recentChats.length ? (
            <View>
              <Text style={[styles.section, { marginTop: 10 }]}>RECENT CHATS</Text>
              {recentChats.map((p) => <View key={`chat-${p.uid}`}>{renderPerson({ item: p })}</View>)}
            </View>
          ) : null}
          ListEmptyComponent={recentChats.length ? null : (
            <View style={styles.empty}>
              <Ionicons name="search-outline" size={28} color={Brand.placeholder} />
              <Text style={styles.emptyText}>Search for anyone on HeckFest</Text>
              <Text style={styles.emptyHint}>Type a name or email to see suggestions.</Text>
            </View>
          )}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Platform.OS === 'web' ? Brand.canvas : '#F3EEFC' },
  top: { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 4 },
  searchBox: {
    flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, height: 48,
    borderRadius: 18, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#ECE8F6',
  },
  input: { flex: 1, fontSize: 15.5, color: Brand.text },
  sectionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingRight: 16 },
  section: { fontSize: 11.5, fontWeight: '800', color: '#6B6390', letterSpacing: 1, paddingHorizontal: 18, paddingTop: 16, paddingBottom: 8 },
  clear: { fontSize: 13, fontWeight: '700', color: Brand.primary, paddingTop: 10 },
  // Each person is a small white card.
  row: {
    flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 10, marginHorizontal: 16, marginBottom: 8,
    backgroundColor: '#FFFFFF', borderRadius: 18, borderWidth: 1, borderColor: '#ECE8F6',
  },
  rowBody: { flex: 1, marginLeft: 12, marginRight: 8, minWidth: 0 },
  name: { fontSize: 15.5, fontWeight: '700', color: '#1F1A3D' },
  sub: { fontSize: 12.5, color: Brand.textSubtle, marginTop: 2 },
  empty: { alignItems: 'center', paddingTop: 60, paddingHorizontal: 24 },
  emptyText: { fontSize: 15, fontWeight: '700', color: '#1F1A3D', marginTop: 10, textAlign: 'center' },
  emptyHint: { fontSize: 13, color: Brand.textSubtle, marginTop: 4, textAlign: 'center' },
});
