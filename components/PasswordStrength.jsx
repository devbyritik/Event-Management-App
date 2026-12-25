// Password rule + live strength meter and checklist, shared by Sign up and Change Password.
// Required: at least 8 characters. Recommended (hints): upper case, lower case, a number, a symbol.
import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';
import { Brand } from '../constants/brand';

export const MIN_PASSWORD = 8;

// Error message for a new password, or '' when it is long enough.
export const passwordProblem = (pw, label = 'Password') =>
  (String(pw || '').length < MIN_PASSWORD ? `${label} must be at least ${MIN_PASSWORD} characters` : '');

const CHECKS = [
  { key: 'len', label: `${MIN_PASSWORD}+ characters`, test: (pw) => pw.length >= MIN_PASSWORD, required: true },
  { key: 'upper', label: 'Upper case (A-Z)', test: (pw) => /[A-Z]/.test(pw) },
  { key: 'lower', label: 'Lower case (a-z)', test: (pw) => /[a-z]/.test(pw) },
  { key: 'num', label: 'A number (0-9)', test: (pw) => /\d/.test(pw) },
  { key: 'sym', label: 'A symbol (!@#…)', test: (pw) => /[^A-Za-z0-9]/.test(pw) },
];

// 0-4: too short → at most "weak"; otherwise one step per hint met (length counts as one).
export const passwordScore = (pw) => {
  if (!pw) return 0;
  let s = 0;
  if (pw.length >= MIN_PASSWORD) s++;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) s++;
  if (/\d/.test(pw)) s++;
  if (/[^A-Za-z0-9]/.test(pw)) s++;
  return pw.length < MIN_PASSWORD ? Math.min(s, 1) || 1 : Math.max(s, 1);
};

const LEVELS = [
  { label: '', color: Brand.border },
  { label: 'WEAK', color: Brand.error },
  { label: 'FAIR', color: Brand.warning },
  { label: 'GOOD', color: Brand.info },
  { label: 'STRONG', color: Brand.success },
];

// showMeter: the 4-bar meter (only once something is typed). The checklist is always shown.
export default function PasswordStrength({ password = '', showMeter = true, style }) {
  const s = passwordScore(password);
  const level = LEVELS[s];
  return (
    <View style={[styles.wrap, style]}>
      {showMeter && password ? (
        <View style={styles.meterRow}>
          <View style={styles.meterBars}>
            {[1, 2, 3, 4].map((i) => (
              <View key={i} style={[styles.meterBar, { backgroundColor: i <= s ? level.color : Brand.border }]} />
            ))}
          </View>
          <Text style={[styles.meterLabel, { color: level.color }]}>{level.label}</Text>
        </View>
      ) : null}
      <View style={styles.checks}>
        {CHECKS.map((c) => {
          const ok = !!password && c.test(password);
          return (
            <View key={c.key} style={styles.check} accessibilityLabel={`${c.label}${c.required ? ', required' : ''}: ${ok ? 'done' : 'not yet'}`}>
              <Ionicons name={ok ? 'checkmark-circle' : 'ellipse-outline'} size={13} color={ok ? Brand.success : c.required ? Brand.textMuted : Brand.placeholder} />
              <Text style={[styles.checkText, ok && styles.checkTextOk, c.required && !ok && styles.checkTextReq]}>
                {c.label}{c.required ? ' · required' : ''}
              </Text>
            </View>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginBottom: 12 },
  meterRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 6 },
  meterBars: { flex: 1, flexDirection: 'row', gap: 4 },
  meterBar: { flex: 1, height: 4, borderRadius: 2 },
  meterLabel: { fontSize: 10.5, fontWeight: '800', letterSpacing: 0.8, marginLeft: 10, minWidth: 48, textAlign: 'right' },
  checks: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 12, rowGap: 4 },
  check: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  checkText: { fontSize: 12, color: Brand.placeholder, fontWeight: '600' },
  checkTextOk: { color: Brand.success },
  checkTextReq: { color: Brand.textMuted },
});
