// Change Password, confirmed through the person's inbox.
//   1. They type their current password (so an unlocked phone is not enough).
//   2. Firebase emails them a link; the new password is chosen on the page it opens.
//   3. Firebase then ends every login of the account, and the app asks to log in again
//      (verifySession in context/Authcontext.jsx).
// The app itself never sets a password: there is no updatePassword() anywhere, keep it that way.
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { Stack, useRouter } from 'expo-router';
import { EmailAuthProvider, reauthenticateWithCredential, sendPasswordResetEmail } from 'firebase/auth';
import { useEffect, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import AuthInput from '../components/auth/AuthInput';
import { Brand } from '../constants/brand';
import { auth } from '../firebaseConfig';
import { appAlert } from '../lib/dialog';

const WAIT = 60; // seconds before another link can be asked for

export default function ChangePasswordScreen() {
  const router = useRouter();
  const [email] = useState(() => auth.currentUser?.email || '');
  const [current, setCurrent] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [wait, setWait] = useState(0);

  useEffect(() => {
    if (wait <= 0) return undefined;
    const t = setTimeout(() => setWait((n) => n - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  const sendLink = async () => {
    if (busy || wait > 0) return;
    const me = auth.currentUser;
    if (!me?.email) {
      appAlert('Not signed in', 'Please log in again and retry.');
      return;
    }
    if (!sent && !current) {
      setError('Enter your current password');
      return;
    }
    setBusy(true);
    try {
      if (!sent) await reauthenticateWithCredential(me, EmailAuthProvider.credential(me.email, current));
      await sendPasswordResetEmail(auth, me.email);
      setCurrent('');
      setSent(true);
      setWait(WAIT);
    } catch (e) {
      switch (e?.code) {
        case 'auth/wrong-password':
        case 'auth/invalid-credential':
        case 'auth/invalid-login-credentials':
          setError('Current password is incorrect');
          break;
        case 'auth/too-many-requests':
        case 'auth/quota-exceeded':
          appAlert('Too many attempts', 'Please wait a few minutes and try again.');
          break;
        case 'auth/network-request-failed':
          appAlert('No connection', 'Check your internet connection and try again.');
          break;
        default:
          console.warn('Password link:', e?.code || e?.message);
          appAlert('Could not send the link', 'Something went wrong. Please try again in a moment.');
      }
    } finally {
      setBusy(false);
    }
  };

  const off = busy || wait > 0;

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
          <Text style={styles.subtitle} numberOfLines={1}>{sent ? 'One more step, in your inbox' : 'We confirm it is you by email'}</Text>
        </View>
      </View>

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          {sent ? (
            <View style={[styles.card, styles.sent]} accessibilityLiveRegion="polite">
              <View style={styles.mailIcon}><Ionicons name="mail-open-outline" size={28} color={Brand.primary} /></View>
              <Text style={styles.sentTitle}>Check your inbox</Text>
              <Text style={[styles.body, { textAlign: 'center' }]}>We sent a link to <Text style={styles.email}>{email}</Text>. Open it and choose your new password there.</Text>
              <Text style={[styles.body, { textAlign: 'center' }]}>After that you are logged out on all devices. Log in with the new password.</Text>
              <Text style={styles.small}>No email? Look in your spam folder too.</Text>
            </View>
          ) : (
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
                onChangeText={(t) => { setCurrent(t); if (error) setError(''); }}
                error={error}
                returnKeyType="send"
                onSubmitEditing={sendLink}
                style={{ marginBottom: 12 }}
              />
              <Text style={styles.body}>We will send a link to <Text style={styles.email}>{email}</Text>. You choose the new password there.</Text>
            </View>
          )}
        </ScrollView>

        {/* Fixed button */}
        <View style={styles.footer}>
          <TouchableOpacity style={[styles.saveBtn, off && { opacity: 0.6 }]} onPress={sendLink} disabled={off} activeOpacity={0.85} accessibilityRole="button">
            <LinearGradient colors={['#7B5CFA', '#5B3FD9']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.saveInner}>
              {busy ? <ActivityIndicator color="#fff" /> : (
                <>
                  <Ionicons name="mail-outline" size={19} color="#fff" />
                  <Text style={styles.saveText}>{!sent ? 'Send link to my email' : wait > 0 ? `Send again in ${wait}s` : 'Send again'}</Text>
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
  body: { fontSize: 14, lineHeight: 21, color: MUTED },
  email: { color: INK, fontWeight: '700' },
  sent: { alignItems: 'center', gap: 10, paddingVertical: 26, paddingHorizontal: 20 },
  mailIcon: { width: 60, height: 60, borderRadius: 30, alignItems: 'center', justifyContent: 'center', backgroundColor: Brand.primarySoft },
  sentTitle: { fontSize: 19, fontWeight: '800', color: INK },
  small: { fontSize: 13, color: MUTED, textAlign: 'center' },
  footer: { paddingHorizontal: 20, paddingTop: 10, paddingBottom: 12, backgroundColor: Platform.OS === 'web' ? Brand.canvas : 'rgba(255,255,255,0.9)', borderTopWidth: 1, borderTopColor: LINE },
  saveBtn: { borderRadius: 18, shadowColor: '#5B3FD9', shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.3, shadowRadius: 14, elevation: 6 },
  saveInner: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 15, borderRadius: 18 },
  saveText: { color: '#fff', fontWeight: '800', fontSize: 16.5 },
});
