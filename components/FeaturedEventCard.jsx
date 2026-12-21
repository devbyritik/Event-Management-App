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
import { Brand, Radius, Shadow } from '../constants/brand';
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

  return (
    <TouchableOpacity activeOpacity={0.9} onPress={onPress} style={[styles.card, { width }]}>
      {src && !failed ? (
        <Image source={{ uri: src }} style={styles.image} resizeMode="cover" onError={() => setFailed(true)} />
      ) : (
        <LinearGradient colors={[Brand.heroAlt, Brand.hero]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.image} />
      )}
      {/* Everything below floats ON the poster. */}
      <LinearGradient
        pointerEvents="none"
        colors={['rgba(15,23,42,0.45)', 'rgba(15,23,42,0.05)', 'rgba(15,23,42,0.75)', 'rgba(15,23,42,0.96)']}
        locations={[0, 0.3, 0.62, 1]}
        style={styles.shade}
      />

      <View style={styles.content} pointerEvents="none">
        <View style={styles.top}>
          {item._live ? (
            <View style={[styles.badge, { backgroundColor: Brand.error }]}>
              <View style={styles.liveDot} />
              <Text style={styles.badgeText}>LIVE NOW</Text>
            </View>
          ) : (
            <View style={styles.badge}>
              <Ionicons name="star" size={10} color={Brand.onPrimary} />
              <Text style={styles.badgeText}>FEATURED</Text>
            </View>
          )}
          {start && (
            <View style={styles.date}>
              <Text style={styles.dateMonth}>{start.toLocaleDateString('en-IN', { month: 'short' }).toUpperCase()}</Text>
              <Text style={styles.dateDay}>{start.getDate()}</Text>
            </View>
          )}
        </View>

        <View>
          <View style={styles.chips}>
            <View style={styles.typeChip}>
              <Ionicons name={team ? 'people' : 'person'} size={11} color="#fff" />
              <Text style={styles.typeChipText}>{team ? 'TEAM' : 'INDIVIDUAL'}</Text>
            </View>
            {!!item.category && <Text style={styles.category} numberOfLines={1}>{String(item.category).toUpperCase()}</Text>}
          </View>
          <Text style={styles.title} numberOfLines={1}>{item.title || 'Untitled event'}</Text>
          {!!item.tagline && <Text style={styles.tagline} numberOfLines={1}>{item.tagline}</Text>}
          <View style={styles.metaRow}>
            {start && (
              <View style={styles.meta}>
                <Ionicons name="time-outline" size={12} color="rgba(255,255,255,0.85)" />
                <Text style={styles.metaText} numberOfLines={1}>
                  {item._live ? `Ends ${formatTime(toDate(item.endDate) || start)}` : `${start.toLocaleDateString('en-IN', SHORT_DATE)} · ${formatTime(start)}`}
                </Text>
              </View>
            )}
            {!!item.location && (
              <View style={[styles.meta, styles.metaShrink]}>
                <Ionicons name="location-outline" size={12} color="rgba(255,255,255,0.85)" />
                <Text style={styles.metaText} numberOfLines={1}>{item.location}</Text>
              </View>
            )}
          </View>
        </View>
      </View>
    </TouchableOpacity>
  );
}

const TEXT_SHADOW = { textShadowColor: 'rgba(0,0,0,0.55)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 4 };

const styles = StyleSheet.create({
  card: { height: 230, borderRadius: Radius.xl, marginRight: 14, overflow: 'hidden', backgroundColor: Brand.hero, ...Shadow.md },
  image: { width: '100%', height: '100%' },
  shade: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  content: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, padding: 14, justifyContent: 'space-between' },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: Brand.accent, paddingHorizontal: 9, paddingVertical: 4, borderRadius: Radius.pill },
  badgeText: { color: Brand.onPrimary, fontSize: 10, fontWeight: '800', letterSpacing: 1 },
  liveDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#fff' },
  date: { backgroundColor: 'rgba(255,255,255,0.95)', borderRadius: Radius.md, paddingHorizontal: 10, paddingVertical: 5, alignItems: 'center', minWidth: 46 },
  dateMonth: { fontSize: 10, fontWeight: '800', color: Brand.accentText, letterSpacing: 0.8 },
  dateDay: { fontSize: 18, fontWeight: '800', color: Brand.text, marginTop: -1 },
  chips: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 },
  typeChip: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: 'rgba(255,255,255,0.22)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.35)', paddingHorizontal: 8, paddingVertical: 3, borderRadius: Radius.pill },
  typeChipText: { color: '#fff', fontSize: 10, fontWeight: '800', letterSpacing: 0.8 },
  category: { flexShrink: 1, fontSize: 10.5, fontWeight: '800', color: 'rgba(255,255,255,0.8)', letterSpacing: 1.2, ...TEXT_SHADOW },
  title: { fontSize: 21, fontWeight: '800', color: '#FFFFFF', letterSpacing: -0.3, ...TEXT_SHADOW },
  tagline: { fontSize: 13.5, color: 'rgba(255,255,255,0.92)', marginTop: 2, ...TEXT_SHADOW },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 8 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  metaShrink: { flexShrink: 1 },
  metaText: { fontSize: 12, color: 'rgba(255,255,255,0.92)', fontWeight: '600', flexShrink: 1, ...TEXT_SHADOW },
});
