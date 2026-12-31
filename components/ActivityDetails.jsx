// What a participant will perform (song, dance type…), on phones: the questions while choosing an
// activity, and the saved answers. Which activity asks what: lib/activityDetails.js.
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { Brand, Radius } from '../constants/brand';
import { MAX_DETAIL, detailFields } from '../lib/activityDetails';

export function DetailInputs({ activity, values, missing, onChange, team, disabled }) {
  const fields = detailFields(activity);
  if (!fields.length) return null;
  return (
    <View style={styles.box}>
      {fields.map((f) => (
        <View key={f.label}>
          <Text style={styles.label}>{f.label}{f.optional ? ' (optional)' : ''}</Text>
          <TextInput
            style={[styles.input, missing?.[f.label] && { borderColor: Brand.error }]}
            value={values?.[f.label] || ''}
            onChangeText={(t) => onChange(activity, f.label, t)}
            editable={!disabled}
            maxLength={MAX_DETAIL}
            placeholder={f.placeholder}
            placeholderTextColor={Brand.placeholder}
            selectionColor={Brand.primary}
            accessibilityLabel={`${activity}, ${f.label}`}
          />
          {missing?.[f.label] ? <Text style={styles.error}>Please fill this in</Text> : null}
        </View>
      ))}
      <Text style={styles.note}>{team ? 'Fill this once for the whole team. ' : ''}You can’t change it after you register.</Text>
    </View>
  );
}

export const DetailLines = ({ items }) => (items.length ? (
  <View style={styles.lines}>
    {items.map((d) => <Text key={d.key} style={styles.line}>{d.label}: <Text style={styles.value}>{d.value}</Text></Text>)}
  </View>
) : null);

const styles = StyleSheet.create({
  box: { marginTop: 10, gap: 10 },
  label: { fontSize: 13, fontWeight: '700', color: Brand.textMuted, marginBottom: 5 },
  input: { borderWidth: 1, borderColor: Brand.borderStrong, borderRadius: Radius.md, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, color: Brand.text, backgroundColor: Brand.surface },
  error: { color: Brand.error, fontSize: 12.5, fontWeight: '600', marginTop: 4 },
  note: { fontSize: 12.5, color: Brand.textMuted },
  lines: { marginTop: 5, gap: 2 },
  line: { fontSize: 13, color: Brand.textMuted },
  value: { fontWeight: '700', color: Brand.text },
});
