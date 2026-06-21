// test/compensation.test.js
const { makeCompensation } = require('../src/Compensation');
const F = require('./fixtures');

const comp = makeCompensation();

test('basisOf reads compensationBasis when present', () => {
  expect(comp.basisOf({ compensationBasis: 'annual' })).toBe('year');
  expect(comp.basisOf({ compensationBasis: 'hourly' })).toBe('hour');
});

test('basisOf falls back to payRate.unit', () => {
  expect(comp.basisOf({ payRate: { unit: 'year' } })).toBe('year');
  expect(comp.basisOf({ payRate: { unit: 'hr' } })).toBe('hour');
});

test('basisOf falls back to contract type (fte=annual, contract=hourly)', () => {
  expect(comp.basisOf({ contract: 'fte' })).toBe('year');
  expect(comp.basisOf({ contract: 'contract' })).toBe('hour');
});

test('basisOf defaults to hourly when nothing indicates otherwise', () => {
  expect(comp.basisOf({})).toBe('hour');
});

test('bandFor returns the annual salary band for year basis', () => {
  expect(comp.bandFor(F.config, 'year')).toBe(F.config.salary);
  expect(comp.bandFor(F.config, 'hour')).toBe(F.config.rate);
});
