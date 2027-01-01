// User queries — System Admin only: everything people sent from "Report a problem".
// Filters: status, organisation, category, sub-category, priority and search.
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Platform, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { QueryCard } from '../components/QueryParts';
import SelectSheet from '../components/SelectSheet';
import TextTabs from '../components/TextTabs';
import { Brand } from '../constants/brand';
import { filterChoices, filterQueries, filtersOn, NO_FILTERS, withFilter } from '../constants/queryTopics';
import { isSysAdmin } from '../constants/roles';
import { useAuth } from '../context/Authcontext';
import { useAllQueries } from '../lib/queries';

const PAGE = 200;

export default function UserQueriesScreen() {
  const { user } = useAuth();
  const router = useRouter();
  const allowed = isSysAdmin(user?.role);
  const [size, setSize] = useState(PAGE);
  const { items, loading, error, hasMore } = useAllQueries(allowed, size);
  const [filters, setFilters] = useState(NO_FILTERS);
  const [panel, setPanel] = useState(false);

  const shown = useMemo(() => filterQueries(items, filters), [items, filters]);
  const choices = useMemo(() => filterChoices(items, filters), [items, filters]);
  const on = filtersOn(filters);
  const set = (key, value) => setFilters((f) => withFilter(f, key, value));
  const clear = () => setFilters(NO_FILTERS);
  const anyFilter = on > 0 || filters.status !== 'all' || !!filters.search.trim();
  const more = () => setSize((n) => n + PAGE);
  const open = (q) => router.push(`/query/${q.id}`);
  const tabs = choices.status.map((s) => ({ ...s, tone: s.value === 'new' ? 'alert' : undefined }));

  // Website: same data and actions, drawn for wide screens (see web/).
  if (Platform.OS === 'web') {
    const UserQueriesWeb = require('../web/UserQueries').default;
    return <UserQueriesWeb {...{ allowed, loading, error, total: items.length, shown, choices, tabs, filters, set, clear, anyFilter, hasMore, more, open }} />;
  }
  if (!allowed) return <View style={styles.center}><Text style={styles.emptyText}>Only a System Admin can see this page.</Text></View>;

  return (
    <SafeAreaView style={styles.screen} edges={['bottom', 'left', 'right']}>
      <View style={styles.searchRow}>
        <View style={styles.search}>
          <Ionicons name="search-outline" size={18} color={Brand.textSubtle} />
          <TextInput style={styles.searchInput} placeholder="Search name, text or #number" placeholderTextColor={Brand.placeholder} selectionColor={Brand.primary} value={filters.search} onChangeText={(v) => set('search', v)} autoCorrect={false} returnKeyType="search" />
          {filters.search ? <TouchableOpacity onPress={() => set('search', '')} hitSlop={12} accessibilityLabel="Clear search"><Ionicons name="close-circle" size={18} color={Brand.placeholder} /></TouchableOpacity> : null}
        </View>
        <TouchableOpacity style={[styles.filterBtn, (panel || on > 0) && styles.filterOn]} onPress={() => setPanel((p) => !p)} accessibilityRole="button" accessibilityLabel={on ? `Filters, ${on} on` : 'Filters'} accessibilityState={{ expanded: panel }}>
          <Ionicons name="options-outline" size={20} color={panel || on ? Brand.primary : Brand.textMuted} />
          {on ? <Text style={styles.filterCount}>{on}</Text> : null}
        </TouchableOpacity>
      </View>
      {panel ? (
        <View style={styles.panel}>
          <SelectSheet style={styles.pick} label="Organisation" icon="business-outline" options={choices.org} value={filters.org} onChange={(v) => set('org', v)} searchPlaceholder="Search organisations" />
          <SelectSheet style={styles.pick} label="Category" icon="apps-outline" options={choices.category} value={filters.category} onChange={(v) => set('category', v)} searchPlaceholder="Search categories" />
          {choices.sub.length ? <SelectSheet style={styles.pick} label="Sub-category" icon="list-outline" options={choices.sub} value={filters.sub} onChange={(v) => set('sub', v)} /> : null}
          <SelectSheet style={styles.pick} label="Priority" icon="flag-outline" options={choices.priority} value={filters.priority} onChange={(v) => set('priority', v)} />
          <View style={styles.panelFoot}>
            <TouchableOpacity onPress={clear} disabled={!anyFilter} style={styles.link} accessibilityRole="button"><Text style={[styles.linkText, !anyFilter && { color: Brand.placeholder }]}>Clear all</Text></TouchableOpacity>
            <TouchableOpacity onPress={() => setPanel(false)} style={styles.show} accessibilityRole="button"><Text style={styles.showText}>Show {shown.length}</Text></TouchableOpacity>
          </View>
        </View>
      ) : null}
      <TextTabs options={tabs} value={filters.status} onChange={(v) => set('status', v)} style={styles.tabs} />
      {loading ? <ActivityIndicator style={{ marginTop: 50 }} color={Brand.primary} /> : (
        <FlatList
          data={shown} keyExtractor={(q) => q.id} contentContainerStyle={styles.list} keyboardShouldPersistTaps="handled"
          renderItem={({ item }) => <QueryCard q={item} admin onPress={() => open(item)} />}
          ListEmptyComponent={(
            <View style={styles.empty}>
              <Ionicons name={error ? 'alert-circle-outline' : 'checkmark-done-outline'} size={40} color={Brand.placeholder} />
              <Text style={styles.emptyTitle}>{error ? 'Could not load the queries' : anyFilter ? 'Nothing matches these filters' : 'No queries yet'}</Text>
              <Text style={styles.emptyText}>{error || (anyFilter ? '' : 'Problems people report show here.')}</Text>
              {anyFilter && !error ? <TouchableOpacity onPress={clear} style={styles.link}><Text style={styles.linkText}>Clear filters</Text></TouchableOpacity> : null}
            </View>
          )}
          ListFooterComponent={hasMore ? <TouchableOpacity onPress={more} style={[styles.link, { alignSelf: 'center' }]}><Text style={styles.linkText}>Load older queries</Text></TouchableOpacity> : null}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Brand.canvas },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: Brand.canvas, padding: 24 },
  searchRow: { flexDirection: 'row', gap: 10, paddingHorizontal: 16, paddingTop: 10 },
  search: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, height: 46, paddingHorizontal: 13, borderRadius: 14, backgroundColor: '#fff', borderWidth: 1, borderColor: Brand.border },
  searchInput: { flex: 1, fontSize: 15, color: Brand.text, paddingVertical: 0 },
  filterBtn: { minWidth: 46, height: 46, paddingHorizontal: 12, flexDirection: 'row', gap: 5, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: '#fff', borderWidth: 1, borderColor: Brand.border },
  filterOn: { backgroundColor: Brand.primarySoft, borderColor: Brand.primaryBorder },
  filterCount: { color: Brand.primary, fontWeight: '800', fontSize: 14 },
  panel: { backgroundColor: '#fff', marginHorizontal: 16, marginTop: 10, borderRadius: 18, borderWidth: 1, borderColor: Brand.border, padding: 14 },
  pick: { marginBottom: 10 },
  panelFoot: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 2 },
  link: { paddingVertical: 12, paddingHorizontal: 6 },
  linkText: { color: Brand.primary, fontWeight: '700', fontSize: 14 },
  show: { minHeight: 44, paddingHorizontal: 22, borderRadius: 14, backgroundColor: Brand.primary, alignItems: 'center', justifyContent: 'center' },
  showText: { color: '#fff', fontWeight: '700', fontSize: 14.5 },
  tabs: { flexShrink: 0, marginTop: 14, borderBottomWidth: 1, borderBottomColor: Brand.border },
  list: { padding: 16, paddingBottom: 36 },
  empty: { alignItems: 'center', gap: 8, paddingVertical: 60, paddingHorizontal: 24 },
  emptyTitle: { fontSize: 17, fontWeight: '800', color: Brand.text, textAlign: 'center' },
  emptyText: { fontSize: 14, color: Brand.textMuted, textAlign: 'center', lineHeight: 20 },
});
