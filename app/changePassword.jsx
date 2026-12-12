// Change Password — confirm the current password, then set a new one.
// Firebase requires a recent sign-in before a password change, so we
// re-authenticate with the current password first.
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { EmailAuthProvider, reauthenticateWithCredential, updatePassword } from 'firebase/auth';
import { useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import AuthInput from '../components/auth/AuthInput';
import { Brand, Radius, Shadow } from '../constants/brand';
import { auth } from '../firebaseConfig';
import { appAlert } from '../lib/dialog';

// 0-4 strength score (same idea as sign-up)
const score = (pw) => {
  if (!pw) return 0;
  let s = 0;
  if (pw.length >= 8) s++;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) s++;
  if (/\d/.test(pw)) s++;
  if (/[^A-Za-z0-9]/.test(pw)) s++;
  return pw.length < 6 ? Math.min(s, 1) : Math.max(s, 1);
};
const LEVELS = [
  { label: '', color: Brand.border },
  { label: 'WEAK', color: Brand.error },
  { label: 'FAIR', color: Brand.warning },
  { label: 'GOOD', color: Brand.info },
  { label: 'STRONG', color: Brand.success },
];

export default function ChangePasswordScreen() {
  const router = useRouter();
  const newRef = useRef(null);
  const confirmRef = useRef(null);

  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  const clear = (k) => errors[k] && setErrors((e) => ({ ...e, [k]: undefined }));

  const validate = () => {
    const e = {};
    if (!current) e.current = 'Enter your current password';
    if (next.length < 6) e.next = 'New password must be at least 6 characters';
    else if (next === current) e.next = 'New password must be different from the current one';
    if (!confirm) e.confirm = 'Re-enter the new password';
    else if (confirm !== next) e.confirm = "Passwords don't match";
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const handleSave = async () => {
    if (!validate()) return;
    const currentUser = auth.currentUser;
    if (!currentUser?.email) {
      appAlert('Not signed in', 'Please log in again and retry.');
      return;
    }
    setSaving(true);
    try {
      await reauthenticateWithCredential(currentUser, EmailAuthProvider.credential(currentUser.email, current));
      await updatePassword(currentUser, next);
      appAlert('Password changed', 'Use your new password the next time you log in.');
      router.back();
    } catch (error) {
      console.error('Change password error:', error);
      switch (error.code) {
        case 'auth/wrong-password':
        case 'auth/invalid-credential':
        case 'auth/invalid-login-credentials':
          setErrors({ current: 'Current password is incorrect' });
          break;
        case 'auth/weak-password':
          setErrors({ next: 'This password is too weak. Try a longer one.' });
          break;
        case 'auth/too-many-requests':
          appAlert('Too many attempts', 'Please wait a few minutes and try again.');
          break;
        case 'auth/network-request-failed':
          appAlert('No connection', 'Check your internet connection and try again.');
          break;
        case 'auth/requires-recent-login':
          appAlert('Please log in again', 'For security, log out and log back in, then change your password.');
          break;
        default:
          appAlert('Could not change password', error.message);
      }
    } finally {
      setSaving(false);
    }
  };

  const s = score(next);
  const level = LEVELS[s];

  return (
    <SafeAreaView style={styles.container} edges={['bottom', 'left', 'right']}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <View style={styles.icon}><Ionicons name="key" size={28} color={Brand.primary} /></View>
          <Text style={styles.title}>Change Password</Text>
          <Text style={styles.subtitle}>Confirm your current password, then choose a new one.</Text>

          <View style={styles.card}>
            <AuthInput
              label="Current password"
              placeholder="Enter your current password"
              secure
              autoCapitalize="none"
              autoComplete="password"
              textContentType="password"
              value={current}
              onChangeText={(t) => { setCurrent(t); clear('current'); }}
              error={errors.current}
              returnKeyType="next"
              submitBehavior="submit"
              onSubmitEditing={() => newRef.current?.focus()}
            />
            <AuthInput
              ref={newRef}
              label="New password"
              placeholder="At least 6 characters"
              secure
              autoCapitalize="none"
              autoComplete="new-password"
              textContentType="newPassword"
              value={next}
              onChangeText={(t) => { setNext(t); clear('next'); }}
              error={errors.next}
              returnKeyType="next"
              submitBehavior="submit"
              onSubmitEditing={() => confirmRef.current?.focus()}
              style={{ marginBottom: next && !errors.next ? 10 : 16 }}
            />
            {next && !errors.next ? (
              <View style={styles.meterRow}>
                <View style={styles.meterBars}>
                  {[1, 2, 3, 4].map((i) => (
                    <View key={i} style={[styles.meterBar, { backgroundColor: i <= s ? level.color : Brand.border }]} />
                  ))}
                </View>
                <Text style={[styles.meterLabel, { color: level.color }]}>{level.label}</Text>
              </View>
            ) : null}
            <AuthInput
              ref={confirmRef}
              label="Confirm new password"
              placeholder="Re-enter the new password"
              secure
              autoCapitalize="none"
              autoComplete="new-password"
              textContentType="newPassword"
              value={confirm}
              onChangeText={(t) => { setConfirm(t); clear('confirm'); }}
              error={errors.confirm}
              returnKeyType="go"
              onSubmitEditing={handleSave}
              style={{ marginBottom: 4 }}
            />
          </View>

          <View style={styles.tips}>
            <Ionicons name="bulb-outline" size={16} color={Brand.info} />
            <Text style={styles.tipsText}>Tip: use 8+ characters with upper & lower case letters, a number and a symbol.</Text>
          </View>

          <TouchableOpacity style={[styles.saveBtn, saving && { opacity: 0.7 }]} onPress={handleSave} disabled={saving} activeOpacity={0.85}>
            {saving ? <ActivityIndicator color="#fff" /> : (
              <>
                <Ionicons name="checkmark-circle" size={20} color="#fff" />
                <Text style={styles.saveText}>Update Password</Text>
              </>
            )}
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Brand.canvas },
  scroll: { padding: 20, paddingBottom: 40 },
  icon: { alignSelf: 'center', width: 64, height: 64, borderRadius: 32, backgroundColor: Brand.primarySoft, alignItems: 'center', justifyContent: 'center', marginTop: 4 },
  title: { fontSize: 24, fontWeight: '800', color: Brand.text, textAlign: 'center', marginTop: 12, letterSpacing: -0.3 },
  subtitle: { fontSize: 14, color: Brand.textSubtle, textAlign: 'center', marginTop: 4, marginBottom: 20 },
  card: { backgroundColor: Brand.surface, borderRadius: Radius.lg, padding: 16, borderWidth: 1, borderColor: Brand.border, ...Shadow.sm },
  meterRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 16, marginLeft: 2 },
  meterBars: { flexDirection: 'row', flex: 1, gap: 4 },
  meterBar: { flex: 1, height: 4, borderRadius: 2 },
  meterLabel: { fontSize: 11, fontWeight: '700', marginLeft: 12, minWidth: 48, textAlign: 'right', letterSpacing: 1.2 },
  tips: { flexDirection: 'row', alignItems: 'center', backgroundColor: Brand.infoSoft, padding: 12, borderRadius: Radius.md, marginTop: 16, marginBottom: 20 },
  tipsText: { flex: 1, marginLeft: 8, color: Brand.textMuted, fontSize: 13, lineHeight: 18 },
  saveBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', backgroundColor: Brand.primary, paddingVertical: 16, borderRadius: Radius.md, ...Shadow.md, shadowColor: Brand.primary },
  saveText: { color: '#fff', fontWeight: '700', fontSize: 16.5, marginLeft: 8 },
});
