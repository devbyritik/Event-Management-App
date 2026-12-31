// What a participant will perform: "dance" asks for the dance type and the song, "singing" for the
// song, and so on. The questions come from the activity's NAME, so an organiser sets nothing up and
// their own names ("Duet Singing", "Classical Dance Battle") work too. Sports, quizzes, coding and
// other activities with nothing to prepare ask nothing.
//
// The answers are saved with the registration (registrations.details) and exported with the
// participants. Only an admin can write to a registration after it is made, so they stay as given.
//   details: { 'Solo Dance: Dance type': 'Bharatanatyam', 'Solo Dance: Song': '…' }
export const MAX_DETAIL = 100; // characters per answer

const SONG = { label: 'Song', placeholder: 'e.g. Tum Hi Ho' };
const KINDS = [
  { match: /\b(danc(e|es|er|ers|ing)|choreography)\b|नृत्य|डांस/i, fields: [{ label: 'Dance type', placeholder: 'e.g. Classical, Hip hop, Bhangra' }, SONG] },
  { match: /\b(sing|singing|singers?|songs?|vocals?|karaoke)\b|गायन|गीत/i, fields: [SONG] },
  { match: /\b(instruments?|instrumental|guitar|piano|keyboard playing|tabla|flute|violin|drums|(music(al)?|rock) band|band performance|battle of (the )?bands)\b/i, fields: [{ label: 'Instrument', placeholder: 'e.g. Guitar' }, { label: 'Song or tune', placeholder: 'What will you play?' }] },
  { match: /\b(drama|skit|natak|nukkad|theat(re|er)|(one[- ]act|street|stage) play|mono[- ]?act(ing)?|mime|acting)\b|नाटक/i, fields: [{ label: 'Title', placeholder: 'Name of the drama or skit' }, { label: 'Theme', placeholder: 'What is it about? e.g. Save water' }] },
  { match: /\b(poe(m|ms|t|try)|shayari|kavita|kavi sammelan|spoken word)\b|कविता|शायरी/i, fields: [{ label: 'Poem', placeholder: 'Name or first line of the poem' }, { label: 'Language', placeholder: 'e.g. Hindi, English' }] },
  { match: /\b(stand[- ]?up|comedy|mimicry)\b/i, fields: [{ label: 'Topic', placeholder: 'What is your act about?' }] },
  { match: /\b(story ?telling|speech|elocution|declamation)\b/i, fields: [{ label: 'Topic', placeholder: 'What will you speak about?' }] },
  { match: /\b(fashion show|ramp walk)\b/i, fields: [{ label: 'Theme', placeholder: 'e.g. Traditional, Retro' }] },
  { match: /\b(talent (show|hunt)|open mic|got talent)\b/i, fields: [{ label: 'Performance', placeholder: 'e.g. Magic, Singing, Beatbox' }, { label: 'Song or title', placeholder: 'If there is one', optional: true }] },
  { match: /\b(paper presentation|poster presentation)\b/i, fields: [{ label: 'Paper title', placeholder: 'Title of your paper' }] },
  { match: /\b(project (expo|exhibition|display)|science (fair|exhibition))\b/i, fields: [{ label: 'Project title', placeholder: 'Name of your project' }] },
  { match: /\bfood (stall|stalls|fest|festival)\b/i, fields: [{ label: 'Food items', placeholder: 'What will you sell?' }] },
];
// "Dance Workshop", "Music Quiz": people attend these, they don't perform.
const ATTENDED = /\b(workshop|masterclass|bootcamp|class|classes|quiz|session|lecture|seminar)\b/i;

// The questions of one activity: [{ label, placeholder, optional }], none for most activities.
export function detailFields(activity) {
  const name = String(activity || '');
  if (ATTENDED.test(name)) return [];
  const seen = new Set();
  return KINDS.filter((k) => k.match.test(name)).flatMap((k) => k.fields).filter((f) => !seen.has(f.label) && seen.add(f.label));
}

const clean = (v) => String(v ?? '').trim().replace(/\s+/g, ' ').slice(0, MAX_DETAIL);

// values: { [label]: text } → { [label]: true } for every answer that is still needed.
export const missingDetails = (activity, values) => Object.fromEntries(
  detailFields(activity).filter((f) => !f.optional && !clean(values?.[f.label])).map((f) => [f.label, true]),
);

// What to save for these activities. answers: { [activity]: { [label]: text } }
export function packDetails(activities, answers) {
  const details = {};
  activities.forEach((a) => detailFields(a).forEach((f) => {
    const value = clean(answers?.[a]?.[f.label]);
    if (value) details[`${a}: ${f.label}`] = value;
  }));
  return Object.keys(details).length ? { details } : {};
}

// The saved answers for one activity, in the order they were asked: [{ key, label, value }]
export function detailsOf(registration, activity) {
  const saved = registration?.details || {};
  const start = `${activity}: `;
  const asked = detailFields(activity).map((f) => start + f.label);
  // Also anything saved under a question that has since been renamed here.
  const keys = [...asked, ...Object.keys(saved).filter((k) => k.startsWith(start) && !asked.includes(k)).sort()];
  return keys.filter((k) => typeof saved[k] === 'string' && saved[k]).map((key) => ({ key, label: key.slice(start.length), value: saved[key] }));
}
