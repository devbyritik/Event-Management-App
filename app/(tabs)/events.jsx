// Discover — upcoming and live events only (ended events are hidden).
// Layout: search + Filters button · one row of time tabs · compact event cards.
// Secondary filters (organisation, type, price, category) live in the Filters sheet so the
// screen stays clean; the button shows how many are active.
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { Link, useLocalSearchParams, useRouter } from 'expo-router';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator, FlatList, Keyboard, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import ChipSelect from '../../components/ChipSelect';
import FilterTabs from '../../components/FilterTabs';
import { Brand, BrandGradient, Radius, Shadow } from '../../constants/brand';
import { CATEGORIES, visibilityOf } from '../../constants/eventMeta';
import { toDate } from '../../constants/rewards';
import { canCreateEvents } from '../../constants/roles';
import { useAuth } from '../../context/Authcontext';
import useNow from '../../hooks/useNow';
import { db } from '../../firebaseConfig';

const DAY = 24 * 60 * 60 * 1000;
const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const DEFAULT_SHEET = { scope: 'all', type: 'any', price: 'any', category: 'any' };

const normalize = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '');
const timeOf = (d) => {
  let h = d.getHours();
  const m = d.getMinutes();
  const ap = h >= 12 ? 'PM' : 'AM';
  h = h % 12 || 12;
  return `${h}:${String(m).padStart(2, '0')} ${ap}`;
};
const startOfDay = (ms) => { const d = new Date(ms); d.setHours(0, 0, 0, 0); return d.getTime(); };

// Bottom sheet with the secondary filters. Mounted only while open, so it always starts from the
// applied filters; edits a draft and "Show N events" applies it.
function FiltersSheet({ value, onApply, onClose, orgName, hasOrg, countFor }) {
  const insets = useSafeAreaInsets();
  const [draft, setDraft] = useState(value);
  const set = (k) => (v) => setDraft((d) => ({ ...d, [k]: v }));
  const count = countFor(draft);
  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} />
      <View style={[styles.sheet, { paddingBottom: 16 + insets.bottom }]}>
        <View style={styles.sheetHandle} />
        <View style={styles.sheetHeader}>
          <Text style={styles.sheetTitle}>Filters</Text>
          <TouchableOpacity onPress={() => setDraft(DEFAULT_SHEET)} hitSlop={8}>
            <Text style={styles.resetText}>Reset</Text>
          </TouchableOpacity>
        </View>
        <ScrollView style={{ maxHeight: 440 }} showsVerticalScrollIndicator={false}>
          {hasOrg ? (
            <>
              <Text style={styles.sheetLabel}>Organisation</Text>
              <ChipSelect size="sm" value={draft.scope} onChange={set('scope')} options={[
                { value: 'all', label: 'Everywhere' },
                { value: 'mine', label: orgName || 'My organisation', icon: 'business-outline' },
                { value: 'other', label: 'Other / open', icon: 'globe-outline' },
              ]} />
            </>
          ) : null}
          <Text style={styles.sheetLabel}>Participation</Text>
          <ChipSelect size="sm" value={draft.type} onChange={set('type')} options={[
            { value: 'any', label: 'Any' },
            { value: 'Individual', label: 'Solo', icon: 'person-outline' },
            { value: 'Team', label: 'Team', icon: 'people-outline' },
          ]} />
          <Text style={styles.sheetLabel}>Entry fee</Text>
          <ChipSelect size="sm" value={draft.price} onChange={set('price')} options={[
            { value: 'any', label: 'Any' },
            { value: 'free', label: 'Free', icon: 'leaf-outline' },
            { value: 'paid', label: 'Paid', icon: 'wallet-outline' },
          ]} />
          <Text style={styles.sheetLabel}>Category</Text>
          <ChipSelect size="sm" value={draft.category} onChange={set('category')} options={[
            { value: 'any', label: 'All categories' },
            ...CATEGORIES.map((c) => ({ value: c.value, label: c.label, icon: c.icon })),
          ]} />
        </ScrollView>
        <TouchableOpacity style={styles.applyBtn} onPress={() => onApply(draft)} activeOpacity={0.85}>
          <Text style={styles.applyText}>{count === 0 ? 'No events match' : `Show ${count} event${count !== 1 ? 's' : ''}`}</Text>
        </TouchableOpacity>
      </View>
    </Modal>
  );
}

export default function EventsScreen() {
  const { user } = useAuth();
  const { focus } = useLocalSearchParams();
  const router = useRouter();
  const inputRef = useRef(null);
  const now = useNow();
  const [allEvents, setAllEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [when, setWhen] = useState('all');
  const [sheet, setSheet] = useState(DEFAULT_SHEET);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const myOrg = user?.orgId || '';

  // Two live queries, merged:
  //  1. public approved events of every organisation (and open/platform events)
  //  2. approved events of MY organisation — includes "members only" ones
  useEffect(() => {
    const col = collection(db, 'events');
    const sources = { public: [], mine: [] };
    let pending = myOrg ? 2 : 1;
    const merge = () => {
      const byId = new Map();
      [...sources.public, ...sources.mine].forEach((e) => byId.set(e.id, e));
      setAllEvents([...byId.values()]);
    };
    const listen = (key, q) => {
      let first = true;
      const done = () => { if (first) { first = false; pending -= 1; if (pending <= 0) setLoading(false); } };
      return onSnapshot(q, (snapshot) => {
        sources[key] = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
        merge();
        done();
      }, done);
    };
    const unsubs = [listen('public', query(col, where('status', '==', 'approved'), where('visibility', '==', 'public')))];
    if (myOrg) unsubs.push(listen('mine', query(col, where('status', '==', 'approved'), where('orgId', '==', myOrg))));
    return () => unsubs.forEach((u) => u());
  }, [myOrg]);

  // Home screen's search button navigates here with ?focus=… → open the keyboard.
  useEffect(() => {
    if (focus) setTimeout(() => inputRef.current?.focus(), 250);
  }, [focus]);

  // Only events that have not ended.
  const current = useMemo(
    () => allEvents.filter((e) => { const end = toDate(e.endDate)?.getTime(); return !end || end > now; }),
    [allEvents, now],
  );

  const matchesSheet = (e, f) => {
    const evOrg = e.orgId || '';
    if (f.scope === 'mine' && evOrg !== myOrg) return false;
    if (f.scope === 'other' && evOrg === myOrg) return false;
    if (f.type !== 'any' && e.type !== f.type) return false;
    const fee = Number(e.fee) || 0;
    if (f.price === 'free' && fee > 0) return false;
    if (f.price === 'paid' && !(fee > 0)) return false;
    if (f.category !== 'any' && e.category !== f.category) return false;
    return true;
  };

  const matchesWhen = (e, w) => {
    const s = toDate(e.startDate)?.getTime() || 0;
    if (w === 'live') return s <= now;
    if (w === 'today') { const t0 = startOfDay(now); return s < t0 + DAY; }
    if (w === 'week') return s < now + 7 * DAY;
    if (w === 'featured') return !!e.isFeatured;
    return true;
  };

  const words = normalize(searchQuery).split(/\s+/).filter(Boolean);
  const matchesSearch = (e) => {
    if (!words.length) return true;
    const hay = normalize([
      e.title, e.tagline, e.description, e.location, e.organizerName, e.department, e.type,
      Number(e.fee) > 0 ? 'paid' : 'free', e.orgName || 'open', e.category,
      visibilityOf(e) === 'org' ? 'members only' : 'public',
    ].join(' '));
    return words.every((w) => hay.includes(w));
  };

  const filteredEvents = current
    .filter((e) => matchesWhen(e, when) && matchesSheet(e, sheet) && matchesSearch(e))
    .sort((a, b) => {
      // Live first, then the soonest to start.
      const as = toDate(a.startDate)?.getTime() || 0;
      const bs = toDate(b.startDate)?.getTime() || 0;
      const al = as <= now;
      const bl = bs <= now;
      if (al !== bl) return al ? -1 : 1;
      return as - bs;
    });

  const whenCount = (w) => current.filter((e) => matchesWhen(e, w) && matchesSheet(e, sheet) && matchesSearch(e)).length;
  const sheetActive = Object.keys(DEFAULT_SHEET).filter((k) => sheet[k] !== DEFAULT_SHEET[k]).length;
  const anyActive = sheetActive > 0 || when !== 'all' || words.length > 0;
  const clearAll = () => { setSheet(DEFAULT_SHEET); setWhen('all'); setSearchQuery(''); };

  const renderEventCard = ({ item }) => {
    const start = toDate(item.startDate);
    const live = start ? start.getTime() <= now : false;
    const fee = Number(item.fee) || 0;
    const mine = myOrg && item.orgId === myOrg;
    const cat = CATEGORIES.find((c) => c.value === item.category);
    return (
      <TouchableOpacity style={styles.card} activeOpacity={0.85} onPress={() => router.push(`/event/${item.id}`)}>
        <View style={[styles.dateBlock, live && styles.dateBlockLive]}>
          {live ? (
            <>
              <View style={styles.liveDot} />
              <Text style={styles.liveText}>LIVE</Text>
            </>
          ) : start ? (
            <>
              <Text style={styles.dateMonth}>{MONTHS[start.getMonth()]}</Text>
              <Text style={styles.dateDay}>{start.getDate()}</Text>
            </>
          ) : (
            <Ionicons name="calendar-outline" size={20} color={Brand.primary} />
          )}
        </View>

        <View style={styles.cardBody}>
          <View style={styles.titleRow}>
            <Text style={styles.cardTitle} numberOfLines={2}>{item.title}</Text>
            {item.isFeatured ? <Ionicons name="star" size={14} color={Brand.accent} style={{ marginLeft: 6, marginTop: 3 }} /> : null}
          </View>

          <View style={styles.metaLine}>
            <Ionicons name="time-outline" size={13} color={Brand.textSubtle} />
            <Text style={styles.metaText} numberOfLines={1}>
              {live ? 'Happening now' : start ? `${start.toDateString().slice(0, 3)}, ${timeOf(start)}` : 'Date to be announced'}
            </Text>
          </View>
          {item.location ? (
            <View style={styles.metaLine}>
              <Ionicons name="location-outline" size={13} color={Brand.textSubtle} />
              <Text style={styles.metaText} numberOfLines={1}>{item.location}</Text>
            </View>
          ) : null}
          <View style={styles.metaLine}>
            <Ionicons name={item.orgId ? 'business-outline' : 'globe-outline'} size={13} color={mine ? Brand.primary : Brand.textSubtle} />
            <Text style={[styles.metaText, mine && { color: Brand.primary, fontWeight: '700' }]} numberOfLines={1}>
              {item.orgName || 'Open event'}
            </Text>
          </View>

          <View style={styles.tagRow}>
            {cat ? <Text style={styles.tagText}>{cat.label}</Text> : null}
            {cat ? <Text style={styles.tagDot}>•</Text> : null}
            <Text style={styles.tagText}>{item.type === 'Team' ? 'Team' : 'Solo'}</Text>
            <Text style={styles.tagDot}>•</Text>
            <Text style={[styles.tagText, { color: fee > 0 ? Brand.accentText : Brand.success, fontWeight: '800' }]}>
              {fee > 0 ? `₹${fee}` : 'Free'}
            </Text>
          </View>
        </View>
        <Ionicons name="chevron-forward" size={18} color={Brand.placeholder} style={{ alignSelf: 'center' }} />
      </TouchableOpacity>
    );
  };

  const staff = canCreateEvents(user?.role);

  return (
    <SafeAreaView style={styles.container} edges={['left', 'right']}>
      <View style={styles.topRow}>
        <View style={styles.searchContainer}>
          <Ionicons name="search-outline" size={19} color={Brand.textSubtle} />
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
              <Ionicons name="close-circle" size={19} color={Brand.placeholder} />
            </TouchableOpacity>
          ) : null}
        </View>
        <TouchableOpacity
          style={[styles.filterBtn, sheetActive > 0 && styles.filterBtnOn]}
          onPress={() => { Keyboard.dismiss(); setSheetOpen(true); }}
          accessibilityLabel="Filters"
          activeOpacity={0.85}
        >
          <Ionicons name="options-outline" size={21} color={sheetActive > 0 ? Brand.onPrimary : Brand.text} />
          {sheetActive > 0 ? (
            <View style={styles.filterBadge}><Text style={styles.filterBadgeText}>{sheetActive}</Text></View>
          ) : null}
        </TouchableOpacity>
      </View>

      <FilterTabs
        style={{ marginTop: 12 }}
        value={when}
        onChange={setWhen}
        options={[
          { value: 'all', label: 'All', count: whenCount('all') },
          { value: 'live', label: 'Live now', icon: 'radio-outline', count: whenCount('live') },
          { value: 'today', label: 'Today', count: whenCount('today') },
          { value: 'week', label: 'This week', count: whenCount('week') },
          { value: 'featured', label: 'Featured', icon: 'star-outline', count: whenCount('featured') },
        ]}
      />

      <View style={styles.resultsRow}>
        <Text style={styles.resultsText}>
          {loading ? 'Loading…' : `${filteredEvents.length} upcoming & live event${filteredEvents.length !== 1 ? 's' : ''}`}
        </Text>
        {anyActive ? (
          <TouchableOpacity onPress={clearAll} hitSlop={8}><Text style={styles.resetText}>Clear filters</Text></TouchableOpacity>
        ) : null}
      </View>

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
              <View style={styles.emptyIcon}><Ionicons name={anyActive ? 'search' : 'calendar-outline'} size={28} color={Brand.primary} /></View>
              <Text style={styles.emptyText}>{anyActive ? 'No events match' : 'No upcoming events'}</Text>
              <Text style={styles.emptySubText}>{anyActive ? 'Try another word or clear the filters.' : 'New events will show up here as soon as they are approved.'}</Text>
              {anyActive ? (
                <TouchableOpacity style={styles.emptyBtn} onPress={clearAll}><Text style={styles.emptyBtnText}>Clear filters</Text></TouchableOpacity>
              ) : null}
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

      {sheetOpen ? (
      <FiltersSheet
        value={sheet}
        hasOrg={!!myOrg}
        orgName={user?.orgName}
        onClose={() => setSheetOpen(false)}
        onApply={(f) => { setSheet(f); setSheetOpen(false); }}
        countFor={(f) => current.filter((e) => matchesWhen(e, when) && matchesSheet(e, f) && matchesSearch(e)).length}
      />
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Brand.canvas },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginHorizontal: 16, marginTop: 4 },
  searchContainer: {
    flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: Brand.surface, borderRadius: Radius.md,
    paddingHorizontal: 14, borderWidth: 1, borderColor: Brand.border, ...Shadow.sm,
  },
  searchInput: { flex: 1, height: 46, fontSize: 15, color: Brand.text },
  filterBtn: {
    width: 46, height: 46, borderRadius: Radius.md, backgroundColor: Brand.surface, borderWidth: 1, borderColor: Brand.border,
    alignItems: 'center', justifyContent: 'center', ...Shadow.sm,
  },
  filterBtnOn: { backgroundColor: Brand.primary, borderColor: Brand.primary },
  filterBadge: {
    position: 'absolute', top: -5, right: -5, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4,
    backgroundColor: Brand.accent, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: Brand.canvas,
  },
  filterBadgeText: { color: '#fff', fontSize: 10, fontWeight: '800' },
  resultsRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 18, paddingTop: 12, paddingBottom: 4 },
  resultsText: { fontSize: 12.5, color: Brand.textSubtle, fontWeight: '700', flex: 1 },
  resetText: { fontSize: 13, color: Brand.primary, fontWeight: '700' },
  listContainer: { paddingHorizontal: 16, paddingTop: 6, paddingBottom: 110 },

  card: {
    flexDirection: 'row', gap: 12, backgroundColor: Brand.surface, borderRadius: Radius.lg, padding: 12,
    marginBottom: 10, borderWidth: 1, borderColor: Brand.border, ...Shadow.sm,
  },
  dateBlock: { width: 54, borderRadius: Radius.md, backgroundColor: Brand.primarySoft, alignItems: 'center', justifyContent: 'center', paddingVertical: 8 },
  dateBlockLive: { backgroundColor: Brand.successSoft },
  dateMonth: { fontSize: 11, fontWeight: '800', color: Brand.primary, letterSpacing: 0.8 },
  dateDay: { fontSize: 22, fontWeight: '800', color: Brand.text, marginTop: -1 },
  liveDot: { width: 9, height: 9, borderRadius: 5, backgroundColor: Brand.success },
  liveText: { fontSize: 11, fontWeight: '800', color: Brand.success, marginTop: 4, letterSpacing: 0.8 },
  cardBody: { flex: 1, minWidth: 0 },
  titleRow: { flexDirection: 'row', alignItems: 'flex-start' },
  cardTitle: { flex: 1, fontSize: 16, fontWeight: '800', color: Brand.text, letterSpacing: -0.2 },
  metaLine: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 4 },
  metaText: { flex: 1, fontSize: 12.5, color: Brand.textMuted },
  tagRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', marginTop: 8 },
  tagText: { fontSize: 12, fontWeight: '700', color: Brand.textSubtle },
  tagDot: { fontSize: 12, color: Brand.placeholder, marginHorizontal: 6 },

  emptyContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 20 },
  emptyIcon: { width: 64, height: 64, borderRadius: 32, backgroundColor: Brand.primarySoft, alignItems: 'center', justifyContent: 'center', marginBottom: 14 },
  emptyText: { fontSize: 17, fontWeight: '800', color: Brand.text },
  emptySubText: { fontSize: 14, color: Brand.textSubtle, marginTop: 6, textAlign: 'center' },
  emptyBtn: { marginTop: 14, backgroundColor: Brand.primarySoft, paddingHorizontal: 16, paddingVertical: 9, borderRadius: Radius.pill },
  emptyBtnText: { color: Brand.primary, fontWeight: '700' },

  fab: { position: 'absolute', right: 20, bottom: 20, borderRadius: 28, shadowColor: Brand.primary, shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.35, shadowRadius: 12, elevation: 8 },
  fabInner: { height: 54, paddingHorizontal: 18, borderRadius: 27, flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  fabText: { color: Brand.onPrimary, fontWeight: '700', fontSize: 15, marginLeft: 6 },

  backdrop: { flex: 1, backgroundColor: 'rgba(15,23,42,0.45)' },
  sheet: { backgroundColor: Brand.surface, borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: 18, paddingTop: 8 },
  sheetHandle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: Brand.border, marginBottom: 10 },
  sheetHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 },
  sheetTitle: { fontSize: 18, fontWeight: '800', color: Brand.text },
  sheetLabel: { fontSize: 12, fontWeight: '800', color: Brand.textSubtle, letterSpacing: 0.6, textTransform: 'uppercase', marginTop: 16, marginBottom: 8 },
  applyBtn: { backgroundColor: Brand.primary, borderRadius: Radius.md, paddingVertical: 14, alignItems: 'center', marginTop: 18 },
  applyText: { color: Brand.onPrimary, fontWeight: '800', fontSize: 15.5 },
});
