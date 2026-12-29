import { useEffect, useState } from 'react';
import { A, Btn, Card, Chip, Empty, EventCard, Grid, Loading, MONTHS, Page, Pager, Poster, Split, TextLink, usePages, whenText } from './kit';
import { toDate } from '../constants/rewards';
import { timeAgo } from '../lib/announcements';

export default function HomeWeb({ user, now, greeting, featured, loadingFeatured, upNext, upNextStatus, announcements, loadingAnnouncements, isUnread, openFeedItem, myEvents, eventStatus, canPost, unreadCount }) {
  const [slide, setSlide] = useState(0);
  const [paused, setPaused] = useState(false);
  const count = featured.length;
  useEffect(() => {
    if (count < 2 || paused) return undefined;
    const t = setInterval(() => setSlide((s) => (s + 1) % count), 7000);
    return () => clearInterval(t);
  }, [count, paused]);
  const lead = featured[Math.min(slide, count - 1)];
  const more = featured.filter((e) => e.id !== lead?.id).slice(0, 6);
  const start = toDate(upNext?.eventStartDate);
  const [shownEvents, pager] = usePages(myEvents, 5);

  // "Mr. Kamwal" → greet with the whole name, not just "Mr."
  const hello = /, (mr|mrs|ms|miss|dr|prof|er)\.?$/i.test(greeting) ? `${greeting.split(',')[0]}, ${user.fullName.trim()}` : greeting;

  const main = (
    <>
      {loadingFeatured ? <Card><Loading /></Card> : lead ? (
        <>
          <A href={`/event/${lead.id}`} className="w-hero" onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)} onFocus={() => setPaused(true)} onBlur={() => setPaused(false)}>
            <Poster event={lead} cols={14} />
            <div className="w-herotext">
              <Chip tone="white" icon="star">{lead._live ? 'Featured, live now' : 'Featured'}</Chip>
              <h2>{lead.title}</h2>
              <p>{[lead.tagline, whenText(lead.startDate), lead.location].filter(Boolean).join(' · ')}</p>
            </div>
          </A>
          {count > 1 ? <div className="w-dots">{featured.map((e, i) => <button key={e.id} type="button" aria-label={`Show ${e.title}`} aria-current={e.id === lead.id} onClick={() => setSlide(i)}><i /></button>)}</div> : null}
        </>
      ) : <Empty icon="compass" title="No featured events right now" text="Browse every upcoming event from your organisation and others."><Btn href="/events">Discover events</Btn></Empty>}
      {more.length ? (
        <>
          <div className="w-between"><h2>More featured events</h2><TextLink href="/events">All events</TextLink></div>
          <Grid min={250}>{more.map((e) => <EventCard key={e.id} event={e} now={now} />)}</Grid>
        </>
      ) : null}
      {myEvents.length ? (
        <Card title="My events" action={<TextLink href="/registeredEvents">See all</TextLink>}>
          <div className="w-list">
            {shownEvents.map((r) => {
              const st = eventStatus(r, now);
              return (
                <A key={r.id} href={`/event/${r.eventId}`} className="w-person" style={{ textDecoration: 'none', color: 'inherit' }}>
                  <div className="w-grow"><div className="w-strong">{r.eventName}</div><div className="w-sub">{[whenText(r.eventStartDate), r.location].filter(Boolean).join(' · ')}</div></div>
                  <Chip tone={st.live ? 'ok' : st.ended ? 'grey' : ''}>{st.live ? 'Happening now' : st.text || 'Upcoming'}</Chip>
                </A>
              );
            })}
          </div>
          <Pager {...pager} label="My events pages" />
        </Card>
      ) : null}
    </>
  );
  const side = (
    <>
      {upNext ? (
        <Card title="Up next" action={<TextLink href="/registeredEvents">My events</TextLink>}>
          <div className="w-person">
            {start ? <div className="w-datebox"><b>{MONTHS[start.getMonth()]}</b><strong>{start.getDate()}</strong></div> : null}
            <div className="w-grow"><div className="w-strong" style={{ fontSize: 17 }}>{upNext.eventName}</div><div className="w-sub">{upNextStatus?.live ? 'Live, ' : ''}{upNextStatus?.text}</div></div>
          </div>
          <div style={{ marginTop: 18 }}><Btn kind="s" icon="qr" full href={`/tickets/${upNext.id}`}>View ticket</Btn></div>
        </Card>
      ) : !user?.orgId ? (
        <Card title="Join your organisation"><p className="w-mut">Members can see their college’s own events and request new ones.</p><div style={{ marginTop: 16 }}><Btn kind="s" full icon="building" href="/joinOrganization">Join organisation</Btn></div></Card>
      ) : null}
      <Card title={unreadCount ? `Announcements, ${unreadCount} new` : 'Announcements'} action={<span style={{ display: 'flex', gap: 16 }}>{canPost ? <TextLink href="/announcements?compose=1">Post</TextLink> : null}<TextLink href="/announcements">See all</TextLink></span>}>
        {loadingAnnouncements ? <Loading /> : announcements.length ? (
          <div className="w-list">
            {announcements.slice(0, 3).map((a) => (
              <button key={a.id} type="button" onClick={() => openFeedItem(a)} style={{ display: 'block', width: '100%', background: 'none', borderWidth: '1px 0 0', textAlign: 'left', cursor: 'pointer', font: 'inherit', color: 'inherit' }}>
                <div style={{ display: 'flex', gap: 8, justifyContent: 'space-between', alignItems: 'flex-start' }}><span className="w-strong">{a.title}</span>{a.priority === 'important' ? <Chip tone="bad">Important</Chip> : isUnread(a, now) ? <Chip>New</Chip> : null}</div>
                {a.message ? <p className="w-mut w-clamp" style={{ fontSize: 14, marginTop: 5 }}>{a.message}</p> : null}
                <div className="w-sub" style={{ marginTop: 6 }}>{timeAgo(a.createdAt, now)}</div>
              </button>
            ))}
          </div>
        ) : <p className="w-mut">{canPost ? 'Share news with your members.' : 'Updates from organisers appear here.'}</p>}
      </Card>
    </>
  );
  return <Page title={hello} tabTitle="Home"><Split main={main} side={side} /></Page>;
}
