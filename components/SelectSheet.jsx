// Dropdown field that opens a bottom sheet with a searchable list.
//  • multiple = false → pick one (closes on tap)
//  • multiple = true  → tick several, then "Done"
//  • allowCustom      → the search text can be added as a new option (multiple only)
// options: array of strings or { value, label, icon, group } (a heading is shown where `group` changes). value: string (single) or string[] (multiple).
import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { FlatList, KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Brand } from '../constants/brand';

const INK = '#1F1A3D';
const MUTED = '#5B5678';

const norm = (o) => (typeof o === 'string' ? { value: o, label: o } : o);

export default function SelectSheet({
  label, placeholder = 'Choose', icon = 'list-outline', options, value, onChange,
  multiple = false, allowCustom = false, maxSelected, maxLength = 40, searchPlaceholder = 'Search',
  error, hint, style, sheetTitle, emptyText = 'Nothing found.',
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const selected = multiple ? (Array.isArray(value) ? value : []) : value;
  const all = options.map(norm);
  // Custom entries already chosen also appear in the list (so they can be unticked).
  const extra = multiple ? selected.filter((v) => !all.some((o) => o.value.toLowerCase() === v.toLowerCase())).map((v) => ({ value: v, label: v, custom: true, group: all.some((o) => o.group) ? 'Added by you' : undefined })) : [];
  const list = [...all, ...extra];
  const q = search.trim().replace(/\s+/g, ' ');
  const shown = q ? list.filter((o) => `${o.label} ${o.group || ''}`.toLowerCase().includes(q.toLowerCase())) : list;
  const exists = list.some((o) => o.value.toLowerCase() === q.toLowerCase());
  const full = multiple && maxSelected != null && selected.length >= maxSelected;
  const canAdd = multiple && allowCustom && q.length > 0 && !exists && !full;

  const close = () => { setOpen(false); setSearch(''); };
  const isOn = (v) => (multiple ? selected.includes(v) : selected === v);
  const toggle = (v) => {
    if (!multiple) { onChange(v); close(); return; }
    if (selected.includes(v)) onChange(selected.filter((x) => x !== v));
    else if (!full) onChange([...selected, v]);
  };
  const addCustom = () => {
    if (!canAdd) return;
    onChange([...selected, q.slice(0, maxLength)]);
    setSearch('');
  };

  const current = !multiple ? all.find((o) => o.value === selected) : null;
  const fieldText = multiple
    ? (selected.length ? selected.join(', ') : '')
    : current?.label || '';

  return (
    <View style={[styles.wrap, style]}>
      {label ? <Text style={styles.label}>{label}</Text> : null}
      <TouchableOpacity
        style={[styles.field, error && { borderColor: Brand.error }]}
        onPress={() => setOpen(true)}
        activeOpacity={0.8}
        accessibilityRole="button"
        accessibilityLabel={`${label || 'Choose'}${fieldText ? `: ${fieldText}` : ''}`}
      >
        <Ionicons name={current?.icon || icon} size={18} color={fieldText ? Brand.primary : '#8A86A0'} />
        <Text style={[styles.fieldText, !fieldText && { color: Brand.placeholder }]} numberOfLines={1}>{fieldText || placeholder}</Text>
        {multiple && selected.length ? <View style={styles.countPill}><Text style={styles.countText}>{selected.length}</Text></View> : null}
        <Ionicons name="chevron-down" size={18} color="#8A86A0" />
      </TouchableOpacity>
      {error ? <Text style={styles.error}>{error}</Text> : hint ? <Text style={styles.hint}>{hint}</Text> : null}

      <Modal visible={open} transparent animationType="slide" onRequestClose={close}>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <Pressable style={styles.backdrop} onPress={close} />
          <View style={styles.sheet}>
            <View style={styles.handle} />
            <View style={styles.sheetHead}>
              <Text style={styles.sheetTitle}>{sheetTitle || label}</Text>
              {multiple ? <Text style={styles.sheetCount}>{selected.length}{maxSelected != null ? ` / ${maxSelected}` : ''} selected</Text> : null}
            </View>
            <View style={styles.search}>
              <Ionicons name="search-outline" size={17} color="#8A86A0" />
              <TextInput
                style={styles.searchInput}
                placeholder={allowCustom && multiple ? `${searchPlaceholder} or type a new one` : searchPlaceholder}
                placeholderTextColor={Brand.placeholder}
                selectionColor={Brand.primary}
                value={search}
                onChangeText={setSearch}
                maxLength={maxLength}
                autoCorrect={false}
                returnKeyType={canAdd ? 'done' : 'search'}
                onSubmitEditing={addCustom}
              />
              {search ? (
                <TouchableOpacity onPress={() => setSearch('')} hitSlop={10} accessibilityLabel="Clear search">
                  <Ionicons name="close-circle" size={18} color={Brand.placeholder} />
                </TouchableOpacity>
              ) : null}
            </View>
            {canAdd ? (
              <TouchableOpacity style={styles.addRow} onPress={addCustom} activeOpacity={0.8}>
                <View style={styles.addIcon}><Ionicons name="add" size={18} color="#fff" /></View>
                <Text style={styles.addText} numberOfLines={1}>Add “{q}”</Text>
              </TouchableOpacity>
            ) : null}
            {full ? <Text style={styles.limitText}>You can choose up to {maxSelected}.</Text> : null}
            <FlatList
              data={shown}
              keyExtractor={(o) => o.value}
              style={{ maxHeight: 360 }}
              keyboardShouldPersistTaps="handled"
              ListEmptyComponent={!canAdd ? <Text style={styles.empty}>{emptyText}</Text> : null}
              renderItem={({ item, index }) => {
                const on = isOn(item.value);
                const blocked = multiple && !on && full;
                const heading = item.group && item.group !== shown[index - 1]?.group ? item.group : null;
                return (
                  <>
                  {heading ? <Text style={styles.group}>{heading}</Text> : null}
                  <TouchableOpacity
                    style={[styles.row, on && styles.rowOn, blocked && { opacity: 0.45 }]}
                    onPress={() => toggle(item.value)}
                    disabled={blocked}
                    accessibilityRole={multiple ? 'checkbox' : 'radio'}
                    accessibilityState={{ checked: on, disabled: blocked }}
                  >
                    <View style={styles.rowIcon}><Ionicons name={item.icon || (item.custom ? 'create-outline' : icon)} size={16} color={Brand.primary} /></View>
                    <Text style={styles.rowText} numberOfLines={1}>{item.label}</Text>
                    {multiple
                      ? <Ionicons name={on ? 'checkbox' : 'square-outline'} size={21} color={on ? Brand.primary : Brand.placeholder} />
                      : on ? <Ionicons name="checkmark-circle" size={20} color={Brand.primary} /> : null}
                  </TouchableOpacity>
                  </>
                );
              }}
            />
            {multiple ? (
              <TouchableOpacity style={styles.doneBtn} onPress={close} activeOpacity={0.85}>
                <Text style={styles.doneText}>Done</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginBottom: 14 },
  label: { fontSize: 13, fontWeight: '700', color: INK, marginBottom: 8, marginLeft: 2 },
  field: {
    flexDirection: 'row', alignItems: 'center', gap: 10, height: 48, paddingHorizontal: 14,
    borderRadius: 14, backgroundColor: '#F8F6FE', borderWidth: 1.5, borderColor: '#E6E1F7',
  },
  fieldText: { flex: 1, fontSize: 15, color: INK },
  countPill: { minWidth: 22, height: 22, borderRadius: 11, paddingHorizontal: 6, backgroundColor: Brand.primary, alignItems: 'center', justifyContent: 'center' },
  countText: { color: '#fff', fontSize: 11.5, fontWeight: '800' },
  error: { color: Brand.error, fontSize: 12.5, marginTop: 6, marginLeft: 2 },
  hint: { color: Brand.textSubtle, fontSize: 12, marginTop: 6, marginLeft: 2 },
  backdrop: { flex: 1, backgroundColor: Brand.overlay },
  sheet: { backgroundColor: '#FFFFFF', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 16, paddingBottom: 28 },
  handle: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: Brand.borderStrong, marginBottom: 12 },
  sheetHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
  sheetTitle: { fontSize: 19, fontWeight: '800', color: INK, flexShrink: 1 },
  sheetCount: { fontSize: 12.5, fontWeight: '700', color: MUTED },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 44, paddingHorizontal: 12, marginBottom: 8, borderRadius: 14, backgroundColor: '#F8F6FE', borderWidth: 1, borderColor: '#E6E1F7' },
  searchInput: { flex: 1, fontSize: 15, color: INK, paddingVertical: 0 },
  addRow: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, borderRadius: 14, backgroundColor: 'rgba(124,108,230,0.08)', marginBottom: 6 },
  addIcon: { width: 30, height: 30, borderRadius: 10, backgroundColor: Brand.primary, alignItems: 'center', justifyContent: 'center' },
  addText: { flex: 1, fontSize: 14.5, fontWeight: '700', color: Brand.primary },
  limitText: { fontSize: 12.5, color: Brand.warning, fontWeight: '600', marginBottom: 6, marginLeft: 2 },
  empty: { textAlign: 'center', color: MUTED, padding: 20 },
  group: { fontSize: 12.5, fontWeight: '800', color: MUTED, marginTop: 12, marginBottom: 4, marginLeft: 10 },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, paddingHorizontal: 10, borderRadius: 14, marginBottom: 2 },
  rowOn: { backgroundColor: '#F3F0FD' },
  rowIcon: { width: 34, height: 34, borderRadius: 11, backgroundColor: '#EFEBFF', alignItems: 'center', justifyContent: 'center', marginRight: 12 },
  rowText: { flex: 1, fontSize: 15, fontWeight: '600', color: INK },
  doneBtn: { marginTop: 10, paddingVertical: 13, borderRadius: 16, backgroundColor: Brand.primary, alignItems: 'center' },
  doneText: { color: '#fff', fontWeight: '800', fontSize: 15.5 },
});
