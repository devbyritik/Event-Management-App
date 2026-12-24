// Department dropdown: a field that opens a searchable list of an organisation's departments.
// Used by Personal Information and Create Account.
import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { FlatList, Modal, Pressable, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Brand } from '../constants/brand';

const INK = '#1F1A3D';
const MUTED = '#5B5678';

export default function DepartmentPicker({ options, value, onChange, label = 'Department', placeholder = 'Choose your department', error, style }) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const q = search.trim().toLowerCase();
  const shown = q ? options.filter((d) => String(d).toLowerCase().includes(q)) : options;
  const close = () => { setOpen(false); setSearch(''); };

  return (
    <View style={[styles.wrap, style]}>
      {label ? <Text style={styles.label}>{label}</Text> : null}
      <TouchableOpacity style={[styles.field, error && { borderColor: Brand.error }]} onPress={() => setOpen(true)} activeOpacity={0.8} accessibilityLabel={`Choose ${label.toLowerCase()}`}>
        <Ionicons name={value ? 'git-branch' : 'git-branch-outline'} size={18} color={value ? Brand.primary : '#8A86A0'} />
        <Text style={[styles.fieldText, !value && { color: Brand.placeholder }]} numberOfLines={1}>{value || placeholder}</Text>
        <Ionicons name="chevron-down" size={18} color="#8A86A0" />
      </TouchableOpacity>
      {error ? <Text style={styles.error}>{error}</Text> : null}

      <Modal visible={open} transparent animationType="slide" onRequestClose={close}>
        <Pressable style={styles.backdrop} onPress={close} />
        <View style={styles.sheet}>
          <View style={styles.handle} />
          <Text style={styles.sheetTitle}>{label}</Text>
          <View style={styles.search}>
            <Ionicons name="search-outline" size={18} color="#8A86A0" />
            <TextInput
              style={styles.searchInput}
              placeholder="Search departments"
              placeholderTextColor={Brand.placeholder}
              selectionColor={Brand.primary}
              value={search}
              onChangeText={setSearch}
              autoCorrect={false}
            />
            {search ? (
              <TouchableOpacity onPress={() => setSearch('')} hitSlop={10} accessibilityLabel="Clear search">
                <Ionicons name="close-circle" size={18} color={Brand.placeholder} />
              </TouchableOpacity>
            ) : null}
          </View>
          <FlatList
            data={shown}
            keyExtractor={(d) => d}
            style={{ maxHeight: 380 }}
            keyboardShouldPersistTaps="handled"
            ListEmptyComponent={<Text style={styles.empty}>No department found.</Text>}
            renderItem={({ item }) => {
              const active = item === value;
              return (
                <TouchableOpacity style={[styles.row, active && styles.rowActive]} onPress={() => { onChange(item); close(); }}>
                  <View style={styles.rowIcon}><Ionicons name="git-branch-outline" size={17} color={Brand.primary} /></View>
                  <Text style={styles.rowText} numberOfLines={1}>{item}</Text>
                  {active ? <Ionicons name="checkmark-circle" size={20} color={Brand.primary} /> : null}
                </TouchableOpacity>
              );
            }}
          />
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginBottom: 12 },
  label: { fontSize: 12.5, fontWeight: '700', color: MUTED, marginBottom: 6, marginLeft: 2 },
  field: {
    flexDirection: 'row', alignItems: 'center', gap: 10, height: 48, paddingHorizontal: 14,
    borderRadius: 14, backgroundColor: '#F8F6FE', borderWidth: 1.5, borderColor: '#E6E1F7',
  },
  fieldText: { flex: 1, fontSize: 15, color: INK },
  error: { color: Brand.error, fontSize: 12.5, marginTop: 6, marginLeft: 2 },
  backdrop: { flex: 1, backgroundColor: Brand.overlay },
  sheet: { backgroundColor: '#FFFFFF', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 16, paddingBottom: 30 },
  handle: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: Brand.borderStrong, marginBottom: 12 },
  sheetTitle: { fontSize: 19, fontWeight: '800', color: INK, marginBottom: 10 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 46, paddingHorizontal: 12, marginBottom: 10, borderRadius: 14, backgroundColor: '#F8F6FE', borderWidth: 1, borderColor: '#E6E1F7' },
  searchInput: { flex: 1, fontSize: 15, color: INK, paddingVertical: 0 },
  empty: { textAlign: 'center', color: MUTED, padding: 20 },
  row: { flexDirection: 'row', alignItems: 'center', padding: 12, borderRadius: 14, marginBottom: 4 },
  rowActive: { backgroundColor: '#EFEBFF' },
  rowIcon: { width: 36, height: 36, borderRadius: 11, backgroundColor: '#EFEBFF', alignItems: 'center', justifyContent: 'center', marginRight: 12 },
  rowText: { flex: 1, fontSize: 15, fontWeight: '700', color: INK },
});
