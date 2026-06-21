// test/fixtures.js — canonical sample data shared by all component tests.
const C = require('../src/Contracts');

const config = {
  name: 'Christian Ceballos',
  bioLine: 'Senior Java/Cloud engineer, contract.',
  criteria: { titles: ['java developer', 'backend engineer'], stack: ['java', 'spring', 'aws'], remoteOnly: true, contractTypes: ['contract'], locations: ['remote', 'us'] },
  rate: { floor: 70, target: 85, ceiling: 95, maxAutoRounds: 3, currency: 'USD', unit: 'hour' },
  salary: { floor: 185000, target: 235000, ceiling: 300000, maxAutoRounds: 3, currency: 'USD', unit: 'year' },
  employment: {
    types: {
      w2: { allowed: true, multiplier: 1 },
      '1099': { allowed: true, multiplier: 1.25 },
      c2c: { allowed: false, multiplier: null },
    },
    prefer: ['w2', '1099'],
  },
  interviewWindows: [
    { day: 'Mon', start: '11:30', end: '18:00' },
    { day: 'Tue', start: '11:30', end: '18:00' },
    { day: 'Wed', start: '11:30', end: '18:00' },
    { day: 'Thu', start: '11:30', end: '18:00' },
    { day: 'Fri', start: '11:30', end: '18:00' },
  ],
  calendar: {
    id: 'primary',
    timezone: 'America/New_York',
    technicalLeadHours: 24,
    technicalBufferMinutes: 60,
    technicalKeywords: ['technical', 'interview', 'coding', 'tech screen', 'panel'],
  },
  phoneBoundaryWording: "I'm heads-down on a delivery and best reached by email right now.",
  drive: { resumeFolderId: 'RESUME_FOLDER', resumeFileId: 'RESUME_PDF', idFileId: 'ID_PDF' },
  confidenceThreshold: 0.8,
  priorityWeights: { rate: 0.4, closeness: 0.4, fit: 0.2 },
  dryRun: true,
  labels: { processed: 'AI/Processed', sent: 'AI/Sent', review: 'AI/Review', gate: 'AI/Gate', ignored: 'AI/Ignored' },
  sheetId: 'SHEET_ID',
  anthropic: { apiKeyProp: 'ANTHROPIC_API_KEY', classifyModel: 'claude-haiku-4-5-20251001', judgeModel: 'claude-opus-4-8', maxTokens: 1500 },
};

function fp(o = {}) {
  return { endClient: 'Acme Corp', roleTitle: 'java developer', location: 'remote', reqId: 'REQ-100', jdKeywords: ['java', 'spring', 'aws'], ...o };
}

const extraction = {
  askForDetails: base({ type: C.TYPES.ASK_FOR_DETAILS }),
  negotiation: base({ type: C.TYPES.SALARY_NEGOTIATION, mentionsSalary: true, payRate: { amount: 75, currency: 'USD', unit: 'hour' } }),
  matrix: base({ type: C.TYPES.SKILL_MATRIX, hasInlineMatrix: true }),
  idRequest: base({ type: C.TYPES.ID_REQUEST, requestsId: true }),
  scheduling: base({ type: C.TYPES.INTERVIEW_SCHEDULING, wantsCall: true }),
  submission: base({ type: C.TYPES.CLIENT_SUBMISSION }),
  lowConfidence: base({ type: C.TYPES.ASK_FOR_DETAILS, confidence: 0.4 }),
  notCall: base({ type: C.TYPES.EMAIL_NOT_CALL, wantsCall: true }),
  c2cOnly: base({ type: C.TYPES.ASK_FOR_DETAILS, employmentTypes: ['c2c'] }),
  w2AndC2c: base({ type: C.TYPES.SALARY_NEGOTIATION, mentionsSalary: true, employmentTypes: ['w2', 'c2c'], payRate: { amount: 75, currency: 'USD', unit: 'hour' } }),
  contractor1099: base({ type: C.TYPES.SALARY_NEGOTIATION, mentionsSalary: true, employmentTypes: ['1099'], payRate: { amount: 110, currency: 'USD', unit: 'hour' } }),
  technicalInterview: base({ type: C.TYPES.INTERVIEW_SCHEDULING, wantsCall: true, interviewKind: 'technical', proposedSlots: ['2026-06-25T16:00:00Z'] }),
  recruiterCall: base({ type: C.TYPES.INTERVIEW_SCHEDULING, wantsCall: true, interviewKind: 'recruiter-call', proposedSlots: ['2026-06-22T16:00:00Z'] }),
  // Compensation: hourly vs annual, with/without a disclosed number.
  hourlyNoNumber: base({ type: C.TYPES.SALARY_NEGOTIATION, mentionsSalary: true, contract: 'contract', compensationBasis: 'hourly', payRate: null }),
  annualNoNumber: base({ type: C.TYPES.SALARY_NEGOTIATION, mentionsSalary: true, contract: 'fte', compensationBasis: 'annual', payRate: null }),
  annualOffer: base({ type: C.TYPES.SALARY_NEGOTIATION, contract: 'fte', compensationBasis: 'annual', payRate: { amount: 200000, currency: 'USD', unit: 'year' } }),
  annualHighOffer: base({ type: C.TYPES.SALARY_NEGOTIATION, contract: 'fte', compensationBasis: 'annual', payRate: { amount: 260000, currency: 'USD', unit: 'year' } }),
  annualWithBonus: base({ type: C.TYPES.SALARY_NEGOTIATION, contract: 'fte', compensationBasis: 'annual', payRate: { amount: 210000, currency: 'USD', unit: 'year' }, bonus: 30000 }),
};

function base(o = {}) {
  return {
    type: C.TYPES.OTHER, company: 'Vendor LLC', endClient: 'Acme Corp', role: 'Java Developer', location: 'Remote',
    payRate: null, bonus: null, contract: 'contract', compensationBasis: null, employmentTypes: [], wantsCall: false, mentionsSalary: false, requestsId: false,
    hasInlineMatrix: false, handoffSignal: false, interviewKind: null, proposedSlots: [],
    fingerprint: fp(), fitScore: 0.8, confidence: 0.9, ...o,
  };
}

const cluster = {
  newCluster: { clusterId: 'C1', type: C.CLUSTER_TYPES.NEW, endClient: 'Acme Corp', role: 'java developer', location: 'remote', reqId: 'REQ-100', leaderVendorId: null, pendingGate: null, decision: '', vendors: [] },
  vendorCompetition: {
    clusterId: 'C2', type: C.CLUSTER_TYPES.VENDOR_COMPETITION, endClient: 'Acme Corp', role: 'java developer', location: 'remote', reqId: 'REQ-100',
    leaderVendorId: 'V1', pendingGate: null, decision: '',
    vendors: [
      { vendorId: 'V1', clusterId: 'C2', org: 'Vendor A', recruiter: 'Jane', recruiterEmail: 'jane@a.com', threadId: 'tA', currentRate: 85, rounds: 1, stallState: 'active', stage: C.STAGES.NEGOTIATION, rtrStatus: '', lastActivity: '2026-06-20' },
      { vendorId: 'V2', clusterId: 'C2', org: 'Vendor B', recruiter: 'Bob', recruiterEmail: 'bob@b.com', threadId: 'tB', currentRate: 80, rounds: 1, stallState: 'stalled', stage: C.STAGES.NEGOTIATION, rtrStatus: '', lastActivity: '2026-06-20' },
    ],
  },
  sameOrg: {
    clusterId: 'C3', type: C.CLUSTER_TYPES.SAME_ORG, endClient: 'Beta Inc', role: 'backend engineer', location: 'remote', reqId: '',
    leaderVendorId: null, pendingGate: null, decision: '',
    vendors: [
      { vendorId: 'V3', clusterId: 'C3', org: 'Vendor C', recruiter: 'Sam', recruiterEmail: 'sam@c.com', threadId: 'tC', currentRate: null, rounds: 0, stallState: 'active', stage: C.STAGES.NEW, rtrStatus: '', lastActivity: '2026-06-21' },
      { vendorId: 'V4', clusterId: 'C3', org: 'Vendor C', recruiter: 'Pat', recruiterEmail: 'pat@c.com', threadId: 'tD', currentRate: null, rounds: 0, stallState: 'active', stage: C.STAGES.NEW, rtrStatus: '', lastActivity: '2026-06-21' },
    ],
  },
};

const message = {
  recruiter: { id: 'm1', threadId: 't1', from: 'Jane Recruiter <jane@a.com>', fromEmail: 'jane@a.com', subject: 'Java Developer — Acme (REQ-100)', body: 'Hi, are you available? Can we hop on a call?', date: new Date('2026-06-21T10:00:00Z') },
  matrix: { id: 'm2', threadId: 't2', from: 'Bob <bob@b.com>', fromEmail: 'bob@b.com', subject: 'Skills matrix', body: 'Please fill:\nSkill | Years\nJava | ?\nAWS | ?', date: new Date('2026-06-21T11:00:00Z') },
  notRecruiter: { id: 'm3', threadId: 't3', from: 'Mom <mom@home.com>', fromEmail: 'mom@home.com', subject: 'Dinner Sunday?', body: 'Call me back!', date: new Date('2026-06-21T12:00:00Z') },
};

const answerLibrary = [
  { skill: 'java', values: '8', proficiency: 'expert', preferred_phrasing: '8 years, expert', source: 'profile', last_updated: '2026-06-01' },
  { skill: 'aws', values: '5', proficiency: 'advanced', preferred_phrasing: '5 years, advanced', source: 'profile', last_updated: '2026-06-01' },
];

module.exports = { config, extraction, cluster, message, answerLibrary, fp, base };
