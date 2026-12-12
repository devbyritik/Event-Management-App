// app/(tabs)/index.jsx — Home dashboard.
//
// Layout (top → bottom):
//   header (greeting, organisation, search) → stats card (rank · points · events)
//   → Up Next → quick actions → live announcements → featured events → my events
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useFocusEffect, useRouter } from 'expo-router';
import { collection, limit, onSnapshot, query, where } from 'firebase/firestore';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Dimensions, FlatList, Image, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import AnnouncementCard from '../../components/AnnouncementCard';
import { Brand, DeepGradient, ImageScrimGradient, Radius, Shadow } from '../../constants/brand';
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
  const [featuredEvents, setFeaturedEvents] = useState([]);
  const [loadingFeatured, setLoadingFeatured] = useState(true);
  const [registrations, setRegistrations] = useState([]);
  const [regLoaded, setRegLoaded] = useState(false);

  // Posted announcements + automatic ones (starting soon / live / results).
  const { items: announcements, loading: loadingAnnouncements } = useAnnouncementFeed(user, now);
  const { isUnread, markRead } = useReadState(uid);

  // Featured events: public ones from every organisation + featured events of MY
  // organisation (which may be "members only"). Two queries so the security rules
  // can verify each one.
  useEffect(() => {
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
        setFeaturedEvents([...byId.values()].slice(0, 6));
        if (first) { first = false; done(); }
      }, (error) => {
        console.error(`Featured ${key} events error:`, error);
        if (first) { first = false; done(); }
      });
    };
    const unsubs = [listen('public', query(col, where('status', '==', 'approved'), where('isFeatured', '==', true), where('visibility', '==', 'public'), limit(6)))];
    if (myOrgId) unsubs.push(listen('mine', query(col, where('status', '==', 'approved'), where('isFeatured', '==', true), where('orgId', '==', myOrgId), limit(6))));
    return () => unsubs.forEach((u) => u());
  }, [myOrgId]);

  // All of my registrations (one simple query — no composite index needed).
  // "Up Next" and the "My Events" strip are both derived from it on the device.
  useEffect(() => {
    if (!uid) return undefined;
    const q = query(collection(db, 'registrations'), where('userId', '==', uid));
    return onSnapshot(q, (snap) => {
      setRegistrations(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
      setRegLoaded(true);
    }, (error) => {
      console.error('Registrations error:', error);
      setRegLoaded(true);
    });
  }, [uid]);

  useFocusEffect(useCallback(() => {
    if (!uid) return;
    getMyRank(uid).then(setRank).catch((e) => console.error('Rank error:', e));
  }, [uid]));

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

  const loadingReg = !!uid && !regLoaded;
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

  const renderFeaturedEvent = ({ item }) => (
    <TouchableOpacity activeOpacity={0.88} onPress={() => openEvent(item.id)} style={styles.featuredCard}>
      <EventImage uri={item.image} style={styles.featuredCardImage} />
      <LinearGradient colors={ImageScrimGradient} style={StyleSheet.absoluteFillObject} />
      <View style={styles.featuredBadge}>
        <Ionicons name="star" size={10} color={Brand.onPrimary} />
        <Text style={styles.featuredBadgeText}>FEATURED</Text>
      </View>
      <View style={styles.featuredCardBody}>
        <Text style={styles.featuredCardTitle} numberOfLines={1}>{item.title}</Text>
        {!!item.tagline && <Text style={styles.featuredCardTagline} numberOfLines={2}>{item.tagline}</Text>}
        {!!item.orgName && (
          <View style={styles.featuredOrg}>
            <Ionicons name="business-outline" size={11} color="rgba(255,255,255,0.8)" />
            <Text style={styles.featuredOrgText} numberOfLines={1}>{item.orgName}</Text>
          </View>
        )}
      </View>
    </TouchableOpacity>
  );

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
        <TouchableOpacity style={styles.searchPill} onPress={openSearch} activeOpacity={0.85} accessibilityRole="search">
          <Ionicons name="search-outline" size={18} color={Brand.heroTextMuted} />
          <Text style={styles.searchPillText}>Search events, venues, organisers…</Text>
        </TouchableOpacity>
      </LinearGradient>

      {/* ---------- Stats: rank · points · events ---------- */}
      <TouchableOpacity style={styles.statsCard} activeOpacity={0.9} onPress={() => router.push('/leaderboard')}>
        <View style={styles.stat}>
          <View style={[styles.statIcon, { backgroundColor: Brand.accentSoft }]}><Ionicons name="trophy" size={16} color={Brand.accent} /></View>
          <Text style={styles.statValue} numberOfLines={1}>{rank?.rank ? `#${rank.rank}` : '—'}</Text>
          <Text style={styles.statLabel}>{rank?.rank ? 'Your rank' : 'Unranked'}</Text>
        </View>
        <View style={styles.statDivider} />
        <View style={styles.stat}>
          <View style={[styles.statIcon, { backgroundColor: Brand.primarySoft }]}><Ionicons name="flash" size={16} color={Brand.primary} /></View>
          <Text style={styles.statValue} numberOfLines={1}>{rank?.points ?? 0}</Text>
          <Text style={styles.statLabel}>Points</Text>
        </View>
        <View style={styles.statDivider} />
        <View style={styles.stat}>
          <View style={[styles.statIcon, { backgroundColor: Brand.successSoft }]}><Ionicons name="calendar" size={16} color={Brand.success} /></View>
          <Text style={styles.statValue} numberOfLines={1}>{registrations.length}</Text>
          <Text style={styles.statLabel}>Joined</Text>
        </View>
      </TouchableOpacity>

      {/* ---------- Up Next ---------- */}
      <View style={styles.section}>
        <SectionHeader title="Up Next" action={registrations.length ? 'My events' : null} onAction={() => router.push('/registeredEvents')} />
        {loadingReg ? (
          <View style={[styles.upNextCard, styles.centerBox]}><ActivityIndicator color={Brand.primary} /></View>
        ) : upNext ? (
          <TouchableOpacity style={styles.upNextCard} activeOpacity={0.88} onPress={() => openEvent(upNext.eventId)}>
            <LinearGradient colors={DeepGradient} style={styles.dateTile}>
              <Text style={styles.dateTileMonth}>{upNextStart ? upNextStart.toLocaleDateString('en-IN', { month: 'short' }).toUpperCase() : 'TBA'}</Text>
              <Text style={styles.dateTileDay}>{upNextStart ? upNextStart.getDate() : '–'}</Text>
            </LinearGradient>
            <View style={styles.upNextBody}>
              {upNextStatus?.text ? (
                <View style={[styles.statusPill, upNextStatus.live ? styles.statusLive : styles.statusSoon]}>
                  {upNextStatus.live ? <View style={styles.liveDot} /> : <Ionicons name="time-outline" size={12} color={Brand.accentText} />}
                  <Text style={[styles.statusText, { color: upNextStatus.live ? Brand.success : Brand.accentText }]}>
                    {upNextStatus.live ? `LIVE · ${upNextStatus.text}` : upNextStatus.text}
                  </Text>
                </View>
              ) : null}
              <Text style={styles.upNextName} numberOfLines={2}>{upNext.eventName}</Text>
              {upNextStart && (
                <View style={styles.upNextMeta}>
                  <Ionicons name="time-outline" size={13} color={Brand.textSubtle} />
                  <Text style={styles.upNextMetaText} numberOfLines={1}>
                    {formatTime(upNextStart)}{upNextEnd ? ` – ${formatTime(upNextEnd)}` : ''}
                  </Text>
                </View>
              )}
              {!!upNext.location && (
                <View style={styles.upNextMeta}>
                  <Ionicons name="location-outline" size={13} color={Brand.textSubtle} />
                  <Text style={styles.upNextMetaText} numberOfLines={1}>{upNext.location}</Text>
                </View>
              )}
            </View>
            <Ionicons name="chevron-forward" size={18} color={Brand.placeholder} />
          </TouchableOpacity>
        ) : (
          <View style={styles.emptyCard}>
            <View style={styles.emptyIcon}><Ionicons name="calendar-clear-outline" size={20} color={Brand.primary} /></View>
            <View style={{ flex: 1 }}>
              <Text style={styles.emptyTitle}>Nothing coming up</Text>
              <Text style={styles.emptyText}>Register for an event and it will show here.</Text>
            </View>
            <TouchableOpacity style={styles.emptyButton} onPress={() => router.push('/events')}>
              <Text style={styles.emptyButtonText}>Explore</Text>
            </TouchableOpacity>
          </View>
        )}
      </View>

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
            />
          )}
        </View>
      )}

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
  header: { paddingHorizontal: 20, paddingTop: 56, paddingBottom: 64, borderBottomLeftRadius: 28, borderBottomRightRadius: 28, overflow: 'hidden' },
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
  searchPill: { flexDirection: 'row', alignItems: 'center', marginTop: 16, height: 46, borderRadius: 23, paddingHorizontal: 16, backgroundColor: 'rgba(255,255,255,0.12)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.18)' },
  searchPillText: { color: Brand.heroTextMuted, fontSize: 14.5, marginLeft: 10 },

  // Stats
  statsCard: { flexDirection: 'row', alignItems: 'center', marginHorizontal: 20, marginTop: -40, paddingVertical: 16, borderRadius: Radius.xl, backgroundColor: Brand.surface, ...Shadow.lg },
  stat: { flex: 1, alignItems: 'center', paddingHorizontal: 4 },
  statIcon: { width: 32, height: 32, borderRadius: 10, alignItems: 'center', justifyContent: 'center', marginBottom: 6 },
  statValue: { fontSize: 20, fontWeight: '800', color: Brand.text, letterSpacing: -0.3 },
  statLabel: { fontSize: 11.5, fontWeight: '600', color: Brand.textSubtle, marginTop: 1 },
  statDivider: { width: 1, height: 44, backgroundColor: Brand.border },

  // Sections
  section: { marginTop: 26 },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, marginBottom: 12 },
  sectionTitle: { fontSize: 18, fontWeight: '800', color: Brand.text, letterSpacing: -0.3 },
  sectionAction: { flexDirection: 'row', alignItems: 'center' },
  sectionActionText: { color: Brand.primary, fontWeight: '700', fontSize: 13.5 },
  seeAllRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingVertical: 6 },

  // Up Next
  upNextCard: { flexDirection: 'row', alignItems: 'center', marginHorizontal: 20, padding: 12, borderRadius: Radius.lg, backgroundColor: Brand.surface, borderWidth: 1, borderColor: Brand.border, ...Shadow.md },
  dateTile: { width: 62, height: 70, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  dateTileMonth: { color: Brand.heroAccent, fontSize: 11.5, fontWeight: '800', letterSpacing: 1 },
  dateTileDay: { color: Brand.heroText, fontSize: 26, fontWeight: '800', marginTop: -2 },
  upNextBody: { flex: 1, marginHorizontal: 12 },
  statusPill: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 3, borderRadius: Radius.pill, marginBottom: 5 },
  statusLive: { backgroundColor: Brand.successSoft },
  statusSoon: { backgroundColor: Brand.accentSoft },
  statusText: { fontSize: 11.5, fontWeight: '800', marginLeft: 4 },
  liveDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: Brand.success },
  upNextName: { fontSize: 16, fontWeight: '800', color: Brand.text, letterSpacing: -0.2 },
  upNextMeta: { flexDirection: 'row', alignItems: 'center', marginTop: 4 },
  upNextMetaText: { fontSize: 12.5, color: Brand.textMuted, marginLeft: 4, flexShrink: 1 },

  // Empty states
  emptyCard: { flexDirection: 'row', alignItems: 'center', marginHorizontal: 20, padding: 14, borderRadius: Radius.lg, backgroundColor: Brand.surface, borderWidth: 1, borderColor: Brand.border, borderStyle: 'dashed' },
  emptyIcon: { width: 40, height: 40, borderRadius: 12, backgroundColor: Brand.primarySoft, alignItems: 'center', justifyContent: 'center', marginRight: 12 },
  emptyTitle: { fontSize: 14.5, fontWeight: '700', color: Brand.text },
  emptyText: { fontSize: 12.5, color: Brand.textSubtle, marginTop: 2 },
  emptyButton: { marginLeft: 8, paddingHorizontal: 14, paddingVertical: 8, borderRadius: Radius.pill, backgroundColor: Brand.primary },
  emptyButtonText: { color: Brand.onPrimary, fontWeight: '700', fontSize: 13 },

  // Quick actions
  quickActions: { flexDirection: 'row', marginHorizontal: 20, marginTop: 22, padding: 10, borderRadius: Radius.lg, backgroundColor: Brand.surface, borderWidth: 1, borderColor: Brand.border, ...Shadow.sm },
  quickAction: { flex: 1, alignItems: 'center', paddingVertical: 6 },
  quickIcon: { width: 48, height: 48, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  quickLabel: { marginTop: 7, fontWeight: '700', fontSize: 12, color: Brand.text },

  // Featured
  featuredCard: { width: CARD_WIDTH, height: 190, borderRadius: Radius.xl, marginRight: 14, overflow: 'hidden', justifyContent: 'flex-end', backgroundColor: Brand.hero },
  featuredCardImage: { ...StyleSheet.absoluteFillObject, width: '100%', height: '100%' },
  featuredBadge: { position: 'absolute', top: 12, left: 12, flexDirection: 'row', alignItems: 'center', backgroundColor: Brand.accent, paddingHorizontal: 8, paddingVertical: 3, borderRadius: Radius.pill },
  featuredBadgeText: { color: Brand.onPrimary, fontSize: 10, fontWeight: '800', letterSpacing: 1, marginLeft: 4 },
  featuredCardBody: { padding: 14 },
  featuredCardTitle: { fontSize: 19, fontWeight: '800', color: '#FFFFFF', letterSpacing: -0.3 },
  featuredCardTagline: { fontSize: 13, color: 'rgba(255,255,255,0.85)', marginTop: 3, lineHeight: 18 },
  featuredOrg: { flexDirection: 'row', alignItems: 'center', marginTop: 6 },
  featuredOrgText: { fontSize: 11.5, color: 'rgba(255,255,255,0.8)', marginLeft: 4, fontWeight: '600', flexShrink: 1 },

  // My events
  myEventCard: { width: 150, backgroundColor: Brand.surface, padding: 12, borderRadius: Radius.lg, marginRight: 12, borderWidth: 1, borderColor: Brand.border, ...Shadow.sm },
  myEventTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
  myEventIcon: { width: 30, height: 30, borderRadius: 10, backgroundColor: Brand.primarySoft, alignItems: 'center', justifyContent: 'center' },
  liveDotSmall: { width: 8, height: 8, borderRadius: 4, backgroundColor: Brand.success },
  myEventTitle: { fontWeight: '700', fontSize: 14, color: Brand.text, minHeight: 36 },
  myEventDate: { fontSize: 12, color: Brand.textSubtle, marginTop: 6, fontWeight: '600' },
});
