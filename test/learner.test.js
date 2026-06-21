// test/learner.test.js
const { makeLearner } = require('../src/Learner');
const { makeSheetStore } = require('../src/SheetStore');
const { makeSpreadsheetMock } = require('./gasMocks');
const F = require('./fixtures');

function setup() {
  const ss = makeSpreadsheetMock({});
  const store = makeSheetStore({ spreadsheet: ss, now: () => '2026-06-21' });
  store.bootstrap();
  return store;
}

test('harvests answers from a review thread and upserts the Answer Library', async () => {
  const store = setup();
  const claude = { extractAnswers: jest.fn().mockResolvedValue([{ skill: 'kubernetes', value: '3 years', proficiency: 'intermediate' }]) };
  const gmail = { searchReviewSent: jest.fn().mockReturnValue([{ threadId: 't1', text: '...sent matrix...' }]) };
  const learner = makeLearner({ store, claude, gmail });
  const res = await learner.run();
  expect(claude.extractAnswers).toHaveBeenCalled();
  const lib = store.readTable('AnswerLibrary');
  expect(lib.find((r) => r.skill === 'kubernetes').values).toBe('3 years');
  expect(res.added).toBe(1);
});

test('upsert overwrites an existing skill instead of duplicating', async () => {
  const store = setup();
  store.append('AnswerLibrary', { skill: 'java', values: '6', proficiency: 'advanced', preferred_phrasing: '6y', source: 'profile', last_updated: '2026-01-01' });
  const claude = { extractAnswers: jest.fn().mockResolvedValue([{ skill: 'java', value: '8 years', proficiency: 'expert' }]) };
  const gmail = { searchReviewSent: jest.fn().mockReturnValue([{ threadId: 't1', text: 'x' }]) };
  const learner = makeLearner({ store, claude, gmail });
  await learner.run();
  const lib = store.readTable('AnswerLibrary');
  expect(lib.filter((r) => r.skill === 'java')).toHaveLength(1);
  expect(lib.find((r) => r.skill === 'java').values).toBe('8 years');
});

test('no review threads -> no-op', async () => {
  const store = setup();
  const claude = { extractAnswers: jest.fn() };
  const gmail = { searchReviewSent: jest.fn().mockReturnValue([]) };
  const learner = makeLearner({ store, claude, gmail });
  const res = await learner.run();
  expect(res.added).toBe(0);
  expect(claude.extractAnswers).not.toHaveBeenCalled();
});
