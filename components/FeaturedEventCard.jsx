// Featured event card for the dashboard carousel: the event poster with the event's
// name, tagline, Team / Individual, time and place written ON the poster.
//
// Layout: the poster image sits in the NORMAL layout and fills the card; the dark fade and
// the text float over it as absolutely positioned layers placed after it. (An absolutely
// positioned <Image> gets drawn above its siblings on Android, which hid all the text.)
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useState } from 'react';
import { Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Brand, Radius } from '../constants/brand';
import { toDate } from '../constants/rewards';

// React Native's <Image> can't render SVG, and placehold.co returns SVG unless
// a raster extension is given, so request PNG instead.
export const toRenderableUri = (uri) => {
  if (typeof uri !== 'string' || !uri) return null;
  const m = uri.match(/^(https?:\/\/placehold\.co\/[^?]*?)(\?.*)?$/);
  if (m && !/\.(png|jpe?g|webp|gif)$/i.test(m[1])) return `${m[1]}.png${m[2] || ''}`;
  return uri;
};

const SHORT_DATE = { weekday: 'short', day: 'numeric', month: 'short' };
const formatTime = (d) => d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });

export default function FeaturedEventCard({ item, width, onPress }) {
  const [failed, setFailed] = useState(false);
  const src = toRenderableUri(item.image);
  const start = toDate(item.startDate);
  const team = item.type === 'Team';
  // Arch shape: the top is a half circle, the bottom has soft corners.
  const inner = width - RING * 2;
  const arch = { borderTopLeftRadius: inner / 2, borderTopRightRadius: inner / 2, borderBottomLeftRadius: 22, borderBottomRightRadius: 22 };
  const height = Math.round(width * 1.06);

  return (
    <TouchableOpacity
      activeOpacity={0.9}
      onPress={onPress}
      style={[styles.ring, { width, height, borderTopLeftRadius: width / 2, borderTopRightRadius: width / 2 }]}
    >
      <View style={[styles.card, arch]}>
        {src && !failed ? (
          <Image source={{ uri: src }} style={styles.image} resizeMode="cover" onError={() => setFailed(true)} />
        ) : (
          <LinearGradient colors={['#F59E0B', '#7C3AED', '#1E1B4B']} start={{ x: 0, y: 0 }} end={{ x: 0.4, y: 1 }} style={styles.image} />
        )}
        {/* Everything below floats ON the poster. */}
        <LinearGradient
          pointerEvents="none"
          colors={['rgba(20,16,48,0)', 'rgba(20,16,48,0.15)', 'rgba(20,16,48,0.8)', 'rgba(20,16,48,0.96)']}
          locations={[0, 0.38, 0.66, 1]}
          style={styles.shade}
        />

        <View style={styles.content} pointerEvents="none">
          <View style={styles.top}>
            {item._live ? (
              <View style={[styles.badge, { backgroundColor: '#E5383B' }]}>
                <View style={styles.liveDot} />
                <Text style={styles.badgeText}>Live now</Text>
              </View>
            ) : (
              <View style={[styles.badge, styles.badgeLight]}>
                <Ionicons name="star" size={10} color={Brand.primary} />
                <Text style={[styles.badgeText, { color: Brand.primary }]}>Featured</Text>
              </View>
            )}
            {start && (
              <View style={styles.date}>
                <Text style={styles.dateMonth}>{start.toLocaleDateString('en-IN', { month: 'short' })}</Text>
                <Text style={styles.dateDay}>{start.getDate()}</Text>
              </View>
            )}
          </View>

          <View>
            <View style={styles.chips}>
              <View style={styles.typeChip}>
                <Ionicons name={team ? 'people' : 'person'} size={11} color="#fff" />
                <Text style={styles.typeChipText}>{item.activityPlan?.length ? `${item.activityPlan.length} activities` : team ? 'Team' : 'Individual'}</Text>
              </View>
              {!!item.category && <Text style={styles.category} numberOfLines={1}>{String(item.category)}</Text>}
            </View>
            <Text style={styles.title} numberOfLines={1}>{item.title || 'Untitled event'}</Text>
            {!!item.tagline && <Text style={styles.tagline} numberOfLines={1}>{item.tagline}</Text>}
            <View style={styles.metaRow}>
              {start && (
                <View style={styles.meta}>
                  <Ionicons name="time-outline" size={12} color="rgba(255,255,255,0.9)" />
                  <Text style={styles.metaText} numberOfLines={1}>
                    {item._live ? `Ends ${formatTime(toDate(item.endDate) || start)}` : `${start.toLocaleDateString('en-IN', SHORT_DATE)} · ${formatTime(start)}`}
                  </Text>
                </View>
              )}
              {!!item.location && (
                <View style={[styles.meta, styles.metaShrink]}>
                  <Ionicons name="location-outline" size={12} color="rgba(255,255,255,0.9)" />
                  <Text style={styles.metaText} numberOfLines={1}>{item.location}</Text>
                </View>
              )}
            </View>
          </View>
        </View>
      </View>
    </TouchableOpacity>
  );
}

const RING = 6;
const TEXT_SHADOW = { textShadowColor: 'rgba(0,0,0,0.45)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 4 };

const styles = StyleSheet.create({
  // White glass ring around the arch.
  ring: {
    padding: RING, marginRight: 14, borderBottomLeftRadius: 28, borderBottomRightRadius: 28,
    backgroundColor: 'rgba(255,255,255,0.7)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.95)',
    shadowColor: '#5B3FD9', shadowOffset: { width: 0, height: 10 }, shadowOpacity: 0.16, shadowRadius: 18, elevation: 5,
  },
  card: { flex: 1, overflow: 'hidden', backgroundColor: Brand.hero },
  image: { width: '100%', height: '100%' },
  shade: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  content: { position: 'absolute', top: '28%', left: 0, right: 0, bottom: 0, padding: 14, justifyContent: 'space-between' },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 5, borderRadius: Radius.pill },
  badgeLight: { backgroundColor: 'rgba(255,255,255,0.95)' },
  badgeText: { color: Brand.onPrimary, fontSize: 11, fontWeight: '800' },
  liveDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#fff' },
  date: { backgroundColor: '#FFFFFF', borderRadius: 12, paddingHorizontal: 9, paddingVertical: 4, alignItems: 'center', minWidth: 44 },
  dateMonth: { fontSize: 10.5, fontWeight: '800', color: '#C2410C' },
  dateDay: { fontSize: 18, fontWeight: '800', color: '#1F1A3D', marginTop: -2 },
  chips: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 },
  typeChip: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: 'rgba(255,255,255,0.18)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.4)', paddingHorizontal: 9, paddingVertical: 3, borderRadius: Radius.pill },
  typeChipText: { color: '#fff', fontSize: 11, fontWeight: '700' },
  category: { flexShrink: 1, fontSize: 11.5, fontWeight: '700', color: 'rgba(255,255,255,0.9)', ...TEXT_SHADOW },
  title: { fontSize: 21, fontWeight: '800', color: '#FFFFFF', letterSpacing: -0.3, ...TEXT_SHADOW },
  tagline: { fontSize: 13, color: 'rgba(255,255,255,0.88)', marginTop: 2, ...TEXT_SHADOW },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 8 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  metaShrink: { flexShrink: 1 },
  metaText: { fontSize: 12, color: 'rgba(255,255,255,0.92)', fontWeight: '600', flexShrink: 1, ...TEXT_SHADOW },
});
