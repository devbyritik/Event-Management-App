// Long-press menu (chat list: Pin / Mute / Mark as unread / Delete; a message: Reply / Copy /
// Edit / Delete). A centred card over a dimmed screen with a title and one row per action.
//   <ActionMenu visible title subtitle preview actions={[{ key, label, icon, destructive, onPress }]} onClose />
// Tapping outside or the phone's back button closes it; choosing an action closes it first.
import { Ionicons } from '@expo/vector-icons';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Brand } from '../constants/brand';

export default function ActionMenu({ visible, title, subtitle, preview, actions = [], onClose }) {
  const choose = (a) => {
    onClose?.();
    // Let the menu close before an alert / keyboard opens.
    setTimeout(() => a.onPress?.(), 120);
  };
  return (
    <Modal visible={!!visible} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close menu">
        <Pressable style={styles.card} onPress={() => {}}>
          {title ? (
            <View style={styles.head}>
              <Text style={styles.title} numberOfLines={1}>{title}</Text>
              {subtitle ? <Text style={styles.subtitle} numberOfLines={1}>{subtitle}</Text> : null}
              {preview ? <Text style={styles.preview} numberOfLines={3}>{preview}</Text> : null}
            </View>
          ) : null}
          {actions.filter(Boolean).map((a) => (
            <Pressable
              key={a.key || a.label}
              onPress={() => choose(a)}
              style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
              accessibilityRole="button"
              accessibilityLabel={a.label}
            >
              <Ionicons name={a.icon} size={23} color={a.destructive ? Brand.error : Brand.text} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.label, a.destructive && { color: Brand.error }]}>{a.label}</Text>
                {a.hint ? <Text style={styles.hint}>{a.hint}</Text> : null}
              </View>
            </Pressable>
          ))}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: Brand.overlay, alignItems: 'center', justifyContent: 'center', padding: 28 },
  card: {
    width: '100%', maxWidth: 360, backgroundColor: Brand.surface, borderRadius: 22, paddingVertical: 8,
    shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 20, shadowOffset: { width: 0, height: 8 }, elevation: 12,
  },
  head: { paddingHorizontal: 22, paddingTop: 12, paddingBottom: 10, borderBottomWidth: 1, borderBottomColor: Brand.border, marginBottom: 4 },
  title: { fontSize: 15, fontWeight: '800', color: Brand.text },
  subtitle: { fontSize: 12.5, color: Brand.textSubtle, marginTop: 2 },
  preview: { fontSize: 13.5, color: Brand.textMuted, marginTop: 6, lineHeight: 19 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 18, paddingHorizontal: 22, paddingVertical: 14 },
  rowPressed: { backgroundColor: Brand.surfaceAlt },
  label: { fontSize: 16, fontWeight: '600', color: Brand.text },
  hint: { fontSize: 12, color: Brand.textSubtle, marginTop: 1 },
});
