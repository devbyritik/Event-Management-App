import { phaseOf } from '../components/ManageEventCard';
import { visibilityOf } from '../constants/eventMeta';
import { canRaiseLimit, hasCount, hasLimit } from '../lib/capacity';
import { anchorSummary, isAnchor } from '../lib/anchors';
import { crewOf, crewSummary } from '../lib/eventCrew';
import { Btn, Chip, Empty, Loading, Menu, Meta, Page, Poster, Row, Tabs, whenText } from './kit';

export default function ManageEventsWeb({ state, message, events, sub, tabs, filter, setFilter, emptyText, creator, user, now, propsFor, children }) {
  if (state === 'loading') return <Page title="Manage events"><Loading /></Page>;
  if (state === 'no') return <Page title="Manage events"><Empty icon="lock" title="Not available" text={message} /></Page>;
  return (
    <Page title="Manage events" sub={sub} actions={creator ? <Btn icon="plus" href="/organizeEvent">New event</Btn> : null}
      stick={<Tabs value={filter} onChange={setFilter} options={tabs} />}>
      {!events.length ? <Empty icon="calendar" title={emptyText} /> : (
        <div className="w-col" style={{ gap: 16 }}>
          {events.map((e) => {
            const p = propsFor(e);
            const approved = e.status === 'approved';
            const phase = phaseOf(e, now);
            const ended = phase === 'ended';
            const team = crewSummary(e);
            const anchors = anchorSummary(e);
            const hosting = isAnchor(user, e);
            const canTeam = !!e.orgId && p.canApprove && e.status !== 'rejected';
            const tag = !approved ? [e.status === 'rejected' ? 'Rejected' : 'Pending approval', e.status === 'rejected' ? 'bad' : 'warn'] : phase === 'live' ? ['Live', 'red'] : ended ? ['Ended', 'grey'] : ['Upcoming', ''];
            return (
              <div key={e.id} className="w-rowcard" style={{ alignItems: 'stretch' }}>
                <Poster event={e} cols={5} rows={4} className="w-manageposter" />
                <div className="w-rowmain">
                  <Row gap={8}><h3><a className="w-plain" href={`/event/${e.id}`} onClick={(ev) => { ev.preventDefault(); p.onOpen(); }}>{e.title}</a></h3><Chip tone={tag[1]}>{tag[0]}</Chip>{e.isFeatured && !ended ? <Chip icon="star">Featured</Chip> : null}{e.resultsPublished ? <Chip tone="ok">Results out</Chip> : null}{hosting ? <Chip icon="mic">You are an anchor</Chip> : null}</Row>
                  <Meta icon="clock">{whenText(e.startDate)}</Meta>
                  {p.isApprover ? <Meta icon="user">{[e.organizerName, e.department, p.sys ? e.orgName || 'Platform' : ''].filter(Boolean).join(', ')}</Meta> : null}
                  {hasLimit(e) ? <Meta icon="users">{hasCount(e) ? `${e.registeredCount} of ${e.maxParticipants} participants registered` : `Limit ${e.maxParticipants} participants`}</Meta> : null}
                  {e.orgId ? <Meta icon={visibilityOf(e) === 'org' ? 'lock' : 'globe'}>{visibilityOf(e) === 'org' ? `Only ${e.orgName} members` : 'Open to everyone'}</Meta> : null}
                  {team || canTeam ? <Meta icon="shield">{team || 'No teachers or event co-ordinators yet'}</Meta> : null}
                  {p.canAnchors || (anchors && p.anchorList) ? <Meta icon="mic">{anchors || 'No anchor yet'}</Meta> : null}
                </div>
                {/* Equal-width buttons, most important first; "…" always sits beside the last one. */}
                <div className="w-evactions">
                  {p.needsResults ? <Btn kind="c" icon="trophy" onClick={p.onPublish}>Publish results</Btn> : null}
                  {approved && p.runsGate ? <Btn kind={p.needsResults ? 'g' : 'p'} icon="users" onClick={p.onParticipants}>Participants</Btn> : null}
                  {approved && p.anchorList && (hosting || anchors) ? <Btn kind={p.runsGate ? 's' : 'p'} icon="mic" onClick={p.onAnchorList}>Anchor list</Btn> : null}
                  {approved && !ended && p.runsGate ? <Btn kind="s" icon="qr" onClick={p.onScan}>Scan tickets</Btn> : null}
                  <div className="w-evlast">
                    {approved && p.runsGate ? <Btn kind="g" icon="card" onClick={p.onIdCards}>ID cards</Btn> : <Btn kind="g" icon="calendar" onClick={p.onOpen}>Open event</Btn>}
                    <Menu label={`More options for ${e.title}`} actions={[
                      approved ? { label: 'Open event page', onPress: p.onOpen } : null,
                      approved && p.runsGate ? { label: p.exporting ? 'Exporting…' : 'Export participants', onPress: p.onExport } : null,
                      approved && !ended && p.canFeature ? { label: e.isFeatured ? 'Remove from featured' : 'Feature this event', onPress: p.onToggleFeatured } : null,
                      e.orgId && p.canApprove && approved ? { label: visibilityOf(e) === 'org' ? 'Open to everyone' : 'Make members only', onPress: p.onToggleVisibility } : null,
                      p.fullAccess && canRaiseLimit(e, now) ? { label: 'Increase participant limit', onPress: p.onRaiseLimit } : null,
                      canTeam ? { label: crewOf(e).length ? 'Manage event team' : 'Add event team', onPress: p.onEditTeam } : null,
                      p.canAnchors ? { label: anchors ? 'Change anchors' : 'Choose anchors', onPress: p.onEditAnchors } : null,
                    ]} />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
      {children}
    </Page>
  );
}
