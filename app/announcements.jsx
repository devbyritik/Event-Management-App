// app/announcements.jsx — every announcement visible to the user (live),
// plus a composer for staff (System Admin, Organisation Admin, Department Head).
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { useState } from 'react';
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Modal, Platform, ScrollView, StyleSheet, Switch, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import AnnouncementDetail from '../components/AnnouncementDetail';
import AnnouncementRow from '../components/AnnouncementRow';
import OrgPicker from '../components/OrgPicker';
import { Brand, Radius, Shadow } from '../constants/brand';
import { normalizeRole } from '../constants/roles';
import { useAuth } from '../context/Authcontext';
import { db } from '../firebaseConfig';
import useNow from '../hooks/useNow';
import {
  ANNOUNCEMENT_LIMITS, audienceFields, audienceOptions, canDeleteAnnouncement, canPostAnnouncements,
  deleteAnnouncement,
} from '../lib/announcements';
import { useAnnouncementFeed } from '../lib/announcementFeed';
import { useReadState } from '../lib/readState';
import { acceptTeamInvite, declineTeamInvite } from '../lib/teams';
import { appAlert } from '../lib/dialog';

function Composer({ visible, onClose, user }) {
  const options = audienceOptions(user);
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [important, setImportant] = useState(false);
  const [audience, setAudience] = useState(options[0]?.key || 'public');
  const [org, setOrg] = useState({ orgId: '', orgName: '' }); // System Admin's chosen organisation
  const [saving, setSaving] = useState(false);
  const chosen = options.find((o) => o.key === audience);

  const reset = () => { setTitle(''); setMessage(''); setImportant(false); setAudience(options[0]?.key || 'public'); setOrg({ orgId: '', orgName: '' }); };

  const submit = async () => {
    const t = title.trim();
    const m = message.trim();
    if (!t) return appAlert('Add a title', 'Please write a short title for the announcement.');
    if (!chosen) return appAlert('Choose who sees it', 'Please select an audience.');
    if (chosen.needsOrg && !org.orgId) return appAlert('Choose an organisation', 'Select the organisation this announcement is for.');
    const target = audienceFields(user, audience, org);
    if (!target?.scope || /:$/.test(target.scope)) return appAlert('Choose who sees it', 'Please select an audience.');
    setSaving(true);
    try {
      await addDoc(collection(db, 'announcements'), {
        title: t,
        message: m,
        priority: important ? 'important' : 'normal',
        ...target,
        orgId: user.orgId || '',
        orgName: user.orgName || '',
        authorId: user.uid,
        authorName: user.fullName || '',
        authorRole: normalizeRole(user.role),
        createdAt: serverTimestamp(),
      });
      reset();
      onClose();
    } catch (error) {
      console.error('Post announcement failed:', error);
      appAlert('Could not post', error.code === 'permission-denied'
        ? 'You are not allowed to post to this audience. Make sure the latest Firestore rules are published.'
        : 'Please check your connection and try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <KeyboardAvoidingView style={styles.sheetBackdrop} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={styles.sheet}>
          <View style={styles.handle} />
          <View style={styles.sheetHeader}>
            <Text style={styles.sheetTitle}>New Announcement</Text>
            <TouchableOpacity onPress={onClose} hitSlop={10}><Ionicons name="close" size={24} color={Brand.textSubtle} /></TouchableOpacity>
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            <Text style={styles.label}>Title</Text>
            <TextInput
              style={styles.input}
              value={title}
              onChangeText={setTitle}
              placeholder="e.g. Hackathon venue changed to Hall B"
              placeholderTextColor={Brand.placeholder}
              selectionColor={Brand.primary}
              maxLength={ANNOUNCEMENT_LIMITS.title}
            />
            <Text style={styles.counter}>{title.length}/{ANNOUNCEMENT_LIMITS.title}</Text>

            <Text style={styles.label}>Message <Text style={styles.optional}>(optional)</Text></Text>
            <TextInput
              style={[styles.input, styles.textArea]}
              value={message}
              onChangeText={setMessage}
              placeholder="Add the details people need to know"
              placeholderTextColor={Brand.placeholder}
              selectionColor={Brand.primary}
              maxLength={ANNOUNCEMENT_LIMITS.message}
              multiline
              textAlignVertical="top"
            />
            <Text style={styles.counter}>{message.length}/{ANNOUNCEMENT_LIMITS.message}</Text>

            <Text style={styles.label}>Who should see it?</Text>
            <View style={styles.audienceList}>
              {options.map((o) => {
                const active = audience === o.key;
                return (
                  <TouchableOpacity key={o.key} style={[styles.audienceOption, active && styles.audienceOptionActive]} onPress={() => setAudience(o.key)} activeOpacity={0.8}>
                    <View style={[styles.audienceIcon, active && { backgroundColor: Brand.primary }]}>
                      <Ionicons name={o.icon} size={16} color={active ? Brand.onPrimary : Brand.primary} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.audienceTitle, active && { color: Brand.primary }]} numberOfLines={1}>{o.label}</Text>
                      <Text style={styles.audienceHint} numberOfLines={2}>{o.hint}</Text>
                    </View>
                    <Ionicons name={active ? 'radio-button-on' : 'radio-button-off'} size={20} color={active ? Brand.primary : Brand.placeholder} />
                  </TouchableOpacity>
                );
              })}
            </View>
            {chosen?.needsOrg && (
              <View style={{ marginTop: 12 }}>
                <OrgPicker
                  value={org}
                  onChange={(v) => setOrg({ orgId: v.orgId, orgName: v.orgName })}
                  allowExternal={false}
                  label="Organisation"
                  placeholder="Choose the organisation"
                />
              </View>
            )}

            <View style={styles.switchRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.switchTitle}>Mark as important</Text>
                <Text style={styles.switchHint}>Highlighted in red on everyone&apos;s dashboard</Text>
              </View>
              <Switch
                value={important}
                onValueChange={setImportant}
                trackColor={{ true: Brand.error, false: Brand.borderStrong }}
                thumbColor={Brand.surface}
              />
            </View>
          </ScrollView>

          <TouchableOpacity style={[styles.postButton, saving && { opacity: 0.7 }]} onPress={submit} disabled={saving} activeOpacity={0.85}>
            {saving ? <ActivityIndicator color={Brand.onPrimary} /> : (
              <>
                <Ionicons name="send" size={16} color={Brand.onPrimary} />
                <Text style={styles.postText}>Post Announcement</Text>
              </>
            )}
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

export default function AnnouncementsScreen() {
  const { user } = useAuth();
  const router = useRouter();
  const { compose } = useLocalSearchParams();
  const now = useNow(30000);
  const { items, loading, error } = useAnnouncementFeed(user, now);
  const canPost = canPostAnnouncements(user);
  const [composerOpen, setComposerOpen] = useState(canPost && compose === '1');
  const { isUnread, markRead, markAllRead } = useReadState(user?.uid);
  const [filter, setFilter] = useState('all');
  const [openId, setOpenId] = useState(null);
  const [inviteBusy, setInviteBusy] = useState(false);
  const opened = openId ? items.find((a) => a.id === openId) || null : null; // closes itself if deleted

  const unreadItems = items.filter((a) => isUnread(a, now));
  const unreadCount = unreadItems.length;
  const shown = filter === 'unread' ? unreadItems : items;
  const feedIds = items.map((a) => a.id);

  // Tapping a row opens the full announcement and marks it read.
  const openItem = (item) => {
    markRead(item.id, feedIds);
    setOpenId(item.id);
  };
  // From the detail sheet: go to what the announcement is about.
  const openTarget = (item) => {
    setOpenId(null);
    if (item.link) router.push(item.link);
    else if (item.openCertificates) router.push('/myCertificates');
    else if (item.eventId) router.push(`/event/${item.eventId}`);
  };

  // Team invitation: answer it right from the sheet.
  const acceptInvite = async (item) => {
    setInviteBusy(true);
    try {
      await acceptTeamInvite(item.teamId, user);
      setOpenId(null);
      appAlert('You joined the team', `You are now a member of "${item.teamName}".`, [
        { text: 'OK', style: 'cancel' },
        { text: 'View my teams', onPress: () => router.push('/myTeams') },
      ], { type: 'success' });
    } catch {
      appAlert('Could not join', 'This invitation may have been cancelled, or the team is gone.');
    } finally {
      setInviteBusy(false);
    }
  };
  const declineInvite = (item) => {
    appAlert('Decline invitation?', `You won't join "${item.teamName}". ${item.leaderName || 'The leader'} can invite you again later.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Decline', style: 'destructive', onPress: async () => {
          setInviteBusy(true);
          try { await declineTeamInvite(item.teamId, user.uid); setOpenId(null); }
          catch { appAlert('Error', 'Could not decline the invitation. Please try again.'); }
          finally { setInviteBusy(false); }
        },
      },
    ], { type: 'danger' });
  };

  const confirmMarkAll = () => {
    appAlert('Mark all as read?', `${unreadCount} unread item${unreadCount !== 1 ? 's' : ''} will be marked as read.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Mark all as read', onPress: () => { markAllRead(items); setFilter('all'); } },
    ]);
  };

  const confirmDelete = (a) => {
    appAlert('Delete announcement?', `"${a.title}" will be removed for everyone.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete', style: 'destructive', onPress: () => deleteAnnouncement(a.id).then(() => setOpenId(null)).catch((e) => {
          console.error('Delete announcement failed:', e);
          appAlert('Error', 'Could not delete the announcement.');
        }),
      },
    ]);
  };

  // Website: same data and actions, drawn for wide screens (see web/).
  if (Platform.OS === 'web') {
    const AnnouncementsWeb = require('../web/Announcements').default;
    return (
      <AnnouncementsWeb
        items={shown} all={items} loading={loading} error={error} now={now} filter={filter} setFilter={setFilter}
        unreadCount={unreadCount} isUnread={isUnread} markRead={(id) => markRead(id, feedIds)} canPost={canPost}
        onNew={() => setComposerOpen(true)} onMarkAll={confirmMarkAll} openTarget={openTarget}
        canDelete={(a) => !a.auto && canDeleteAnnouncement(user, a)} onDelete={confirmDelete}
        onAccept={acceptInvite} onDecline={declineInvite} busy={inviteBusy}
      >
        {canPost ? <Composer visible={composerOpen} onClose={() => setComposerOpen(false)} user={user} /> : null}
      </AnnouncementsWeb>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={['bottom', 'left', 'right']}>
      {loading ? (
        <View style={styles.centered}><ActivityIndicator size="large" color={Brand.primary} /></View>
      ) : (
        <FlatList
          data={shown}
          keyExtractor={(a) => a.id}
          contentContainerStyle={[styles.list, shown.length === 0 && { flexGrow: 1 }]}
          ListHeaderComponent={items.length > 0 ? (
            <View style={styles.toolbar}>
              <View style={styles.tabs}>
                {[
                  { key: 'all', label: 'All' },
                  { key: 'unread', label: unreadCount ? `Unread (${unreadCount})` : 'Unread' },
                ].map((t) => {
                  const active = filter === t.key;
                  return (
                    <TouchableOpacity key={t.key} style={[styles.tab, active && styles.tabActive]} onPress={() => setFilter(t.key)}>
                      <Text style={[styles.tabText, active && styles.tabTextActive]}>{t.label}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
              <TouchableOpacity
                style={[styles.markAll, !unreadCount && { opacity: 0.4 }]}
                onPress={confirmMarkAll}
                disabled={!unreadCount}
                accessibilityLabel="Mark all as read"
              >
                <Ionicons name="checkmark-done" size={16} color={Brand.primary} />
                <Text style={styles.markAllText}>Mark all read</Text>
              </TouchableOpacity>
            </View>
          ) : null}
          renderItem={({ item }) => (
            <AnnouncementRow item={item} now={now} unread={isUnread(item, now)} onPress={() => openItem(item)} />
          )}
          ListEmptyComponent={filter === 'unread' && items.length > 0 ? (
            <View style={styles.centered}>
              <View style={styles.emptyIcon}><Ionicons name="checkmark-done" size={32} color={Brand.success} /></View>
              <Text style={styles.emptyTitle}>All caught up!</Text>
              <Text style={styles.emptyText}>You have no unread announcements.</Text>
            </View>
          ) : (
            <View style={styles.centered}>
              <View style={styles.emptyIcon}><Ionicons name="megaphone-outline" size={32} color={Brand.primary} /></View>
              <Text style={styles.emptyTitle}>{error ? 'Could not load announcements' : 'No announcements yet'}</Text>
              <Text style={styles.emptyText}>
                {error
                  ? 'Check your connection, and make sure the latest Firestore rules are published.'
                  : canPost
                    ? 'Post the first one to keep everyone in the loop.'
                    : 'News from organisers, team invitations, reminders for events you joined and your results will appear here.'}
              </Text>
            </View>
          )}
        />
      )}

      {canPost && (
        <TouchableOpacity style={styles.fab} onPress={() => setComposerOpen(true)} activeOpacity={0.85} accessibilityLabel="New announcement">
          <Ionicons name="add" size={22} color={Brand.onPrimary} />
          <Text style={styles.fabText}>Announce</Text>
        </TouchableOpacity>
      )}

      <AnnouncementDetail
        item={opened}
        onClose={() => setOpenId(null)}
        onOpenTarget={() => openTarget(opened)}
        onDelete={opened && !opened.auto && canDeleteAnnouncement(user, opened) ? () => confirmDelete(opened) : undefined}
        onAccept={opened?.kind === 'invite' ? () => acceptInvite(opened) : undefined}
        onDecline={opened?.kind === 'invite' ? () => declineInvite(opened) : undefined}
        busy={inviteBusy}
      />

      {canPost && <Composer visible={composerOpen} onClose={() => setComposerOpen(false)} user={user} />}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Brand.canvas },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  list: { padding: 16, paddingBottom: 100 },
  toolbar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  tabs: { flexDirection: 'row', backgroundColor: Brand.surfaceAlt, borderRadius: Radius.pill, padding: 3 },
  tab: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: Radius.pill },
  tabActive: { backgroundColor: Brand.surface, ...Shadow.sm },
  tabText: { fontSize: 13, fontWeight: '700', color: Brand.textSubtle },
  tabTextActive: { color: Brand.primary },
  markAll: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 10, paddingVertical: 7, borderRadius: Radius.pill, backgroundColor: Brand.primarySoft },
  markAllText: { marginLeft: 4, fontSize: 12.5, fontWeight: '700', color: Brand.primary },
  emptyIcon: { width: 72, height: 72, borderRadius: 36, backgroundColor: Brand.primarySoft, alignItems: 'center', justifyContent: 'center' },
  emptyTitle: { fontSize: 17, fontWeight: '800', color: Brand.text, marginTop: 14 },
  emptyText: { fontSize: 14, color: Brand.textMuted, marginTop: 6, textAlign: 'center', lineHeight: 20 },
  fab: {
    position: 'absolute', right: 20, bottom: 28,
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: Brand.primary, paddingHorizontal: 18, height: 50, borderRadius: 25,
    ...Shadow.lg,
  },
  fabText: { color: Brand.onPrimary, fontWeight: '800', fontSize: 15, marginLeft: 6 },
  // Composer
  sheetBackdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: Brand.overlay },
  sheet: {
    backgroundColor: Brand.surface, borderTopLeftRadius: 24, borderTopRightRadius: 24,
    paddingHorizontal: 20, paddingBottom: 24, paddingTop: 10, maxHeight: '90%',
  },
  handle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: Brand.borderStrong, marginBottom: 10 },
  sheetHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  sheetTitle: { fontSize: 19, fontWeight: '800', color: Brand.text },
  label: { fontSize: 13, fontWeight: '700', color: Brand.text, marginTop: 12, marginBottom: 6 },
  optional: { fontWeight: '500', color: Brand.textSubtle },
  input: {
    borderWidth: 1.5, borderColor: Brand.inputBorder, borderRadius: Radius.md,
    paddingHorizontal: 14, paddingVertical: 12, fontSize: 15, color: Brand.text, backgroundColor: Brand.surface,
  },
  textArea: { minHeight: 110 },
  counter: { alignSelf: 'flex-end', fontSize: 11.5, color: Brand.placeholder, marginTop: 4 },
  audienceList: { gap: 8 },
  audienceOption: {
    flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12,
    borderRadius: Radius.md, borderWidth: 1.5, borderColor: Brand.border, backgroundColor: Brand.surface,
  },
  audienceOptionActive: { borderColor: Brand.primary, backgroundColor: Brand.primarySoft },
  audienceIcon: { width: 32, height: 32, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: Brand.primarySoft },
  audienceTitle: { fontSize: 14.5, fontWeight: '700', color: Brand.text },
  audienceHint: { fontSize: 12, color: Brand.textSubtle, marginTop: 2 },
  switchRow: {
    flexDirection: 'row', alignItems: 'center', marginTop: 16, padding: 14,
    borderRadius: Radius.md, backgroundColor: Brand.surfaceAlt,
  },
  switchTitle: { fontSize: 14.5, fontWeight: '700', color: Brand.text },
  switchHint: { fontSize: 12.5, color: Brand.textSubtle, marginTop: 2 },
  postButton: {
    marginTop: 16, height: 52, borderRadius: Radius.md, backgroundColor: Brand.primary,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', ...Shadow.md,
  },
  postText: { color: Brand.onPrimary, fontWeight: '800', fontSize: 16, marginLeft: 8 },
});
