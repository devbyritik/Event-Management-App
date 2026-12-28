// app/certificateDesigner.jsx — upload a certificate design.
// Upload → the app reads it and works out what goes where → check the preview → save.
// There is nothing to adjust by hand: if the preview is wrong, upload another copy.
// Params: id      (view an existing design)
//         pickFor ('single' | 'winner' | 'participation' | 'coordinator') when opened from
//                 Publish Results: the saved design is selected there.
//         team    ('1' when that event is a team event)
import { Ionicons } from '@expo/vector-icons';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Switch, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import CertificateTemplateView from '../components/CertificateTemplateView';
import { Brand, HeaderOptions, Radius, Shadow } from '../constants/brand';
import { useAuth } from '../context/Authcontext';
import { AnalysisError } from '../lib/certificateAnalysis';
import { canReadCertificates, readCertificate } from '../lib/certificateOcr';
import {
  FIELD_META, FIELD_ORDER, TemplateError, canEditTemplate, canManageDesigns, deleteTemplate, loadTemplate,
  normalizeFields, pickTemplateImage, sampleCertificate, saveTemplate, setPendingPick, valuesForCertificate,
} from '../lib/certificateTemplates';
import { appAlert, appConfirm } from '../lib/dialog';

const KINDS = [
  { key: 'winner', label: 'Winner' },
  { key: 'participation', label: 'Participant' },
  { key: 'coordinator', label: 'Co-ordinator' },
];
const SLOT_NAMES = { winner: 'Winners', participation: 'Participants', coordinator: 'Co-ordinators', single: 'Everyone' };

// Designs name themselves from what is written on them.
const designName = (detected, slot) => {
  const main = (detected?.eventName || detected?.title || detected?.organisation || 'Certificate').slice(0, 42).trim();
  return [main.length >= 2 ? main : 'Certificate', SLOT_NAMES[slot]].filter(Boolean).join(' – ');
};

export default function CertificateDesignerScreen() {
  const { id, pickFor, team } = useLocalSearchParams();
  const viewId = typeof id === 'string' && id ? id : null;
  const slot = SLOT_NAMES[pickFor] ? pickFor : null;
  const { user } = useAuth();
  const router = useRouter();

  const [design, setDesign] = useState(null); // { uri, width, height, fields, detected, notes, image? }
  const [loading, setLoading] = useState(!!viewId);
  const [busy, setBusy] = useState('');       // text shown while working
  const [kind, setKind] = useState(slot && slot !== 'single' ? slot : 'winner');
  const [asTeam, setAsTeam] = useState(team === '1');
  const [previewW, setPreviewW] = useState(0);

  useEffect(() => {
    if (!viewId) return undefined;
    let alive = true;
    loadTemplate(viewId)
      .then((t) => alive && setDesign(t))
      .catch((e) => appAlert('Could not open design', e.message, [{ text: 'Go back', onPress: () => router.back() }], { type: 'error', cancelable: false }))
      .finally(() => alive && setLoading(false));
    return () => { alive = false; };
  }, [viewId, router]);

  const upload = async () => {
    setBusy('Opening your certificate…');
    try {
      const image = await pickTemplateImage();
      if (!image) return;
      setBusy('Reading your certificate…');
      const { fields, detected, notes } = await readCertificate(image);
      setDesign({ uri: image.uri, width: image.width, height: image.height, fields: normalizeFields(fields), detected, notes, image });
    } catch (e) {
      if (e instanceof TemplateError || e instanceof AnalysisError) {
        appAlert('Please upload another certificate', e.message, undefined, { type: 'warning' });
      } else {
        console.error('Read certificate error:', e);
        appAlert('Could not read the certificate', 'Please try again, or use another PNG or JPG file.', undefined, { type: 'error' });
      }
    } finally {
      setBusy('');
    }
  };

  const save = async () => {
    setBusy('Saving…');
    try {
      const savedId = await saveTemplate({
        name: designName(design.detected, slot), fields: design.fields, detected: design.detected, image: design.image, user,
      });
      if (slot) setPendingPick({ slot, id: savedId });
      appAlert('Design saved', slot
        ? 'It is now selected for this event. Check the preview, then publish the results.'
        : 'You can now choose it when publishing the results of any event.', undefined, { type: 'success' });
      router.back();
    } catch (e) {
      console.error('Save design error:', e);
      appAlert('Could not save design', e.code === 'permission-denied'
        ? 'You are not allowed to save designs. Make sure the latest Firestore rules are published.'
        : (e instanceof TemplateError ? e.message : 'Please check your connection and try again.'), undefined, { type: 'error' });
    } finally {
      setBusy('');
    }
  };

  const remove = async () => {
    const ok = await appConfirm({
      title: 'Delete this design?',
      message: `"${design.name}" will be deleted for everyone in your organisation.`,
      confirmText: 'Delete',
      destructive: true,
    });
    if (!ok) return;
    try {
      await deleteTemplate(design);
      router.back();
    } catch (e) {
      if (!(e instanceof TemplateError)) console.error('Delete design error:', e);
      appAlert('Could not delete design', e instanceof TemplateError ? e.message : 'Please try again.', undefined, { type: 'error' });
    }
  };

  const header = <Stack.Screen options={{ ...HeaderOptions, title: viewId ? 'Certificate Design' : 'Upload Certificate', headerTitleAlign: 'center' }} />;

  if (loading) return <View style={styles.centered}>{header}<ActivityIndicator size="large" color={Brand.primary} /></View>;
  if (!canManageDesigns(user)) {
    return (
      <View style={styles.centered}>
        {header}
        <Ionicons name="lock-closed-outline" size={34} color={Brand.textSubtle} />
        <Text style={styles.emptyText}>Only Heads and Admins of an organisation can manage certificate designs.</Text>
      </View>
    );
  }
  if (!viewId && !canReadCertificates()) {
    return (
      <View style={styles.centered}>
        {header}
        <Ionicons name="phone-portrait-outline" size={34} color={Brand.textSubtle} />
        <Text style={styles.emptyTitle}>Open the installed HeckFest app</Text>
        <Text style={styles.emptyText}>Certificates are read on your phone by a component that is not part of Expo Go or the web version.</Text>
      </View>
    );
  }

  const cert = sampleCertificate(kind, { team: asTeam });
  const detected = design?.detected;
  const written = detected ? [
    ['Title', detected.title],
    ['Organisation', detected.organisation],
    ['Event', detected.eventName],
    ['Date', detected.date],
    ['Signatures', (detected.signatories || []).join(', ')],
  ].filter(([, v]) => v) : [];
  const printed = design ? FIELD_ORDER.filter((k) => design.fields[k]?.enabled) : [];

  return (
    <SafeAreaView style={styles.container} edges={['bottom', 'left', 'right']}>
      {header}
      <ScrollView contentContainerStyle={styles.scroll}>
        {!design ? (
          <>
            <TouchableOpacity style={styles.upload} onPress={upload} disabled={!!busy} activeOpacity={0.85}>
              {busy ? (
                <>
                  <ActivityIndicator color={Brand.primary} />
                  <Text style={styles.uploadHint}>{busy}</Text>
                </>
              ) : (
                <>
                  <View style={styles.uploadIcon}><Ionicons name="cloud-upload-outline" size={28} color={Brand.primary} /></View>
                  <Text style={styles.uploadTitle}>Upload your certificate</Text>
                  <Text style={styles.uploadHint}>PNG or JPG · at least 800px wide</Text>
                </>
              )}
            </TouchableOpacity>
            <View style={styles.panel}>
              <Text style={styles.panelTitle}>For the best result</Text>
              {[
                'Use a blank certificate: leave the name empty, or write [Your Name].',
                'For team events, leave a blank for the team too, e.g. “of team ______”.',
                'Keep your logo and signatures on it. They are printed exactly as they are.',
              ].map((t) => (
                <View key={t} style={styles.line}>
                  <Ionicons name="checkmark-circle" size={16} color={Brand.success} />
                  <Text style={styles.lineText}>{t}</Text>
                </View>
              ))}
            </View>
          </>
        ) : (
          <>
            <View style={styles.segment}>
              {KINDS.map((k) => (
                <TouchableOpacity key={k.key} style={[styles.segBtn, kind === k.key && styles.segBtnActive]} onPress={() => setKind(k.key)}>
                  <Text style={[styles.segText, kind === k.key && styles.segTextActive]}>{k.label}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <View style={styles.preview} onLayout={(e) => setPreviewW(e.nativeEvent.layout.width)}>
              {previewW > 0 && <CertificateTemplateView template={design} values={valuesForCertificate(cert, design.fields)} width={previewW} />}
            </View>
            <View style={styles.rowBetween}>
              <Text style={styles.hint}>Preview with sample details</Text>
              <View style={styles.row}>
                <Text style={styles.hint}>Team event</Text>
                <Switch value={asTeam} onValueChange={setAsTeam} trackColor={{ true: Brand.primary, false: Brand.borderStrong }} thumbColor={Brand.surface} />
              </View>
            </View>

            {(design.notes || []).map((n) => (
              <View key={n} style={styles.note}>
                <Ionicons name="alert-circle-outline" size={17} color={Brand.warning} />
                <Text style={styles.noteText}>{n}</Text>
              </View>
            ))}

            <View style={styles.panel}>
              <Text style={styles.panelTitle}>Filled in for each person</Text>
              <View style={styles.chips}>
                {printed.map((k) => (
                  <View key={k} style={styles.chip}>
                    <Ionicons name={FIELD_META[k].icon} size={14} color={Brand.primary} />
                    <Text style={styles.chipText}>{FIELD_META[k].label}</Text>
                  </View>
                ))}
              </View>
            </View>

            {written.length > 0 && (
              <View style={styles.panel}>
                <Text style={styles.panelTitle}>Already on your certificate</Text>
                {written.map(([k, v]) => (
                  <View key={k} style={styles.foundRow}>
                    <Text style={styles.foundKey}>{k}</Text>
                    <Text style={styles.foundValue}>{v}</Text>
                  </View>
                ))}
                <Text style={styles.small}>This text, your logo and the signatures stay exactly as they are.</Text>
              </View>
            )}

            {viewId && canEditTemplate(user, design) && (
              <TouchableOpacity style={styles.deleteBtn} onPress={remove}>
                <Ionicons name="trash-outline" size={16} color={Brand.error} />
                <Text style={styles.deleteText}>Delete design</Text>
              </TouchableOpacity>
            )}
          </>
        )}
      </ScrollView>

      {design && !viewId && (
        <View style={styles.footer}>
          <TouchableOpacity style={[styles.btn, styles.btnLight]} onPress={upload} disabled={!!busy} activeOpacity={0.85}>
            <Text style={[styles.btnText, { color: Brand.primary }]}>Upload another</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.btn, { flex: 1.3 }, !!busy && { opacity: 0.6 }]} onPress={save} disabled={!!busy} activeOpacity={0.85}>
            {busy ? <ActivityIndicator color={Brand.onPrimary} /> : <Text style={styles.btnText}>Looks good, save</Text>}
          </TouchableOpacity>
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Brand.canvas },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: Brand.canvas },
  emptyTitle: { fontSize: 17, fontWeight: '800', color: Brand.text, marginTop: 12 },
  emptyText: { fontSize: 15, color: Brand.textMuted, marginTop: 8, textAlign: 'center', lineHeight: 21 },
  scroll: { padding: 16, paddingBottom: 30 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 6 },
  upload: { alignItems: 'center', justifyContent: 'center', minHeight: 190, padding: 20, borderWidth: 2, borderStyle: 'dashed', borderColor: Brand.primaryBorder, borderRadius: Radius.md, backgroundColor: Brand.primarySoft },
  uploadIcon: { width: 58, height: 58, borderRadius: 29, backgroundColor: Brand.surface, alignItems: 'center', justifyContent: 'center' },
  uploadTitle: { fontSize: 16, fontWeight: '800', color: Brand.text, marginTop: 12 },
  uploadHint: { fontSize: 13, color: Brand.textSubtle, marginTop: 6, textAlign: 'center' },
  segment: { flexDirection: 'row', backgroundColor: Brand.surfaceAlt, borderRadius: Radius.pill, padding: 3, marginBottom: 12 },
  segBtn: { flex: 1, paddingVertical: 8, borderRadius: Radius.pill, alignItems: 'center' },
  segBtnActive: { backgroundColor: Brand.surface, ...Shadow.sm },
  segText: { fontSize: 13, fontWeight: '700', color: Brand.textSubtle },
  segTextActive: { color: Brand.primary },
  preview: { borderRadius: Radius.md, overflow: 'hidden', backgroundColor: Brand.surface, borderWidth: 1, borderColor: Brand.border },
  hint: { fontSize: 12.5, color: Brand.textSubtle },
  note: { flexDirection: 'row', gap: 8, marginTop: 10, padding: 12, borderRadius: Radius.md, backgroundColor: Brand.warningSoft },
  noteText: { flex: 1, fontSize: 13, color: Brand.text, lineHeight: 19 },
  panel: { marginTop: 14, backgroundColor: Brand.surface, borderRadius: Radius.lg, padding: 14, borderWidth: 1, borderColor: Brand.border, ...Shadow.sm },
  panelTitle: { fontSize: 15, fontWeight: '800', color: Brand.text, marginBottom: 8 },
  line: { flexDirection: 'row', gap: 8, marginTop: 6 },
  lineText: { flex: 1, fontSize: 13.5, color: Brand.textMuted, lineHeight: 19 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 11, paddingVertical: 7, borderRadius: Radius.pill, backgroundColor: Brand.primarySoft },
  chipText: { fontSize: 13, fontWeight: '700', color: Brand.primary },
  foundRow: { flexDirection: 'row', paddingVertical: 5 },
  foundKey: { width: 96, fontSize: 13, color: Brand.textSubtle },
  foundValue: { flex: 1, fontSize: 13.5, fontWeight: '600', color: Brand.text },
  small: { fontSize: 12, color: Brand.textSubtle, marginTop: 8 },
  deleteBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginTop: 20, paddingVertical: 12, borderRadius: Radius.md, backgroundColor: Brand.errorBg },
  deleteText: { color: Brand.error, fontWeight: '700', marginLeft: 6 },
  footer: { flexDirection: 'row', gap: 10, padding: 16, paddingTop: 12, backgroundColor: Brand.surface, borderTopWidth: 1, borderTopColor: Brand.border },
  btn: { flex: 1, minHeight: 50, alignItems: 'center', justifyContent: 'center', backgroundColor: Brand.primary, borderRadius: Radius.md },
  btnLight: { backgroundColor: Brand.primarySoft },
  btnText: { color: Brand.onPrimary, fontWeight: '800', fontSize: 15 },
});
