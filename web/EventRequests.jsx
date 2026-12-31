import { eventActivities } from '../constants/eventMeta';
import { formatDateTime } from '../constants/rewards';
import { hasGeo, openInMaps } from '../lib/places';
import { eventPlan, modeLabel, timeLabel } from '../lib/activityPlan';
import { teamSizeLabel } from '../lib/teams';
import { Btn, Card, Chip, Empty, Field, Grid, Loading, Meta, Page, Popup, Row, Tabs } from './kit';

const STATUS = { pending: ['Pending', 'warn'], accepted: ['Event created', 'ok'], rejected: ['Rejected', 'bad'] };
const Kv = ({ label, children }) => (children ? <div><div className="w-sub">{label}</div><div className="w-strong" style={{ overflowWrap: 'anywhere' }}>{children}</div></div> : null);

export default function EventRequestsWeb({ loading, blocked, reviewer, sub, items, filter, setFilter, counts, myOrg, onCancel, rejecting, setRejecting, note, setNote, busy, confirmReject }) {
  return (
    <Page title={reviewer ? 'Event requests' : 'My event requests'} sub={sub}
      actions={reviewer ? null : <Btn icon={myOrg ? 'plus' : 'building'} href={myOrg ? '/organizeEvent' : '/joinOrganization'}>{myOrg ? 'New request' : 'Join organisation to request'}</Btn>}>
      {blocked ? <Empty icon="lock" title="Not available yet" text={blocked} /> : (
        <>
          <Tabs value={filter} onChange={setFilter} options={[{ value: 'pending', label: 'Pending', count: counts.pending, alert: reviewer }, { value: 'accepted', label: 'Accepted', count: counts.accepted }, { value: 'rejected', label: 'Rejected', count: counts.rejected }, { value: 'all', label: 'All', count: counts.all }]} />
          {loading ? <Loading /> : !items.length ? <Empty icon="inbox" title={filter === 'all' ? 'No requests yet' : `No ${filter} requests`} text={reviewer ? 'New requests show up here.' : 'Pitch an event idea to your Department Head.'} /> : (
            <div className="w-col" style={{ gap: 16 }}>
              {items.map((r) => (
                <Card key={r.id}>
                  <div className="w-between"><Row gap={10}><h2 style={{ fontSize: 21 }}>{r.title}</h2><Chip tone={STATUS[r.status]?.[1] || 'warn'}>{STATUS[r.status]?.[0] || 'Pending'}</Chip></Row>
                    {r.status === 'pending' ? (reviewer
                      ? <Row><Btn kind="d" onClick={() => { setRejecting(r); setNote(''); }}>Reject</Btn><Btn icon="plus" href={`/organizeEvent?requestId=${r.id}`}>Create event</Btn></Row>
                      : <Btn kind="d" onClick={() => onCancel(r)}>Withdraw</Btn>) : r.status === 'accepted' && r.eventId ? <Btn kind="s" href={`/event/${r.eventId}`}>View event</Btn> : null}
                  </div>
                  {r.tagline ? <p className="w-mut" style={{ marginTop: 4 }}>{r.tagline}</p> : null}
                  <Row gap={20} style={{ margin: '12px 0' }}>
                    <Meta icon="user">{reviewer ? [r.requesterName, r.requesterInstituteId, r.department || r.orgName || 'External user'].filter(Boolean).join(', ') : r.orgId ? `Sent to the Head of ${r.department}` : 'Sent to the platform admins'}</Meta>
                  </Row>
                  <p className="w-prose" style={{ fontSize: 15, marginBottom: 18 }}>{r.description}</p>
                  <Grid min={190} gap={16}>
                    <Kv label="Starts">{formatDateTime(r.startDate)}</Kv><Kv label="Ends">{formatDateTime(r.endDate)}</Kv>
                    <Kv label="Venue">{r.location}{hasGeo(r) ? <> <button type="button" className="w-link" onClick={() => openInMaps(r.geo, r.location)}>Open map</button></> : null}</Kv>
                    <Kv label="Type">{eventPlan(r).length ? 'Set for each activity' : eventActivities(r).length > 1 && r.type !== 'Team' ? 'Set when the event is created' : r.type === 'Team' ? `Team, ${teamSizeLabel(r).toLowerCase()}` : r.type}</Kv>
                    <Kv label="Fee">{r.fee > 0 ? `₹${r.fee}` : 'Free'}</Kv><Kv label="Expected">{r.maxParticipants}</Kv><Kv label="Category">{r.category}</Kv>
                    <Kv label="Activities">{eventPlan(r).length ? null : eventActivities(r).join(', ')}</Kv>
                  </Grid>
                  {eventPlan(r).length ? <div style={{ marginTop: 16 }}><Kv label="Activities">{eventPlan(r).map((a) => <div key={a.id} style={{ fontWeight: 400, marginTop: 4 }}><strong>{a.name}</strong>: {[modeLabel(a), timeLabel(a), a.venue, a.limit ? `limit ${a.limit}` : ''].filter(Boolean).join(', ')}</div>)}</Kv></div> : null}
                  {r.motivation ? <div style={{ marginTop: 16 }}><Kv label="Why this event"><span style={{ fontWeight: 400 }}>{r.motivation}</span></Kv></div> : null}
                  {r.resources ? <div style={{ marginTop: 12 }}><Kv label="Needs"><span style={{ fontWeight: 400 }}>{r.resources}</span></Kv></div> : null}
                  {r.status === 'rejected' && r.reviewNote ? <div className="w-note w-bad" style={{ marginTop: 16 }}><div><strong>Note from {r.reviewedByName || 'reviewer'}</strong><div>{r.reviewNote}</div></div></div> : null}
                </Card>
              ))}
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
