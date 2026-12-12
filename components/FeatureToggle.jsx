// "Feature on the dashboard" switch used while approving / publishing an event.
// Featured events appear in the Featured carousel of everyone who can see the event,
// until the event ends (they disappear automatically after that).
import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, Switch, Text, View } from 'react-native';
import { Brand, Radius } from '../constants/brand';

export default function FeatureToggle({ value, onChange, hint, disabled = false, style }) {
  return (
    <View style={[styles.row, value && !disabled && styles.rowOn, disabled && { opacity: 0.55 }, style]}>
      <View style={[styles.icon, { backgroundColor: value && !disabled ? Brand.accent : Brand.accentSoft }]}>
        <Ionicons name={value && !disabled ? 'star' : 'star-outline'} size={17} color={value && !disabled ? '#fff' : Brand.accentText} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.title}>Feature on the dashboard</Text>
        <Text style={styles.hint}>{hint || 'Shown in the Featured carousel until the event ends.'}</Text>
      </View>
      <Switch
        value={!!value && !disabled}
        onValueChange={onChange}
        disabled={disabled}
        trackColor={{ false: Brand.border, true: Brand.accent }}
        thumbColor="#fff"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    padding: 12, borderRadius: Radius.md, borderWidth: 1, borderColor: Brand.border, backgroundColor: Brand.surfaceAlt,
  },
  rowOn: { borderColor: Brand.accent, backgroundColor: Brand.accentSoft },
  icon: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 14, fontWeight: '700', color: Brand.text },
  hint: { fontSize: 12, color: Brand.textMuted, marginTop: 2, lineHeight: 16 },
});
