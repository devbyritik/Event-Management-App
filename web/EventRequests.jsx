import { useState } from 'react';
import { eventActivities } from '../constants/eventMeta';
import { formatDateTime } from '../constants/rewards';
import { hasGeo, openInMaps } from '../lib/places';
import { eventPlan, modeLabel, timeLabel } from '../lib/activityPlan';
import { teamSizeLabel } from '../lib/teams';
import { Btn, Chip, Empty, Field, Grid, Loading, Meta, Page, Popup, Row, Tabs } from './kit';

const STATUS = { pending: ['Pending', 'warn'], accepted: ['Event created', 'ok'], rejected: ['Rejected', 'bad'] };
const Kv = ({ label, children }) => (children ? <div><div className="w-sub">{label}</div><div className="w-strong" style={{ overflowWrap: 'anywhere' }}>{children}</div></div> : null);

// Every card has the same height; "See more" opens all the details in it.
function Request({ r, reviewer, onCancel, onReject }) {
  const [open, setOpen] = useState(false);
  const person = reviewer ? [r.requesterName, r.requesterInstituteId, r.department || r.orgName || 'External user'].filter(Boolean).join(', ') : r.orgId ? `Sent to the Head of ${r.department}` : 'Sent to the platform admins';
  const note = r.status === 'rejected' && r.reviewNote ? r.reviewNote : '';
  return (
    <article className={`w-card w-req${open ? ' w-reqopen' : ''}`}>
      <div className="w-reqtop">
        <div className="w-reqtext">
          <div className="w-newshead"><h2>{r.title}</h2><Chip tone={STATUS[r.status]?.[1] || 'warn'}>{STATUS[r.status]?.[0] || 'Pending'}</Chip></div>
          {open ? null : <p className="w-reqline">{note ? <><strong>Note: </strong>{note}</> : r.tagline || r.description}</p>}
          <div className="w-metas"><Meta icon="clock">{formatDateTime(r.startDate)}</Meta><Meta icon="pin">{r.location}</Meta><Meta icon="user">{person}</Meta></div>
          <button type="button" className="w-link" aria-expanded={open} aria-label={`${open ? 'See less' : 'See more'}: ${r.title}`} onClick={() => setOpen(!open)}>{open ? 'See less' : 'See more'}</button>
        </div>
        {r.status === 'pending' ? (reviewer
          ? <Row><Btn kind="d" onClick={onReject}>Reject</Btn><Btn icon="plus" href={`/organizeEvent?requestId=${r.id}`}>Create event</Btn></Row>
          : <Row><Btn kind="d" onClick={() => onCancel(r)}>Withdraw</Btn></Row>) : r.status === 'accepted' && r.eventId ? <Row><Btn kind="s" href={`/event/${r.eventId}`}>View event</Btn></Row> : null}
      </div>
      {open ? (
        <div className="w-reqmore">
          {note ? <div className="w-note w-bad" style={{ marginBottom: 16 }}><div><strong>Note from {r.reviewedByName || 'reviewer'}</strong><div>{note}</div></div></div> : null}
          {r.tagline ? <p className="w-mut">{r.tagline}</p> : null}
          <p className="w-prose" style={{ fontSize: 15, margin: '6px 0 18px' }}>{r.description}</p>
          <Grid min={190} gap={16}>
            <Kv label="Starts">{formatDateTime(r.startDate)}</Kv><Kv label="Ends">{formatDateTime(r.endDate)}</Kv>
            <Kv label="Venue">{r.location}{hasGeo(r) ? <> <button type="button" className="w-link" onClick={() => openInMaps(r.geo, r.location)}>Open map</button></> : null}</Kv>
            <Kv label="Type">{eventPlan(r).length ? 'Set for each activity' : eventActivities(r).length > 1 && r.type !== 'Team' ? 'Set when the event is created' : r.type === 'Team' ? `Team, ${teamSizeLabel(r).toLowerCase()}` : r.type}</Kv>
            <Kv label="Fee">{r.fee > 0 ? `₹${r.fee}` : 'Free'}</Kv><Kv label="Expected">{r.maxParticipants}</Kv><Kv label="Category">{r.category}</Kv>
          </Grid>
          {!eventPlan(r).length && eventActivities(r).length ? <div style={{ marginTop: 16 }}><Kv label="Activities">{eventActivities(r).join(', ')}</Kv></div> : null}
          {eventPlan(r).length ? <div style={{ marginTop: 16 }}><Kv label="Activities">{eventPlan(r).map((a) => <div key={a.id} style={{ fontWeight: 400, marginTop: 4 }}><strong>{a.name}</strong>: {[modeLabel(a), timeLabel(a), a.venue, a.limit ? `limit ${a.limit}` : ''].filter(Boolean).join(', ')}</div>)}</Kv></div> : null}
          {r.motivation ? <div style={{ marginTop: 16 }}><Kv label="Why this event"><span style={{ fontWeight: 400 }}>{r.motivation}</span></Kv></div> : null}
          {r.resources ? <div style={{ marginTop: 12 }}><Kv label="Needs"><span style={{ fontWeight: 400 }}>{r.resources}</span></Kv></div> : null}
        </div>
      ) : null}
    </article>
  );
}

export default function EventRequestsWeb({ loading, blocked, reviewer, sub, items, filter, setFilter, counts, myOrg, onCancel, rejecting, setRejecting, note, setNote, busy, confirmReject }) {
  return (
    <Page title={reviewer ? 'Event requests' : 'My event requests'} sub={sub}
      actions={reviewer ? null : <Btn icon={myOrg ? 'plus' : 'building'} href={myOrg ? '/organizeEvent' : '/joinOrganization'}>{myOrg ? 'New request' : 'Join organisation to request'}</Btn>}
      stick={blocked ? null : <Tabs value={filter} onChange={setFilter} options={[{ value: 'pending', label: 'Pending', count: counts.pending, alert: reviewer }, { value: 'accepted', label: 'Accepted', count: counts.accepted }, { value: 'rejected', label: 'Rejected', count: counts.rejected }, { value: 'all', label: 'All', count: counts.all }]} />}>
      {blocked ? <Empty icon="lock" title="Not available yet" text={blocked} /> : (
        <>
          {loading ? <Loading /> : !items.length ? <Empty icon="inbox" title={filter === 'all' ? 'No requests yet' : `No ${filter} requests`} text={reviewer ? 'New requests show up here.' : 'Pitch an event idea to your Department Head.'} /> : (
            <div className="w-col" style={{ gap: 10 }}>
              {items.map((r) => <Request key={r.id} r={r} reviewer={reviewer} onCancel={onCancel} onReject={() => { setRejecting(r); setNote(''); }} />)}
            </div>
          )}
        </>
      )}
      {rejecting ? (
        <Popup title="Reject request" sub={`“${rejecting.title}” by ${rejecting.requesterName}`} onClose={() => !busy && setRejecting(null)}
          actions={<><Btn kind="g" disabled={busy} onClick={() => setRejecting(null)}>Cancel</Btn><Btn kind="c" busy={busy} onClick={confirmReject}>Reject</Btn></>}>
          <Field as="textarea" label="Reason (optional)" hint="The person who asked will see it." maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
        </Popup>
      ) : null}
    </Page>
  );
}
