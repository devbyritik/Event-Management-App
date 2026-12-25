// Where users write for help (Profile → Help & Support, and "organisation not listed").
export const SUPPORT_EMAIL = 'ritikkamwal787@gmail.com';

// mailto: link with a subject (and optional body), safely encoded.
export const supportMailto = (subject, body = '') =>
  `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(subject)}${body ? `&body=${encodeURIComponent(body)}` : ''}`;
