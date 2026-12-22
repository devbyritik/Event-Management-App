// Raise an event's participant limit before it starts (organiser, the approver of its
// organisation or a System Admin). The limit can only go up. See lib/capacity.js.
import { useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Brand, Radius } from '../constants/brand';
import { hasCount, raiseLimit } from '../lib/capacity';
import { appAlert } from '../lib/dialog';

export default function RaiseLimitSheet({ event, onClose }) {
  const [value, setValue] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const save = async () => {
    const limit = Number(value);
    if (!Number.isSafeInteger(limit) || limit <= event.maxParticipants) {
      setError(`Enter a whole number greater than ${event.maxParticipants}`);
      return;
    }
    setSaving(true);
    try {
      await raiseLimit(event.id, limit);
      onClose();
      appAlert('Limit increased', `"${event.title}" now has room for ${limit} participants.`, undefined, { type: 'success' });
    } catch (e) {
      setError(e.problem?.message || (e.code === 'permission-denied'
        ? 'You are not allowed to change this limit, or the event has already started.'
        : 'Could not save the new limit. Please check your connection and try again.'));
      setSaving(false);
    }
  };

  return (
    <Modal transparent animationType="slide" visible onRequestClose={() => !saving && onClose()}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Pressable style={styles.backdrop} onPress={() => !saving && onClose()} />
        <View style={styles.sheet}>
          <View style={styles.handle} />
          <Text style={styles.title}>Increase participant limit</Text>
          <Text style={styles.sub}>
            {`"${event.title}" allows ${event.maxParticipants} participants${hasCount(event) ? ` and ${event.registeredCount} ${event.registeredCount === 1 ? 'is' : 'are'} registered` : ''}. You can raise the limit until the event starts, but not lower it.`}
          </Text>
          <Text style={styles.label}>New limit</Text>
          <TextInput
            style={[styles.input, error && { borderColor: Brand.error }]}
            value={value}
            onChangeText={(t) => { setValue(t.replace(/[^0-9]/g, '')); setError(''); }}
            placeholder={`More than ${event.maxParticipants}`}
            placeholderTextColor={Brand.placeholder}
            keyboardType="number-pad"
            maxLength={7}
            editable={!saving}
            autoFocus
          />
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <View style={styles.actions}>
            <TouchableOpacity style={[styles.btn, { backgroundColor: Brand.surfaceAlt }]} onPress={onClose} disabled={saving}>
              <Text style={[styles.btnText, { color: Brand.textMuted }]}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.btn, { backgroundColor: Brand.primary }]} onPress={save} disabled={saving}>
              {saving ? <ActivityIndicator color={Brand.onPrimary} /> : <Text style={[styles.btnText, { color: Brand.onPrimary }]}>Save limit</Text>}
            </TouchableOpacity>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: Brand.overlay },
  sheet: { backgroundColor: Brand.surface, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, paddingTop: 10, paddingBottom: 30 },
  handle: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: Brand.borderStrong, marginBottom: 14 },
  title: { fontSize: 20, fontWeight: '800', color: Brand.text },
  sub: { fontSize: 13.5, color: Brand.textSubtle, marginTop: 4, marginBottom: 16, lineHeight: 19 },
  label: { fontSize: 13, fontWeight: '700', color: Brand.text, marginBottom: 8 },
  input: { borderWidth: 1.5, borderColor: Brand.inputBorder, borderRadius: Radius.md, paddingHorizontal: 14, paddingVertical: 12, fontSize: 16, color: Brand.text },
  error: { color: Brand.error, fontSize: 12.5, marginTop: 6 },
  actions: { flexDirection: 'row', gap: 10, marginTop: 18 },
  btn: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 13, borderRadius: Radius.md },
  btnText: { fontSize: 15, fontWeight: '700' },
});
