// Top of the event details screen: the event poster with the event's name, tagline and chips
// (Team / Individual, fee, Live / Ended) floating ON the poster over a dark fade.
// The poster sits in the normal layout and the fade + text are absolutely positioned after it
// (an absolutely positioned <Image> is drawn above its siblings on Android).
// No poster (or it fails to load) → the gradient card with the same details.
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { Brand, DeepGradient, Radius, Shadow } from '../constants/brand';
import { toRenderableUri } from './FeaturedEventCard';

function Details({ event, size, team, onPoster }) {
  return (
    <>
      <Text style={[styles.title, onPoster && styles.shadow]}>{event.title}</Text>
      {event.tagline ? <Text style={[styles.tagline, onPoster && styles.taglineOnPoster]}>{event.tagline}</Text> : null}
      <View style={styles.chipRow}>
        <View style={[styles.chip, onPoster && styles.chipOnPoster]}>
          <Ionicons name={team ? 'people' : 'person'} size={12} color={Brand.heroText} />
          <Text style={styles.chipText}>
            {event.activityPlan?.length ? `${event.activityPlan.length} activities` : team ? 'Team' : 'Individual'}
            {team && size?.set ? ` · ${size.min === size.max ? size.min : `${size.min}–${size.max}`} members` : ''}
          </Text>
        </View>
        <View style={[styles.chip, { backgroundColor: Brand.accent }]}>
          <Ionicons name="pricetag" size={12} color={Brand.onPrimary} />
          <Text style={styles.chipText}>{event.fee > 0 ? `₹${event.fee}` : 'Free'}</Text>
        </View>
      </View>
    </>
  );
}

export default function EventHero({ event, size, ended, started }) {
  const [failed, setFailed] = useState(false);
  const src = toRenderableUri(event.image);
  const hasPoster = !!src && !failed;
  const team = event.type === 'Team';

  const statusPill = ended ? (
    <View style={styles.statusPill}><Text style={styles.statusPillText}>ENDED</Text></View>
  ) : started ? (
    <View style={[styles.statusPill, { backgroundColor: Brand.success }]}><Text style={styles.statusPillText}>● LIVE</Text></View>
  ) : null;

  if (!hasPoster) {
    return (
      <LinearGradient colors={DeepGradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[styles.card, styles.plain]}>
        <View style={styles.glow} pointerEvents="none" />
        {statusPill ? <View style={styles.plainStatus}>{statusPill}</View> : null}
        <Details event={event} size={size} team={team} />
      </LinearGradient>
    );
  }

  return (
    <View style={[styles.card, styles.posterCard]}>
      <Image source={{ uri: src }} style={styles.poster} resizeMode="cover" onError={() => setFailed(true)} />
      {/* Floating on the poster ↓ */}
      <LinearGradient
        pointerEvents="none"
        colors={['rgba(15,23,42,0)', 'rgba(15,23,42,0.3)', 'rgba(15,23,42,0.78)']}
        locations={[0, 0.45, 1]}
        style={styles.fade}
      />
      {statusPill ? <View style={styles.posterStatus}>{statusPill}</View> : null}
      <View style={styles.overlay}>
        <Details event={event} size={size} team={team} onPoster />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: Radius.xl, overflow: 'hidden', backgroundColor: Brand.hero, ...Shadow.md },
  plain: { padding: 22 },
  glow: { position: 'absolute', top: -60, right: -40, width: 180, height: 180, borderRadius: 90, backgroundColor: 'rgba(249,115,22,0.16)' },
  plainStatus: { flexDirection: 'row', marginBottom: 12 },
  posterCard: { width: '100%', height: 360, backgroundColor: Brand.heroAlt },
  poster: { width: '100%', height: '100%' },
  fade: { position: 'absolute', left: 0, right: 0, bottom: 0, height: '65%' },
  posterStatus: { position: 'absolute', top: 12, left: 12 },
  overlay: { position: 'absolute', left: 0, right: 0, bottom: 0, padding: 18 },
  statusPill: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: Radius.pill, backgroundColor: 'rgba(15,23,42,0.75)' },
  statusPillText: { color: '#fff', fontSize: 11.5, fontWeight: '800', letterSpacing: 0.6 },
  title: { fontSize: 26, fontWeight: '800', color: Brand.heroText, letterSpacing: -0.4 },
  shadow: { textShadowColor: 'rgba(0,0,0,0.6)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 5 },
  tagline: { fontSize: 15, color: Brand.heroTextMuted, marginTop: 4, lineHeight: 21 },
  taglineOnPoster: { color: 'rgba(255,255,255,0.92)', textShadowColor: 'rgba(0,0,0,0.6)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 4 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 12, gap: 8 },
  chip: { flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(255,255,255,0.16)', paddingHorizontal: 10, paddingVertical: 5, borderRadius: Radius.pill },
  chipOnPoster: { backgroundColor: 'rgba(255,255,255,0.22)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.35)' },
  chipText: { color: Brand.heroText, fontSize: 12.5, fontWeight: '700', marginLeft: 5 },
});
