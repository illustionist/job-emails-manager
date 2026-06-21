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

// --- Employment type handling ---

test('C2C-only role -> auto-send a polite decline', () => {
  const d = engine.decide(ctx(F.extraction.c2cOnly));
  expect(d.action).toBe(C.ACTIONS.SEND);
  expect(d.replyType).toBe(C.TYPES.POLITE_DECLINE);
  expect(d.reason).toMatch(/c2c/i);
});

test('mixed W2/C2C negotiation proceeds on the W2 band (not declined)', () => {
  const d = engine.decide(ctx(F.extraction.w2AndC2c, { vendor: { rounds: 0 } }));
  expect(d.action).toBe(C.ACTIONS.COUNTER);
});

test('1099 negotiation below the uplifted floor holds (would pass under the W2 band)', () => {
  const ext = { ...F.extraction.contractor1099, payRate: { amount: 80, currency: 'USD', unit: 'hour' } };
  const d = engine.decide(ctx(ext, { vendor: { rounds: 0 } }));
  expect(d.action).toBe(C.ACTIONS.HOLD);
  expect(d.reason).toMatch(/floor/i);
});

test('1099 negotiation within the uplifted band counters toward the uplifted ceiling', () => {
  const ext = { ...F.extraction.contractor1099, payRate: { amount: 95, currency: 'USD', unit: 'hour' } };
  const d = engine.decide(ctx(ext, { vendor: { rounds: 0 } }));
  expect(d.action).toBe(C.ACTIONS.COUNTER);
  expect(d.counterRate).toBeGreaterThan(95);
  expect(d.counterRate).toBeLessThanOrEqual(118.75); // 1099 ceiling (95 * 1.25)
});

test('1099 offer at/above the uplifted target gates for rate acceptance', () => {
  const ext = { ...F.extraction.contractor1099, payRate: { amount: 110, currency: 'USD', unit: 'hour' } };
  const d = engine.decide(ctx(ext, { vendor: { rounds: 0 } }));
  expect(d.action).toBe(C.ACTIONS.GATE);
  expect(d.gateType).toBe(C.GATE_TYPES.RATE_ACCEPTANCE);
});

// --- Calendar-validated scheduling ---

test('interview-scheduling auto-sends when schedulingValid is true', () => {
  const d = engine.decide(ctx(F.extraction.technicalInterview, { schedulingValid: true }));
  expect(d.action).toBe(C.ACTIONS.SEND);
});

test('interview-scheduling holds when schedulingValid is false', () => {
  const d = engine.decide(ctx(F.extraction.technicalInterview, { schedulingValid: false }));
  expect(d.action).toBe(C.ACTIONS.HOLD);
});

// --- Disclose-first + annual salary negotiation ---

test('salary negotiation with no disclosed number asks the recruiter to disclose first', () => {
  const d = engine.decide(ctx(F.extraction.annualNoNumber));
  expect(d.action).toBe(C.ACTIONS.SEND);
  expect(d.replyType).toBe(C.TYPES.RATE_INQUIRY);
});

test('annual offer below target counters on the annual band', () => {
  const d = engine.decide(ctx(F.extraction.annualOffer, { vendor: { rounds: 0 } }));
  expect(d.action).toBe(C.ACTIONS.COUNTER);
  expect(d.counterRate).toBeGreaterThan(200000);
  expect(d.counterRate).toBeLessThanOrEqual(300000); // annual ceiling, not the hourly one
});

test('annual offer at/above target gates for rate acceptance', () => {
  const d = engine.decide(ctx(F.extraction.annualHighOffer));
  expect(d.action).toBe(C.ACTIONS.GATE);
  expect(d.gateType).toBe(C.GATE_TYPES.RATE_ACCEPTANCE);
});

test('annual offer below the annual floor holds', () => {
  const ext = { ...F.extraction.annualOffer, payRate: { amount: 150000, currency: 'USD', unit: 'year' } };
  const d = engine.decide(ctx(ext, { vendor: { rounds: 0 } }));
  expect(d.action).toBe(C.ACTIONS.HOLD);
  expect(d.reason).toMatch(/floor/i);
});

test('annual negotiation evaluates BASE salary, ignoring an attached bonus', () => {
  // base 210000 is below the 235000 target -> counter, even though base+bonus would exceed it
  const d = engine.decide(ctx(F.extraction.annualWithBonus, { vendor: { rounds: 0 } }));
  expect(d.action).toBe(C.ACTIONS.COUNTER);
});
