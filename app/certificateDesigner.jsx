// app/certificateDesigner.jsx — create / edit a certificate design.
// 1. Upload a PNG or JPG (nothing else is accepted).
// 2. Choose a field (Name, Position, Date, Event name) and tap or drag on the design to place it.
// 3. Adjust size, colour, alignment and style, preview as a winner or a participant, save.
// Params: id (edit an existing design), pickFor ('single' | 'winner' | 'participation')
//         when opened from Publish Results, the new design is selected there after saving.
import { Ionicons } from '@expo/vector-icons';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator, PanResponder, ScrollView, StyleSheet, Switch, Text, TextInput, TouchableOpacity, View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import CertificateTemplateView from '../components/CertificateTemplateView';
import { Brand, HeaderOptions, Radius, Shadow } from '../constants/brand';
import { useAuth } from '../context/Authcontext';
import {
  FIELD_META, FIELD_ORDER, TEXT_COLORS, TemplateError, canEditTemplate, canManageDesigns, defaultFields,
  deleteTemplate, loadTemplate, normalizeFields, pickTemplateImage, sampleValues, saveTemplate, setPendingPick,
} from '../lib/certificateTemplates';
import { appAlert, appConfirm } from '../lib/dialog';

const clamp = (v, min, max) => Math.min(max, Math.max(min, v));

export default function CertificateDesignerScreen() {
  const { id, pickFor } = useLocalSearchParams();
  const editId = typeof id === 'string' && id ? id : null;
  const { user } = useAuth();
  const router = useRouter();

  const [name, setName] = useState('');
  const [preview, setPreview] = useState(null);   // { uri, width, height } shown on screen
  const [newImage, setNewImage] = useState(null); // freshly picked image to upload
  const [fields, setFields] = useState(defaultFields);
  const [selected, setSelected] = useState('name');
  const [asWinner, setAsWinner] = useState(true);
  const [existing, setExisting] = useState(null);
  const [loading, setLoading] = useState(!!editId);
  const [picking, setPicking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [canvasW, setCanvasW] = useState(0);
  const [dragging, setDragging] = useState(false);

  const canvasH = preview && canvasW ? (canvasW * preview.height) / preview.width : 0;

  // Tap or drag on the design moves the selected field there. Recreated when the
  // selected field or canvas size changes (never during a drag).
  const pan = useMemo(() => {
    const start = { x: 0, y: 0 }; // where the current drag began
    const place = (x, y) => {
      if (!canvasW || !canvasH) return;
      setFields((prev) => ({ ...prev, [selected]: { ...prev[selected], enabled: true, x: clamp(x / canvasW, 0, 1), y: clamp(y / canvasH, 0, 1) } }));
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => {
        const { locationX, locationY } = e.nativeEvent;
        start.x = locationX;
        start.y = locationY;
        setDragging(true);
        place(locationX, locationY);
      },
      onPanResponderMove: (_e, g) => place(start.x + g.dx, start.y + g.dy),
      onPanResponderRelease: () => setDragging(false),
      onPanResponderTerminate: () => setDragging(false),
    });
  }, [selected, canvasW, canvasH]);

  useEffect(() => {
    if (!editId) return;
    let alive = true;
    loadTemplate(editId)
      .then((t) => {
        if (!alive) return;
        setExisting(t);
        setName(t.name || '');
        setFields(normalizeFields(t.fields));
        setPreview({ uri: t.uri, width: t.width, height: t.height });
      })
      .catch((e) => appAlert('Could not open design', e.message, [{ text: 'Go back', onPress: () => router.back() }], { type: 'error', cancelable: false }))
      .finally(() => alive && setLoading(false));
    return () => { alive = false; };
  }, [editId, router]);

  const allowed = canManageDesigns(user) && (!editId || !existing || canEditTemplate(user, existing));

  const choose = async () => {
    setPicking(true);
    try {
      const img = await pickTemplateImage();
      if (!img) return;
      setNewImage(img);
      setPreview({ uri: img.uri, width: img.width, height: img.height });
    } catch (e) {
      if (e instanceof TemplateError) appAlert('Image not accepted', e.message, undefined, { type: 'warning' });
      else { console.error('Pick design error:', e); appAlert('Could not open the image', 'Please try another PNG or JPG file.'); }
    } finally {
      setPicking(false);
    }
  };

  const update = (patch) => setFields((prev) => ({ ...prev, [selected]: { ...prev[selected], ...patch } }));

  const save = async () => {
    const n = name.trim();
    if (n.length < 2) return appAlert('Name your design', 'Give the design a name (at least 2 characters), e.g. "Annual Fest – Winners".', undefined, { type: 'warning' });
    if (!preview) return appAlert('Upload a design', 'Choose a PNG or JPG image of your certificate first.', undefined, { type: 'warning' });
    setSaving(true);
    try {
      const savedId = await saveTemplate({ id: editId, name: n, fields, image: newImage, user, existing });
      if (pickFor) setPendingPick({ slot: String(pickFor), id: savedId });
      appAlert(editId ? 'Design updated' : 'Design saved', pickFor
        ? 'Your design has been saved and selected for this event.'
        : 'You can now use this design when publishing results for any event.', undefined, { type: 'success' });
      router.back();
    } catch (e) {
      console.error('Save design error:', e);
      appAlert('Could not save design', e.code === 'permission-denied'
        ? 'You are not allowed to save this design. Make sure the latest Firestore rules are published.'
        : (e instanceof TemplateError ? e.message : 'Please check your connection and try again.'), undefined, { type: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    const ok = await appConfirm({
      title: 'Delete this design?',
      message: `"${existing?.name}" will be deleted for everyone in your organisation. Certificates already issued with it will show the default HeckFest design.`,
      confirmText: 'Delete',
      destructive: true,
    });
    if (!ok) return;
    try {
      await deleteTemplate(existing);
      router.back();
    } catch (e) {
      console.error('Delete design error:', e);
      appAlert('Could not delete design', 'Please try again.', undefined, { type: 'error' });
    }
  };

  const header = <Stack.Screen options={{ ...HeaderOptions, title: editId ? 'Edit Design' : 'New Certificate Design', headerTitleAlign: 'center' }} />;

  if (loading) return <View style={styles.centered}>{header}<ActivityIndicator size="large" color={Brand.primary} /></View>;
  if (!allowed) {
    return (
      <View style={styles.centered}>
        {header}
        <Ionicons name="lock-closed-outline" size={34} color={Brand.textSubtle} />
        <Text style={styles.emptyText}>Only the person who uploaded this design or an admin can edit it.</Text>
      </View>
    );
  }

  const f = fields[selected];
  const template = preview ? { ...preview, fields } : null;

  return (
    <SafeAreaView style={styles.container} edges={['bottom', 'left', 'right']}>
      {header}
      <ScrollView contentContainerStyle={styles.scroll} scrollEnabled={!dragging} keyboardShouldPersistTaps="handled">
        <Text style={styles.label}>Design name</Text>
        <TextInput
          style={styles.input}
          value={name}
          onChangeText={setName}
          placeholder="e.g. CodeStorm 2026 – Winners"
          placeholderTextColor={Brand.placeholder}
          selectionColor={Brand.primary}
          maxLength={60}
        />

        {/* Canvas */}
        <View style={styles.rowBetween}>
          <Text style={styles.label}>Certificate image</Text>
          {preview && (
            <TouchableOpacity onPress={choose} disabled={picking} style={styles.linkBtn}>
              <Ionicons name="swap-horizontal" size={15} color={Brand.primary} />
              <Text style={styles.linkText}>Replace image</Text>
            </TouchableOpacity>
          )}
        </View>
        <View style={styles.canvasWrap} onLayout={(e) => setCanvasW(e.nativeEvent.layout.width)}>
          {!preview ? (
            <TouchableOpacity style={styles.upload} onPress={choose} disabled={picking} activeOpacity={0.85}>
              {picking ? <ActivityIndicator color={Brand.primary} /> : (
                <>
                  <View style={styles.uploadIcon}><Ionicons name="cloud-upload-outline" size={28} color={Brand.primary} /></View>
                  <Text style={styles.uploadTitle}>Upload certificate design</Text>
                  <Text style={styles.uploadHint}>PNG or JPG only · at least 800px wide · leave empty space where the name, position and date go</Text>
                </>
              )}
            </TouchableOpacity>
          ) : canvasW > 0 ? (
            <View {...pan.panHandlers} style={{ width: canvasW, height: canvasH }}>
              <CertificateTemplateView template={template} values={sampleValues(fields, asWinner)} width={canvasW} selected={selected} highlight />
              {f?.enabled && (
                <View pointerEvents="none" style={[styles.crosshair, { left: f.x * canvasW - 7, top: f.y * canvasH - 7 }]} />
              )}
            </View>
          ) : null}
        </View>
        {preview && (
          <Text style={styles.hint}>
            <Ionicons name="hand-left-outline" size={13} color={Brand.textSubtle} /> Select a field below, then tap or drag on the design to place it.
          </Text>
        )}

        {preview && (
          <>
            {/* Preview as */}
            <View style={styles.segment}>
              {[{ k: true, label: '🥇 Preview as winner' }, { k: false, label: '🎖️ Preview as participant' }].map((o) => (
                <TouchableOpacity key={String(o.k)} style={[styles.segBtn, asWinner === o.k && styles.segBtnActive]} onPress={() => setAsWinner(o.k)}>
                  <Text style={[styles.segText, asWinner === o.k && styles.segTextActive]}>{o.label}</Text>
                </TouchableOpacity>
              ))}
            </View>

            {/* Fields */}
            <Text style={styles.label}>Fields</Text>
            <View style={styles.chips}>
              {FIELD_ORDER.map((key) => {
                const active = selected === key;
                const on = fields[key].enabled;
                return (
                  <TouchableOpacity key={key} style={[styles.chip, active && styles.chipActive, !on && styles.chipOff]} onPress={() => setSelected(key)}>
                    <Ionicons name={FIELD_META[key].icon} size={14} color={active ? Brand.onPrimary : on ? Brand.primary : Brand.placeholder} />
                    <Text style={[styles.chipText, active && { color: Brand.onPrimary }, !on && !active && { color: Brand.placeholder }]}>{FIELD_META[key].label}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {/* Settings for the selected field */}
            <View style={styles.panel}>
              <View style={styles.rowBetween}>
                <Text style={styles.panelTitle}>{FIELD_META[selected].label}</Text>
                {FIELD_META[selected].required ? (
                  <Text style={styles.required}>Always shown</Text>
                ) : (
                  <View style={styles.row}>
                    <Text style={styles.switchLabel}>{f.enabled ? 'Shown' : 'Hidden'}</Text>
                    <Switch value={f.enabled} onValueChange={(v) => update({ enabled: v })} trackColor={{ true: Brand.primary, false: Brand.borderStrong }} thumbColor={Brand.surface} />
                  </View>
                )}
              </View>

              {f.enabled && (
                <>
                  {selected === 'position' && (
                    <>
                      <Text style={styles.subLabel}>Winners show “1st Place”, “2nd Place” or “3rd Place”. Text for other participants:</Text>
                      <TextInput
                        style={styles.input}
                        value={f.participantText}
                        onChangeText={(t) => update({ participantText: t })}
                        placeholder="Participation (leave empty to show nothing)"
                        placeholderTextColor={Brand.placeholder}
                        maxLength={40}
                      />
                    </>
                  )}

                  <Text style={styles.subLabel}>Text size</Text>
                  <View style={styles.row}>
                    <TouchableOpacity style={styles.stepBtn} onPress={() => update({ size: clamp(f.size - 0.002, 0.008, 0.15) })}><Ionicons name="remove" size={18} color={Brand.primary} /></TouchableOpacity>
                    <Text style={styles.stepValue}>{Math.round(f.size * 1000)}</Text>
                    <TouchableOpacity style={styles.stepBtn} onPress={() => update({ size: clamp(f.size + 0.002, 0.008, 0.15) })}><Ionicons name="add" size={18} color={Brand.primary} /></TouchableOpacity>
                    <Text style={[styles.subLabel, { marginTop: 0, marginLeft: 16 }]}>Max width</Text>
                    <TouchableOpacity style={styles.stepBtn} onPress={() => update({ maxW: clamp((f.maxW || 0.7) - 0.05, 0.15, 1) })}><Ionicons name="remove" size={18} color={Brand.primary} /></TouchableOpacity>
                    <Text style={styles.stepValue}>{Math.round((f.maxW || 0.7) * 100)}%</Text>
                    <TouchableOpacity style={styles.stepBtn} onPress={() => update({ maxW: clamp((f.maxW || 0.7) + 0.05, 0.15, 1) })}><Ionicons name="add" size={18} color={Brand.primary} /></TouchableOpacity>
                  </View>

                  <Text style={styles.subLabel}>Colour</Text>
                  <View style={styles.row}>
                    {TEXT_COLORS.map((c) => (
                      <TouchableOpacity key={c} onPress={() => update({ color: c })} style={[styles.swatch, { backgroundColor: c }, f.color === c && styles.swatchActive]} accessibilityLabel={`Colour ${c}`}>
                        {f.color === c && <Ionicons name="checkmark" size={14} color={c === '#FFFFFF' ? Brand.text : '#fff'} />}
                      </TouchableOpacity>
                    ))}
                  </View>

                  <Text style={styles.subLabel}>Alignment & style</Text>
                  <View style={styles.row}>
                    {[['left', 'reorder-three-outline'], ['center', 'menu-outline'], ['right', 'reorder-three-outline']].map(([a, icon]) => (
                      <TouchableOpacity key={a} style={[styles.toggle, f.align === a && styles.toggleActive]} onPress={() => update({ align: a })}>
                        <Ionicons name={icon} size={16} color={f.align === a ? Brand.onPrimary : Brand.text} style={a === 'right' ? { transform: [{ scaleX: -1 }] } : null} />
                        <Text style={[styles.toggleText, f.align === a && { color: Brand.onPrimary }]}>{a[0].toUpperCase() + a.slice(1)}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                  <View style={[styles.row, { marginTop: 8 }]}>
                    <TouchableOpacity style={[styles.toggle, f.bold && styles.toggleActive]} onPress={() => update({ bold: !f.bold })}>
                      <Text style={[styles.toggleText, { fontWeight: '900' }, f.bold && { color: Brand.onPrimary }]}>B  Bold</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={[styles.toggle, f.italic && styles.toggleActive]} onPress={() => update({ italic: !f.italic })}>
                      <Text style={[styles.toggleText, { fontStyle: 'italic' }, f.italic && { color: Brand.onPrimary }]}>I  Italic</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={[styles.toggle, styles.toggleWide]} onPress={() => update({ font: f.font === 'serif' ? 'sans' : 'serif' })}>
                      <Text style={[styles.toggleText, { fontFamily: f.font === 'serif' ? 'serif' : undefined }]}>Font: {f.font === 'serif' ? 'Serif' : 'Sans'}</Text>
                    </TouchableOpacity>
                  </View>
                </>
              )}
            </View>
          </>
        )}

        {editId && existing && (
          <TouchableOpacity style={styles.deleteBtn} onPress={remove}>
            <Ionicons name="trash-outline" size={16} color={Brand.error} />
            <Text style={styles.deleteText}>Delete design</Text>
          </TouchableOpacity>
        )}
      </ScrollView>

      <View style={styles.footer}>
        <TouchableOpacity style={[styles.saveBtn, (saving || !preview) && { opacity: 0.6 }]} onPress={save} disabled={saving || !preview} activeOpacity={0.85}>
          {saving ? <ActivityIndicator color={Brand.onPrimary} /> : (
            <>
              <Ionicons name="checkmark-circle" size={18} color={Brand.onPrimary} />
              <Text style={styles.saveText}>{editId ? 'Save changes' : 'Save design'}</Text>
            </>
          )}
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Brand.canvas },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: Brand.canvas },
  emptyText: { fontSize: 15, color: Brand.textMuted, marginTop: 12, textAlign: 'center' },
  scroll: { padding: 16, paddingBottom: 30 },
  label: { fontSize: 13, fontWeight: '800', color: Brand.text, marginTop: 14, marginBottom: 8 },
  subLabel: { fontSize: 12.5, fontWeight: '600', color: Brand.textSubtle, marginTop: 14, marginBottom: 8 },
  input: { backgroundColor: Brand.surface, borderWidth: 1.5, borderColor: Brand.inputBorder, borderRadius: Radius.md, paddingHorizontal: 14, paddingVertical: 12, fontSize: 15, color: Brand.text },
  row: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  linkBtn: { flexDirection: 'row', alignItems: 'center', marginTop: 6 },
  linkText: { color: Brand.primary, fontWeight: '700', fontSize: 13, marginLeft: 4 },
  canvasWrap: { borderRadius: Radius.md, overflow: 'hidden', backgroundColor: Brand.surface, borderWidth: 1, borderColor: Brand.border, ...Shadow.sm },
  upload: { alignItems: 'center', justifyContent: 'center', paddingVertical: 34, paddingHorizontal: 20, borderWidth: 2, borderStyle: 'dashed', borderColor: Brand.primaryBorder, borderRadius: Radius.md, backgroundColor: Brand.primarySoft },
  uploadIcon: { width: 58, height: 58, borderRadius: 29, backgroundColor: Brand.surface, alignItems: 'center', justifyContent: 'center' },
  uploadTitle: { fontSize: 16, fontWeight: '800', color: Brand.text, marginTop: 12 },
  uploadHint: { fontSize: 12.5, color: Brand.textSubtle, marginTop: 6, textAlign: 'center', lineHeight: 18 },
  crosshair: { position: 'absolute', width: 14, height: 14, borderRadius: 7, borderWidth: 2, borderColor: '#fff', backgroundColor: Brand.primary },
  hint: { fontSize: 12.5, color: Brand.textSubtle, marginTop: 8, textAlign: 'center' },
  segment: { flexDirection: 'row', backgroundColor: Brand.surfaceAlt, borderRadius: Radius.pill, padding: 3, marginTop: 14 },
  segBtn: { flex: 1, paddingVertical: 8, borderRadius: Radius.pill, alignItems: 'center' },
  segBtnActive: { backgroundColor: Brand.surface, ...Shadow.sm },
  segText: { fontSize: 12.5, fontWeight: '700', color: Brand.textSubtle },
  segTextActive: { color: Brand.primary },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 8, borderRadius: Radius.pill, borderWidth: 1.5, borderColor: Brand.primaryBorder, backgroundColor: Brand.primarySoft, gap: 5 },
  chipActive: { backgroundColor: Brand.primary, borderColor: Brand.primary },
  chipOff: { backgroundColor: Brand.surface, borderColor: Brand.border },
  chipText: { fontSize: 13, fontWeight: '700', color: Brand.primary },
  panel: { marginTop: 12, backgroundColor: Brand.surface, borderRadius: Radius.lg, padding: 14, borderWidth: 1, borderColor: Brand.border, ...Shadow.sm },
  panelTitle: { fontSize: 16, fontWeight: '800', color: Brand.text },
  required: { fontSize: 12, fontWeight: '700', color: Brand.textSubtle },
  switchLabel: { fontSize: 12.5, fontWeight: '600', color: Brand.textSubtle },
  stepBtn: { width: 34, height: 34, borderRadius: 17, backgroundColor: Brand.primarySoft, alignItems: 'center', justifyContent: 'center' },
  stepValue: { minWidth: 34, textAlign: 'center', fontWeight: '800', color: Brand.text },
  swatch: { width: 30, height: 30, borderRadius: 15, borderWidth: 1, borderColor: Brand.borderStrong, alignItems: 'center', justifyContent: 'center' },
  swatchActive: { borderWidth: 2.5, borderColor: Brand.primary },
  toggle: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 12, paddingVertical: 8, borderRadius: Radius.md, backgroundColor: Brand.surfaceAlt },
  toggleWide: { paddingHorizontal: 14 },
  toggleActive: { backgroundColor: Brand.primary },
  toggleText: { fontSize: 13, fontWeight: '700', color: Brand.text },
  deleteBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginTop: 20, paddingVertical: 12, borderRadius: Radius.md, backgroundColor: Brand.errorBg },
  deleteText: { color: Brand.error, fontWeight: '700', marginLeft: 6 },
  footer: { padding: 16, paddingTop: 12, backgroundColor: Brand.surface, borderTopWidth: 1, borderTopColor: Brand.border },
  saveBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', backgroundColor: Brand.primary, paddingVertical: 15, borderRadius: Radius.md, gap: 8 },
  saveText: { color: Brand.onPrimary, fontWeight: '800', fontSize: 16 },
});
