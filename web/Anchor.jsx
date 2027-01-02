import { formatDateTime, toDate } from '../constants/rewards';
import { timeLabel } from '../lib/activityPlan';
import { arrivedLabel } from '../lib/anchors';
import { Btn, Chip, Empty, Field, Loading, Note, Page, Pager, Popup, Row, Search, Table, Tabs, timeText, usePages } from './kit';

const Kv = ({ label, value, href }) => (value ? <div className="w-between" style={{ padding: '10px 0', borderTop: '1px solid #E9E5F5' }}><span className="w-sub">{label}</span>{href ? <a className="w-link" href={href}>{value}</a> : <strong style={{ textAlign: 'right', overflowWrap: 'anywhere' }}>{value}</strong>}</div> : null);

export default function AnchorWeb({ state, event, total, shown, counts, status, setStatus, term, setTerm, activity, setActivity, activityOptions, onlyActivity, markable, onToggle, exporting, onDownload, selected, setSelected, profiles }) {
  const [rows, pager] = usePages(shown, 25, `${status}|${activity}|${term}`);
  const back = { href: '/manageEvents', label: 'Manage events' };
  if (state === 'loading') return <Page title="Anchor list" back={back}><Loading /></Page>;
  if (state === 'failed') return <Page title="Anchor list" back={back}><Empty title="The list could not be loaded" text="Check your connection and open the page again." /></Page>;
  if (state !== 'ok') return <Page title="Anchor list" back={back}><Empty icon="lock" title={event ? 'Not allowed' : 'Event not found'} text={event ? 'Only the anchors and the organiser of this event can see this list.' : ''} /></Page>;
  const prof = profiles[selected?.lead?.uid] || {};
  const phone = selected?.lead?.phone || prof.phoneNumber || '';
  const cut = (list) => (onlyActivity ? list.filter((_, i) => i !== 2) : list); // one activity: it is in the heading
  const email = prof.email && !String(prof.email).endsWith('@techfest.app') ? prof.email : '';
  return (
    <Page title="Anchor list" sub={[event.title, onlyActivity ? `${onlyActivity.name}, ${timeLabel(onlyActivity)}` : formatDateTime(event.startDate)].join(', ')} back={back}
      actions={[['xlsx', 'Excel'], ['csv', 'CSV'], ['pdf', 'PDF']].map(([f, label]) => <Btn key={f} kind="g" icon="download" label={`Download ${label}`} busy={exporting === f} disabled={!!exporting} onClick={() => onDownload(f)}>{label}</Btn>)}
      stick={<>
        <Row gap={12} style={{ alignItems: 'flex-end' }}>
          <div style={{ flex: '2 1 260px', display: 'flex' }}><Search value={term} onChange={setTerm} placeholder="Search name, team, song or phone" /></div>
          {activityOptions ? <div style={{ flex: '1 1 200px' }}><Field as="select" label="Activity" value={activity} onChange={(e) => setActivity(e.target.value)} options={activityOptions} /></div> : null}
        </Row>
        <Tabs value={status} onChange={setStatus} options={[{ value: 'all', label: 'All', count: counts.all }, { value: 'pending', label: 'Pending', count: counts.pending }, { value: 'done', label: 'Completed', count: counts.done }]} />
      </>}>
      {!markable ? <Note>You can mark people as completed once the event starts, on {formatDateTime(event.startDate)}.</Note> : null}
      <Table onRow={(r) => setSelected(r.row)}
        cols={cut([{ label: 'No.', w: '6%' }, { label: 'Participant', w: '24%' }, { label: 'Activity', w: '21%' }, { label: 'Will perform', w: '23%' }, { label: 'Arrival', w: '11%' }, { label: 'Status', w: '15%' }])}
        rows={rows.map((r, i) => ({ key: r.id, row: r, cells: cut([
          pager.from + i + 1,
          <div key="n"><div className="w-strong" style={{ overflowWrap: 'anywhere' }}>{r.name}</div><div className="w-sub">{r.team ? `Team of ${r.people.length}` : profiles[r.lead?.uid]?.department || r.lead?.phone}</div></div>,
          <div key="a"><div>{r.activities.join(', ') || '—'}</div>{r.start && r.end ? <div className="w-sub">{timeLabel(r)}</div> : null}</div>,
          r.details.length ? <div key="w">{r.details.map((d) => <div key={d.key} style={{ overflowWrap: 'anywhere' }}><span className="w-sub">{d.label}: </span>{d.value}</div>)}</div> : '—',
          arrivedLabel(r),
          <div key="s" onClick={(e) => e.stopPropagation()}>{r.done
            ? <Row gap={8}><Chip tone="ok" icon="check">Completed</Chip>{r.doneAt ? <span className="w-sub">{timeText(r.doneAt)}</span> : null}<button type="button" className="w-link" style={{ border: 0, background: 'none', padding: 0, cursor: 'pointer', font: 'inherit', color: 'var(--p)' }} aria-label={`Undo ${r.name}`} onClick={() => onToggle(r)}>Undo</button></Row>
            : <Btn small icon="check" label={`Mark ${r.name} as completed`} disabled={!markable} onClick={() => onToggle(r)}>Complete</Btn>}</div>,
        ]) }))}
        empty={<Empty icon="users" title={!total ? 'No one has registered yet' : status === 'pending' && counts.all ? 'Everyone is completed' : status === 'done' && counts.all ? 'No one is completed yet' : 'No one matches'} text={!total ? 'People appear here as soon as they register.' : counts.all ? '' : 'Try another word or activity.'} />} />
      <Pager {...pager} />
      {selected ? (
        <Popup title={selected.name} sub={[selected.activities.join(', '), selected.start && selected.end ? timeLabel(selected) : ''].filter(Boolean).join(', ')} onClose={() => setSelected(null)}
          actions={<><Btn kind="g" onClick={() => setSelected(null)}>Close</Btn><Btn kind={selected.done ? 'g' : 'p'} icon={selected.done ? 'reset' : 'check'} disabled={!markable} onClick={() => { setSelected(null); onToggle(selected); }}>{selected.done ? 'Mark as pending' : 'Mark as completed'}</Btn></>}>
          <Row gap={8} style={{ marginBottom: 14 }}><Chip tone={selected.done ? 'ok' : 'warn'}>{selected.done ? 'Completed' : 'Pending'}</Chip><Chip tone="grey">{arrivedLabel(selected)}</Chip></Row>
          {selected.done ? <Kv label="Completed" value={[toDate(selected.doneAt) ? formatDateTime(selected.doneAt) : 'Yes', selected.doneBy ? `by ${selected.doneBy}` : ''].filter(Boolean).join(', ')} /> : null}
          {selected.details.map((d) => <Kv key={d.key} label={selected.activities.length > 1 ? d.key : d.label} value={d.value} />)}
          {selected.team ? <Kv label="Team leader" value={selected.lead?.name} /> : null}
          <Kv label="Phone" value={phone} href={`tel:${phone.replace(/[^\d+]/g, '')}`} />
          <Kv label="Email" value={email} href={`mailto:${email}`} />
          <Kv label="Institute ID" value={prof.instituteId} />
          <Kv label="Department" value={prof.department} />
          <Kv label="Organisation" value={prof.orgName} />
          {selected.team ? <><h3 style={{ margin: '18px 0 6px' }}>Team members</h3>{selected.people.map((p) => <Kv key={p.key} label={`${p.name}${p.role === 'leader' ? ' (leader)' : ''}`} value={p.phone || '—'} />)}</> : null}
        </Popup>
      ) : null}
    </Page>
  );
}
