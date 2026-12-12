// Verify your email — shown to new accounts until they click the link in the verification
// email. A real, verified inbox is required to use HeckFest (and to reset the password later).
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { signOut } from 'firebase/auth';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import AuthLayout from '../components/auth/AuthLayout';
import GradientButton from '../components/auth/GradientButton';
import { Brand, Radius } from '../constants/brand';
import { useAuth } from '../context/Authcontext';
import { auth } from '../firebaseConfig';
import { appAlert } from '../lib/dialog';

const RESEND_WAIT = 60; // seconds between "Resend" taps

export default function VerifyEmailScreen() {
  const router = useRouter();
  const { user, needsEmailVerification, recheckEmailVerified, resendVerificationEmail } = useAuth();
  const [checking, setChecking] = useState(false);
  const [sending, setSending] = useState(false);
  const [wait, setWait] = useState(RESEND_WAIT); // the first email was just sent
  const email = user?.email || auth.currentUser?.email || 'your email';

  // Count down until "Resend" is allowed again.
  useEffect(() => {
    if (wait <= 0) return undefined;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  // Verified (e.g. after returning from the mail app) → into the app.
  useEffect(() => {
    if (user && !needsEmailVerification) router.replace('/(tabs)');
  }, [user, needsEmailVerification, router]);

  const check = async () => {
    setChecking(true);
    try {
      const ok = await recheckEmailVerified();
      if (!ok) {
        appAlert(
          'Not verified yet',
          `We haven't seen the verification for ${email} yet. Open the email we sent and tap the link, then try again.`,
          [{ text: 'OK' }],
          { type: 'warning' }
        );
      }
    } catch (e) {
      appAlert(
        e?.code === 'auth/network-request-failed' ? 'No internet connection' : 'Could not check',
        e?.code === 'auth/network-request-failed' ? 'Check your network connection and try again.' : 'Please try again in a moment.',
        [{ text: 'OK' }],
        { type: 'error' }
      );
    } finally {
      setChecking(false);
    }
  };

  const resend = async () => {
    if (wait > 0 || sending) return;
    setSending(true);
    try {
      await resendVerificationEmail();
      setWait(RESEND_WAIT);
      appAlert('Email sent', `A new verification link was sent to ${email}. Check your inbox and spam folder.`, [{ text: 'OK' }], { type: 'success' });
    } catch (e) {
      appAlert(
        e?.code === 'auth/too-many-requests' ? 'Please wait' : 'Could not send email',
        e?.code === 'auth/too-many-requests'
          ? 'Too many emails were requested. Please wait a few minutes and try again.'
          : 'Please check your connection and try again.',
        [{ text: 'OK' }],
        { type: 'error' }
      );
    } finally {
      setSending(false);
    }
  };

  const switchAccount = async () => {
    await signOut(auth).catch(() => {});
    router.replace('/login');
  };

  return (
    <AuthLayout heading="Verify your email" subheading="One last step to keep your account secure.">
      <View style={styles.card}>
        <View style={styles.icon}><Ionicons name="mail-unread-outline" size={30} color={Brand.primary} /></View>
        <Text style={styles.text}>We sent a verification link to</Text>
        <Text style={styles.email} numberOfLines={1}>{email}</Text>
        <Text style={styles.small}>Open the email and tap the link, then come back here. Can&apos;t find it? Check your spam or promotions folder.</Text>
      </View>

      <GradientButton title="I've verified my email" onPress={check} loading={checking} />

      <Pressable onPress={resend} disabled={wait > 0 || sending} style={styles.linkRow} hitSlop={8}>
        <Ionicons name="refresh" size={15} color={wait > 0 ? Brand.placeholder : Brand.primary} />
        <Text style={[styles.link, wait > 0 && { color: Brand.placeholder }]}>
          {sending ? 'Sending…' : wait > 0 ? `Resend email in ${wait}s` : 'Resend verification email'}
        </Text>
      </Pressable>

      <Pressable onPress={switchAccount} style={styles.linkRow} hitSlop={8}>
        <Ionicons name="log-out-outline" size={15} color={Brand.textMuted} />
        <Text style={[styles.link, { color: Brand.textMuted }]}>Use a different account</Text>
      </Pressable>
    </AuthLayout>
  );
}

const styles = StyleSheet.create({
  card: { alignItems: 'center', padding: 18, borderRadius: Radius.lg, backgroundColor: Brand.primarySoft, marginBottom: 20 },
  icon: { width: 60, height: 60, borderRadius: 30, backgroundColor: Brand.surface, alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  text: { fontSize: 14, color: Brand.textMuted },
  email: { fontSize: 16, fontWeight: '800', color: Brand.text, marginTop: 2, maxWidth: '100%' },
  small: { fontSize: 12.5, color: Brand.textSubtle, textAlign: 'center', marginTop: 10, lineHeight: 18 },
  linkRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 16 },
  link: { fontSize: 14, fontWeight: '700', color: Brand.primary },
});
