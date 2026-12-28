// One announcement row/card. `compact` = dashboard preview (message clipped).
import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Brand, Radius } from '../constants/brand';
import { audienceIcon, audienceLabel, timeAgo } from '../lib/announcements';

// Look of each kind of item. Automatic items have `auto: true` and a `kind`;
// the posted "Results are out" announcement has type 'results'.
export const KIND = {
  starting: { icon: 'alarm', color: Brand.accentText, bg: Brand.accentSoft, tag: 'STARTING SOON', tagColor: Brand.accentText },
  live: { icon: 'radio', color: Brand.success, bg: Brand.successSoft, tag: 'LIVE', tagColor: Brand.success },
  invite: { icon: 'people', color: Brand.primary, bg: Brand.primarySoft, tag: 'TEAM INVITE', tagColor: Brand.primary },
  approval: { icon: 'shield-checkmark', color: Brand.warning, bg: Brand.warningSoft, tag: 'APPROVAL', tagColor: Brand.warning },
  request: { icon: 'file-tray-full', color: Brand.info, bg: Brand.infoSoft, tag: 'REQUEST', tagColor: Brand.info },
  results: { icon: 'trophy', color: '#B7791F', bg: '#FEF3C7', tag: 'RESULTS', tagColor: '#B7791F' },
  important: { icon: 'alert-circle', color: Brand.error, bg: Brand.errorSoft, tag: 'IMPORTANT', tagColor: Brand.error },
  normal: { icon: 'megaphone', color: Brand.primary, bg: Brand.primarySoft, tag: null },
};

// Automatic items that show when they happened (the rest are time-based reminders).
export const isTimed = (item) => ['results', 'invite', 'approval', 'request'].includes(item.kind);

export const kindOf = (item) => {
  if (item.auto) return item.kind;
  if (item.type === 'results') return 'results';
  return item.priority === 'important' ? 'important' : 'normal';
};

// "STARTING SOON" → "Starting soon" for the soft pill on the card.
const sentence = (t) => t.charAt(0) + t.slice(1).toLowerCase();

export default function AnnouncementCard({ item, now, compact = false, unread = false, onPress, onDelete }) {
  const kind = kindOf(item);
  const look = KIND[kind] || KIND.normal;
  const important = kind === 'important';
  const Wrapper = onPress ? TouchableOpacity : View;
  return (
    <Wrapper
      style={[styles.card, important && styles.cardImportant, kind === 'live' && styles.cardLive, unread && styles.cardUnread]}
      activeOpacity={0.85}
      {...(onPress ? { onPress } : {})}
    >
      <View style={[styles.icon, { backgroundColor: look.bg }]}>
        <Ionicons name={look.icon} size={18} color={look.color} />
      </View>
      <View style={styles.body}>
        <View style={styles.titleRow}>
          {unread && <View style={styles.unreadDot} accessibilityLabel="Unread" />}
          <Text style={[styles.title, unread && styles.titleUnread]} numberOfLines={compact ? 1 : 3}>{item.title}</Text>
        </View>
        {!!item.message && (
          <Text style={styles.message} numberOfLines={compact ? 2 : undefined}>{item.message}</Text>
        )}
        <View style={styles.metaRow}>
          {item.auto ? (
            <Text style={styles.meta} numberOfLines={1}>
              {isTimed(item) ? timeAgo(item.createdAt, now) : 'Reminder'}
            </Text>
          ) : (
            <>
              <Text style={styles.meta} numberOfLines={1}>
                {item.type === 'results' ? timeAgo(item.createdAt, now) : `${item.authorName || 'Staff'} · ${timeAgo(item.createdAt, now)}`}
              </Text>
              {item.type !== 'results' && item.scope !== 'public' && (
                <View style={styles.scopePill}>
                  <Ionicons name={audienceIcon(item)} size={11} color={Brand.textSubtle} />
                  <Text style={styles.scopeText} numberOfLines={1}>{audienceLabel(item)}</Text>
                </View>
              )}
            </>
          )}
          {look.tag && (
            <Text style={[styles.tag, { color: look.tagColor, backgroundColor: look.bg }]} numberOfLines={1}>{sentence(look.tag)}</Text>
          )}
        </View>
      </View>
      {onDelete && (
        <TouchableOpacity onPress={onDelete} style={styles.delete} hitSlop={8} accessibilityLabel="Delete announcement">
          <Ionicons name="trash-outline" size={17} color={Brand.error} />
        </TouchableOpacity>
      )}
    </Wrapper>
  );
}

// See-through violet card, no white fill (the dashboard sits on a pastel gradient).
const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: 'rgba(124,108,230,0.08)',
    borderRadius: 20,
    padding: 14,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: 'rgba(124,108,230,0.20)',
  },
  cardImportant: { borderColor: '#FECACA', backgroundColor: 'rgba(220,38,38,0.06)' },
  cardLive: { borderColor: '#BBF7D0' },
  cardUnread: { borderColor: '#B9AEF5', backgroundColor: 'rgba(124,108,230,0.12)' },
  unreadDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: Brand.primary, marginRight: 6 },
  titleUnread: { fontWeight: '800' },
  icon: {
    width: 40, height: 40, borderRadius: 13,
    backgroundColor: Brand.primarySoft,
    alignItems: 'center', justifyContent: 'center',
    marginRight: 12,
  },
  body: { flex: 1, minWidth: 0 },
  titleRow: { flexDirection: 'row', alignItems: 'center' },
  title: { flexShrink: 1, fontSize: 14.5, fontWeight: '700', color: '#1F1A3D' },
  message: { fontSize: 13, color: '#6B6785', marginTop: 3, lineHeight: 18 },
  metaRow: { flexDirection: 'row', alignItems: 'center', marginTop: 8 },
  meta: { flexShrink: 1, fontSize: 12, color: '#8A86A0' },
  scopePill: {
    flexDirection: 'row', alignItems: 'center', marginLeft: 8, maxWidth: '50%',
    backgroundColor: 'rgba(31,26,61,0.06)', borderRadius: Radius.pill,
    paddingHorizontal: 8, paddingVertical: 3,
  },
  scopeText: { fontSize: 11, color: '#6B6785', marginLeft: 4, fontWeight: '600' },
  tag: {
    marginLeft: 'auto', fontSize: 11, fontWeight: '700',
    paddingHorizontal: 10, paddingVertical: 3, borderRadius: Radius.pill, overflow: 'hidden',
  },
  delete: {
    width: 32, height: 32, borderRadius: 16, marginLeft: 8,
    backgroundColor: Brand.errorBg, alignItems: 'center', justifyContent: 'center',
  },
});
