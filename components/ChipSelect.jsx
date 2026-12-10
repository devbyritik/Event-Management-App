import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Brand, Radius } from '../constants/brand';

// Wrapping row of selectable chips. Chips wrap onto the next line instead of
// being cut off, and never clip their text.
// options: array of strings or { value, label, icon }
export default function ChipSelect({ options, value, onChange, size = 'md', style }) {
  return (
    <View style={[styles.wrap, style]}>
      {options.map((opt) => {
        const o = typeof opt === 'string' ? { value: opt, label: opt } : opt;
        const active = o.value === value;
        return (
          <TouchableOpacity
            key={o.value}
            onPress={() => onChange(o.value)}
            activeOpacity={0.8}
            style={[styles.chip, size === 'sm' && styles.chipSm, active && styles.chipActive]}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
          >
            {o.icon ? <Ionicons name={o.icon} size={14} color={active ? Brand.onPrimary : Brand.textMuted} style={{ marginRight: 5 }} /> : null}
            <Text style={[styles.text, size === 'sm' && styles.textSm, active && styles.textActive]} numberOfLines={1}>
              {o.label}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 38,
    paddingHorizontal: 14,
    borderRadius: Radius.pill,
    backgroundColor: Brand.surface,
    borderWidth: 1,
    borderColor: Brand.border,
  },
  chipSm: { minHeight: 32, paddingHorizontal: 12 },
  chipActive: { backgroundColor: Brand.primary, borderColor: Brand.primary },
  text: { fontSize: 14, lineHeight: 18, fontWeight: '600', color: Brand.textMuted, includeFontPadding: false },
  textSm: { fontSize: 13, lineHeight: 17 },
  textActive: { color: Brand.onPrimary },
});
