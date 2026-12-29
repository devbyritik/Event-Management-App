import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { CATEGORIES } from '../constants/eventMeta';
import { Btn, Card, Empty, EventCard, Grid, Loading, Page, Search, Split, Tabs } from './kit';

function Options({ label, name, value, onChange, options }) {
  return (
    <fieldset style={{ border: 0, margin: 0, padding: '0 0 18px', minWidth: 0 }}>
      <legend style={{ fontSize: 14, fontWeight: 600, padding: '0 0 6px' }}>{label}</legend>
      {options.map(([v, text]) => (
        <label key={v} className="w-mut" style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 34, cursor: 'pointer' }}>
          <input type="radio" name={name} checked={value === v} onChange={() => onChange(v)} style={{ width: 18, height: 18, margin: 0, accentColor: '#4F46E5' }} />{text}
        </label>
      ))}
    </fieldset>
  );
}

export default function DiscoverWeb({ events, loading, now, when, setWhen, tabs, filters, setFilters, defaults, active, clearAll, search, setSearch, hasOrg, orgName, staff }) {
  const { q, focus } = useLocalSearchParams();
  useEffect(() => { if (q !== undefined) setSearch(String(q)); }, [q, setSearch]);
  const [showFilters, setShowFilters] = useState(false); // small screens only
  const set = (k) => (v) => setFilters({ ...filters, [k]: v });
  const filterCount = Object.keys(defaults).filter((k) => filters[k] !== defaults[k]).length;
  const side = (
    <Card title="Filters" action={filterCount ? <button type="button" className="w-link" onClick={() => setFilters(defaults)}>Reset</button> : null}>
      {hasOrg ? <Options label="Organisation" name="scope" value={filters.scope} onChange={set('scope')} options={[['all', 'Everywhere'], ['mine', orgName || 'My organisation'], ['other', 'Other / open']]} /> : null}
      <Options label="Participation" name="type" value={filters.type} onChange={set('type')} options={[['any', 'Any'], ['Individual', 'Solo'], ['Team', 'Team']]} />
      <Options label="Entry fee" name="price" value={filters.price} onChange={set('price')} options={[['any', 'Any'], ['free', 'Free'], ['paid', 'Paid']]} />
      <Options label="Category" name="category" value={filters.category} onChange={set('category')} options={[['any', 'All categories'], ...CATEGORIES.map((c) => [c.value, c.label])]} />
    </Card>
  );
  const main = loading ? <Loading /> : events.length ? <Grid min={250}>{events.map((e) => <EventCard key={e.id} event={e} now={now} />)}</Grid> : (
    <Empty icon="search" title={active ? 'No events match' : 'No upcoming events'} text={active ? 'Try another word or clear the filters.' : 'New events show up here as soon as they are approved.'}>
      {active ? <Btn kind="s" onClick={clearAll}>Clear filters</Btn> : null}
    </Empty>
  );
  return (
    <Page title="Discover" sub="Events from your organisation and public events from everywhere."
      actions={staff || hasOrg ? <Btn icon="plus" href="/organizeEvent">{staff ? 'Create event' : 'Request an event'}</Btn> : null}>
      <Search key={focus || 'search'} value={search} onChange={setSearch} placeholder="Search events, venues, organisers" autoFocus={!!focus} />
      <Tabs value={when} onChange={setWhen} options={tabs} />
      <div className="w-filterbtn"><Btn kind="g" icon="filter" aria-expanded={showFilters} onClick={() => setShowFilters(!showFilters)}>{`${showFilters ? 'Hide' : 'Show'} filters${filterCount ? ` (${filterCount})` : ''}`}</Btn></div>
      <Split sideFirst side={<div className="w-filters" data-open={showFilters}>{side}</div>} main={main} />
    </Page>
  );
}
