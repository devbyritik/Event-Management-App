// Normalise an Indian mobile number to 10 digits (the format stored in Firestore).
// Accepts "98765 43210", "+91 98765-43210", "919876543210", "09876543210".
// Returns null if it isn't a valid Indian mobile number.
export const normalizeIndianMobile = (input) => {
  let digits = (input || '').replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2);
  else if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  return /^[6-9]\d{9}$/.test(digits) ? digits : null;
};
