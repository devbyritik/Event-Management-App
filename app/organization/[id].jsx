// Organisation details.
//  • System Admin: everything (type / city, departments, delete, add staff).
//  • Organisation Admin of THIS organisation: logo, departments + add Department Heads.
//  • Everyone else: read-only.
import { Ionicons } from '@expo/vector-icons';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { collection, deleteDoc, doc, onSnapshot, query, updateDoc, where } from 'firebase/firestore';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Image, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import ChipSelect from '../../components/ChipSelect';
import RoleBadge from '../../components/RoleBadge';
import { Brand, HeaderOptions, Radius, Shadow } from '../../constants/brand';
import { ROLE_META, isOrgAdmin, isSysAdmin, normalizeRole } from '../../constants/roles';
import { useAuth } from '../../context/Authcontext';
import { db } from '../../firebaseConfig';
import { ORG_TYPES, useOrganization } from '../../lib/organizations';
import { appAlert } from '../../lib/dialog';
import { logoErrorText, pickOrgLogo, removeOrgLogo, uploadOrgLogo } from '../../lib/orgLogo';

export default function OrganizationScreen() {
  const { id } = useLocalSearchParams();
  const orgId = String(id || '');
  const { user } = useAuth();
  const router = useRouter();
  const org = useOrganization(orgId);
  const [members, setMembers] = useState(null);
  const [newDept, setNewDept] = useState('');
  const [busy, setBusy] = useState(false);
  const [logoBusy, setLogoBusy] = useState('');
  const [logoFailed, setLogoFailed] = useState('');

  const sys = isSysAdmin(user?.role);
  const ownAdmin = isOrgAdmin(user?.role) && user?.orgId === orgId;
  const canEditDepts = sys || ownAdmin;

  useEffect(() => {
    if (!orgId) return;
    const unsub = onSnapshot(query(collection(db, 'users'), where('orgId', '==', orgId)), (snap) => {
      setMembers(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    }, (e) => { console.error('Members error:', e); setMembers([]); });
    return () => unsub();
  }, [orgId]);

  const staff = useMemo(
    () => (members || []).filter((m) => normalizeRole(m.role) !== 'user')
      .sort((a, b) => ROLE_META[normalizeRole(b.role)].level - ROLE_META[normalizeRole(a.role)].level),
    [members]
  );
  const userCount = (members || []).length - staff.length;
  const departments = org?.departments || [];

  const save = async (patch, okMsg) => {
    setBusy(true);
    try {
      await updateDoc(doc(db, 'organizations', orgId), patch);
      if (okMsg) appAlert('Saved', okMsg);
    } catch (e) {
      console.error('Organisation update error:', e);
      appAlert('Error', 'Could not save. ' + e.message);
    } finally {
      setBusy(false);
    }
  };

  const addDept = () => {
    const d = newDept.trim().replace(/\s+/g, ' ');
    if (!d) return;
    if (departments.some((x) => x.toLowerCase() === d.toLowerCase())) {
      appAlert('Already there', `"${d}" is already a department.`);
      return;
    }
    setNewDept('');
    save({ departments: [...departments, d] });
  };

  const removeDept = (d) => {
    const used = (members || []).filter((m) => m.department === d).length;
    appAlert(
      `Remove "${d}"?`,
      used ? `${used} member${used === 1 ? '' : 's'} still belong to this department. They keep it until someone changes it.` : 'This department will no longer be selectable.',
      [{ text: 'Cancel', style: 'cancel' }, { text: 'Remove', style: 'destructive', onPress: () => save({ departments: departments.filter((x) => x !== d) }) }]
    );
  };

  // Logo (System Admin / this organisation's admin) — printed on its events' ID cards.
  const changeLogo = async () => {
    let uri;
    try {
      uri = await pickOrgLogo();
    } catch {
      appAlert('Could not open the picture', 'Please allow access to your photos and try again.');
      return;
    }
    if (!uri) return;
    setLogoBusy('upload');
    try {
      await uploadOrgLogo(org, uri);
      appAlert('Logo updated', 'It now appears on this organisation\'s ID cards.');
    } catch (e) {
      console.warn('Organisation logo upload failed:', e?.code || e?.message);
      appAlert('Upload failed', logoErrorText(e));
    } finally {
      setLogoBusy('');
    }
  };

  const deleteLogo = () => {
    appAlert('Remove logo?', 'ID cards will show the organisation\'s initials instead.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove', style: 'destructive', onPress: async () => {
          setLogoBusy('remove');
          try { await removeOrgLogo(org); } catch (e) { appAlert('Error', logoErrorText(e)); } finally { setLogoBusy(''); }
        },
      },
    ]);
  };

  const removeOrg = () => {
    if ((members || []).length) {
      appAlert('Not empty', 'Move or remove every member of this organisation before deleting it.');
      return;
    }
    appAlert('Delete organisation?', `"${org.name}" will be removed permanently.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete', style: 'destructive', onPress: async () => {
          try { await deleteDoc(doc(db, 'organizations', orgId)); router.back(); } catch (e) { appAlert('Error', e.message); }
        },
      },
    ]);
  };

  if (!org) {
    return <View style={styles.centered}><ActivityIndicator size="large" color={Brand.primary} /></View>;
  }

  return (
    <SafeAreaView style={styles.container} edges={['bottom', 'left', 'right']}>
      <Stack.Screen options={{ ...HeaderOptions, title: 'Organisation' }} />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        <View style={styles.hero}>
          <TouchableOpacity
            style={[styles.heroIcon, org.logoURL && logoFailed !== org.logoURL && styles.heroLogo]}
            onPress={canEditDepts ? changeLogo : undefined}
            disabled={!canEditDepts || !!logoBusy}
            activeOpacity={0.85}
            accessibilityLabel={canEditDepts ? 'Change organisation logo' : 'Organisation logo'}
          >
            {logoBusy ? <ActivityIndicator color={org.logoURL ? Brand.primary : '#fff'} />
              : org.logoURL && logoFailed !== org.logoURL
                ? <Image source={{ uri: org.logoURL }} style={styles.heroLogoImg} resizeMode="contain" onError={() => setLogoFailed(org.logoURL)} />
                : <Ionicons name="business" size={26} color="#fff" />}
            {canEditDepts && !logoBusy ? <View style={styles.camBadge}><Ionicons name="camera" size={12} color="#fff" /></View> : null}
          </TouchableOpacity>
          <Text style={styles.heroName}>{org.name}</Text>
          <Text style={styles.heroMeta}>{[org.type, org.city].filter(Boolean).join(' · ') || 'Organisation'}</Text>
          {canEditDepts && (
            <View style={styles.logoActions}>
              <TouchableOpacity style={styles.logoBtn} onPress={changeLogo} disabled={!!logoBusy}>
                <Ionicons name="image-outline" size={14} color="#fff" />
                <Text style={styles.logoBtnText}>{org.logoURL ? 'Change logo' : 'Upload logo'}</Text>
              </TouchableOpacity>
              {org.logoURL ? (
                <TouchableOpacity style={styles.logoBtn} onPress={deleteLogo} disabled={!!logoBusy}>
                  <Ionicons name="trash-outline" size={14} color="#FCA5A5" />
                  <Text style={[styles.logoBtnText, { color: '#FCA5A5' }]}>Remove</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          )}
          <View style={styles.statsRow}>
            {[[staff.length, 'Staff'], [userCount, 'Users'], [departments.length, 'Departments']].map(([n, l]) => (
              <View key={l} style={styles.stat}>
                <Text style={styles.statNum}>{members ? n : '–'}</Text>
                <Text style={styles.statLabel}>{l}</Text>
              </View>
            ))}
          </View>
        </View>

        {sys && (
          <>
            <Text style={styles.section}>TYPE</Text>
            <View style={styles.card}>
              <ChipSelect size="sm" options={ORG_TYPES} value={org.type} onChange={(t) => t !== org.type && save({ type: t })} />
            </View>
          </>
        )}

        <Text style={styles.section}>DEPARTMENTS</Text>
        <View style={styles.card}>
          {departments.length === 0 ? <Text style={styles.muted}>No departments yet.</Text> : (
            <View style={styles.deptWrap}>
              {departments.map((d) => (
                <View key={d} style={styles.deptChip}>
                  <Text style={styles.deptText}>{d}</Text>
                  {canEditDepts && (
                    <TouchableOpacity onPress={() => removeDept(d)} hitSlop={8} disabled={busy}>
                      <Ionicons name="close-circle" size={16} color={Brand.textSubtle} />
                    </TouchableOpacity>
                  )}
                </View>
              ))}
            </View>
          )}
          {canEditDepts && (
            <View style={styles.addRow}>
              <TextInput
                style={styles.input}
                placeholder="Add a department"
                placeholderTextColor={Brand.placeholder}
                value={newDept}
                onChangeText={setNewDept}
                onSubmitEditing={addDept}
                returnKeyType="done"
              />
              <TouchableOpacity style={styles.addBtn} onPress={addDept} disabled={busy}>
                {busy ? <ActivityIndicator color="#fff" /> : <Ionicons name="add" size={22} color="#fff" />}
              </TouchableOpacity>
            </View>
          )}
        </View>

        <Text style={styles.section}>STAFF</Text>
        {canEditDepts && (
          <TouchableOpacity
            style={styles.createCard}
            activeOpacity={0.85}
            onPress={() => router.push({ pathname: '/createAccount', params: sys ? { orgId, orgName: org.name } : {} })}
          >
            <Ionicons name="person-add" size={18} color={Brand.primary} />
            <Text style={styles.createText}>{sys ? 'Add Organisation Admin / Head' : 'Add Department Head'}</Text>
            <Ionicons name="chevron-forward" size={16} color={Brand.primary} />
          </TouchableOpacity>
        )}
        <View style={styles.card}>
          {members === null ? <ActivityIndicator color={Brand.primary} />
            : staff.length === 0 ? <Text style={styles.muted}>No staff yet. {sys ? 'Start by adding an Organisation Admin.' : ''}</Text>
              : staff.map((m) => (
                <View key={m.id} style={styles.row}>
                  <View style={styles.avatar}><Text style={styles.avatarText}>{(m.fullName || 'U').charAt(0).toUpperCase()}</Text></View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.name}>{m.fullName || 'Unnamed'}</Text>
                    <Text style={styles.muted}>{m.instituteId ? `ID ${m.instituteId}` : m.email}{m.department ? ` · ${m.department}` : ''}</Text>
                  </View>
                  <RoleBadge role={m.role} />
                </View>
              ))}
        </View>

        {sys && (
          <TouchableOpacity style={styles.deleteBtn} onPress={removeOrg}>
            <Ionicons name="trash-outline" size={18} color={Brand.error} />
            <Text style={styles.deleteText}>Delete organisation</Text>
          </TouchableOpacity>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Brand.canvas },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: Brand.canvas },
  hero: { backgroundColor: Brand.hero, borderRadius: Radius.xl, padding: 20, alignItems: 'center', ...Shadow.md },
  heroIcon: { width: 54, height: 54, borderRadius: 16, backgroundColor: Brand.primary, alignItems: 'center', justifyContent: 'center', marginBottom: 10 },
  heroLogo: { backgroundColor: '#fff', width: 72, height: 72, borderRadius: 18, padding: 6 },
  heroLogoImg: { width: '100%', height: '100%' },
  camBadge: { position: 'absolute', right: -4, bottom: -4, width: 22, height: 22, borderRadius: 11, backgroundColor: Brand.primary, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: Brand.hero },
  logoActions: { flexDirection: 'row', gap: 8, marginTop: 10 },
  logoBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 12, paddingVertical: 6, borderRadius: Radius.pill, backgroundColor: 'rgba(255,255,255,0.12)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.2)' },
  logoBtnText: { color: '#fff', fontSize: 12.5, fontWeight: '700' },
  heroName: { fontSize: 20, fontWeight: '800', color: '#fff', textAlign: 'center' },
  heroMeta: { fontSize: 13, color: Brand.heroTextMuted, marginTop: 4 },
  statsRow: { flexDirection: 'row', marginTop: 16, backgroundColor: 'rgba(255,255,255,0.08)', borderRadius: Radius.md, paddingVertical: 10, alignSelf: 'stretch' },
  stat: { flex: 1, alignItems: 'center' },
  statNum: { fontSize: 18, fontWeight: '800', color: '#fff' },
  statLabel: { fontSize: 11.5, color: Brand.heroTextMuted, marginTop: 2 },
  section: { fontSize: 12.5, fontWeight: '800', color: Brand.textSubtle, letterSpacing: 0.8, marginTop: 20, marginBottom: 8 },
  card: { backgroundColor: Brand.surface, borderRadius: Radius.lg, padding: 14, borderWidth: 1, borderColor: Brand.border, ...Shadow.sm },
  muted: { fontSize: 12.5, color: Brand.textSubtle, marginTop: 2 },
  deptWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  deptChip: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: Brand.surfaceAlt, borderRadius: Radius.pill, paddingHorizontal: 12, paddingVertical: 7 },
  deptText: { fontSize: 13, color: Brand.text, fontWeight: '600' },
  addRow: { flexDirection: 'row', marginTop: 12 },
  input: { flex: 1, borderWidth: 1.5, borderColor: Brand.inputBorder, borderRadius: Radius.md, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14.5, color: Brand.text },
  addBtn: { width: 46, marginLeft: 8, borderRadius: Radius.md, backgroundColor: Brand.primary, alignItems: 'center', justifyContent: 'center' },
  createCard: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: Brand.primarySoft, borderWidth: 1, borderColor: Brand.primaryBorder, borderRadius: Radius.md, padding: 12, marginBottom: 10 },
  createText: { flex: 1, fontSize: 14.5, fontWeight: '700', color: Brand.primary },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: Brand.border },
  avatar: { width: 36, height: 36, borderRadius: 18, backgroundColor: Brand.primarySoft, alignItems: 'center', justifyContent: 'center', marginRight: 10 },
  avatarText: { fontWeight: '800', color: Brand.primary },
  name: { fontSize: 14.5, fontWeight: '700', color: Brand.text },
  deleteBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 24, paddingVertical: 13, borderRadius: Radius.md, backgroundColor: Brand.errorBg, borderWidth: 1, borderColor: Brand.errorSoft },
  deleteText: { color: Brand.error, fontWeight: '700', fontSize: 14.5 },
});
