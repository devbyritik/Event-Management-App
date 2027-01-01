// Create Account — System Admin creates Organisation Admins (and Heads);
// Organisation Admin creates Department Heads. Normal users sign up themselves.
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, Share, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import AuthInput from '../components/auth/AuthInput';
import DepartmentPicker from '../components/DepartmentPicker';
import OrgPicker from '../components/OrgPicker';
import PasswordStrength, { isPasswordRefused, MIN_PASSWORD, passwordProblem } from '../components/PasswordStrength';
import { Brand, Radius } from '../constants/brand';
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
  const departments = (orgDoc?.id === org.orgId && orgDoc?.departments) || [];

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
    else if (role === ROLES.HEAD && !departments.includes(department)) next.department = 'Choose a department of this organisation';
    const pwError = passwordProblem(password);
    if (pwError) next.password = pwError;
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
      else if (isPasswordRefused(e.code)) setErrors({ password: 'This password is not strong enough. Try a longer one.' });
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

  const orgName = orgDoc?.name || org.orgName;
  const orgPreset = orgLocked || !!params.orgId;
  const pickRole = (r) => {
    setRole(r);
    // Organisation Admins don't belong to a department.
    if (r !== ROLES.HEAD) { setDepartment(''); clear('department'); }
  };

  const top = (title, subtitle) => (
    <>
      {/* No header bar: compact top row instead. */}
      <Stack.Screen options={{ headerShown: false }} />
      {Platform.OS !== 'web' && <LinearGradient colors={['#ECE6FF', '#F6E8F3', '#F1E8FA', '#E3ECFF']} locations={[0, 0.35, 0.65, 1]} style={StyleSheet.absoluteFill} pointerEvents="none" />}
      <View style={styles.topRow}>
        <TouchableOpacity style={styles.backRound} onPress={() => router.back()} hitSlop={8} accessibilityLabel="Back">
          <Ionicons name="arrow-back" size={20} color={INK} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.title} numberOfLines={1}>{title}</Text>
          <Text style={styles.subtitle} numberOfLines={1}>{subtitle}</Text>
        </View>
      </View>
    </>
  );

  // ---------- Success view ----------
  if (created) {
    const m = ROLE_META[created.role];
    const shareText = `Your HeckFest ${m.label} account for ${created.orgName} is ready.\n\nLogin ID: ${created.loginId}\nPassword: ${created.password}\n\n${created.verificationSent ? `A verification link was also sent to ${created.loginId}. ` : ''}Please keep this password private.`;
    return (
      <SafeAreaView style={styles.container} edges={['top', 'bottom', 'left', 'right']}>
        {top('Create Account', `${m.label} · ${created.orgName}`)}
        <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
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
          <TouchableOpacity style={styles.saveBtn} onPress={() => Share.share({ message: shareText })} activeOpacity={0.85}>
            <LinearGradient colors={['#7B5CFA', '#5B3FD9']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.saveInner}>
              <Ionicons name="share-outline" size={18} color="#fff" />
              <Text style={styles.saveText}>Share login details</Text>
            </LinearGradient>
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
    <SafeAreaView style={styles.container} edges={['top', 'bottom', 'left', 'right']}>
      {top('Create Account', roles.includes(ROLES.ORGADMIN) ? 'Add an Organisation Admin or Head' : 'Add a Department Head')}
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          {roles.length > 1 ? (
            <>
              <Text style={styles.sectionLabel}>Account type</Text>
              <View style={styles.card}>
                {roles.map((r, i) => {
                  const m = ROLE_META[r];
                  const active = role === r;
                  return (
                    <TouchableOpacity key={r} style={[styles.roleOption, active && styles.roleOptionActive, i === roles.length - 1 && { marginBottom: 0 }]} onPress={() => pickRole(r)} activeOpacity={0.8}>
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
            </>
          ) : null}

          <Text style={styles.sectionLabel}>Details</Text>
          <View style={styles.card}>
            {orgPreset ? (
              <View style={styles.orgLine}>
                <View style={styles.orgIcon}><Ionicons name="business" size={16} color={Brand.primary} /></View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.orgKey}>Organisation</Text>
                  <Text style={styles.orgName} numberOfLines={1}>{orgName || 'Your organisation'}</Text>
                </View>
                <Ionicons name="lock-closed" size={14} color={Brand.placeholder} />
              </View>
            ) : (
              <OrgPicker
                label="Organisation"
                allowExternal={false}
                value={org}
                error={errors.org}
                onChange={(o) => { setOrg(o); setDepartment(''); clear('org'); }}
              />
            )}
            <AuthInput dense icon="person-outline" label="Full name" placeholder="e.g. Dr. Priya Mehta" autoCapitalize="words" value={fullName}
              onChangeText={(t) => { setFullName(t); clear('fullName'); }} error={errors.fullName}
              returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => idRef.current?.focus()} />
            <AuthInput dense icon="mail-outline" ref={idRef} label="Email (login ID)" placeholder="e.g. name@gmail.com" autoCapitalize="none" autoCorrect={false}
              keyboardType="email-address" autoComplete="email" textContentType="emailAddress"
              value={instituteId} onChangeText={(t) => { setInstituteId(t); clear('instituteId'); }} error={errors.instituteId}
              hint="We'll email them a link to verify it."
              returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => phoneRef.current?.focus()} />
            <AuthInput dense icon="call-outline" ref={phoneRef} label="Phone number" placeholder="98765 43210" keyboardType="phone-pad" maxLength={16}
              value={phoneNumber} onChangeText={(t) => { setPhoneNumber(t); clear('phoneNumber'); }} error={errors.phoneNumber}
              returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => passRef.current?.focus()} />
            {role === ROLES.HEAD ? (
              org.orgId && departments.length ? (
                <DepartmentPicker
                  options={departments}
                  value={department}
                  error={errors.department}
                  placeholder="Choose their department"
                  onChange={(d) => { setDepartment(d); clear('department'); }}
                />
              ) : (
                <View style={styles.deptBox}>
                  <Text style={styles.deptLabel}>Department</Text>
                  <Text style={styles.deptHint}>
                    {!org.orgId ? 'Choose an organisation first.' : 'This organisation has no departments yet. Add them on the Organisation screen.'}
                  </Text>
                  {errors.department ? <Text style={styles.error}>{errors.department}</Text> : null}
                </View>
              )
            ) : null}
            <AuthInput dense icon="key-outline" ref={passRef} label="Temporary password" placeholder={`At least ${MIN_PASSWORD} characters`} secure autoCapitalize="none"
              value={password} onChangeText={(t) => { setPassword(t); clear('password'); }} error={errors.password}
              hint="Share it with them privately." style={{ marginBottom: 0 }} />
            <PasswordStrength password={password} style={{ marginLeft: 2, marginTop: 10, marginBottom: 0 }} />
          </View>
          <Text style={styles.footNote}>They will log in with {instituteId.trim() ? normalizeEmail(instituteId) : 'their email'}.</Text>
        </ScrollView>

        <View style={styles.footer}>
          <TouchableOpacity style={[styles.saveBtn, saving && { opacity: 0.7 }]} onPress={handleCreate} disabled={saving} activeOpacity={0.85}>
            <LinearGradient colors={['#7B5CFA', '#5B3FD9']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.saveInner}>
              {saving ? <ActivityIndicator color="#fff" /> : (
                <>
                  <Ionicons name="person-add" size={18} color="#fff" />
                  <Text style={styles.saveText}>Create {ROLE_META[role].label}</Text>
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
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: Brand.canvas },
  emptyText: { fontSize: 15, color: Brand.textMuted, marginTop: 12, textAlign: 'center' },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 20, paddingTop: 10, paddingBottom: 6 },
  backRound: {
    width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.85)', borderWidth: 1, borderColor: '#E6E1F7',
  },
  title: { fontSize: 22, fontWeight: '800', color: INK, letterSpacing: -0.5 },
  subtitle: { fontSize: 13, color: MUTED, marginTop: 1 },
  scroll: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 16 },
  sectionLabel: { fontSize: 15, fontWeight: '800', color: INK, marginBottom: 8, marginTop: 6, marginLeft: 2 },
  card: { backgroundColor: '#FFFFFF', borderRadius: 22, padding: 14, marginBottom: 14, borderWidth: 1, borderColor: LINE },
  roleOption: { flexDirection: 'row', alignItems: 'center', padding: 11, borderRadius: 16, borderWidth: 1.5, borderColor: LINE, marginBottom: 8 },
  roleOptionActive: { borderColor: Brand.primary, backgroundColor: '#F6F3FF' },
  roleIcon: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginRight: 12 },
  roleName: { fontSize: 15, fontWeight: '700', color: INK },
  roleDesc: { fontSize: 12.5, color: MUTED, marginTop: 1 },
  orgLine: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, borderRadius: 14, backgroundColor: '#F8F6FE', borderWidth: 1, borderColor: '#E6E1F7', marginBottom: 12 },
  orgIcon: { width: 32, height: 32, borderRadius: 10, backgroundColor: '#EFEBFF', alignItems: 'center', justifyContent: 'center' },
  orgKey: { fontSize: 11.5, fontWeight: '700', color: MUTED },
  orgName: { fontSize: 14.5, fontWeight: '700', color: INK, marginTop: 1 },
  deptBox: { marginBottom: 12 },
  deptLabel: { fontSize: 12.5, fontWeight: '700', color: MUTED, marginBottom: 6, marginLeft: 2 },
  deptHint: { fontSize: 13, color: MUTED, lineHeight: 18, backgroundColor: 'rgba(124,108,230,0.08)', padding: 10, borderRadius: 12 },
  error: { color: Brand.error, fontSize: 12.5, marginTop: 6, marginLeft: 2 },
  footNote: { textAlign: 'center', color: MUTED, fontSize: 12, marginTop: 2 },
  footer: { paddingHorizontal: 20, paddingTop: 10, paddingBottom: 12, backgroundColor: Platform.OS === 'web' ? Brand.canvas : 'rgba(255,255,255,0.9)', borderTopWidth: 1, borderTopColor: LINE },
  saveBtn: { borderRadius: 18, shadowColor: '#5B3FD9', shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.3, shadowRadius: 14, elevation: 6 },
  saveInner: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 15, borderRadius: 18 },
  saveText: { color: '#fff', fontWeight: '800', fontSize: 16.5 },
  secondaryBtn: { alignItems: 'center', paddingVertical: 14, borderRadius: 18, backgroundColor: '#EFEBFF', marginTop: 10 },
  secondaryText: { color: Brand.primary, fontWeight: '700', fontSize: 15 },
  linkBtn: { alignItems: 'center', paddingVertical: 14 },
  linkText: { color: MUTED, fontWeight: '700', fontSize: 15 },
  successIcon: { alignSelf: 'center', width: 72, height: 72, borderRadius: 36, backgroundColor: Brand.successSoft, alignItems: 'center', justifyContent: 'center', marginTop: 6 },
  successTitle: { fontSize: 22, fontWeight: '800', color: INK, textAlign: 'center', marginTop: 12 },
  successSub: { fontSize: 14, color: MUTED, textAlign: 'center', marginTop: 4, marginBottom: 16 },
  credRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: LINE },
  credKey: { fontSize: 13.5, color: MUTED, fontWeight: '600' },
  credVal: { fontSize: 15, color: INK, fontWeight: '700', flexShrink: 1, textAlign: 'right', marginLeft: 12 },
  warn: { flexDirection: 'row', alignItems: 'center', backgroundColor: Brand.warningSoft, padding: 12, borderRadius: Radius.md, marginBottom: 16 },
  warnText: { flex: 1, marginLeft: 8, color: Brand.warning, fontWeight: '600', fontSize: 13 },
});
