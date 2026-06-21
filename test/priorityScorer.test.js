// test/priorityScorer.test.js
const { makePriorityScorer } = require('../src/PriorityScorer');
const C = require('../src/Contracts');
const F = require('./fixtures');

const ps = makePriorityScorer();

test('score rises with rate, closeness-to-close, and fit', () => {
  const high = ps.score({ rate: 95, stage: C.STAGES.INTERVIEW, fitScore: 1 }, F.config);
  const low = ps.score({ rate: 70, stage: C.STAGES.NEW, fitScore: 0.2 }, F.config);
  expect(high).toBeGreaterThan(low);
});

test('score is bounded 0..1', () => {
  const s = ps.score({ rate: 200, stage: C.STAGES.SUBMITTED, fitScore: 1 }, F.config);
  expect(s).toBeLessThanOrEqual(1);
  expect(s).toBeGreaterThanOrEqual(0);
});

test('stageCloseness orders stages monotonically', () => {
  expect(ps.stageCloseness(C.STAGES.NEW)).toBeLessThan(ps.stageCloseness(C.STAGES.INTERVIEW));
  expect(ps.stageCloseness(C.STAGES.INTERVIEW)).toBeLessThan(ps.stageCloseness(C.STAGES.SUBMITTED));
});

test('rankRows sorts descending by priorityScore', () => {
  const rows = [
    { priorityScore: 0.2 }, { priorityScore: 0.9 }, { priorityScore: 0.5 },
  ];
  expect(ps.rankRows(rows).map((r) => r.priorityScore)).toEqual([0.9, 0.5, 0.2]);
});
