// Activities with their own settings (events with 2 or more activities).
//
// events/{id} (and eventRequests/{id}) store:
//   activities:   ['Cricket', …]        the names, also read by older app versions
//   activityPlan: [{ id, name, mode, min, max, start, end, venue, limit }]
//     id     'a1', 'a2' …               never changes once the event is created
//     mode   'solo' | 'team' | 'both'   both = alone, or with a team
//     min/max people per team, leader included ('solo': 1 / 1, 'both': min is always 1)
//     start / end                       inside the event's own dates
//     venue  '' = the event's venue     limit  null = no limit of its own
//   ticketScan: 'once' | 'daily'        how often the entry ticket can be scanned
// Events with no or one activity, and older events, have no activityPlan and work as before.
import { toDate } from '../constants/rewards';
import { MAX_TEAM } from './teams';

export const MODES = {
  solo: { label: 'Solo', icon: 'person-outline' },
  team: { label: 'Team', icon: 'people-outline' },
  both: { label: 'Solo or team', icon: 'git-compare-outline' },
};

// Usual formats, so the organiser rarely has to change them.
const USUAL = {
  Hackathon: ['both', 1, 4],
  Cricket: ['team', 11, 15], Football: ['team', 11, 16], Basketball: ['team', 5, 12], Volleyball: ['team', 6, 12], Kabaddi: ['team', 7, 12],
  'Group Singing': ['team', 2, 10], 'Group Dance': ['team', 2, 15], Drama: ['team', 2, 15], 'Treasure Hunt': ['team', 2, 5],
};

const HOUR = 36e5;
const ms = (d) => toDate(d)?.getTime() ?? NaN;

export const newActivity = (name) => {
  const [mode, min, max] = USUAL[name] || ['solo', 1, 1];
  return { name, mode, min, max, start: null, end: null, venue: '', limit: '' };
};

// Keep the settings of activities that stay, add new ones, drop removed ones (same order as `names`).
export const syncPlan = (plan, names) => names.map((name) => plan.find((a) => a.name === name) || newActivity(name));

export function withMode(activity, mode) {
  if (mode === 'solo') return { ...activity, mode, min: 1, max: 1 };
  const max = activity.max >= 2 ? activity.max : 4;
  return { ...activity, mode, min: mode === 'both' ? 1 : Math.max(2, activity.min), max };
}

// First suggestion for a time: after the latest activity that is already set, one hour long.
export function suggestTime(plan, eventStart, eventEnd) {
  const from = ms(eventStart);
  const to = ms(eventEnd);
  const latest = Math.max(from, ...plan.filter((a) => a.end).map((a) => ms(a.end)));
  const start = latest < to ? latest : from;
  return { start: new Date(start), end: new Date(Math.min(start + HOUR, to)) };
}

// Two activities clash when they share any time. One ending exactly when the other starts is fine.
export const clash = (a, b) => ms(a.start) < ms(b.end) && ms(b.start) < ms(a.end);

export const clashesWith = (activity, plan) => (activity.start && activity.end
  ? plan.filter((b) => b.name !== activity.name && b.start && b.end && clash(activity, b))
  : []);

// Said as soon as the times are set. 12:00 PM is easily chosen for midnight.
export const endProblem = (a) => (a.start && a.end && ms(a.end) <= ms(a.start)
  ? `It must end after it starts.${toDate(a.end).getHours() === 12 ? ' 12:00 PM is noon. For midnight, choose 12:00 AM of the next day.' : ''}`
  : '');

// { [name]: 'what to fix' }, or null when everything is fine.
export function planErrors(plan, eventStart, eventEnd) {
  const out = {};
  plan.forEach((a) => {
    const n = Number(a.limit);
    if (!a.start || !a.end) out[a.name] = 'Set the time of this activity';
    else if (endProblem(a)) out[a.name] = endProblem(a);
    else if (ms(a.start) < ms(eventStart) || ms(a.end) > ms(eventEnd)) out[a.name] = 'The time must be inside the event’s start and end';
    else if (a.mode !== 'solo' && !(a.min >= 1 && a.min <= a.max && a.max >= 2 && a.max <= MAX_TEAM)) out[a.name] = `Team size must be up to ${MAX_TEAM}, minimum ≤ maximum`;
    else if (String(a.limit ?? '').trim() && !(Number.isInteger(n) && n > 0)) out[a.name] = 'The limit must be a whole number greater than 0';
    else if (String(a.limit ?? '').trim() && n < a.min) out[a.name] = `The limit is smaller than one team (${a.min} people)`;
  });
  return Object.keys(out).length ? out : null;
}

// Form → database.
export const planToSave = (plan) => plan.map((a, i) => ({
  id: `a${i + 1}`,
  name: a.name,
  mode: a.mode,
  min: a.mode === 'solo' ? 1 : a.min,
  max: a.mode === 'solo' ? 1 : a.max,
  start: a.start,
  end: a.end,
  venue: a.venue.trim(),
  limit: String(a.limit ?? '').trim() ? Number(a.limit) : null,
}));

// Database → the plan of an event or request, with real dates ([] = no plan).
export const eventPlan = (event) => (Array.isArray(event?.activityPlan) ? event.activityPlan : [])
  .filter((a) => a?.name && MODES[a.mode])
  .map((a) => ({ ...a, start: toDate(a.start), end: toDate(a.end), venue: a.venue || '', limit: a.limit ?? null }));

// Database → form (a reviewer turning a request into an event).
export const planToForm = (event) => eventPlan(event).map((a) => ({ ...newActivity(a.name), ...a, limit: a.limit ? String(a.limit) : '' }));

// 'Solo' · 'Team of 11–15' · 'Solo or team of up to 4'
export function modeLabel({ mode, min, max }) {
  if (mode === 'solo') return 'Solo';
  if (mode === 'both') return `Solo or team of up to ${max}`;
  return `Team of ${min === max ? min : `${min}–${max}`}`;
}

const DAY = { weekday: 'short', day: 'numeric', month: 'short' };
const TIME = { hour: 'numeric', minute: '2-digit' };
// 'Sat, 9 Jan, 10:00 am to 12:00 pm' (the end's day only when it is another day)
export function timeLabel({ start, end }) {
  const a = toDate(start);
  const b = toDate(end);
  if (!a || !b) return 'Time not set';
  const day = (d) => d.toLocaleDateString('en-IN', DAY);
  const time = (d) => d.toLocaleTimeString('en-IN', TIME);
  return `${day(a)}, ${time(a)} to ${isMultiDay(a, b) ? `${day(b)}, ` : ''}${time(b)}`;
}

// Does the event touch more than one calendar day?
export function isMultiDay(start, end) {
  const a = toDate(start);
  const b = toDate(end);
  return !!a && !!b && a.toDateString() !== b.toDateString();
}
