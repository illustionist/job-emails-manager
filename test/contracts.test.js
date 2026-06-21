// test/contracts.test.js
const C = require('../src/Contracts');

test('exposes reply types, actions, gate types, cluster types, stages', () => {
  expect(C.TYPES.SALARY_NEGOTIATION).toBe('salary-negotiation');
  expect(C.ACTIONS.GATE).toBe('gate');
  expect(C.GATE_TYPES.SUBMISSION).toBe('submission');
  expect(C.CLUSTER_TYPES.VENDOR_COMPETITION).toBe('vendor-competition');
  expect(C.STAGES.GATE_PENDING).toBe('gate-pending');
});

test('AUTO_SEND_TYPES contains the three unconditional auto-send types only', () => {
  expect([...C.AUTO_SEND_TYPES].sort()).toEqual(
    ['ask-for-details', 'email-not-call', 'polite-decline']
  );
});

test('SCHEMAS define ordered column headers for every tab', () => {
  expect(C.SCHEMAS.Pipeline[0]).toBe('clusterId');
  expect(C.SCHEMAS.Pipeline).toContain('decision');
  expect(C.SCHEMAS.Vendors).toContain('currentRate');
  expect(C.SCHEMAS.AnswerLibrary).toContain('preferred_phrasing');
  expect(Object.keys(C.SCHEMAS)).toEqual(
    expect.arrayContaining(['Log','AnswerLibrary','Opportunities','Vendors','Pipeline','Profile'])
  );
});

test('DECISION_KEYWORDS map user cell input to gate resolutions', () => {
  expect(C.DECISION_KEYWORDS.ACCEPT).toBe('rate-acceptance');
  expect(C.DECISION_KEYWORDS.SUBMIT).toBe('submission');
  expect(C.DECISION_KEYWORDS.PRIMARY).toBe('contact-choice');
});

test('Interviews tab schema tracks scheduled interviews for the spacing rule', () => {
  expect(C.SCHEMAS.Interviews[0]).toBe('interviewId');
  expect(C.SCHEMAS.Interviews).toEqual(
    expect.arrayContaining(['clusterId', 'vendorId', 'kind', 'slotStart', 'slotEnd', 'status'])
  );
});

test('INTERVIEW_KINDS includes technical and recruiter-call', () => {
  expect(C.INTERVIEW_KINDS.TECHNICAL).toBe('technical');
  expect(C.INTERVIEW_KINDS.RECRUITER_CALL).toBe('recruiter-call');
});

test('RATE_INQUIRY reply type exists for disclose-first openings', () => {
  expect(C.TYPES.RATE_INQUIRY).toBe('rate-inquiry');
});

test('Pipeline tracks the compensation basis (hour vs year) for readability', () => {
  expect(C.SCHEMAS.Pipeline).toContain('basis');
});
