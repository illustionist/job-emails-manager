// test/setup.test.js
const { planSetup } = require('../src/Setup');
const F = require('./fixtures');

test('planSetup lists every label and tab that must exist', () => {
  const plan = planSetup(F.config);
  expect(plan.labels.sort()).toEqual(['AI/Gate', 'AI/Ignored', 'AI/Processed', 'AI/Review', 'AI/Sent']);
  expect(plan.tabs).toEqual(expect.arrayContaining(['Log', 'AnswerLibrary', 'Opportunities', 'Vendors', 'Pipeline', 'Profile']));
  expect(plan.triggerMinutes).toBe(1);
});
