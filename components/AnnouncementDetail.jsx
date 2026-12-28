// Bottom sheet showing one announcement in full. Opened from a thin AnnouncementRow;
// opening it marks the announcement as read (done by the caller).
// A team invitation shows Decline / Accept buttons instead (onDecline / onAccept).
import { Ionicons } from '@expo/vector-icons';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Brand, Radius } from '../constants/brand';
import { formatDateTime } from '../constants/rewards';
import { audienceIcon, audienceLabel } from '../lib/announcements';
import { KIND, kindOf } from './AnnouncementCard';

export default function AnnouncementDetail({ item, onClose, onOpenTarget, onDelete, onAccept, onDecline, busy = false }) {
  if (!item) return null;
  const kind = kindOf(item);
  const look = KIND[kind] || KIND.normal;
  const posted = !item.auto && item.type !== 'results';
  const invite = kind === 'invite';
  const target = item.link === '/admin' ? 'Review in Admin Panel'
    : item.link === '/eventRequests' ? 'Review request'
      : item.openCertificates ? 'View my certificates' : item.eventId ? 'Open event' : null;

  return (
    <Modal transparent visible animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} />
      <View style={styles.sheet}>
        <View style={styles.handle} />
        <View style={styles.head}>
          <View style={[styles.icon, { backgroundColor: look.bg }]}>
            <Ionicons name={look.icon} size={20} color={look.color} />
          </View>
          <View style={{ flex: 1 }}>
            {look.tag ? <Text style={[styles.tag, { color: look.tagColor }]}>{look.tag}</Text> : null}
            <Text style={styles.meta} numberOfLines={1}>
              {item.auto ? (item.kind === 'results' ? 'Your result' : invite ? 'Team invitation' : kind === 'approval' ? 'Waiting for your approval' : kind === 'request' ? 'From your department' : 'Reminder') : posted ? (item.authorName || 'Staff') : 'Results'}
              {item.createdAt ? ` · ${formatDateTime(item.createdAt)}` : ''}
            </Text>
          </View>
          <TouchableOpacity onPress={onClose} hitSlop={10} accessibilityLabel="Close">
            <Ionicons name="close" size={22} color={Brand.textSubtle} />
          </TouchableOpacity>
        </View>

        <ScrollView style={{ maxHeight: 360 }} showsVerticalScrollIndicator={false}>
          <Text style={styles.title}>{item.title}</Text>
          {!!item.message && <Text style={styles.message}>{item.message}</Text>}
          {posted && item.scope !== 'public' && (
            <View style={styles.scope}>
              <Ionicons name={audienceIcon(item)} size={12} color={Brand.textSubtle} />
              <Text style={styles.scopeText}>Sent to {audienceLabel(item)}</Text>
            </View>
          )}
        </ScrollView>

        <View style={styles.readRow}>
          <Ionicons name="checkmark-done" size={14} color={Brand.success} />
          <Text style={styles.readText}>Marked as read</Text>
        </View>

        {invite && onAccept ? (
          <View style={styles.actions}>
            <TouchableOpacity style={[styles.btn, styles.btnGhost]} onPress={onDecline} disabled={busy}>
              <Text style={[styles.btnText, { color: Brand.textMuted }]}>Decline</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.btn, styles.btnPrimary]} onPress={onAccept} disabled={busy}>
              {busy ? <ActivityIndicator color={Brand.onPrimary} /> : (
                <>
                  <Ionicons name="checkmark" size={17} color={Brand.onPrimary} />
                  <Text style={[styles.btnText, { color: Brand.onPrimary }]}>Accept</Text>
                </>
              )}
            </TouchableOpacity>
          </View>
        ) : (
        <View style={styles.actions}>
          {onDelete && (
            <TouchableOpacity style={[styles.btn, styles.btnDanger]} onPress={onDelete}>
              <Ionicons name="trash-outline" size={16} color={Brand.error} />
              <Text style={[styles.btnText, { color: Brand.error }]}>Delete</Text>
            </TouchableOpacity>
          )}
          {target ? (
            <TouchableOpacity style={[styles.btn, styles.btnPrimary]} onPress={onOpenTarget}>
              <Text style={[styles.btnText, { color: Brand.onPrimary }]}>{target}</Text>
              <Ionicons name="arrow-forward" size={16} color={Brand.onPrimary} />
            </TouchableOpacity>
          ) : (
            <TouchableOpacity style={[styles.btn, styles.btnPrimary]} onPress={onClose}>
              <Text style={[styles.btnText, { color: Brand.onPrimary }]}>Done</Text>
            </TouchableOpacity>
          )}
        </View>
        )}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: Brand.overlay },
  sheet: { backgroundColor: Brand.surface, borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: 20, paddingTop: 10, paddingBottom: 28 },
  handle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: Brand.borderStrong, marginBottom: 14 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 14 },
  icon: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  tag: { fontSize: 10.5, fontWeight: '800', letterSpacing: 1 },
  meta: { fontSize: 12.5, color: Brand.textSubtle, marginTop: 1 },
  title: { fontSize: 19, fontWeight: '800', color: Brand.text, letterSpacing: -0.3, lineHeight: 25 },
  message: { fontSize: 15, color: Brand.textMuted, marginTop: 10, lineHeight: 22 },
  scope: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 4, marginTop: 14, paddingHorizontal: 9, paddingVertical: 4, borderRadius: Radius.pill, backgroundColor: Brand.surfaceAlt },
  scopeText: { fontSize: 12, fontWeight: '600', color: Brand.textSubtle },
  readRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 16 },
  readText: { fontSize: 12, fontWeight: '600', color: Brand.success },
  actions: { flexDirection: 'row', gap: 10, marginTop: 14 },
  btn: { flex: 1, height: 48, borderRadius: Radius.md, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  btnPrimary: { backgroundColor: Brand.primary },
  btnGhost: { backgroundColor: Brand.surfaceAlt, borderWidth: 1, borderColor: Brand.border },
  btnDanger: { backgroundColor: Brand.errorBg, flex: 0, paddingHorizontal: 18 },
  btnText: { fontSize: 15, fontWeight: '800' },
});
