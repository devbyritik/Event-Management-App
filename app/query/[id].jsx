// One query ("Report a problem"): what was sent, the messages, and
//   the sender        → answer, reopen, or take it back before anyone has worked on it
//   a System Admin    → answer, status, and a priority + note the sender never sees
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import ChipSelect from '../../components/ChipSelect';
import { Shots, StatusPill } from '../../components/QueryParts';
import { Brand, Radius } from '../../constants/brand';
import { canWrite, isOpen, LIMITS, NEXT_STATUS, PRIORITY, refOf, subLabel, topicLabel } from '../../constants/queryTopics';
import { formatDateTime } from '../../constants/rewards';
import { isSysAdmin, roleMeta } from '../../constants/roles';
import { useAuth } from '../../context/Authcontext';
import { appAlert } from '../../lib/dialog';
import { answerQuery, deleteQuery, markAnswerRead, queryErrorText, saveQueryNote, useQueryItem, writeAgain } from '../../lib/queries';

const PRIORITIES = Object.entries(PRIORITY).map(([value, p]) => ({ value, label: p.label }));

export default function QueryScreen() {
  const { id } = useLocalSearchParams();
  const queryId = String(id || '');
  const { user } = useAuth();
  const router = useRouter();
  const sys = isSysAdmin(user?.role);
  const { item: q, note, shots, loading } = useQueryItem(user ? queryId : '', sys);
  const [text, setText] = useState('');
  const [picked, setPicked] = useState(''); // status chosen by the admin, not saved yet
  const [noteDraft, setNoteDraft] = useState(null); // null = not being edited
  const [busy, setBusy] = useState('');

  const mine = !!q && q.uid === user?.uid;
  const unread = mine && q.userUnread;
  useEffect(() => { if (unread) markAnswerRead(queryId); }, [unread, queryId]);

  // Back to the list (as it was left, if it is still open behind), also when this page was opened from a link.
  const leave = () => router.dismissTo(sys ? '/userQueries' : { pathname: '/help', params: { tab: 'mine' } });
  const run = async (name, work, title) => {
    if (busy) return false;
    setBusy(name);
    try {
      await work();
      return true;
    } catch (e) {
      console.warn(`${title}:`, e?.code || e?.message);
      appAlert(title, queryErrorText(e), undefined, { type: 'warning' });
      return false;
    } finally {
      setBusy('');
    }
  };

  const status = picked || (q?.status === 'new' ? '' : q?.status || '');
  const changed = !!q && !!picked && picked !== q.status;
  const typed = text.trim();
  const ready = sys ? !!typed || changed : !!typed;
  const send = async () => {
    if (!ready) return;
    if (sys && changed && picked === 'rejected' && !typed) {
      appAlert('Write a reason', 'Tell the person why this query is rejected.', undefined, { type: 'warning' });
      return;
    }
    const ok = await run('send', () => (sys ? answerQuery(queryId, { text, status: picked }) : writeAgain(queryId, text)), 'Could not send');
    if (ok) { setText(''); setPicked(''); }
  };
  const savePriority = (priority) => run('note', () => saveQueryNote(queryId, { priority, note: note?.note }), 'Could not save');
  const saveNote = async () => {
    if (await run('note', () => saveQueryNote(queryId, { priority: note?.priority, note: noteDraft }), 'Could not save')) setNoteDraft(null);
  };
  const remove = () => appAlert(sys ? 'Delete this query?' : 'Take back this query?', sys ? 'It is removed for the person who sent it too. This can’t be undone.' : 'It will be deleted and nobody will answer it.', [
    { text: 'Cancel', style: 'cancel' },
    { text: sys ? 'Delete' : 'Take back', style: 'destructive', onPress: async () => { if (await run('delete', () => deleteQuery(q, sys), 'Could not delete')) leave(); } },
  ]);

  const view = q ? {
    facts: [
      ['Number', refOf(q.id)], ['Sent', q.createdAt ? formatDateTime(q.createdAt) : 'Just now'], ['Event', q.eventTitle],
      ...(sys ? [['From', q.name || 'User'], ['Email', q.email], ['Role', roleMeta(q.role).label], ['Organisation', [q.orgName || 'No organisation', q.department].filter(Boolean).join(', ')],
        ['Sent from', `${q.platform === 'website' ? 'Website' : 'App'}${q.appVersion ? ` ${q.appVersion}` : ''}, ${q.device}`], ['Reopened', q.reopened ? `${q.reopened} time${q.reopened === 1 ? '' : 's'}` : '']] : []),
    ].filter(([, v]) => v),
    writeLabel: sys ? 'Answer' : isOpen(q) ? 'Your answer' : 'Still not solved? Write to open it again',
    sendLabel: sys ? (typed ? 'Send answer' : 'Save status') : isOpen(q) ? 'Send' : 'Open again',
    mayWrite: sys || (mine && canWrite(q)),
    mayDelete: sys || (mine && q.status === 'new' && !(q.messages || []).length),
  } : null;
  const noteText = noteDraft ?? note?.note ?? '';
  const noteChanged = noteDraft !== null && noteDraft.trim() !== (note?.note || '');

  // Website: same data and actions, drawn for wide screens (see web/).
  if (Platform.OS === 'web') {
    const QueryWeb = require('../../web/Query').default;
    return <QueryWeb {...{ q, view, sys, shots, loading, text, setText, status, setPicked, ready, send, busy, note, savePriority, priorities: PRIORITIES, noteText, setNoteDraft, noteChanged, saveNote, remove, leave }} />;
  }

  if (loading) return <View style={styles.center}><ActivityIndicator color={Brand.primary} /></View>;
  if (!q) return <View style={styles.center}><Text style={styles.gone}>This query is not available. It may have been deleted.</Text></View>;

  return (
    <SafeAreaView style={styles.screen} edges={['bottom', 'left', 'right']}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'} keyboardVerticalOffset={100}>
        {/* Stays in place; everything else scrolls under it. */}
        <View style={[styles.headRow, styles.head]}>
          <View style={{ flex: 1 }}>
            <Text style={styles.title} numberOfLines={2}>{subLabel(q)}</Text>
            <Text style={styles.sub}>{topicLabel(q)}</Text>
          </View>
          <StatusPill q={q} mine={!sys} />
        </View>
        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          <View style={styles.card}>
            <Text style={styles.text} selectable>{q.text}</Text>
            {q.shots ? (shots ? <Shots images={shots} /> : <ActivityIndicator color={Brand.primary} style={{ alignSelf: 'flex-start' }} />) : null}
            <View style={styles.facts}>
              {view.facts.map(([k, v]) => <View key={k} style={styles.fact}><Text style={styles.factKey}>{k}</Text><Text style={styles.factValue} selectable>{v}</Text></View>)}
            </View>
          </View>

          {(q.messages || []).length ? <View style={styles.chat}>{q.messages.map((m, i) => {
            const own = (m.from === 'admin') === sys;
            return (
              <View key={i} style={[styles.bubble, own ? styles.own : styles.their]}>
                <Text style={styles.who}>{m.from === 'admin' ? 'Support team' : sys ? q.name || 'User' : 'You'}<Text style={styles.when}>{`   ${formatDateTime(m.at)}`}</Text></Text>
                <Text style={styles.msg} selectable>{m.text}</Text>
              </View>
            );
          })}</View> : null}

          {view.mayWrite ? (
            <View style={styles.card}>
              <Text style={styles.label}>{view.writeLabel}</Text>
              <TextInput style={styles.input} multiline textAlignVertical="top" maxLength={LIMITS.message} value={text} onChangeText={setText} placeholder="Write here" placeholderTextColor={Brand.placeholder} selectionColor={Brand.primary} accessibilityLabel={view.writeLabel} />
              {sys ? <><Text style={styles.label}>Status</Text><ChipSelect options={NEXT_STATUS} value={status} onChange={setPicked} /></> : null}
              <TouchableOpacity style={[styles.send, (!ready || !!busy) && { opacity: 0.5 }]} onPress={send} disabled={!ready || !!busy} accessibilityRole="button">
                {busy === 'send' ? <ActivityIndicator color="#fff" /> : <Text style={styles.sendText}>{view.sendLabel}</Text>}
              </TouchableOpacity>
            </View>
          ) : mine ? <Text style={styles.waiting}>You can write again when the support team answers.</Text> : null}

          {sys ? (
            <View style={styles.card}>
              <View style={styles.headRow}><Ionicons name="lock-closed-outline" size={16} color={Brand.textMuted} /><Text style={[styles.sub, { flex: 1 }]}>Only System Admins see this part</Text></View>
              <Text style={styles.label}>Priority</Text>
              <ChipSelect options={PRIORITIES} value={note?.priority || 'normal'} onChange={savePriority} />
              <Text style={styles.label}>Private note</Text>
              <TextInput style={[styles.input, { minHeight: 70 }]} multiline textAlignVertical="top" maxLength={LIMITS.note} value={noteText} onChangeText={setNoteDraft} placeholder="For you and other System Admins" placeholderTextColor={Brand.placeholder} selectionColor={Brand.primary} accessibilityLabel="Private note" />
              {noteChanged ? <TouchableOpacity style={styles.save} onPress={saveNote} disabled={!!busy} accessibilityRole="button"><Text style={styles.saveText}>Save note</Text></TouchableOpacity> : null}
            </View>
          ) : null}

          {view.mayDelete ? (
            <TouchableOpacity style={styles.delete} onPress={remove} disabled={!!busy} accessibilityRole="button">
              <Ionicons name="trash-outline" size={17} color={Brand.error} /><Text style={styles.deleteText}>{sys ? 'Delete query' : 'Take back'}</Text>
            </TouchableOpacity>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Brand.canvas },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: Brand.canvas, padding: 28 },
  gone: { color: Brand.textMuted, fontSize: 15, textAlign: 'center' },
  body: { padding: 16, paddingBottom: 36, gap: 12 },
  card: { backgroundColor: Brand.surface, borderRadius: 20, borderWidth: 1, borderColor: Brand.border, padding: 16, gap: 12 },
  headRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  head: { paddingHorizontal: 18, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: Brand.border, backgroundColor: Brand.canvas },
  title: { fontSize: 18, fontWeight: '800', color: Brand.text },
  sub: { fontSize: 13, color: Brand.textMuted, marginTop: 1 },
  text: { fontSize: 15, lineHeight: 22, color: Brand.text },
  facts: { borderTopWidth: 1, borderTopColor: Brand.border, paddingTop: 12, gap: 8 },
  fact: { flexDirection: 'row', gap: 12 },
  factKey: { width: 92, fontSize: 13, color: Brand.textSubtle },
  factValue: { flex: 1, fontSize: 13.5, color: Brand.text, fontWeight: '600' },
  chat: { gap: 6 },
  bubble: { maxWidth: '88%', borderRadius: 12, paddingHorizontal: 11, paddingVertical: 6, gap: 1 },
  own: { alignSelf: 'flex-end', backgroundColor: '#E4DEFF', borderBottomRightRadius: 4 },
  their: { alignSelf: 'flex-start', backgroundColor: Brand.surface, borderWidth: 1, borderColor: Brand.border, borderBottomLeftRadius: 4 },
  who: { fontSize: 11.5, fontWeight: '800', color: Brand.primaryDark },
  msg: { fontSize: 14, lineHeight: 19, color: Brand.text },
  when: { fontSize: 11, fontWeight: '400', color: Brand.textMuted },
  label: { fontSize: 13, fontWeight: '700', color: Brand.text },
  input: { minHeight: 96, borderRadius: 14, backgroundColor: '#F8F6FE', borderWidth: 1.5, borderColor: '#E6E1F7', padding: 13, fontSize: 15, lineHeight: 21, color: Brand.text },
  send: { height: 50, borderRadius: Radius.md, backgroundColor: Brand.primary, alignItems: 'center', justifyContent: 'center' },
  sendText: { color: '#fff', fontSize: 15.5, fontWeight: '700' },
  save: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center', paddingHorizontal: 18, borderRadius: 12, backgroundColor: Brand.primarySoft },
  saveText: { color: Brand.primary, fontWeight: '700' },
  waiting: { textAlign: 'center', fontSize: 13.5, color: Brand.textMuted, paddingVertical: 6 },
  delete: { flexDirection: 'row', alignSelf: 'center', alignItems: 'center', gap: 7, padding: 14 },
  deleteText: { color: Brand.error, fontWeight: '700', fontSize: 14.5 },
});
