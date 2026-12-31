// − value + control for team size; the number can also be typed.
import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Brand } from '../constants/brand';

export default function Stepper({ label, value, min, max, onChange }) {
  // While typing, keep the text locally; apply it when the field is left / submitted
  // (so typing "11" doesn't pass through 1 first).
  const [draft, setDraft] = useState(null);
  const commit = () => {
    const n = parseInt(String(draft ?? ''), 10);
    if (Number.isInteger(n)) onChange(Math.min(max, Math.max(min, n)));
    setDraft(null);
  };
  const btn = (delta, icon) => {
    const next = value + delta;
    const off = next < min || next > max;
    return (
      <TouchableOpacity style={[styles.stepBtn, off && { opacity: 0.35 }]} disabled={off} onPress={() => onChange(next)} hitSlop={6} accessibilityLabel={`${label} ${delta > 0 ? 'more' : 'fewer'}`}>
        <Ionicons name={icon} size={18} color={Brand.primary} />
      </TouchableOpacity>
    );
  };
  return (
    <View style={styles.stepper}>
      <Text style={styles.stepLabel}>{label}</Text>
      <View style={styles.stepRow}>
        {btn(-1, 'remove')}
        <TextInput
          style={styles.stepValue}
          value={draft ?? String(value)}
          keyboardType="number-pad"
          returnKeyType="done"
          maxLength={2}
          selectTextOnFocus
          selectionColor={Brand.primary}
          accessibilityLabel={`${label} team size`}
          onFocus={() => setDraft(String(value))}
          onChangeText={(t) => setDraft(t.replace(/[^0-9]/g, ''))}
          onBlur={commit}
          onSubmitEditing={commit}
        />
        {btn(1, 'add')}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  stepper: { flex: 1, backgroundColor: '#F8F6FE', borderRadius: 16, padding: 10, borderWidth: 1.5, borderColor: '#E6E1F7' },
  stepLabel: { fontSize: 11.5, fontWeight: '700', color: Brand.textSubtle, letterSpacing: 0.4, textTransform: 'uppercase', textAlign: 'center' },
  stepRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 6 },
  stepBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#D6CCFA' },
  stepValue: { fontSize: 22, fontWeight: '800', color: Brand.text, minWidth: 44, textAlign: 'center', paddingVertical: 2 },
});
