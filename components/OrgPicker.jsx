import { Ionicons } from '@expo/vector-icons';
import { useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Modal, Pressable, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Brand, Radius } from '../constants/brand';
import { useOrganizations } from '../lib/organizations';

// Tappable field that opens a searchable list of organisations.
// value: { orgId, orgName } — orgId '' means "Other" (not part of a listed organisation).
export default function OrgPicker({ value, onChange, allowExternal = true, label = 'Organisation', placeholder = 'Choose your organisation', error, disabled = false }) {
  const { orgs, loading } = useOrganizations();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');

  const items = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = orgs.filter((o) => !q || `${o.name} ${o.city || ''} ${o.type || ''}`.toLowerCase().includes(q));
    // "Other" is always the last option, like a standard dropdown.
    return allowExternal ? [...list, { id: '', name: 'Other', external: true }] : list;
  }, [orgs, search, allowExternal]);

  const selectedLabel = value?.orgId ? value.orgName : value?.orgId === '' && value?.chosen ? 'Other' : '';

  return (
    <View style={{ marginBottom: 16 }}>
      {label ? <Text style={styles.label}>{label}</Text> : null}
      <TouchableOpacity
        style={[styles.field, error && { borderColor: Brand.error }, disabled && { opacity: 0.6 }]}
        onPress={() => !disabled && setOpen(true)}
        activeOpacity={0.8}
      >
        <Ionicons name={value?.orgId ? 'business' : 'business-outline'} size={18} color={value?.orgId ? Brand.primary : Brand.textSubtle} />
        <Text style={[styles.fieldText, !selectedLabel && { color: Brand.placeholder }]} numberOfLines={1}>
          {selectedLabel || placeholder}
        </Text>
        {!disabled && <Ionicons name="chevron-down" size={18} color={Brand.textSubtle} />}
      </TouchableOpacity>
      {error ? <Text style={styles.error}>{error}</Text> : null}

      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setOpen(false)} />
        <View style={styles.sheet}>
          <View style={styles.handle} />
          <Text style={styles.sheetTitle}>{label || 'Organisation'}</Text>
          <View style={styles.search}>
            <Ionicons name="search-outline" size={18} color={Brand.textSubtle} />
            <TextInput
              style={styles.searchInput}
              placeholder="Search by name or city"
              placeholderTextColor={Brand.placeholder}
              value={search}
              onChangeText={setSearch}
              autoCorrect={false}
            />
          </View>
          {loading ? <ActivityIndicator color={Brand.primary} style={{ margin: 24 }} /> : (
            <FlatList
              data={items}
              keyExtractor={(i) => i.id || 'external'}
              style={{ maxHeight: 380 }}
              keyboardShouldPersistTaps="handled"
              ListEmptyComponent={<Text style={styles.empty}>No organisation found.</Text>}
              renderItem={({ item }) => {
                const active = item.external ? value?.chosen && !value?.orgId : value?.orgId === item.id;
                return (
                  <TouchableOpacity
                    style={[styles.row, active && styles.rowActive]}
                    onPress={() => {
                      onChange(item.external ? { orgId: '', orgName: '', chosen: true } : { orgId: item.id, orgName: item.name, chosen: true, departments: item.departments || [] });
                      setOpen(false);
                      setSearch('');
                    }}
                  >
                    <View style={[styles.icon, item.external && { backgroundColor: Brand.surfaceAlt }]}>
                      <Ionicons name={item.external ? 'ellipsis-horizontal-circle-outline' : 'business-outline'} size={18} color={item.external ? Brand.textMuted : Brand.primary} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.rowTitle}>{item.name}</Text>
                      <Text style={styles.rowSub} numberOfLines={1}>
                        {item.external ? 'My organisation is not listed' : [item.type, item.city].filter(Boolean).join(' · ')}
                      </Text>
                    </View>
                    {active ? <Ionicons name="checkmark-circle" size={20} color={Brand.primary} /> : null}
                  </TouchableOpacity>
                );
              }}
            />
          )}
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  label: { fontSize: 13, fontWeight: '600', color: Brand.text, marginBottom: 8 },
  field: { flexDirection: 'row', alignItems: 'center', height: 52, borderRadius: 12, borderWidth: 1.5, borderColor: Brand.inputBorder, backgroundColor: Brand.surfaceAlt, paddingHorizontal: 14 },
  fieldText: { flex: 1, marginHorizontal: 10, fontSize: 15.5, color: Brand.text },
  error: { color: Brand.error, fontSize: 12.5, marginTop: 6, marginLeft: 2 },
  backdrop: { flex: 1, backgroundColor: Brand.overlay },
  sheet: { backgroundColor: Brand.surface, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 16, paddingBottom: 30 },
  handle: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: Brand.borderStrong, marginBottom: 12 },
  sheetTitle: { fontSize: 19, fontWeight: '800', color: Brand.text, marginBottom: 12 },
  search: { flexDirection: 'row', alignItems: 'center', backgroundColor: Brand.surfaceAlt, borderRadius: Radius.md, paddingHorizontal: 12, marginBottom: 10 },
  searchInput: { flex: 1, height: 44, marginLeft: 8, fontSize: 15, color: Brand.text },
  row: { flexDirection: 'row', alignItems: 'center', padding: 12, borderRadius: Radius.md, marginBottom: 4 },
  rowActive: { backgroundColor: Brand.primarySoft },
  icon: { width: 38, height: 38, borderRadius: 11, backgroundColor: Brand.primarySoft, alignItems: 'center', justifyContent: 'center', marginRight: 12 },
  rowTitle: { fontSize: 15, fontWeight: '700', color: Brand.text },
  rowSub: { fontSize: 12.5, color: Brand.textSubtle, marginTop: 1 },
  empty: { textAlign: 'center', color: Brand.textSubtle, padding: 20 },
});
