// test/config.test.js
const { CONFIG, validateConfig } = require('../src/Config');
const F = require('./fixtures');

test('CONFIG ships in dryRun with sane rate band', () => {
  expect(CONFIG.dryRun).toBe(true);
  expect(CONFIG.rate.floor).toBeLessThan(CONFIG.rate.ceiling);
});

test('validateConfig passes for a well-formed config', () => {
  expect(validateConfig(F.config)).toEqual({ ok: true, errors: [] });
});

test('validateConfig flags floor > ceiling', () => {
  const bad = { ...F.config, rate: { ...F.config.rate, floor: 200 } };
  const res = validateConfig(bad);
  expect(res.ok).toBe(false);
  expect(res.errors.join(' ')).toMatch(/floor/i);
});

test('validateConfig flags missing label keys', () => {
  const bad = { ...F.config, labels: { processed: 'AI/Processed' } };
  expect(validateConfig(bad).ok).toBe(false);
});

test('validateConfig flags priorityWeights not summing to 1', () => {
  const bad = { ...F.config, priorityWeights: { rate: 0.5, closeness: 0.5, fit: 0.5 } };
  expect(validateConfig(bad).ok).toBe(false);
});
