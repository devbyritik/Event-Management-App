import { POSITION_META, formatDateTime, winnersAt } from '../constants/rewards';
import { categoryOf, visibilityLabel, visibilityOf } from '../constants/eventMeta';
import VenueMap from '../components/VenueMap';
import { hasLimit } from '../lib/capacity';
import { hasGeo, openDirections, openInMaps } from '../lib/places';
import { isLegacyTeam, teamFit, teamSizeLabel } from '../lib/teams';
import { appAlert } from '../lib/dialog';
import { detailsOf } from '../lib/activityDetails';
import { ActivitiesCard, ActivityPopup, DetailInputs, DetailLines } from './Activities';
import { Btn, Card, Chip, Empty, Icon, Loading, Note, Page, Popup, Poster, Row, Split, TextLink, plural } from './kit';

const Kv = ({ icon, label, children }) => <div className="w-kv"><Icon n={icon} /><div className="w-grow"><div className="w-sub">{label}</div><strong>{children}</strong></div></div>;

const share = async (event) => {
  const url = `${window.location.origin}/event/${event.id}`;
  try {
    if (navigator.share && /Android|iPhone|iPad/i.test(navigator.userAgent)) await navigator.share({ title: event.title, url });
    else { await navigator.clipboard.writeText(url); appAlert('Link copied', 'Paste it anywhere to share this event.', undefined, { type: 'success' }); }
  } catch (e) {
    if (e?.name !== 'AbortError') appAlert('Copy this link', url, undefined, { type: 'info' });
  }
};

export default function EventDetailsWeb(p) {
  const { user, event, loading, ended, started, left, isRegistered, isRegistering, blocked, registerLabel, onRegister, canPublish, hasCertificate, myRegId, offered, multiActivity, myActivities, picker } = p;
  if (loading) return <Page tabTitle="Event"><Loading /></Page>;
  if (!event) return <Page tabTitle="Event"><Empty icon="calendar" title="Event not found" text="It may have been removed, or it is only open to members of its organisation."><Btn href="/events">Discover events</Btn></Empty></Page>;
  const results = event.results || {};
  const team = event.type === 'Team';
  const fee = Number(event.fee) || 0;
  const placed = [1, 2, 3].filter((n) => winnersAt(results, n).length);

  const main = (
    <>
      {event.status !== 'approved' ? <Note tone={event.status === 'rejected' ? 'bad' : 'warn'}>{event.status === 'rejected' ? 'This event was rejected by an admin.' : 'Awaiting approval from an Organisation Admin.'}</Note> : null}
      {event.resultsPublished && !picker.planned ? (
        <Card title="Results" action={hasCertificate ? <TextLink href="/myCertificates">View my certificate</TextLink> : null}>
          {!placed.length ? <p className="w-mut">Results are out. All participants received participation certificates.</p> : (
            <div className="w-list">
              {placed.map((n) => winnersAt(results, n).map((w, i) => (
                <div key={`${n}-${w.regId || i}`} className="w-person">
                  <span style={{ fontSize: 28 }} aria-hidden="true">{POSITION_META[n].medal}</span>
                  <div className="w-grow">
                    <div className="w-sub">{POSITION_META[n].label}</div>
                    <div className="w-strong" style={{ fontSize: 17 }}>{w.teamName ? `Team ${w.teamName}` : w.name}{w.userId === user?.uid || (w.memberIds || []).includes(user?.uid) ? ' (you)' : ''}</div>
                    {w.teamName && (w.memberNames || []).length ? <div className="w-sub">{w.memberNames.join(', ')}</div> : null}
                  </div>
                </div>
              )))}
            </div>
          )}
        </Card>
      ) : null}
      <Card title="About this event"><p className="w-prose">{event.description}</p></Card>
      {picker.planned ? <ActivitiesCard event={event} rows={picker.rows} uid={user?.uid} hasCertificate={hasCertificate} /> : offered.length ? (
        <Card title="Activities">
          <p className="w-mut" style={{ marginBottom: 14 }}>
            {isRegistered && myActivities.length ? 'The ones you registered for are marked.' : offered.length === 1 ? 'This event has one activity.' : multiActivity ? 'Choose one or more when you register.' : 'Choose one when you register.'}
          </p>
          <Row gap={10}>{offered.map((a) => { const mine = isRegistered && myActivities.includes(a); return <Chip key={a} tone={mine ? 'ok' : isRegistered && myActivities.length ? 'grey' : ''} icon={mine ? 'check' : null}>{a}</Chip>; })}</Row>
          {isRegistered ? myActivities.map((a) => <DetailLines key={a} items={detailsOf({ details: p.myDetails }, a).map((d) => ({ ...d, label: d.key }))} />) : null}
        </Card>
      ) : null}
      <Card title="Event details">
        <div className="w-facts">
          <Kv icon="clock" label="Starts">{formatDateTime(event.startDate)}</Kv>
          <Kv icon="clock" label="Ends">{formatDateTime(event.endDate)}</Kv>
          <Kv icon="pin" label="Location">{event.location || '—'}</Kv>
          <Kv icon={team || picker.planned ? 'users' : 'user'} label="Type">{picker.planned ? plural(picker.rows.length, 'activity', 'activities') : team ? `Team, ${teamSizeLabel(event).toLowerCase()}` : 'Individual'}</Kv>
          <Kv icon="building" label="Organisation">{event.orgName || 'Open event (no organisation)'}</Kv>
          <Kv icon={visibilityOf(event) === 'org' ? 'lock' : 'globe'} label="Open to">{visibilityLabel(event)}</Kv>
          <Kv icon="user" label="Organiser">{[event.organizerName || '—', event.department].filter(Boolean).join(', ')}</Kv>
        </div>
      </Card>
      {hasGeo(event) ? (
        <Card title="Venue">
          <VenueMap geo={event.geo} height={240} onPress={() => openInMaps(event.geo, event.location)} />
          <div className="w-between" style={{ marginTop: 16 }}>
            <div className="w-grow"><div className="w-strong">{event.location || 'Event venue'}</div><div className="w-sub">{event.geo.address}</div></div>
            <Row><Btn icon="nav" onClick={() => openDirections(event.geo)}>Directions</Btn><Btn kind="g" icon="globe" onClick={() => openInMaps(event.geo, event.location)}>Open in Maps</Btn></Row>
          </div>
        </Card>
      ) : null}
    </>
  );
  const side = (
    <Card>
      <div className="w-row" style={{ gap: 8, alignItems: 'baseline' }}><span className="w-num">{fee > 0 ? `₹${fee}` : 'Free'}</span>{fee > 0 ? <span className="w-mut">entry fee</span> : null}</div>
      {hasLimit(event) ? (
        <div style={{ marginTop: 14 }}>
          {left !== null ? <div className="w-bar"><i style={{ width: `${Math.min(100, Math.round(((event.maxParticipants - left) / event.maxParticipants) * 100))}%` }} /></div> : null}
          <div className="w-mut" style={{ fontSize: 14, marginTop: 8 }}>{left === null ? `Up to ${event.maxParticipants} people` : left === 0 ? `Full, ${event.maxParticipants} people registered` : `${event.maxParticipants - left} of ${event.maxParticipants} people registered, ${plural(left, 'spot')} left`}</div>
        </div>
      ) : null}
      <div className="w-col" style={{ gap: 10, marginTop: 18 }}>
        {canPublish ? <Btn kind="c" big full icon="trophy" href={`/results/${event.id}`}>Publish results</Btn> : null}
        {p.hosting ? <Btn kind="s" big full icon="mic" href={`/anchor/${event.id}`}>Open anchor list</Btn> : null}
        {event.status === 'approved' && isRegistered ? <Btn big full icon="qr" href={`/tickets/${myRegId}`}>{team && !picker.planned ? 'View team ticket' : 'View my ticket'}</Btn> : null}
        {event.status === 'approved' && isRegistered && picker.planned && picker.canAdd ? <Btn kind="s" full icon="plus" onClick={picker.start}>Join more activities</Btn> : null}
        {event.status === 'approved' && !isRegistered ? <Btn big full icon="ticket" onClick={onRegister} busy={isRegistering} disabled={blocked}>{registerLabel}</Btn> : null}
        <Btn kind="g" full icon="share" onClick={() => share(event)}>Share event</Btn>
      </div>
    </Card>
  );
  return (
    <Page tabTitle={event.title} back={{ href: '/events', label: 'All events' }}>
      <div className="w-hero">
        <Poster event={event} cols={18} />
        <div className="w-herotext">
          <Row gap={8}>{event.category ? <Chip tone="white">{categoryOf(event.category)?.label || event.category}</Chip> : null}<Chip tone={started && !ended ? 'red' : 'white'}>{ended ? 'Ended' : started ? 'Live now' : 'Upcoming'}</Chip></Row>
          <h1>{event.title}</h1>
          {event.tagline ? <p>{event.tagline}</p> : null}
        </div>
      </div>
      <div className="w-eventsplit"><Split main={main} side={side} /></div>

      <ActivityPopup picker={picker} />
      {p.activityOpen ? (
        <Popup title={offered.length === 1 ? 'Tell us what you will perform' : multiActivity ? 'Choose activities' : 'Choose an activity'} sub={`${offered.length === 1 ? 'The organiser needs this to plan the programme.' : multiActivity ? 'Select every activity you want to take part in.' : 'Select the activity you want to take part in.'}${team ? ' It applies to your whole team.' : ''}`} onClose={p.closeActivities}
          actions={<><Btn kind="g" onClick={p.closeActivities}>Cancel</Btn><Btn onClick={p.confirmActivities}>{team ? 'Continue to team' : 'Register'}</Btn></>}>
          {offered.map((a) => (
            <div key={a}>
              <label className="w-choice" aria-checked={p.activityPick.includes(a)}><input type={multiActivity ? 'checkbox' : 'radio'} name="activity" checked={p.activityPick.includes(a)} onChange={() => p.toggleActivity(a)} />{a}</label>
              {p.activityPick.includes(a) ? <div className="w-askrow"><DetailInputs activity={a} values={p.answers[a]} missing={p.missing[a]} onChange={p.answer} team={team} /></div> : null}
            </div>
          ))}
          {p.activityError ? <div className="w-err" role="alert">{p.activityError}</div> : null}
        </Popup>
      ) : null}
      {p.teamOpen ? (
        <Popup title="Register with a team" sub={`${teamSizeLabel(event)}, leader included.`} onClose={p.closeTeams} actions={<><Btn kind="g" onClick={p.closeTeams}>Cancel</Btn><Btn icon="plus" onClick={p.createTeam}>Create new team</Btn></>}>
          {p.userTeams.length ? p.userTeams.map((t) => {
            const legacy = isLegacyTeam(t);
            const fit = legacy ? { ok: true } : teamFit(t, event);
            return (
              <button key={t.id} type="button" className="w-choice" onClick={() => p.registerTeam(t)}>
                <Icon n="users" c={fit.ok ? '#4F46E5' : '#8A4B00'} />
                <span className="w-grow">
                  <span className="w-strong" style={{ display: 'block' }}>{t.teamName}</span>
                  <span className="w-sub" style={{ display: 'block' }}>{legacy ? 'Update members to register this team' : `${plural((t.members || []).length, 'member')}: ${(t.members || []).map((m) => m.name).join(', ')}`}</span>
                  {!legacy && !fit.ok ? <span className="w-err">{fit.reason}</span> : null}
                  {!legacy && (t.invites || []).length ? <span className="w-sub" style={{ display: 'block', color: '#8A4B00' }}>{plural(t.invites.length, 'invitation')} not accepted yet</span> : null}
                </span>
                {fit.ok && !legacy ? <Chip tone="ok">Fits</Chip> : null}
              </button>
            );
          }) : <p className="w-mut">You don’t lead any team yet. Create one with other Festangan members.</p>}
          {p.memberOnlyTeams.length ? <p className="w-sub">You are a member of {p.memberOnlyTeams.map((t) => t.teamName).join(', ')}. Only a team’s leader can register it.</p> : null}
        </Popup>
      ) : null}
    </Page>
  );
}
