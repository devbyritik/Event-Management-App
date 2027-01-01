// Profile → "Report a problem". Two tabs: send a query to the System Admins, and "My queries"
// with their status and answers. Only System Admins can read them (firestore.rules).
import { Ionicons } from '@expo/vector-icons';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { collection, getDocs, query, where } from 'firebase/firestore';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Linking, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { QueryCard, Shots } from '../components/QueryParts';
import SelectSheet from '../components/SelectSheet';
import TextTabs from '../components/TextTabs';
import { Brand, Radius } from '../constants/brand';
import { isOpen, LIMITS, topicOf, TOPICS } from '../constants/queryTopics';
import { canCreateEvents, isSysAdmin } from '../constants/roles';
import { SUPPORT_EMAIL, supportMailto } from '../constants/support';
import { useAuth } from '../context/Authcontext';
import { db } from '../firebaseConfig';
import { appAlert } from '../lib/dialog';
import { pickScreenshots, queryErrorText, sendQuery, useMyQueries } from '../lib/queries';
import { useMyRegistrations } from '../lib/registrations';

const EMPTY = { category: '', sub: '', text: '', eventId: '', shots: [] };
const NO_EVENT = [{ value: '', label: 'Not about one event' }];

// Events this person joined or organises, to pick from.
function useRelatedEvents(user) {
  const { items } = useMyRegistrations(user?.uid);
  const [own, setOwn] = useState([]);
  const organiser = canCreateEvents(user?.role) ? user?.uid : '';
  useEffect(() => {
    if (!organiser) return undefined;
    let live = true;
    getDocs(query(collection(db, 'events'), where('organizerId', '==', organiser)))
      .then((s) => { if (live) setOwn(s.docs.map((d) => ({ value: d.id, label: d.data().title || 'Event' }))); }, () => {});
    return () => { live = false; };
  }, [organiser]);
  return useMemo(() => {
    const all = new Map([...items.map((r) => ({ value: r.eventId, label: r.eventName || 'Event' })), ...own].filter((e) => e.value).map((e) => [e.value, e]));
    return [...all.values()].sort((a, b) => a.label.localeCompare(b.label));
  }, [items, own]);
}

export default function HelpScreen() {
  const { user } = useAuth();
  const router = useRouter();
  const params = useLocalSearchParams();
  const { items, loaded, error } = useMyQueries(user?.uid);
  const events = useRelatedEvents(user);
  const [chosenTab, setTab] = useState(params.tab === 'mine' ? 'mine' : '');
  const [form, setForm] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [sending, setSending] = useState(false);
  const [adding, setAdding] = useState(false);

  const unread = items.filter((q) => q.userUnread).length;
  // An answer is waiting → start with it. Otherwise people come here to write.
  const tab = chosenTab || (unread ? 'mine' : 'new');
  const full = items.filter(isOpen).length >= LIMITS.open;

  const set = (key, value) => {
    setForm((f) => ({ ...f, [key]: value, ...(key === 'category' && value !== f.category ? { sub: '' } : null) }));
    setErrors((e) => ({ ...e, [key]: undefined }));
  };
  const addShots = async () => {
    setAdding(true);
    try {
      const more = await pickScreenshots(LIMITS.shots - form.shots.length);
      setForm((f) => ({ ...f, shots: [...f.shots, ...more].slice(0, LIMITS.shots) }));
    } catch (e) {
      console.warn('Screenshot:', e?.message);
      appAlert('Could not add the picture', queryErrorText({ code: 'query/picture' }), undefined, { type: 'warning' });
    } finally {
      setAdding(false);
    }
  };
  const removeShot = (i) => setForm((f) => ({ ...f, shots: f.shots.filter((_, n) => n !== i) }));

  const send = async () => {
    if (sending || adding) return;
    const next = {};
    if (!form.category) next.category = 'Choose what it is about';
    else if (!form.sub) next.sub = 'Choose one';
    if (form.text.trim().length < LIMITS.minText) next.text = `Write at least ${LIMITS.minText} characters`;
    setErrors(next);
    if (Object.keys(next).length) return;
    setSending(true);
    try {
      const event = events.find((e) => e.value === form.eventId);
      await sendQuery(user, { ...form, event: event ? { id: event.value, title: event.label } : null }, items);
      setForm(EMPTY);
      setTab('mine');
      appAlert('Query sent', 'You can follow it in My queries. The answer will show there.', undefined, { type: 'success' });
    } catch (e) {
      console.warn('Send query:', e?.code || e?.message);
      appAlert('Could not send', queryErrorText(e), undefined, { type: 'warning' });
    } finally {
      setSending(false);
    }
  };

  const email = async () => {
    try {
      await Linking.openURL(supportMailto('Festangan App Support Request', `\n\n---\nAccount: ${user?.email || user?.instituteId || ''}`));
    } catch {
      appAlert('Cannot open email', `Please send an email to ${SUPPORT_EMAIL} for help.`, undefined, { type: 'info' });
    }
  };

  if (!user) return null;
  if (isSysAdmin(user.role)) return <Redirect href="/userQueries" />;

  const subs = (topicOf(form.category)?.subs || []).map((s) => ({ value: s.key, label: s.label }));
  const tabs = [{ value: 'new', label: 'Report a problem' }, { value: 'mine', label: 'My queries', count: unread || items.length, tone: unread ? 'alert' : undefined }];
  const open = (q) => router.push(`/query/${q.id}`);

  // Website: same data and actions, drawn for wide screens (see web/).
  if (Platform.OS === 'web') {
    const HelpWeb = require('../web/Help').default;
    return <HelpWeb {...{ tab, setTab, tabs, unread, items, loaded, error, open, form, set, errors, subs, events, addShots, removeShot, adding, send, sending, full, email }} />;
  }

  return (
    <SafeAreaView style={styles.screen} edges={['bottom', 'left', 'right']}>
      <TextTabs options={tabs} value={tab} onChange={setTab} style={styles.tabs} />
      {tab === 'new' ? (
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'} keyboardVerticalOffset={100}>
          <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
            {full ? <Text style={styles.notice}>{queryErrorText({ code: 'query/limit' })}</Text> : null}
            <View style={styles.card}>
              <SelectSheet label="What is it about?" placeholder="Choose a category" icon="apps-outline" options={TOPICS.map((t) => ({ value: t.key, label: t.label, icon: t.icon }))} value={form.category} onChange={(v) => set('category', v)} error={errors.category} searchPlaceholder="Search categories" />
              {form.category ? <SelectSheet label={form.category === 'idea' ? 'What kind of suggestion?' : 'What is the problem?'} placeholder="Choose one" icon="list-outline" options={subs} value={form.sub} onChange={(v) => set('sub', v)} error={errors.sub} /> : null}
              {events.length ? <SelectSheet label="Event (optional)" placeholder="Not about one event" icon="calendar-outline" options={[...NO_EVENT, ...events]} value={form.eventId} onChange={(v) => set('eventId', v)} searchPlaceholder="Search your events" /> : null}
              <View style={styles.labelRow}><Text style={styles.label}>Tell us more</Text><Text style={styles.count}>{form.text.length}/{LIMITS.text}</Text></View>
              <TextInput
                style={[styles.input, errors.text && { borderColor: Brand.error }]} multiline textAlignVertical="top" maxLength={LIMITS.text}
                placeholder="What did you do, and what happened?" placeholderTextColor={Brand.placeholder} selectionColor={Brand.primary}
                value={form.text} onChangeText={(v) => set('text', v)} accessibilityLabel="Tell us more"
              />
              {errors.text ? <Text style={styles.error}>{errors.text}</Text> : null}
              <Text style={[styles.label, { marginTop: 16, marginBottom: 10 }]}>Screenshots (optional)</Text>
              <Shots images={form.shots} onRemove={sending ? undefined : removeShot} />
              {form.shots.length < LIMITS.shots ? (
                <TouchableOpacity style={[styles.addBtn, form.shots.length > 0 && { marginTop: 12 }]} onPress={addShots} disabled={adding || sending} accessibilityRole="button">
                  {adding ? <ActivityIndicator size="small" color={Brand.primary} /> : <Ionicons name="image-outline" size={19} color={Brand.primary} />}
                  <Text style={styles.addText}>{adding ? 'Adding…' : `Add screenshots (up to ${LIMITS.shots})`}</Text>
                </TouchableOpacity>
              ) : null}
            </View>
            <TouchableOpacity style={[styles.send, (sending || full) && { opacity: 0.6 }]} onPress={send} disabled={sending || full} accessibilityRole="button">
              {sending ? <ActivityIndicator color="#fff" /> : <Text style={styles.sendText}>Send</Text>}
            </TouchableOpacity>
            <TouchableOpacity onPress={email} style={styles.email} accessibilityRole="button"><Text style={styles.emailText}>Email us instead</Text></TouchableOpacity>
          </ScrollView>
        </KeyboardAvoidingView>
      ) : (
        <ScrollView contentContainerStyle={styles.body}>
          {!loaded ? <ActivityIndicator style={{ marginTop: 50 }} color={Brand.primary} /> : items.length ? items.map((q) => <QueryCard key={q.id} q={q} onPress={() => open(q)} />) : (
            <View style={styles.empty}>
              <Ionicons name={error ? 'alert-circle-outline' : 'chatbox-ellipses-outline'} size={40} color={Brand.placeholder} />
              <Text style={styles.emptyTitle}>{error ? 'Could not load your queries' : 'No queries yet'}</Text>
              <Text style={styles.emptyText}>{error || 'When you report a problem, its status and the answer show here.'}</Text>
            </View>
          )}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Brand.canvas },
  tabs: { flexShrink: 0, paddingTop: 8, borderBottomWidth: 1, borderBottomColor: Brand.border },
  body: { padding: 16, paddingBottom: 36 },
  card: { backgroundColor: Brand.surface, borderRadius: 20, borderWidth: 1, borderColor: Brand.border, padding: 16 },
  labelRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  label: { fontSize: 13, fontWeight: '700', color: Brand.text, marginLeft: 2 },
  count: { fontSize: 12, color: Brand.textSubtle },
  input: { minHeight: 130, borderRadius: 14, backgroundColor: '#F8F6FE', borderWidth: 1.5, borderColor: '#E6E1F7', padding: 14, fontSize: 15, lineHeight: 21, color: Brand.text },
  error: { color: Brand.error, fontSize: 12.5, marginTop: 6, marginLeft: 2 },
  addBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 48, borderRadius: 14, borderWidth: 1.5, borderStyle: 'dashed', borderColor: Brand.borderStrong, backgroundColor: Brand.primarySoft },
  addText: { color: Brand.primary, fontWeight: '700', fontSize: 14 },
  send: { height: 52, marginTop: 16, borderRadius: Radius.md, backgroundColor: Brand.primary, alignItems: 'center', justifyContent: 'center' },
  sendText: { color: '#fff', fontSize: 16, fontWeight: '700' },
  email: { alignSelf: 'center', padding: 14, marginTop: 4 },
  emailText: { color: Brand.primary, fontWeight: '600', fontSize: 14 },
  notice: { backgroundColor: Brand.warningSoft, color: '#7A4706', borderRadius: 14, padding: 14, marginBottom: 14, fontSize: 14, lineHeight: 20, overflow: 'hidden' },
  empty: { alignItems: 'center', gap: 8, paddingVertical: 70, paddingHorizontal: 24 },
  emptyTitle: { fontSize: 17, fontWeight: '800', color: Brand.text },
  emptyText: { fontSize: 14, color: Brand.textMuted, textAlign: 'center', lineHeight: 20 },
});
