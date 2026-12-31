import OrgLocationInput from '../components/OrgLocationInput';
import VenueMap from '../components/VenueMap';
import { MAX_SHORT_NAME, ORG_TYPES } from '../lib/organizations';
import { hasGeo, openInMaps } from '../lib/places';
import { roleMeta } from '../constants/roles';
import { Btn, Card, Chip, Empty, Field, Grid, Icon, Loading, Page, Person, Row, Search, Seg, Split, Table, plural } from './kit';

const LogoBox = ({ url, size = 44 }) => <span style={{ width: size, height: size, borderRadius: 12, background: url ? '#fff' : '#EFEBFF', border: '1px solid #E9E5F5', color: '#4F46E5', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flex: 'none', overflow: 'hidden' }}>{url ? <img src={url} alt="" style={{ maxWidth: '88%', maxHeight: '88%', objectFit: 'contain' }} /> : <Icon n="building" s={size * 0.5} />}</span>;

export function OrganisationsWeb({ allowed, orgs, items, loading, search, setSearch, onNew, onOpen, children }) {
  if (!allowed) return <Page title="Organisations"><Empty icon="lock" title="Not available" text="Only a System Admin can manage organisations." /></Page>;
  return (
    <Page title="Organisations" sub={plural(orgs.length, 'organisation')} actions={<Btn icon="plus" onClick={onNew}>New organisation</Btn>}>
      <div style={{ display: 'flex', maxWidth: 460 }}><Search value={search} onChange={setSearch} placeholder="Search organisations" /></div>
      {loading ? <Loading /> : (
        <Table onRow={(r) => onOpen(r.key)} cols={[{ label: 'Organisation', w: '46%' }, { label: 'Type', w: '18%' }, { label: 'City', w: '18%' }, { label: 'Departments', w: '18%' }]}
          rows={items.map((o) => ({ key: o.id, cells: [<div key="n" className="w-person"><LogoBox url={o.logoURL} /><a className="w-plain w-strong" href={`/organization/${o.id}`} onClick={(e) => { e.preventDefault(); }}>{o.name}</a></div>, o.type || '—', o.city || '—', (o.departments || []).length] }))}
          empty={<Empty icon="building" title={orgs.length ? 'No organisation matches your search' : 'No organisations yet'} />} />
      )}
      {children}
    </Page>
  );
}

export function OrganisationWeb({ org, sys, canEdit, members, staff, userCount, departments, newDept, setNewDept, addDept, removeDept, busy, logoBusy, changeLogo, deleteLogo, saveType, removeOrg, saveGeo, shortName, setShortName, shortChanged, saveShort }) {
  if (!org) return <Page title="Organisation"><Loading /></Page>;
  const main = (
    <>
      <Card title="Staff" action={canEdit ? <Btn icon="userplus" href={sys ? `/createAccount?orgId=${org.id}&orgName=${encodeURIComponent(org.name)}` : '/createAccount'}>{sys ? 'Add admin or head' : 'Add department head'}</Btn> : null}>
        {members === null ? <Loading /> : !staff.length ? <p className="w-mut">No staff yet.</p> : (
          <div className="w-list">{staff.map((m) => <div key={m.id}><Person name={m.fullName || 'Unnamed'} photo={m.photoURL} sub={[m.instituteId ? `ID ${m.instituteId}` : m.email, m.department].filter(Boolean).join(', ')} right={<Chip>{roleMeta(m.role).label}</Chip>} /></div>)}</div>
        )}
      </Card>
      <Card title="Departments">
        {departments.length ? <Row gap={10}>{departments.map((d) => <span key={d} className="w-chip" style={{ paddingRight: canEdit ? 4 : 10 }}>{d}{canEdit ? <button type="button" aria-label={`Remove ${d}`} disabled={busy} onClick={() => removeDept(d)} style={{ border: 0, background: 'none', color: 'inherit', cursor: 'pointer', padding: 4, display: 'inline-flex' }}><Icon n="x" s={14} /></button> : null}</span>)}</Row> : <p className="w-mut">No departments yet.</p>}
        {canEdit ? <form style={{ display: 'flex', gap: 12, marginTop: 18 }} onSubmit={(e) => { e.preventDefault(); addDept(); }}><div className="w-grow"><Field aria-label="New department" placeholder="Add a department" value={newDept} onChange={(e) => setNewDept(e.target.value)} /></div><Btn type="submit" icon="plus" busy={busy}>Add</Btn></form> : null}
      </Card>
    </>
  );
  const side = (
    <>
      <Card>
        <Row gap={16}><LogoBox url={org.logoURL} size={84} /><div className="w-grow"><h2 style={{ fontSize: 20, overflowWrap: 'anywhere' }}>{org.name}</h2><p className="w-mut">{[org.type, org.city].filter(Boolean).join(', ')}</p></div></Row>
        {canEdit ? <><Row gap={10} style={{ marginTop: 18 }}><Btn kind="s" icon="image" busy={logoBusy === 'upload'} disabled={!!logoBusy} onClick={changeLogo}>{org.logoURL ? 'Change logo' : 'Upload logo'}</Btn>{org.logoURL ? <Btn kind="d" busy={logoBusy === 'remove'} disabled={!!logoBusy} onClick={deleteLogo}>Remove</Btn> : null}</Row><p className="w-sub" style={{ marginTop: 12 }}>The logo is printed on ID cards.</p></> : null}
      </Card>
      {canEdit ? (
        <Card title="Location">
          <OrgLocationInput value={hasGeo(org) ? org.geo : null} onChange={saveGeo} disabled={busy} mapHeight={170} />
          <p className="w-sub" style={{ margin: '12px 0 18px' }}>Offered as the venue when someone creates an event, and found in the map search. Everyone can see it.</p>
          <form onSubmit={(e) => { e.preventDefault(); if (shortChanged) saveShort(); }}>
            <Field label="Short name" placeholder="e.g. DPGITM" value={shortName} maxLength={MAX_SHORT_NAME} onChange={(e) => setShortName(e.target.value)} />
            {shortChanged ? <div style={{ marginTop: 12 }}><Btn type="submit" busy={busy}>Save short name</Btn></div> : null}
          </form>
        </Card>
      ) : hasGeo(org) ? (
        <Card title="Location"><VenueMap geo={org.geo} height={170} onPress={() => openInMaps(org.geo, org.name)} /><p className="w-mut" style={{ marginTop: 10 }}>{org.geo.address}</p></Card>
      ) : null}
      <Grid min={90} gap={12}>{[[staff.length, 'Staff'], [userCount, 'Users'], [departments.length, 'Departments']].map(([n, l]) => <Card key={l} style={{ padding: 14 }}><div className="w-num" style={{ fontSize: 24 }}>{members ? n : '–'}</div><div className="w-sub">{l}</div></Card>)}</Grid>
      {sys ? <Card title="Type"><Seg options={ORG_TYPES.map((t) => ({ value: t, label: t }))} value={org.type} disabled={busy} onChange={saveType} /><div style={{ marginTop: 22 }}><Btn kind="d" icon="trash" onClick={removeOrg}>Delete organisation</Btn></div></Card> : null}
    </>
  );
  return <Page title={org.name} back={sys ? { href: '/organizations', label: 'Organisations' } : null} sub={canEdit ? 'Departments, staff, logo and location' : 'Departments and staff'}><Split main={main} side={side} /></Page>;
}
