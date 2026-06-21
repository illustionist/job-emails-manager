// test/pipelineUpdater.test.js
const { makePipelineUpdater } = require('../src/PipelineUpdater');
const { makePriorityScorer } = require('../src/PriorityScorer');
const { makeSheetStore } = require('../src/SheetStore');
const { makeSpreadsheetMock } = require('./gasMocks');
const C = require('../src/Contracts');
const F = require('./fixtures');

function setup() {
  const ss = makeSpreadsheetMock({});
  const store = makeSheetStore({ spreadsheet: ss, now: () => '2026-06-21' });
  store.bootstrap();
  const updater = makePipelineUpdater({ store, scorer: makePriorityScorer(), config: F.config });
  return { store, updater };
}

test('upserts cluster, vendor, and a pipeline row with a priority score', () => {
  const { store, updater } = setup();
  updater.update({ cluster: F.cluster.vendorCompetition, vendor: F.cluster.vendorCompetition.vendors[0], extraction: F.extraction.negotiation, stage: C.STAGES.NEGOTIATION });
  const opp = store.readTable('Opportunities');
  const vend = store.readTable('Vendors');
  const pipe = store.readTable('Pipeline');
  expect(opp).toHaveLength(1);
  expect(vend.find((v) => v.vendorId === 'V1')).toBeTruthy();
  expect(Number(pipe[0].priorityScore)).toBeGreaterThan(0);
});

test('leader flag set on the highest-rate vendor row', () => {
  const { store, updater } = setup();
  const cluster = F.cluster.vendorCompetition;
  cluster.vendors.forEach((v) => updater.update({ cluster, vendor: v, extraction: F.extraction.negotiation, stage: C.STAGES.NEGOTIATION }));
  const pipe = store.readTable('Pipeline');
  const leaderRow = pipe.find((r) => String(r.leader) === 'true' || r.leader === true);
  expect(leaderRow.vendor).toBe('Vendor A'); // 85 > 80
});

test('pendingGate is mirrored to the pipeline row', () => {
  const { store, updater } = setup();
  const cluster = { ...F.cluster.vendorCompetition, pendingGate: C.GATE_TYPES.SUBMISSION };
  updater.update({ cluster, vendor: cluster.vendors[0], extraction: F.extraction.submission, stage: C.STAGES.GATE_PENDING });
  const pipe = store.readTable('Pipeline');
  expect(pipe[0].pendingGate).toBe(C.GATE_TYPES.SUBMISSION);
});
