// test/classifier.test.js
const { makeClassifier } = require('../src/Classifier');
const F = require('./fixtures');

test('returns {recruiter:false} for non-recruiter mail without classifying', async () => {
  const claude = { isRecruiter: jest.fn().mockResolvedValue(false), classify: jest.fn() };
  const classifier = makeClassifier({ claude });
  const res = await classifier.process(F.message.notRecruiter);
  expect(res.recruiter).toBe(false);
  expect(claude.classify).not.toHaveBeenCalled();
});

test('classifies recruiter mail and normalizes fingerprint', async () => {
  const claude = { isRecruiter: jest.fn().mockResolvedValue(true), classify: jest.fn().mockResolvedValue(F.extraction.askForDetails) };
  const classifier = makeClassifier({ claude });
  const res = await classifier.process(F.message.recruiter);
  expect(res.recruiter).toBe(true);
  expect(res.extraction.type).toBe('ask-for-details');
  expect(res.extraction.fingerprint.endClient).toBe('acme corp'); // normalized lowercase
});

test('low/invalid confidence is preserved for the RulesEngine to hold on', async () => {
  const claude = { isRecruiter: jest.fn().mockResolvedValue(true), classify: jest.fn().mockResolvedValue(F.extraction.lowConfidence) };
  const classifier = makeClassifier({ claude });
  const res = await classifier.process(F.message.recruiter);
  expect(res.extraction.confidence).toBeLessThan(0.8);
});
