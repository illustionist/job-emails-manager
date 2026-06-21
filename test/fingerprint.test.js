// test/fingerprint.test.js
const { buildFingerprint, similarity } = require('../src/Fingerprint');
const F = require('./fixtures');

test('buildFingerprint normalizes fields from an extraction', () => {
  const fp = buildFingerprint(F.extraction.askForDetails);
  expect(fp.endClient).toBe('acme corp');
  expect(fp.roleTitle).toBe('java developer');
  expect(fp.reqId).toBe('REQ-100');
});

test('similarity is 1 for identical req ids regardless of other noise', () => {
  const a = F.fp({ reqId: 'REQ-100' });
  const b = F.fp({ reqId: 'REQ-100', roleTitle: 'sr java dev', jdKeywords: [] });
  expect(similarity(a, b)).toBe(1);
});

test('similarity is high for same client+role+location, no req id', () => {
  const a = F.fp({ reqId: '' });
  const b = F.fp({ reqId: '' });
  expect(similarity(a, b)).toBeGreaterThan(0.7);
});

test('similarity is low for unrelated reqs', () => {
  const a = F.fp({ endClient: 'acme', roleTitle: 'java dev', location: 'remote', reqId: '', jdKeywords: ['java'] });
  const b = F.fp({ endClient: 'zeta', roleTitle: 'ios engineer', location: 'nyc', reqId: '', jdKeywords: ['swift'] });
  expect(similarity(a, b)).toBeLessThan(0.4);
});
