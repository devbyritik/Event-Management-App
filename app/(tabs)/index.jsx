// app/(tabs)/index.jsx — Home dashboard.
//
// Layout (top → bottom):
//   header (greeting, search + bell, organisation, rank · points · joined)
//   → Up Next (only when something is coming up) → featured events → quick actions
//   → live announcements → my events
// Everything is live (onSnapshot): featuring an event, new announcements, new points and
// registrations show up instantly without reopening the app.
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useFocusEffect, useRouter } from 'expo-router';
import { collection, doc, onSnapshot, query, where } from 'firebase/firestore';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Dimensions, FlatList, Image, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import AnnouncementCard from '../../components/AnnouncementCard';
import { Brand, DeepGradient, Radius, Shadow } from '../../constants/brand';
import { toDate } from '../../constants/rewards';
import { canCreateEvents } from '../../constants/roles';
import { useAuth } from '../../context/Authcontext';
import { db } from '../../firebaseConfig';
import useNow from '../../hooks/useNow';
import { useAnnouncementFeed } from '../../lib/announcementFeed';
import { canPostAnnouncements } from '../../lib/announcements';
import { getMyRank } from '../../lib/leaderboard';
import { useReadState } from '../../lib/readState';

const { width } = Dimensions.get('window');
const CARD_WIDTH = Math.min(width * 0.78, 340);

// React Native's <Image> can't render SVG, and placehold.co returns SVG unless
// a raster extension is given, so request PNG instead.
const toRenderableUri = (uri) => {
  if (typeof uri !== 'string' || !uri) return null;
  const m = uri.match(/^(https?:\/\/placehold\.co\/[^?]*?)(\?.*)?$/);
  if (m && !/\.(png|jpe?g|webp|gif)$/i.test(m[1])) return `${m[1]}.png${m[2] || ''}`;
  return uri;
};

// Event image that falls back to a solid placeholder if the URL is missing or fails.
const EventImage = ({ uri, style }) => {
  const [failed, setFailed] = useState(false);
  const src = toRenderableUri(uri);
  if (!src || failed) return <View style={[style, { backgroundColor: Brand.heroAlt }]} />;
  return <Image source={{ uri: src }} style={style} onError={() => setFailed(true)} />;
};

const greetingFor = (hour) => (hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening');

const formatTime = (d) => d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });

// "Starts in 2d 4h" / "Starts in 3h 20m" / "Ends in 45m"
const durationText = (ms) => {
  const mins = Math.max(1, Math.floor(ms / 60000));
  const d = Math.floor(mins / 1440);
  const h = Math.floor((mins % 1440) / 60);
  const m = mins % 60;
  if (d > 0) return h ? `${d}d ${h}h` : `${d}d`;
  if (h > 0) return m ? `${h}h ${m}m` : `${h}h`;
  return `${m}m`;
};

// Live state of a registration's event at time `now`.
const eventStatus = (reg, now) => {
  const start = toDate(reg.eventStartDate);
  const end = toDate(reg.eventEndDate);
  if (start && now < start.getTime()) return { live: false, ended: false, text: `Starts in ${durationText(start.getTime() - now)}` };
  if (end && now < end.getTime()) return { live: true, ended: false, text: `Ends in ${durationText(end.getTime() - now)}` };
  if (end && now >= end.getTime()) return { live: false, ended: true, text: 'Ended' };
  return { live: false, ended: false, text: '' };
};

const FEATURED_MAX = 8;
const SHORT_DATE = { weekday: 'short', day: 'numeric', month: 'short' };

// Featured events that should be on screen right now: not ended, live ones first,
// then the soonest to start.
const visibleFeatured = (events, now) => events
  .map((e) => ({ e, start: toDate(e.startDate)?.getTime() || 0, end: toDate(e.endDate)?.getTime() || 0 }))
  .filter(({ end }) => !end || end > now)
  .map((x) => ({ ...x, live: x.start <= now }))
  .sort((a, b) => (Number(b.live) - Number(a.live)) || (a.live ? a.end - b.end : a.start - b.start))
  .slice(0, FEATURED_MAX)
  .map(({ e, live }) => ({ ...e, _live: live }));

const SectionHeader = ({ title, action, onAction, icon }) => (
  <View style={styles.sectionHeader}>
    <Text style={styles.sectionTitle}>{title}</Text>
    {action ? (
      <TouchableOpacity style={styles.sectionAction} onPress={onAction} hitSlop={8}>
        {icon && <Ionicons name={icon} size={15} color={Brand.primary} style={{ marginRight: 3 }} />}
        <Text style={styles.sectionActionText}>{action}</Text>
        {!icon && <Ionicons name="chevron-forward" size={14} color={Brand.primary} />}
      </TouchableOpacity>
    ) : null}
  </View>
);

export default function HomeScreen() {
  const { user } = useAuth();
  const router = useRouter();
  const now = useNow(30000);
  const uid = user?.uid;
  const myOrgId = user?.orgId || '';

  const [rank, setRank] = useState(null);
  const [featuredRaw, setFeaturedRaw] = useState([]);
  const [featuredIndex, setFeaturedIndex] = useState(0);
  const [loadingFeatured, setLoadingFeatured] = useState(true);
  const [registrations, setRegistrations] = useState([]);

  // Posted announcements + automatic ones (starting soon / live / results).
  const { items: announcements, loading: loadingAnnouncements } = useAnnouncementFeed(user, now);
  const { isUnread, markRead } = useReadState(uid);

  // Featured events: public ones from every organisation + featured events of MY
  // organisation (which may be "members only"). Two queries so the security rules
  // can verify each one. Ended events are filtered out on the device (below), so a
  // featured event disappears by itself the moment it ends.
  useEffect(() => {
    if (!uid) return undefined; // wait for sign-in so the rules can check the queries
    const col = collection(db, 'events');
    const sources = { public: [], mine: [] };
    let waiting = myOrgId ? 2 : 1;
    const done = () => { waiting -= 1; if (waiting <= 0) setLoadingFeatured(false); };
    const listen = (key, q) => {
      let first = true;
      return onSnapshot(q, (snapshot) => {
        sources[key] = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
        const byId = new Map();
        [...sources.mine, ...sources.public].forEach((e) => byId.set(e.id, e));
        setFeaturedRaw([...byId.values()]);
        if (first) { first = false; done(); }
      }, (error) => {
        console.error(`Featured ${key} events error:`, error);
        if (first) { first = false; done(); }
      });
    };
    const unsubs = [listen('public', query(col, where('status', '==', 'approved'), where('isFeatured', '==', true), where('visibility', '==', 'public')))];
    if (myOrgId) unsubs.push(listen('mine', query(col, where('status', '==', 'approved'), where('isFeatured', '==', true), where('orgId', '==', myOrgId))));
    return () => unsubs.forEach((u) => u());
  }, [uid, myOrgId]);

  const featuredEvents = useMemo(() => visibleFeatured(featuredRaw, now), [featuredRaw, now]);
  const activeFeatured = Math.min(featuredIndex, Math.max(0, featuredEvents.length - 1));

  // All of my registrations (one simple query — no composite index needed).
  // "Up Next" and the "My Events" strip are both derived from it on the device.
  useEffect(() => {
    if (!uid) return undefined;
    const q = query(collection(db, 'registrations'), where('userId', '==', uid));
    return onSnapshot(q, (snap) => {
      setRegistrations(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    }, (error) => {
      console.error('Registrations error:', error);
    });
  }, [uid]);

  // My points, live: the moment results give me points the header updates.
  const [myPoints, setMyPoints] = useState(null);
  useEffect(() => {
    if (!uid) return undefined;
    return onSnapshot(doc(db, 'leaderboard', uid), (snap) => {
      setMyPoints(snap.exists() ? snap.data().points || 0 : 0);
    }, (e) => { console.error('Points listener error:', e); setMyPoints(0); });
  }, [uid]);

  // Rank depends on everyone's points: recalculated when my points change and whenever
  // the dashboard comes back into view.
  useFocusEffect(useCallback(() => {
    if (!uid || myPoints === null) return;
    getMyRank(uid).then(setRank).catch((e) => console.error('Rank error:', e));
  }, [uid, myPoints]));

  // Not-yet-ended events: live ones first, then by start time.
  const upcoming = useMemo(() => registrations
    .filter((r) => !eventStatus(r, now).ended)
    .sort((a, b) => {
      const la = eventStatus(a, now).live ? 0 : 1;
      const lb = eventStatus(b, now).live ? 0 : 1;
      if (la !== lb) return la - lb;
      const sa = toDate(a.eventStartDate)?.getTime() ?? Infinity;
      const sb = toDate(b.eventStartDate)?.getTime() ?? Infinity;
      return sa - sb;
    }), [registrations, now]);

  const upNext = upcoming[0] || null;
  const upNextStatus = upNext ? eventStatus(upNext, now) : null;
  const upNextStart = upNext ? toDate(upNext.eventStartDate) : null;
  const upNextEnd = upNext ? toDate(upNext.eventEndDate) : null;

  // "My Events" strip: upcoming first, then the most recently ended.
  const myEvents = useMemo(() => {
    const ended = registrations
      .filter((r) => eventStatus(r, now).ended)
      .sort((a, b) => (toDate(b.eventEndDate)?.getTime() ?? 0) - (toDate(a.eventEndDate)?.getTime() ?? 0));
    return [...upcoming, ...ended].slice(0, 8);
  }, [registrations, upcoming, now]);

  // Bell badge = unread announcements (synced across devices, see lib/readState.js).
  const unreadCount = announcements.filter((a) => isUnread(a, now)).length;
  const openFeedItem = (a) => {
    markRead(a.id, announcements.map((x) => x.id));
    if (a.openCertificates) router.push('/myCertificates');
    else if (a.eventId) router.push(`/event/${a.eventId}`);
    else router.push('/announcements');
  };

  const firstName = (user?.fullName || 'there').trim().split(/\s+/)[0];
  const canPost = canPostAnnouncements(user);
  const openSearch = () => router.push({ pathname: '/events', params: { focus: String(new Date().getTime()) } });
  const openEvent = (eventId) => eventId && router.push(`/event/${eventId}`);

  const quickActions = [
    { href: '/events', icon: 'compass', label: 'Discover', color: Brand.primary, bg: Brand.primarySoft },
    user?.orgId || canCreateEvents(user?.role)
      ? { href: '/organizeEvent', icon: 'add-circle', label: canCreateEvents(user?.role) ? 'Host Event' : 'Request', color: Brand.accent, bg: Brand.accentSoft }
      : { href: '/joinOrganization', icon: 'business', label: 'Join Org', color: Brand.accent, bg: Brand.accentSoft },
    { href: '/myCertificates', icon: 'ribbon', label: 'Certificates', color: Brand.success, bg: Brand.successSoft },
    { href: '/myTeams', icon: 'people', label: 'My Teams', color: Brand.violet, bg: Brand.violetSoft },
  ];

  const renderFeaturedEvent = ({ item }) => {
    const start = toDate(item.startDate);
    return (
      <TouchableOpacity activeOpacity={0.9} onPress={() => openEvent(item.id)} style={styles.featuredCard}>
        <EventImage uri={item.image} style={styles.featuredCardImage} />
        <LinearGradient colors={['rgba(15,23,42,0.35)', 'rgba(15,23,42,0)', 'rgba(15,23,42,0.92)']} locations={[0, 0.35, 1]} style={StyleSheet.absoluteFillObject} />
        <View style={styles.featuredTop}>
          {item._live ? (
            <View style={[styles.featuredBadge, { backgroundColor: Brand.error }]}>
              <View style={styles.featuredLiveDot} />
              <Text style={styles.featuredBadgeText}>LIVE NOW</Text>
            </View>
          ) : (
            <View style={styles.featuredBadge}>
              <Ionicons name="star" size={10} color={Brand.onPrimary} />
              <Text style={styles.featuredBadgeText}>FEATURED</Text>
            </View>
          )}
          {start && (
            <View style={styles.featuredDate}>
              <Text style={styles.featuredDateMonth}>{start.toLocaleDateString('en-IN', { month: 'short' }).toUpperCase()}</Text>
              <Text style={styles.featuredDateDay}>{start.getDate()}</Text>
            </View>
          )}
        </View>
        <View style={styles.featuredCardBody}>
          {!!item.category && <Text style={styles.featuredCategory}>{String(item.category).toUpperCase()}</Text>}
          <Text style={styles.featuredCardTitle} numberOfLines={1}>{item.title}</Text>
          {!!item.tagline && <Text style={styles.featuredCardTagline} numberOfLines={1}>{item.tagline}</Text>}
          <View style={styles.featuredMetaRow}>
            {start && (
              <View style={styles.featuredMeta}>
                <Ionicons name="time-outline" size={12} color="rgba(255,255,255,0.85)" />
                <Text style={styles.featuredMetaText} numberOfLines={1}>
                  {item._live ? `Ends ${formatTime(toDate(item.endDate) || start)}` : `${start.toLocaleDateString('en-IN', SHORT_DATE)} · ${formatTime(start)}`}
                </Text>
              </View>
            )}
            {!!item.location && (
              <View style={[styles.featuredMeta, { flexShrink: 1 }]}>
                <Ionicons name="location-outline" size={12} color="rgba(255,255,255,0.85)" />
                <Text style={styles.featuredMetaText} numberOfLines={1}>{item.location}</Text>
              </View>
            )}
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  const renderMyEvent = ({ item }) => {
    const st = eventStatus(item, now);
    const start = toDate(item.eventStartDate);
    return (
      <TouchableOpacity style={[styles.myEventCard, st.ended && { opacity: 0.6 }]} activeOpacity={0.85} onPress={() => openEvent(item.eventId)}>
        <View style={styles.myEventTop}>
          <View style={styles.myEventIcon}>
            <Ionicons name={item.type === 'Team' ? 'people' : 'calendar'} size={15} color={Brand.primary} />
          </View>
          {st.live && <View style={styles.liveDotSmall} />}
        </View>
        <Text style={styles.myEventTitle} numberOfLines={2}>{item.eventName}</Text>
        <Text style={styles.myEventDate} numberOfLines={1}>
          {st.live ? 'Happening now' : st.ended ? 'Ended' : start ? start.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : 'Date TBA'}
        </Text>
      </TouchableOpacity>
    );
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ paddingBottom: 36 }} showsVerticalScrollIndicator={false}>
      {/* ---------- Header ---------- */}
      <LinearGradient colors={DeepGradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.header}>
        <View style={styles.headerGlow} pointerEvents="none" />
        <View style={styles.headerRow}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{firstName.charAt(0).toUpperCase()}</Text>
          </View>
          <View style={{ flex: 1, marginLeft: 12 }}>
            <Text style={styles.greetingSmall}>{greetingFor(new Date(now).getHours())}</Text>
            <Text style={styles.greeting} numberOfLines={1}>{firstName} 👋</Text>
          </View>
          <TouchableOpacity style={[styles.iconButton, { marginRight: 10 }]} onPress={openSearch} accessibilityRole="search" accessibilityLabel="Search events">
            <Ionicons name="search-outline" size={20} color={Brand.heroText} />
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.iconButton}
            onPress={() => router.push('/announcements')}
            accessibilityLabel={unreadCount ? `Announcements, ${unreadCount} unread` : 'Announcements'}
          >
            <Ionicons name={unreadCount ? 'notifications' : 'notifications-outline'} size={20} color={Brand.heroText} />
            {unreadCount > 0 && (
              <View style={styles.badge}><Text style={styles.badgeText}>{unreadCount > 99 ? '99+' : unreadCount}</Text></View>
            )}
          </TouchableOpacity>
        </View>
        {!!user?.orgName && (
          <View style={styles.orgChip}>
            <Ionicons name="business" size={12} color={Brand.heroAccent} />
            <Text style={styles.orgChipText} numberOfLines={1}>{user.orgName}{user.department ? ` · ${user.department}` : ''}</Text>
          </View>
        )}
        <TouchableOpacity style={styles.statsStrip} activeOpacity={0.85} onPress={() => router.push('/leaderboard')} accessibilityLabel="Open leaderboard">
          <View style={styles.statItem}>
            <View style={[styles.statIcon, { backgroundColor: 'rgba(249,115,22,0.22)' }]}><Ionicons name="trophy" size={14} color={Brand.heroAccent} /></View>
            <View>
              <Text style={styles.statValue} numberOfLines={1}>{rank?.rank ? `#${rank.rank}` : '—'}</Text>
              <Text style={styles.statLabel}>{rank?.rank ? 'Rank' : 'Unranked'}</Text>
            </View>
          </View>
          <View style={styles.statDivider} />
          <View style={styles.statItem}>
            <View style={[styles.statIcon, { backgroundColor: 'rgba(165,180,252,0.22)' }]}><Ionicons name="flash" size={14} color="#C7D2FE" /></View>
            <View>
              <Text style={styles.statValue} numberOfLines={1}>{myPoints ?? rank?.points ?? 0}</Text>
              <Text style={styles.statLabel}>Points</Text>
            </View>
          </View>
          <View style={styles.statDivider} />
          <View style={styles.statItem}>
            <View style={[styles.statIcon, { backgroundColor: 'rgba(74,222,128,0.20)' }]}><Ionicons name="calendar" size={14} color="#86EFAC" /></View>
            <View>
              <Text style={styles.statValue} numberOfLines={1}>{registrations.length}</Text>
              <Text style={styles.statLabel}>Joined</Text>
            </View>
          </View>
          <Ionicons name="chevron-forward" size={16} color={Brand.heroTextMuted} />
        </TouchableOpacity>
      </LinearGradient>

      {/* ---------- Up Next (hidden when nothing is coming up) ---------- */}
      {upNext && (
        <View style={styles.section}>
          <SectionHeader title="Up Next" action="My events" onAction={() => router.push('/registeredEvents')} />
          <TouchableOpacity style={styles.upNextCard} activeOpacity={0.88} onPress={() => openEvent(upNext.eventId)}>
            <LinearGradient colors={DeepGradient} style={styles.dateTile}>
              <Text style={styles.dateTileMonth}>{upNextStart ? upNextStart.toLocaleDateString('en-IN', { month: 'short' }).toUpperCase() : 'TBA'}</Text>
              <Text style={styles.dateTileDay}>{upNextStart ? upNextStart.getDate() : '–'}</Text>
            </LinearGradient>
            <View style={styles.upNextBody}>
              <Text style={styles.upNextName} numberOfLines={1}>{upNext.eventName}</Text>
              <Text style={styles.upNextMetaText} numberOfLines={1}>
                {upNextStart ? `${formatTime(upNextStart)}${upNextEnd ? ` – ${formatTime(upNextEnd)}` : ''}` : ''}
                {upNextStart && upNext.location ? ' · ' : ''}
                {upNext.location || ''}
              </Text>
              {upNextStatus?.text ? (
                <View style={[styles.statusPill, upNextStatus.live ? styles.statusLive : styles.statusSoon]}>
                  {upNextStatus.live ? <View style={styles.liveDot} /> : <Ionicons name="time-outline" size={11} color={Brand.accentText} />}
                  <Text style={[styles.statusText, { color: upNextStatus.live ? Brand.success : Brand.accentText }]}>
                    {upNextStatus.live ? `LIVE · ${upNextStatus.text}` : upNextStatus.text}
                  </Text>
                </View>
              ) : null}
            </View>
            <Ionicons name="chevron-forward" size={16} color={Brand.placeholder} />
          </TouchableOpacity>
        </View>
      )}

      {/* ---------- Featured events ---------- */}
      {(loadingFeatured || featuredEvents.length > 0) && (
        <View style={styles.section}>
          <SectionHeader title="Featured Events" action="All events" onAction={() => router.push('/events')} />
          {loadingFeatured ? (
            <ActivityIndicator color={Brand.primary} style={{ height: 180 }} />
          ) : (
            <FlatList
              data={featuredEvents}
              renderItem={renderFeaturedEvent}
              keyExtractor={(item) => item.id}
              horizontal
              showsHorizontalScrollIndicator={false}
              snapToInterval={CARD_WIDTH + 14}
              decelerationRate="fast"
              contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 6 }}
              onMomentumScrollEnd={(ev) => setFeaturedIndex(Math.round(ev.nativeEvent.contentOffset.x / (CARD_WIDTH + 14)))}
            />
          )}
          {!loadingFeatured && featuredEvents.length > 1 && (
            <View style={styles.dots}>
              {featuredEvents.map((e, i) => (
                <View key={e.id} style={[styles.dot, i === activeFeatured && styles.dotActive]} />
              ))}
            </View>
          )}
        </View>
      )}

      {/* ---------- Quick actions ---------- */}
      <View style={styles.quickActions}>
        {quickActions.map((a) => (
          <TouchableOpacity key={a.label} style={styles.quickAction} activeOpacity={0.8} onPress={() => router.push(a.href)}>
            <View style={[styles.quickIcon, { backgroundColor: a.bg }]}><Ionicons name={a.icon} size={22} color={a.color} /></View>
            <Text style={styles.quickLabel} numberOfLines={1}>{a.label}</Text>
          </TouchableOpacity>
        ))}
      </View>

      {/* ---------- Announcements (live) ---------- */}
      <View style={styles.section}>
        <SectionHeader
          title={unreadCount ? `Announcements · ${unreadCount} new` : 'Announcements'}
          action={canPost ? 'Post' : 'See all'}
          icon={canPost ? 'add-circle-outline' : null}
          onAction={() => router.push(canPost ? { pathname: '/announcements', params: { compose: '1' } } : '/announcements')}
        />
        <View style={styles.padded}>
          {loadingAnnouncements ? (
            <View style={[styles.emptyCard, styles.centerBox, { marginHorizontal: 0 }]}><ActivityIndicator color={Brand.primary} /></View>
          ) : announcements.length ? (
            <>
              {announcements.slice(0, 3).map((a) => (
                <AnnouncementCard key={a.id} item={a} now={now} compact unread={isUnread(a, now)} onPress={() => openFeedItem(a)} />
              ))}
              {announcements.length > 3 && (
                <TouchableOpacity style={styles.seeAllRow} onPress={() => router.push('/announcements')}>
                  <Text style={styles.sectionActionText}>See all {announcements.length} announcements</Text>
                  <Ionicons name="chevron-forward" size={14} color={Brand.primary} />
                </TouchableOpacity>
              )}
            </>
          ) : (
            <View style={[styles.emptyCard, { marginHorizontal: 0 }]}>
              <View style={styles.emptyIcon}><Ionicons name="megaphone-outline" size={20} color={Brand.primary} /></View>
              <View style={{ flex: 1 }}>
                <Text style={styles.emptyTitle}>No announcements yet</Text>
                <Text style={styles.emptyText}>{canPost ? 'Share news with your members.' : 'Updates from organisers appear here instantly.'}</Text>
              </View>
            </View>
          )}
        </View>
      </View>

      {/* ---------- My events ---------- */}
      {myEvents.length > 0 && (
        <View style={styles.section}>
          <SectionHeader title="My Events" action="See all" onAction={() => router.push('/registeredEvents')} />
          <FlatList
            data={myEvents}
            renderItem={renderMyEvent}
            keyExtractor={(item) => item.id}
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ paddingHorizontal: 20, paddingVertical: 4 }}
          />
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Brand.canvas },
  padded: { paddingHorizontal: 20 },
  centerBox: { justifyContent: 'center', alignItems: 'center', minHeight: 90 },

  // Header
  header: { paddingHorizontal: 20, paddingTop: 56, paddingBottom: 22, borderBottomLeftRadius: 28, borderBottomRightRadius: 28, overflow: 'hidden' },
  headerGlow: { position: 'absolute', top: -80, right: -60, width: 220, height: 220, borderRadius: 110, backgroundColor: 'rgba(249,115,22,0.14)' },
  headerRow: { flexDirection: 'row', alignItems: 'center' },
  avatar: { width: 46, height: 46, borderRadius: 23, backgroundColor: 'rgba(255,255,255,0.14)', borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.28)', alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: Brand.heroText, fontSize: 19, fontWeight: '800' },
  greetingSmall: { fontSize: 13, color: Brand.heroTextMuted, fontWeight: '600' },
  greeting: { fontSize: 23, fontWeight: '800', color: Brand.heroText, letterSpacing: -0.4, marginTop: 1 },
  iconButton: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.12)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.16)' },
  badge: { position: 'absolute', top: -4, right: -4, minWidth: 19, height: 19, borderRadius: 10, paddingHorizontal: 4, backgroundColor: Brand.error, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: Brand.hero },
  badgeText: { color: Brand.onPrimary, fontSize: 9.5, fontWeight: '800' },
  orgChip: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', maxWidth: '100%', marginTop: 14, paddingHorizontal: 10, paddingVertical: 5, borderRadius: Radius.pill, backgroundColor: 'rgba(255,255,255,0.10)' },
  orgChipText: { color: Brand.heroText, fontSize: 12.5, fontWeight: '600', marginLeft: 6, flexShrink: 1 },

  // Stats strip (rank · points · joined) inside the header
  statsStrip: { flexDirection: 'row', alignItems: 'center', marginTop: 16, paddingVertical: 10, paddingHorizontal: 12, borderRadius: Radius.lg, backgroundColor: 'rgba(255,255,255,0.10)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.16)' },
  statItem: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 },
  statIcon: { width: 28, height: 28, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  statValue: { fontSize: 16, fontWeight: '800', color: Brand.heroText, letterSpacing: -0.2 },
  statLabel: { fontSize: 10.5, fontWeight: '600', color: Brand.heroTextMuted, marginTop: -1 },
  statDivider: { width: 1, height: 28, backgroundColor: 'rgba(255,255,255,0.16)', marginHorizontal: 8 },

  // Sections
  section: { marginTop: 24 },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, marginBottom: 12 },
  sectionTitle: { fontSize: 18, fontWeight: '800', color: Brand.text, letterSpacing: -0.3 },
  sectionAction: { flexDirection: 'row', alignItems: 'center' },
  sectionActionText: { color: Brand.primary, fontWeight: '700', fontSize: 13.5 },
  seeAllRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingVertical: 6 },

  // Up Next
  upNextCard: { flexDirection: 'row', alignItems: 'center', marginHorizontal: 20, padding: 10, borderRadius: Radius.lg, backgroundColor: Brand.surface, borderWidth: 1, borderColor: Brand.border, ...Shadow.sm },
  dateTile: { width: 48, height: 54, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  dateTileMonth: { color: Brand.heroAccent, fontSize: 10, fontWeight: '800', letterSpacing: 0.8 },
  dateTileDay: { color: Brand.heroText, fontSize: 20, fontWeight: '800', marginTop: -2 },
  upNextBody: { flex: 1, marginHorizontal: 12 },
  upNextName: { fontSize: 15, fontWeight: '800', color: Brand.text, letterSpacing: -0.2 },
  upNextMetaText: { fontSize: 12, color: Brand.textMuted, marginTop: 2 },
  statusPill: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', paddingHorizontal: 7, paddingVertical: 2, borderRadius: Radius.pill, marginTop: 5 },
  statusLive: { backgroundColor: Brand.successSoft },
  statusSoon: { backgroundColor: Brand.accentSoft },
  statusText: { fontSize: 10.5, fontWeight: '800', marginLeft: 4 },
  liveDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: Brand.success },

  // Empty states
  emptyCard: { flexDirection: 'row', alignItems: 'center', marginHorizontal: 20, padding: 14, borderRadius: Radius.lg, backgroundColor: Brand.surface, borderWidth: 1, borderColor: Brand.border, borderStyle: 'dashed' },
  emptyIcon: { width: 40, height: 40, borderRadius: 12, backgroundColor: Brand.primarySoft, alignItems: 'center', justifyContent: 'center', marginRight: 12 },
  emptyTitle: { fontSize: 14.5, fontWeight: '700', color: Brand.text },
  emptyText: { fontSize: 12.5, color: Brand.textSubtle, marginTop: 2 },

  // Quick actions
  quickActions: { flexDirection: 'row', marginHorizontal: 20, marginTop: 24, padding: 10, borderRadius: Radius.lg, backgroundColor: Brand.surface, borderWidth: 1, borderColor: Brand.border, ...Shadow.sm },
  quickAction: { flex: 1, alignItems: 'center', paddingVertical: 6 },
  quickIcon: { width: 48, height: 48, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  quickLabel: { marginTop: 7, fontWeight: '700', fontSize: 12, color: Brand.text },

  // Featured
  featuredCard: { width: CARD_WIDTH, height: 210, borderRadius: Radius.xl, marginRight: 14, overflow: 'hidden', justifyContent: 'space-between', backgroundColor: Brand.hero, ...Shadow.md },
  featuredCardImage: { ...StyleSheet.absoluteFillObject, width: '100%', height: '100%' },
  featuredTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', padding: 12 },
  featuredBadge: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: Brand.accent, paddingHorizontal: 9, paddingVertical: 4, borderRadius: Radius.pill },
  featuredBadgeText: { color: Brand.onPrimary, fontSize: 10, fontWeight: '800', letterSpacing: 1 },
  featuredLiveDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#fff' },
  featuredDate: { backgroundColor: 'rgba(255,255,255,0.95)', borderRadius: Radius.md, paddingHorizontal: 10, paddingVertical: 5, alignItems: 'center', minWidth: 46 },
  featuredDateMonth: { fontSize: 10, fontWeight: '800', color: Brand.accentText, letterSpacing: 0.8 },
  featuredDateDay: { fontSize: 18, fontWeight: '800', color: Brand.text, marginTop: -1 },
  featuredCardBody: { padding: 14, paddingTop: 0 },
  featuredCategory: { fontSize: 10.5, fontWeight: '800', color: 'rgba(255,255,255,0.75)', letterSpacing: 1.2, marginBottom: 3 },
  featuredCardTitle: { fontSize: 20, fontWeight: '800', color: '#FFFFFF', letterSpacing: -0.3 },
  featuredCardTagline: { fontSize: 13, color: 'rgba(255,255,255,0.85)', marginTop: 2 },
  featuredMetaRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 8 },
  featuredMeta: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  featuredMetaText: { fontSize: 12, color: 'rgba(255,255,255,0.9)', fontWeight: '600', flexShrink: 1 },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 6, marginTop: 10 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: Brand.border },
  dotActive: { width: 18, backgroundColor: Brand.primary },

  // My events
  myEventCard: { width: 150, backgroundColor: Brand.surface, padding: 12, borderRadius: Radius.lg, marginRight: 12, borderWidth: 1, borderColor: Brand.border, ...Shadow.sm },
  myEventTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
  myEventIcon: { width: 30, height: 30, borderRadius: 10, backgroundColor: Brand.primarySoft, alignItems: 'center', justifyContent: 'center' },
  liveDotSmall: { width: 8, height: 8, borderRadius: 4, backgroundColor: Brand.success },
  myEventTitle: { fontWeight: '700', fontSize: 14, color: Brand.text, minHeight: 36 },
  myEventDate: { fontSize: 12, color: Brand.textSubtle, marginTop: 6, fontWeight: '600' },
});
