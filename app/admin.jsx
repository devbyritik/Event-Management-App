// Admin Panel — System Admin & Organisation Admin only.
//  • Approvals: an event can only be approved by the Organisation Admin of the
//    organisation it belongs to. Events with no organisation (created by
//    platform-level staff) are approved by a System Admin.
//  • Users & Roles: find users and change role / organisation / department.
//      System Admin       → any role, any organisation.
//      Organisation Admin → Head or User, only inside their own organisation.
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { collection, doc, getDocs, onSnapshot, query, updateDoc, where } from 'firebase/firestore';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import ChipSelect from '../components/ChipSelect';
import FeatureToggle from '../components/FeatureToggle';
import RoleBadge from '../components/RoleBadge';
import { Brand, Radius, Shadow } from '../constants/brand';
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

  const renderRow = (u) => {
    const editable = canEdit(u);
    return (
      <View key={u.id} style={styles.userRow}>
        <View style={styles.userAvatar}>
          <Text style={styles.userAvatarText}>{(u.fullName || 'U').charAt(0).toUpperCase()}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.userName}>{u.fullName || 'Unnamed'}{u.id === me.uid ? ' (you)' : ''}</Text>
          <Text style={styles.userMeta} numberOfLines={1}>
            {u.instituteId ? `ID ${u.instituteId}` : u.email}{sys ? ` · ${u.orgName || 'External'}` : ''}{u.department ? ` · ${u.department}` : ''}
          </Text>
          <RoleBadge role={u.role} style={{ marginTop: 6 }} />
        </View>
        {editable ? (
          <TouchableOpacity style={styles.editBtn} onPress={() => openEditor(u)}>
            <Ionicons name="create-outline" size={16} color={Brand.primary} />
            <Text style={styles.editBtnText}>Manage</Text>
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
          <View style={[styles.createIcon, { backgroundColor: Brand.accent }]}><Ionicons name="business" size={20} color="#fff" /></View>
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
          <View style={styles.createIcon}><Ionicons name="person-add" size={20} color="#fff" /></View>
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
        <TextInput
          style={styles.searchInput}
          placeholder="Institute ID or email"
          placeholderTextColor={Brand.placeholder}
          autoCapitalize="none"
          value={search}
          onChangeText={setSearch}
          onSubmitEditing={handleSearch}
          returnKeyType="search"
        />
        <TouchableOpacity style={styles.searchButton} onPress={handleSearch} disabled={searching}>
          {searching ? <ActivityIndicator color="#fff" /> : <Ionicons name="search" size={20} color="#fff" />}
        </TouchableOpacity>
      </View>
      {results !== null && (
        <View style={styles.card}>
          {results.length === 0 ? <Text style={styles.userMeta}>No user found with that Institute ID or email.</Text> : results.map(renderRow)}
        </View>
      )}

      <Text style={styles.sectionTitle}>{sys ? `Staff (${staff.length})` : `Members of ${me.orgName || 'your organisation'} (${staff.length})`}</Text>
      <ChipSelect
        size="sm"
        style={{ marginBottom: 12 }}
        value={roleFilter}
        onChange={setRoleFilter}
        options={[
          { value: 'all', label: 'All' },
          { value: 'sysadmin', label: 'System Admins' },
          { value: 'orgadmin', label: 'Org Admins' },
          { value: 'head', label: 'Heads' },
          ...(sys ? [] : [{ value: 'user', label: 'Users' }]),
        ].filter((o) => sys || o.value !== 'sysadmin')}
      />
      <View style={styles.card}>
        {loadingStaff ? <ActivityIndicator color={Brand.primary} />
          : filteredStaff.length === 0 ? <Text style={styles.userMeta}>No one with this role yet.</Text>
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
    <View style={styles.card}>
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
      <Text style={styles.cardDescription} numberOfLines={4}>{item.description}</Text>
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
    <SafeAreaView style={styles.container} edges={['bottom', 'left', 'right']}>
      <View style={styles.tabBarWrap}>
        <View style={styles.tabBar}>
          {[['events', `Approvals${actionableCount ? ` (${actionableCount})` : ''}`], ['roles', 'Users & Roles']].map(([key, label]) => (
            <TouchableOpacity key={key} style={[styles.tab, tab === key && styles.tabActive]} onPress={() => setTab(key)}>
              <Text style={[styles.tabText, tab === key && styles.tabTextActive]}>{label}</Text>
            </TouchableOpacity>
          ))}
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

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Brand.canvas },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 20, backgroundColor: Brand.canvas },
  emptyIcon: { width: 72, height: 72, borderRadius: 36, backgroundColor: Brand.surfaceAlt, alignItems: 'center', justifyContent: 'center' },
  emptyText: { fontSize: 15.5, color: Brand.textMuted, marginTop: 16, textAlign: 'center' },
  listContainer: { padding: 16 },
  scopeNote: { fontSize: 12.5, color: Brand.textSubtle, marginBottom: 12, lineHeight: 18 },
  card: { backgroundColor: Brand.surface, borderRadius: Radius.lg, padding: 16, marginBottom: 16, borderWidth: 1, borderColor: Brand.border, ...Shadow.sm },
  pendingPill: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', backgroundColor: Brand.warningSoft, paddingHorizontal: 9, paddingVertical: 3, borderRadius: Radius.pill, marginBottom: 10 },
  pendingDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: Brand.warning, marginRight: 6 },
  pendingText: { fontSize: 10.5, fontWeight: '800', color: Brand.warning, letterSpacing: 0.8 },
  cardTitle: { fontSize: 18, fontWeight: '800', color: Brand.text, letterSpacing: -0.2 },
  organizerRow: { flexDirection: 'row', alignItems: 'center', marginTop: 6 },
  cardOrganizer: { fontSize: 13.5, color: Brand.textSubtle, marginLeft: 5 },
  cardDescription: { fontSize: 14, color: Brand.textMuted, marginTop: 10, lineHeight: 20 },
  buttonContainer: { flexDirection: 'row', marginTop: 16, borderTopWidth: 1, borderTopColor: Brand.border, paddingTop: 14, gap: 10 },
  btn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingVertical: 11, paddingHorizontal: 16, borderRadius: Radius.md },
  btnText: { fontWeight: '700', fontSize: 14.5, marginLeft: 4 },
  btnPrimary: { backgroundColor: Brand.primary, flex: 1 },
  btnGhost: { backgroundColor: Brand.surfaceAlt, flex: 1 },
  btnGhostDanger: { backgroundColor: Brand.errorBg, borderWidth: 1, borderColor: Brand.errorSoft },
  tabBarWrap: { backgroundColor: Brand.surface, paddingHorizontal: 16, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: Brand.border },
  tabBar: { flexDirection: 'row', backgroundColor: Brand.surfaceAlt, borderRadius: Radius.md, padding: 4 },
  tab: { flex: 1, paddingVertical: 10, alignItems: 'center', borderRadius: 10 },
  tabActive: { backgroundColor: Brand.surface, ...Shadow.sm },
  tabText: { fontSize: 14, color: Brand.textSubtle, fontWeight: '600' },
  tabTextActive: { color: Brand.primary, fontWeight: '700' },
  createCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: Brand.primarySoft, borderWidth: 1, borderColor: Brand.primaryBorder, borderRadius: Radius.lg, padding: 14, marginBottom: 18 },
  createIcon: { width: 40, height: 40, borderRadius: 12, backgroundColor: Brand.primary, alignItems: 'center', justifyContent: 'center', marginRight: 12 },
  createTitle: { fontSize: 15.5, fontWeight: '800', color: Brand.text },
  createSub: { fontSize: 12.5, color: Brand.textMuted, marginTop: 1 },
  sectionTitle: { fontSize: 13, fontWeight: '800', color: Brand.textSubtle, marginBottom: 10, marginTop: 8, letterSpacing: 0.6, textTransform: 'uppercase' },
  searchRow: { flexDirection: 'row', marginBottom: 16 },
  searchInput: { flex: 1, backgroundColor: Brand.surface, borderRadius: Radius.md, borderWidth: 1.5, borderColor: Brand.inputBorder, paddingHorizontal: 14, paddingVertical: 12, fontSize: 15, color: Brand.text },
  searchButton: { backgroundColor: Brand.primary, borderRadius: Radius.md, paddingHorizontal: 16, justifyContent: 'center', marginLeft: 8 },
  userRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: Brand.border },
  userAvatar: { width: 40, height: 40, borderRadius: 20, backgroundColor: Brand.primarySoft, alignItems: 'center', justifyContent: 'center', marginRight: 12 },
  userAvatarText: { fontSize: 16, fontWeight: '800', color: Brand.primary },
  userName: { fontSize: 15.5, fontWeight: '700', color: Brand.text },
  userMeta: { fontSize: 12.5, color: Brand.textSubtle, marginTop: 2 },
  editBtn: { flexDirection: 'row', alignItems: 'center', backgroundColor: Brand.primarySoft, paddingHorizontal: 12, paddingVertical: 8, borderRadius: Radius.pill, marginLeft: 8 },
  editBtnText: { color: Brand.primary, fontWeight: '700', fontSize: 13, marginLeft: 4 },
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
