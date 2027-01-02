// One event card in Manage Events: the poster banner (status badges, feature star, name, date
// and Team / Individual floating on it), the details (organiser, audience, event team) and the
// actions (publish results, participants, QR scan, export, ID cards).
// The poster sits in the normal layout and everything on it is absolutely positioned after it
// (an absolutely positioned <Image> is drawn above its siblings on Android).
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useState } from 'react';
import { ActivityIndicator, Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Brand, DeepGradient, Radius, Shadow } from '../constants/brand';
import { visibilityOf } from '../constants/eventMeta';
import { toDate } from '../constants/rewards';
import { canRaiseLimit, hasCount, hasLimit } from '../lib/capacity';
import { anchorSummary, anchorsOf, isAnchor } from '../lib/anchors';
import { appAlert } from '../lib/dialog';
import { CREW_KINDS, crewKindOf, crewOf, crewSummary } from '../lib/eventCrew';
import { toRenderableUri } from './FeaturedEventCard';

const STATUS = {
  pending: { label: 'PENDING', color: Brand.warning, bg: Brand.warningSoft },
  approved: { label: 'APPROVED', color: Brand.success, bg: Brand.successSoft },
  rejected: { label: 'REJECTED', color: Brand.error, bg: Brand.errorBg },
};

export const phaseOf = (e, now) => {
  const s = toDate(e.startDate)?.getTime();
  const en = toDate(e.endDate)?.getTime();
  if (en && en < now) return 'ended';
  if (s && s <= now) return 'live';
  return 'upcoming';
};

const timeOf = (d) => d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
const dayOf = (d) => d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
const shortDay = (d) => d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
// "Thu, 24 Dec · 5:15 pm – 8:00 pm" (same day) or "24 Dec, 5:15 pm → 25 Dec, 6:00 pm"
const dateRange = (start, end) => {
  if (!start) return 'Date to be announced';
  if (!end) return `${dayOf(start)} · ${timeOf(start)}`;
  if (start.toDateString() === end.toDateString()) return `${dayOf(start)} · ${timeOf(start)} – ${timeOf(end)}`;
  return `${shortDay(start)}, ${timeOf(start)} → ${shortDay(end)}, ${timeOf(end)}`;
};

function InfoRow({ icon, text, muted = false, action, onAction }) {
  return (
    <View style={styles.infoRow}>
      <View style={styles.infoIcon}><Ionicons name={icon} size={14} color={Brand.primary} /></View>
      <Text style={[styles.infoText, muted && { color: Brand.placeholder }]} numberOfLines={1}>{text}</Text>
      {action ? (
        <TouchableOpacity onPress={onAction} hitSlop={8} style={styles.infoAction}>
          <Text style={styles.infoActionText}>{action}</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

export default function ManageEventCard({
  item, user, now, sys, isApprover, canApprove, canFeature, fullAccess, runsGate, canAnchors, anchorList, needsResults, exporting,
  onOpen, onToggleFeatured, onToggleVisibility, onRaiseLimit, onEditTeam, onPublish, onParticipants, onScan, onExport, onIdCards, onEditAnchors, onAnchorList,
}) {
  const [failed, setFailed] = useState(false);
  const st = STATUS[item.status] || STATUS.pending;
  const phase = phaseOf(item, now);
  const approved = item.status === 'approved';
  const ended = phase === 'ended';
  const showStar = approved && !ended && canFeature;
  const canAudience = item.orgId && canApprove;
  const canTeam = !!item.orgId && canApprove && item.status !== 'rejected';
  const myCrewKind = fullAccess ? null : crewKindOf(user, item);
  const team = crewSummary(item);
  const anchors = anchorSummary(item);
  const hosting = isAnchor(user, item);
  const start = toDate(item.startDate);
  const end = toDate(item.endDate);
  const poster = toRenderableUri(item.image);
  const phaseLook = !approved ? { label: st.label, color: '#fff', bg: st.color }
    : phase === 'live' ? { label: '● LIVE', color: '#fff', bg: Brand.success }
      : phase === 'ended' ? { label: 'ENDED', color: '#fff', bg: 'rgba(15,23,42,0.7)' }
        : { label: 'UPCOMING', color: '#fff', bg: Brand.primary };
  const showTeamRow = canTeam || (team && (isApprover || myCrewKind || item.organizerId === user?.uid));
  return (
    <View style={styles.card}>
      {/* Poster banner — badges, name and date float on the poster. */}
      <TouchableOpacity activeOpacity={0.9} onPress={() => onOpen()} style={styles.banner}>
        {poster && !failed ? (
          <Image source={{ uri: poster }} style={styles.bannerImage} resizeMode="cover"
            onError={() => setFailed(true)} />
        ) : (
          <LinearGradient colors={DeepGradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.bannerImage} />
        )}
        <LinearGradient pointerEvents="none" colors={['rgba(15,23,42,0.35)', 'rgba(15,23,42,0.05)', 'rgba(15,23,42,0.85)']} locations={[0, 0.35, 1]} style={styles.bannerShade} />
        <View style={styles.bannerTop}>
          <View style={styles.pillRow}>
            <View style={[styles.pill, { backgroundColor: phaseLook.bg }]}><Text style={[styles.pillText, { color: phaseLook.color }]}>{phaseLook.label}</Text></View>
            {item.resultsPublished && (
              <View style={[styles.pill, { backgroundColor: Brand.violet }]}><Text style={[styles.pillText, { color: '#fff' }]}>RESULTS OUT</Text></View>
            )}
            {hosting && (
              <View style={[styles.pill, styles.crewPill, { backgroundColor: Brand.accentText }]}>
                <Ionicons name="mic-outline" size={11} color="#fff" />
                <Text style={[styles.pillText, { color: '#fff' }]}>YOU · ANCHOR</Text>
              </View>
            )}
            {myCrewKind && (
              <View style={[styles.pill, styles.crewPill, { backgroundColor: CREW_KINDS[myCrewKind].color }]}>
                <Ionicons name={CREW_KINDS[myCrewKind].icon} size={11} color="#fff" />
                <Text style={[styles.pillText, { color: '#fff' }]}>YOU · {CREW_KINDS[myCrewKind].label.toUpperCase()}</Text>
              </View>
            )}
          </View>
          {showStar ? (
            <TouchableOpacity
              style={[styles.starBtn, item.isFeatured && styles.starBtnOn]}
              onPress={() => onToggleFeatured()}
              hitSlop={6}
              accessibilityLabel={item.isFeatured ? 'Remove from featured' : 'Feature this event'}
            >
              <Ionicons name={item.isFeatured ? 'star' : 'star-outline'} size={16} color={item.isFeatured ? '#fff' : Brand.accentText} />
            </TouchableOpacity>
          ) : null}
        </View>
        <View style={styles.bannerBottom}>
          <Text style={styles.title} numberOfLines={2}>{item.title}</Text>
          <View style={styles.bannerMeta}>
            <Ionicons name="calendar-outline" size={12} color="rgba(255,255,255,0.9)" />
            <Text style={styles.bannerMetaText} numberOfLines={1}>{dateRange(start, end)}</Text>
            <View style={styles.typeTag}>
              <Ionicons name={item.type === 'Team' ? 'people' : 'person'} size={10} color="#fff" />
              <Text style={styles.typeTagText}>{item.activityPlan?.length ? `${item.activityPlan.length} ACTIVITIES` : item.type === 'Team' ? 'TEAM' : 'INDIVIDUAL'}</Text>
            </View>
          </View>
        </View>
      </TouchableOpacity>

      {/* Details */}
      <View style={styles.info}>
        {isApprover ? (
          <InfoRow icon="person-outline" text={[item.organizerName, item.department, sys ? (item.orgName || 'Platform') : ''].filter(Boolean).join(' · ')} />
        ) : null}
        {item.orgId ? (
          <InfoRow
            icon={visibilityOf(item) === 'org' ? 'lock-closed-outline' : 'globe-outline'}
            text={visibilityOf(item) === 'org' ? `Only ${item.orgName} members` : 'Open to everyone'}
            action={canAudience && approved ? 'Change' : null}
            onAction={onToggleVisibility}
          />
        ) : null}
        {hasLimit(item) ? (
          <InfoRow
            icon="body-outline"
            text={hasCount(item) ? `${item.registeredCount} of ${item.maxParticipants} participants registered` : `Limit: ${item.maxParticipants} participants`}
            action={fullAccess && canRaiseLimit(item, now) ? 'Increase' : null}
            onAction={onRaiseLimit}
          />
        ) : null}
        {showTeamRow ? (
          <InfoRow
            icon="people-circle-outline"
            text={team || 'No teachers or event co-ordinators yet'}
            muted={!team}
            action={canTeam ? (crewOf(item).length ? 'Manage' : 'Add team') : null}
            onAction={onEditTeam}
          />
        ) : null}
        {canAnchors || (anchors && anchorList) ? (
          <InfoRow
            icon="mic-outline"
            text={anchors || 'No anchor yet'}
            muted={!anchors}
            action={canAnchors ? (anchors ? 'Change' : 'Choose') : null}
            onAction={onEditAnchors}
          />
        ) : null}
      </View>

      {needsResults && (
        <TouchableOpacity style={styles.resultsBtn} onPress={onPublish} activeOpacity={0.85}>
          <Ionicons name="trophy-outline" size={17} color="#fff" />
          <Text style={styles.resultsBtnText}>Publish Results & Certificates</Text>
        </TouchableOpacity>
      )}

      {approved && anchorList && (hosting || anchorsOf(item).length > 0) && (
        <TouchableOpacity style={[styles.anchorBtn, hosting && styles.anchorBtnMine, !runsGate && { marginBottom: 14 }]} onPress={onAnchorList} activeOpacity={0.85}>
          <Ionicons name="mic-outline" size={17} color={hosting ? '#fff' : Brand.primary} />
          <Text style={[styles.anchorBtnText, hosting && { color: '#fff' }]}>Anchor list</Text>
        </TouchableOpacity>
      )}

      {approved && runsGate && (
        <View style={styles.actionBar}>
          <TouchableOpacity style={[styles.action, { backgroundColor: Brand.primarySoft }]} onPress={onParticipants} activeOpacity={0.75}>
            <Ionicons name="people-outline" size={18} color={Brand.primary} />
            <Text style={styles.actionText}>Participants</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.action, { backgroundColor: ended ? Brand.surfaceAlt : Brand.violetSoft }]}
            onPress={() => (ended
              ? appAlert('Event has ended', 'Tickets expire when the event ends, so there is nothing to scan.')
              : onScan())}
            activeOpacity={0.75}
          >
            <Ionicons name="scan-outline" size={18} color={ended ? Brand.placeholder : Brand.violet} />
            <Text style={[styles.actionText, { color: ended ? Brand.placeholder : Brand.violet }]}>Scan QR</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.action, { backgroundColor: Brand.successSoft }]} onPress={onExport} disabled={exporting} activeOpacity={0.75}>
            {exporting ? <ActivityIndicator size="small" color={Brand.success} /> : <Ionicons name="download-outline" size={18} color={Brand.success} />}
            <Text style={[styles.actionText, { color: Brand.success }]}>{exporting ? 'Exporting…' : 'Export'}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.action, { backgroundColor: Brand.accentSoft }]} onPress={onIdCards} activeOpacity={0.75}>
            <Ionicons name="id-card-outline" size={18} color={Brand.accentText} />
            <Text style={[styles.actionText, { color: Brand.accentText }]}>ID Cards</Text>
          </TouchableOpacity>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: '#FFFFFF', borderRadius: 20, marginBottom: 12, borderWidth: 1, borderColor: '#E9E5F5', overflow: 'hidden', ...Shadow.sm },
  // Poster banner (image in normal layout; badges / text float over it)
  banner: { height: 132, backgroundColor: Brand.heroAlt },
  bannerImage: { width: '100%', height: '100%' },
  bannerShade: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  bannerTop: { position: 'absolute', top: 10, left: 10, right: 10, flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between' },
  bannerBottom: { position: 'absolute', left: 14, right: 14, bottom: 12 },
  pillRow: { flex: 1, flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 },
  pill: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: Radius.pill },
  pillText: { fontSize: 10.5, fontWeight: '800', letterSpacing: 0.6 },
  crewPill: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  starBtn: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.95)', marginLeft: 8 },
  starBtnOn: { backgroundColor: Brand.accent },
  title: { fontSize: 18, fontWeight: '800', color: '#fff', letterSpacing: -0.2, textShadowColor: 'rgba(0,0,0,0.55)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 4 },
  bannerMeta: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 4 },
  bannerMetaText: { flexShrink: 1, fontSize: 12.5, fontWeight: '600', color: 'rgba(255,255,255,0.92)', textShadowColor: 'rgba(0,0,0,0.55)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 3 },
  typeTag: { flexDirection: 'row', alignItems: 'center', gap: 3, marginLeft: 4, paddingHorizontal: 6, paddingVertical: 2, borderRadius: Radius.pill, backgroundColor: 'rgba(255,255,255,0.22)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.35)' },
  typeTagText: { fontSize: 9.5, fontWeight: '800', color: '#fff', letterSpacing: 0.6 },
  // Details
  info: { paddingHorizontal: 14, paddingTop: 8, paddingBottom: 4 },
  infoRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 4 },
  infoIcon: { width: 26, height: 26, borderRadius: 8, backgroundColor: Brand.primarySoft, alignItems: 'center', justifyContent: 'center', marginRight: 10 },
  infoText: { flex: 1, fontSize: 13, color: Brand.textMuted, fontWeight: '500' },
  infoAction: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: Radius.pill, backgroundColor: Brand.primarySoft, marginLeft: 8 },
  infoActionText: { fontSize: 12, fontWeight: '800', color: Brand.primary },
  resultsBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', backgroundColor: Brand.accent, paddingVertical: 11, borderRadius: Radius.md, marginHorizontal: 14, marginTop: 2, marginBottom: 6 },
  resultsBtnText: { color: '#fff', fontWeight: '700', marginLeft: 6, fontSize: 14.5 },
  anchorBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 10, borderRadius: Radius.md, marginHorizontal: 12, marginTop: 4, marginBottom: 2, backgroundColor: Brand.primarySoft },
  anchorBtnMine: { backgroundColor: Brand.primary },
  anchorBtnText: { color: Brand.primary, fontWeight: '700', fontSize: 14 },
  actionBar: { flexDirection: 'row', gap: 6, paddingHorizontal: 12, paddingBottom: 12, paddingTop: 6 },
  action: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 3, paddingVertical: 9, borderRadius: Radius.md },
  actionText: { fontSize: 11.5, fontWeight: '700', color: Brand.primary },
});
