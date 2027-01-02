// The frame around every page of the website: sidebar, top bar and (on small screens) a menu button.
import { usePathname, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { canApproveEvents, canCreateEvents, canReviewRequests, isOrgAdmin, isSysAdmin, roleMeta } from '../constants/roles';
import useNow from '../hooks/useNow';
import { useAnnouncementFeed } from '../lib/announcementFeed';
import { canManageDesigns } from '../lib/certificateTemplates';
import { isConversationUnread, useChatState, useConversations, visibleConversations } from '../lib/chat';
import { useMyCrewEvents } from '../lib/eventCrew';
import { useQueryCount } from '../lib/queries';
import { useReadState } from '../lib/readState';
import { photoUriOf } from '../components/ProfilePhoto';
import { A, Btn, Icon, Logo, Person, Search, SITE } from './kit';

const badge = (n) => (n > 99 ? '99+' : n);

// Which menu entry a page belongs to.
const SECTION = [
  [/^\/$/, '/'], [/^\/(events|event\/)/, '/events'], [/^\/(registeredEvents|tickets\/)/, '/registeredEvents'],
  [/^\/(myTeams|createTeam)/, '/myTeams'], [/^\/(messages|chat|newMessage)/, '/messages'], [/^\/myCertificates/, '/myCertificates'],
  [/^\/leaderboard/, '/leaderboard'], [/^\/announcements/, '/announcements'],
  [/^\/(manageEvents|participants|anchor|scanTickets|idCards|results)/, '/manageEvents'], [/^\/eventRequests/, '/eventRequests'],
  [/^\/certificateDesign/, '/certificateDesigns'], [/^\/(admin|createAccount)/, '/admin'], [/^\/organizations?(\/|$)/, 'org'], [/^\/(userQueries|query\/)/, '/userQueries'],
];

export default function Shell({ user, children }) {
  const router = useRouter();
  const pathname = usePathname();
  const now = useNow(60000);
  const uid = user?.uid;
  const [term, setTerm] = useState('');
  const [open, setOpen] = useState(false);
  const { items } = useConversations(uid);
  const chatState = useChatState(uid);
  const unreadChats = visibleConversations(items, chatState).filter((c) => !chatState.muted[c.id] && isConversationUnread(c, uid, chatState.reads)).length;
  const { items: news } = useAnnouncementFeed(user, now);
  const { isUnread } = useReadState(uid);
  const unreadNews = news.filter((a) => isUnread(a, now)).length;
  const role = user?.role;
  const queryCount = useQueryCount(user); // new queries (System Admin) / unread answers (everyone else)
  const staff = canCreateEvents(role);
  const crew = useMyCrewEvents(staff ? null : user).events.length > 0;
  const current = SECTION.find(([re]) => re.test(pathname))?.[1];

  useEffect(() => {
    const esc = (e) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, []);

  const link = (icon, label, href, count = 0, key = href) => (
    <A key={href} href={href} className="w-nav" aria-current={current === key ? 'page' : undefined} onClick={() => setOpen(false)}>
      <Icon n={icon} /><span>{label}</span>{count ? <span className="w-badge">{badge(count)}</span> : null}
    </A>
  );
  const run = [
    staff || crew ? link('grid', 'Manage events', '/manageEvents') : null,
    canReviewRequests(role) ? link('inbox', 'Event requests', '/eventRequests') : user?.orgId ? link('inbox', 'My event requests', '/eventRequests') : null,
    canManageDesigns(user) ? link('brush', 'Certificate designs', '/certificateDesigns') : null,
  ].filter(Boolean);
  const admin = [
    canApproveEvents(role) ? link('shield', 'Admin panel', '/admin') : null,
    isSysAdmin(role) ? link('building', 'Organisations', '/organizations', 0, 'org') : null,
    isSysAdmin(role) ? link('help', 'User queries', '/userQueries', queryCount) : null,
    isOrgAdmin(role) && user?.orgId ? link('building', 'My organisation', `/organization/${user.orgId}`, 0, 'org') : null,
  ].filter(Boolean);
  const search = () => {
    const q = term.trim();
    router.push(q ? { pathname: '/events', params: { q } } : '/events');
    setTerm('');
  };

  return (
    <div className="w-app" data-menu={open ? 'open' : 'closed'}>
      <aside className="w-aside" aria-label="Main menu">
        <A href="/" className="w-brand" onClick={() => setOpen(false)}><Logo />{SITE}</A>
        {link('home', 'Home', '/')}
        {link('compass', 'Discover', '/events')}
        {link('calendar', 'My events', '/registeredEvents')}
        {link('users', 'My teams', '/myTeams')}
        {link('chat', 'Messages', '/messages', unreadChats)}
        {link('award', 'Certificates', '/myCertificates')}
        {link('trophy', 'Leaderboard', '/leaderboard')}
        {link('bell', 'Announcements', '/announcements', unreadNews)}
        {run.length ? <div className="w-navlabel">Run events</div> : null}{run}
        {admin.length ? <div className="w-navlabel">Administration</div> : null}{admin}
        <div style={{ paddingTop: 20 }}>
          {staff || user?.orgId
            ? <Btn icon="plus" full href="/organizeEvent" onClick={() => setOpen(false)}>{staff ? 'Create event' : 'Request an event'}</Btn>
            : <Btn icon="building" kind="s" full href="/joinOrganization">Join organisation</Btn>}
        </div>
      </aside>
      <button type="button" className="w-shade" aria-label="Close menu" onClick={() => setOpen(false)} />
      <div className="w-body">
        <header className="w-top">
          <button type="button" className="w-btn w-btn-n w-iconbtn w-menubtn" aria-label="Open menu" onClick={() => setOpen(true)}><Icon n="menu" s={24} /></button>
          <div className="w-topgap" />
          <Search value={term} onChange={setTerm} onSubmit={search} placeholder="Search events" />
          <div className="w-topright">
            <A href="/announcements" className="w-bell" aria-label={unreadNews ? `Announcements, ${unreadNews} new` : 'Announcements'}>
              <Icon n="bell" />{unreadNews ? <span className="w-badge">{badge(unreadNews)}</span> : null}
            </A>
            <A href="/profile" className="w-me" aria-label={queryCount && !isSysAdmin(role) ? 'Your profile, new answer to your query' : 'Your profile'}>{queryCount && !isSysAdmin(role) ? <i className="w-medot" /> : null}<Person name={user?.fullName || 'My profile'} sub={staff ? roleMeta(role).label : user?.department || user?.orgName || ''} photo={photoUriOf(user)} /></A>
          </div>
        </header>
        <div className="w-content">{children}</div>
      </div>
    </div>
  );
}
