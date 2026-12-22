// Create Account — System Admin creates Organisation Admins (and Heads);
// Organisation Admin creates Department Heads. Normal users sign up themselves.
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, Share, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import AuthInput from '../components/auth/AuthInput';
import ChipSelect from '../components/ChipSelect';
import OrgPicker from '../components/OrgPicker';
import { Brand, Radius, Shadow } from '../constants/brand';
import { ROLES, ROLE_META, isOrgAdmin } from '../constants/roles';
import { useAuth } from '../context/Authcontext';
import { createStaffAccount, creatableRoles } from '../lib/createAccount';
import { emailProblem, normalizeEmail } from '../lib/emailIndex';
import { useOrganization } from '../lib/organizations';
import { normalizeIndianMobile } from '../utils/phone';
import { appAlert } from '../lib/dialog';

export default function CreateAccountScreen() {
  const { user } = useAuth();
  const router = useRouter();
  const params = useLocalSearchParams();
  const roles = creatableRoles(user?.role);
  const orgLocked = isOrgAdmin(user?.role); // Org Admins create Heads only in their own organisation

  const idRef = useRef(null);
  const phoneRef = useRef(null);
  const passRef = useRef(null);

  const [role, setRole] = useState(roles[0] || ROLES.HEAD);
  const [fullName, setFullName] = useState('');
  const [instituteId, setInstituteId] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [department, setDepartment] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [created, setCreated] = useState(null);
  const [org, setOrg] = useState(() => (
    orgLocked ? { orgId: user?.orgId || '', orgName: user?.orgName || '', chosen: true }
      : params.orgId ? { orgId: String(params.orgId), orgName: String(params.orgName || ''), chosen: true }
        : { orgId: '', orgName: '', chosen: false }
  ));
  const orgDoc = useOrganization(org.orgId);
  const departments = orgDoc?.departments || [];

  if (orgLocked && !user?.orgId) {
    return (
      <View style={styles.centered}>
        <Ionicons name="business-outline" size={40} color={Brand.textSubtle} />
        <Text style={styles.emptyText}>Your account is not linked to an organisation yet. Ask the System Admin to assign you to one.</Text>
      </View>
    );
  }

  if (!roles.length) {
    return (
      <View style={styles.centered}>
        <Ionicons name="lock-closed-outline" size={40} color={Brand.textSubtle} />
        <Text style={styles.emptyText}>Only System Admins and Organisation Admins can create accounts.</Text>
      </View>
    );
  }

  const clear = (k) => errors[k] && setErrors((e) => ({ ...e, [k]: undefined }));

  const validate = () => {
    const next = {};
    if (fullName.trim().length < 2) next.fullName = 'Enter the full name';
    const emailError = emailProblem(instituteId);
    if (emailError) next.instituteId = emailError;
    if (!normalizeIndianMobile(phoneNumber)) next.phoneNumber = 'Enter a valid 10-digit mobile number';
    if (!org.orgId) next.org = 'Choose the organisation';
    if (role === ROLES.HEAD && !department) next.department = 'A Department Head needs a department';
    if (password.length < 6) next.password = 'At least 6 characters';
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleCreate = async () => {
    if (!validate()) return;
    setSaving(true);
    try {
      const { email, verificationSent } = await createStaffAccount({
        actor: user, fullName, instituteId, phoneNumber, department, role, password,
        orgId: org.orgId, orgName: orgDoc?.name || org.orgName,
      });
      setCreated({ name: fullName.trim(), loginId: email, email, role, password, orgName: orgDoc?.name || org.orgName, verificationSent });
    } catch (e) {
      if (e.code === 'auth/email-already-in-use') setErrors({ instituteId: 'An account with this email already exists' });
      else if (e.code === 'auth/invalid-email') setErrors({ instituteId: 'Enter a valid email address, e.g. name@gmail.com' });
      else if (e.code === 'app/phone-in-use') setErrors({ phoneNumber: e.message });
      else if (e.code === 'auth/weak-password') setErrors({ password: 'Password is too weak' });
      else if (e.code === 'auth/network-request-failed') appAlert('No connection', 'Check your internet and try again.');
      else appAlert('Could not create account', e.code?.startsWith('auth/') ? 'Something went wrong. Please try again.' : e.message);
    } finally {
      setSaving(false);
    }
  };

  const resetForm = () => {
    setCreated(null);
    setFullName(''); setInstituteId(''); setPhoneNumber(''); setDepartment(''); setPassword(''); setErrors({});
    if (!orgLocked && !params.orgId) setOrg({ orgId: '', orgName: '', chosen: false });
  };

  // ---------- Success view ----------
  if (created) {
    const m = ROLE_META[created.role];
    const shareText = `Your HeckFest ${m.label} account for ${created.orgName} is ready.\n\nLogin ID: ${created.loginId}\nPassword: ${created.password}\n\n${created.verificationSent ? `A verification link was also sent to ${created.loginId}. ` : ''}Please keep this password private.`;
    return (
      <SafeAreaView style={styles.container} edges={['bottom', 'left', 'right']}>
        <ScrollView contentContainerStyle={styles.scroll}>
          <View style={styles.successIcon}><Ionicons name="checkmark" size={36} color={Brand.success} /></View>
          <Text style={styles.successTitle}>Account created</Text>
          <Text style={styles.successSub}>{created.name} can now log in as {m.label}.</Text>
          <View style={styles.card}>
            {[['Login ID', created.loginId], ['Password', created.password], ['Role', m.label], ['Organisation', created.orgName]].map(([k, v]) => (
              <View key={k} style={styles.credRow}>
                <Text style={styles.credKey}>{k}</Text>
                <Text style={styles.credVal} selectable>{v}</Text>
              </View>
            ))}
          </View>
          <View style={styles.warn}>
            <Ionicons name="shield-outline" size={16} color={Brand.warning} />
            <Text style={styles.warnText}>Share these details privately. This password is not shown again.</Text>
          </View>
          <TouchableOpacity style={styles.primaryBtn} onPress={() => Share.share({ message: shareText })}>
            <Ionicons name="share-outline" size={18} color="#fff" />
            <Text style={styles.primaryText}>Share login details</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.secondaryBtn} onPress={resetForm}>
            <Text style={styles.secondaryText}>Create another account</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.linkBtn} onPress={() => router.back()}>
            <Text style={styles.linkText}>Done</Text>
          </TouchableOpacity>
        </ScrollView>
      </SafeAreaView>
    );
  }

  // ---------- Form ----------
  return (
    <SafeAreaView style={styles.container} edges={['bottom', 'left', 'right']}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <Text style={styles.title}>Create an Account</Text>
          <Text style={styles.subtitle}>
            {roles.includes(ROLES.ORGADMIN)
              ? 'As a System Admin you can create Organisation Admins and Department Heads for any organisation.'
              : `As an Organisation Admin you can create Department Heads for ${user?.orgName || 'your organisation'}.`}
            {' '}Students sign up on their own.
          </Text>

          <Text style={styles.sectionLabel}>ACCOUNT TYPE</Text>
          <View style={styles.card}>
            {roles.map((r) => {
              const m = ROLE_META[r];
              const active = role === r;
              return (
                <TouchableOpacity key={r} style={[styles.roleOption, active && styles.roleOptionActive]} onPress={() => setRole(r)} activeOpacity={0.8}>
                  <View style={[styles.roleIcon, { backgroundColor: m.bg }]}><Ionicons name={m.icon} size={18} color={m.color} /></View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.roleName}>{m.label}</Text>
                    <Text style={styles.roleDesc}>
                      {r === ROLES.ORGADMIN ? 'Approves events, creates Heads, manages roles' : 'Creates events, reviews department requests'}
                    </Text>
                  </View>
                  <Ionicons name={active ? 'radio-button-on' : 'radio-button-off'} size={20} color={active ? Brand.primary : Brand.placeholder} />
                </TouchableOpacity>
              );
            })}
          </View>

          <Text style={styles.sectionLabel}>DETAILS</Text>
          <View style={styles.card}>
            <AuthInput label="Full name" placeholder="e.g. Dr. Priya Mehta" autoCapitalize="words" value={fullName}
              onChangeText={(t) => { setFullName(t); clear('fullName'); }} error={errors.fullName}
              returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => idRef.current?.focus()} />
            <AuthInput ref={idRef} label="Email address (login ID)" placeholder="e.g. name@gmail.com" autoCapitalize="none" autoCorrect={false}
              keyboardType="email-address" autoComplete="email" textContentType="emailAddress"
              value={instituteId} onChangeText={(t) => { setInstituteId(t); clear('instituteId'); }} error={errors.instituteId}
              hint="Use their real inbox. We'll also email them a link to verify it."
              returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => phoneRef.current?.focus()} />
            <AuthInput ref={phoneRef} label="Phone number" placeholder="98765 43210" keyboardType="phone-pad" maxLength={16}
              value={phoneNumber} onChangeText={(t) => { setPhoneNumber(t); clear('phoneNumber'); }} error={errors.phoneNumber}
              returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => passRef.current?.focus()} />
            <AuthInput ref={passRef} label="Temporary password" placeholder="At least 6 characters" secure autoCapitalize="none"
              value={password} onChangeText={(t) => { setPassword(t); clear('password'); }} error={errors.password}
              hint="Share it with them privately." style={{ marginBottom: 4 }} />
          </View>

          <Text style={styles.sectionLabel}>ORGANISATION & DEPARTMENT</Text>
          <View style={styles.card}>
            <OrgPicker
              label="Organisation"
              allowExternal={false}
              disabled={orgLocked}
              value={org}
              error={errors.org}
              onChange={(o) => { setOrg(o); setDepartment(''); clear('org'); }}
            />
            <Text style={styles.deptLabel}>Department {role === ROLES.HEAD ? '(required)' : '(optional)'}</Text>
            {!org.orgId ? (
              <Text style={styles.deptHint}>Choose an organisation first.</Text>
            ) : departments.length ? (
              <ChipSelect size="sm" options={departments} value={department} onChange={(d) => { setDepartment(d === department ? '' : d); clear('department'); }} />
            ) : (
              <Text style={styles.deptHint}>This organisation has no departments yet — add them in Admin Panel → Organisations.</Text>
            )}
            {errors.department ? <Text style={styles.error}>{errors.department}</Text> : null}
          </View>

          <TouchableOpacity style={[styles.primaryBtn, saving && { opacity: 0.7 }]} onPress={handleCreate} disabled={saving} activeOpacity={0.85}>
            {saving ? <ActivityIndicator color="#fff" /> : (
              <>
                <Ionicons name="person-add" size={18} color="#fff" />
                <Text style={styles.primaryText}>Create {ROLE_META[role].label}</Text>
              </>
            )}
          </TouchableOpacity>
          <Text style={styles.footNote}>They will log in with {instituteId.trim() ? normalizeEmail(instituteId) : 'their email'}.</Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Brand.canvas },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: Brand.canvas },
  emptyText: { fontSize: 15, color: Brand.textMuted, marginTop: 12, textAlign: 'center' },
  scroll: { padding: 20, paddingBottom: 40 },
  title: { fontSize: 26, fontWeight: '800', color: Brand.text, letterSpacing: -0.4 },
  subtitle: { fontSize: 14, color: Brand.textSubtle, marginTop: 4, marginBottom: 20, lineHeight: 20 },
  sectionLabel: { fontSize: 11.5, fontWeight: '800', color: Brand.textSubtle, letterSpacing: 1.2, marginBottom: 8, marginLeft: 4 },
  card: { backgroundColor: Brand.surface, borderRadius: Radius.lg, padding: 16, marginBottom: 20, borderWidth: 1, borderColor: Brand.border, ...Shadow.sm },
  roleOption: { flexDirection: 'row', alignItems: 'center', padding: 12, borderRadius: Radius.md, borderWidth: 1.5, borderColor: Brand.border, marginBottom: 8 },
  roleOptionActive: { borderColor: Brand.primary, backgroundColor: Brand.primarySoft },
  roleIcon: { width: 38, height: 38, borderRadius: 11, alignItems: 'center', justifyContent: 'center', marginRight: 12 },
  roleName: { fontSize: 15, fontWeight: '700', color: Brand.text },
  roleDesc: { fontSize: 12.5, color: Brand.textSubtle, marginTop: 1 },
  error: { color: Brand.error, fontSize: 12.5, marginTop: 8 },
  deptLabel: { fontSize: 13, fontWeight: '600', color: Brand.text, marginBottom: 8 },
  deptHint: { fontSize: 13, color: Brand.textSubtle },
  primaryBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', backgroundColor: Brand.primary, paddingVertical: 16, borderRadius: Radius.md, ...Shadow.md, shadowColor: Brand.primary },
  primaryText: { color: '#fff', fontWeight: '700', fontSize: 16, marginLeft: 8 },
  secondaryBtn: { alignItems: 'center', paddingVertical: 14, borderRadius: Radius.md, backgroundColor: Brand.primarySoft, marginTop: 10 },
  secondaryText: { color: Brand.primary, fontWeight: '700', fontSize: 15 },
  linkBtn: { alignItems: 'center', paddingVertical: 14 },
  linkText: { color: Brand.textMuted, fontWeight: '700', fontSize: 15 },
  footNote: { textAlign: 'center', color: Brand.textSubtle, fontSize: 12, marginTop: 10 },
  successIcon: { alignSelf: 'center', width: 76, height: 76, borderRadius: 38, backgroundColor: Brand.successSoft, alignItems: 'center', justifyContent: 'center', marginTop: 10 },
  successTitle: { fontSize: 24, fontWeight: '800', color: Brand.text, textAlign: 'center', marginTop: 14 },
  successSub: { fontSize: 14.5, color: Brand.textMuted, textAlign: 'center', marginTop: 4, marginBottom: 20 },
  credRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: Brand.border },
  credKey: { fontSize: 13.5, color: Brand.textSubtle, fontWeight: '600' },
  credVal: { fontSize: 15, color: Brand.text, fontWeight: '700', flexShrink: 1, textAlign: 'right', marginLeft: 12 },
  warn: { flexDirection: 'row', alignItems: 'center', backgroundColor: Brand.warningSoft, padding: 12, borderRadius: Radius.md, marginBottom: 16 },
  warnText: { flex: 1, marginLeft: 8, color: Brand.warning, fontWeight: '600', fontSize: 13 },
});
