// Password rule + live strength meter and checklist, used by Sign up and Create account (staff).
// Everything in CHECKS is required. Keep it the same as Firebase console → Authentication →
// Settings → Password policy, which also covers passwords set from an emailed link.
import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';
import { Brand } from '../constants/brand';

export const MIN_PASSWORD = 8;

const CHECKS = [
  { key: 'len', label: `${MIN_PASSWORD}+ characters`, need: `at least ${MIN_PASSWORD} characters`, test: (pw) => pw.length >= MIN_PASSWORD },
  { key: 'upper', label: 'Upper case (A-Z)', need: 'an upper case letter', test: (pw) => /[A-Z]/.test(pw) },
  { key: 'lower', label: 'Lower case (a-z)', need: 'a lower case letter', test: (pw) => /[a-z]/.test(pw) },
  { key: 'num', label: 'A number (0-9)', need: 'a number', test: (pw) => /[0-9]/.test(pw) },
  // Only the symbols Firebase counts (not a space, a dash or an emoji).
  { key: 'sym', label: 'A symbol (!@#…)', need: 'a symbol like ! @ # ?', test: (pw) => /[\^$*.[\]{}()?"!@#%&/\\,><':;|_~]/.test(pw) },
];

// Error message for a new password naming what is missing, or '' when it is fine.
export const passwordProblem = (pw, label = 'Password') => {
  const missing = CHECKS.filter((c) => !c.test(String(pw || ''))).map((c) => c.need);
  if (!missing.length) return '';
  const last = missing.pop();
  return `${label} needs ${missing.length ? `${missing.join(', ')} and ` : ''}${last}`;
};

// Firebase refused the password (its policy is stricter than, or different from, the list above).
export const isPasswordRefused = (code) => code === 'auth/weak-password' || code === 'auth/password-does-not-meet-requirements';

// 0-4: too short → at most "weak"; otherwise one step per rule met (length counts as one).
export const passwordScore = (pw) => {
  if (!pw) return 0;
  let s = 0;
  if (pw.length >= MIN_PASSWORD) s++;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) s++;
  if (/\d/.test(pw)) s++;
  if (CHECKS[4].test(pw)) s++;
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
            <View key={c.key} style={styles.check} accessibilityLabel={`${c.label}: ${ok ? 'done' : 'not yet'}`}>
              <Ionicons name={ok ? 'checkmark-circle' : 'ellipse-outline'} size={13} color={ok ? Brand.success : Brand.textMuted} />
              <Text style={[styles.checkText, ok && styles.checkTextOk]}>{c.label}</Text>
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
  checkText: { fontSize: 12, color: Brand.textMuted, fontWeight: '600' },
  checkTextOk: { color: Brand.success },
});
