// Event categories + audience (visibility) options shared by the forms and lists.

export const CATEGORIES = [
  { value: 'Technical', label: 'Technical', icon: 'code-slash-outline' },
  { value: 'Hackathon', label: 'Hackathon', icon: 'laptop-outline' },
  { value: 'Workshop', label: 'Workshop', icon: 'construct-outline' },
  { value: 'Seminar', label: 'Seminar / Talk', icon: 'mic-outline' },
  { value: 'Cultural', label: 'Cultural', icon: 'musical-notes-outline' },
  { value: 'Sports', label: 'Sports', icon: 'football-outline' },
  { value: 'Other', label: 'Other', icon: 'sparkles-outline' },
];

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
