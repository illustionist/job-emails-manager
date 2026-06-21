// test/employmentPolicy.test.js
const { makeEmploymentPolicy } = require('../src/EmploymentPolicy');
const F = require('./fixtures');

const policy = makeEmploymentPolicy();

test('W2 offer keeps the base rate band unchanged', () => {
  const r = policy.resolve({ employmentTypes: ['w2'], config: F.config });
  expect(r.allowed).toBe(true);
  expect(r.chosenType).toBe('w2');
  expect(r.band).toEqual({ floor: 70, target: 85, ceiling: 95, maxAutoRounds: 3, currency: 'USD', unit: 'hour' });
});

test('1099 offer shifts the whole band up by 25%', () => {
  const r = policy.resolve({ employmentTypes: ['1099'], config: F.config });
  expect(r.allowed).toBe(true);
  expect(r.chosenType).toBe('1099');
  expect(r.band.floor).toBeCloseTo(87.5);
  expect(r.band.target).toBeCloseTo(106.25);
  expect(r.band.ceiling).toBeCloseTo(118.75);
});

test('C2C-only is not workable -> allowed false', () => {
  const r = policy.resolve({ employmentTypes: ['c2c'], config: F.config });
  expect(r.allowed).toBe(false);
  expect(r.chosenType).toBeNull();
  expect(r.band).toBeNull();
  expect(r.reason).toMatch(/c2c/i);
});

test('mixed W2+C2C prefers the allowed W2 band', () => {
  const r = policy.resolve({ employmentTypes: ['c2c', 'w2'], config: F.config });
  expect(r.allowed).toBe(true);
  expect(r.chosenType).toBe('w2');
  expect(r.band.target).toBe(85);
});

test('prefers W2 over 1099 when both offered', () => {
  const r = policy.resolve({ employmentTypes: ['1099', 'w2'], config: F.config });
  expect(r.chosenType).toBe('w2');
});

test('unknown/empty employment defaults to the first preferred allowed type (W2)', () => {
  const r = policy.resolve({ employmentTypes: [], config: F.config });
  expect(r.allowed).toBe(true);
  expect(r.chosenType).toBe('w2');
  expect(r.band.target).toBe(85);
});

test('normalizes case/format like "C2C" and "1099 corp"', () => {
  expect(policy.resolve({ employmentTypes: ['C2C'], config: F.config }).allowed).toBe(false);
  expect(policy.resolve({ employmentTypes: ['W-2'], config: F.config }).chosenType).toBe('w2');
});

test('scales a supplied baseBand (e.g. the annual salary band) instead of the hourly rate', () => {
  const r = policy.resolve({ employmentTypes: ['w2'], config: F.config, baseBand: F.config.salary });
  expect(r.band.floor).toBe(185000);
  expect(r.band.target).toBe(235000);
  expect(r.band.ceiling).toBe(300000);
});
