const { distanceMeters, withinFence, faceDistance, faceMatch, hoursBetween, shiftCharge, atTime } = require('../../caregiver-service/src/geo');

const home = { lat: 10.0261, lng: 76.3125 }; // Edappally, Kochi

describe('geofence', () => {
  test('distance between two nearby points is about right', () => {
    // 0.001° latitude ≈ 111 m
    expect(distanceMeters(home, { lat: 10.0271, lng: 76.3125 })).toBeGreaterThan(105);
    expect(distanceMeters(home, { lat: 10.0271, lng: 76.3125 })).toBeLessThan(117);
    expect(distanceMeters(home, home)).toBe(0);
  });

  test('inside and outside the allowed radius', () => {
    expect(withinFence({ lat: 10.0265, lng: 76.3125 }, home, 150).inside).toBe(true);
    expect(withinFence({ lat: 10.0300, lng: 76.3125 }, home, 150).inside).toBe(false);
  });

  test('GPS accuracy adds tolerance, capped at 100 m', () => {
    const p = { lat: 10.0277, lng: 76.3125 }; // ~178 m away
    expect(withinFence(p, home, 150, 0).inside).toBe(false);
    expect(withinFence(p, home, 150, 40).inside).toBe(true);
    expect(withinFence({ lat: 10.0290, lng: 76.3125 }, home, 150, 5000).inside).toBe(false); // ~322 m; cap stops 5 km "accuracy"
  });
});

describe('face match', () => {
  const a = Array.from({ length: 128 }, (_, i) => Math.sin(i) / 4);
  test('identical descriptors match', () => expect(faceMatch(a, a)).toEqual({ distance: 0, matched: true }));
  test('very different descriptors do not match', () => {
    const b = a.map((x) => -x);
    expect(faceMatch(b, a).matched).toBe(false);
  });
  test('missing or wrong-length descriptors are "not checked"', () => {
    expect(faceDistance([1, 2], a)).toBeNull();
    expect(faceMatch(undefined, a)).toEqual({ distance: null, matched: null });
  });
});

describe('shift billing', () => {
  test('hours are rounded to the nearest quarter', () => {
    expect(hoursBetween('2026-12-01T08:00:00Z', '2026-12-01T20:07:00Z')).toBe(12);
    expect(hoursBetween('2026-12-01T08:00:00Z', '2026-12-01T10:10:00Z')).toBe(2.25);
    expect(hoursBetween('2026-12-01T10:00:00Z', '2026-12-01T08:00:00Z')).toBe(0);
  });
  test('hourly packages bill by hours, shift and day packages bill flat', () => {
    expect(shiftCharge('hour', 250, 3.5)).toEqual({ qty: 3.5, unitPrice: 250, amount: 875 });
    expect(shiftCharge('shift', 1400, 12)).toEqual({ qty: 1, unitPrice: 1400, amount: 1400 });
    expect(shiftCharge('day', 2200, 24)).toEqual({ qty: 1, unitPrice: 2200, amount: 2200 });
  });
  test('atTime builds a local date-time', () => {
    const d = atTime(new Date(2026, 11, 3), '08:30');
    expect([d.getHours(), d.getMinutes()]).toEqual([8, 30]);
  });
});
