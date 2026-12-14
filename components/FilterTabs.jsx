// One-line, horizontally scrolling filter tabs (never wraps into a cluttered block).
// options: [{ value, label, icon?, count?, tone? }] — tone 'alert' highlights a non-zero count.
import { Ionicons } from '@expo/vector-icons';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Brand, Radius } from '../constants/brand';

export default function FilterTabs({ options, value, onChange, style, contentStyle }) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={[styles.scroll, style]}
      contentContainerStyle={[styles.row, contentStyle]}
      keyboardShouldPersistTaps="handled"
    >
      {options.map((o) => {
        const active = o.value === value;
        const alert = o.tone === 'alert' && o.count > 0;
        return (
          <TouchableOpacity
            key={o.value}
            onPress={() => onChange(o.value)}
            activeOpacity={0.8}
            style={[styles.tab, active && styles.tabActive]}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
          >
            {o.icon ? <Ionicons name={o.icon} size={14} color={active ? Brand.onPrimary : Brand.textMuted} /> : null}
            <Text style={[styles.text, active && styles.textActive]} numberOfLines={1}>{o.label}</Text>
            {o.count != null ? (
              <View style={[styles.count, active && styles.countActive, alert && !active && styles.countAlert]}>
                <Text style={[styles.countText, active && styles.countTextActive, alert && !active && styles.countTextAlert]}>
                  {o.count > 99 ? '99+' : o.count}
                </Text>
              </View>
            ) : null}
          </TouchableOpacity>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 0 },
  row: { paddingHorizontal: 16, gap: 8, alignItems: 'center' },
  tab: {
    flexDirection: 'row', alignItems: 'center', gap: 6, height: 34, paddingHorizontal: 13,
    borderRadius: Radius.pill, backgroundColor: Brand.surface, borderWidth: 1, borderColor: Brand.border,
  },
  tabActive: { backgroundColor: Brand.primary, borderColor: Brand.primary },
  text: { fontSize: 13, fontWeight: '700', color: Brand.textMuted },
  textActive: { color: Brand.onPrimary },
  count: { minWidth: 20, height: 18, paddingHorizontal: 5, borderRadius: 9, backgroundColor: Brand.surfaceAlt, alignItems: 'center', justifyContent: 'center' },
  countActive: { backgroundColor: 'rgba(255,255,255,0.25)' },
  countAlert: { backgroundColor: Brand.error },
  countText: { fontSize: 11, fontWeight: '800', color: Brand.textMuted },
  countTextActive: { color: Brand.onPrimary },
  countTextAlert: { color: '#fff' },
});
