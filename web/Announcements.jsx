import { audienceLabel, timeAgo } from '../lib/announcements';
import { isTimed } from '../components/AnnouncementCard';
import { Avatar, Btn, Chip, Empty, Icon, Loading, Page, Row, Tabs } from './kit';

const KIND_ICON = { invite: 'users', results: 'award', approval: 'shield', request: 'inbox' };

export default function AnnouncementsWeb({ items, all, loading, error, now, filter, setFilter, unreadCount, isUnread, markRead, canPost, onNew, onMarkAll, openTarget, canDelete, onDelete, onAccept, onDecline, busy, children }) {
  return (
    <Page narrow title="Announcements" sub="News from organisers, invitations, reminders and results."
      actions={unreadCount || canPost ? <>{unreadCount ? <Btn kind="g" icon="check" onClick={onMarkAll}>Mark all read</Btn> : null}{canPost ? <Btn icon="plus" onClick={onNew}>New announcement</Btn> : null}</> : null}
      stick={all.length ? <Tabs value={filter} onChange={setFilter} options={[{ value: 'all', label: 'All', count: all.length }, { value: 'unread', label: 'Unread', count: unreadCount, alert: true }]} /> : null}>
      {loading ? <Loading /> : !items.length ? (
        <Empty icon="bell" title={error ? 'Could not load announcements' : filter === 'unread' && all.length ? 'All caught up' : 'No announcements yet'} text={error ? 'Check your connection and reload the page.' : canPost ? 'Post one to keep everyone in the loop.' : 'Updates appear here as soon as they are posted.'} />
      ) : (
        <div className="w-col" style={{ gap: 10 }}>
          {items.map((a) => {
            const unread = isUnread(a, now);
            const target = a.link ? 'Open' : a.openCertificates ? 'View certificate' : a.eventId ? 'View event' : '';
            return (
              <article key={a.id} className={`w-news${unread ? ' w-newsnew' : ''}`}>
                {a.auto || a.kind === 'invite' ? <span className="w-av" style={{ width: 38, height: 38 }}><Icon n={KIND_ICON[a.kind] || 'clock'} s={18} /></span> : <Avatar name={a.authorName || 'Staff'} size={38} />}
                <div className="w-newsbody">
                  <div className="w-newstext">
                    <Row gap={8}><h3>{a.title}</h3>{a.priority === 'important' ? <Chip tone="bad">Important</Chip> : null}{unread ? <Chip>New</Chip> : null}</Row>
                    {a.message ? <p>{a.message}</p> : null}
                    <div className="w-sub">{[a.auto ? '' : a.authorName, a.auto && !isTimed(a) ? 'Reminder' : timeAgo(a.createdAt, now), !a.auto && a.scope && a.scope !== 'public' ? `sent to ${audienceLabel(a)}` : ''].filter(Boolean).join(', ')}</div>
                  </div>
                  <div className="w-newsactions">
                    {canDelete(a) ? <Btn small kind="n" icon="trash" onClick={() => onDelete(a)}>Delete</Btn> : null}
                    {unread ? <Btn small kind="n" onClick={() => markRead(a.id)}>Mark as read</Btn> : null}
                    {a.kind === 'invite' ? <><Btn small kind="g" disabled={busy} onClick={() => onDecline(a)}>Decline</Btn><Btn small icon="check" busy={busy} onClick={() => onAccept(a)}>Accept</Btn></> : target ? <Btn small kind="s" onClick={() => { markRead(a.id); openTarget(a); }}>{target}</Btn> : null}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
      {children}
    </Page>
  );
}
