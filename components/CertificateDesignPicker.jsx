// Chooses the certificate design(s) for an event on the Publish Results screen.
//   One for all — the same design for winners, participants and co-ordinators
//   Separate    — one design each
// There is no built-in design: publishing needs an uploaded certificate.
// value   = { mode: 'single' | 'separate', single, winner, participation, coordinator } (template ids)
// samples = { winner, participation, coordinator } — certificates with this event's real details,
//           shown in the previews.
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Image, Modal, Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Brand, Radius, Shadow } from '../constants/brand';
import { designWarnings, loadTemplate, useTemplates, valuesForCertificate } from '../lib/certificateTemplates';
import CertificateTemplateView from './CertificateTemplateView';

const MODES = [
  { key: 'single', label: 'One for all', icon: 'copy-outline' },
  { key: 'separate', label: 'Separate', icon: 'git-branch-outline' },
];

const SLOTS = {
  single: { title: 'Certificate for everyone', sub: 'Winners, participants and co-ordinators get the same design' },
  winner: { title: '🏆 Winners', sub: 'For 1st, 2nd and 3rd place' },
  participation: { title: '🎖️ Participants', sub: 'For everyone else who took part' },
  coordinator: { title: '🤝 Co-ordinators', sub: 'For the event co-ordinators' },
};
const KIND_LABELS = { winner: 'Winner', participation: 'Participant', coordinator: 'Co-ordinator' };

// The design with this event's real details on it.
function SlotPreview({ id, slot, samples }) {
  const [state, setState] = useState({ id: null, template: null, error: '' });
  const [width, setWidth] = useState(0);
  const [kind, setKind] = useState(slot === 'single' ? 'winner' : slot);

  useEffect(() => {
    let alive = true;
    loadTemplate(id)
      .then((template) => alive && setState({ id, template, error: '' }))
      .catch((e) => alive && setState({ id, template: null, error: e.message || 'Could not load this design.' }));
    return () => { alive = false; };
  }, [id]);

  const ready = state.id === id;
  return (
    <View style={{ marginTop: 10 }}>
      {slot === 'single' && (
        <View style={styles.kinds}>
          {Object.keys(KIND_LABELS).map((k) => (
            <TouchableOpacity key={k} onPress={() => setKind(k)} style={[styles.kind, kind === k && styles.kindActive]}>
              <Text style={[styles.kindText, kind === k && { color: Brand.primary }]}>{KIND_LABELS[k]}</Text>
            </TouchableOpacity>
          ))}
        </View>
      )}
      <View style={styles.previewBox} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
        {ready && state.template && width > 0
          ? <CertificateTemplateView template={state.template} values={valuesForCertificate(samples[kind], state.template.fields)} width={width} />
          : ready && state.error
            ? <Text style={styles.note}>{state.error}</Text>
            : <ActivityIndicator color={Brand.primary} style={{ marginVertical: 40 }} />}
      </View>
    </View>
  );
}

export default function CertificateDesignPicker({ user, event, isTeamEvent, samples, value, onChange }) {
  const router = useRouter();
  const { items, loading } = useTemplates(user);
  const [choosing, setChoosing] = useState(null); // slot being chosen

  const renderSlot = (slot) => {
    const t = items.find((x) => x.id === value[slot]);
    return (
      <View style={styles.slot} key={slot}>
        <View style={styles.slotHead}>
          <View style={{ flex: 1 }}>
            <Text style={styles.slotTitle}>{SLOTS[slot].title}</Text>
            <Text style={styles.slotSub}>{SLOTS[slot].sub}</Text>
          </View>
          {value[slot] ? <TouchableOpacity onPress={() => setChoosing(slot)} hitSlop={8}><Text style={styles.change}>Change</Text></TouchableOpacity> : null}
        </View>
        {value[slot] ? (
          <>
            <SlotPreview id={value[slot]} slot={slot} samples={samples} />
            {t ? designWarnings(t, { event, slot, isTeamEvent }).map((w) => (
              <View key={w} style={styles.warn}>
                <Ionicons name="alert-circle-outline" size={15} color={Brand.warning} />
                <Text style={styles.warnText}>{w}</Text>
              </View>
            )) : null}
          </>
        ) : (
          <TouchableOpacity style={styles.chooseBtn} onPress={() => (items.length ? setChoosing(slot) : uploadNew(slot))} activeOpacity={0.85}>
            <Ionicons name="cloud-upload-outline" size={18} color={Brand.primary} />
            <Text style={styles.chooseText}>{items.length ? 'Choose or upload certificate' : 'Upload certificate'}</Text>
          </TouchableOpacity>
        )}
      </View>
    );
  };

  const pick = (id) => {
    onChange({ ...value, [choosing]: id });
    setChoosing(null);
  };

  const uploadNew = (slot) => {
    setChoosing(null);
    router.push({ pathname: '/certificateDesigner', params: { pickFor: slot, team: isTeamEvent ? '1' : '0' } });
  };

  return (
    <View style={styles.card}>
      <View style={styles.headRow}>
        <Ionicons name="color-palette-outline" size={18} color={Brand.primary} />
        <Text style={styles.cardTitle}>Certificate design</Text>
      </View>
      <View style={styles.modes}>
        {MODES.map((m) => {
          const active = value.mode === m.key;
          return (
            <TouchableOpacity key={m.key} style={[styles.mode, active && styles.modeActive]} onPress={() => onChange({ ...value, mode: m.key })}>
              <Ionicons name={m.icon} size={15} color={active ? Brand.onPrimary : Brand.primary} />
              <Text style={[styles.modeText, active && { color: Brand.onPrimary }]}>{m.label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {value.mode === 'single' && renderSlot('single')}
      {value.mode === 'separate' && ['winner', 'participation', 'coordinator'].map(renderSlot)}

      {/* Choose a design */}
      <Modal visible={!!choosing} transparent animationType="slide" onRequestClose={() => setChoosing(null)}>
        <View style={styles.sheetBackdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setChoosing(null)} />
          <View style={styles.sheet}>
            <View style={styles.handle} />
            <Text style={styles.sheetTitle}>{choosing ? SLOTS[choosing].title : ''}</Text>
            {loading ? <ActivityIndicator color={Brand.primary} style={{ marginVertical: 30 }} /> : (
              <FlatList
                data={items}
                keyExtractor={(t) => t.id}
                style={{ maxHeight: 380 }}
                numColumns={2}
                columnWrapperStyle={{ gap: 10 }}
                renderItem={({ item }) => {
                  const active = choosing && value[choosing] === item.id;
                  return (
                    <TouchableOpacity style={[styles.option, active && styles.optionActive]} onPress={() => pick(item.id)} activeOpacity={0.85}>
                      <View style={styles.optionThumbWrap}>{item.thumb ? <Image source={{ uri: item.thumb }} style={styles.optionThumb} /> : null}</View>
                      <Text style={styles.optionName} numberOfLines={1}>{item.name}</Text>
                      {active && <View style={styles.check}><Ionicons name="checkmark" size={13} color="#fff" /></View>}
                    </TouchableOpacity>
                  );
                }}
                ListEmptyComponent={<Text style={styles.note}>No certificates yet. Upload your first one below.</Text>}
              />
            )}
            <TouchableOpacity style={styles.uploadBtn} onPress={() => uploadNew(choosing)} activeOpacity={0.85}>
              <Ionicons name="cloud-upload-outline" size={18} color={Brand.onPrimary} />
              <Text style={styles.uploadText}>Upload new certificate (PNG / JPG)</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: Brand.surface, borderRadius: Radius.lg, padding: 14, marginTop: 14, borderWidth: 1, borderColor: Brand.border, ...Shadow.sm },
  headRow: { flexDirection: 'row', alignItems: 'center' },
  cardTitle: { fontSize: 15.5, fontWeight: '800', color: Brand.text, marginLeft: 6 },
  modes: { flexDirection: 'row', gap: 8, marginTop: 12 },
  mode: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, paddingVertical: 9, borderRadius: Radius.md, borderWidth: 1.5, borderColor: Brand.primaryBorder, backgroundColor: Brand.primarySoft },
  modeActive: { backgroundColor: Brand.primary, borderColor: Brand.primary },
  modeText: { fontSize: 12.5, fontWeight: '700', color: Brand.primary },
  note: { fontSize: 13, color: Brand.textSubtle, marginTop: 12, textAlign: 'center' },
  slot: { marginTop: 14 },
  slotTitle: { fontSize: 14, fontWeight: '800', color: Brand.text },
  slotSub: { fontSize: 12, color: Brand.textSubtle, marginTop: 2 },
  slotHead: { flexDirection: 'row', alignItems: 'center' },
  change: { color: Brand.primary, fontWeight: '700', fontSize: 13 },
  previewBox: { borderRadius: 8, overflow: 'hidden', borderWidth: 1, borderColor: Brand.border, backgroundColor: Brand.surfaceAlt },
  kinds: { flexDirection: 'row', gap: 6, marginBottom: 8 },
  kind: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: Radius.pill, backgroundColor: Brand.surfaceAlt },
  kindActive: { backgroundColor: Brand.primarySoft },
  kindText: { fontSize: 12, fontWeight: '700', color: Brand.textSubtle },
  warn: { flexDirection: 'row', gap: 6, marginTop: 8 },
  warnText: { flex: 1, fontSize: 12.5, color: Brand.textMuted, lineHeight: 18 },
  chooseBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 8, paddingVertical: 12, borderRadius: Radius.md, borderWidth: 1.5, borderStyle: 'dashed', borderColor: Brand.primaryBorder, backgroundColor: Brand.primarySoft },
  chooseText: { color: Brand.primary, fontWeight: '700' },
  sheetBackdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: Brand.overlay },
  sheet: { backgroundColor: Brand.surface, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 18, paddingBottom: 28 },
  handle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: Brand.borderStrong, marginBottom: 12 },
  sheetTitle: { fontSize: 17, fontWeight: '800', color: Brand.text, marginBottom: 12 },
  option: { flex: 1, marginBottom: 10, borderRadius: Radius.md, borderWidth: 1.5, borderColor: Brand.border, padding: 6, maxWidth: '49%' },
  optionActive: { borderColor: Brand.primary, backgroundColor: Brand.primarySoft },
  optionThumbWrap: { width: '100%', aspectRatio: 1.414, borderRadius: 6, overflow: 'hidden', backgroundColor: Brand.surfaceAlt },
  optionThumb: { width: '100%', height: '100%' },
  optionName: { fontSize: 12.5, fontWeight: '700', color: Brand.text, marginTop: 6 },
  check: { position: 'absolute', top: 10, right: 10, width: 22, height: 22, borderRadius: 11, backgroundColor: Brand.primary, alignItems: 'center', justifyContent: 'center' },
  uploadBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 8, paddingVertical: 14, borderRadius: Radius.md, backgroundColor: Brand.primary },
  uploadText: { color: Brand.onPrimary, fontWeight: '800', fontSize: 15 },
});
