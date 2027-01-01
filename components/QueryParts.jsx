// Small pieces shared by the phone screens of "Report a problem" (help, userQueries, query/[id]).
import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Image, Modal, Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Brand, Radius } from '../constants/brand';
import { PRIORITY, refOf, statusOf, subLabel, topicLabel, topicOf } from '../constants/queryTopics';
import { formatDateTime } from '../constants/rewards';

export function StatusPill({ q, mine }) {
  const s = statusOf(q);
  return (
    <View style={[styles.pill, { backgroundColor: s.bg }]}>
      <Ionicons name={s.icon} size={13} color={s.color} />
      <Text style={[styles.pillText, { color: s.color }]}>{mine ? s.mine : s.label}</Text>
    </View>
  );
}

export function QueryCard({ q, admin, onPress }) {
  const last = (q.messages || [])[(q.messages || []).length - 1];
  return (
    <TouchableOpacity style={[styles.card, q.userUnread && !admin && styles.cardNew]} onPress={onPress} activeOpacity={0.8} accessibilityRole="button">
      <View style={styles.top}>
        <View style={styles.icon}><Ionicons name={topicOf(q.category)?.icon || 'help-circle-outline'} size={19} color={Brand.primary} /></View>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>{subLabel(q)}</Text>
          <Text style={styles.sub}>{topicLabel(q)}</Text>
        </View>
        <StatusPill q={q} mine={!admin} />
      </View>
      <Text style={styles.text} numberOfLines={2}>{q.text}</Text>
      {admin ? <Text style={styles.sub}>{[q.name || 'User', q.orgName || 'No organisation'].join(' · ')}</Text> : null}
      {!admin && last?.from === 'admin' ? (
        <View style={styles.answer}>
          {q.userUnread ? <View style={styles.dot} /> : null}
          <Text style={[styles.answerText, q.userUnread && { fontWeight: '700', color: Brand.text }]} numberOfLines={1}>Answer: {last.text}</Text>
        </View>
      ) : null}
      <View style={styles.foot}>
        <Text style={styles.small}>{refOf(q.id)} · {q.createdAt ? formatDateTime(q.createdAt) : 'Just now'}</Text>
        {admin && q.reopened ? <Text style={[styles.small, { color: Brand.accentText, fontWeight: '700' }]}>Reopened</Text> : null}
        {admin && q.priority && q.priority !== 'normal' ? <Text style={[styles.small, { color: PRIORITY[q.priority].color, fontWeight: '700' }]}>{PRIORITY[q.priority].label}</Text> : null}
      </View>
    </TouchableOpacity>
  );
}

// Screenshots: tap one to see it full screen. onRemove: shown while writing the query.
export function Shots({ images, onRemove }) {
  const [big, setBig] = useState('');
  if (!images?.length) return null;
  return (
    <View style={styles.shots}>
      {images.map((uri, i) => (
        <View key={i}>
          <TouchableOpacity onPress={() => setBig(uri)} accessibilityRole="imagebutton" accessibilityLabel={`Screenshot ${i + 1}`}>
            <Image source={{ uri }} style={styles.shot} />
          </TouchableOpacity>
          {onRemove ? (
            <TouchableOpacity style={styles.remove} onPress={() => onRemove(i)} hitSlop={10} accessibilityRole="button" accessibilityLabel={`Remove screenshot ${i + 1}`}>
              <Ionicons name="close" size={15} color="#fff" />
            </TouchableOpacity>
          ) : null}
        </View>
      ))}
      <Modal visible={!!big} transparent animationType="fade" onRequestClose={() => setBig('')} statusBarTranslucent>
        <Pressable style={styles.full} onPress={() => setBig('')} accessibilityLabel="Close screenshot">
          {big ? <Image source={{ uri: big }} style={{ flex: 1, alignSelf: 'stretch' }} resizeMode="contain" /> : null}
          <View style={styles.close}><Ionicons name="close" size={24} color="#fff" /></View>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 9, paddingVertical: 4, borderRadius: Radius.pill },
  pillText: { fontSize: 12, fontWeight: '700' },
  card: { backgroundColor: Brand.surface, borderRadius: 18, borderWidth: 1, borderColor: Brand.border, padding: 14, marginBottom: 12, gap: 8 },
  cardNew: { borderColor: Brand.primaryBorder },
  top: { flexDirection: 'row', alignItems: 'center', gap: 11 },
  icon: { width: 38, height: 38, borderRadius: 12, backgroundColor: Brand.primarySoft, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 15.5, fontWeight: '700', color: Brand.text },
  sub: { fontSize: 12.5, color: Brand.textMuted },
  text: { fontSize: 14, lineHeight: 20, color: Brand.text },
  answer: { flexDirection: 'row', alignItems: 'center', gap: 7, backgroundColor: Brand.surfaceAlt, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8 },
  answerText: { flex: 1, fontSize: 13, color: Brand.textMuted },
  dot: { width: 9, height: 9, borderRadius: 5, backgroundColor: '#E5383B' },
  foot: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  small: { fontSize: 12, color: Brand.textSubtle },
  shots: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  shot: { width: 84, height: 112, borderRadius: 12, backgroundColor: Brand.surfaceAlt, borderWidth: 1, borderColor: Brand.border },
  remove: { position: 'absolute', top: -7, right: -7, width: 25, height: 25, borderRadius: 13, backgroundColor: Brand.error, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: '#fff' },
  full: { flex: 1, backgroundColor: 'rgba(10,8,24,0.94)', paddingVertical: 50, paddingHorizontal: 10 },
  close: { position: 'absolute', top: 44, right: 16, width: 42, height: 42, borderRadius: 21, backgroundColor: 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center' },
});
