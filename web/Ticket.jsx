import QRCode from 'react-native-qrcode-svg';
import { chosenActivities } from '../constants/eventMeta';
import { formatDateTime } from '../constants/rewards';
import { HOLDER_ROLE_LABEL, isDaily, isUsed, ticketPayload } from '../lib/tickets';
import { Btn, Chip, Empty, Icon, Loading, Meta, Note, Page, Poster, Row, plural } from './kit';

export default function TicketWeb({ user, ready, registration, activities: joined, event, tickets, secrets, ended, generating, genFailed, retry, qrRefs, onShare }) {
  const back = { href: '/registeredEvents', label: 'My events' };
  if (!ready) return <Page title="Entry ticket" back={back}><Loading /></Page>;
  if (!registration) return <Page title="Entry ticket" back={back}><Empty icon="ticket" title="Ticket not found" text="It may belong to another account." /></Page>;
  const team = registration.type === 'Team';
  const title = registration.eventName || event?.title;
  const activities = chosenActivities(registration);
  return (
    <Page title="Entry ticket" back={back} actions={<Btn kind="g" href={`/event/${registration.eventId}`}>Event details</Btn>}>
      {generating ? <Loading text="Creating your ticket…" /> : !tickets.length ? (
        <Empty icon="ticket" title={ended ? 'This event has ended' : 'No ticket yet'} text={ended ? 'Tickets are no longer issued.' : genFailed ? 'The ticket could not be created. Check your connection and try again.' : registration.userId !== user?.uid ? `Your team leader (${registration.userName || 'the leader'}) needs to open this ticket once to create it.` : 'It will appear in a moment.'}>
          {!ended && genFailed ? <Btn onClick={retry}>Try again</Btn> : null}
        </Empty>
      ) : tickets.map((t) => {
        const secret = secrets[t.id];
        const used = isUsed(t, event);
        const daily = isDaily(event);
        return (
          <div key={t.id} className="w-pass w-ticketcard" style={{ width: '100%', maxWidth: 980, boxShadow: 'none', border: '1px solid #E9E5F5', display: 'flex', flexWrap: 'wrap' }}>
            <Poster event={event || { id: registration.eventId }} cols={5} rows={8} className="w-ticketart" />
            <div style={{ flex: '2 1 320px', padding: 32, display: 'flex', flexDirection: 'column', gap: 16, minWidth: 0 }}>
              <div><Chip tone={used ? 'ok' : ended ? 'bad' : 'ok'} icon={ended && !used ? 'x' : 'check'}>{used ? (daily ? 'Checked in today' : 'Checked in') : ended ? 'Expired' : 'Valid'}</Chip></div>
              <h2 style={{ fontSize: 34, lineHeight: 1.1, overflowWrap: 'anywhere' }}>{title}</h2>
              <Meta icon="clock" strong>{formatDateTime(event?.startDate || registration.eventStartDate)}</Meta>
              <Meta icon="pin" strong>{event?.location || registration.location}</Meta>
              {joined.length ? <div className="w-list">{joined.map((a) => <div key={a.id}><div className="w-strong">{a.label}</div><div className="w-sub">{[a.when, a.venue].filter(Boolean).join(', ')}</div></div>)}</div> : null}
              {activities.length ? <Row gap={8}>{activities.map((a) => <Chip key={a}>{a}</Chip>)}</Row> : null}
              <div style={{ borderTop: '1px solid #E9E5F5', paddingTop: 16 }}>
                <div className="w-sub">{team ? `${HOLDER_ROLE_LABEL.team}, admits ${plural(t.teamSize || (t.memberNames || []).length || 1, 'person', 'people')}` : HOLDER_ROLE_LABEL.individual}</div>
                <div style={{ fontSize: 18, fontWeight: 600, margin: '4px 0 6px' }}>{team ? `Team ${t.teamName || registration.teamName || ''}` : t.holderName}</div>
                {team ? <div className="w-mut">{(t.memberNames || []).join(', ')}</div> : null}
              </div>
            </div>
            <div style={{ flex: '1 1 280px', borderLeft: '2px dashed #CFC7E6', padding: 30, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 14, textAlign: 'center' }}>
              {ended && !used ? <><Icon n="clock" s={44} c="#9A94B8" /><p className="w-mut">Expired with the event</p></>
                : secret ? <div style={{ opacity: used ? 0.25 : 1 }}><QRCode value={ticketPayload(t.id, secret)} size={220} ecl="M" quietZone={10} backgroundColor="#FFFFFF" getRef={(c) => { qrRefs.current[t.id] = c; }} /></div>
                  : <><Icon n="lock" s={40} c="#9A94B8" /><p className="w-mut">QR not available</p></>}
              {used ? <p className="w-strong">Checked in {t.checkedInAt ? formatDateTime(t.checkedInAt) : ''}</p> : !ended && secret ? <p className="w-mut" style={{ fontSize: 14 }}>Show this code at the entrance. It works {daily ? 'once every day' : 'once'}.</p> : null}
              <span className="w-sub">Ticket #{t.id.slice(-8).toUpperCase()}</span>
              {secret && !ended && !used ? <Btn kind="s" icon="download" onClick={() => onShare(t)}>Save ticket image</Btn> : null}
            </div>
          </div>
        );
      })}
      {!ended && tickets.length ? <Note tone="grey" icon="shield"><span>{team ? 'This one code admits your whole team. Scan it once at the entrance with everyone together. ' : ''}It works only for this event and expires when the event ends. Don’t post it publicly.</span></Note> : null}
    </Page>
  );
}
