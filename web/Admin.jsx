import { ROLE_META, normalizeRole } from '../constants/roles';
import { formatDateTime } from '../constants/rewards';
import { Btn, Card, Chip, Empty, Loading, Meta, Page, Person, Poster, Row, Search, Table, Tabs } from './kit';

export function AdminWeb({ allowed, sub, tab, setTab, count, loading, noOrg, events, canApprove, onOpen, onReject, onApprove, users, children }) {
  if (!allowed) return <Page title="Admin panel"><Empty icon="lock" title="Not available" text="Only System Admins and Organisation Admins can open this page." /></Page>;
  return (
    <Page title="Admin panel" sub={sub}>
      <Tabs value={tab} onChange={setTab} options={[{ value: 'events', label: 'Approvals', count, alert: true }, { value: 'roles', label: 'Users and roles' }]} />
      {tab === 'roles' ? users : noOrg ? <Empty icon="building" title="No organisation yet" text="Your account is not linked to an organisation. Ask the System Admin to assign you to one." /> : loading ? <Loading /> : !events.length ? <Empty icon="check" title="All caught up" text="There are no events waiting for approval." /> : (
        <div className="w-col" style={{ gap: 16 }}>
          {events.map((e) => (
            <div key={e.id} className="w-rowcard" style={{ alignItems: 'stretch' }}>
              <Poster event={e} cols={5} rows={4} />
              <div className="w-rowmain">
                <Row gap={10}><h3>{e.title}</h3><Chip tone="warn">Pending review</Chip></Row>
                <Meta icon="user">{[e.organizerName, e.department, e.requestedByName ? `requested by ${e.requestedByName}` : ''].filter(Boolean).join(', ')}</Meta>
                <Meta icon="building">{e.orgName || 'Platform event (no organisation)'}</Meta>
                <Meta icon="clock">{formatDateTime(e.startDate)}</Meta>
                <p className="w-mut w-clamp" style={{ fontSize: 14 }}>{e.description}</p>
                {canApprove(e) ? null : <p className="w-sub">Waiting for the Organisation Admin of {e.orgName || 'this organisation'}.</p>}
              </div>
              <div className="w-manageactions"><Btn kind="g" onClick={() => onOpen(e)}>View</Btn>{canApprove(e) ? <><Btn kind="d" onClick={() => onReject(e)}>Reject</Btn><Btn kind="ok" icon="check" onClick={() => onApprove(e)}>Approve</Btn></> : null}</div>
            </div>
          ))}
        </div>
      )}
      {children}
    </Page>
  );
}

export function AdminUsersWeb({ sys, meId, myOrg, canCreate, search, setSearch, onSearch, searching, results, clearResults, people, total, loading, roleFilter, setRoleFilter, canEdit, onEdit, children }) {
  const table = (list, empty) => (
    <Table key={roleFilter} visible={6} label="People, scroll for more" cols={[{ label: 'Name', w: '32%' }, { label: 'Role', w: '18%' }, { label: 'Organisation', w: '22%' }, { label: 'Department', w: '16%' }, { label: '', w: '12%' }]}
      rows={list.map((u) => ({ key: u.id, mine: u.id === meId, cells: [
        <Person key="p" size={36} name={u.fullName || 'Unnamed'} note={u.id === meId ? '(you)' : ''} photo={u.photoURL} sub={u.instituteId ? `ID ${u.instituteId}` : u.email} />,
        <Chip key="r" tone={normalizeRole(u.role) === 'user' ? 'grey' : ''}>{ROLE_META[normalizeRole(u.role)].label}</Chip>, u.orgName || (normalizeRole(u.role) === 'sysadmin' ? 'Platform' : 'External'), u.department || '—',
        canEdit(u) ? <Btn key="e" kind="s" small onClick={() => onEdit(u)}>Change role</Btn> : ''] }))}
      empty={<Card><p className="w-mut">{empty}</p></Card>} />
  );
  return (
    <>
      <div className="w-between">
        <Row gap={10} style={{ flex: '1 1 340px', maxWidth: 560 }}><Search value={search} onChange={setSearch} onSubmit={onSearch} placeholder="Find by Institute ID or email" /><Btn kind="s" busy={searching} onClick={onSearch}>Find</Btn></Row>
        <Row gap={10}>{sys || myOrg ? <Btn kind="g" icon="building" href={sys ? '/organizations' : `/organization/${myOrg}`}>{sys ? 'Organisations' : 'My organisation'}</Btn> : null}{canCreate ? <Btn icon="plus" href="/createAccount">Create account</Btn> : null}</Row>
      </div>
      {results !== null ? <><div className="w-between"><h2>Search result</h2><button type="button" className="w-link" onClick={clearResults}>Clear</button></div>{table(results, 'No user found with that Institute ID or email.')}</> : null}
      <div className="w-between"><h2>{sys ? 'Staff' : 'Members'}, {total}</h2></div>
      <Tabs value={roleFilter} onChange={setRoleFilter} options={[{ value: 'all', label: 'All' }, ...(sys ? [{ value: 'sysadmin', label: 'System Admins' }] : []), { value: 'orgadmin', label: 'Org Admins' }, { value: 'head', label: 'Heads' }, ...(sys ? [] : [{ value: 'user', label: 'Users' }])]} />
      {loading ? <Loading /> : table(people, 'No one with this role yet.')}
      {children}
    </>
  );
}
