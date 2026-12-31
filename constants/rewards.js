// Points awarded when results are published for an event.
// Winners get their position points INSTEAD of participation points.
export const POINTS = {
  participation: 10,
  1: 100,
  2: 75,
  3: 50,
  coordinator: 0, // a certificate only — co-ordinators don't compete
};

export const POSITION_META = {
  1: { label: '1st Place', title: 'Certificate of Excellence', medal: '🥇', color: '#B7791F', bg: '#FEF3C7', key: 'gold' },
  2: { label: '2nd Place', title: 'Certificate of Excellence', medal: '🥈', color: '#64748B', bg: '#F1F5F9', key: 'silver' },
  3: { label: '3rd Place', title: 'Certificate of Excellence', medal: '🥉', color: '#B45309', bg: '#FFEDD5', key: 'bronze' },
};

export const PARTICIPATION_META = {
  label: 'Participant',
  title: 'Certificate of Participation',
  medal: '🎖️',
  color: '#4F46E5',
  bg: '#EEF2FF',
};

export const COORDINATOR_META = {
  label: 'Event Co-ordinator',
  title: 'Certificate of Appreciation',
  medal: '🤝',
  color: '#15803D',
  bg: '#DCFCE7',
};

// Winners stored for a place on event.results. A place can have several winners (ties):
// new events store a list, older events stored a single winner object — both are read here.
export const winnersAt = (results, place) => {
  const v = results?.[place];
  if (!v) return [];
  return (Array.isArray(v) ? v : [v]).filter(Boolean);
};

export const certificateMeta = (cert) =>
  cert?.type === 'coordinator' ? COORDINATOR_META
    : cert?.position && POSITION_META[cert.position] ? POSITION_META[cert.position] : PARTICIPATION_META;

// Deterministic certificate id → one certificate per user per event (no duplicates).
export const certificateId = (eventId, userId) => `${eventId}_${userId}`;
// A co-ordinator's certificate has its own id, so someone who also took part keeps both.
export const coordinatorCertificateId = (eventId, userId) => `${eventId}_${userId}_coordinator`;

// Events with an activity plan: one certificate per person per activity.
export const activityCertificateId = (eventId, userId, activityId) => `${eventId}_${userId}_${activityId}`;

// Safe date helper for Firestore Timestamps / Dates / missing values.
export const toDate = (value) => {
  if (!value) return null;
  if (typeof value.toDate === 'function') return value.toDate();
  if (value instanceof Date) return value;
  const d = new Date(value);
  return isNaN(d.getTime()) ? null : d;
};

export const formatDateTime = (value) => {
  const d = toDate(value);
  return d ? d.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : 'Not specified';
};

export const formatDate = (value) => {
  const d = toDate(value);
  return d ? d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—';
};
