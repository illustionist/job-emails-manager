// test/gateManager.test.js
const { makeGateManager } = require('../src/GateManager');
const { makeSheetStore } = require('../src/SheetStore');
const { makeSpreadsheetMock } = require('./gasMocks');
const C = require('../src/Contracts');
const F = require('./fixtures');

function setup(pipelineRows = []) {
  const tabs = { Pipeline: [C.SCHEMAS.Pipeline].concat(pipelineRows.map((r) => C.SCHEMAS.Pipeline.map((h) => (r[h] != null ? r[h] : '')))) };
  const ss = makeSpreadsheetMock(tabs);
  // ensure other tabs exist
  const store = makeSheetStore({ spreadsheet: ss, now: () => '2026-06-21' });
  store.bootstrap();
  const labels = [];
  const gmailAdapter = { applyLabel: (t, k) => labels.push(['apply', k]), removeLabel: (t, k) => labels.push(['remove', k]) };
  const gm = makeGateManager({ store, gmailAdapter, config: F.config });
  return { store, gm, labels };
}

test('openGate sets pendingGate on cluster + applies AI/Gate label', () => {
  const { store, gm, labels } = setup();
  const thread = { getId: () => 't1' };
  gm.openGate({ thread, cluster: F.cluster.vendorCompetition, gateType: C.GATE_TYPES.SUBMISSION });
  const opp = store.readTable('Opportunities');
  expect(opp.find((o) => o.clusterId === 'C2').pendingGate).toBe(C.GATE_TYPES.SUBMISSION);
  expect(labels).toContainEqual(['apply', 'gate']);
});

test('resolveGates reads SUBMIT keyword from a pipeline decision cell and clears the gate', () => {
  const rows = [{ clusterId: 'C2::V1', vendor: 'Vendor A', pendingGate: C.GATE_TYPES.SUBMISSION, decision: 'SUBMIT' }];
  const { store, gm } = setup(rows);
  // seed the cluster with a pending gate
  store.upsert('Opportunities', 'clusterId', { clusterId: 'C2', type: C.CLUSTER_TYPES.VENDOR_COMPETITION, pendingGate: C.GATE_TYPES.SUBMISSION });
  const resolved = gm.resolveGates();
  expect(resolved).toHaveLength(1);
  expect(resolved[0].gateType).toBe(C.GATE_TYPES.SUBMISSION);
  expect(resolved[0].clusterId).toBe('C2');
  expect(resolved[0].vendorId).toBe('V1');
  expect(store.readTable('Opportunities').find((o) => o.clusterId === 'C2').pendingGate).toBe('');
});

test('resolveGates ignores rows with an empty decision cell', () => {
  const rows = [{ clusterId: 'C2::V1', vendor: 'Vendor A', pendingGate: C.GATE_TYPES.SUBMISSION, decision: '' }];
  const { gm } = setup(rows);
  expect(gm.resolveGates()).toHaveLength(0);
});

test('unknown keyword in decision cell is ignored (no resolution)', () => {
  const rows = [{ clusterId: 'C2::V1', vendor: 'Vendor A', pendingGate: C.GATE_TYPES.SUBMISSION, decision: 'maybe?' }];
  const { gm } = setup(rows);
  expect(gm.resolveGates()).toHaveLength(0);
});
