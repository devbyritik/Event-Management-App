// "Report a problem" and "My queries" on the website. The logic is in app/help.jsx.
import { LIMITS, refOf, statusOf, subLabel, topicLabel, TOPICS } from '../constants/queryTopics';
import { formatDateTime } from '../constants/rewards';
import { queryErrorText } from '../lib/queries';
import { A, Btn, Card, Chip, Empty, Field, Grid, Icon, Loading, Note, Page, Tabs } from './kit';
import { ShotList } from './Query';

const pick = (first, list) => [{ value: '', label: first }, ...list];

function Mine({ q }) {
  const last = (q.messages || [])[(q.messages || []).length - 1];
  const s = statusOf(q);
  return (
    <A href={`/query/${q.id}`} className={`w-card w-query${q.userUnread ? ' w-unread' : ''}`}>
      <div className="w-between">
        <div><div className="w-strong" style={{ fontSize: 17 }}>{subLabel(q)}</div><div className="w-sub">{topicLabel(q)}, {refOf(q.id)}, {q.createdAt ? formatDateTime(q.createdAt) : 'just now'}</div></div>
        <Chip tone={s.tone}>{s.mine}</Chip>
      </div>
      <p className="w-mut w-clamp">{q.text}</p>
      {last?.from === 'admin' ? <div className="w-queryanswer">{q.userUnread ? <i role="img" aria-label="New answer" /> : null}<span className="w-cut">Answer: {last.text}</span></div> : null}
    </A>
  );
}

export default function HelpWeb({ tab, setTab, tabs, unread, items, loaded, error, form, set, errors, subs, events, addShots, removeShot, adding, send, sending, full, email }) {
  return (
    <Page title="Report a problem" sub="Send a query to the System Admins and follow the answer" back={{ href: '/profile', label: 'Profile' }} narrow
      stick={<Tabs value={tab} onChange={setTab} options={tabs.map((t) => ({ ...t, alert: t.value === 'mine' && unread > 0 }))} />}>
      {tab === 'mine' ? (
        !loaded ? <Loading /> : !items.length ? <Empty icon={error ? 'help' : 'chat'} title={error ? 'Could not load your queries' : 'No queries yet'} text={error || 'When you report a problem, its status and the answer show here.'}>{error ? null : <Btn onClick={() => setTab('new')}>Report a problem</Btn>}</Empty>
          : <div className="w-col" style={{ gap: 14 }}>{items.map((q) => <Mine key={q.id} q={q} />)}</div>
      ) : (
        <Card>
          <form className="w-col" style={{ gap: 20 }} onSubmit={(e) => { e.preventDefault(); send(); }}>
            {full ? <Note>{queryErrorText({ code: 'query/limit' })}</Note> : null}
            <Grid min={230} gap={18} fit>
              <Field as="select" label="What is it about?" value={form.category} error={errors.category} onChange={(e) => set('category', e.target.value)} options={pick('Choose a category', TOPICS.map((t) => ({ value: t.key, label: t.label })))} />
              <Field as="select" label={form.category === 'idea' ? 'What kind of suggestion?' : 'What is the problem?'} value={form.sub} error={errors.sub} disabled={!form.category} onChange={(e) => set('sub', e.target.value)} options={pick(form.category ? 'Choose one' : 'Choose a category first', subs)} />
            </Grid>
            {events.length ? <Field as="select" label="Event (optional)" value={form.eventId} onChange={(e) => set('eventId', e.target.value)} options={pick('Not about one event', events)} /> : null}
            <Field as="textarea" label="Tell us more" placeholder="What did you do, and what happened?" maxLength={LIMITS.text} style={{ minHeight: 150 }} value={form.text} error={errors.text} hint={`${form.text.length} of ${LIMITS.text} characters`} onChange={(e) => set('text', e.target.value)} />
            <div className="w-field">
              <span className="w-strong" style={{ fontSize: 14 }}>Screenshots (optional, up to {LIMITS.shots})</span>
              <div className="w-shots">
                <ShotList images={form.shots} onRemove={sending ? undefined : removeShot} />
                {form.shots.length < LIMITS.shots ? <button type="button" className="w-addshot" onClick={addShots} disabled={adding || sending}>{adding ? <span className="w-spin" /> : <Icon n="image" />}<span>{adding ? 'Adding…' : 'Add'}</span></button> : null}
              </div>
            </div>
            <div className="w-between">
              <button type="button" className="w-link" onClick={email}>Email us instead</button>
              <Btn type="submit" icon="send" busy={sending} disabled={full || adding}>Send</Btn>
            </div>
          </form>
        </Card>
      )}
    </Page>
  );
}
