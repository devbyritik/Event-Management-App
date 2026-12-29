// Change Password — confirm the current password, then set a new one.
// Firebase requires a recent sign-in before a password change, so we
// re-authenticate with the current password first.
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { Stack, useRouter } from 'expo-router';
import { EmailAuthProvider, reauthenticateWithCredential, updatePassword } from 'firebase/auth';
import { useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import AuthInput from '../components/auth/AuthInput';
import { Brand } from '../constants/brand';
import { auth } from '../firebaseConfig';
import { appAlert } from '../lib/dialog';
import PasswordStrength, { MIN_PASSWORD, passwordProblem } from '../components/PasswordStrength';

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
    const pwError = passwordProblem(next, 'New password');
    if (pwError) e.next = pwError;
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
          appAlert('Could not change password', 'Something went wrong. Please try again in a moment.');
      }
    } finally {
      setSaving(false);
    }
  };


  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom', 'left', 'right']}>
      {/* No header bar: compact top row instead. */}
      <Stack.Screen options={{ headerShown: false }} />
      {Platform.OS !== 'web' && <LinearGradient colors={['#ECE6FF', '#F6E8F3', '#F1E8FA', '#E3ECFF']} locations={[0, 0.35, 0.65, 1]} style={StyleSheet.absoluteFill} pointerEvents="none" />}

      <View style={styles.topRow}>
        <TouchableOpacity style={styles.backRound} onPress={() => router.back()} hitSlop={8} accessibilityLabel="Back">
          <Ionicons name="arrow-back" size={20} color={INK} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.title} numberOfLines={1}>Change Password</Text>
          <Text style={styles.subtitle} numberOfLines={1}>Confirm the current one, then pick a new one</Text>
        </View>
      </View>

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          <View style={styles.card}>
            <AuthInput
              dense
              icon="lock-closed-outline"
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
            <View style={styles.divider} />
            <AuthInput
              ref={newRef}
              dense
              icon="key-outline"
              label="New password"
              placeholder={`At least ${MIN_PASSWORD} characters`}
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
              style={{ marginBottom: 8 }}
            />
            <PasswordStrength password={next} style={{ marginLeft: 2 }} />
            <AuthInput
              ref={confirmRef}
              dense
              icon="checkmark-done-outline"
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
              style={{ marginBottom: 0 }}
            />
          </View>

        </ScrollView>

        {/* Fixed button */}
        <View style={styles.footer}>
          <TouchableOpacity style={[styles.saveBtn, saving && { opacity: 0.7 }]} onPress={handleSave} disabled={saving} activeOpacity={0.85}>
            <LinearGradient colors={['#7B5CFA', '#5B3FD9']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.saveInner}>
              {saving ? <ActivityIndicator color="#fff" /> : (
                <>
                  <Ionicons name="checkmark-circle" size={19} color="#fff" />
                  <Text style={styles.saveText}>Update Password</Text>
                </>
              )}
            </LinearGradient>
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const INK = '#1F1A3D';
const MUTED = '#5B5678';
const LINE = '#E9E5F5';

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Platform.OS === 'web' ? Brand.canvas : '#F1ECFB' },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 20, paddingTop: 10, paddingBottom: 6 },
  backRound: {
    width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.85)', borderWidth: 1, borderColor: '#E6E1F7',
  },
  title: { fontSize: 22, fontWeight: '800', color: INK, letterSpacing: -0.5 },
  subtitle: { fontSize: 13, color: MUTED, marginTop: 1 },
  scroll: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 16 },
  card: { backgroundColor: '#FFFFFF', borderRadius: 22, padding: 14, borderWidth: 1, borderColor: LINE },
  divider: { height: 1, backgroundColor: LINE, marginBottom: 12, marginTop: 2 },
  footer: { paddingHorizontal: 20, paddingTop: 10, paddingBottom: 12, backgroundColor: Platform.OS === 'web' ? Brand.canvas : 'rgba(255,255,255,0.9)', borderTopWidth: 1, borderTopColor: LINE },
  saveBtn: { borderRadius: 18, shadowColor: '#5B3FD9', shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.3, shadowRadius: 14, elevation: 6 },
  saveInner: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 15, borderRadius: 18 },
  saveText: { color: '#fff', fontWeight: '800', fontSize: 16.5 },
});
