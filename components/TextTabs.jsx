// Text filters in one scrolling line: the active one is bold violet with a short underline.
// Counts sit next to the label; tone 'alert' turns a non-zero count into a small red dot.
// options: [{ value, label, count?, tone? }]. Counts above `max` show as "99+".
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Brand } from '../constants/brand';

export default function TextTabs({ options, value, onChange, style, contentStyle, max = 99 }) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={[styles.scroll, style]}
      contentContainerStyle={[styles.row, contentStyle]}
      keyboardShouldPersistTaps="handled"
    >
      {options.map((o) => {
        const on = o.value === value;
        const alert = o.tone === 'alert' && o.count > 0;
        return (
          <TouchableOpacity
            key={o.value}
            onPress={() => onChange(o.value)}
            hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            accessibilityLabel={o.count != null ? `${o.label}, ${o.count}` : o.label}
          >
            <View style={styles.labelRow}>
              <Text style={[styles.text, on && styles.textOn]} numberOfLines={1}>{o.label}</Text>
              {o.count != null ? (
                alert ? (
                  <View style={styles.dot}><Text style={styles.dotText} allowFontScaling={false}>{o.count > max ? `${max}+` : o.count}</Text></View>
                ) : (
                  <Text style={[styles.count, on && styles.countOn]}>{o.count > max ? `${max}+` : o.count}</Text>
                )
              ) : null}
            </View>
            <View style={[styles.line, on && styles.lineOn]} />
          </TouchableOpacity>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 0 },
  row: { gap: 22, paddingHorizontal: 20, alignItems: 'flex-end' },
  labelRow: { flexDirection: 'row', alignItems: 'center', minHeight: 20 },
  text: { fontSize: 14.5, fontWeight: '600', color: '#8A86A0' },
  textOn: { color: Brand.primary, fontWeight: '800' },
  count: { fontSize: 12, fontWeight: '700', color: '#A9A5BD', marginLeft: 4 },
  countOn: { color: Brand.primary },
  // Stays inside the row: the ScrollView clips anything above it.
  dot: {
    minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 5, marginLeft: 5,
    backgroundColor: '#E5383B', alignItems: 'center', justifyContent: 'center',
  },
  dotText: { color: '#FFFFFF', fontSize: 10.5, lineHeight: 14, fontWeight: '800', textAlign: 'center', includeFontPadding: false },
  line: { height: 3, borderRadius: 2, marginTop: 7, backgroundColor: 'transparent' },
  lineOn: { backgroundColor: Brand.primary },
});
