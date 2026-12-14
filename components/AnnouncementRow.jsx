// Thin, one-line announcement row for the Announcements (bell) screen.
// Tapping it opens the full announcement (see AnnouncementDetail).
import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Brand, Radius } from '../constants/brand';
import { timeAgo } from '../lib/announcements';
import { KIND, kindOf } from './AnnouncementCard';

export default function AnnouncementRow({ item, now, unread = false, onPress }) {
  const look = KIND[kindOf(item)] || KIND.normal;
  return (
    <TouchableOpacity
      style={[styles.row, unread && styles.rowUnread]}
      onPress={onPress}
      activeOpacity={0.75}
      accessibilityLabel={`${unread ? 'Unread. ' : ''}${item.title}`}
    >
      <View style={[styles.dot, unread && styles.dotOn]} />
      <View style={[styles.icon, { backgroundColor: look.bg }]}>
        <Ionicons name={look.icon} size={14} color={look.color} />
      </View>
      <Text style={[styles.title, unread && styles.titleUnread]} numberOfLines={1}>{item.title}</Text>
      <Text style={[styles.time, unread && { color: Brand.primary }]}>{item.auto && item.kind !== 'results' && item.kind !== 'invite' ? 'Reminder' : timeAgo(item.createdAt, now)}</Text>
      <Ionicons name="chevron-forward" size={14} color={Brand.placeholder} />
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row', alignItems: 'center',
    paddingVertical: 9, paddingRight: 10, paddingLeft: 6,
    marginBottom: 6, borderRadius: Radius.md,
    backgroundColor: Brand.surface, borderWidth: 1, borderColor: Brand.border,
  },
  rowUnread: { backgroundColor: '#F7F7FF', borderColor: Brand.primaryBorder },
  dot: { width: 6, height: 6, borderRadius: 3, marginRight: 6, backgroundColor: 'transparent' },
  dotOn: { backgroundColor: Brand.primary },
  icon: { width: 26, height: 26, borderRadius: 8, alignItems: 'center', justifyContent: 'center', marginRight: 10 },
  title: { flex: 1, fontSize: 14, fontWeight: '500', color: Brand.textMuted },
  titleUnread: { fontWeight: '800', color: Brand.text },
  time: { fontSize: 11.5, color: Brand.textSubtle, marginLeft: 8, marginRight: 4, fontWeight: '600' },
});
