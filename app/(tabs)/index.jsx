// app/(tabs)/index.jsx — Home dashboard.
//
// "Soft glass" look: pastel gradient canvas, see-through violet cards, arch-shaped featured posters.
// Layout (top → bottom):
//   header (avatar, greeting, search + bell) → featured events (arch carousel)
//   → Up next (only when something is coming up) → quick actions
//   → live announcements → my events (arch thumbnails)
// Rank and points live on the Profile tab and the Leaderboard.
// Everything is live (onSnapshot): featuring an event, new announcements, new points and
// registrations show up instantly without reopening the app.
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Dimensions, FlatList, ScrollView, StyleSheet, Text, TouchableOpacity, View, Platform } from 'react-native';
import AnnouncementCard from '../../components/AnnouncementCard';
import FeaturedEventCard from '../../components/FeaturedEventCard';
import { ProfileAvatar } from '../../components/ProfilePhoto';
import { Brand, Radius } from '../../constants/brand';
import { toDate } from '../../constants/rewards';
import { canCreateEvents } from '../../constants/roles';
import { useAuth } from '../../context/Authcontext';
import { db } from '../../firebaseConfig';
import useNow from '../../hooks/useNow';
import { useAnnouncementFeed } from '../../lib/announcementFeed';
import { useMyRegistrations } from '../../lib/registrations';
import { canPostAnnouncements } from '../../lib/announcements';
import { useReadState } from '../../lib/readState';

const { width } = Dimensions.get('window');
const CARD_WIDTH = Math.min(width * 0.74, 320);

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

// Featured events that should be on screen right now: not ended, live ones first,
// then the soonest to start.
const visibleFeatured = (events, now) => events
  .map((e) => ({ e, start: toDate(e.startDate)?.getTime() || 0, end: toDate(e.endDate)?.getTime() || 0 }))
  .filter(({ end }) => !end || end > now)
  .map((x) => ({ ...x, live: x.start <= now }))
  .sort((a, b) => (Number(b.live) - Number(a.live)) || (a.live ? a.end - b.end : a.start - b.start))
  .slice(0, FEATURED_MAX)
  .map(({ e, live }) => ({ ...e, _live: live }));

// Dashboard palette (soft glass).
const C = {
  ink: '#1F1A3D',
  muted: '#6B6785',
  subtle: '#8A86A0',
  violet: Brand.primary,
  glass: 'rgba(255,255,255,0.72)',
  glassBorder: 'rgba(255,255,255,0.95)',
  // See-through violet tint (no white fill) for the header buttons and cards.
  tint: 'rgba(124,108,230,0.08)',
  tintBorder: 'rgba(124,108,230,0.20)',
};
const GLASS_SHADOW = { shadowColor: '#5B3FD9', shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.08, shadowRadius: 14, elevation: 2 };

// Soft violet tile with the event's icon (Team / Individual).
const EventIcon = ({ type, size = 26, style, faded }) => (
  <LinearGradient colors={faded ? ['#ECEAF2', '#DEDAE8'] : ['#EDE9FE', '#DDD6FE']} style={[style, styles.iconTile]}>
    <Ionicons name={type === 'Team' ? 'people' : 'calendar'} size={size} color={faded ? C.subtle : C.violet} />
  </LinearGradient>
);

const SectionHeader = ({ title, action, onAction, icon }) => (
  <View style={styles.sectionHeader}>
    <Text style={styles.sectionTitle}>{title}</Text>
    {action ? (
      <TouchableOpacity style={styles.sectionAction} onPress={onAction} hitSlop={8}>
        {icon && <Ionicons name={icon} size={15} color={C.violet} style={{ marginRight: 3 }} />}
        <Text style={styles.sectionActionText}>{action}</Text>
        {!icon && <Ionicons name="chevron-forward" size={14} color={C.violet} />}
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

  const [featuredRaw, setFeaturedRaw] = useState([]);
  const [featuredIndex, setFeaturedIndex] = useState(0);
  const [loadingFeatured, setLoadingFeatured] = useState(true);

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

  // All of my registrations — my own and my teams'. "Up Next" and the "Joined" count
  // are derived from it on the device.
  const { items: registrations } = useMyRegistrations(uid);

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
    const all = [...upcoming, ...ended];
    return Platform.OS === 'web' ? all : all.slice(0, 8); // the website shows them in pages
  }, [registrations, upcoming, now]);

  // Bell badge = unread announcements (synced across devices, see lib/readState.js).
  const unreadCount = announcements.filter((a) => isUnread(a, now)).length;
  const openFeedItem = (a) => {
    markRead(a.id, announcements.map((x) => x.id));
    if (a.link) router.push(a.link);
    else if (a.kind === 'invite') router.push('/myTeams');
    else if (a.openCertificates) router.push('/myCertificates');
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

  const renderFeaturedEvent = ({ item }) => (
    <FeaturedEventCard item={item} width={CARD_WIDTH} onPress={() => openEvent(item.id)} />
  );

  const renderMyEvent = ({ item }) => {
    const st = eventStatus(item, now);
    const start = toDate(item.eventStartDate);
    return (
      <TouchableOpacity style={[styles.myEventCard, st.ended && styles.ended]} activeOpacity={0.85} onPress={() => openEvent(item.eventId)}>
        <View style={styles.myEventArch}>
          <EventIcon type={item.type} faded={st.ended} style={styles.myEventImage} />
          {st.live && <View style={styles.liveDotSmall} />}
        </View>
        <Text style={styles.myEventTitle} numberOfLines={1}>{item.eventName}</Text>
        <Text style={[styles.myEventDate, st.live && { color: Brand.success }, !st.live && !st.ended && { color: C.violet }]} numberOfLines={1}>
          {st.live ? 'Happening now' : st.ended ? 'Ended' : start ? start.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : 'Date TBA'}
        </Text>
      </TouchableOpacity>
    );
  };

  // Website: same data and actions, drawn for wide screens (see web/).
  if (Platform.OS === 'web') {
    const HomeWeb = require('../../web/Home').default;
    return (
      <HomeWeb
        user={user} now={now} greeting={`${greetingFor(new Date(now).getHours())}, ${firstName}`}
        featured={featuredEvents} loadingFeatured={loadingFeatured}
        upNext={upNext} upNextStatus={upNextStatus} myEvents={myEvents} eventStatus={eventStatus}
        announcements={announcements} loadingAnnouncements={loadingAnnouncements}
        isUnread={isUnread} unreadCount={unreadCount} openFeedItem={openFeedItem} canPost={canPost}
      />
    );
  }

  return (
    <View style={styles.container}>
      {/* Pastel canvas: lavender → pink → soft blue, with a peach glow top-right. */}
      <LinearGradient colors={['#ECE6FF', '#F6E8F3', '#F1E8FA', '#E3ECFF']} locations={[0, 0.35, 0.65, 1]} style={StyleSheet.absoluteFill} pointerEvents="none" />
      <LinearGradient colors={['rgba(255,212,192,0.8)', 'rgba(255,212,192,0)']} start={{ x: 1, y: 0 }} end={{ x: 0.35, y: 0.3 }} style={StyleSheet.absoluteFill} pointerEvents="none" />

      <ScrollView contentContainerStyle={{ paddingBottom: 36 }} showsVerticalScrollIndicator={false}>
        {/* ---------- Header ---------- */}
        <View style={styles.header}>
          <TouchableOpacity onPress={() => router.push('/profile')} activeOpacity={0.85} accessibilityLabel="Your profile">
            <ProfileAvatar user={user} size={46} style={styles.avatar} textStyle={styles.avatarText} />
          </TouchableOpacity>
          <View style={{ flex: 1, marginLeft: 12 }}>
            <Text style={styles.greetingSmall}>{greetingFor(new Date(now).getHours())}</Text>
            <Text style={styles.greeting} numberOfLines={1}>{firstName} 👋</Text>
          </View>
          <TouchableOpacity style={[styles.iconButton, { marginRight: 10 }]} onPress={openSearch} accessibilityRole="search" accessibilityLabel="Search events">
            <Ionicons name="search-outline" size={20} color={C.ink} />
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.iconButton}
            onPress={() => router.push('/announcements')}
            accessibilityLabel={unreadCount ? `Announcements, ${unreadCount} unread` : 'Announcements'}
          >
            <Ionicons name={unreadCount ? 'notifications' : 'notifications-outline'} size={20} color={C.ink} />
            {unreadCount > 0 && (
              <View style={styles.badge}><Text style={styles.badgeText}>{unreadCount > 99 ? '99+' : unreadCount}</Text></View>
            )}
          </TouchableOpacity>
        </View>

        {/* ---------- Featured events ---------- */}
        {(loadingFeatured || featuredEvents.length > 0) && (
          <View style={styles.sectionFirst}>
            <SectionHeader title="Featured events" action="All events" onAction={() => router.push('/events')} />
            {loadingFeatured ? (
              <ActivityIndicator color={C.violet} style={{ height: 200 }} />
            ) : (
              <FlatList
                data={featuredEvents}
                renderItem={renderFeaturedEvent}
                keyExtractor={(item) => item.id}
                horizontal
                showsHorizontalScrollIndicator={false}
                snapToInterval={CARD_WIDTH + 14}
                decelerationRate="fast"
                contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 4, paddingBottom: 14 }}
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

        {/* ---------- Up next (hidden when nothing is coming up) ---------- */}
        {upNext && (
          <View style={styles.section}>
            <SectionHeader title="Up next" action="My events" onAction={() => router.push('/registeredEvents')} />
            <TouchableOpacity style={styles.upNextCard} activeOpacity={0.88} onPress={() => openEvent(upNext.eventId)}>
              <View>
                <EventIcon type={upNext.type} size={24} style={styles.upNextImage} />
                <View style={styles.upNextDate}>
                  <Text style={styles.upNextDateText}>
                    {upNextStart ? upNextStart.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : 'TBA'}
                  </Text>
                </View>
              </View>
              <View style={styles.upNextBody}>
                <Text style={styles.upNextName} numberOfLines={1}>{upNext.eventName}</Text>
                <Text style={styles.upNextMetaText} numberOfLines={1}>
                  {upNextStart ? `${formatTime(upNextStart)}${upNextEnd ? ` – ${formatTime(upNextEnd)}` : ''}` : ''}
                  {upNextStart && upNext.location ? ' · ' : ''}
                  {upNext.location || ''}
                </Text>
                {upNextStatus?.text ? (
                  <View style={styles.statusRow}>
                    {upNextStatus.live ? <View style={styles.liveDot} /> : <Ionicons name="time-outline" size={13} color={C.violet} />}
                    <Text style={[styles.statusText, { color: upNextStatus.live ? Brand.success : C.violet }]} numberOfLines={1}>
                      {upNextStatus.live ? `Live · ${upNextStatus.text}` : upNextStatus.text}
                    </Text>
                  </View>
                ) : null}
              </View>
            </TouchableOpacity>
          </View>
        )}

        {/* ---------- Quick actions ---------- */}
        <View style={styles.quickActions}>
          {quickActions.map((a) => (
            <TouchableOpacity key={a.label} style={styles.quickAction} activeOpacity={0.8} onPress={() => router.push(a.href)}>
              <View style={styles.quickIcon}><Ionicons name={a.icon} size={22} color={C.violet} /></View>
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
              <View style={[styles.emptyCard, styles.centerBox]}><ActivityIndicator color={C.violet} /></View>
            ) : announcements.length ? (
              <>
                {announcements.slice(0, 3).map((a) => (
                  <AnnouncementCard key={a.id} item={a} now={now} compact unread={isUnread(a, now)} onPress={() => openFeedItem(a)} />
                ))}
                {announcements.length > 3 && (
                  <TouchableOpacity style={styles.seeAllRow} onPress={() => router.push('/announcements')}>
                    <Text style={styles.sectionActionText}>See all {announcements.length} announcements</Text>
                    <Ionicons name="chevron-forward" size={14} color={C.violet} />
                  </TouchableOpacity>
                )}
              </>
            ) : (
              <View style={styles.emptyCard}>
                <View style={styles.emptyIcon}><Ionicons name="megaphone-outline" size={20} color={C.violet} /></View>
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
            <SectionHeader title="My events" action="See all" onAction={() => router.push('/registeredEvents')} />
            <FlatList
              data={myEvents}
              renderItem={renderMyEvent}
              keyExtractor={(item) => item.id}
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 2, paddingBottom: 8 }}
            />
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F1ECFB' },
  padded: { paddingHorizontal: 20 },
  centerBox: { justifyContent: 'center', alignItems: 'center', minHeight: 90 },
  iconTile: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  ended: { opacity: 0.45 },

  // Header
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingTop: 56 },
  avatar: { width: 46, height: 46, borderRadius: 23, backgroundColor: '#E4DEFF', borderWidth: 2.5, borderColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: C.violet, fontSize: 19, fontWeight: '800' },
  greetingSmall: { fontSize: 13, color: C.muted, fontWeight: '600' },
  greeting: { fontSize: 22, fontWeight: '800', color: C.ink, letterSpacing: -0.4, marginTop: 1 },
  iconButton: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', backgroundColor: C.tint, borderWidth: 1, borderColor: C.tintBorder },
  badge: { position: 'absolute', top: -3, right: -3, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4, backgroundColor: C.violet, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: '#FFFFFF' },
  badgeText: { color: '#FFFFFF', fontSize: 9.5, fontWeight: '800' },

  // Sections
  sectionFirst: { marginTop: 22 },
  section: { marginTop: 22 },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, marginBottom: 12 },
  sectionTitle: { fontSize: 18, fontWeight: '800', color: C.ink, letterSpacing: -0.3 },
  sectionAction: { flexDirection: 'row', alignItems: 'center' },
  sectionActionText: { color: C.violet, fontWeight: '700', fontSize: 13.5 },
  seeAllRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingVertical: 6 },

  // Featured carousel dots (the card itself is components/FeaturedEventCard.jsx)
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 6, marginTop: 2 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: 'rgba(91,63,217,0.2)' },
  dotActive: { width: 18, backgroundColor: C.violet },

  // Up next
  upNextCard: { flexDirection: 'row', alignItems: 'center', marginHorizontal: 20, padding: 10, borderRadius: 22, backgroundColor: C.tint, borderWidth: 1, borderColor: C.tintBorder },
  upNextImage: { width: 68, height: 68, borderRadius: 16 },
  upNextDate: { position: 'absolute', bottom: 5, left: 5, right: 5, alignItems: 'center', backgroundColor: C.violet, borderRadius: Radius.pill, paddingVertical: 2 },
  upNextDateText: { fontSize: 10, fontWeight: '800', color: '#FFFFFF' },
  upNextBody: { flex: 1, marginHorizontal: 12 },
  upNextName: { fontSize: 15.5, fontWeight: '800', color: C.ink, letterSpacing: -0.2 },
  upNextMetaText: { fontSize: 12, color: C.muted, marginTop: 3 },
  statusRow: { flexDirection: 'row', alignItems: 'center', marginTop: 5 },
  statusText: { fontSize: 12, fontWeight: '700', marginLeft: 4, flexShrink: 1 },
  liveDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: Brand.success },

  // Quick actions: four glass circles
  quickActions: { flexDirection: 'row', marginHorizontal: 12, marginTop: 22 },
  quickAction: { flex: 1, alignItems: 'center', paddingVertical: 4 },
  quickIcon: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', backgroundColor: C.glass, borderWidth: 1, borderColor: C.glassBorder, ...GLASS_SHADOW },
  quickLabel: { marginTop: 7, fontWeight: '600', fontSize: 12, color: C.ink },

  // Empty states
  emptyCard: { flexDirection: 'row', alignItems: 'center', padding: 14, borderRadius: 20, backgroundColor: C.tint, borderWidth: 1, borderColor: C.tintBorder },
  emptyIcon: { width: 40, height: 40, borderRadius: 13, backgroundColor: Brand.primarySoft, alignItems: 'center', justifyContent: 'center', marginRight: 12 },
  emptyTitle: { fontSize: 14.5, fontWeight: '700', color: C.ink },
  emptyText: { fontSize: 12.5, color: C.muted, marginTop: 2 },

  // My events: arch thumbnails
  myEventCard: { width: 108, marginRight: 14, alignItems: 'center' },
  myEventArch: { width: 108, height: 124, padding: 5, borderTopLeftRadius: 54, borderTopRightRadius: 54, borderBottomLeftRadius: 22, borderBottomRightRadius: 22, backgroundColor: C.glass, borderWidth: 1, borderColor: C.glassBorder, ...GLASS_SHADOW },
  myEventImage: { width: '100%', height: '100%', borderTopLeftRadius: 49, borderTopRightRadius: 49, borderBottomLeftRadius: 18, borderBottomRightRadius: 18, overflow: 'hidden' },
  liveDotSmall: { position: 'absolute', top: 14, right: 18, width: 10, height: 10, borderRadius: 5, backgroundColor: Brand.success, borderWidth: 2, borderColor: '#FFFFFF' },
  myEventTitle: { fontWeight: '700', fontSize: 13, color: C.ink, marginTop: 10, textAlign: 'center' },
  myEventDate: { fontSize: 12, color: C.subtle, marginTop: 2, fontWeight: '600' },
});
