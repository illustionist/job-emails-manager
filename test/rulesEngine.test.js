// test/rulesEngine.test.js
const { makeRulesEngine } = require('../src/RulesEngine');
const { makeNegotiator } = require('../src/Negotiator');
const C = require('../src/Contracts');
const F = require('./fixtures');

const engine = makeRulesEngine({ negotiator: makeNegotiator() });
const ctx = (extraction, over = {}) => ({ extraction, cluster: F.cluster.newCluster, vendor: { rounds: 0 }, config: F.config, ...over });

test('auto-sends ask-for-details at high confidence', () => {
  const d = engine.decide(ctx(F.extraction.askForDetails));
  expect(d.action).toBe(C.ACTIONS.SEND);
  expect(d.labelKey).toBe('sent');
});

test('holds when confidence below threshold', () => {
  const d = engine.decide(ctx(F.extraction.lowConfidence));
  expect(d.action).toBe(C.ACTIONS.HOLD);
  expect(d.labelKey).toBe('review');
});

test('id-request always holds (never auto-send)', () => {
  const d = engine.decide(ctx(F.extraction.idRequest));
  expect(d.action).toBe(C.ACTIONS.HOLD);
});

test('requestsId true forces hold even for an auto-send type', () => {
  const ext = { ...F.extraction.askForDetails, requestsId: true };
  expect(engine.decide(ctx(ext)).action).toBe(C.ACTIONS.HOLD);
});

test('client-submission is a GATE', () => {
  const d = engine.decide(ctx(F.extraction.submission));
  expect(d.action).toBe(C.ACTIONS.GATE);
  expect(d.gateType).toBe(C.GATE_TYPES.SUBMISSION);
  expect(d.labelKey).toBe('gate');
});

test('final-rate-acceptance is a GATE', () => {
  const ext = { ...F.extraction.negotiation, type: C.TYPES.FINAL_RATE_ACCEPTANCE };
  expect(engine.decide(ctx(ext)).gateType).toBe(C.GATE_TYPES.RATE_ACCEPTANCE);
});

test('negotiation within band -> counter', () => {
  const d = engine.decide(ctx(F.extraction.negotiation, { vendor: { rounds: 0 } }));
  expect(d.action).toBe(C.ACTIONS.COUNTER);
  expect(d.counterRate).toBeGreaterThan(0);
});

test('negotiation below floor -> hold', () => {
  const ext = { ...F.extraction.negotiation, payRate: { amount: 60, currency: 'USD', unit: 'hour' } };
  expect(engine.decide(ctx(ext)).action).toBe(C.ACTIONS.HOLD);
});

test('negotiation at/above target -> gate (rate acceptance)', () => {
  const ext = { ...F.extraction.negotiation, payRate: { amount: 90, currency: 'USD', unit: 'hour' } };
  const d = engine.decide(ctx(ext));
  expect(d.action).toBe(C.ACTIONS.GATE);
  expect(d.gateType).toBe(C.GATE_TYPES.RATE_ACCEPTANCE);
});

test('skill-matrix holds unless fully covered (coverage flag false)', () => {
  const d = engine.decide(ctx(F.extraction.matrix, { matrixFullyCovered: false }));
  expect(d.action).toBe(C.ACTIONS.HOLD);
});

test('skill-matrix auto-sends when fully covered', () => {
  const d = engine.decide(ctx(F.extraction.matrix, { matrixFullyCovered: true }));
  expect(d.action).toBe(C.ACTIONS.SEND);
});

test('interview-scheduling auto-sends only inside preferred windows', () => {
  expect(engine.decide(ctx(F.extraction.scheduling, { schedulingInWindow: true })).action).toBe(C.ACTIONS.SEND);
  expect(engine.decide(ctx(F.extraction.scheduling, { schedulingInWindow: false })).action).toBe(C.ACTIONS.HOLD);
});

test('same-org duplicate cluster -> contact-choice gate', () => {
  const d = engine.decide(ctx(F.extraction.askForDetails, { cluster: F.cluster.sameOrg }));
  expect(d.action).toBe(C.ACTIONS.GATE);
  expect(d.gateType).toBe(C.GATE_TYPES.CONTACT_CHOICE);
});
