// src/Contracts.js

/** @typedef {Object} PayRate @property {number} amount @property {string} currency @property {string} unit */
/**
 * @typedef {Object} Fingerprint
 * @property {string} endClient @property {string} roleTitle @property {string} location
 * @property {string} reqId @property {string[]} jdKeywords
 */
/**
 * @typedef {Object} Extraction
 * @property {string} type one of TYPES
 * @property {string} company @property {string} endClient @property {string} role @property {string} location
 * @property {PayRate|null} payRate @property {string|null} contract 'contract'|'fte'
 * @property {boolean} wantsCall @property {boolean} mentionsSalary @property {boolean} requestsId
 * @property {boolean} hasInlineMatrix @property {boolean} handoffSignal
 * @property {Fingerprint} fingerprint @property {number} fitScore 0..1 @property {number} confidence 0..1
 */
/**
 * @typedef {Object} VendorRecord
 * @property {string} vendorId @property {string} clusterId @property {string} org @property {string} recruiter
 * @property {string} recruiterEmail @property {string} threadId @property {number|null} currentRate
 * @property {number} rounds @property {string} stallState 'active'|'stalled'|'declined'
 * @property {string} stage one of STAGES @property {string} rtrStatus @property {string} lastActivity
 */
/**
 * @typedef {Object} ClusterState
 * @property {string} clusterId @property {string} type one of CLUSTER_TYPES
 * @property {string} endClient @property {string} role @property {string} location @property {string} reqId
 * @property {string|null} leaderVendorId @property {string|null} pendingGate one of GATE_TYPES or null
 * @property {string} decision raw user cell value (may be empty)
 * @property {VendorRecord[]} vendors
 */
/**
 * @typedef {Object} Decision
 * @property {string} action one of ACTIONS
 * @property {string} reason @property {string} labelKey label to apply (key of CONFIG.labels)
 * @property {string} [gateType] one of GATE_TYPES when action==='gate'
 * @property {number} [counterRate] when action==='counter'
 */

var TYPES = {
  EMAIL_NOT_CALL: 'email-not-call',
  ASK_FOR_DETAILS: 'ask-for-details',
  POLITE_DECLINE: 'polite-decline',
  INTERVIEW_SCHEDULING: 'interview-scheduling',
  SKILL_MATRIX: 'skill-matrix',
  SALARY_NEGOTIATION: 'salary-negotiation',
  FINAL_RATE_ACCEPTANCE: 'final-rate-acceptance',
  CLIENT_SUBMISSION: 'client-submission',
  ID_REQUEST: 'id-request',
  OFFER: 'offer',
  RTR_REQUEST: 'rtr-request',
  OTHER: 'other',
  // Reply-only type (never produced by the classifier): used as a decision.replyType
  // to ask a recruiter to disclose their number before we reveal ours.
  RATE_INQUIRY: 'rate-inquiry',
};

var ACTIONS = { SEND: 'send', COUNTER: 'counter', HOLD: 'hold', GATE: 'gate' };
var GATE_TYPES = { RATE_ACCEPTANCE: 'rate-acceptance', SUBMISSION: 'submission', CONTACT_CHOICE: 'contact-choice' };
var CLUSTER_TYPES = { VENDOR_COMPETITION: 'vendor-competition', SAME_ORG: 'same-org', NEW: 'new' };
var INTERVIEW_KINDS = { TECHNICAL: 'technical', RECRUITER_CALL: 'recruiter-call', MANAGER_CALL: 'manager-call', OTHER: 'other' };
var EMPLOYMENT_TYPES = { W2: 'w2', C2C: 'c2c', T1099: '1099' };
var STAGES = {
  NEW: 'new', DETAILS: 'details', SCREENING: 'screening', NEGOTIATION: 'negotiation',
  INTERVIEW: 'interview', GATE_PENDING: 'gate-pending', SUBMITTED: 'submitted', CLOSED: 'closed',
};

// Types that may auto-send unconditionally (subject still to confidence + requestsId guard in RulesEngine).
var AUTO_SEND_TYPES = new Set([TYPES.EMAIL_NOT_CALL, TYPES.ASK_FOR_DETAILS, TYPES.POLITE_DECLINE]);

// User types one of these in the Pipeline `decision` cell to resolve a gate.
var DECISION_KEYWORDS = { ACCEPT: GATE_TYPES.RATE_ACCEPTANCE, SUBMIT: GATE_TYPES.SUBMISSION, PRIMARY: GATE_TYPES.CONTACT_CHOICE };

// Ordered column headers per sheet tab. Row 1 of each tab MUST equal this array.
var SCHEMAS = {
  Log: ['timestamp', 'messageId', 'threadId', 'component', 'action', 'detail', 'status'],
  AnswerLibrary: ['skill', 'values', 'proficiency', 'preferred_phrasing', 'source', 'last_updated'],
  Opportunities: ['clusterId', 'type', 'endClient', 'role', 'location', 'reqId', 'leaderVendorId', 'pendingGate', 'decision', 'createdAt', 'updatedAt'],
  Vendors: ['vendorId', 'clusterId', 'org', 'recruiter', 'recruiterEmail', 'threadId', 'currentRate', 'rounds', 'stallState', 'stage', 'rtrStatus', 'lastActivity'],
  Pipeline: ['clusterId', 'endClient', 'role', 'vendor', 'recruiter', 'currentRate', 'basis', 'contract', 'stage', 'rtrStatus', 'fitScore', 'leader', 'lastActivity', 'priorityScore', 'pendingGate', 'decision', 'nextAction'],
  Profile: ['section', 'key', 'value'],
  Interviews: ['interviewId', 'clusterId', 'vendorId', 'kind', 'slotStart', 'slotEnd', 'status', 'createdAt'],
};

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { TYPES, ACTIONS, GATE_TYPES, CLUSTER_TYPES, INTERVIEW_KINDS, EMPLOYMENT_TYPES, STAGES, AUTO_SEND_TYPES, DECISION_KEYWORDS, SCHEMAS };
}
