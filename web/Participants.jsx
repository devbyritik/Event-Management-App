import { formatDateTime, toDate } from '../constants/rewards';
import { ROW_LABEL, activitiesOf, daysIn } from '../lib/participants';
import { Btn, Card, Chip, Empty, Field, Loading, Page, Person, Popup, Row, Search, Table } from './kit';

const Kv = ({ label, value, href }) => (value ? <div className="w-between" style={{ padding: '10px 0', borderTop: '1px solid #E9E5F5' }}><span className="w-sub">{label}</span>{href ? <a className="w-link" href={href}>{value}</a> : <strong style={{ textAlign: 'right', overflowWrap: 'anywhere' }}>{value}</strong>}</div> : null);

export default function ParticipantsWeb({ state, event, rows, shown, registrations, checkedIn, term, setTerm, filter, setFilter, kind, setKind, activity, setActivity, activities, ended, exporting, onExport, selected, setSelected, detail, profile, email, teammates, profiles }) {
  const back = { href: '/manageEvents', label: 'Manage events' };
  if (state === 'loading') return <Page title="Participants" back={back}><Loading /></Page>;
  if (state !== 'ok') return <Page title="Participants" back={back}><Empty icon="lock" title={event ? 'Not allowed' : 'Event not found'} text={event ? 'Only the people running this event can see its participants.' : ''} /></Page>;
  const active = filter !== 'all' || kind !== 'all' || activity || term;
  return (
    <Page title="Participants" sub={`${event.title}, ${formatDateTime(event.startDate)}`} back={back}
      actions={<><Btn kind="g" icon="download" busy={exporting === 'csv'} disabled={!!exporting} onClick={() => onExport('csv')}>CSV</Btn><Btn kind="g" icon="download" busy={exporting === 'xlsx'} disabled={!!exporting} onClick={() => onExport('xlsx')}>Excel</Btn><Btn kind="s" icon="card" href={`/idCards/${event.id}`}>ID cards</Btn>{ended ? <Chip tone="grey">Event ended</Chip> : <Btn icon="qr" href={`/scanTickets/${event.id}`}>Scan tickets</Btn>}</>}>
      <div className="w-grid" style={{ gap: 16, gridTemplateColumns: 'repeat(auto-fit,minmax(160px,1fr))' }}>
        {[[registrations.length, 'Registrations'], [rows.length, 'Participants'], [checkedIn, 'Checked in'], [rows.length - checkedIn, 'Not checked in']].map(([n, l]) => <Card key={l} style={{ padding: 18 }}><div className="w-num" style={{ fontSize: 28 }}>{n}</div><div className="w-mut">{l}</div></Card>)}
      </div>
      <Row gap={12} style={{ alignItems: 'flex-end' }}>
        <div style={{ flex: '2 1 260px', display: 'flex' }}><Search value={term} onChange={setTerm} placeholder="Search name, team, phone or activity" /></div>
        <div style={{ flex: '1 1 150px' }}><Field as="select" label="Check-in" value={filter} onChange={(e) => setFilter(e.target.value)} options={[{ value: 'all', label: 'All' }, { value: 'in', label: 'Checked in' }, { value: 'out', label: 'Not yet' }]} /></div>
        <div style={{ flex: '1 1 150px' }}><Field as="select" label="Type" value={kind} onChange={(e) => setKind(e.target.value)} options={[{ value: 'all', label: 'All' }, ...['individual', 'leader', 'member'].map((k) => ({ value: k, label: ROW_LABEL[k] }))]} /></div>
        {activities.length ? <div style={{ flex: '1 1 170px' }}><Field as="select" label="Activity" value={activity} onChange={(e) => setActivity(e.target.value)} options={[{ value: '', label: 'All activities' }, ...activities.map((a) => ({ value: a, label: a }))]} /></div> : null}
        {active ? <Btn kind="n" onClick={() => { setFilter('all'); setKind('all'); setActivity(''); setTerm(''); }}>Clear</Btn> : null}
      </Row>
      {active ? <p className="w-mut">Showing {shown.length} of {rows.length}</p> : null}
      <Table onRow={(r) => setSelected(r.row)}
        cols={[{ label: 'Participant', w: '30%' }, { label: 'Team', w: '18%' }, { label: 'Department', w: '18%' }, { label: 'Phone', w: '15%' }, { label: 'Status', w: '19%' }]}
        rows={shown.map((r) => { const p = profiles[r.uid] || {}; return { key: r.key, row: r, cells: [
          <Person key="p" size={36} name={r.name} photo={p.photoURL} sub={[ROW_LABEL[r.role] || 'Participant', activitiesOf(r).join(', ')].filter(Boolean).join(' · ')} />, r.team || '—', p.department || '—', r.phone || '—',
          r.checkedIn ? <Chip key="s" tone="ok" icon="check">Checked in</Chip> : !r.ticketId && (r.joins || r.role !== 'member') ? <Chip key="s" tone="warn">No ticket yet</Chip> : <Chip key="s" tone="grey">Not yet</Chip>] }; })}
        empty={state === 'ok' ? <Empty icon="users" title={rows.length ? 'No participants match' : 'No registrations yet'} text={rows.length ? 'Try another word or clear the filters.' : 'People appear here as soon as they register.'} /> : null} />
      {selected && detail ? (
        <Popup title={detail.name} sub={`${ROW_LABEL[detail.role] || 'Participant'}${detail.team && !detail.joins ? `, Team ${detail.team}` : ''}`} onClose={() => setSelected(null)}>
          <Row gap={8} style={{ marginBottom: 14 }}><Chip tone={detail.checkedIn ? 'ok' : 'grey'}>{detail.checkedIn ? 'Checked in' : 'Not checked in'}</Chip>{activitiesOf(detail).map((a) => <Chip key={a}>{a}</Chip>)}</Row>
          {detail.details.map((d) => <Kv key={d.key} label={d.key} value={d.value} />)}
          <Kv label="Phone" value={detail.phone || profile.phoneNumber} href={`tel:${String(detail.phone || profile.phoneNumber || '').replace(/[^\d+]/g, '')}`} />
          <Kv label="Email" value={email} href={`mailto:${email}`} />
          <Kv label="Institute ID" value={profile.instituteId} />
          <Kv label="Department" value={profile.department} />
          <Kv label="Organisation" value={profile.orgName} />
          <Kv label="Registered by" value={detail.registeredBy} />
          <Kv label="Registered on" value={toDate(detail.registeredOn) ? formatDateTime(detail.registeredOn) : ''} />
          <Kv label="Ticket" value={detail.ticketId ? `#${detail.ticketId.slice(-8).toUpperCase()}` : 'Not issued yet'} />
          <Kv label="Checked in" value={detail.checkedIn ? [toDate(detail.checkedInAt) ? formatDateTime(detail.checkedInAt) : 'Yes', detail.checkedInBy ? `by ${detail.checkedInBy}` : ''].filter(Boolean).join(', ') : ''} />
          <Kv label="Days attended" value={daysIn(detail)} />
          {teammates.length ? <><h3 style={{ margin: '18px 0 10px' }}>Team members</h3><div className="w-col" style={{ gap: 10 }}>{teammates.map((m) => <button key={m.key} type="button" onClick={() => setSelected(m)} style={{ border: 0, background: 'none', padding: 0, textAlign: 'left', cursor: 'pointer', font: 'inherit', color: 'inherit' }}><Person size={34} name={m.name} sub={ROW_LABEL[m.role]} /></button>)}</div></> : null}
        </Popup>
      ) : null}
    </Page>
  );
}
