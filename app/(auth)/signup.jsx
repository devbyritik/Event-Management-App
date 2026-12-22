import { Link, useRouter } from 'expo-router';
import { createUserWithEmailAndPassword, sendEmailVerification } from 'firebase/auth';
import { doc, setDoc } from 'firebase/firestore';
import { useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import AuthInput from '../../components/auth/AuthInput';
import ChipSelect from '../../components/ChipSelect';
import OrgPicker from '../../components/OrgPicker';
import LoginLayout, { LoginTheme } from '../../components/auth/LoginLayout';
import GradientButton from '../../components/auth/GradientButton';
import { Brand } from '../../constants/brand';
import { useAuth } from '../../context/Authcontext';
import { auth, db } from '../../firebaseConfig';
import { normalizeIndianMobile } from '../../utils/phone';
import { emailProblem, normalizeEmail } from '../../lib/emailIndex';
import { nameSearchFields } from '../../lib/userSearch';

// 0-4 score used for the strength meter
const passwordScore = (pw) => {
  if (!pw) return 0;
  let score = 0;
  if (pw.length >= 8) score++;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) score++;
  if (/\d/.test(pw)) score++;
  if (/[^A-Za-z0-9]/.test(pw)) score++;
  return pw.length < 6 ? Math.min(score, 1) : Math.max(score, 1);
};
const STRENGTH = [
  { label: '',       color: Brand.border },
  { label: 'WEAK',   color: Brand.error },
  { label: 'FAIR',   color: Brand.warning },
  { label: 'GOOD',   color: Brand.info },
  { label: 'STRONG', color: Brand.success },
];

const StrengthMeter = ({ password }) => {
  if (!password) return null;
  const score = passwordScore(password);
  const { label, color } = STRENGTH[score];
  return (
    <View style={styles.meterRow}>
      <View style={styles.meterBars}>
        {[1, 2, 3, 4].map((i) => (
          <View key={i} style={[styles.meterBar, { backgroundColor: i <= score ? color : Brand.border }]} />
        ))}
      </View>
      <Text style={[styles.meterLabel, { color }]}>{label}</Text>
    </View>
  );
};

export default function SignUpScreen() {
  const router = useRouter();
  const { refreshUserData, startSignupVerification } = useAuth();
  const idRef = useRef(null);
  const phoneRef = useRef(null);
  const passwordRef = useRef(null);
  const confirmRef = useRef(null);

  const [fullName, setFullName] = useState('');
  const [instituteId, setInstituteId] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [org, setOrg] = useState({ orgId: '', orgName: '', chosen: false, departments: [] });
  const [department, setDepartment] = useState('');
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [loading, setLoading] = useState(false);
  const [focusedField, setFocusedField] = useState(null);

  const update = (setter, field) => (text) => {
    setter(text);
    if (errors[field]) setErrors((e) => ({ ...e, [field]: undefined }));
    if (formError) setFormError('');
  };

  const validate = () => {
    const next = {};
    if (fullName.trim().length < 2) next.fullName = 'Enter your full name';
    const emailError = emailProblem(instituteId);
    if (emailError) next.instituteId = emailError;
    if (!normalizeIndianMobile(phoneNumber)) next.phoneNumber = 'Enter a valid 10-digit mobile number';
    if (!org.chosen) next.org = 'Choose your organisation, or pick "Other"';
    else if (org.orgId && !department) next.department = 'Choose your department';
    if (password.length < 6) next.password = 'Password must be at least 6 characters';
    if (!confirmPassword) next.confirmPassword = 'Re-enter your password';
    else if (password !== confirmPassword) next.confirmPassword = "Passwords don't match";
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSignUp = async () => {
    if (!validate()) return;

    setLoading(true);
    setFormError('');
    try {
      // The login ID is the user's real email; right after sign-up they verify it
      // (the Verify Email screen) before entering the app.
      const email = normalizeEmail(instituteId);
      const { user } = await createUserWithEmailAndPassword(auth, email, password);
      startSignupVerification(user.uid);
      await sendEmailVerification(user).catch((e) => console.warn('Verification email failed:', e?.code));

      // Everyone signs up as a normal user. Admins are promoted by an existing admin
      // (Admin Panel > Manage Admins) or in the Firebase console. Firestore rules
      // reject any sign-up that tries to set role to anything other than 'user'.
      await setDoc(doc(db, 'users', user.uid), {
        uid: user.uid,
        fullName: fullName.trim(),
        ...nameSearchFields(fullName),
        instituteId: '',
        email,
        requiresEmailVerification: true,
        phoneNumber: normalizeIndianMobile(phoneNumber),
        orgId: org.orgId,
        orgName: org.orgId ? org.orgName : '',
        department: org.orgId ? department : '',
        role: 'user',
      });

      await refreshUserData();
      router.replace('/verifyEmail');
    } catch (error) {
      if (error.code === 'auth/email-already-in-use') {
        setErrors({ instituteId: 'An account with this email already exists. Please log in.' });
      } else if (error.code === 'auth/invalid-email') {
        setErrors({ instituteId: 'Enter a valid email address, e.g. name@gmail.com' });
      } else if (error.code === 'auth/network-request-failed') {
        setFormError('No internet connection. Check your network and try again.');
      } else if (error.code === 'auth/weak-password') {
        setErrors({ password: 'Password is too weak. Use at least 6 characters.' });
      } else {
        // Never show Firebase's raw error text to the user.
        setFormError('We couldn\'t create your account right now. Please check your details and try again.');
      }
    } finally {
      setLoading(false);
    }
  };

  // Pause the login-style background animation while a field is focused.
  const focusProps = (name) => ({
    onFocus: () => setFocusedField(name),
    onBlur: () => setFocusedField((f) => (f === name ? null : f)),
  });

  return (
    <LoginLayout
      heading="Create Account"
      compact
      typing={focusedField !== null}
      footer={(
        <View style={styles.footer}>
          <Text style={styles.footerText}>Already have an account? </Text>
          <Link href="/login" replace asChild>
            <Pressable hitSlop={8} accessibilityRole="link">
              <Text style={styles.footerLink}>Log in</Text>
            </Pressable>
          </Link>
        </View>
      )}
    >
      <AuthInput
        dense
        label="Full name"
        icon="person-outline"
        placeholder="e.g. Aarav Sharma"
        autoCapitalize="words"
        autoComplete="name"
        textContentType="name"
        returnKeyType="next"
        value={fullName}
        onChangeText={update(setFullName, 'fullName')}
        {...focusProps('name')}
        onSubmitEditing={() => idRef.current?.focus()}
        submitBehavior="submit"
        error={errors.fullName}
      />
      <AuthInput
        dense
        ref={idRef}
        label="Email address"
        icon="mail-outline"
        placeholder="e.g. name@gmail.com"
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="email-address"
        autoComplete="email"
        textContentType="emailAddress"
        hint="We'll send a link to verify it."
        returnKeyType="next"
        value={instituteId}
        onChangeText={update(setInstituteId, 'instituteId')}
        {...focusProps('email')}
        onSubmitEditing={() => phoneRef.current?.focus()}
        submitBehavior="submit"
        error={errors.instituteId}
      />
      <AuthInput
        dense
        ref={phoneRef}
        label="Phone number"
        icon="call-outline"
        placeholder="98765 43210"
        keyboardType="phone-pad"
        autoComplete="tel"
        textContentType="telephoneNumber"
        maxLength={16}
        returnKeyType="next"
        value={phoneNumber}
        onChangeText={update(setPhoneNumber, 'phoneNumber')}
        {...focusProps('phone')}
        onSubmitEditing={() => passwordRef.current?.focus()}
        submitBehavior="submit"
        error={errors.phoneNumber}
      />
      <View style={styles.deptBlock}>
        <OrgPicker
          label="College / Organisation"
          placeholder="Choose your organisation"
          value={org}
          error={errors.org}
          onChange={(o) => { setOrg(o); setDepartment(''); setErrors((e) => ({ ...e, org: undefined, department: undefined })); }}
        />
        {org.orgId ? (
          <>
            <Text style={styles.deptLabel}>Department</Text>
            {org.departments?.length ? (
              <ChipSelect
                size="sm"
                options={org.departments}
                value={department}
                onChange={(d) => { setDepartment(d); if (errors.department) setErrors((e) => ({ ...e, department: undefined })); }}
              />
            ) : (
              <Text style={styles.deptHint}>This organisation has no departments yet. Ask its admin to add them.</Text>
            )}
            {errors.department ? <Text style={styles.deptError}>{errors.department}</Text> : null}
          </>
        ) : org.chosen ? (
          <Text style={styles.deptHint}>You can still join events from every organisation.</Text>
        ) : null}
      </View>
      <AuthInput
        dense
        ref={passwordRef}
        label="Password"
        icon="lock-closed-outline"
        placeholder="At least 6 characters"
        secure
        autoCapitalize="none"
        autoComplete="new-password"
        textContentType="newPassword"
        returnKeyType="next"
        value={password}
        onChangeText={update(setPassword, 'password')}
        {...focusProps('password')}
        onSubmitEditing={() => confirmRef.current?.focus()}
        submitBehavior="submit"
        error={errors.password}
        style={{ marginBottom: password && !errors.password ? 8 : 12 }}
      />
      {!errors.password ? <StrengthMeter password={password} /> : null}
      <AuthInput
        dense
        ref={confirmRef}
        label="Confirm password"
        icon="shield-checkmark-outline"
        placeholder="Re-enter your password"
        secure
        autoCapitalize="none"
        autoComplete="new-password"
        textContentType="newPassword"
        returnKeyType="go"
        value={confirmPassword}
        onChangeText={update(setConfirmPassword, 'confirmPassword')}
        {...focusProps('confirm')}
        onSubmitEditing={handleSignUp}
        error={errors.confirmPassword}
        style={{ marginBottom: 16 }}
      />

      {formError ? (
        <Animated.View entering={FadeIn.duration(200)} style={styles.formError}>
          <Text style={styles.formErrorText}>{formError}</Text>
        </Animated.View>
      ) : null}

      <GradientButton title="Create account" onPress={handleSignUp} loading={loading} colors={LoginTheme.button} />
    </LoginLayout>
  );
}

const styles = StyleSheet.create({
  deptBlock: { marginBottom: 8 },
  deptLabel: { fontSize: 13, fontWeight: '600', color: Brand.text, marginBottom: 10 },
  deptHint: { fontSize: 12.5, color: Brand.textSubtle, marginTop: -6, lineHeight: 18 },
  deptError: { color: Brand.error, fontSize: 12.5, marginTop: 8, marginLeft: 2 },
  meterRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 12, marginLeft: 2 },
  meterBars: { flexDirection: 'row', flex: 1, gap: 4 },
  meterBar: { flex: 1, height: 4, borderRadius: 2 },
  meterLabel: { fontSize: 11, fontWeight: '700', marginLeft: 12, minWidth: 48, textAlign: 'right', letterSpacing: 1.2 },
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
  footer: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', flexWrap: 'wrap', paddingVertical: 6 },
  footerText: { color: LoginTheme.inkMuted, fontSize: 14 },
  footerLink: { color: LoginTheme.violet, fontSize: 14, fontWeight: '800' },
});
