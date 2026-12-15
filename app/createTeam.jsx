// Create / edit a team. Members are real HeckFest accounts, found by searching their name or
// email. Adding someone sends them an INVITATION (bell screen + phone notification); they join
// the team once they accept. You (the leader) are always in the team. Opening an older team (members saved as
// name + phone) upgrades it: members are matched to accounts by phone number and invited, and
// anyone without an account is listed so you can replace them.
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import { doc, getDoc } from 'firebase/firestore';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Keyboard, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Avatar from '../components/Avatar';
import { Brand, Radius, Shadow } from '../constants/brand';
import { roleMeta } from '../constants/roles';
import { useAuth } from '../context/Authcontext';
import { db } from '../firebaseConfig';
import { appAlert } from '../lib/dialog';
import { MAX_TEAM, isLegacyTeam, matchUsersByPhone, memberSummary, saveTeam } from '../lib/teams';
import { searchPeople } from '../lib/userSearch';

const DEBOUNCE_MS = 350;

export default function CreateTeamScreen() {
  const { user } = useAuth();
  const router = useRouter();
  const navigation = useNavigation();
  const { id, maxSize, minSize, eventName } = useLocalSearchParams();
  const teamId = typeof id === 'string' && id ? id : null;
  // Opened from an event's team picker: that event's team size applies here.
  const eventMax = Number(maxSize);
  const eventMin = Number(minSize);
  const limit = Number.isInteger(eventMax) && eventMax >= 1 ? Math.min(MAX_TEAM, eventMax) : MAX_TEAM;
  const forEvent = limit < MAX_TEAM || (Number.isInteger(eventMin) && eventMin > 1);
  const uid = user?.uid;

  const [teamName, setTeamName] = useState('');
  const [members, setMembers] = useState([]); // accepted members (not you): [{ uid, name, orgName }]
  const [invited, setInvited] = useState([]); // invited, waiting for their answer: [{ uid, name, orgName }]
  const [fresh, setFresh] = useState([]); // uids invited in THIS edit (new invitations)
  const [missing, setMissing] = useState([]); // legacy members without an account: [{ name, contact }]
  const [loadingTeam, setLoadingTeam] = useState(!!teamId);
  const [saving, setSaving] = useState(false);
  const [nameError, setNameError] = useState('');

  const [term, setTerm] = useState('');
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const latest = useRef(0);

  useEffect(() => {
    navigation.setOptions({ title: teamId ? 'Edit Team' : 'Create a New Team' });
  }, [navigation, teamId]);

  // Editing: load the team (and upgrade an older one).
  useEffect(() => {
    if (!teamId || !uid) return;
    (async () => {
      try {
        const snap = await getDoc(doc(db, 'teams', teamId));
        if (!snap.exists() || snap.data().leaderId !== uid) {
          appAlert('Team not found', 'Only the team leader can edit this team.');
          router.back();
          return;
        }
        const t = snap.data();
        setTeamName(t.teamName || '');
        if (!isLegacyTeam(t)) {
          setMembers((t.members || []).filter((m) => m.uid && m.uid !== uid));
          setInvited((t.invites || []).filter((m) => m.uid && m.uid !== uid).map((m) => ({ uid: m.uid, name: m.name, orgName: m.orgName || '' })));
        } else {
          const contacts = (t.members || []).map((m) => m.contact);
          const found = await matchUsersByPhone(contacts);
          const matched = [];
          const notFound = [];
          (t.members || []).forEach((m) => {
            const key = String(m.contact || '').replace(/\D/g, '').slice(-10);
            const u = found[key];
            if (u && u.uid !== uid && !matched.some((x) => x.uid === u.uid)) matched.push(memberSummary(u));
            else if (!u) notFound.push({ name: m.name || 'Member', contact: m.contact || '' });
          });
          setInvited(matched);
          setFresh(matched.map((m) => m.uid));
          setMissing(notFound);
        }
      } catch {
        appAlert('Error', 'Could not load the team. Please try again.');
      } finally {
        setLoadingTeam(false);
      }
    })();
  }, [teamId, uid, router]);

  // Debounced account search.
  useEffect(() => {
    const t = term.trim();
    if (!t) return undefined;
    const ticket = latest.current + 1;
    latest.current = ticket;
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const found = await searchPeople(t, { excludeUid: uid, max: 10 });
        if (latest.current === ticket) setResults(found);
      } finally {
        if (latest.current === ticket) setSearching(false);
      }
    }, DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [term, uid]);

  const total = 1 + members.length + invited.length; // you + members + pending invitations
  const full = total >= limit;
  const inTeam = (id2) => members.some((m) => m.uid === id2) || invited.some((m) => m.uid === id2);
  const addMember = (p) => {
    if (inTeam(p.uid)) return;
    if (full) {
      appAlert('Team is full', limit < MAX_TEAM
        ? `${eventName ? `"${eventName}"` : 'This event'} allows at most ${limit} people per team (members + pending invitations), including you.`
        : `A team can have at most ${MAX_TEAM} people (members + pending invitations), including you.`);
      return;
    }
    setInvited((list) => [...list, { uid: p.uid, name: p.name, orgName: p.orgName || '' }]);
    setFresh((list) => [...list, p.uid]);
    setTerm('');
    setResults([]);
  };
  const removeMember = (memberUid) => setMembers((list) => list.filter((m) => m.uid !== memberUid));
  const cancelInvite = (memberUid) => {
    setInvited((list) => list.filter((m) => m.uid !== memberUid));
    setFresh((list) => list.filter((x) => x !== memberUid));
  };

  const save = async () => {
    const name = teamName.trim();
    if (!name) { setNameError('Enter a team name'); return; }
    if (name.length > 60) { setNameError('Use at most 60 characters'); return; }
    setNameError('');
    if (!uid) return;
    Keyboard.dismiss();
    setSaving(true);
    try {
      const saved = await saveTeam({
        teamId,
        user,
        teamName: name,
        keepMemberIds: members.map((m) => m.uid),
        invited,
        fresh,
      });
      const sent = saved.invitedIds.filter((x) => fresh.includes(x)).length;
      const n = saved.memberIds.length;
      const lines = [`"${name}" has ${n} member${n !== 1 ? 's' : ''}.`];
      if (sent) lines.push(`Invitation${sent !== 1 ? 's' : ''} sent to ${sent} ${sent !== 1 ? 'people' : 'person'}. They join the team once they accept.`);
      else if (saved.invitedIds.length) lines.push(`${saved.invitedIds.length} invitation${saved.invitedIds.length !== 1 ? 's are' : ' is'} still waiting for a reply.`);
      appAlert(teamId ? 'Team updated' : 'Team created', lines.join('\n\n'), undefined, { type: 'success' });
      router.back();
    } catch {
      appAlert('Error', 'Could not save the team. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  if (loadingTeam) {
    return <View style={styles.centered}><ActivityIndicator size="large" color={Brand.primary} /></View>;
  }

  const typing = term.trim().length > 0;
  const shownResults = results.filter((r) => r.uid !== uid && !inTeam(r.uid));

  return (
    <SafeAreaView style={styles.container} edges={['bottom', 'left', 'right']}>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <Text style={styles.label}>Team name</Text>
        <TextInput
          style={[styles.input, nameError && styles.inputError]}
          placeholder="e.g. Code Crusaders"
          placeholderTextColor={Brand.placeholder}
          selectionColor={Brand.primary}
          value={teamName}
          onChangeText={(t) => { setTeamName(t); if (nameError) setNameError(''); }}
          maxLength={60}
        />
        {nameError ? <Text style={styles.fieldError}>{nameError}</Text> : null}

        {forEvent ? (
          <View style={styles.eventBox}>
            <Ionicons name="people-circle-outline" size={20} color={Brand.primary} />
            <Text style={styles.eventBoxText}>
              {eventName ? `For "${eventName}": ` : 'For this event: '}
              {Number.isInteger(eventMin) && eventMin > 1
                ? (eventMin === limit ? `exactly ${limit} people per team` : `${eventMin}–${limit} people per team`)
                : `up to ${limit} people per team`}
              , including you. Only members who accept their invitation count.
            </Text>
          </View>
        ) : null}

        {total > limit ? (
          <Text style={[styles.fieldError, { marginTop: 12 }]}>
            This team has {total} people, more than the {limit} this event allows. Remove {total - limit} to register it.
          </Text>
        ) : null}

        {missing.length ? (
          <View style={styles.warnBox}>
            <View style={styles.warnHead}>
              <Ionicons name="alert-circle" size={18} color={Brand.warning} />
              <Text style={styles.warnTitle}>Not on HeckFest yet</Text>
            </View>
            <Text style={styles.warnText}>
              Team members now need a HeckFest account so they get their own ticket, certificate and points.
              Members found by their phone number will be invited when you save. These people were not found and
              will be removed — ask them to sign up, then invite them below.
            </Text>
            {missing.map((m, i) => (
              <Text key={`${m.contact}-${i}`} style={styles.warnItem}>• {m.name}{m.contact ? ` (${m.contact})` : ''}</Text>
            ))}
          </View>
        ) : null}

        <View style={styles.sectionRow}>
          <Text style={styles.section}>Members</Text>
          <Text style={[styles.sectionCount, total > limit && { color: Brand.error }]}>{total}/{limit}</Text>
        </View>

        <View style={styles.memberRow}>
          <Avatar name={user?.fullName} id={uid} size={40} />
          <View style={styles.memberBody}>
            <Text style={styles.memberName} numberOfLines={1}>{user?.fullName || 'You'} (you)</Text>
            <Text style={styles.memberSub} numberOfLines={1}>{user?.orgName || 'Team leader'}</Text>
          </View>
          <View style={styles.leaderPill}><Ionicons name="star" size={11} color={Brand.accentText} /><Text style={styles.leaderText}>LEADER</Text></View>
        </View>
        {members.map((m) => (
          <View key={m.uid} style={styles.memberRow}>
            <Avatar name={m.name} id={m.uid} size={40} />
            <View style={styles.memberBody}>
              <Text style={styles.memberName} numberOfLines={1}>{m.name}</Text>
              {m.orgName ? <Text style={styles.memberSub} numberOfLines={1}>{m.orgName}</Text> : null}
            </View>
            <TouchableOpacity onPress={() => removeMember(m.uid)} hitSlop={8} accessibilityLabel={`Remove ${m.name}`} style={styles.removeBtn}>
              <Ionicons name="close" size={18} color={Brand.error} />
            </TouchableOpacity>
          </View>
        ))}

        {invited.length ? (
          <>
            <View style={styles.sectionRow}>
              <Text style={styles.sectionSmall}>Invited · waiting for reply</Text>
            </View>
            {invited.map((m) => (
              <View key={m.uid} style={[styles.memberRow, styles.invitedRow]}>
                <Avatar name={m.name} id={m.uid} size={40} />
                <View style={styles.memberBody}>
                  <Text style={styles.memberName} numberOfLines={1}>{m.name}</Text>
                  <View style={styles.pendingRow}>
                    <Ionicons name="hourglass-outline" size={12} color={Brand.warning} />
                    <Text style={styles.pendingText} numberOfLines={1}>
                      {fresh.includes(m.uid) ? 'Invitation sent when you save' : 'Invited · not answered yet'}
                    </Text>
                  </View>
                </View>
                <TouchableOpacity onPress={() => cancelInvite(m.uid)} hitSlop={8} accessibilityLabel={`Cancel invitation for ${m.name}`} style={styles.removeBtn}>
                  <Ionicons name="close" size={18} color={Brand.error} />
                </TouchableOpacity>
              </View>
            ))}
          </>
        ) : null}

        {!full ? (
          <>
            <Text style={[styles.label, { marginTop: 18 }]}>Invite a member</Text>
            <View style={styles.searchBox}>
              <Ionicons name="search" size={17} color={Brand.placeholder} />
              <TextInput
                style={styles.searchInput}
                value={term}
                onChangeText={setTerm}
                placeholder="Search by name or email"
                placeholderTextColor={Brand.placeholder}
                autoCorrect={false}
                autoCapitalize="none"
              />
              {searching ? <ActivityIndicator size="small" color={Brand.primary} /> : term ? (
                <TouchableOpacity onPress={() => { setTerm(''); setResults([]); }} hitSlop={8}>
                  <Ionicons name="close-circle" size={18} color={Brand.placeholder} />
                </TouchableOpacity>
              ) : null}
            </View>
            {typing ? (
              <View style={styles.results}>
                {shownResults.map((p) => (
                  <TouchableOpacity key={p.uid} style={styles.resultRow} onPress={() => addMember(p)} activeOpacity={0.7}>
                    <Avatar name={p.name} id={p.uid} size={36} />
                    <View style={styles.memberBody}>
                      <Text style={styles.memberName} numberOfLines={1}>{p.name}</Text>
                      <Text style={styles.memberSub} numberOfLines={1}>
                        {[p.role && p.role !== 'user' ? roleMeta(p.role).label : null, p.orgName, p.department].filter(Boolean).join(' · ') || 'HeckFest member'}
                      </Text>
                    </View>
                    <View style={styles.inviteChip}><Ionicons name="paper-plane" size={13} color={Brand.onPrimary} /><Text style={styles.inviteChipText}>Invite</Text></View>
                  </TouchableOpacity>
                ))}
                {!searching && shownResults.length === 0 ? (
                  <Text style={styles.noResults}>No account found. Members must sign up on HeckFest first.</Text>
                ) : null}
              </View>
            ) : (
              <Text style={styles.hint}>People you add get an invitation in their notifications and join once they accept. Everyone in the team gets the same QR ticket, and their own certificate and points.</Text>
            )}
          </>
        ) : (
          <Text style={styles.hint}>The team is full ({limit} people, including pending invitations).</Text>
        )}
      </ScrollView>

      <View style={styles.footer}>
        <TouchableOpacity style={[styles.saveButton, saving && { opacity: 0.7 }]} onPress={save} disabled={saving} activeOpacity={0.85}>
          {saving ? <ActivityIndicator color={Brand.onPrimary} /> : (
            <Text style={styles.saveText}>
              {teamId ? 'Save Changes' : 'Create Team'}
              {fresh.filter((x) => invited.some((m) => m.uid === x)).length ? ` · invite ${fresh.filter((x) => invited.some((m) => m.uid === x)).length}` : ''}
            </Text>
          )}
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Brand.canvas },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: Brand.canvas },
  scroll: { padding: 18, paddingBottom: 30 },
  label: { fontSize: 13, fontWeight: '700', color: Brand.text, marginBottom: 8 },
  input: { backgroundColor: Brand.surface, paddingHorizontal: 14, paddingVertical: 13, borderRadius: Radius.md, fontSize: 15.5, color: Brand.text, borderWidth: 1.5, borderColor: Brand.inputBorder },
  inputError: { borderColor: Brand.error },
  fieldError: { color: Brand.error, fontSize: 12.5, marginTop: 6 },
  eventBox: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, backgroundColor: Brand.primarySoft, borderRadius: Radius.md, padding: 12, marginTop: 16 },
  eventBoxText: { flex: 1, fontSize: 13, color: Brand.primaryDark, lineHeight: 19, fontWeight: '600' },
  warnBox: { backgroundColor: Brand.warningSoft, borderRadius: Radius.md, padding: 12, marginTop: 16 },
  warnHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  warnTitle: { fontWeight: '800', color: Brand.warning, fontSize: 14 },
  warnText: { fontSize: 12.5, color: Brand.text, marginTop: 6, lineHeight: 18 },
  warnItem: { fontSize: 13, color: Brand.text, marginTop: 4, fontWeight: '600' },
  sectionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 22, marginBottom: 8 },
  section: { fontSize: 17, fontWeight: '800', color: Brand.text },
  sectionCount: { fontSize: 13, fontWeight: '800', color: Brand.primary },
  memberRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: Brand.surface, borderRadius: Radius.md, padding: 10, marginBottom: 8, borderWidth: 1, borderColor: Brand.border },
  memberBody: { flex: 1, marginLeft: 10, minWidth: 0 },
  memberName: { fontSize: 15, fontWeight: '700', color: Brand.text },
  memberSub: { fontSize: 12.5, color: Brand.textSubtle, marginTop: 1 },
  leaderPill: { flexDirection: 'row', alignItems: 'center', gap: 3, backgroundColor: Brand.accentSoft, paddingHorizontal: 8, paddingVertical: 3, borderRadius: Radius.pill },
  leaderText: { fontSize: 10, fontWeight: '800', color: Brand.accentText, letterSpacing: 0.5 },
  sectionSmall: { fontSize: 14, fontWeight: '800', color: Brand.textMuted },
  invitedRow: { borderStyle: 'dashed', borderColor: Brand.borderStrong },
  pendingRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 },
  pendingText: { fontSize: 12, color: Brand.warning, fontWeight: '600' },
  inviteChip: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: Brand.primary, paddingHorizontal: 10, paddingVertical: 6, borderRadius: Radius.pill },
  inviteChipText: { color: Brand.onPrimary, fontSize: 12.5, fontWeight: '800' },
  removeBtn: { width: 32, height: 32, borderRadius: 16, backgroundColor: Brand.errorBg, alignItems: 'center', justifyContent: 'center' },
  searchBox: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: Brand.surface, borderRadius: Radius.md, paddingHorizontal: 12, height: 46, borderWidth: 1.5, borderColor: Brand.inputBorder },
  searchInput: { flex: 1, fontSize: 15, color: Brand.text, paddingVertical: 0 },
  results: { backgroundColor: Brand.surface, borderRadius: Radius.md, marginTop: 8, borderWidth: 1, borderColor: Brand.border, overflow: 'hidden', ...Shadow.sm },
  resultRow: { flexDirection: 'row', alignItems: 'center', padding: 10, borderBottomWidth: 1, borderBottomColor: Brand.border },
  noResults: { padding: 14, fontSize: 13.5, color: Brand.textMuted, textAlign: 'center' },
  hint: { fontSize: 12.5, color: Brand.textSubtle, marginTop: 10, lineHeight: 18 },
  footer: { padding: 16, backgroundColor: Brand.surface, borderTopWidth: 1, borderTopColor: Brand.border },
  saveButton: { backgroundColor: Brand.primary, paddingVertical: 15, borderRadius: Radius.md, alignItems: 'center' },
  saveText: { color: Brand.onPrimary, fontSize: 16, fontWeight: '800' },
});
