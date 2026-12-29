// Admin Panel — System Admin & Organisation Admin only.
//  • Approvals: an event can only be approved by the Organisation Admin of the
//    organisation it belongs to. Events with no organisation (created by
//    platform-level staff) are approved by a System Admin.
//  • Users & Roles: find users and change role / organisation / department.
//      System Admin       → any role, any organisation.
//      Organisation Admin → Head or User, only inside their own organisation.
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { Stack, useRouter } from 'expo-router';
import { collection, doc, getDocs, onSnapshot, query, updateDoc, where } from 'firebase/firestore';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View, Platform } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import ChipSelect from '../components/ChipSelect';
import FeatureToggle from '../components/FeatureToggle';
import RoleBadge from '../components/RoleBadge';
import { Brand, Radius } from '../constants/brand';
import OrgPicker from '../components/OrgPicker';
import { VISIBILITY } from '../constants/eventMeta';
import { formatDateTime } from '../constants/rewards';
import {
  ROLES, ROLE_META, assignableRoles, canApproveEvent, canEditUserRole, canManageRoles, isSysAdmin, normalizeRole, orgOf,
} from '../constants/roles';
import { useAuth } from '../context/Authcontext';
import { creatableRoles } from '../lib/createAccount';
import { useOrganization } from '../lib/organizations';
import { db } from '../firebaseConfig';
import { appAlert } from '../lib/dialog';
import { hasEventEnded } from '../lib/results';

const STAFF_ROLES = ['sysadmin', 'admin', 'orgadmin', 'head'];

// ---------------- Change-role dialog ----------------
function RoleDialog({ target, me, sysAdminCount, onClose }) {
  const actorRole = normalizeRole(me.role);
  const orgLocked = !isSysAdmin(actorRole); // Org Admins can only place people in their own organisation
  const [role, setRole] = useState(normalizeRole(target.role));
  const [org, setOrg] = useState(() => (
    orgLocked
      ? { orgId: me.orgId || '', orgName: me.orgName || '', chosen: true }
      : { orgId: target.orgId || '', orgName: target.orgName || '', chosen: true }
  ));
  const [department, setDepartment] = useState(
    orgLocked && orgOf(target) !== me.orgId ? '' : (target.department || '')
  );
  const [saving, setSaving] = useState(false);
  const options = assignableRoles(actorRole);
  const orgDoc = useOrganization(org.orgId);
  const departments = orgDoc?.departments || [];
  const needsOrg = role === ROLES.ORGADMIN || role === ROLES.HEAD;

  const save = async () => {
    const current = normalizeRole(target.role);
    if (current === ROLES.SYSADMIN && role !== ROLES.SYSADMIN && sysAdminCount <= 1) {
      appAlert('Not allowed', 'There must always be at least one System Admin.');
      return;
    }
    if (needsOrg && !org.orgId) {
      appAlert('Organisation required', `A ${ROLE_META[role].label} must belong to an organisation.`);
      return;
    }
    if (role === ROLES.HEAD && !department) {
      appAlert('Department required', 'A Department Head must belong to a department.');
      return;
    }
    if (org.orgId && department && !departments.includes(department)) {
      appAlert('Department', 'Choose a department of the selected organisation.');
      return;
    }
    // A System Admin is platform-wide; keep them outside any organisation.
    const orgId = role === ROLES.SYSADMIN ? '' : org.orgId;
    const orgName = orgId ? (orgDoc?.name || org.orgName) : '';
    const dept = orgId ? (department || '') : '';
    setSaving(true);
    try {
      await updateDoc(doc(db, 'users', target.id), { role, department: dept, orgId, orgName });
      appAlert('Updated', `${target.fullName || 'User'} is now ${ROLE_META[role].label}${orgName ? ` at ${orgName}` : ''}${dept ? ` (${dept})` : ''}.`);
      onClose(true);
    } catch (e) {
      console.error('Change role error:', e);
      appAlert('Error', 'Could not update this user. ' + e.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal transparent animationType="slide" visible onRequestClose={() => onClose(false)}>
      <Pressable style={styles.backdrop} onPress={() => !saving && onClose(false)} />
      <View style={styles.sheet}>
        <View style={styles.sheetHandle} />
        <Text style={styles.sheetTitle}>Manage {target.fullName || 'user'}</Text>
        <Text style={styles.sheetSub}>{target.instituteId ? `ID ${target.instituteId}` : target.email}</Text>
        <ScrollView style={{ maxHeight: 460 }} showsVerticalScrollIndicator={false}>
          <Text style={styles.fieldLabel}>Role</Text>
          {options.map((r) => {
            const m = ROLE_META[r];
            const active = role === r;
            return (
              <TouchableOpacity key={r} style={[styles.roleOption, active && styles.roleOptionActive]} onPress={() => setRole(r)} activeOpacity={0.8}>
                <View style={[styles.roleIcon, { backgroundColor: m.bg }]}>
                  <Ionicons name={m.icon} size={18} color={m.color} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.roleName}>{m.label}</Text>
                  <Text style={styles.roleDesc}>
                    {r === 'sysadmin' && 'Full control of the system and all roles'}
                    {r === 'orgadmin' && "Approves their organisation's events, manages Heads"}
                    {r === 'head' && 'Creates events, reviews department requests'}
                    {r === 'user' && 'Joins events and raises event requests'}
                  </Text>
                </View>
                <Ionicons name={active ? 'radio-button-on' : 'radio-button-off'} size={20} color={active ? Brand.primary : Brand.placeholder} />
              </TouchableOpacity>
            );
          })}
          {role !== ROLES.SYSADMIN && (
            <View style={{ marginTop: 16 }}>
              <OrgPicker
                label={`Organisation${needsOrg ? ' (required)' : ''}`}
                allowExternal={!orgLocked && !needsOrg}
                disabled={orgLocked}
                value={org}
                onChange={(o) => { setOrg(o); setDepartment(''); }}
              />
              <Text style={styles.fieldLabel}>Department {role === ROLES.HEAD ? '(required)' : ''}</Text>
              {!org.orgId ? (
                <Text style={styles.userMeta}>External users are not part of any department.</Text>
              ) : departments.length ? (
                <ChipSelect size="sm" options={departments} value={department} onChange={(d) => setDepartment(d === department ? '' : d)} />
              ) : (
                <Text style={styles.userMeta}>This organisation has no departments yet.</Text>
              )}
            </View>
          )}
        </ScrollView>
        <View style={styles.sheetActions}>
          <TouchableOpacity style={[styles.btn, styles.btnGhost]} onPress={() => onClose(false)} disabled={saving}>
            <Text style={[styles.btnText, { color: Brand.textMuted }]}>Cancel</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.btn, styles.btnPrimary]} onPress={save} disabled={saving}>
            {saving ? <ActivityIndicator color="#fff" /> : <Text style={[styles.btnText, { color: '#fff' }]}>Save changes</Text>}
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

// ---------------- Approve sheet (audience + featured) ----------------
// Organisation events: the Org Admin picks the audience. Platform events (no organisation)
// are always for everyone. Either way the approver can feature the event: it is ON by
// default when the event is open to everyone, and can be changed later in Manage Events.
function ApproveSheet({ event, me, onClose }) {
  const platform = !event.orgId;
  const [visibility, setVisibility] = useState(platform ? 'public' : null); // Org Admins choose explicitly
  const [featureChoice, setFeatureChoice] = useState(null); // null = automatic (follows the audience)
  const [saving, setSaving] = useState(false);
  const [ended] = useState(() => hasEventEnded(event));
  const orgName = event.orgName || 'this organisation';
  const featured = !ended && (featureChoice ?? visibility === 'public');

  const approve = async () => {
    if (!visibility) return;
    setSaving(true);
    try {
      await updateDoc(doc(db, 'events', event.id), {
        status: 'approved',
        visibility,
        isFeatured: featured,
        reviewedBy: me.uid,
        reviewedByName: me.fullName || '',
      });
      onClose();
      const who = visibility === 'org' ? `${orgName} members only` : 'everyone';
      appAlert('Approved', `"${event.title}" is live for ${who}${featured ? ' and featured on the dashboard' : ''}.`);
    } catch (e) {
      console.error('Approve error:', e);
      appAlert('Error', 'Could not approve the event. ' + e.message);
      setSaving(false);
    }
  };

  const featureHint = ended
    ? 'This event has already ended, so it can\'t be featured.'
    : featureChoice === null
      ? (visibility === 'public' ? 'On by default for events open to everyone. Hidden automatically when the event ends.' : visibility === 'org' ? `Featured events are shown to ${orgName} members until the event ends.` : 'Choose the audience first — events for everyone are featured by default.')
      : 'Shown in the Featured carousel until the event ends. You can change this later in Manage Events.';

  return (
    <Modal transparent animationType="slide" visible onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={() => !saving && onClose()} />
      <View style={styles.sheet}>
        <View style={styles.sheetHandle} />
        <Text style={styles.sheetTitle}>Approve event</Text>
        <Text style={styles.sheetSub} numberOfLines={2}>{event.title} · by {event.organizerName}</Text>
        {platform ? (
          <View style={[styles.roleOption, styles.roleOptionActive]}>
            <View style={[styles.roleIcon, { backgroundColor: Brand.primary }]}>
              <Ionicons name="globe-outline" size={18} color="#fff" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.roleName}>All users</Text>
              <Text style={styles.roleDesc}>Platform events are open to every organisation and external users</Text>
            </View>
          </View>
        ) : (
          <>
            <Text style={styles.fieldLabel}>Who can see and join this event?</Text>
            <Text style={[styles.userMeta, { marginBottom: 10, marginTop: -2 }]}>You can change this later from Manage Events.</Text>
            {['org', 'public'].map((key) => {
              const v = VISIBILITY[key];
              const active = visibility === key;
              return (
                <TouchableOpacity key={key} style={[styles.roleOption, active && styles.roleOptionActive]} onPress={() => setVisibility(key)} activeOpacity={0.8}>
                  <View style={[styles.roleIcon, { backgroundColor: active ? Brand.primary : Brand.primarySoft }]}>
                    <Ionicons name={v.icon} size={18} color={active ? '#fff' : Brand.primary} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.roleName}>{key === 'org' ? `Only ${orgName}` : 'All users'}</Text>
                    <Text style={styles.roleDesc}>{key === 'org' ? `Only ${orgName} users and Heads can see and join` : 'Users of every organisation and external users can see and join'}</Text>
                  </View>
                  <Ionicons name={active ? 'radio-button-on' : 'radio-button-off'} size={20} color={active ? Brand.primary : Brand.placeholder} />
                </TouchableOpacity>
              );
            })}
          </>
        )}
        <FeatureToggle
          style={{ marginTop: 6 }}
          value={featured}
          onChange={setFeatureChoice}
          disabled={ended || !visibility}
          hint={featureHint}
        />
        <View style={styles.sheetActions}>
          <TouchableOpacity style={[styles.btn, styles.btnGhost]} onPress={onClose} disabled={saving}>
            <Text style={[styles.btnText, { color: Brand.textMuted }]}>Cancel</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.btn, { backgroundColor: Brand.success, flex: 1 }, !visibility && { opacity: 0.45 }]} onPress={approve} disabled={saving || !visibility}>
            {saving ? <ActivityIndicator color="#fff" /> : (
              <>
                <Ionicons name="checkmark" size={16} color="#fff" />
                <Text style={[styles.btnText, { color: '#fff' }]}>{featured ? 'Approve & feature' : 'Approve'}</Text>
              </>
            )}
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

// ---------------- Users & Roles tab ----------------
function ManageRoles({ me }) {
  const router = useRouter();
  const myRole = normalizeRole(me.role);
  const [staff, setStaff] = useState([]);
  const [loadingStaff, setLoadingStaff] = useState(true);
  const [search, setSearch] = useState('');
  const [results, setResults] = useState(null);
  const [searching, setSearching] = useState(false);
  const [roleFilter, setRoleFilter] = useState('all');
  const [editing, setEditing] = useState(null);

  const sys = isSysAdmin(myRole);
  const myOrg = me.orgId || '';
  useEffect(() => {
    // System Admin: every staff member. Org Admin: everyone in their organisation.
    const q = sys
      ? query(collection(db, 'users'), where('role', 'in', STAFF_ROLES))
      : query(collection(db, 'users'), where('orgId', '==', myOrg || '__none__'));
    const unsub = onSnapshot(q, (snap) => {
      setStaff(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
      setLoadingStaff(false);
    }, (e) => { console.error('Staff list error:', e); setLoadingStaff(false); });
    return () => unsub();
  }, [sys, myOrg]);

  const sysAdminCount = staff.filter((u) => isSysAdmin(u.role)).length;

  const handleSearch = async () => {
    const term = search.trim();
    if (!term) return;
    setSearching(true);
    try {
      const field = term.includes('@') ? 'email' : 'instituteId';
      const value = field === 'email' ? term.toLowerCase() : term;
      const snap = await getDocs(query(collection(db, 'users'), where(field, '==', value)));
      setResults(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    } catch (e) {
      appAlert('Error', 'Could not search users. ' + e.message);
    } finally {
      setSearching(false);
    }
  };

  const filteredStaff = useMemo(
    () => (roleFilter === 'all' ? staff : staff.filter((u) => normalizeRole(u.role) === roleFilter))
      .sort((a, b) => ROLE_META[normalizeRole(b.role)].level - ROLE_META[normalizeRole(a.role)].level),
    [staff, roleFilter]
  );

  // Org Admins may only manage people in their own organisation (or external users they bring in).
  const inMyScope = (u) => sys || (myOrg && (orgOf(u) === myOrg || orgOf(u) === ''));
  const canEdit = (u) => u.id !== me.uid && canEditUserRole(myRole, u.role) && inMyScope(u);

  const openEditor = (u) => {
    if (u.id === me.uid) {
      appAlert('Not allowed', "You can't change your own role. Ask another System Admin.");
      return;
    }
    if (!canEditUserRole(myRole, u.role)) {
      appAlert('Not allowed', 'Only a System Admin can change the role of another admin.');
      return;
    }
    if (!inMyScope(u)) {
      appAlert('Not allowed', `${u.fullName || 'This user'} belongs to another organisation.`);
      return;
    }
    setEditing(u);
  };

  // Website: same data and actions, drawn for wide screens (see web/).
  if (Platform.OS === 'web') {
    const { AdminUsersWeb } = require('../web/Admin');
    return (
      <AdminUsersWeb
        sys={sys} meId={me.uid} myOrg={myOrg} canCreate={creatableRoles(myRole).length > 0} search={search} setSearch={setSearch} onSearch={handleSearch} searching={searching}
        results={results} clearResults={() => { setResults(null); setSearch(''); }} people={filteredStaff} total={staff.length} loading={loadingStaff}
        roleFilter={roleFilter} setRoleFilter={setRoleFilter} canEdit={canEdit} onEdit={openEditor}
      >
        {editing ? <RoleDialog target={editing} me={me} sysAdminCount={sysAdminCount} onClose={(changed) => { if (changed && results) handleSearch(); setEditing(null); }} /> : null}
      </AdminUsersWeb>
    );
  }

  const renderRow = (u, i) => {
    const editable = canEdit(u);
    return (
      <View key={u.id} style={styles.userRow}>
        {i > 0 ? <View style={styles.userLine} /> : null}
        <View style={styles.userAvatar}>
          <Text style={styles.userAvatarText}>{(u.fullName || 'U').charAt(0).toUpperCase()}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <View style={styles.userNameRow}>
            <Text style={styles.userName} numberOfLines={1}>{u.fullName || 'Unnamed'}{u.id === me.uid ? ' (you)' : ''}</Text>
            <RoleBadge role={u.role} style={{ marginLeft: 6 }} />
          </View>
          <Text style={styles.userMeta} numberOfLines={1}>
            {u.instituteId ? `ID ${u.instituteId}` : u.email}{sys ? ` · ${u.orgName || 'External'}` : ''}{u.department ? ` · ${u.department}` : ''}
          </Text>
        </View>
        {editable ? (
          <TouchableOpacity style={styles.editBtn} onPress={() => openEditor(u)} hitSlop={6} accessibilityLabel={`Manage ${u.fullName || 'user'}`}>
            <Ionicons name="create-outline" size={16} color={Brand.primary} />
          </TouchableOpacity>
        ) : null}
      </View>
    );
  };

  return (
    <ScrollView contentContainerStyle={styles.listContainer} keyboardShouldPersistTaps="handled">
      {(sys || myOrg) ? (
        <TouchableOpacity
          style={styles.createCard}
          onPress={() => router.push(sys ? '/organizations' : `/organization/${myOrg}`)}
          activeOpacity={0.85}
        >
          <View style={[styles.createIcon, { backgroundColor: Brand.accent }]}><Ionicons name="business" size={16} color="#fff" /></View>
          <View style={{ flex: 1 }}>
            <Text style={styles.createTitle}>{sys ? 'Organisations' : me.orgName || 'My organisation'}</Text>
            <Text style={styles.createSub}>{sys ? 'Create colleges / schools and manage them' : 'Departments and staff of your organisation'}</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={Brand.primary} />
        </TouchableOpacity>
      ) : (
        <View style={[styles.card, { backgroundColor: Brand.warningSoft }]}>
          <Text style={styles.userMeta}>Your account is not linked to an organisation yet. Ask the System Admin to assign you to one.</Text>
        </View>
      )}
      {creatableRoles(myRole).length > 0 && (
        <TouchableOpacity style={styles.createCard} onPress={() => router.push('/createAccount')} activeOpacity={0.85}>
          <View style={styles.createIcon}><Ionicons name="person-add" size={16} color="#fff" /></View>
          <View style={{ flex: 1 }}>
            <Text style={styles.createTitle}>Create an account</Text>
            <Text style={styles.createSub}>
              {isSysAdmin(myRole) ? 'New Organisation Admin or Department Head' : 'New Department Head'}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={Brand.primary} />
        </TouchableOpacity>
      )}
      <Text style={styles.sectionTitle}>Find a user</Text>
      <View style={styles.searchRow}>
        <View style={styles.searchBox}>
          <Ionicons name="search-outline" size={16} color="#8A86A0" />
          <TextInput
            style={styles.searchInput}
            placeholder="Institute ID or email"
            placeholderTextColor={Brand.placeholder}
            selectionColor={Brand.primary}
            autoCapitalize="none"
            value={search}
            onChangeText={setSearch}
            onSubmitEditing={handleSearch}
            returnKeyType="search"
          />
        </View>
        <TouchableOpacity style={styles.searchButton} onPress={handleSearch} disabled={searching} accessibilityLabel="Search user">
          {searching ? <ActivityIndicator color="#fff" size="small" /> : <Ionicons name="arrow-forward" size={16} color="#fff" />}
        </TouchableOpacity>
      </View>
      {results !== null && (
        <View style={[styles.listCard, { marginBottom: 12 }]}>
          {results.length === 0 ? <Text style={[styles.userMeta, { padding: 14 }]}>No user found with that Institute ID or email.</Text> : results.map(renderRow)}
        </View>
      )}

      <Text style={styles.sectionTitle}>{sys ? `Staff · ${staff.length}` : `Members · ${staff.length}`}</Text>
      {/* Text filters: active one bold violet with a short underline. */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
        {[
          { value: 'all', label: 'All' },
          { value: 'sysadmin', label: 'System Admins' },
          { value: 'orgadmin', label: 'Org Admins' },
          { value: 'head', label: 'Heads' },
          ...(sys ? [] : [{ value: 'user', label: 'Users' }]),
        ].filter((o) => sys || o.value !== 'sysadmin').map((o) => {
          const on = roleFilter === o.value;
          return (
            <TouchableOpacity key={o.value} onPress={() => setRoleFilter(o.value)} hitSlop={{ top: 8, bottom: 8 }} accessibilityRole="tab" accessibilityState={{ selected: on }}>
              <Text style={[styles.filterText, on && styles.filterTextOn]}>{o.label}</Text>
              <View style={[styles.filterLine, on && styles.filterLineOn]} />
            </TouchableOpacity>
          );
        })}
      </ScrollView>
      <View style={styles.listCard}>
        {loadingStaff ? <ActivityIndicator color={Brand.primary} style={{ padding: 14 }} />
          : filteredStaff.length === 0 ? <Text style={[styles.userMeta, { padding: 14 }]}>No one with this role yet.</Text>
            : filteredStaff.map(renderRow)}
      </View>

      {editing && (
        <RoleDialog
          target={editing}
          me={me}
          sysAdminCount={sysAdminCount}
          onClose={(changed) => {
            if (changed && results) {
              // refresh the search result so it shows the new role
              handleSearch();
            }
            setEditing(null);
          }}
        />
      )}
    </ScrollView>
  );
}

// ---------------- Screen ----------------
export default function AdminPanelScreen() {
  const { user } = useAuth();
  const router = useRouter();
  const allowed = canManageRoles(user?.role);
  const [tab, setTab] = useState('events');
  const [pendingEvents, setPendingEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [approving, setApproving] = useState(null);
  const sys = isSysAdmin(user?.role);
  const myOrg = user?.orgId || '';

  const noOrg = allowed && !sys && !myOrg; // Org Admin not yet linked to an organisation

  useEffect(() => {
    if (!allowed || noOrg) return;
    // Org Admin: only pending events of their own organisation.
    // System Admin: every pending event (can approve only the ones without an organisation).
    const q = sys
      ? query(collection(db, 'events'), where('status', '==', 'pending'))
      : query(collection(db, 'events'), where('status', '==', 'pending'), where('orgId', '==', myOrg));
    const unsub = onSnapshot(q, (snapshot) => {
      setPendingEvents(snapshot.docs.map((d) => ({ id: d.id, ...d.data() })));
      setLoading(false);
    }, (e) => { console.error('Pending events error:', e); setLoading(false); });
    return () => unsub();
  }, [allowed, sys, myOrg, noOrg]);

  // Events the current admin is actually allowed to approve come first.
  const sortedPending = useMemo(
    () => [...pendingEvents].sort((a, b) => Number(canApproveEvent(user, b)) - Number(canApproveEvent(user, a))),
    [pendingEvents, user]
  );
  const actionableCount = pendingEvents.filter((e) => canApproveEvent(user, e)).length;

  const handleApproval = (event, newStatus) => {
    // Approving opens the sheet: audience (organisation events) + featured.
    if (newStatus === 'approved') {
      setApproving(event);
      return;
    }
    appAlert(
      'Reject event?',
      `"${event.title}" by ${event.organizerName}`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Reject',
          style: 'destructive',
          onPress: async () => {
            try {
              await updateDoc(doc(db, 'events', event.id), {
                status: newStatus,
                isFeatured: false,
                reviewedBy: user.uid,
                reviewedByName: user.fullName || '',
              });
            } catch (error) {
              console.error('Error updating event status: ', error);
              appAlert('Error', 'Could not update the event.');
            }
          },
        },
      ]
    );
  };

  // Website: same data and actions, drawn for wide screens (see web/).
  if (Platform.OS === 'web') {
    const { AdminWeb } = require('../web/Admin');
    return (
      <AdminWeb
        allowed={allowed} sub={sys ? 'Approvals, users and roles' : user?.orgName || 'Your organisation'} tab={tab} setTab={setTab} count={actionableCount} noOrg={noOrg}
        loading={loading} events={sortedPending} canApprove={(e) => canApproveEvent(user, e)} onOpen={(e) => router.push(`/event/${e.id}`)}
        onReject={(e) => handleApproval(e, 'rejected')} onApprove={(e) => handleApproval(e, 'approved')} users={allowed ? <ManageRoles me={user} /> : null}
      >
        {approving ? <ApproveSheet event={approving} me={user} onClose={() => setApproving(null)} /> : null}
      </AdminWeb>
    );
  }

  if (!allowed) {
    return (
      <View style={styles.centered}>
        <View style={styles.emptyIcon}><Ionicons name="lock-closed-outline" size={32} color={Brand.textSubtle} /></View>
        <Text style={styles.emptyText}>Only System Admins and Organisation Admins can open this page.</Text>
      </View>
    );
  }

  const renderPendingEventCard = ({ item }) => {
    const mine = canApproveEvent(user, item);
    return (
    <View style={styles.pendingCard}>
      <View style={styles.pendingPill}>
        <View style={styles.pendingDot} />
        <Text style={styles.pendingText}>PENDING REVIEW</Text>
      </View>
      <TouchableOpacity onPress={() => router.push(`/event/${item.id}`)}>
        <Text style={styles.cardTitle}>{item.title}</Text>
      </TouchableOpacity>
      <View style={styles.organizerRow}>
        <Ionicons name="person-circle-outline" size={16} color={Brand.textSubtle} />
        <Text style={styles.cardOrganizer}>{item.organizerName}{item.department ? ` · ${item.department}` : ''}</Text>
        {item.organizerRole ? <RoleBadge role={item.organizerRole} style={{ marginLeft: 6 }} /> : null}
      </View>
      <View style={styles.organizerRow}>
        <Ionicons name="business-outline" size={15} color={Brand.textSubtle} />
        <Text style={styles.cardOrganizer}>{item.orgName || 'Platform event (no organisation)'}</Text>
      </View>
      <View style={styles.organizerRow}>
        <Ionicons name="calendar-outline" size={15} color={Brand.textSubtle} />
        <Text style={styles.cardOrganizer}>{formatDateTime(item.startDate)}</Text>
      </View>

      {item.requestedByName ? (
        <View style={styles.organizerRow}>
          <Ionicons name="paper-plane-outline" size={15} color={Brand.textSubtle} />
          <Text style={styles.cardOrganizer}>Requested by {item.requestedByName}</Text>
        </View>
      ) : null}
      <Text style={styles.cardDescription} numberOfLines={3}>{item.description}</Text>
      {!mine ? (
        <View style={styles.buttonContainer}>
          <Ionicons name="hourglass-outline" size={16} color={Brand.textSubtle} />
          <Text style={[styles.cardOrganizer, { flex: 1 }]}>Waiting for the Organisation Admin of {item.orgName || 'this organisation'} to review.</Text>
        </View>
      ) : (
      <View style={styles.buttonContainer}>
        <TouchableOpacity style={[styles.btn, styles.btnGhostDanger, { flex: 1 }]} onPress={() => handleApproval(item, 'rejected')}>
          <Ionicons name="close" size={16} color={Brand.error} />
          <Text style={[styles.btnText, { color: Brand.error }]}>Reject</Text>
        </TouchableOpacity>
        <TouchableOpacity style={[styles.btn, { backgroundColor: Brand.success, flex: 1 }]} onPress={() => handleApproval(item, 'approved')}>
          <Ionicons name="checkmark" size={16} color="#fff" />
          <Text style={[styles.btnText, { color: '#fff' }]}>Approve</Text>
        </TouchableOpacity>
      </View>
      )}
    </View>
    );
  };

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom', 'left', 'right']}>
      {/* No header bar: compact top row + text tabs instead. */}
      <Stack.Screen options={{ headerShown: false }} />
      <LinearGradient colors={['#ECE6FF', '#F6E8F3', '#F1E8FA', '#E3ECFF']} locations={[0, 0.35, 0.65, 1]} style={StyleSheet.absoluteFill} pointerEvents="none" />

      <View style={styles.head}>
        <View style={styles.topRow}>
          <TouchableOpacity style={styles.backRound} onPress={() => router.back()} hitSlop={8} accessibilityLabel="Back">
            <Ionicons name="arrow-back" size={20} color={INK} />
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            <Text style={styles.title} numberOfLines={1}>Admin Panel</Text>
            <Text style={styles.subtitle} numberOfLines={1}>{sys ? 'Approvals, users and roles' : user?.orgName || 'Your organisation'}</Text>
          </View>
        </View>
        <View style={styles.tabs}>
          {[['events', 'Approvals', actionableCount], ['roles', 'Users & Roles', 0]].map(([key, label, count]) => {
            const on = tab === key;
            return (
              <TouchableOpacity key={key} style={styles.tab} onPress={() => setTab(key)} accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={count ? `${label}, ${count}` : label}>
                <View style={styles.tabLabelRow}>
                  <Text style={[styles.tabText, on && styles.tabTextOn]}>{label}</Text>
                  {count > 0 ? <View style={styles.countDot}><Text style={styles.countDotText}>{count > 99 ? '99+' : count}</Text></View> : null}
                </View>
                <View style={[styles.tabUnderline, on && styles.tabUnderlineOn]} />
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      {approving && <ApproveSheet event={approving} me={user} onClose={() => setApproving(null)} />}

      {tab === 'roles' ? (
        <ManageRoles me={user} />
      ) : noOrg ? (
        <View style={styles.centered}>
          <View style={styles.emptyIcon}><Ionicons name="business-outline" size={32} color={Brand.textSubtle} /></View>
          <Text style={styles.emptyText}>Your account is not linked to an organisation yet. Ask the System Admin to assign you to one.</Text>
        </View>
      ) : loading ? (
        <View style={styles.centered}><ActivityIndicator size="large" color={Brand.primary} /></View>
      ) : (
        <FlatList
          data={sortedPending}
          ListHeaderComponent={
            <Text style={styles.scopeNote}>
              {sys
                ? 'You approve platform events (no organisation). Organisation events are approved by their own Organisation Admin.'
                : `Events of ${user?.orgName || 'your organisation'} waiting for your approval.`}
            </Text>
          }
          renderItem={renderPendingEventCard}
          keyExtractor={(item) => item.id}
          contentContainerStyle={[styles.listContainer, { flexGrow: 1 }]}
          ListEmptyComponent={
            <View style={styles.centered}>
              <View style={[styles.emptyIcon, { backgroundColor: Brand.successSoft }]}>
                <Ionicons name="checkmark-done" size={32} color={Brand.success} />
              </View>
              <Text style={styles.emptyText}>No pending events to review.</Text>
            </View>
          }
        />
      )}
    </SafeAreaView>
  );
}

const INK = '#1F1A3D';
const MUTED = '#5B5678';
const LINE = '#E9E5F5';

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F1ECFB' },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 20 },
  emptyIcon: { width: 64, height: 64, borderRadius: 32, backgroundColor: 'rgba(124,108,230,0.08)', alignItems: 'center', justifyContent: 'center' },
  emptyText: { fontSize: 14.5, color: MUTED, marginTop: 12, textAlign: 'center' },
  // Top row + text tabs
  head: { paddingHorizontal: 20, paddingTop: 8, borderBottomWidth: 1, borderBottomColor: LINE },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  backRound: {
    width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.85)', borderWidth: 1, borderColor: '#E6E1F7',
  },
  title: { fontSize: 22, fontWeight: '800', color: INK, letterSpacing: -0.5 },
  subtitle: { fontSize: 13, color: MUTED, marginTop: 1 },
  tabs: { flexDirection: 'row', gap: 26, paddingTop: 12 },
  tab: { paddingTop: 2 },
  tabLabelRow: { flexDirection: 'row', alignItems: 'flex-start' },
  tabText: { fontSize: 15, fontWeight: '600', color: '#8A86A0' },
  tabTextOn: { color: Brand.primary, fontWeight: '800' },
  tabUnderline: { height: 3, borderRadius: 2, marginTop: 8, marginBottom: -1, backgroundColor: 'transparent' },
  tabUnderlineOn: { backgroundColor: Brand.primary },
  countDot: {
    minWidth: 16, height: 16, borderRadius: 8, paddingHorizontal: 4, marginLeft: 3, marginTop: -4,
    backgroundColor: '#E5383B', alignItems: 'center', justifyContent: 'center',
  },
  countDotText: { color: '#FFFFFF', fontSize: 9.5, fontWeight: '800' },
  listContainer: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 24 },
  scopeNote: { fontSize: 12.5, color: MUTED, marginBottom: 10, lineHeight: 17 },
  card: { backgroundColor: '#FFFFFF', borderRadius: 18, padding: 12, marginBottom: 12, borderWidth: 1, borderColor: LINE },
  listCard: { backgroundColor: '#FFFFFF', borderRadius: 20, paddingVertical: 2, borderWidth: 1, borderColor: LINE },
  // Pending event card
  pendingCard: { backgroundColor: '#FFFFFF', borderRadius: 20, padding: 14, marginBottom: 10, borderWidth: 1, borderColor: LINE },
  pendingPill: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', backgroundColor: Brand.warningSoft, paddingHorizontal: 8, paddingVertical: 2, borderRadius: Radius.pill, marginBottom: 8 },
  pendingDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: Brand.warning, marginRight: 5 },
  pendingText: { fontSize: 10, fontWeight: '800', color: Brand.warning, letterSpacing: 0.8 },
  cardTitle: { fontSize: 16, fontWeight: '800', color: INK, letterSpacing: -0.2 },
  organizerRow: { flexDirection: 'row', alignItems: 'center', marginTop: 4 },
  cardOrganizer: { fontSize: 12.5, color: MUTED, marginLeft: 5 },
  cardDescription: { fontSize: 13, color: MUTED, marginTop: 8, lineHeight: 18 },
  buttonContainer: { flexDirection: 'row', alignItems: 'center', marginTop: 12, borderTopWidth: 1, borderTopColor: LINE, paddingTop: 10, gap: 8 },
  btn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingVertical: 9, paddingHorizontal: 14, borderRadius: 12 },
  btnText: { fontWeight: '700', fontSize: 14, marginLeft: 4 },
  btnPrimary: { backgroundColor: Brand.primary, flex: 1 },
  btnGhost: { backgroundColor: Brand.surfaceAlt, flex: 1 },
  btnGhostDanger: { backgroundColor: Brand.errorBg, borderWidth: 1, borderColor: Brand.errorSoft },
  // Shortcuts
  createCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(124,108,230,0.08)', borderWidth: 1, borderColor: '#D6CCFA', borderRadius: 16, paddingVertical: 9, paddingHorizontal: 10, marginBottom: 8 },
  createIcon: { width: 32, height: 32, borderRadius: 10, backgroundColor: Brand.primary, alignItems: 'center', justifyContent: 'center', marginRight: 10 },
  createTitle: { fontSize: 14.5, fontWeight: '800', color: INK },
  createSub: { fontSize: 12, color: MUTED, marginTop: 1 },
  sectionTitle: { fontSize: 15, fontWeight: '800', color: INK, marginBottom: 8, marginTop: 10, marginLeft: 2 },
  // Search
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 },
  searchBox: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, height: 40, paddingHorizontal: 12, borderRadius: 12, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E6E1F7' },
  searchInput: { flex: 1, fontSize: 14, color: INK, paddingVertical: 0 },
  searchButton: { width: 40, height: 40, borderRadius: 12, backgroundColor: Brand.primary, alignItems: 'center', justifyContent: 'center' },
  // Role text filters
  filterRow: { gap: 20, paddingHorizontal: 2, paddingBottom: 10 },
  filterText: { fontSize: 13.5, fontWeight: '600', color: '#8A86A0' },
  filterTextOn: { color: Brand.primary, fontWeight: '800' },
  filterLine: { height: 2, borderRadius: 1, marginTop: 5, backgroundColor: 'transparent' },
  filterLineOn: { backgroundColor: Brand.primary },
  // User row (compact)
  userRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 9, paddingHorizontal: 12 },
  userLine: { position: 'absolute', top: 0, left: 56, right: 12, height: 1, backgroundColor: LINE },
  userAvatar: { width: 34, height: 34, borderRadius: 17, backgroundColor: '#EFEBFF', alignItems: 'center', justifyContent: 'center', marginRight: 10 },
  userAvatarText: { fontSize: 14, fontWeight: '800', color: Brand.primary },
  userNameRow: { flexDirection: 'row', alignItems: 'center' },
  userName: { flexShrink: 1, fontSize: 14, fontWeight: '700', color: INK },
  userMeta: { fontSize: 12, color: MUTED, marginTop: 2 },
  editBtn: { width: 32, height: 32, borderRadius: 16, backgroundColor: '#EFEBFF', alignItems: 'center', justifyContent: 'center', marginLeft: 8 },
  backdrop: { flex: 1, backgroundColor: Brand.overlay },
  sheet: { backgroundColor: Brand.surface, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, paddingTop: 10, paddingBottom: 30 },
  sheetHandle: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: Brand.borderStrong, marginBottom: 14 },
  sheetTitle: { fontSize: 20, fontWeight: '800', color: Brand.text },
  sheetSub: { fontSize: 13.5, color: Brand.textSubtle, marginTop: 2, marginBottom: 14 },
  fieldLabel: { fontSize: 13, fontWeight: '700', color: Brand.text, marginBottom: 8 },
  roleOption: { flexDirection: 'row', alignItems: 'center', padding: 12, borderRadius: Radius.md, borderWidth: 1.5, borderColor: Brand.border, marginBottom: 8 },
  roleOptionActive: { borderColor: Brand.primary, backgroundColor: Brand.primarySoft },
  roleIcon: { width: 38, height: 38, borderRadius: 11, alignItems: 'center', justifyContent: 'center', marginRight: 12 },
  roleName: { fontSize: 15, fontWeight: '700', color: Brand.text },
  roleDesc: { fontSize: 12.5, color: Brand.textSubtle, marginTop: 1 },
  sheetActions: { flexDirection: 'row', gap: 10, marginTop: 16 },
});
