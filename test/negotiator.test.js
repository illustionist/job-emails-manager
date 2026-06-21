// test/negotiator.test.js
const { makeNegotiator } = require('../src/Negotiator');
const F = require('./fixtures');

const neg = makeNegotiator();

test('opening move (no number disclosed) asks the recruiter to disclose first, without revealing our number', () => {
  const r = neg.counter({ offered: null, vendor: { rounds: 0 }, rate: F.config.rate });
  expect(r.askForNumber).toBe(true);
  expect(r.counterRate).toBeNull();
  expect(r.withinBand).toBe(true);
});

test('counters toward target when offer is below target but above floor', () => {
  const r = neg.counter({ offered: 75, vendor: { rounds: 0 }, rate: F.config.rate });
  expect(r.withinBand).toBe(true);
  expect(r.counterRate).toBeGreaterThanOrEqual(75);
  expect(r.counterRate).toBeLessThanOrEqual(F.config.rate.ceiling);
});

test('accepts (no further counter) when offer meets or beats target', () => {
  const r = neg.counter({ offered: 90, vendor: { rounds: 1 }, rate: F.config.rate });
  expect(r.withinBand).toBe(true);
  expect(r.atOrAboveTarget).toBe(true);
  expect(r.counterRate).toBe(90);
});

test('flags hold when offer is below floor', () => {
  const r = neg.counter({ offered: 60, vendor: { rounds: 0 }, rate: F.config.rate });
  expect(r.withinBand).toBe(false);
  expect(r.reason).toMatch(/floor/i);
});

test('flags hold when max auto rounds exceeded', () => {
  const r = neg.counter({ offered: 80, vendor: { rounds: 3 }, rate: F.config.rate });
  expect(r.withinBand).toBe(false);
  expect(r.reason).toMatch(/round/i);
});

test('counter never exceeds ceiling', () => {
  const r = neg.counter({ offered: 93, vendor: { rounds: 0 }, rate: F.config.rate });
  expect(r.counterRate).toBeLessThanOrEqual(F.config.rate.ceiling);
});
