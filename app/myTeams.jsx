// My Teams — invitations waiting for your answer (Accept / Decline), teams you lead and teams
// you are a member of. Leader: edit / delete. Member: leave. Older teams (members saved as name + phone) show an
// "Update members" prompt: they must be linked to accounts before registering for events.
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { deleteDoc, doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { useState } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, Text, TouchableOpacity, View, Platform } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Avatar from '../components/Avatar';
import { Brand, Radius, Shadow } from '../constants/brand';
import { useAuth } from '../context/Authcontext';
import { db } from '../firebaseConfig';
import { appAlert } from '../lib/dialog';
import { acceptTeamInvite, declineTeamInvite, isLegacyTeam, useMyTeams, useTeamInvites } from '../lib/teams';

function InviteCard({ invite, busy, onAccept, onDecline }) {
  const names = invite.members.map((m) => m.name).filter(Boolean);
  return (
    <View style={styles.inviteCard}>
      <View style={styles.cardHead}>
        <View style={[styles.teamAvatar, { backgroundColor: Brand.surface }]}><Ionicons name="mail-unread-outline" size={20} color={Brand.primary} /></View>
        <View style={{ flex: 1, marginLeft: 12 }}>
          <Text style={styles.inviteTag}>TEAM INVITATION</Text>
          <Text style={styles.teamName} numberOfLines={1}>{invite.teamName}</Text>
          <Text style={styles.teamMeta} numberOfLines={2}>
            {invite.leaderName} invited you{names.length ? ` · ${names.length} member${names.length !== 1 ? 's' : ''}: ${names.slice(0, 4).join(', ')}${names.length > 4 ? ` +${names.length - 4}` : ''}` : ''}
          </Text>
        </View>
      </View>
      <View style={styles.inviteActions}>
        <TouchableOpacity style={[styles.inviteBtn, styles.declineBtn]} onPress={onDecline} disabled={busy}>
          <Text style={[styles.inviteBtnText, { color: Brand.textMuted }]}>Decline</Text>
        </TouchableOpacity>
        <TouchableOpacity style={[styles.inviteBtn, styles.acceptBtn]} onPress={onAccept} disabled={busy}>
          {busy ? <ActivityIndicator size="small" color={Brand.onPrimary} /> : (
            <>
              <Ionicons name="checkmark" size={17} color={Brand.onPrimary} />
              <Text style={[styles.inviteBtnText, { color: Brand.onPrimary }]}>Accept</Text>
            </>
          )}
        </TouchableOpacity>
      </View>
    </View>
  );
}

export default function MyTeamsScreen() {
  const { user } = useAuth();
  const router = useRouter();
  const uid = user?.uid;
  const { teams, loading } = useMyTeams(uid);
  const { invites } = useTeamInvites(uid);
  const [busyId, setBusyId] = useState('');

  const accept = async (invite) => {
    setBusyId(invite.teamId);
    try {
      await acceptTeamInvite(invite.teamId, user);
      appAlert('You joined the team', `You are now a member of "${invite.teamName}". You'll see its events and QR ticket when the leader registers it.`, undefined, { type: 'success' });
    } catch {
      appAlert('Could not join', 'This invitation may have been cancelled, or the team is gone. Please try again.');
    } finally {
      setBusyId('');
    }
  };

  const confirmDecline = (invite) => {
    appAlert('Decline invitation?', `You won't join "${invite.teamName}". ${invite.leaderName} can invite you again later.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Decline', style: 'destructive', onPress: async () => {
          setBusyId(invite.teamId);
          try { await declineTeamInvite(invite.teamId, uid); }
          catch { appAlert('Error', 'Could not decline the invitation. Please try again.'); }
          finally { setBusyId(''); }
        },
      },
    ], { type: 'danger' });
  };

  const confirmDelete = (team) => {
    appAlert('Delete team?', `"${team.teamName}" will be removed for everyone. Events it is already registered for are not affected.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete', style: 'destructive', onPress: async () => {
          setBusyId(team.id);
          try { await deleteDoc(doc(db, 'teams', team.id)); }
          catch { appAlert('Error', 'Could not delete the team. Please try again.'); }
          finally { setBusyId(''); }
        },
      },
    ], { type: 'danger' });
  };

  const confirmLeave = (team) => {
    appAlert('Leave team?', `You will be removed from "${team.teamName}". Events the team already registered you for are not affected.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Leave', style: 'destructive', onPress: async () => {
          setBusyId(team.id);
          try {
            const keep = (team.members || []).filter((m) => m.uid !== uid);
            await updateDoc(doc(db, 'teams', team.id), {
              members: keep,
              memberIds: keep.map((m) => m.uid),
              updatedAt: serverTimestamp(),
            });
          } catch {
            appAlert('Error', 'Could not leave the team. Please try again.');
          } finally {
            setBusyId('');
          }
        },
      },
    ], { type: 'danger' });
  };

  // Website: same data and actions, drawn for wide screens (see web/).
  if (Platform.OS === 'web') {
    const MyTeamsWeb = require('../web/MyTeams').default;
    return <MyTeamsWeb uid={uid} teams={teams} invites={invites} loading={loading} busyId={busyId} accept={accept} decline={confirmDecline} remove={confirmDelete} leave={confirmLeave} />;
  }

  if (loading) {
    return <View style={styles.centered}><ActivityIndicator size="large" color={Brand.primary} /></View>;
  }

  const renderTeam = ({ item }) => {
    const leader = item.leaderId === uid;
    const legacy = isLegacyTeam(item);
    const members = item.members || [];
    const pending = item.invites || [];
    const busy = busyId === item.id;
    return (
      <View style={styles.card}>
        <View style={styles.cardHead}>
          <View style={styles.teamAvatar}><Text style={styles.teamAvatarText}>{(item.teamName || '?').charAt(0).toUpperCase()}</Text></View>
          <View style={{ flex: 1, marginLeft: 12 }}>
            <Text style={styles.teamName} numberOfLines={1}>{item.teamName}</Text>
            <Text style={styles.teamMeta}>
              {members.length} member{members.length !== 1 ? 's' : ''}{pending.length ? ` · ${pending.length} invited` : ''} · {leader ? 'You lead this team' : `Leader: ${item.leaderName || '—'}`}
            </Text>
          </View>
          {leader ? <View style={styles.leaderPill}><Ionicons name="star" size={11} color={Brand.accentText} /><Text style={styles.leaderPillText}>LEADER</Text></View> : null}
        </View>

        {legacy ? (
          <View style={styles.warnBox}>
            <Ionicons name="alert-circle-outline" size={16} color={Brand.warning} />
            <Text style={styles.warnText}>
              Members of this older team aren&apos;t linked to HeckFest accounts. Update it before registering for events.
            </Text>
          </View>
        ) : null}

        <View style={styles.members}>
          {members.map((m, i) => (
            <View key={m.uid || `${m.name}-${i}`} style={styles.memberRow}>
              <Avatar name={m.name} id={m.uid || m.contact || String(i)} size={30} />
              <Text style={styles.memberName} numberOfLines={1}>
                {m.name || 'Member'}{m.uid === uid ? ' (you)' : ''}
              </Text>
              {m.uid && m.uid === item.leaderId ? <Ionicons name="star" size={13} color={Brand.accent} /> : null}
              {legacy && m.contact ? <Text style={styles.memberContact}>{m.contact}</Text> : null}
            </View>
          ))}
          {pending.map((m) => (
            <View key={`inv-${m.uid}`} style={styles.memberRow}>
              <Avatar name={m.name} id={m.uid} size={30} />
              <Text style={[styles.memberName, { color: Brand.textSubtle }]} numberOfLines={1}>{m.name || 'Member'}</Text>
              <View style={styles.pendingPill}><Ionicons name="hourglass-outline" size={11} color={Brand.warning} /><Text style={styles.pendingPillText}>INVITED</Text></View>
            </View>
          ))}
        </View>

        <View style={styles.actions}>
          {leader ? (
            <>
              <TouchableOpacity style={styles.action} onPress={() => router.push({ pathname: '/createTeam', params: { id: item.id } })} disabled={busy}>
                <Ionicons name={legacy ? 'sync-outline' : 'create-outline'} size={17} color={Brand.primary} />
                <Text style={styles.actionText}>{legacy ? 'Update members' : 'Edit team'}</Text>
              </TouchableOpacity>
              <View style={styles.divider} />
              <TouchableOpacity style={styles.action} onPress={() => confirmDelete(item)} disabled={busy}>
                {busy ? <ActivityIndicator size="small" color={Brand.error} /> : <Ionicons name="trash-outline" size={17} color={Brand.error} />}
                <Text style={[styles.actionText, { color: Brand.error }]}>Delete</Text>
              </TouchableOpacity>
            </>
          ) : (
            <TouchableOpacity style={styles.action} onPress={() => confirmLeave(item)} disabled={busy}>
              {busy ? <ActivityIndicator size="small" color={Brand.error} /> : <Ionicons name="exit-outline" size={17} color={Brand.error} />}
              <Text style={[styles.actionText, { color: Brand.error }]}>Leave team</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.container} edges={['bottom', 'left', 'right']}>
      {teams.length === 0 && invites.length === 0 ? (
        <View style={styles.centered}>
          <View style={styles.emptyIcon}><Ionicons name="people-outline" size={34} color={Brand.primary} /></View>
          <Text style={styles.emptyTitle}>No teams yet</Text>
          <Text style={styles.emptyText}>Create a team with other HeckFest members, or ask a friend to add you to theirs.</Text>
          <TouchableOpacity onPress={() => router.push('/createTeam')} style={styles.createButton}>
            <Ionicons name="add" size={18} color={Brand.onPrimary} />
            <Text style={styles.createButtonText}>Create a Team</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          data={teams}
          renderItem={renderTeam}
          keyExtractor={(t) => t.id}
          contentContainerStyle={{ padding: 16 }}
          ListHeaderComponent={invites.length ? (
            <View style={{ marginBottom: 6 }}>
              <Text style={styles.sectionTitle}>Invitations · {invites.length}</Text>
              {invites.map((inv) => (
                <InviteCard
                  key={inv.teamId}
                  invite={inv}
                  busy={busyId === inv.teamId}
                  onAccept={() => accept(inv)}
                  onDecline={() => confirmDecline(inv)}
                />
              ))}
              {teams.length ? <Text style={[styles.sectionTitle, { marginTop: 8 }]}>My teams</Text> : null}
            </View>
          ) : null}
          ListFooterComponent={(
            <TouchableOpacity onPress={() => router.push('/createTeam')} style={styles.newTeamButton}>
              <Ionicons name="add-circle-outline" size={20} color={Brand.primary} />
              <Text style={styles.newTeamText}>Create Another Team</Text>
            </TouchableOpacity>
          )}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Brand.canvas },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24, backgroundColor: Brand.canvas },
  emptyIcon: { width: 76, height: 76, borderRadius: 38, backgroundColor: Brand.primarySoft, alignItems: 'center', justifyContent: 'center' },
  emptyTitle: { fontSize: 18, fontWeight: '800', color: Brand.text, marginTop: 14 },
  emptyText: { fontSize: 14, color: Brand.textMuted, marginTop: 6, textAlign: 'center', lineHeight: 20 },
  createButton: { flexDirection: 'row', alignItems: 'center', marginTop: 20, backgroundColor: Brand.primary, paddingVertical: 12, paddingHorizontal: 22, borderRadius: Radius.md, ...Shadow.md },
  createButtonText: { color: Brand.onPrimary, fontSize: 15.5, fontWeight: '700', marginLeft: 6 },
  card: { backgroundColor: Brand.surface, borderRadius: Radius.lg, marginBottom: 12, borderWidth: 1, borderColor: Brand.border, overflow: 'hidden', ...Shadow.sm },
  cardHead: { flexDirection: 'row', alignItems: 'center', padding: 14 },
  teamAvatar: { width: 44, height: 44, borderRadius: 13, backgroundColor: Brand.primarySoft, alignItems: 'center', justifyContent: 'center' },
  teamAvatarText: { fontSize: 19, fontWeight: '800', color: Brand.primary },
  teamName: { fontSize: 16.5, fontWeight: '800', color: Brand.text },
  teamMeta: { fontSize: 12.5, color: Brand.textSubtle, marginTop: 2 },
  leaderPill: { flexDirection: 'row', alignItems: 'center', gap: 3, backgroundColor: Brand.accentSoft, paddingHorizontal: 8, paddingVertical: 3, borderRadius: Radius.pill },
  leaderPillText: { fontSize: 10, fontWeight: '800', color: Brand.accentText, letterSpacing: 0.5 },
  warnBox: { flexDirection: 'row', gap: 6, backgroundColor: Brand.warningSoft, marginHorizontal: 14, padding: 10, borderRadius: Radius.md },
  warnText: { flex: 1, fontSize: 12.5, color: Brand.text, lineHeight: 17 },
  members: { paddingHorizontal: 14, paddingTop: 6, paddingBottom: 8, gap: 6 },
  memberRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  memberName: { flex: 1, fontSize: 14, color: Brand.text, fontWeight: '600' },
  sectionTitle: { fontSize: 13, fontWeight: '800', color: Brand.textSubtle, letterSpacing: 0.4, marginBottom: 8, textTransform: 'uppercase' },
  inviteCard: { backgroundColor: Brand.primarySoft, borderRadius: Radius.lg, marginBottom: 12, borderWidth: 1.5, borderColor: Brand.primaryBorder, overflow: 'hidden' },
  inviteTag: { fontSize: 10.5, fontWeight: '800', color: Brand.primary, letterSpacing: 1, marginBottom: 1 },
  inviteActions: { flexDirection: 'row', gap: 10, paddingHorizontal: 14, paddingBottom: 14 },
  inviteBtn: { flex: 1, height: 42, borderRadius: Radius.md, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  acceptBtn: { backgroundColor: Brand.primary },
  declineBtn: { backgroundColor: Brand.surface, borderWidth: 1, borderColor: Brand.border },
  inviteBtnText: { fontSize: 14.5, fontWeight: '800' },
  pendingPill: { flexDirection: 'row', alignItems: 'center', gap: 3, backgroundColor: Brand.warningSoft, paddingHorizontal: 7, paddingVertical: 2, borderRadius: Radius.pill },
  pendingPillText: { fontSize: 9.5, fontWeight: '800', color: Brand.warning, letterSpacing: 0.5 },
  memberContact: { fontSize: 12, color: Brand.textSubtle },
  actions: { flexDirection: 'row', alignItems: 'center', borderTopWidth: 1, borderTopColor: Brand.border },
  action: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 12 },
  actionText: { fontSize: 13.5, fontWeight: '700', color: Brand.primary },
  divider: { width: 1, height: 22, backgroundColor: Brand.border },
  newTeamButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingVertical: 14, borderRadius: Radius.md, borderWidth: 1.5, borderStyle: 'dashed', borderColor: Brand.primaryBorder, backgroundColor: Brand.primarySoft, marginTop: 4 },
  newTeamText: { marginLeft: 8, color: Brand.primary, fontWeight: '700', fontSize: 15 },
});
