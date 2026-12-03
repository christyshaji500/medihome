const { buildSlots, checkBlock, overlaps, toHHMM, toMinutes } = require('../../hospital-service/src/slots');

// 2026-12-07 is a Monday (weekday 1)
const MONDAY = '2026-12-07';
const schedule = [{ weekday: 1, start: '09:00', end: '10:00', slotMinutes: 15 }];
const earlier = new Date(2026, 11, 1, 8, 0); // a week before, so no slot is "in the past"

describe('slot builder', () => {
  test('turns a weekly block into slots of the given length', () => {
    const { onLeave, slots } = buildSlots(MONDAY, schedule, [], [], earlier);
    expect(onLeave).toBe(false);
    expect(slots.map((s) => s.time)).toEqual(['09:00', '09:15', '09:30', '09:45']);
    expect(slots.every((s) => s.available)).toBe(true);
  });

  test('marks booked slots as unavailable', () => {
    const { slots } = buildSlots(MONDAY, schedule, [], ['09:15'], earlier);
    expect(slots.find((s) => s.time === '09:15').available).toBe(false);
    expect(slots.filter((s) => s.available)).toHaveLength(3);
  });

  test('returns nothing on a day without OP', () => {
    expect(buildSlots('2026-12-08', schedule, [], [], earlier).slots).toHaveLength(0); // Tuesday
  });

  test('approved leave blocks the whole day', () => {
    const leave = [{ from: new Date(2026, 11, 6), to: new Date(2026, 11, 8) }];
    expect(buildSlots(MONDAY, schedule, leave, [], earlier)).toEqual({ onLeave: true, slots: [] });
  });

  test('hides slots that have already passed today', () => {
    const now = new Date(2026, 11, 7, 9, 20);
    expect(buildSlots(MONDAY, schedule, [], [], now).slots.map((s) => s.time)).toEqual(['09:30', '09:45']);
  });

  test('ignores inactive blocks and sorts multiple blocks', () => {
    const s = [{ weekday: 1, start: '14:00', end: '14:30', slotMinutes: 30 }, { weekday: 1, start: '09:00', end: '09:30', slotMinutes: 30 }, { weekday: 1, start: '11:00', end: '12:00', active: false }];
    expect(buildSlots(MONDAY, s, [], [], earlier).slots.map((x) => x.time)).toEqual(['09:00', '14:00']);
  });
});

describe('schedule validation', () => {
  test('accepts a valid block', () => expect(checkBlock({ weekday: 2, start: '09:00', end: '13:00', slotMinutes: 15 })).toBeNull());
  test('rejects end before start', () => expect(checkBlock({ weekday: 2, start: '13:00', end: '09:00' })).toMatch(/after start/));
  test('rejects a block shorter than one slot', () => expect(checkBlock({ weekday: 2, start: '09:00', end: '09:10', slotMinutes: 15 })).toMatch(/shorter/));
  test('rejects a bad weekday', () => expect(checkBlock({ weekday: 9, start: '09:00', end: '10:00' })).toMatch(/day/));
  test('detects overlapping blocks on the same day only', () => {
    expect(overlaps({ weekday: 1, start: '09:00', end: '12:00' }, { weekday: 1, start: '11:00', end: '13:00' })).toBe(true);
    expect(overlaps({ weekday: 1, start: '09:00', end: '12:00' }, { weekday: 2, start: '11:00', end: '13:00' })).toBe(false);
    expect(overlaps({ weekday: 1, start: '09:00', end: '12:00' }, { weekday: 1, start: '12:00', end: '13:00' })).toBe(false);
  });
  test('time helpers round-trip', () => expect(toHHMM(toMinutes('07:05'))).toBe('07:05'));
});
