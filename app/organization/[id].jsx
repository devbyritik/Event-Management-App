// Organisation details.
//  • System Admin: everything (type / city, departments, delete, add staff).
//  • Organisation Admin of THIS organisation: logo, location, short name, departments + add Department Heads.
//  • Everyone else: read-only.
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { collection, deleteDoc, doc, onSnapshot, query, updateDoc, where } from 'firebase/firestore';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Image, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View, Platform } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import ChipSelect from '../../components/ChipSelect';
import OrgLocationInput from '../../components/OrgLocationInput';
import VenueMap from '../../components/VenueMap';
import RoleBadge from '../../components/RoleBadge';
import { Brand, Radius } from '../../constants/brand';
import { ROLE_META, isOrgAdmin, isSysAdmin, normalizeRole } from '../../constants/roles';
import { useAuth } from '../../context/Authcontext';
import { auth, db } from '../../firebaseConfig';
import { MAX_SHORT_NAME, ORG_TYPES, useOrganization } from '../../lib/organizations';
import { appAlert } from '../../lib/dialog';
import { hasGeo, openInMaps } from '../../lib/places';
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
  const [shortDraft, setShortDraft] = useState(null); // null = not being edited
  const [logoBusy, setLogoBusy] = useState('');
  const [logoFailed, setLogoFailed] = useState('');

  const uid = user?.uid;
  const sys = isSysAdmin(user?.role);
  const ownAdmin = isOrgAdmin(user?.role) && user?.orgId === orgId;
  const canEditDepts = sys || ownAdmin;

  useEffect(() => {
    if (!orgId || !uid) return undefined;
    const unsub = onSnapshot(query(collection(db, 'users'), where('orgId', '==', orgId)), (snap) => {
      setMembers(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    }, (e) => {
      // Logging out ends this listener while the page is still open behind: nothing to report.
      if (auth.currentUser) console.warn('Members error:', e?.code || e?.message);
      setMembers([]);
    });
    return () => unsub();
  }, [orgId, uid]);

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

  // Location and short name: used for the venue of events and to find the organisation on the map.
  const saveGeo = (geo) => {
    if (geo) { save({ geo }); return; }
    appAlert('Remove location?', 'It will no longer be offered as the venue of new events. Events already created keep theirs.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => save({ geo: null }) },
    ]);
  };
  const shortName = shortDraft ?? org?.shortName ?? '';
  const shortChanged = shortName.trim().replace(/\s+/g, ' ') !== (org?.shortName || '');
  const saveShort = async () => {
    await save({ shortName: shortName.trim().replace(/\s+/g, ' ') });
    setShortDraft(null);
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

  // Website: same data and actions, drawn for wide screens (see web/).
  if (Platform.OS === 'web') {
    const { OrganisationWeb } = require('../../web/Organisations');
    return (
      <OrganisationWeb
        org={org} sys={sys} canEdit={canEditDepts} members={members} staff={staff} userCount={userCount} departments={departments}
        newDept={newDept} setNewDept={setNewDept} addDept={addDept} removeDept={removeDept} busy={busy}
        saveGeo={saveGeo} shortName={shortName} setShortName={setShortDraft} shortChanged={shortChanged} saveShort={saveShort}
        logoBusy={logoBusy} changeLogo={changeLogo} deleteLogo={deleteLogo} saveType={(t) => t !== org.type && save({ type: t })} removeOrg={removeOrg}
      />
    );
  }

  if (!org) {
    return <View style={styles.centered}><ActivityIndicator size="large" color={Brand.primary} /></View>;
  }

  const meta = [org.type, org.city].filter(Boolean).join(' · ') || 'Organisation';

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom', 'left', 'right']}>
      {/* No header bar: compact top row instead. */}
      <Stack.Screen options={{ headerShown: false }} />
      <LinearGradient colors={['#ECE6FF', '#F6E8F3', '#F1E8FA', '#E3ECFF']} locations={[0, 0.35, 0.65, 1]} style={StyleSheet.absoluteFill} pointerEvents="none" />
      <LinearGradient colors={['rgba(255,212,192,0.8)', 'rgba(255,212,192,0)']} start={{ x: 1, y: 0 }} end={{ x: 0.35, y: 0.3 }} style={StyleSheet.absoluteFill} pointerEvents="none" />

      <View style={styles.topRow}>
        <TouchableOpacity style={styles.backRound} onPress={() => router.back()} hitSlop={8} accessibilityLabel="Back">
          <Ionicons name="arrow-back" size={20} color={INK} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.title} numberOfLines={1}>Organisation</Text>
          <Text style={styles.subtitle} numberOfLines={1}>{canEditDepts ? 'Departments, staff and logo' : 'Departments and staff'}</Text>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <View style={styles.hero}>
          <View style={styles.heroTop}>
            <TouchableOpacity
              style={[styles.heroIcon, org.logoURL && logoFailed !== org.logoURL && styles.heroLogo]}
              onPress={canEditDepts ? changeLogo : undefined}
              disabled={!canEditDepts || !!logoBusy}
              activeOpacity={0.85}
              accessibilityLabel={canEditDepts ? 'Change organisation logo' : 'Organisation logo'}
            >
              {logoBusy ? <ActivityIndicator color={Brand.primary} />
                : org.logoURL && logoFailed !== org.logoURL
                  ? <Image source={{ uri: org.logoURL }} style={styles.heroLogoImg} resizeMode="contain" onError={() => setLogoFailed(org.logoURL)} />
                  : <Ionicons name="business" size={26} color={Brand.primary} />}
              {canEditDepts && !logoBusy ? <View style={styles.camBadge}><Ionicons name="camera" size={11} color="#fff" /></View> : null}
            </TouchableOpacity>
            <View style={{ flex: 1 }}>
              <Text style={styles.heroName} numberOfLines={2}>{org.name}</Text>
              <Text style={styles.heroMeta} numberOfLines={1}>{meta}</Text>
              {canEditDepts && (
                <View style={styles.logoActions}>
                  <TouchableOpacity style={styles.logoBtn} onPress={changeLogo} disabled={!!logoBusy}>
                    <Ionicons name="image-outline" size={13} color={Brand.primary} />
                    <Text style={styles.logoBtnText}>{org.logoURL ? 'Change logo' : 'Upload logo'}</Text>
                  </TouchableOpacity>
                  {org.logoURL ? (
                    <TouchableOpacity style={[styles.logoBtn, styles.logoBtnDanger]} onPress={deleteLogo} disabled={!!logoBusy}>
                      <Ionicons name="trash-outline" size={13} color={Brand.error} />
                      <Text style={[styles.logoBtnText, { color: Brand.error }]}>Remove</Text>
                    </TouchableOpacity>
                  ) : null}
                </View>
              )}
            </View>
          </View>
          <View style={styles.statsRow}>
            {[[staff.length, 'Staff'], [userCount, 'Users'], [departments.length, 'Departments']].map(([n, l], i) => (
              <View key={l} style={[styles.stat, i > 0 && styles.statSep]}>
                <Text style={styles.statNum}>{members ? n : '–'}</Text>
                <Text style={styles.statLabel}>{l}</Text>
              </View>
            ))}
          </View>
        </View>

        {sys && (
          <>
            <Text style={styles.section}>Type</Text>
            <View style={styles.card}>
              <ChipSelect size="sm" options={ORG_TYPES} value={org.type} onChange={(t) => t !== org.type && save({ type: t })} />
            </View>
          </>
        )}

        {canEditDepts || hasGeo(org) ? (
          <>
            <Text style={styles.section}>Location</Text>
            <View style={styles.card}>
              {canEditDepts ? (
                <>
                  <OrgLocationInput value={hasGeo(org) ? org.geo : null} onChange={saveGeo} disabled={busy} />
                  <Text style={[styles.muted, { marginTop: 10 }]}>Offered as the venue when someone creates an event, and found in the map search. Everyone can see it.</Text>
                  <Text style={[styles.name, { marginTop: 14 }]}>Short name</Text>
                  <View style={[styles.addRow, { marginTop: 8 }]}>
                    <View style={styles.inputWrap}>
                      <TextInput style={styles.input} placeholder="e.g. DPGITM" placeholderTextColor={Brand.placeholder} selectionColor={Brand.primary} value={shortName} onChangeText={setShortDraft} maxLength={MAX_SHORT_NAME} accessibilityLabel="Short name" />
                    </View>
                    {shortChanged ? (
                      <TouchableOpacity style={[styles.logoBtn, { paddingHorizontal: 16 }]} onPress={saveShort} disabled={busy}><Text style={[styles.logoBtnText, { fontSize: 14 }]}>Save</Text></TouchableOpacity>
                    ) : null}
                  </View>
                </>
              ) : (
                <>
                  <VenueMap geo={org.geo} height={130} onPress={() => openInMaps(org.geo, org.name)} />
                  <Text style={[styles.muted, { marginTop: 8 }]}>{org.geo.address}</Text>
                </>
              )}
            </View>
          </>
        ) : null}

        <Text style={styles.section}>Departments</Text>
        <View style={styles.card}>
          {departments.length === 0 ? <Text style={styles.muted}>No departments yet.</Text> : (
            <View style={styles.deptWrap}>
              {departments.map((d) => (
                <View key={d} style={styles.deptChip}>
                  <Text style={styles.deptText}>{d}</Text>
                  {canEditDepts && (
                    <TouchableOpacity onPress={() => removeDept(d)} hitSlop={8} disabled={busy} accessibilityLabel={`Remove ${d}`}>
                      <Ionicons name="close-circle" size={16} color="#8A86A0" />
                    </TouchableOpacity>
                  )}
                </View>
              ))}
            </View>
          )}
          {canEditDepts && (
            <View style={styles.addRow}>
              <View style={styles.inputWrap}>
                <Ionicons name="git-branch-outline" size={17} color="#8A86A0" />
                <TextInput
                  style={styles.input}
                  placeholder="Add a department"
                  placeholderTextColor={Brand.placeholder}
                  selectionColor={Brand.primary}
                  value={newDept}
                  onChangeText={setNewDept}
                  onSubmitEditing={addDept}
                  returnKeyType="done"
                />
              </View>
              <TouchableOpacity style={styles.addBtn} onPress={addDept} disabled={busy} accessibilityLabel="Add department" activeOpacity={0.85}>
                <LinearGradient colors={['#7B5CFA', '#5B3FD9']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.addInner}>
                  {busy ? <ActivityIndicator color="#fff" /> : <Ionicons name="add" size={22} color="#fff" />}
                </LinearGradient>
              </TouchableOpacity>
            </View>
          )}
        </View>

        <Text style={styles.section}>Staff</Text>
        {canEditDepts && (
          <TouchableOpacity
            style={styles.createCard}
            activeOpacity={0.85}
            onPress={() => router.push({ pathname: '/createAccount', params: sys ? { orgId, orgName: org.name } : {} })}
          >
            <View style={styles.createIcon}><Ionicons name="person-add" size={16} color="#fff" /></View>
            <Text style={styles.createText}>{sys ? 'Add Organisation Admin / Head' : 'Add Department Head'}</Text>
            <Ionicons name="chevron-forward" size={16} color={Brand.primary} />
          </TouchableOpacity>
        )}
        <View style={[styles.card, styles.listCard]}>
          {members === null ? <ActivityIndicator color={Brand.primary} style={{ padding: 16 }} />
            : staff.length === 0 ? <Text style={[styles.muted, { padding: 14 }]}>No staff yet. {sys ? 'Start by adding an Organisation Admin.' : ''}</Text>
              : staff.map((m, i) => (
                <View key={m.id} style={styles.row}>
                  {i > 0 ? <View style={styles.rowLine} /> : null}
                  <View style={styles.avatar}><Text style={styles.avatarText}>{(m.fullName || 'U').charAt(0).toUpperCase()}</Text></View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.name} numberOfLines={1}>{m.fullName || 'Unnamed'}</Text>
                    <Text style={styles.muted} numberOfLines={1}>{m.instituteId ? `ID ${m.instituteId}` : m.email}{m.department ? ` · ${m.department}` : ''}</Text>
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

const INK = '#1F1A3D';
const MUTED = '#5B5678';
const LINE = '#E9E5F5';

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F1ECFB' },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: Brand.canvas },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 20, paddingTop: 10, paddingBottom: 6 },
  backRound: {
    width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.85)', borderWidth: 1, borderColor: '#E6E1F7',
  },
  title: { fontSize: 22, fontWeight: '800', color: INK, letterSpacing: -0.5 },
  subtitle: { fontSize: 13, color: MUTED, marginTop: 1 },
  scroll: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 32 },
  hero: { backgroundColor: '#FFFFFF', borderRadius: 22, padding: 14, borderWidth: 1, borderColor: LINE },
  heroTop: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  heroIcon: { width: 60, height: 60, borderRadius: 18, backgroundColor: '#EFEBFF', alignItems: 'center', justifyContent: 'center' },
  heroLogo: { backgroundColor: '#fff', borderWidth: 1, borderColor: LINE, padding: 5 },
  heroLogoImg: { width: '100%', height: '100%' },
  camBadge: { position: 'absolute', right: -4, bottom: -4, width: 22, height: 22, borderRadius: 11, backgroundColor: Brand.primary, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: '#fff' },
  heroName: { fontSize: 17, fontWeight: '800', color: INK, letterSpacing: -0.2 },
  heroMeta: { fontSize: 13, color: MUTED, marginTop: 2 },
  logoActions: { flexDirection: 'row', gap: 6, marginTop: 8 },
  logoBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 5, borderRadius: Radius.pill, backgroundColor: '#EFEBFF' },
  logoBtnDanger: { backgroundColor: Brand.errorBg },
  logoBtnText: { color: Brand.primary, fontSize: 12, fontWeight: '700' },
  statsRow: { flexDirection: 'row', marginTop: 14, backgroundColor: '#F8F6FE', borderRadius: 16, paddingVertical: 10 },
  stat: { flex: 1, alignItems: 'center' },
  statSep: { borderLeftWidth: 1, borderLeftColor: LINE },
  statNum: { fontSize: 18, fontWeight: '800', color: INK },
  statLabel: { fontSize: 11.5, color: MUTED, marginTop: 2 },
  section: { fontSize: 15, fontWeight: '800', color: INK, marginTop: 18, marginBottom: 8, marginLeft: 2 },
  card: { backgroundColor: '#FFFFFF', borderRadius: 22, padding: 14, borderWidth: 1, borderColor: LINE },
  listCard: { paddingVertical: 4, paddingHorizontal: 0 },
  muted: { fontSize: 12.5, color: MUTED, marginTop: 2 },
  deptWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  deptChip: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#F3F0FD', borderRadius: Radius.pill, paddingHorizontal: 12, paddingVertical: 7 },
  deptText: { fontSize: 13, color: INK, fontWeight: '600' },
  addRow: { flexDirection: 'row', marginTop: 12, gap: 8 },
  inputWrap: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, height: 46, paddingHorizontal: 12, borderRadius: 14, backgroundColor: '#F8F6FE', borderWidth: 1.5, borderColor: '#E6E1F7' },
  input: { flex: 1, fontSize: 14.5, color: INK, paddingVertical: 0 },
  addBtn: { width: 46, height: 46, borderRadius: 14, shadowColor: '#5B3FD9', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.25, shadowRadius: 8, elevation: 4 },
  addInner: { flex: 1, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  createCard: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: 'rgba(124,108,230,0.08)', borderWidth: 1, borderColor: '#D6CCFA', borderRadius: 18, padding: 10, marginBottom: 10 },
  createIcon: { width: 32, height: 32, borderRadius: 10, backgroundColor: Brand.primary, alignItems: 'center', justifyContent: 'center' },
  createText: { flex: 1, fontSize: 14.5, fontWeight: '700', color: Brand.primary },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, paddingHorizontal: 14 },
  rowLine: { position: 'absolute', top: 0, left: 60, right: 14, height: 1, backgroundColor: LINE },
  avatar: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#EFEBFF', alignItems: 'center', justifyContent: 'center', marginRight: 10 },
  avatarText: { fontWeight: '800', color: Brand.primary },
  name: { fontSize: 14.5, fontWeight: '700', color: INK },
  deleteBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 22, paddingVertical: 13, borderRadius: 18, backgroundColor: Brand.errorBg, borderWidth: 1, borderColor: Brand.errorSoft },
  deleteText: { color: Brand.error, fontWeight: '700', fontSize: 14.5 },
});
