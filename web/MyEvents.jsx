import { Btn, Chip, Empty, Loading, Meta, Page, Pager, Poster, Row, Tabs, usePages, whenText } from './kit';
import { toDate } from '../constants/rewards';
import { joinLabel } from '../lib/registrations';

export default function MyEventsWeb({ items, loaded, filter, setFilter, filters, now, durationText }) {
  const [shown, pager] = usePages(items, 5, filter);
  return (
    <Page title="My events" sub="Everything you have registered for." stick={<Tabs value={filter} onChange={setFilter} options={filters} />}>
      {!loaded ? <Loading /> : !items.length ? (
        <Empty icon="calendar" title={filter === 'live' ? 'Nothing is live right now' : filter === 'expired' ? 'No events ended in the last 30 days' : 'No upcoming events'} text="Events you register for, alone or with a team, appear here."><Btn icon="compass" href="/events">Discover events</Btn></Empty>
      ) : (
        <div className="w-myevents">
          {shown.map((r) => {
            const start = toDate(r.eventStartDate);
            const end = toDate(r.eventEndDate);
            const live = start && start.getTime() <= now && (!end || end.getTime() > now);
            const ended = end && end.getTime() < now;
            return (
              <div key={r.id} className="w-rowcard">
                <Poster event={{ id: r.eventId, title: r.eventName }} cols={5} rows={3} />
                <div className="w-rowmain">
                  <Row gap={10}><h3>{r.eventName}</h3><Chip tone={live ? 'red' : ended ? 'grey' : ''}>{live ? (end ? `Live, ends in ${durationText(end.getTime() - now)}` : 'Live now') : ended ? 'Ended' : start ? `Starts in ${durationText(start.getTime() - now)}` : 'Date to be announced'}</Chip></Row>
                  <div className="w-metas">
                    <Meta icon="clock">{whenText(r.eventStartDate)}</Meta>
                    <Meta icon="pin">{r.location}</Meta>
                    <Meta icon={r.type === 'Team' ? 'users' : 'user'}>{r.joins ? r.joins.map(joinLabel).join(', ') : r.teamName ? `Team ${r.teamName}` : r.type === 'Team' ? 'Team' : 'Solo'}</Meta>
                  </div>
                </div>
                <Row><Btn kind="g" href={`/event/${r.eventId}`}>Details</Btn>{ended ? null : <Btn icon="qr" href={`/tickets/${r.id}`}>View ticket</Btn>}</Row>
              </div>
            );
          })}
          <Pager {...pager} label="My events pages" />
        </div>
      )}
    </Page>
  );
}
