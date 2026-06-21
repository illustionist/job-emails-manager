// test/calendarAdapter.test.js
const { makeCalendarAdapter } = require('../src/CalendarAdapter');
const { makeCalendarMock } = require('./gasMocks');
const F = require('./fixtures');

test('getEvents returns normalized {start,end,title} within the range', () => {
  const calApp = makeCalendarMock([
    { start: new Date('2026-06-25T16:00:00Z'), end: new Date('2026-06-25T17:00:00Z'), title: 'Technical screen' },
    { start: new Date('2026-07-01T16:00:00Z'), end: new Date('2026-07-01T17:00:00Z'), title: 'Out of range' },
  ]);
  const adapter = makeCalendarAdapter({ calendarApp: calApp, config: F.config });
  const evts = adapter.getEvents(new Date('2026-06-25T00:00:00Z'), new Date('2026-06-26T00:00:00Z'));
  expect(evts).toHaveLength(1);
  expect(evts[0].title).toBe('Technical screen');
  expect(evts[0].start instanceof Date).toBe(true);
  expect(evts[0].end instanceof Date).toBe(true);
});

test('uses the primary calendar when config.calendar.id is "primary"', () => {
  const calApp = makeCalendarMock([]);
  let usedDefault = false;
  calApp.getDefaultCalendar = () => { usedDefault = true; return { getEvents: () => [] }; };
  const adapter = makeCalendarAdapter({ calendarApp: calApp, config: F.config });
  adapter.getEvents(new Date(), new Date());
  expect(usedDefault).toBe(true);
});

test('uses getCalendarById for a non-primary calendar id', () => {
  const calApp = makeCalendarMock([]);
  let requestedId = null;
  calApp.getCalendarById = (id) => { requestedId = id; return { getEvents: () => [] }; };
  const cfg = { ...F.config, calendar: { ...F.config.calendar, id: 'team@group.calendar.google.com' } };
  const adapter = makeCalendarAdapter({ calendarApp: calApp, config: cfg });
  adapter.getEvents(new Date(), new Date());
  expect(requestedId).toBe('team@group.calendar.google.com');
});
