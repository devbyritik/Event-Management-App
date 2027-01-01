// "Report a problem": the categories, the statuses, and the System Admin's filters.
// Saved queries keep the keys below, so a label can be reworded but a key must stay.
import { Brand } from './brand';

const t = (key, label, icon, subs) => ({ key, label, icon, subs: [...subs.map(([k, l]) => ({ key: k, label: l })), { key: 'other', label: 'Other' }] });

export const TOPICS = [
  t('account', 'Login and account', 'key-outline', [['login', 'Login or password'], ['verify', 'Email verification'], ['details', 'Wrong details in my profile'], ['photo', 'Profile picture']]),
  t('events', 'Events', 'calendar-outline', [['register', 'Can’t register'], ['missing', 'Event not showing'], ['details', 'Wrong event details'], ['create', 'Creating or requesting an event']]),
  t('teams', 'Teams', 'people-outline', [['invite', 'Invite not received'], ['join', 'Can’t join a team'], ['manage', 'Creating or changing a team']]),
  t('tickets', 'Tickets and scanning', 'qr-code-outline', [['open', 'Ticket not opening'], ['scan', 'Scan failed'], ['attendance', 'Wrong attendance']]),
  t('results', 'Certificates and results', 'ribbon-outline', [['missing', 'Certificate not received'], ['name', 'Wrong name or position'], ['points', 'Wrong points or rank'], ['download', 'Can’t download']]),
  t('idcards', 'ID cards', 'card-outline', [['details', 'Wrong photo or details'], ['download', 'Can’t download']]),
  t('messages', 'Messages and announcements', 'chatbubbles-outline', [['receive', 'Not received'], ['send', 'Can’t send'], ['reminder', 'Notifications and reminders']]),
  t('organisation', 'Organisation', 'business-outline', [['missing', 'Organisation not listed'], ['department', 'Wrong or missing department'], ['details', 'Wrong details or location']]),
  t('app', 'App or website', 'phone-portrait-outline', [['crash', 'Crash or blank screen'], ['slow', 'Slow or not loading'], ['design', 'Design problem']]),
  t('safety', 'Person or content', 'flag-outline', [['abuse', 'Abuse or harassment'], ['fake', 'Fake event or account'], ['spam', 'Spam or wrong content']]),
  t('idea', 'Suggestion', 'bulb-outline', [['feature', 'New feature'], ['improve', 'Improve something']]),
];

export const topicOf = (key) => TOPICS.find((x) => x.key === key) || null;
export const topicLabel = (q) => topicOf(q?.category)?.label || 'Other';
export const subLabel = (q) => topicOf(q?.category)?.subs.find((s) => s.key === q?.sub)?.label || 'Other';

export const LIMITS = { minText: 10, text: 2000, message: 1000, note: 1000, shots: 3, open: 5 };

// `mine`: how the person who sent it reads the status.
export const STATUS = {
  new: { label: 'New', mine: 'Sent', icon: 'mail-unread-outline', color: Brand.info, bg: Brand.infoSoft, tone: '' },
  progress: { label: 'In progress', mine: 'In progress', icon: 'time-outline', color: '#92560A', bg: Brand.warningSoft, tone: 'warn' },
  solved: { label: 'Solved', mine: 'Solved', icon: 'checkmark-circle-outline', color: '#066046', bg: Brand.successSoft, tone: 'ok' },
  rejected: { label: 'Rejected', mine: 'Closed', icon: 'close-circle-outline', color: '#A8231A', bg: Brand.errorSoft, tone: 'bad' },
};
export const statusOf = (q) => STATUS[q?.status] || STATUS.new;
export const isOpen = (q) => q?.status === 'new' || q?.status === 'progress';
// What the System Admin can set. ("New" is only ever set by sending or reopening.)
export const NEXT_STATUS = ['progress', 'solved', 'rejected'].map((value) => ({ value, label: STATUS[value].label }));

export const PRIORITY = {
  low: { label: 'Low', color: Brand.textMuted, tone: 'grey' },
  normal: { label: 'Normal', color: Brand.primary, tone: '' },
  urgent: { label: 'Urgent', color: Brand.error, tone: 'bad' },
};

export const refOf = (id) => `#${String(id || '').slice(0, 6).toUpperCase()}`;

// The person who sent it can write again after an answer, or to reopen a finished one.
// (Not several times in a row, so a query can't be used to flood the admins.)
export const canWrite = (q) => {
  if (!q) return false;
  const list = q.messages || [];
  return !isOpen(q) || list[list.length - 1]?.from === 'admin';
};

// ---------- the System Admin's filters ----------
export const NO_FILTERS = { status: 'all', org: 'all', category: 'all', sub: 'all', priority: 'all', search: '' };
const orgKey = (q) => q.orgId || 'none';

export function filterQueries(list, f, skip = []) {
  const on = (k) => f[k] && f[k] !== 'all' && !skip.includes(k);
  const words = String(f.search || '').trim().toLowerCase().replace(/^#/, '').split(/\s+/).filter(Boolean);
  return list.filter((q) => {
    if (on('status') && q.status !== f.status) return false;
    if (on('org') && orgKey(q) !== f.org) return false;
    if (on('category') && q.category !== f.category) return false;
    if (on('sub') && q.sub !== f.sub) return false;
    if (on('priority') && (q.priority || 'normal') !== f.priority) return false;
    if (!words.length) return true;
    const text = `${refOf(q.id)} ${q.name} ${q.email} ${q.orgName} ${q.department} ${q.eventTitle} ${topicLabel(q)} ${subLabel(q)} ${q.text}`.toLowerCase();
    return words.every((w) => text.includes(w));
  });
}

// The choices of each filter with how many queries each would show, given the other filters.
export function filterChoices(list, f) {
  const count = (rows, key) => rows.reduce((m, q) => m.set(key(q), (m.get(key(q)) || 0) + 1), new Map());
  const choice = (value, label, n) => ({ value, label: `${label} (${n || 0})`, count: n || 0 });
  const forOrg = filterQueries(list, f, ['org']);
  const forCat = filterQueries(list, f, ['category', 'sub']);
  const forSub = filterQueries(list, f, ['sub']);
  const forStatus = filterQueries(list, f, ['status']);
  const forPriority = filterQueries(list, f, ['priority']);
  const names = new Map(list.map((q) => [orgKey(q), q.orgId ? q.orgName || 'Organisation' : 'No organisation']));
  const o = count(forOrg, orgKey);
  const c = count(forCat, (q) => q.category);
  const s = count(forSub, (q) => q.sub);
  const st = count(forStatus, (q) => q.status);
  const p = count(forPriority, (q) => q.priority || 'normal');
  return {
    org: [choice('all', 'All organisations', forOrg.length), ...[...names].sort((a, b) => (a[0] === 'none') - (b[0] === 'none') || a[1].localeCompare(b[1])).map(([k, l]) => choice(k, l, o.get(k)))],
    category: [choice('all', 'All categories', forCat.length), ...TOPICS.map((x) => choice(x.key, x.label, c.get(x.key)))],
    sub: f.category === 'all' ? [] : [choice('all', 'All sub-categories', forSub.length), ...(topicOf(f.category)?.subs || []).map((x) => choice(x.key, x.label, s.get(x.key)))],
    priority: [choice('all', 'Any priority', forPriority.length), ...Object.entries(PRIORITY).map(([k, v]) => choice(k, v.label, p.get(k)))],
    status: [['all', 'All', forStatus.length], ...Object.entries(STATUS).map(([k, v]) => [k, v.label, st.get(k) || 0])].map(([value, label, n]) => ({ value, label, count: n })),
  };
}
// Changing the category clears the sub-category.
export const withFilter = (f, key, value) => ({ ...f, [key]: value, ...(key === 'category' ? { sub: 'all' } : null) });
export const filtersOn = (f) => ['org', 'category', 'sub', 'priority'].filter((k) => f[k] !== 'all').length;
