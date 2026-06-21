// test/scheduler.test.js
const { makeScheduler } = require('../src/Scheduler');
const F = require('./fixtures');

const scheduler = makeScheduler();
const NOW = new Date('2026-06-22T12:00:00Z'); // Mon 08:00 ET

function v(over) {
  return scheduler.validate(Object.assign({
    interviewKind: 'technical',
    now: NOW,
    config: F.config,
    calendarEvents: [],
    trackedTechnical: [],
  }, over));
}

test('accepts a technical slot in-window, >24h out, no conflicts', () => {
  const r = v({ proposedSlots: ['2026-06-25T16:00:00Z'] }); // Thu 12:00 ET
  expect(r.ok).toBe(true);
  expect(r.acceptedSlot).toBe('2026-06-25T16:00:00Z');
});

test('rejects a slot outside the Mon-Fri 11:30-18:00 ET window', () => {
  expect(v({ proposedSlots: ['2026-06-21T16:00:00Z'] }).ok).toBe(false); // Sunday
  expect(v({ proposedSlots: ['2026-06-22T14:00:00Z'] }).ok).toBe(false); // Mon 10:00 ET (before 11:30)
});

test('rejects a technical slot less than 24h away (lead time)', () => {
  const r = v({ proposedSlots: ['2026-06-22T20:00:00Z'] }); // Mon 16:00 ET, only 8h out
  expect(r.ok).toBe(false);
  expect(r.reason).toMatch(/24|lead|advance/i);
});

test('recruiter call ignores the 24h lead time', () => {
  const r = v({ interviewKind: 'recruiter-call', proposedSlots: ['2026-06-22T20:00:00Z'] });
  expect(r.ok).toBe(true);
});

test('rejects a technical slot within 1h of a tracked technical interview', () => {
  const r = v({
    proposedSlots: ['2026-06-25T16:00:00Z'],
    trackedTechnical: [{ start: new Date('2026-06-25T16:30:00Z'), end: new Date('2026-06-25T17:30:00Z') }],
  });
  expect(r.ok).toBe(false);
  expect(r.reason).toMatch(/buffer|1h|hour|spacing/i);
});

test('rejects a technical slot within 1h of a calendar event titled like an interview', () => {
  const r = v({
    proposedSlots: ['2026-06-25T16:00:00Z'],
    calendarEvents: [{ start: new Date('2026-06-25T17:15:00Z'), end: new Date('2026-06-25T18:00:00Z'), title: 'Technical screen with Acme' }],
  });
  expect(r.ok).toBe(false);
});

test('recruiter call does NOT need 1h spacing from technical interviews', () => {
  const r = v({
    interviewKind: 'recruiter-call',
    proposedSlots: ['2026-06-25T16:00:00Z'],
    trackedTechnical: [{ start: new Date('2026-06-25T16:30:00Z'), end: new Date('2026-06-25T17:30:00Z') }],
  });
  expect(r.ok).toBe(true);
});

test('rejects any slot that directly overlaps a busy calendar event (even a non-interview one)', () => {
  const r = v({
    interviewKind: 'recruiter-call',
    proposedSlots: ['2026-06-25T16:00:00Z'],
    calendarEvents: [{ start: new Date('2026-06-25T16:15:00Z'), end: new Date('2026-06-25T16:45:00Z'), title: 'Lunch' }],
  });
  expect(r.ok).toBe(false);
  expect(r.reason).toMatch(/conflict|busy|overlap/i);
});

test('a non-interview calendar event 1h+ away does not block a technical slot', () => {
  const r = v({
    proposedSlots: ['2026-06-25T16:00:00Z'],
    calendarEvents: [{ start: new Date('2026-06-25T13:00:00Z'), end: new Date('2026-06-25T13:30:00Z'), title: 'Lunch' }],
  });
  expect(r.ok).toBe(true);
});

test('picks the first valid slot when several are proposed', () => {
  const r = v({ proposedSlots: ['2026-06-21T16:00:00Z', '2026-06-25T16:00:00Z'] }); // Sun invalid, Thu valid
  expect(r.ok).toBe(true);
  expect(r.acceptedSlot).toBe('2026-06-25T16:00:00Z');
});

test('no proposed times -> not ok', () => {
  const r = v({ proposedSlots: [] });
  expect(r.ok).toBe(false);
  expect(r.reason).toMatch(/no .*time|propose/i);
});
