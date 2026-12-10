import { Ionicons } from '@expo/vector-icons';
import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { useState } from 'react';
import { Modal, Platform, Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Brand, Radius } from '../constants/brand';

const fmtDate = (d) => d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
const fmtTime = (d) => d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });

// A tappable field that lets the user pick BOTH a date and a time.
// Android has no combined "datetime" picker, so we open the date dialog and
// then the time dialog. iOS shows a bottom sheet with an inline picker.
export default function DateTimeField({ label, value, onChange, minimumDate, icon = 'calendar-outline', accent = Brand.primary, error }) {
  const [iosOpen, setIosOpen] = useState(false);
  const [draft, setDraft] = useState(value);

  const openAndroid = (mode) => {
    DateTimePickerAndroid.open({
      value,
      mode,
      is24Hour: false,
      minimumDate: mode === 'date' ? minimumDate : undefined,
      onChange: (event, selected) => {
        if (event.type !== 'set' || !selected) return;
        const next = new Date(value);
        if (mode === 'date') {
          next.setFullYear(selected.getFullYear(), selected.getMonth(), selected.getDate());
          onChange(next);
          // Chain straight into the time picker after choosing a date.
          setTimeout(() => DateTimePickerAndroid.open({
            value: next,
            mode: 'time',
            is24Hour: false,
            onChange: (e2, t) => {
              if (e2.type !== 'set' || !t) return;
              const withTime = new Date(next);
              withTime.setHours(t.getHours(), t.getMinutes(), 0, 0);
              onChange(withTime);
            },
          }), 50);
        } else {
          next.setHours(selected.getHours(), selected.getMinutes(), 0, 0);
          onChange(next);
        }
      },
    });
  };

  const open = (mode) => {
    if (Platform.OS === 'android') openAndroid(mode);
    else { setDraft(value); setIosOpen(true); }
  };

  return (
    <View style={{ marginBottom: 14 }}>
      {label ? <Text style={styles.label}>{label}</Text> : null}
      <View style={[styles.row, error && { borderColor: Brand.error }]}>
        <View style={[styles.iconBox, { backgroundColor: Brand.primarySoft }]}>
          <Ionicons name={icon} size={18} color={accent} />
        </View>
        <TouchableOpacity style={styles.part} onPress={() => open('date')} activeOpacity={0.7}>
          <Text style={styles.partLabel}>DATE</Text>
          <Text style={styles.partValue}>{fmtDate(value)}</Text>
        </TouchableOpacity>
        <View style={styles.divider} />
        <TouchableOpacity style={[styles.part, { flex: 0.7 }]} onPress={() => open('time')} activeOpacity={0.7}>
          <Text style={styles.partLabel}>TIME</Text>
          <Text style={styles.partValue}>{fmtTime(value)}</Text>
        </TouchableOpacity>
      </View>
      {error ? <Text style={styles.error}>{error}</Text> : null}

      {Platform.OS === 'ios' && (
        <Modal transparent animationType="slide" visible={iosOpen} onRequestClose={() => setIosOpen(false)}>
          <Pressable style={styles.backdrop} onPress={() => setIosOpen(false)} />
          <View style={styles.sheet}>
            <View style={styles.sheetHeader}>
              <TouchableOpacity onPress={() => setIosOpen(false)}><Text style={styles.cancel}>Cancel</Text></TouchableOpacity>
              <Text style={styles.sheetTitle}>{label || 'Pick date & time'}</Text>
              <TouchableOpacity onPress={() => { onChange(draft); setIosOpen(false); }}><Text style={styles.done}>Done</Text></TouchableOpacity>
            </View>
            <DateTimePicker
              value={draft}
              mode="datetime"
              display="inline"
              minimumDate={minimumDate}
              accentColor={Brand.primary}
              onChange={(e, d) => d && setDraft(d)}
            />
          </View>
        </Modal>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  label: { fontSize: 13, fontWeight: '600', color: Brand.text, marginBottom: 8, marginLeft: 2 },
  row: { flexDirection: 'row', alignItems: 'center', backgroundColor: Brand.surfaceAlt, borderRadius: Radius.md, borderWidth: 1.5, borderColor: Brand.inputBorder, paddingHorizontal: 10, paddingVertical: 8 },
  iconBox: { width: 34, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center', marginRight: 6 },
  part: { flex: 1, paddingHorizontal: 8, paddingVertical: 2 },
  partLabel: { fontSize: 10, fontWeight: '800', color: Brand.textSubtle, letterSpacing: 0.8 },
  partValue: { fontSize: 14.5, fontWeight: '600', color: Brand.text, marginTop: 2 },
  divider: { width: 1, alignSelf: 'stretch', backgroundColor: Brand.border, marginVertical: 4 },
  error: { color: Brand.error, fontSize: 12.5, marginTop: 6, marginLeft: 2 },
  backdrop: { flex: 1, backgroundColor: Brand.overlay },
  sheet: { backgroundColor: Brand.surface, borderTopLeftRadius: 22, borderTopRightRadius: 22, paddingBottom: 30, paddingHorizontal: 12 },
  sheetHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 14 },
  sheetTitle: { fontSize: 16, fontWeight: '700', color: Brand.text },
  cancel: { fontSize: 16, color: Brand.textMuted },
  done: { fontSize: 16, color: Brand.primary, fontWeight: '700' },
});
