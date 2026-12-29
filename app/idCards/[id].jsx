// ID cards of an event (id = event id): Participants, Volunteers and Teachers.
//  • The Organisation Admin (or a System Admin) chooses Vertical or Horizontal, one of 3 designs
//    for it and a colour theme, and can let teachers of the event team do it too.
//    Everyone else only sees the finished cards and downloads them.
//  • Live preview of the selected person's card (the same HTML that is printed).
//  • Share one card (real ID-card size PDF) or all shown cards (A4 sheets, 9 per page).
// Open to the people who can see the participants: organiser, the event's Organisation Admin,
// System Admins and the event team (Teachers / Co-ordinators).
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { arrayRemove, arrayUnion, collection, doc, onSnapshot, query, updateDoc, where } from 'firebase/firestore';
import { createElement, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Image, Platform, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';
import Avatar from '../../components/Avatar';
import { Brand, HeaderOptions, Radius } from '../../constants/brand';
import { canApproveEvent, canCreateEvents, isSysAdmin } from '../../constants/roles';
import { useAuth } from '../../context/Authcontext';
import { db } from '../../firebaseConfig';
import { appAlert } from '../../lib/dialog';
import { canCustomiseIdCards, canManageIdCards, crewOf, isEventCrew } from '../../lib/eventCrew';
import {
  ID_COLORS, ID_DESIGNS, ID_ROLES, buildIdPeople, colorKeyOf, colorOf, designOf, idCardPreviewHtml, shareIdCards, templateOf,
} from '../../lib/idCards';
import { useOrganization } from '../../lib/organizations';
import { loadProfiles, profileIdsOf } from '../../lib/participants';

const FILTERS = [
  { value: 'all', label: 'Everyone' },
  { value: 'participant', label: 'Participants' },
  { value: 'volunteer', label: 'Co-ordinators' },
  { value: 'teacher', label: 'Teachers' },
];

// Sample person so the design can be previewed before anyone registers.
const SAMPLE = { key: 'sample', uid: 'sample', role: 'participant', name: 'Your Name', department: 'Computer Science', instituteId: 'ID 0001', photoURL: '', team: '' };

const ORIENTATIONS = [
  { value: 'vertical', label: 'Vertical', icon: 'phone-portrait-outline' },
  { value: 'horizontal', label: 'Horizontal', icon: 'phone-landscape-outline' },
];

// Small sketch of a design in the chosen colours (the full card is in the preview below).
function DesignThumb({ design, color }) {
  const g = [color.a, color.b, color.c];
  const v = design.orientation === 'vertical';
  const box = [styles.thumb, v ? styles.thumbV : styles.thumbH];
  switch (design.key) {
    case 'v-noir':
      return (
        <View style={[box, { backgroundColor: '#0A0E1A' }]}>
          <View style={[styles.tGlow, { backgroundColor: color.a }]} />
          <LinearGradient colors={g} style={styles.tNoirPhoto} />
          <View style={[styles.tLine, { width: 26, backgroundColor: '#fff', marginTop: 5 }]} />
          <View style={[styles.tQr, { marginTop: 'auto' }]} />
          <LinearGradient colors={g} style={styles.tHolo} />
        </View>
      );
    case 'v-wave':
      return (
        <View style={box}>
          <LinearGradient colors={[color.a, color.b]} style={styles.tWave} />
          <LinearGradient colors={g} style={styles.tHex} />
          <View style={[styles.tLine, { width: 24, backgroundColor: color.ink, marginTop: 5 }]} />
          <View style={[styles.tRibbon, { backgroundColor: color.b }]} />
        </View>
      );
    case 'h-executive':
      return (
        <View style={[box, { flexDirection: 'row' }]}>
          <LinearGradient colors={[color.a, color.b]} style={styles.tSide}><View style={styles.tSidePhoto} /></LinearGradient>
          <View style={{ flex: 1, padding: 6 }}>
            <View style={[styles.tLine, { width: 28, backgroundColor: color.ink }]} />
            <View style={[styles.tLine, { width: 14, height: 2, backgroundColor: color.a, marginTop: 4 }]} />
            <View style={[styles.tLine, { width: 22, backgroundColor: '#334155', marginTop: 4 }]} />
            <View style={[styles.tQr, { position: 'absolute', right: 4, bottom: 4 }]} />
          </View>
        </View>
      );
    case 'h-glass':
      return (
        <LinearGradient colors={g} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[box, { padding: 5, justifyContent: 'flex-end' }]}>
          <View style={styles.tPanel}>
            <View style={[styles.tCircle, { borderColor: color.c }]} />
            <View style={[styles.tLine, { width: 18, backgroundColor: color.ink, marginLeft: 4 }]} />
            <View style={[styles.tQr, { marginLeft: 'auto' }]} />
          </View>
        </LinearGradient>
      );
    case 'h-ticket':
      return (
        <View style={[box, { flexDirection: 'row' }]}>
          <View style={{ flex: 1 }}>
            <LinearGradient colors={[color.a, color.b]} style={{ height: 11 }} />
            <View style={[styles.tLine, { width: 30, backgroundColor: color.ink, margin: 5 }]} />
            <View style={[styles.tTicketPhoto, { borderColor: color.a }]} />
          </View>
          <LinearGradient colors={[color.b, color.ink]} style={styles.tStub}><View style={styles.tQr} /></LinearGradient>
        </View>
      );
    default: // v-spectrum
      return (
        <View style={box}>
          <LinearGradient colors={g} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.tSpecHead} />
          <View style={[styles.tCircle, styles.tSpecRing, { borderColor: color.c }]} />
          <View style={[styles.tLine, { width: 24, backgroundColor: color.ink, marginTop: 4 }]} />
          <LinearGradient colors={g} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.tBar} />
        </View>
      );
  }
}

function CardPreview({ html }) {
  if (Platform.OS === 'web') {
    return createElement('iframe', { srcDoc: html, style: { width: '100%', height: '100%', border: 0, background: 'transparent' }, title: 'ID card preview' });
  }
  return (
    <WebView
      originWhitelist={['*']}
      source={{ html }}
      style={styles.webview}
      scrollEnabled={false}
      javaScriptEnabled={false}
      androidLayerType="hardware"
    />
  );
}

export default function IdCardsScreen() {
  const { id } = useLocalSearchParams();
  const router = useRouter();
  const eventId = String(id || '');
  const { user } = useAuth();

  const [event, setEvent] = useState(null);
  const [eventLoaded, setEventLoaded] = useState(false);
  const [registrations, setRegistrations] = useState([]);
  const [regLoading, setRegLoading] = useState(true);
  const [profiles, setProfiles] = useState({});
  const [filter, setFilter] = useState('all');
  const [term, setTerm] = useState('');
  const [selectedKey, setSelectedKey] = useState(null);
  const [busy, setBusy] = useState(''); // '' | 'all' | person key
  const [saving, setSaving] = useState(''); // 'design:<key>' | 'color:<key>' | 'editor:<uid>'

  const allowed = !!event && !!user && (isSysAdmin(user.role) || canApproveEvent(user, event)
    || (canCreateEvents(user.role) && event.organizerId === user.uid)
    || isEventCrew(user, event));
  const canChooseDesign = canCustomiseIdCards(user, event);
  const canChooseEditors = canManageIdCards(user, event);
  const teachers = crewOf(event).filter((s) => s.kind === 'teacher');

  useEffect(() => {
    if (!eventId) return undefined;
    return onSnapshot(doc(db, 'events', eventId), (s) => {
      setEvent(s.exists() ? { id: s.id, ...s.data() } : null);
      setEventLoaded(true);
    }, () => setEventLoaded(true));
  }, [eventId]);

  useEffect(() => {
    if (!allowed) return undefined;
    return onSnapshot(query(collection(db, 'registrations'), where('eventId', '==', eventId)), (snap) => {
      setRegistrations(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
      setRegLoading(false);
    }, () => setRegLoading(false));
  }, [allowed, eventId]);

  // Profiles (name, department, profile picture) of everyone who gets a card.
  const staffIds = (event?.staffIds || []).join(',');
  const uidKey = [...new Set([...profileIdsOf(registrations), ...(staffIds ? staffIds.split(',') : [])].filter(Boolean))].sort().join(',');
  useEffect(() => {
    if (!uidKey) return undefined;
    let alive = true;
    loadProfiles(uidKey.split(',')).then((found) => { if (alive) setProfiles(found); });
    return () => { alive = false; };
  }, [uidKey]);

  // The organisation's logo goes on every card.
  const orgDoc = useOrganization(event?.orgId || '');
  const org = useMemo(() => ({ name: orgDoc?.name || event?.orgName || '', logoURL: orgDoc?.logoURL || '' }),
    [orgDoc?.name, orgDoc?.logoURL, event?.orgName]);

  const people = useMemo(() => (event ? buildIdPeople(event, registrations, profiles) : []), [event, registrations, profiles]);
  const counts = useMemo(() => {
    const c = { all: people.length, participant: 0, volunteer: 0, teacher: 0 };
    people.forEach((p) => { c[p.role] += 1; });
    return c;
  }, [people]);
  const shown = useMemo(() => {
    const t = term.trim().toLowerCase();
    return people
      .filter((p) => filter === 'all' || p.role === filter)
      .filter((p) => !t || [p.name, p.department, p.team, p.instituteId].some((v) => String(v || '').toLowerCase().includes(t)));
  }, [people, filter, term]);

  const template = templateOf(event);
  const colorKey = colorKeyOf(event);
  const color = colorOf(colorKey);
  const orientation = designOf(template).orientation;
  const selected = people.find((p) => p.key === selectedKey) || shown[0] || people[0] || null;
  // Fit the whole card inside the preview box (never cut off): the largest zoom at which the
  // card (real size 54 × 85.6 mm, or 85.6 × 54 mm) plus its shadow fits the box's measured size.
  const [box, setBox] = useState({ w: 0, h: 0 });
  const zoom = useMemo(() => {
    if (!box.w || !box.h) return undefined; // first frame: library default
    const MM = 96 / 25.4; // CSS px per mm
    const [cw, ch] = orientation === 'horizontal' ? [85.6 * MM, 54 * MM] : [54 * MM, 85.6 * MM];
    const PAD = 36; // room for the card's shadow
    return Math.max(0.5, Math.min((box.w - PAD) / cw, (box.h - PAD) / ch, 1.6));
  }, [box, orientation]);
  const previewHtml = useMemo(
    () => (event ? idCardPreviewHtml(templateOf(event), colorKeyOf(event), event, selected || { ...SAMPLE, orgName: event.orgName || '' }, org, zoom) : ''),
    [event, selected, org, zoom],
  );
  const missingPhotos = people.filter((p) => !p.photoURL).length;

  const saveChoice = async (field, key, tag) => {
    if (!canChooseDesign || saving) return;
    setSaving(tag);
    try {
      await updateDoc(doc(db, 'events', eventId), { [field]: key });
    } catch (e) {
      appAlert('Error', e?.code === 'permission-denied'
        ? 'Could not change the ID card design. Make sure the latest Firestore rules are published.'
        : 'Could not change the ID card design. ' + e.message);
    } finally {
      setSaving('');
    }
  };
  const chooseTemplate = (key) => key !== template && saveChoice('idCardTemplate', key, `design:${key}`);
  const chooseColor = (key) => key !== colorKey && saveChoice('idCardColor', key, `color:${key}`);
  // Let a teacher of the event team customise the cards, or take that back.
  const toggleEditor = async (uid) => {
    if (!canChooseEditors || saving) return;
    setSaving(`editor:${uid}`);
    try {
      const on = (event.idCardEditors || []).includes(uid);
      await updateDoc(doc(db, 'events', eventId), { idCardEditors: on ? arrayRemove(uid) : arrayUnion(uid) });
    } catch (e) {
      appAlert('Error', e?.code === 'permission-denied'
        ? 'Could not change who can customise the ID cards. Make sure the latest Firestore rules are published.'
        : 'Could not change who can customise the ID cards. ' + e.message);
    } finally {
      setSaving('');
    }
  };
  // Switching Vertical / Horizontal keeps the design in the same position of the other row.
  const chooseOrientation = (o) => {
    if (o === orientation) return;
    const index = ID_DESIGNS.filter((d) => d.orientation === orientation).findIndex((d) => d.key === template);
    const target = ID_DESIGNS.filter((d) => d.orientation === o);
    chooseTemplate((target[index] || target[0]).key);
  };

  const share = async (list, key, sheet) => {
    if (!list.length) return;
    setBusy(key);
    try {
      await shareIdCards({ design: template, color: colorKey, event, org, people: list, sheet });
    } catch (e) {
      console.error('ID card PDF failed:', e);
      appAlert('Could not create the ID cards', 'Please check your connection and try again.');
    } finally {
      setBusy('');
    }
  };

  const header = <Stack.Screen options={{ ...HeaderOptions, title: 'ID Cards' }} />;
  if (!eventLoaded) return <View style={styles.centered}>{header}<ActivityIndicator size="large" color={Brand.primary} /></View>;
  if (!event || !allowed) {
    return (
      <View style={styles.centered}>{header}
        <Text style={styles.emptyText}>{event ? 'Only the organiser, admins and the event team can make ID cards for this event.' : 'Event not found.'}</Text>
      </View>
    );
  }

  // Website: same data and actions, drawn for wide screens (see web/).
  if (Platform.OS === 'web') {
    const IdCardsWeb = require('../../web/IdCards').default;
    return (
      <IdCardsWeb
        event={event} org={org} loading={regLoading} people={people} shown={shown} counts={counts} filters={FILTERS} filter={filter} setFilter={setFilter}
        term={term} setTerm={setTerm} selected={selected} onSelect={setSelectedKey} missingPhotos={missingPhotos} busy={busy} saving={saving}
        onShare={share} canChooseDesign={canChooseDesign} canChooseEditors={canChooseEditors && !!event.orgId} teachers={teachers} toggleEditor={toggleEditor}
        orientation={orientation} orientations={ORIENTATIONS} chooseOrientation={chooseOrientation}
        designs={ID_DESIGNS.filter((d) => d.orientation === orientation)} template={template} chooseTemplate={chooseTemplate}
        thumb={(d) => <DesignThumb design={d} color={color} />}
        colors={ID_COLORS} colorKey={colorKey} colorName={color.name} chooseColor={chooseColor}
        previewFor={(zoom) => idCardPreviewHtml(templateOf(event), colorKeyOf(event), event, selected || { ...SAMPLE, orgName: event.orgName || '' }, org, zoom)}
      />
    );
  }

  const renderPerson = ({ item }) => {
    const role = ID_ROLES[item.role];
    const active = selected?.key === item.key;
    return (
      <TouchableOpacity style={[styles.row, active && styles.rowActive]} onPress={() => setSelectedKey(item.key)} activeOpacity={0.8}>
        {item.photoURL ? (
          <Image source={{ uri: item.photoURL }} style={styles.rowPhoto} />
        ) : (
          <View>
            <Avatar name={item.name} id={item.uid || item.key} size={36} />
            <View style={styles.noPhotoDot}><Ionicons name="camera-outline" size={9} color="#fff" /></View>
          </View>
        )}
        <View style={styles.rowBody}>
          <Text style={styles.rowName} numberOfLines={1}>{item.name}</Text>
          <Text style={styles.rowMeta} numberOfLines={1}>{[item.department, item.team ? `Team ${item.team}` : ''].filter(Boolean).join(' · ') || (item.photoURL ? ' ' : 'No profile picture yet')}</Text>
        </View>
        <View style={[styles.roleChip, { backgroundColor: role.soft }]}><Text style={[styles.roleChipText, { color: role.color }]}>{role.label}</Text></View>
        <TouchableOpacity onPress={() => share([item], item.key, false)} disabled={!!busy} hitSlop={8} style={styles.shareBtn} accessibilityLabel={`Share ID card of ${item.name}`}>
          {busy === item.key ? <ActivityIndicator size="small" color={Brand.primary} /> : <Ionicons name="share-outline" size={18} color={Brand.primary} />}
        </TouchableOpacity>
      </TouchableOpacity>
    );
  };

  // Design, colour and who may change them — not shown to people who can only download.
  const designOptions = !canChooseDesign ? null : (
    <>
      <View style={styles.designHead}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.sectionLabel, { marginBottom: 0 }]}>Card design</Text>
        </View>
      <View style={styles.orientRow}>
        {ORIENTATIONS.map((o) => {
          const on = o.value === orientation;
          return (
            <TouchableOpacity key={o.value} style={[styles.orient, on && styles.orientOn]} onPress={() => chooseOrientation(o.value)} disabled={!!saving} activeOpacity={0.85}>
              <Ionicons name={o.icon} size={16} color={on ? '#fff' : Brand.textMuted} />
              <Text style={[styles.orientText, on && { color: '#fff' }]}>{o.label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
      </View>
      <View style={styles.templates}>
        {ID_DESIGNS.filter((d) => d.orientation === orientation).map((t) => {
          const on = t.key === template;
          return (
            <TouchableOpacity key={t.key} style={[styles.tpl, on && styles.tplOn]} onPress={() => chooseTemplate(t.key)} disabled={!!saving} activeOpacity={0.85}>
              <View style={styles.thumbWrap}>
                <DesignThumb design={t} color={color} />
                {saving === `design:${t.key}` ? <View style={styles.thumbBadge}><ActivityIndicator size="small" color={Brand.primary} /></View>
                  : on ? <View style={styles.thumbBadge}><Ionicons name="checkmark-circle" size={20} color={Brand.primary} /></View> : null}
              </View>
              <Text style={[styles.tplName, on && { color: Brand.primary }]}>{t.name}</Text>
              <Text style={styles.tplDesc} numberOfLines={2}>{t.desc}</Text>
            </TouchableOpacity>
          );
        })}
      </View>

      <Text style={[styles.sectionLabel, { marginTop: 12 }]}>Colour · {color.name}</Text>
      <View style={styles.colors}>
        {ID_COLORS.map((c) => {
          const on = c.key === colorKey;
          return (
            <TouchableOpacity key={c.key} onPress={() => chooseColor(c.key)} disabled={!!saving} activeOpacity={0.85}
              style={[styles.colorRing, on && { borderColor: c.a }]} accessibilityLabel={`${c.name} colour`}>
              <LinearGradient colors={[c.a, c.b, c.c]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.colorDot}>
                {saving === `color:${c.key}` ? <ActivityIndicator size="small" color="#fff" /> : on ? <Ionicons name="checkmark" size={16} color="#fff" /> : null}
              </LinearGradient>
            </TouchableOpacity>
          );
        })}
      </View>

      {canChooseEditors && !!event.orgId && (
        <>
          <Text style={[styles.sectionLabel, { marginTop: 12 }]}>Teachers who can customise</Text>
          {teachers.length ? (
            <View style={styles.editors}>
              {teachers.map((t) => {
                const on = (event.idCardEditors || []).includes(t.uid);
                return (
                  <TouchableOpacity key={t.uid} onPress={() => toggleEditor(t.uid)} disabled={!!saving} style={[styles.editor, on && styles.editorOn]} activeOpacity={0.8}
                    accessibilityRole="switch" accessibilityState={{ checked: on }} accessibilityLabel={`${t.name || 'Teacher'} can customise ID cards`}>
                    {saving === `editor:${t.uid}` ? <ActivityIndicator size="small" color={on ? '#fff' : Brand.primary} />
                      : <Ionicons name={on ? 'checkmark-circle' : 'add-circle-outline'} size={16} color={on ? '#fff' : Brand.primary} />}
                    <Text style={[styles.editorText, on && { color: '#fff' }]} numberOfLines={1}>{t.name || 'Teacher'}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          ) : null}
          <Text style={styles.designNote}>
            {teachers.length ? 'Tap a teacher to let them change the design and colour. Everyone else can only download the cards.'
              : 'No teachers on this event yet. The Organisation Admin can add them in Manage Events → event team.'}
          </Text>
        </>
      )}
    </>
  );

  const listHeader = (
    <View>
      {designOptions}

      {canChooseDesign && !org.logoURL && (
        <View style={[styles.notice, { backgroundColor: Brand.primarySoft }]}>
          <Ionicons name="business-outline" size={16} color={Brand.primary} />
          <Text style={styles.noticeText}>{org.name ? `${org.name} has no logo yet — cards show its initials.` : 'This event has no organisation — cards show initials instead of a logo.'}{org.name ? ' The Organisation Admin can upload one on the organisation page.' : ''}</Text>
        </View>
      )}

      <View
        style={[styles.previewBox, orientation === 'horizontal' && { height: 260 }]}
        onLayout={(e) => {
          const { width, height } = e.nativeEvent.layout;
          const w = Math.round(width); const h = Math.round(height);
          setBox((b) => (b.w === w && b.h === h ? b : { w, h }));
        }}
      >
        <CardPreview html={previewHtml} />
      </View>
      <Text style={styles.previewHint}>{selected ? `Preview · ${selected.name}` : 'Preview · sample card (nobody registered yet)'}</Text>

      {missingPhotos > 0 && (
        <View style={styles.notice}>
          <Ionicons name="camera-outline" size={16} color={Brand.warning} />
          <Text style={styles.noticeText}>{missingPhotos} {missingPhotos === 1 ? 'person has' : 'people have'} no profile picture — their card shows initials. They can add one in Personal Information.</Text>
        </View>
      )}

      <View style={styles.filters}>
        {FILTERS.map((f) => (
          <TouchableOpacity key={f.value} onPress={() => setFilter(f.value)} style={[styles.filter, filter === f.value && styles.filterOn]} activeOpacity={0.8}>
            <Text style={[styles.filterText, filter === f.value && styles.filterTextOn]} numberOfLines={1}>{f.label} {counts[f.value]}</Text>
          </TouchableOpacity>
        ))}
      </View>
      <View style={styles.searchBox}>
        <Ionicons name="search" size={15} color={Brand.placeholder} />
        <TextInput style={styles.searchInput} placeholder="Search name, department or team" placeholderTextColor={Brand.placeholder} value={term} onChangeText={setTerm} autoCorrect={false} />
      </View>
    </View>
  );

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom', 'left', 'right']}>
      {/* No header bar: compact top row instead. */}
      <Stack.Screen options={{ headerShown: false }} />
      <LinearGradient colors={['#ECE6FF', '#F6E8F3', '#F1E8FA', '#E3ECFF']} locations={[0, 0.35, 0.65, 1]} style={StyleSheet.absoluteFill} pointerEvents="none" />
      <View style={styles.topRow}>
        <TouchableOpacity style={styles.backRound} onPress={() => router.back()} hitSlop={8} accessibilityLabel="Back">
          <Ionicons name="arrow-back" size={20} color={Brand.text} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.topTitle} numberOfLines={1}>ID Cards</Text>
          <Text style={styles.topSub} numberOfLines={1}>{event.title}</Text>
        </View>
      </View>
      <FlatList
        data={shown}
        keyExtractor={(p) => p.key}
        renderItem={renderPerson}
        ListHeaderComponent={listHeader}
        contentContainerStyle={{ paddingHorizontal: 14, paddingTop: 2, paddingBottom: 14 }}
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={regLoading ? <ActivityIndicator color={Brand.primary} style={{ marginTop: 20 }} /> : (
          <Text style={styles.emptyList}>{people.length ? 'Nobody matches this filter.' : 'No participants, event co-ordinators or teachers yet.'}</Text>
        )}
      />
      <View style={styles.bottomBar}>
        <TouchableOpacity style={[styles.allBtn, (!shown.length || !!busy) && { opacity: 0.6 }]} onPress={() => share(shown, 'all', true)} disabled={!shown.length || !!busy} activeOpacity={0.85}>
          {busy === 'all' ? <ActivityIndicator color="#fff" /> : <Ionicons name="print-outline" size={17} color="#fff" />}
          <Text style={styles.allBtnText}>{busy === 'all' ? 'Preparing PDF…' : `Download ${shown.length} ID card${shown.length !== 1 ? 's' : ''} (A4 sheets)`}</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F1ECFB' },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingTop: 8, paddingBottom: 8 },
  backRound: {
    width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.85)', borderWidth: 1, borderColor: '#E6E1F7',
  },
  topTitle: { fontSize: 21, fontWeight: '800', color: Brand.text, letterSpacing: -0.4 },
  topSub: { fontSize: 12.5, color: Brand.textMuted, marginTop: 1 },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: Brand.canvas },
  emptyText: { fontSize: 15, color: Brand.textMuted, textAlign: 'center' },
  sectionLabel: { fontSize: 14, fontWeight: '800', color: Brand.text, marginBottom: 6, marginLeft: 2 },
  templates: { flexDirection: 'row', gap: 8 },
  designHead: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 8 },
  designNote: { fontSize: 11.5, color: Brand.textSubtle, marginTop: 4, marginLeft: 2, lineHeight: 16 },
  editors: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  editor: { flexDirection: 'row', alignItems: 'center', gap: 5, maxWidth: '100%', paddingHorizontal: 10, paddingVertical: 7, borderRadius: Radius.pill, borderWidth: 1.2, borderColor: Brand.primaryBorder, backgroundColor: Brand.surface },
  editorOn: { backgroundColor: Brand.primary, borderColor: Brand.primary },
  editorText: { flexShrink: 1, fontSize: 13, fontWeight: '700', color: Brand.primary },
  orientRow: { flexDirection: 'row', backgroundColor: 'rgba(255,255,255,0.7)', borderRadius: Radius.pill, padding: 3, borderWidth: 1, borderColor: Brand.border },
  orient: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, paddingVertical: 6, paddingHorizontal: 12, borderRadius: Radius.pill },
  orientOn: { backgroundColor: Brand.primary },
  orientText: { fontSize: 13, fontWeight: '800', color: Brand.textMuted },
  thumbWrap: { height: 78, borderRadius: 12, backgroundColor: Brand.surfaceAlt, alignItems: 'center', justifyContent: 'center' },
  thumbBadge: { position: 'absolute', top: 4, right: 4, backgroundColor: '#fff', borderRadius: 12, width: 24, height: 24, alignItems: 'center', justifyContent: 'center' },
  thumb: { backgroundColor: '#fff', borderRadius: 5, overflow: 'hidden', alignItems: 'center', shadowColor: '#0F172A', shadowOpacity: 0.18, shadowRadius: 4, shadowOffset: { width: 0, height: 2 }, elevation: 3 },
  thumbV: { width: 46, height: 72 },
  thumbH: { width: 82, height: 52, alignItems: 'stretch' },
  tLine: { height: 3, borderRadius: 2 },
  tQr: { width: 11, height: 11, borderRadius: 2, backgroundColor: '#fff', borderWidth: 2, borderColor: '#0F172A', marginBottom: 4 },
  tCircle: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, backgroundColor: '#CBD5E1' },
  tSpecHead: { position: 'absolute', left: 0, right: 0, top: 0, height: 30 },
  tSpecRing: { marginTop: 18 },
  tBar: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 5 },
  tGlow: { position: 'absolute', width: 40, height: 40, borderRadius: 20, top: -14, right: -16, opacity: 0.45 },
  tNoirPhoto: { width: 22, height: 26, borderRadius: 5, marginTop: 14 },
  tHolo: { position: 'absolute', right: 0, top: 0, bottom: 0, width: 3 },
  tWave: { position: 'absolute', left: -6, right: -6, top: 0, height: 26, borderBottomLeftRadius: 30, borderBottomRightRadius: 20 },
  tHex: { width: 18, height: 18, borderRadius: 4, marginTop: 20, transform: [{ rotate: '45deg' }] },
  tRibbon: { width: 32, height: 5, marginTop: 4 },
  tSide: { width: 30, alignItems: 'center', justifyContent: 'center' },
  tSidePhoto: { width: 16, height: 20, borderRadius: 3, backgroundColor: '#CBD5E1', borderWidth: 1.5, borderColor: '#fff' },
  tPanel: { height: 30, borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.93)', flexDirection: 'row', alignItems: 'center', paddingHorizontal: 4 },
  tTicketPhoto: { width: 13, height: 15, borderRadius: 3, backgroundColor: '#CBD5E1', borderWidth: 1.5, marginLeft: 5 },
  tStub: { width: 22, alignItems: 'center', justifyContent: 'center', borderLeftWidth: 1, borderLeftColor: '#fff', borderStyle: 'dashed' },
  colors: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  colorRing: { padding: 2, borderRadius: 20, borderWidth: 2, borderColor: 'transparent' },
  colorDot: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  tpl: { flex: 1, backgroundColor: Brand.surface, borderRadius: 16, padding: 6, borderWidth: 2, borderColor: Brand.border },
  tplOn: { borderColor: Brand.primary },
  tplSwatch: { height: 54, borderRadius: Radius.md, alignItems: 'center', justifyContent: 'center' },
  tplName: { fontSize: 13, fontWeight: '800', color: Brand.text, marginTop: 5, marginLeft: 2 },
  tplDesc: { fontSize: 10.5, color: Brand.textSubtle, marginTop: 1, lineHeight: 13, marginLeft: 2 },
  previewBox: { height: 440, marginTop: 10, borderRadius: 20, overflow: 'hidden', backgroundColor: 'rgba(255,255,255,0.6)', borderWidth: 1, borderColor: Brand.border },
  webview: { flex: 1, backgroundColor: 'transparent' },
  previewHint: { textAlign: 'center', fontSize: 11.5, color: Brand.textSubtle, marginTop: 4 },
  notice: { flexDirection: 'row', alignItems: 'flex-start', gap: 7, backgroundColor: Brand.warningSoft, paddingHorizontal: 10, paddingVertical: 8, borderRadius: 12, marginTop: 8 },
  noticeText: { flex: 1, fontSize: 12, color: Brand.text, lineHeight: 16 },
  filters: { flexDirection: 'row', gap: 6, marginTop: 12 },
  filter: { flexShrink: 1, paddingHorizontal: 9, paddingVertical: 5, borderRadius: Radius.pill, backgroundColor: Brand.surface, borderWidth: 1, borderColor: Brand.border },
  filterOn: { backgroundColor: Brand.primary, borderColor: Brand.primary },
  filterText: { fontSize: 12, fontWeight: '700', color: Brand.textMuted },
  filterTextOn: { color: '#fff' },
  searchBox: { flexDirection: 'row', alignItems: 'center', gap: 7, height: 40, backgroundColor: Brand.surface, borderWidth: 1, borderColor: Brand.border, borderRadius: 12, paddingHorizontal: 12, marginTop: 8, marginBottom: 2 },
  searchInput: { flex: 1, paddingVertical: 0, fontSize: 13.5, color: Brand.text },
  row: { flexDirection: 'row', alignItems: 'center', backgroundColor: Brand.surface, borderRadius: 14, paddingVertical: 8, paddingHorizontal: 10, marginTop: 6, borderWidth: 1.5, borderColor: Brand.border },
  rowActive: { borderColor: Brand.primary, backgroundColor: '#F7F7FF' },
  rowPhoto: { width: 36, height: 36, borderRadius: 18, backgroundColor: Brand.surfaceAlt },
  noPhotoDot: { position: 'absolute', right: -2, bottom: -2, width: 16, height: 16, borderRadius: 8, backgroundColor: Brand.warning, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: '#fff' },
  rowBody: { flex: 1, marginLeft: 10, marginRight: 6 },
  rowName: { fontSize: 14, fontWeight: '700', color: Brand.text },
  rowMeta: { fontSize: 12, color: Brand.textSubtle, marginTop: 1 },
  roleChip: { paddingHorizontal: 7, paddingVertical: 3, borderRadius: Radius.pill },
  roleChipText: { fontSize: 9.5, fontWeight: '800', letterSpacing: 0.5 },
  shareBtn: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: Brand.primarySoft, marginLeft: 8 },
  emptyList: { textAlign: 'center', color: Brand.textSubtle, marginTop: 20, fontSize: 14 },
  // In normal flow (not absolute) so the list ends right above it and the safe area keeps it clear of the phone's buttons.
  bottomBar: { paddingHorizontal: 14, paddingTop: 10, paddingBottom: 10, backgroundColor: 'rgba(255,255,255,0.92)', borderTopWidth: 1, borderTopColor: Brand.border },
  allBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: Brand.primary, paddingVertical: 12, borderRadius: 14 },
  allBtnText: { color: '#fff', fontWeight: '800', fontSize: 14.5 },
});
