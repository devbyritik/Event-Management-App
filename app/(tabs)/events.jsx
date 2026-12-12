import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { Link, useLocalSearchParams, useRouter } from 'expo-router';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Keyboard, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import ChipSelect from '../../components/ChipSelect';
import { Brand, BrandGradient, Radius, Shadow } from '../../constants/brand';
import { CATEGORIES, visibilityOf } from '../../constants/eventMeta';
import { formatDateTime, toDate } from '../../constants/rewards';
import { canCreateEvents } from '../../constants/roles';
import { useAuth } from '../../context/Authcontext';
import useNow from '../../hooks/useNow';
import { db } from '../../firebaseConfig';

const FILTERS = [
  { value: 'All', label: 'All' },
  { value: 'Upcoming', label: 'Upcoming', icon: 'time-outline' },
  { value: 'Individual', label: 'Solo', icon: 'person-outline' },
  { value: 'Team', label: 'Team', icon: 'people-outline' },
  { value: 'Free', label: 'Free', icon: 'leaf-outline' },
  { value: 'Paid', label: 'Paid', icon: 'wallet-outline' },
];

const normalize = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '');

export default function EventsScreen() {
  const { user } = useAuth();
  const { focus } = useLocalSearchParams();
  const router = useRouter();
  const inputRef = useRef(null);
  const now = useNow();
  const [allEvents, setAllEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeFilter, setActiveFilter] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');
  // Everyone sees approved events of every organisation (and open/platform events);
  // members of an organisation can narrow the list down to their own.
  const myOrgId = user?.orgId || '';
  const myOrg = myOrgId;
  const [scope, setScope] = useState('all');

  // Two live queries, merged:
  //  1. public approved events of every organisation (and open/platform events)
  //  2. approved events of MY organisation — includes "members only" ones
  useEffect(() => {
    const col = collection(db, 'events');
    const sources = { public: [], mine: [] };
    let pending = myOrgId ? 2 : 1;
    const merge = () => {
      const byId = new Map();
      [...sources.public, ...sources.mine].forEach((e) => byId.set(e.id, e));
      setAllEvents([...byId.values()]);
    };
    const listen = (key, q) => {
      let first = true;
      return onSnapshot(q, (snapshot) => {
        sources[key] = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
        merge();
        if (first) { first = false; pending -= 1; if (pending <= 0) setLoading(false); }
      }, (error) => {
        console.error(`Error fetching ${key} events: `, error);
        if (first) { first = false; pending -= 1; if (pending <= 0) setLoading(false); }
      });
    };
    const unsubs = [listen('public', query(col, where('status', '==', 'approved'), where('visibility', '==', 'public')))];
    if (myOrgId) unsubs.push(listen('mine', query(col, where('status', '==', 'approved'), where('orgId', '==', myOrgId))));
    return () => unsubs.forEach((u) => u());
  }, [myOrgId]);

  // Home screen's search button navigates here with ?focus=… → open the keyboard.
  useEffect(() => {
    if (focus) setTimeout(() => inputRef.current?.focus(), 250);
  }, [focus]);

  const filteredEvents = useMemo(() => {
    // Every word typed must appear somewhere in the event's searchable text.
    const words = normalize(searchQuery).split(/\s+/).filter(Boolean);
    return allEvents
      .filter((event) => {
        const evOrg = event.orgId || '';
        if (scope === 'mine' && evOrg !== myOrg) return false;
        if (scope === 'other' && evOrg === myOrg) return false;
        const fee = Number(event.fee) || 0;
        const end = toDate(event.endDate)?.getTime();
        switch (activeFilter) {
          case 'Upcoming': if (end && end < now) return false; break;
          case 'Paid': if (!(fee > 0)) return false; break;
          case 'Free': if (fee > 0) return false; break;
          case 'Individual':
          case 'Team': if (event.type !== activeFilter) return false; break;
          default: break;
        }
        if (!words.length) return true;
        const haystack = normalize([
          event.title, event.tagline, event.description, event.location,
          event.organizerName, event.department, event.type, fee > 0 ? 'paid' : 'free',
          event.orgName || 'open', event.category, visibilityOf(event) === 'org' ? 'members only' : 'public',
        ].join(' '));
        return words.every((w) => haystack.includes(w));
      })
      .sort((a, b) => {
        // Upcoming / live events first (soonest first), ended events last.
        const ae = toDate(a.endDate)?.getTime() || 0;
        const be = toDate(b.endDate)?.getTime() || 0;
        const aEnded = ae && ae < now;
        const bEnded = be && be < now;
        if (aEnded !== bEnded) return aEnded ? 1 : -1;
        const as = toDate(a.startDate)?.getTime() || 0;
        const bs = toDate(b.startDate)?.getTime() || 0;
        return aEnded ? bs - as : as - bs;
      });
  }, [allEvents, activeFilter, searchQuery, now, scope, myOrg]);

  const renderEventCard = ({ item }) => {
    const ended = (toDate(item.endDate)?.getTime() || Infinity) < now;
    const dateLabel = toDate(item.startDate) ? formatDateTime(item.startDate) : item.date;
    return (
      <TouchableOpacity
        style={[styles.card, ended && { opacity: 0.75 }]}
        activeOpacity={0.85}
        onPress={() => router.push(`/event/${item.id}`)}
      >
          <View style={styles.cardHeader}>
            <Text style={styles.cardTitle} numberOfLines={2}>{item.title}</Text>
            {ended ? (
              <View style={[styles.statePill, { backgroundColor: Brand.surfaceAlt }]}>
                <Text style={[styles.statePillText, { color: Brand.textMuted }]}>{item.resultsPublished ? 'RESULTS OUT' : 'ENDED'}</Text>
              </View>
            ) : item.isFeatured ? (
              <View style={[styles.statePill, { backgroundColor: Brand.accentSoft }]}>
                <Ionicons name="star" size={10} color={Brand.accentText} />
                <Text style={[styles.statePillText, { color: Brand.accentText, marginLeft: 3 }]}>FEATURED</Text>
              </View>
            ) : null}
          </View>
          {item.tagline ? <Text style={styles.tagline} numberOfLines={1}>{item.tagline}</Text> : null}
          <View style={[styles.orgBadge, myOrg && item.orgId === myOrg && styles.orgBadgeMine]}>
            <Ionicons name={item.orgId ? 'business-outline' : 'globe-outline'} size={12} color={myOrg && item.orgId === myOrg ? Brand.primary : Brand.textMuted} />
            <Text style={[styles.orgBadgeText, myOrg && item.orgId === myOrg && { color: Brand.primary }]} numberOfLines={1}>
              {item.orgName || 'Open event'}{myOrg && item.orgId === myOrg ? ' · Your organisation' : ''}
            </Text>
            {visibilityOf(item) === 'org' ? (
              <>
                <Ionicons name="lock-closed" size={11} color={Brand.warning} style={{ marginLeft: 6 }} />
                <Text style={[styles.orgBadgeText, { color: Brand.warning, marginLeft: 3 }]}>Members only</Text>
              </>
            ) : null}
          </View>
          <View style={styles.metaRow}>
            {dateLabel ? (
              <View style={styles.metaItem}>
                <Ionicons name="calendar-outline" size={13} color={Brand.primary} />
                <Text style={styles.metaText}>{dateLabel}</Text>
              </View>
            ) : null}
            {item.location ? (
              <View style={styles.metaItem}>
                <Ionicons name="location-outline" size={13} color={Brand.accentText} />
                <Text style={styles.metaText} numberOfLines={1}>{item.location}</Text>
              </View>
            ) : null}
          </View>
          <View style={styles.cardTags}>
            {item.category ? (
              <View style={[styles.tag, { backgroundColor: Brand.primarySoft }]}>
                <Ionicons name={(CATEGORIES.find((c) => c.value === item.category) || CATEGORIES[6]).icon} size={13} color={Brand.primary} />
                <Text style={[styles.tagText, { color: Brand.primary }]}>{item.category}</Text>
              </View>
            ) : null}
            <View style={[styles.tag, { backgroundColor: item.type === 'Team' ? Brand.violetSoft : Brand.infoSoft }]}>
              <Ionicons name={item.type === 'Team' ? 'people-outline' : 'person-outline'} size={13} color={item.type === 'Team' ? Brand.violet : Brand.info} />
              <Text style={[styles.tagText, { color: item.type === 'Team' ? Brand.violet : Brand.info }]}>{item.type}</Text>
            </View>
            <View style={[styles.tag, { backgroundColor: item.fee > 0 ? Brand.accentSoft : Brand.successSoft }]}>
              <Ionicons name={item.fee > 0 ? 'wallet-outline' : 'leaf-outline'} size={13} color={item.fee > 0 ? Brand.accentText : Brand.success} />
              <Text style={[styles.tagText, { color: item.fee > 0 ? Brand.accentText : Brand.success }]}>{item.fee > 0 ? `₹${item.fee}` : 'Free'}</Text>
            </View>
          </View>
          <Text style={styles.cardDescription} numberOfLines={2}>{item.description}</Text>
          <View style={styles.detailsButton}>
            <Text style={styles.detailsButtonText}>View Details</Text>
            <Ionicons name="arrow-forward" size={16} color={Brand.primary} />
          </View>
      </TouchableOpacity>
    );
  };

  const staff = canCreateEvents(user?.role);

  return (
    <SafeAreaView style={styles.container} edges={['left', 'right']}>
      <View style={styles.searchContainer}>
        <Ionicons name="search-outline" size={20} color={Brand.textSubtle} style={styles.searchIcon} />
        <TextInput
          ref={inputRef}
          style={styles.searchInput}
          placeholder="Search events, venues, organisers…"
          placeholderTextColor={Brand.placeholder}
          selectionColor={Brand.primary}
          value={searchQuery}
          onChangeText={setSearchQuery}
          returnKeyType="search"
          onSubmitEditing={Keyboard.dismiss}
          autoCorrect={false}
        />
        {searchQuery ? (
          <TouchableOpacity onPress={() => setSearchQuery('')} hitSlop={10} accessibilityLabel="Clear search">
            <Ionicons name="close-circle" size={20} color={Brand.placeholder} />
          </TouchableOpacity>
        ) : null}
      </View>

      {myOrg ? (
        <View style={styles.scopeBar}>
          {[['all', 'Everywhere'], ['mine', user?.orgName || 'My organisation'], ['other', 'Other / open']].map(([key, label]) => (
            <TouchableOpacity key={key} style={[styles.scopeTab, scope === key && styles.scopeTabActive]} onPress={() => setScope(key)}>
              <Text style={[styles.scopeText, scope === key && styles.scopeTextActive]} numberOfLines={1}>{label}</Text>
            </TouchableOpacity>
          ))}
        </View>
      ) : null}

      <ChipSelect options={FILTERS} value={activeFilter} onChange={setActiveFilter} size="sm" style={styles.filters} />

      {!loading && (searchQuery || activeFilter !== 'All' || scope !== 'all') ? (
        <View style={styles.resultsRow}>
          <Text style={styles.resultsText}>
            {filteredEvents.length} result{filteredEvents.length !== 1 ? 's' : ''}{searchQuery ? ` for "${searchQuery.trim()}"` : ''}
          </Text>
          <TouchableOpacity onPress={() => { setSearchQuery(''); setActiveFilter('All'); setScope('all'); }}>
            <Text style={styles.resetText}>Reset</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {loading ? (
        <ActivityIndicator size="large" color={Brand.primary} style={{ flex: 1 }} />
      ) : (
        <FlatList
          data={filteredEvents}
          renderItem={renderEventCard}
          keyExtractor={(item) => item.id}
          contentContainerStyle={[styles.listContainer, filteredEvents.length === 0 && { flexGrow: 1 }]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <View style={styles.emptyIcon}><Ionicons name="search" size={28} color={Brand.primary} /></View>
              <Text style={styles.emptyText}>No events found.</Text>
              <Text style={styles.emptySubText}>Try a different word or filter.</Text>
            </View>
          }
        />
      )}

      {(staff || myOrg) ? (
      <Link href="/organizeEvent" asChild>
        <TouchableOpacity style={styles.fab} activeOpacity={0.85}>
          <LinearGradient colors={BrandGradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.fabInner}>
            <Ionicons name={staff ? 'add' : 'paper-plane-outline'} size={staff ? 24 : 18} color={Brand.onPrimary} />
            <Text style={styles.fabText}>{staff ? 'Create Event' : 'Request Event'}</Text>
          </LinearGradient>
        </TouchableOpacity>
      </Link>
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Brand.canvas },
  searchContainer: { flexDirection: 'row', alignItems: 'center', backgroundColor: Brand.surface, borderRadius: Radius.md, marginHorizontal: 16, marginTop: 4, paddingHorizontal: 14, borderWidth: 1, borderColor: Brand.border, ...Shadow.sm },
  searchIcon: { marginRight: 8 },
  searchInput: { flex: 1, height: 48, fontSize: 15.5, color: Brand.text },
  filters: { paddingHorizontal: 16, marginTop: 12, marginBottom: 6 },
  scopeBar: { flexDirection: 'row', marginHorizontal: 16, marginTop: 12, backgroundColor: Brand.surfaceAlt, borderRadius: Radius.md, padding: 3 },
  scopeTab: { flex: 1, paddingVertical: 8, paddingHorizontal: 4, alignItems: 'center', borderRadius: 10 },
  scopeTabActive: { backgroundColor: Brand.surface, ...Shadow.sm },
  scopeText: { fontSize: 12.5, fontWeight: '600', color: Brand.textSubtle },
  scopeTextActive: { color: Brand.primary, fontWeight: '800' },
  orgBadge: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', maxWidth: '100%', backgroundColor: Brand.surfaceAlt, borderRadius: Radius.pill, paddingHorizontal: 9, paddingVertical: 3, marginTop: 8 },
  orgBadgeMine: { backgroundColor: Brand.primarySoft },
  orgBadgeText: { fontSize: 11.5, fontWeight: '700', color: Brand.textMuted, marginLeft: 4, flexShrink: 1 },
  resultsRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 18, paddingVertical: 6 },
  resultsText: { fontSize: 13, color: Brand.textSubtle, fontWeight: '600', flex: 1 },
  resetText: { fontSize: 13, color: Brand.primary, fontWeight: '700' },
  listContainer: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 110 },
  card: { backgroundColor: Brand.surface, borderRadius: Radius.lg, padding: 16, marginBottom: 14, borderWidth: 1, borderColor: Brand.border, ...Shadow.md },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  cardTitle: { fontSize: 18, fontWeight: '800', color: Brand.text, flex: 1, letterSpacing: -0.2 },
  statePill: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, paddingVertical: 3, borderRadius: Radius.pill, marginLeft: 8 },
  statePillText: { fontSize: 10, fontWeight: '800', letterSpacing: 0.6 },
  tagline: { fontSize: 13.5, color: Brand.textMuted, marginTop: 3 },
  metaRow: { marginTop: 10 },
  metaItem: { flexDirection: 'row', alignItems: 'center', marginBottom: 4 },
  metaText: { fontSize: 13, color: Brand.textMuted, marginLeft: 6, fontWeight: '500', flex: 1 },
  cardTags: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 6, marginTop: 6, marginBottom: 10 },
  tag: { flexDirection: 'row', alignItems: 'center', borderRadius: Radius.pill, paddingVertical: 4, paddingHorizontal: 10, marginRight: 8 },
  tagText: { fontWeight: '700', fontSize: 12, marginLeft: 4 },
  cardDescription: { fontSize: 14, color: Brand.textMuted, marginBottom: 14, lineHeight: 20 },
  detailsButton: { flexDirection: 'row', justifyContent: 'center', backgroundColor: Brand.primarySoft, paddingVertical: 11, borderRadius: Radius.md, alignItems: 'center' },
  detailsButtonText: { color: Brand.primary, fontWeight: '700', fontSize: 14, marginRight: 6 },
  emptyContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 20 },
  emptyIcon: { width: 64, height: 64, borderRadius: 32, backgroundColor: Brand.primarySoft, alignItems: 'center', justifyContent: 'center', marginBottom: 14 },
  emptyText: { fontSize: 18, fontWeight: '700', color: Brand.text },
  emptySubText: { fontSize: 14, color: Brand.textSubtle, marginTop: 6, textAlign: 'center' },
  fab: { position: 'absolute', right: 20, bottom: 20, borderRadius: 28, shadowColor: Brand.primary, shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.35, shadowRadius: 12, elevation: 8 },
  fabInner: { height: 54, paddingHorizontal: 18, borderRadius: 27, flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  fabText: { color: Brand.onPrimary, fontWeight: '700', fontSize: 15, marginLeft: 6 },
});
