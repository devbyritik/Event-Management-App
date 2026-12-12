import { Link, useRouter } from 'expo-router';
import { sendPasswordResetEmail, signInWithEmailAndPassword } from 'firebase/auth';
import { useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import AuthInput from '../../components/auth/AuthInput';
import AuthLayout from '../../components/auth/AuthLayout';
import GradientButton from '../../components/auth/GradientButton';
import { Brand } from '../../constants/brand';
import { auth } from '../../firebaseConfig';
import { appAlert } from '../../lib/dialog';

// Accept either a full email (e.g. sysadmin@gmail.com) or an Institute ID
const toEmail = (id) => (id.includes('@') ? id : `${id}@techfest.app`);

export default function LoginScreen() {
  const router = useRouter();
  const passwordRef = useRef(null);

  const [instituteId, setInstituteId] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [loading, setLoading] = useState(false);
  const [resetting, setResetting] = useState(false);

  const clearError = (field) => {
    if (errors[field]) setErrors((e) => ({ ...e, [field]: undefined }));
    if (formError) setFormError('');
  };

  // --- Login ---
  const handleLogin = async () => {
    const id = instituteId.trim();
    const next = {};
    if (!id) next.instituteId = 'Enter your Institute ID or email';
    if (!password) next.password = 'Enter your password';
    setErrors(next);
    if (Object.keys(next).length) return;

    setLoading(true);
    setFormError('');
    try {
      await signInWithEmailAndPassword(auth, toEmail(id), password);
      router.replace('/(tabs)');
    } catch (error) {
      console.error('Login error:', error);
      if (error.code === 'auth/too-many-requests') {
        setFormError('Too many failed attempts. Please wait a few minutes and try again.');
      } else if (error.code === 'auth/network-request-failed') {
        setFormError('No internet connection. Check your network and try again.');
      } else {
        setFormError('Incorrect Institute ID / email or password.');
      }
    } finally {
      setLoading(false);
    }
  };

  // --- Forgot password ---
  // Only works for accounts with a real email inbox. Institute-ID accounts use a
  // made-up "@techfest.app" address that can't receive mail, so send them to an admin.
  const handleForgotPassword = async () => {
    const id = instituteId.trim();
    if (!id) {
      setErrors({ instituteId: 'Enter your email here first, then tap "Forgot password?"' });
      return;
    }
    const email = toEmail(id);
    if (email.toLowerCase().endsWith('@techfest.app')) {
      appAlert(
        'Contact an admin',
        "Accounts created with an Institute ID don't have a real email inbox, so we can't send a reset link. Please ask an event admin to reset your account."
      );
      return;
    }

    setResetting(true);
    try {
      await sendPasswordResetEmail(auth, email);
    } catch (error) {
      if (error.code === 'auth/invalid-email') {
        setErrors({ instituteId: 'Please enter a valid email address' });
        return;
      }
      if (error.code === 'auth/too-many-requests') {
        appAlert('Too many requests', 'Please wait a few minutes before trying again.');
        return;
      }
      if (error.code === 'auth/network-request-failed') {
        appAlert('Network error', 'Check your internet connection and try again.');
        return;
      }
      // Other errors (e.g. user-not-found) fall through to the generic message
      // so we don't reveal which emails have accounts.
      console.error('Password reset error:', error);
    } finally {
      setResetting(false);
    }
    appAlert('Check your email', `If an account exists for ${email}, a password reset link has been sent. Check your inbox and spam folder.`);
  };

  return (
    <AuthLayout heading="Welcome back" subheading="Log in to continue to HeckFest.">
      <AuthInput
        label="Institute ID or email"
        placeholder="e.g. 23128410036"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="username"
        textContentType="username"
        returnKeyType="next"
        value={instituteId}
        onChangeText={(t) => { setInstituteId(t); clearError('instituteId'); }}
        onSubmitEditing={() => passwordRef.current?.focus()}
        submitBehavior="submit"
        error={errors.instituteId}
      />
      <AuthInput
        ref={passwordRef}
        label="Password"
        placeholder="Enter your password"
        secure
        autoCapitalize="none"
        autoComplete="password"
        textContentType="password"
        returnKeyType="go"
        value={password}
        onChangeText={(t) => { setPassword(t); clearError('password'); }}
        onSubmitEditing={handleLogin}
        error={errors.password}
        style={{ marginBottom: 6 }}
      />

      <Pressable onPress={handleForgotPassword} disabled={resetting} hitSlop={8} style={styles.forgot}>
        <Text style={styles.forgotText}>{resetting ? 'Sending link…' : 'Forgot password?'}</Text>
      </Pressable>

      {formError ? (
        <Animated.View entering={FadeIn.duration(200)} style={styles.formError}>
          <Text style={styles.formErrorText}>{formError}</Text>
        </Animated.View>
      ) : null}

      <GradientButton title="Log in" onPress={handleLogin} loading={loading} />

      <View style={styles.footer}>
        <Text style={styles.footerText}>New to HeckFest? </Text>
        <Link href="/signup" replace asChild>
          <Pressable hitSlop={8}>
            <Text style={styles.footerLink}>Create an account</Text>
          </Pressable>
        </Link>
      </View>
    </AuthLayout>
  );
}

const styles = StyleSheet.create({
  forgot: { alignSelf: 'flex-end', paddingVertical: 8, marginBottom: 16 },
  forgotText: { color: Brand.primary, fontSize: 13.5, fontWeight: '600' },
  formError: {
    backgroundColor: Brand.errorBg,
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 14,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: Brand.errorSoft,
  },
  formErrorText: { color: Brand.error, fontSize: 13.5 },
  footer: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', marginTop: 28, flexWrap: 'wrap' },
  footerText: { color: Brand.textMuted, fontSize: 14 },
  footerLink: { color: Brand.primary, fontSize: 14, fontWeight: '700' },
});
