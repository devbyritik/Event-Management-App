// Event categories + audience (visibility) options shared by the forms and lists.

export const CATEGORIES = [
  { value: 'Technical', label: 'Technical', icon: 'code-slash-outline' },
  { value: 'Hackathon', label: 'Hackathon', icon: 'laptop-outline' },
  { value: 'Workshop', label: 'Workshop', icon: 'construct-outline' },
  { value: 'Seminar', label: 'Seminar / Talk', icon: 'mic-outline' },
  { value: 'Cultural', label: 'Cultural', icon: 'musical-notes-outline' },
  { value: 'Sports', label: 'Sports', icon: 'football-outline' },
  { value: 'Fest', label: 'Annual Function / Fest', icon: 'balloon-outline' },
  { value: 'Other', label: 'Other', icon: 'sparkles-outline' },
];

// Activities suggested for each category. An organiser can pick from ANY category (a fest has sports,
// cultural and technical activities together) and add their own; the event's own category comes
// first in the list. Participants then choose which of them they register for.
export const SUBCATEGORIES = {
  Technical: ['Coding Contest', 'Quiz', 'Paper Presentation', 'Project Expo', 'Debugging', 'Web Design', 'Robotics', 'Tech Talk'],
  Hackathon: ['Web Development', 'Mobile Apps', 'AI / ML', 'IoT & Hardware', 'Blockchain', 'Cyber Security', 'Open Innovation'],
  Workshop: ['Hands-on Session', 'Bootcamp', 'Masterclass', 'Lab Session', 'Certification'],
  Seminar: ['Keynote', 'Panel Discussion', 'Guest Lecture', 'Q&A Session', 'Career Talk'],
  Cultural: ['Solo Singing', 'Group Singing', 'Solo Dance', 'Group Dance', 'Drama', 'Poetry', 'Painting', 'Photography', 'Fashion Show', 'Stand-up Comedy'],
  Sports: ['Cricket', 'Football', 'Basketball', 'Volleyball', 'Badminton', 'Table Tennis', 'Chess', 'Athletics', 'Kabaddi', 'Carrom'],
  Fest: ['Hackathon', 'Treasure Hunt', 'Talent Show', 'Gaming', 'Debate', 'Rangoli', 'Food Stall'],
  Other: [],
};

export const MAX_ACTIVITIES = 50; // per event
export const MAX_ACTIVITY_LENGTH = 40; // characters per activity name

// Every suggested activity, grouped: [{ value, label, group }], the given category's group first.
export function activityOptions(category) {
  const groups = CATEGORIES.map((c) => c.value).sort((a, b) => Number(b === category) - Number(a === category));
  return groups.flatMap((g) => (SUBCATEGORIES[g] || []).map((name) => ({ value: name, label: name, group: g === 'Fest' ? 'Fest specials' : categoryOf(g).label })));
}

export const categoryOf = (value) => CATEGORIES.find((c) => c.value === value) || null;

// Clean an activity list: trimmed, single spaces, no empties, no duplicates (case ignored), capped.
export function cleanActivities(list) {
  const seen = new Set();
  const out = [];
  (Array.isArray(list) ? list : []).forEach((a) => {
    const name = String(a ?? '').trim().replace(/\s+/g, ' ').slice(0, MAX_ACTIVITY_LENGTH);
    const key = name.toLowerCase();
    if (!name || seen.has(key)) return;
    seen.add(key);
    out.push(name);
  });
  return out.slice(0, MAX_ACTIVITIES);
}

// Activities an event offers ([] = none, register as before).
export const eventActivities = (event) => cleanActivities(event?.activities);

// May a participant choose more than one activity of this event?
export const allowsMultipleActivities = (event) => event?.multipleActivities === true && eventActivities(event).length > 1;

// The activities a registration chose ([] = registered without choosing, e.g. older registrations).
export const chosenActivities = (registration) => cleanActivities(registration?.activities);

// visibility:
//   'public' → every user on the platform (all organisations + external users)
//   'org'    → only members of the event's organisation
// Events without an organisation are always 'public'.
export const VISIBILITY = {
  public: { label: 'Everyone', short: 'Public', icon: 'globe-outline', desc: 'All users — every organisation and external users' },
  org: { label: 'Members only', short: 'Members only', icon: 'lock-closed-outline', desc: 'Only members of this organisation' },
};

export const visibilityOf = (event) => (event?.orgId && event?.visibility === 'org' ? 'org' : 'public');

export const visibilityLabel = (event) =>
  visibilityOf(event) === 'org' ? `Only ${event.orgName || 'organisation'} members` : 'Everyone';
