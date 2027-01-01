// "User queries" on the website (System Admin). The logic is in app/userQueries.jsx.
import { PRIORITY, refOf, statusOf, subLabel, topicLabel } from '../constants/queryTopics';
import { formatDateTime } from '../constants/rewards';
import { A, Btn, Chip, Empty, Field, Grid, Loading, Page, Pager, Search, Table, Tabs, plural, usePages } from './kit';

export default function UserQueriesWeb({ allowed, loading, error, total, shown, choices, tabs, filters, set, clear, anyFilter, hasMore, more, open }) {
  const [rows, pager] = usePages(shown, 15, JSON.stringify(filters));
  if (!allowed) return <Page title="User queries"><Empty icon="lock" title="Not available" text="Only a System Admin can see what people reported." /></Page>;
  const select = (key, label, props) => <Field as="select" label={label} value={filters[key]} options={choices[key]} onChange={(e) => set(key, e.target.value)} {...props} />;
  const top = (
    <>
      <div className="w-card w-queryfilters">
        <Search value={filters.search} onChange={(v) => set('search', v)} placeholder="Search by name, text or #number" />
        <Grid min={190} gap={14} fit>
          {select('org', 'Organisation')}
          {select('category', 'Category')}
          {choices.sub.length ? select('sub', 'Sub-category') : <Field as="select" label="Sub-category" value="" disabled options={[{ value: '', label: 'Choose a category first' }]} onChange={() => {}} />}
          {select('priority', 'Priority')}
        </Grid>
      </div>
      <Tabs value={filters.status} onChange={(v) => set('status', v)} options={tabs.map((t) => ({ ...t, alert: t.value === 'new' }))} />
    </>
  );
  return (
    <Page title="User queries" sub="Problems and suggestions people sent you" stick={top}>
      {loading ? <Loading /> : error ? <Empty icon="help" title="Could not load the queries" text={error} /> : (
        <>
          {anyFilter ? <div className="w-between"><span className="w-mut" aria-live="polite">{plural(shown.length, 'query', 'queries')} of {total}</span><button type="button" className="w-link" onClick={clear}>Clear filters</button></div> : null}
          <Table
            onRow={(r) => open({ id: r.key })}
            cols={[{ label: 'Problem', w: '40%' }, { label: 'From', w: '24%' }, { label: 'Sent', w: '18%' }, { label: 'Status', w: '18%' }]}
            rows={rows.map((q) => ({
              key: q.id,
              cells: [
                <div key="p"><A className="w-plain w-strong" href={`/query/${q.id}`} onClick={(e) => e.stopPropagation()}>{subLabel(q)}</A><div className="w-sub">{topicLabel(q)}, {refOf(q.id)}</div><div className="w-clamp w-querytext">{q.text}</div></div>,
                <div key="f"><div className="w-ink" style={{ fontWeight: 600 }}>{q.name || 'User'}</div><div className="w-sub">{q.orgName || 'No organisation'}</div></div>,
                q.createdAt ? formatDateTime(q.createdAt) : 'Just now',
                <div key="s" className="w-row" style={{ gap: 6 }}><Chip tone={statusOf(q).tone}>{statusOf(q).label}</Chip>{q.priority !== 'normal' ? <Chip tone={PRIORITY[q.priority].tone}>{PRIORITY[q.priority].label}</Chip> : null}{q.reopened ? <Chip tone="warn">Reopened</Chip> : null}</div>,
              ],
            }))}
            empty={<Empty icon={anyFilter ? 'filter' : 'check'} title={anyFilter ? 'Nothing matches these filters' : 'No queries yet'} text={anyFilter ? '' : 'Problems people report show here.'}>{anyFilter ? <Btn kind="s" onClick={clear}>Clear filters</Btn> : null}</Empty>}
          />
          <Pager {...pager} label="Query pages" />
          {hasMore ? <div><Btn kind="g" onClick={more}>Load older queries</Btn></div> : null}
        </>
      )}
    </Page>
  );
}
