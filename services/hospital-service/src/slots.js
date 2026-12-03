/**
 * Pure slot logic (unit-tested): turn a doctor's weekly schedule into bookable time slots
 * for one date, minus approved leave and already-booked slots.
 */

const toMinutes = (hhmm) => {
  const [h, m] = String(hhmm).split(':').map(Number);
  return h * 60 + (m || 0);
};
const toHHMM = (mins) => `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;

/** Local YYYY-MM-DD of a date (server timezone). */
const dayKey = (d) => {
  const x = new Date(d);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
};

/** Parse "YYYY-MM-DD" as a local date (not UTC). */
const parseDay = (s) => {
  const [y, m, d] = String(s).slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d);
};

/**
 * @param {string} date            YYYY-MM-DD
 * @param {Array}  schedules       [{ weekday 0-6, start 'HH:MM', end 'HH:MM', slotMinutes, active }]
 * @param {Array}  leaves          approved leave [{ from, to }]
 * @param {Array}  booked          booked slot strings ['09:30', ...]
 * @param {Date}   now             for hiding past slots today
 * @returns {{ onLeave: boolean, slots: Array<{ time, available }> }}
 */
function buildSlots(date, schedules, leaves = [], booked = [], now = new Date()) {
  const day = parseDay(date);
  const onLeave = leaves.some((l) => dayKey(l.from) <= date && date <= dayKey(l.to));
  if (onLeave) return { onLeave: true, slots: [] };

  const weekday = day.getDay();
  const isToday = dayKey(now) === date;
  const nowMins = now.getHours() * 60 + now.getMinutes();
  const taken = new Set(booked);
  const slots = [];

  schedules
    .filter((s) => s.active !== false && Number(s.weekday) === weekday)
    .sort((a, b) => toMinutes(a.start) - toMinutes(b.start))
    .forEach((s) => {
      const step = Number(s.slotMinutes) || 15;
      for (let t = toMinutes(s.start); t + step <= toMinutes(s.end); t += step) {
        const time = toHHMM(t);
        if (isToday && t <= nowMins) continue;
        slots.push({ time, available: !taken.has(time) });
      }
    });
  return { onLeave: false, slots };
}

/** Validate a schedule block. Returns an error message or null. */
function checkBlock({ weekday, start, end, slotMinutes }) {
  if (!(Number(weekday) >= 0 && Number(weekday) <= 6)) return 'Choose a day';
  if (!/^\d{2}:\d{2}$/.test(start) || !/^\d{2}:\d{2}$/.test(end)) return 'Use HH:MM times';
  if (toMinutes(end) <= toMinutes(start)) return 'End time must be after start time';
  if (toMinutes(end) - toMinutes(start) < Number(slotMinutes || 15)) return 'The block is shorter than one slot';
  return null;
}

/** True if two blocks on the same weekday overlap. */
const overlaps = (a, b) =>
  Number(a.weekday) === Number(b.weekday) && toMinutes(a.start) < toMinutes(b.end) && toMinutes(b.start) < toMinutes(a.end);

module.exports = { buildSlots, checkBlock, overlaps, toMinutes, toHHMM, dayKey, parseDay };
