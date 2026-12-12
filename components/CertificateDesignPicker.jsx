// Chooses the certificate design(s) for an event on the Publish Results screen.
//   Default   — built-in HeckFest certificate
//   One design for everyone — winners get their position printed, others the participant text
//   Separate designs — one for 1st/2nd/3rd, another for participants
// value = { mode: 'default' | 'single' | 'separate', single, winner, participation } (template ids)
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, FlatList, Image, Modal, Pressable, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { Brand, Radius, Shadow } from '../constants/brand';
import { loadTemplate, sampleValues, useTemplates } from '../lib/certificateTemplates';
import { appAlert } from '../lib/dialog';
import CertificateTemplateView from './CertificateTemplateView';

const MODES = [
  { key: 'default', label: 'Default', icon: 'sparkles-outline' },
  { key: 'single', label: 'One for all', icon: 'copy-outline' },
  { key: 'separate', label: 'Separate', icon: 'git-branch-outline' },
];

const SLOTS = {
  single: { title: 'Design for everyone', sub: 'Winners get “1st / 2nd / 3rd Place”, others get the participant text' },
  winner: { title: '🏆 Winners design', sub: 'Used for 1st, 2nd and 3rd place' },
  participation: { title: '🎖️ Participation design', sub: 'Used for everyone else' },
};

export default function CertificateDesignPicker({ user, value, onChange }) {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const { items, loading } = useTemplates(user);
  const [choosing, setChoosing] = useState(null); // slot being chosen
  const [preview, setPreview] = useState(null);   // { template, asWinner }
  const [loadingPreview, setLoadingPreview] = useState(false);

  const byId = (id) => items.find((t) => t.id === id);

  const openPreview = async (id, asWinner) => {
    setLoadingPreview(true);
    try {
      const template = await loadTemplate(id);
      setPreview({ template, asWinner });
    } catch (e) {
      appAlert('Could not load design', e.message, undefined, { type: 'error' });
    } finally {
      setLoadingPreview(false);
    }
  };

  const renderSlot = (slot) => {
    const t = byId(value[slot]);
    const asWinner = slot !== 'participation';
    return (
      <View style={styles.slot} key={slot}>
        <Text style={styles.slotTitle}>{SLOTS[slot].title}</Text>
        <Text style={styles.slotSub}>{SLOTS[slot].sub}</Text>
        {t ? (
          <View style={styles.chosen}>
            <TouchableOpacity onPress={() => openPreview(t.id, asWinner)} style={styles.chosenThumbWrap} activeOpacity={0.85}>
              {t.thumb ? <Image source={{ uri: t.thumb }} style={styles.chosenThumb} /> : null}
              <View style={styles.eye}><Ionicons name="eye" size={13} color="#fff" /></View>
            </TouchableOpacity>
            <View style={{ flex: 1, marginLeft: 10 }}>
              <Text style={styles.chosenName} numberOfLines={1}>{t.name}</Text>
              <TouchableOpacity onPress={() => setChoosing(slot)}><Text style={styles.change}>Change</Text></TouchableOpacity>
            </View>
          </View>
        ) : (
          <TouchableOpacity style={styles.chooseBtn} onPress={() => setChoosing(slot)} activeOpacity={0.85}>
            <Ionicons name="images-outline" size={18} color={Brand.primary} />
            <Text style={styles.chooseText}>Choose design</Text>
          </TouchableOpacity>
        )}
      </View>
    );
  };

  const pick = (id) => {
    onChange({ ...value, [choosing]: id });
    setChoosing(null);
  };

  const uploadNew = () => {
    const slot = choosing;
    setChoosing(null);
    router.push({ pathname: '/certificateDesigner', params: { pickFor: slot } });
  };

  const previewW = Math.min(width - 40, 520);

  return (
    <View style={styles.card}>
      <View style={styles.headRow}>
        <Ionicons name="color-palette-outline" size={18} color={Brand.primary} />
        <Text style={styles.cardTitle}>Certificate design</Text>
        {loadingPreview && <ActivityIndicator size="small" color={Brand.primary} style={{ marginLeft: 8 }} />}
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

      {value.mode === 'default' && <Text style={styles.note}>Everyone gets the built-in HeckFest certificate.</Text>}
      {value.mode === 'single' && renderSlot('single')}
      {value.mode === 'separate' && (<>{renderSlot('winner')}{renderSlot('participation')}</>)}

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
                ListEmptyComponent={<Text style={styles.note}>No designs yet. Upload your first one below.</Text>}
              />
            )}
            <TouchableOpacity style={styles.uploadBtn} onPress={uploadNew} activeOpacity={0.85}>
              <Ionicons name="cloud-upload-outline" size={18} color={Brand.onPrimary} />
              <Text style={styles.uploadText}>Upload new design (PNG / JPG)</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Preview with sample details */}
      <Modal visible={!!preview} transparent animationType="fade" onRequestClose={() => setPreview(null)}>
        <Pressable style={styles.previewBackdrop} onPress={() => setPreview(null)}>
          {preview && (
            <View style={{ alignItems: 'center' }}>
              <View style={{ borderRadius: 6, overflow: 'hidden' }}>
                <CertificateTemplateView template={preview.template} values={sampleValues(preview.template.fields, preview.asWinner)} width={previewW} />
              </View>
              <Text style={styles.previewNote}>Sample preview · tap anywhere to close</Text>
            </View>
          )}
        </Pressable>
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
  chosen: { flexDirection: 'row', alignItems: 'center', marginTop: 8 },
  chosenThumbWrap: { width: 96, height: 66, borderRadius: 8, overflow: 'hidden', backgroundColor: Brand.surfaceAlt },
  chosenThumb: { width: '100%', height: '100%' },
  eye: { position: 'absolute', right: 4, bottom: 4, width: 22, height: 22, borderRadius: 11, backgroundColor: 'rgba(15,23,42,0.6)', alignItems: 'center', justifyContent: 'center' },
  chosenName: { fontSize: 14.5, fontWeight: '700', color: Brand.text },
  change: { color: Brand.primary, fontWeight: '700', fontSize: 13, marginTop: 4 },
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
  previewBackdrop: { flex: 1, backgroundColor: 'rgba(15,23,42,0.85)', alignItems: 'center', justifyContent: 'center', padding: 20 },
  previewNote: { color: '#fff', opacity: 0.8, marginTop: 12, fontSize: 12.5 },
});
