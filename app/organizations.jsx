// Organisations — System Admin only.
// Lists every college / school / company on the platform and lets the System
// Admin register new ones. Each organisation gets its own Organisation Admin,
// Department Heads and student users.
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Image, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import ChipSelect from '../components/ChipSelect';
import OrgLocationInput from '../components/OrgLocationInput';
import { Brand, Radius, Shadow } from '../constants/brand';
import { DEPARTMENTS } from '../constants/departments';
import { isSysAdmin } from '../constants/roles';
import { useAuth } from '../context/Authcontext';
import { db } from '../firebaseConfig';
import { MAX_SHORT_NAME, ORG_TYPES, useOrganizations } from '../lib/organizations';
import { appAlert } from '../lib/dialog';
import { logoErrorText, pickOrgLogo, uploadOrgLogo } from '../lib/orgLogo';

function CreateOrgSheet({ existing, me, onClose }) {
  const [name, setName] = useState('');
  const [type, setType] = useState('College');
  const [city, setCity] = useState('');
  const [shortName, setShortName] = useState('');
  const [geo, setGeo] = useState(null); // offered as the venue when creating an event
  const [logo, setLogo] = useState(null); // local uri of the chosen logo
  const [saving, setSaving] = useState(false);

  const chooseLogo = async () => {
    try {
      const uri = await pickOrgLogo();
      if (uri) setLogo(uri);
    } catch {
      appAlert('Could not open the picture', 'Please allow access to your photos and try again.');
    }
  };
  const [error, setError] = useState('');

  const create = async () => {
    const clean = name.trim().replace(/\s+/g, ' ');
    if (clean.length < 3) { setError('Enter the full name of the organisation'); return; }
    if (existing.some((o) => (o.name || '').toLowerCase() === clean.toLowerCase())) {
      setError('An organisation with this name already exists');
      return;
    }
    setSaving(true);
    try {
      const ref = await addDoc(collection(db, 'organizations'), {
        name: clean,
        type,
        city: city.trim(),
        shortName: shortName.trim().replace(/\s+/g, ' '),
        geo,
        departments: DEPARTMENTS, // starting template — editable afterwards
        createdBy: me.uid,
        createdAt: serverTimestamp(),
      });
      if (logo) {
        try {
          await uploadOrgLogo({ id: ref.id }, logo);
        } catch (e) {
          console.warn('Organisation logo upload failed:', e?.code || e?.message);
          appAlert('Organisation created — logo not saved', `${logoErrorText(e)} You can add the logo from the organisation page.`);
        }
      }
      onClose(ref.id);
    } catch (e) {
      console.error('Create organisation error:', e);
      appAlert('Error', 'Could not create the organisation. ' + e.message);
      setSaving(false);
    }
  };

  return (
    <Modal transparent animationType="slide" visible onRequestClose={() => onClose(null)}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Pressable style={styles.backdrop} onPress={() => !saving && onClose(null)} />
        <View style={styles.sheet}>
          <View style={styles.handle} />
          <Text style={styles.sheetTitle}>New organisation</Text>
          <ScrollView keyboardShouldPersistTaps="handled" style={{ maxHeight: 460 }}>
            <Text style={styles.label}>Name</Text>
            <TextInput
              style={[styles.input, error && { borderColor: Brand.error }]}
              placeholder="e.g. Govt. Engineering College, Pune"
              placeholderTextColor={Brand.placeholder}
              value={name}
              onChangeText={(t) => { setName(t); setError(''); }}
            />
            {error ? <Text style={styles.error}>{error}</Text> : null}
            <Text style={styles.label}>Short name (optional)</Text>
            <TextInput style={styles.input} placeholder="e.g. DPGITM" placeholderTextColor={Brand.placeholder} value={shortName} onChangeText={setShortName} maxLength={MAX_SHORT_NAME} accessibilityLabel="Short name" />
            <Text style={styles.label}>Type</Text>
            <ChipSelect size="sm" options={ORG_TYPES} value={type} onChange={setType} />
            <Text style={[styles.label, { marginTop: 14 }]}>City (optional)</Text>
            <TextInput style={styles.input} placeholder="City" placeholderTextColor={Brand.placeholder} value={city} onChangeText={setCity} />
            <Text style={styles.label}>Location (optional)</Text>
            <OrgLocationInput value={geo} onChange={setGeo} disabled={saving} />
            <Text style={[styles.hint, { marginTop: 8, marginBottom: 14 }]}>People creating an event can use it as the venue in one tap, and find it in the map search. Everyone can see it.</Text>
            <Text style={styles.label}>Logo (optional)</Text>
            <View style={styles.logoRow}>
              <TouchableOpacity style={styles.logoBox} onPress={chooseLogo} disabled={saving} activeOpacity={0.85}>
                {logo ? <Image source={{ uri: logo }} style={styles.logoImg} resizeMode="contain" /> : <Ionicons name="image-outline" size={26} color={Brand.textSubtle} />}
              </TouchableOpacity>
              <View style={{ flex: 1 }}>
                <TouchableOpacity onPress={chooseLogo} disabled={saving}>
                  <Text style={styles.logoLink}>{logo ? 'Change logo' : 'Upload logo'}</Text>
                </TouchableOpacity>
                {logo ? (
                  <TouchableOpacity onPress={() => setLogo(null)} disabled={saving}>
                    <Text style={[styles.logoLink, { color: Brand.error, marginTop: 6 }]}>Remove</Text>
                  </TouchableOpacity>
                ) : null}
                <Text style={styles.hint}>Printed on the ID cards of this organisation&apos;s events.</Text>
              </View>
            </View>
            <Text style={[styles.hint, { marginTop: 14 }]}>
              A default list of departments is added. You can edit it from the organisation page.
            </Text>
          </ScrollView>
          <View style={styles.actions}>
            <TouchableOpacity style={[styles.btn, { backgroundColor: Brand.surfaceAlt }]} onPress={() => onClose(null)} disabled={saving}>
              <Text style={[styles.btnText, { color: Brand.textMuted }]}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.btn, { backgroundColor: Brand.primary }]} onPress={create} disabled={saving}>
              {saving ? <ActivityIndicator color="#fff" /> : <Text style={[styles.btnText, { color: '#fff' }]}>Create</Text>}
            </TouchableOpacity>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

export default function OrganizationsScreen() {
  const { user } = useAuth();
  const router = useRouter();
  const { orgs, loading } = useOrganizations();
  const [search, setSearch] = useState('');
  const [creating, setCreating] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orgs.filter((o) => !q || `${o.name} ${o.city || ''} ${o.type || ''}`.toLowerCase().includes(q));
  }, [orgs, search]);

  // Website: same data and actions, drawn for wide screens (see web/).
  if (Platform.OS === 'web') {
    const { OrganisationsWeb } = require('../web/Organisations');
    return (
      <OrganisationsWeb allowed={isSysAdmin(user?.role)} orgs={orgs} items={filtered} loading={loading} search={search} setSearch={setSearch} onNew={() => setCreating(true)} onOpen={(id) => router.push(`/organization/${id}`)}>
        {creating ? <CreateOrgSheet existing={orgs} me={user} onClose={(id) => { setCreating(false); if (id) router.push(`/organization/${id}`); }} /> : null}
      </OrganisationsWeb>
    );
  }

  if (!isSysAdmin(user?.role)) {
    return (
      <View style={styles.centered}>
        <Ionicons name="lock-closed-outline" size={36} color={Brand.textSubtle} />
        <Text style={styles.emptyText}>Only a System Admin can manage organisations.</Text>
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={['bottom', 'left', 'right']}>
      <FlatList
        data={filtered}
        keyExtractor={(o) => o.id}
        contentContainerStyle={{ padding: 16, paddingBottom: 100, flexGrow: 1 }}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={
          <View>
            <View style={styles.search}>
              <Ionicons name="search-outline" size={18} color={Brand.textSubtle} />
              <TextInput
                style={styles.searchInput}
                placeholder="Search organisations"
                placeholderTextColor={Brand.placeholder}
                value={search}
                onChangeText={setSearch}
              />
            </View>
            <Text style={styles.count}>{orgs.length} organisation{orgs.length === 1 ? '' : 's'}</Text>
          </View>
        }
        ListEmptyComponent={
          loading ? <ActivityIndicator color={Brand.primary} style={{ marginTop: 40 }} /> : (
            <View style={styles.centered}>
              <Ionicons name="business-outline" size={36} color={Brand.textSubtle} />
              <Text style={styles.emptyText}>{orgs.length ? 'No organisation matches your search.' : 'No organisations yet. Create the first one.'}</Text>
            </View>
          )
        }
        renderItem={({ item }) => (
          <TouchableOpacity style={styles.card} onPress={() => router.push(`/organization/${item.id}`)} activeOpacity={0.85}>
            <View style={styles.orgIcon}>
              {item.logoURL ? <Image source={{ uri: item.logoURL }} style={{ width: 34, height: 34 }} resizeMode="contain" /> : <Ionicons name="business" size={20} color={Brand.primary} />}
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.orgName} numberOfLines={2}>{item.name}</Text>
              <Text style={styles.orgMeta}>
                {[item.type, item.city, `${(item.departments || []).length} departments`].filter(Boolean).join(' · ')}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={Brand.textSubtle} />
          </TouchableOpacity>
        )}
      />
      <TouchableOpacity style={styles.fab} onPress={() => setCreating(true)} activeOpacity={0.9}>
        <Ionicons name="add" size={22} color="#fff" />
        <Text style={styles.fabText}>New organisation</Text>
      </TouchableOpacity>
      {creating && (
        <CreateOrgSheet
          existing={orgs}
          me={user}
          onClose={(id) => { setCreating(false); if (id) router.push(`/organization/${id}`); }}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Brand.canvas },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: Brand.canvas },
  emptyText: { fontSize: 15, color: Brand.textMuted, textAlign: 'center', marginTop: 12 },
  search: { flexDirection: 'row', alignItems: 'center', backgroundColor: Brand.surface, borderRadius: Radius.md, borderWidth: 1, borderColor: Brand.border, paddingHorizontal: 12, marginBottom: 10 },
  searchInput: { flex: 1, paddingVertical: 11, paddingHorizontal: 8, fontSize: 15, color: Brand.text },
  count: { fontSize: 12.5, fontWeight: '700', color: Brand.textSubtle, marginBottom: 10, letterSpacing: 0.4 },
  card: { flexDirection: 'row', alignItems: 'center', backgroundColor: Brand.surface, borderRadius: Radius.lg, padding: 14, marginBottom: 10, borderWidth: 1, borderColor: Brand.border, ...Shadow.sm },
  orgIcon: { width: 42, height: 42, borderRadius: 12, backgroundColor: Brand.primarySoft, alignItems: 'center', justifyContent: 'center', marginRight: 12 },
  orgName: { fontSize: 15.5, fontWeight: '800', color: Brand.text },
  orgMeta: { fontSize: 12.5, color: Brand.textSubtle, marginTop: 2 },
  fab: { position: 'absolute', right: 18, bottom: 28, flexDirection: 'row', alignItems: 'center', backgroundColor: Brand.primary, paddingHorizontal: 18, paddingVertical: 14, borderRadius: Radius.pill, ...Shadow.lg },
  fabText: { color: '#fff', fontWeight: '800', fontSize: 15, marginLeft: 6 },
  backdrop: { flex: 1, backgroundColor: Brand.overlay },
  sheet: { backgroundColor: Brand.surface, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, paddingTop: 10, paddingBottom: 30 },
  handle: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: Brand.borderStrong, marginBottom: 14 },
  sheetTitle: { fontSize: 20, fontWeight: '800', color: Brand.text, marginBottom: 12 },
  label: { fontSize: 13, fontWeight: '700', color: Brand.text, marginBottom: 8 },
  input: { backgroundColor: Brand.surface, borderWidth: 1.5, borderColor: Brand.inputBorder, borderRadius: Radius.md, paddingHorizontal: 14, paddingVertical: 12, fontSize: 15, color: Brand.text, marginBottom: 14 },
  error: { color: Brand.error, fontSize: 12.5, marginTop: -8, marginBottom: 12 },
  hint: { fontSize: 12.5, color: Brand.textSubtle, lineHeight: 18 },
  logoRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  logoBox: { width: 72, height: 72, borderRadius: 16, borderWidth: 1.5, borderStyle: 'dashed', borderColor: Brand.borderStrong, backgroundColor: Brand.surfaceAlt, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  logoImg: { width: '100%', height: '100%', backgroundColor: '#fff' },
  logoLink: { fontSize: 14.5, fontWeight: '800', color: Brand.primary },
  actions: { flexDirection: 'row', gap: 10, marginTop: 16 },
  btn: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 13, borderRadius: Radius.md },
  btnText: { fontWeight: '700', fontSize: 15 },
});
