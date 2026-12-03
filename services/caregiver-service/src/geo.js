/**
 * Pure helpers for caregiver attendance (unit-tested).
 */

/** Distance between two GPS points in metres (haversine formula). */
function distanceMeters(a, b) {
  const R = 6371000;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(h)));
}

/**
 * Is the caregiver inside the patient's home area?
 * GPS accuracy is added as tolerance (capped) so a weak indoor fix doesn't fail an honest check-in.
 */
function withinFence(point, home, radiusMeters, accuracy = 0) {
  const d = distanceMeters(point, home);
  const tolerance = Math.min(Number(accuracy) || 0, 100);
  return { distance: d, inside: d <= radiusMeters + tolerance };
}

/** Euclidean distance between two 128-number face descriptors (face-api.js). */
function faceDistance(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length || !a.length) return null;
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += (a[i] - b[i]) ** 2;
  return Math.sqrt(sum);
}

/** face-api.js recommends ~0.6; we use a stricter 0.5 by default. */
const FACE_THRESHOLD = Number(process.env.FACE_MATCH_THRESHOLD || 0.5);
function faceMatch(descriptor, registered, threshold = FACE_THRESHOLD) {
  const d = faceDistance(descriptor, registered);
  if (d === null) return { distance: null, matched: null };
  return { distance: Math.round(d * 1000) / 1000, matched: d <= threshold };
}

/** Hours between two dates, rounded to 0.25 h. */
const hoursBetween = (start, end) => Math.max(0, Math.round(((new Date(end) - new Date(start)) / 3600000) * 4) / 4);

/**
 * Billing for one shift by package unit.
 *  hour  -> rate × hours worked
 *  shift -> rate (one shift)
 *  day   -> rate (per day of live-in care)
 */
function shiftCharge(unit, rate, hours) {
  if (unit === 'hour') return { qty: hours, unitPrice: rate, amount: Math.round(hours * rate * 100) / 100 };
  return { qty: 1, unitPrice: rate, amount: rate };
}

/** Combine a YYYY-MM-DD day and HH:MM into a Date (server local time). */
function atTime(day, hhmm) {
  const d = new Date(day);
  const [h, m] = String(hhmm).split(':').map(Number);
  d.setHours(h, m || 0, 0, 0);
  return d;
}

module.exports = { distanceMeters, withinFence, faceDistance, faceMatch, hoursBetween, shiftCharge, atTime, FACE_THRESHOLD };
