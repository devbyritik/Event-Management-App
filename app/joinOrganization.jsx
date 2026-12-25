// Join an organisation — for users who signed up as external users (or whose
// college / school / company was registered on the platform later).
// Joining lets them request events from their Department Head and see the
// "members only" events of that organisation.
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { doc, updateDoc } from 'firebase/firestore';
import { useState } from 'react';
import { ActivityIndicator, Linking, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import ChipSelect from '../components/ChipSelect';
import OrgPicker from '../components/OrgPicker';
import { Brand, Radius, Shadow } from '../constants/brand';
import { normalizeRole } from '../constants/roles';
import { useAuth } from '../context/Authcontext';
import { db } from '../firebaseConfig';
import { useOrganization, useOrganizations } from '../lib/organizations';
import { appAlert } from '../lib/dialog';
import { SUPPORT_EMAIL, supportMailto } from '../constants/support';

const PERKS = [
  { icon: 'paper-plane-outline', text: 'Request events from your Department Head' },
  { icon: 'lock-open-outline', text: 'See and join "members only" events of your organisation' },
  { icon: 'globe-outline', text: 'Keep joining public events of every other organisation' },
];

export default function JoinOrganizationScreen() {
  const { user, refreshUserData } = useAuth();
  const router = useRouter();
  const { orgs, loading: orgsLoading } = useOrganizations();
  const [org, setOrg] = useState({ orgId: '', orgName: '', chosen: false });
  const [department, setDepartment] = useState('');
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const orgDoc = useOrganization(org.orgId);
  const departments = orgDoc?.departments || [];

  const isUser = normalizeRole(user?.role) === 'user';

  if (!user) return null;

  // Staff accounts are placed in an organisation by the admins.
  if (!isUser) {
    return (
      <View style={styles.centered}>
        <Ionicons name="shield-checkmark-outline" size={38} color={Brand.textSubtle} />
        <Text style={styles.centeredText}>Staff accounts are assigned to an organisation by the System Admin.</Text>
      </View>
    );
  }

  // Already a member.
  if (user.orgId) {
    return (
      <SafeAreaView style={styles.container} edges={['bottom', 'left', 'right']}>
        <ScrollView contentContainerStyle={styles.scroll}>
          <View style={styles.memberCard}>
            <View style={styles.memberIcon}><Ionicons name="business" size={26} color="#fff" /></View>
            <Text style={styles.memberLabel}>YOU ARE A MEMBER OF</Text>
            <Text style={styles.memberName}>{user.orgName}</Text>
            {user.department ? <Text style={styles.memberDept}>{user.department}</Text> : null}
          </View>
          <Text style={styles.note}>
            Moved to another college, school or company? You can change your organisation and department in Personal Details.
          </Text>
          <TouchableOpacity style={styles.secondaryBtn} onPress={() => router.replace('/accountSettings')} activeOpacity={0.85}>
            <Ionicons name="create-outline" size={18} color={Brand.primary} />
            <Text style={styles.secondaryBtnText}>Change organisation</Text>
          </TouchableOpacity>
        </ScrollView>
      </SafeAreaView>
    );
  }

  const join = async () => {
    const next = {};
    if (!org.orgId) next.org = 'Choose your organisation';
    if (org.orgId && !department) next.department = 'Choose your department';
    setErrors(next);
    if (Object.keys(next).length) return;
    setSaving(true);
    try {
      await updateDoc(doc(db, 'users', user.uid), {
        orgId: org.orgId,
        orgName: orgDoc?.name || org.orgName,
        department,
      });
      await refreshUserData?.();
      appAlert('Welcome!', `You are now a member of ${orgDoc?.name || org.orgName} (${department}).`, [
        { text: 'OK', onPress: () => router.back() },
      ]);
    } catch (e) {
      console.error('Join organisation error:', e);
      appAlert('Error', 'Could not join the organisation. ' + e.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <SafeAreaView style={styles.container} edges={['bottom', 'left', 'right']}>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <Text style={styles.title}>Join your organisation</Text>
        <Text style={styles.subtitle}>
          You signed up as an external user. If your college, school or company is now on HeckFest, join it here.
        </Text>

        <View style={styles.card}>
          {PERKS.map((p) => (
            <View key={p.text} style={styles.perkRow}>
              <View style={styles.perkIcon}><Ionicons name={p.icon} size={16} color={Brand.primary} /></View>
              <Text style={styles.perkText}>{p.text}</Text>
            </View>
          ))}
        </View>

        <View style={styles.card}>
          <OrgPicker
            label="Organisation"
            placeholder={orgsLoading ? 'Loading…' : `Choose from ${orgs.length} registered organisation${orgs.length === 1 ? '' : 's'}`}
            allowExternal={false}
            value={org}
            error={errors.org}
            onChange={(o) => { setOrg(o); setDepartment(''); setErrors({}); }}
          />
          <Text style={styles.label}>Department</Text>
          {!org.orgId ? (
            <Text style={styles.hint}>Choose your organisation first.</Text>
          ) : departments.length ? (
            <ChipSelect size="sm" options={departments} value={department} onChange={(d) => { setDepartment(d); setErrors((e) => ({ ...e, department: undefined })); }} />
          ) : (
            <Text style={styles.hint}>Loading departments…</Text>
          )}
          {errors.department ? <Text style={styles.error}>{errors.department}</Text> : null}
        </View>

        <TouchableOpacity style={[styles.primaryBtn, saving && { opacity: 0.7 }]} onPress={join} disabled={saving} activeOpacity={0.85}>
          {saving ? <ActivityIndicator color="#fff" /> : (
            <>
              <Ionicons name="enter-outline" size={19} color="#fff" />
              <Text style={styles.primaryBtnText}>Join organisation</Text>
            </>
          )}
        </TouchableOpacity>

        <View style={styles.notListed}>
          <Ionicons name="help-circle-outline" size={18} color={Brand.textSubtle} />
          <Text style={styles.notListedText}>
            Not in the list? Your organisation has not been registered yet. Ask your college / company to contact{' '}
            <Text style={styles.link} onPress={() => Linking.openURL(supportMailto('Register our organisation on Festangan')).catch(() => {})}>
              {SUPPORT_EMAIL}
            </Text>
            {' '}— until then you can keep joining public events as an external user.
          </Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Brand.canvas },
  scroll: { padding: 20, paddingBottom: 40 },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28, backgroundColor: Brand.canvas },
  centeredText: { fontSize: 15, color: Brand.textMuted, textAlign: 'center', marginTop: 12, lineHeight: 21 },
  title: { fontSize: 25, fontWeight: '800', color: Brand.text, letterSpacing: -0.3 },
  subtitle: { fontSize: 14.5, color: Brand.textSubtle, marginTop: 4, marginBottom: 18, lineHeight: 20 },
  card: { backgroundColor: Brand.surface, borderRadius: Radius.lg, padding: 16, marginBottom: 16, borderWidth: 1, borderColor: Brand.border, ...Shadow.sm },
  perkRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 6 },
  perkIcon: { width: 30, height: 30, borderRadius: 9, backgroundColor: Brand.primarySoft, alignItems: 'center', justifyContent: 'center', marginRight: 12 },
  perkText: { flex: 1, fontSize: 14, color: Brand.text, lineHeight: 19 },
  label: { fontSize: 13, fontWeight: '600', color: Brand.text, marginBottom: 8 },
  hint: { fontSize: 13, color: Brand.textSubtle },
  error: { color: Brand.error, fontSize: 12.5, marginTop: 8 },
  primaryBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: Brand.primary, paddingVertical: 16, borderRadius: Radius.md, ...Shadow.md },
  primaryBtnText: { color: '#fff', fontSize: 16.5, fontWeight: '700' },
  notListed: { flexDirection: 'row', gap: 8, marginTop: 20, padding: 14, backgroundColor: Brand.surfaceAlt, borderRadius: Radius.md },
  notListedText: { flex: 1, fontSize: 13, color: Brand.textMuted, lineHeight: 19 },
  link: { color: Brand.primary, fontWeight: '700' },
  memberCard: { backgroundColor: Brand.hero, borderRadius: Radius.xl, padding: 22, alignItems: 'center', ...Shadow.md },
  memberIcon: { width: 54, height: 54, borderRadius: 16, backgroundColor: Brand.primary, alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  memberLabel: { fontSize: 11, fontWeight: '800', color: Brand.heroTextMuted, letterSpacing: 1.2 },
  memberName: { fontSize: 20, fontWeight: '800', color: '#fff', textAlign: 'center', marginTop: 4 },
  memberDept: { fontSize: 14, color: Brand.heroAccent, marginTop: 4, fontWeight: '600' },
  note: { fontSize: 14, color: Brand.textMuted, textAlign: 'center', lineHeight: 20, marginTop: 18 },
  secondaryBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 16, backgroundColor: Brand.primarySoft, paddingVertical: 14, borderRadius: Radius.md, borderWidth: 1, borderColor: Brand.primaryBorder },
  secondaryBtnText: { color: Brand.primary, fontWeight: '700', fontSize: 15 },
});
