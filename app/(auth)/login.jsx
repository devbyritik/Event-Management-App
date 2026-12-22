import { Link, useRouter } from 'expo-router';
import { sendPasswordResetEmail, signInWithEmailAndPassword } from 'firebase/auth';
import { useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import AuthInput from '../../components/auth/AuthInput';
import LoginLayout, { LoginTheme } from '../../components/auth/LoginLayout';
import GradientButton from '../../components/auth/GradientButton';
import { auth } from '../../firebaseConfig';
import { appAlert } from '../../lib/dialog';
import { emailHasAccount, isValidEmail, normalizeEmail } from '../../lib/emailIndex';

// Friendly, generic messages for sign-in problems. Never shows Firebase's raw error text,
// and never says whether the ID or the password was the wrong part.
const loginErrorMessage = (code) => {
  switch (code) {
    case 'auth/too-many-requests':
      return { title: 'Too many attempts', message: 'For your security, sign-in is paused for a few minutes. Please try again later or reset your password.' };
    case 'auth/network-request-failed':
      return { title: 'No internet connection', message: 'Check your network connection and try again.' };
    case 'auth/user-disabled':
      return { title: 'Account disabled', message: 'This account has been disabled. Please contact your organisation admin.' };
    default: // wrong password, unknown user, invalid email / credential, etc.
      return { title: 'Login failed', message: 'The Institute ID / email or password you entered is incorrect. Please check and try again.' };
  }
};

// Accept either a full email (e.g. sysadmin@gmail.com) or an Institute ID
const toEmail = (id) => (id.includes('@') ? id : `${id}@techfest.app`);

export default function LoginScreen() {
  const router = useRouter();
  const passwordRef = useRef(null);

  const [instituteId, setInstituteId] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState({});
  const [loading, setLoading] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [focusedField, setFocusedField] = useState(null);

  const clearError = (field) => {
    if (errors[field]) setErrors((e) => ({ ...e, [field]: undefined }));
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
    try {
      await signInWithEmailAndPassword(auth, toEmail(id), password);
      router.replace('/(tabs)');
    } catch (error) {
      // Expected for wrong credentials — show a friendly dialog, don't log it as an app error.
      const { title, message } = loginErrorMessage(error?.code);
      appAlert(title, message, [{ text: 'Try again' }], { type: 'error' });
    } finally {
      setLoading(false);
    }
  };

  // --- Forgot password ---
  // 1. It must be a real email inbox (Institute-ID accounts use a made-up address).
  // 2. An account must exist for it in HeckFest.
  // 3. Then Firebase emails a reset link. The link opens Firebase's secure reset page; once the
  //    new password is saved the old one stops working, and phones still signed in with the
  //    old password are logged out (see context/Authcontext.jsx).
  const handleForgotPassword = async () => {
    const id = instituteId.trim();
    if (!id) {
      setErrors({ instituteId: 'Enter your email here first, then tap "Forgot password?"' });
      return;
    }
    if (!id.includes('@') || normalizeEmail(id).endsWith('@techfest.app')) {
      appAlert(
        'Reset not available',
        "Accounts that log in with an Institute ID don't have an email inbox, so a reset link can't be sent. Please ask your organisation admin to reset your password.",
        [{ text: 'OK' }],
        { type: 'info' }
      );
      return;
    }
    if (!isValidEmail(id)) {
      setErrors({ instituteId: 'Please enter a valid email address' });
      return;
    }
    const email = normalizeEmail(id);

    setResetting(true);
    try {
      if (!(await emailHasAccount(email))) {
        appAlert(
          'No account found',
          `We couldn't find a HeckFest account for ${email}. Check the spelling, or create a new account.`,
          [{ text: 'OK' }],
          { type: 'warning' }
        );
        return;
      }
      await sendPasswordResetEmail(auth, email);
      appAlert(
        'Reset link sent',
        `We've sent a password reset link to ${email}.\n\nOpen it, choose a new password, then come back and log in with the new password. The link expires in about an hour — check your spam folder if you don't see it.`,
        [{ text: 'OK' }],
        { type: 'success' }
      );
    } catch (error) {
      switch (error?.code) {
        case 'auth/too-many-requests':
          appAlert('Too many requests', 'Please wait a few minutes before asking for another link.', [{ text: 'OK' }], { type: 'warning' });
          break;
        case 'auth/network-request-failed':
        case 'unavailable':
          appAlert('No internet connection', 'Check your network connection and try again.', [{ text: 'OK' }], { type: 'error' });
          break;
        case 'auth/user-not-found':
          appAlert('No account found', `We couldn't find a HeckFest account for ${email}.`, [{ text: 'OK' }], { type: 'warning' });
          break;
        default:
          appAlert('Could not send link', 'Something went wrong. Please try again in a moment.', [{ text: 'OK' }], { type: 'error' });
      }
    } finally {
      setResetting(false);
    }
  };

  return (
    <LoginLayout
      heading="Login"
      typing={focusedField !== null}
      footer={(
        <View style={styles.footer}>
          <Text style={styles.footerText}>New to HeckFest? </Text>
          <Link href="/signup" replace asChild>
            <Pressable hitSlop={8} accessibilityRole="link">
              <Text style={styles.footerLink}>Create an account</Text>
            </Pressable>
          </Link>
        </View>
      )}
    >
      <AuthInput
        label="Email or Institute ID"
        icon="person-outline"
        placeholder="e.g. name@gmail.com"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="username"
        textContentType="username"
        returnKeyType="next"
        value={instituteId}
        onChangeText={(t) => { setInstituteId(t); clearError('instituteId'); }}
        onFocus={() => setFocusedField('id')}
        onBlur={() => setFocusedField((f) => (f === 'id' ? null : f))}
        onSubmitEditing={() => passwordRef.current?.focus()}
        submitBehavior="submit"
        error={errors.instituteId}
      />
      <AuthInput
        ref={passwordRef}
        label="Password"
        icon="lock-closed-outline"
        placeholder="Enter your password"
        secure
        autoCapitalize="none"
        autoComplete="password"
        textContentType="password"
        returnKeyType="go"
        value={password}
        onChangeText={(t) => { setPassword(t); clearError('password'); }}
        onFocus={() => setFocusedField('password')}
        onBlur={() => setFocusedField((f) => (f === 'password' ? null : f))}
        onSubmitEditing={handleLogin}
        error={errors.password}
        style={{ marginBottom: 2 }}
      />

      <Pressable onPress={handleForgotPassword} disabled={resetting} hitSlop={8} style={styles.forgot} accessibilityRole="button">
        <Text style={styles.forgotText}>{resetting ? 'Sending link…' : 'Forgot password?'}</Text>
      </Pressable>

      <GradientButton title="Log in" onPress={handleLogin} loading={loading} colors={LoginTheme.button} />
    </LoginLayout>
  );
}

const styles = StyleSheet.create({
  forgot: { alignSelf: 'flex-end', paddingVertical: 10, marginBottom: 14 },
  forgotText: { color: LoginTheme.violet, fontSize: 13.5, fontWeight: '700' },
  footer: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', flexWrap: 'wrap', paddingVertical: 6 },
  footerText: { color: LoginTheme.inkMuted, fontSize: 14 },
  footerLink: { color: LoginTheme.violet, fontSize: 14, fontWeight: '800' },
});
