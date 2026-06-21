# Job Emails Manager Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a Google Apps Script system that auto-reads recruiter Gmail, classifies and clusters opportunities, auto-replies/negotiates within guardrails, fills inline skill matrices, and maintains a priority-ranked pipeline — with two human gates (final-rate acceptance, client submission).

**Architecture:** Plain-JavaScript Apps Script project. Pure logic and IO are separated: every component is a **dependency-injected factory** (`makeX(deps)`) so it can be unit-tested in Node/Jest with mocked dependencies and run unchanged in Apps Script as a global. Thin **adapters** (`GmailAdapter`, `SheetStore`, `DriveAdapter`, `ClaudeClient`) wrap the GAS globals (`GmailApp`, `SpreadsheetApp`, `DriveApp`, `UrlFetchApp`). A single `run()` orchestrator wires everything and is fired by a 1-minute time-driven trigger. "AI advises, rules decide": Claude only extracts/drafts; a deterministic `RulesEngine` makes every send/hold/gate decision.

**Tech Stack:** Google Apps Script (`.js` files, V8 runtime), `@google/clasp` for deploy, Jest for unit tests, Node 18+. No build step — each source file ends with a `module.exports` guard so the *same* file is a CommonJS module in Jest and a global in GAS. Claude API via `UrlFetchApp` (model `claude-opus-4-8` for judgment-heavy calls, `claude-haiku-4-5-20251001` for cheap classification).

---

## Decisions resolved from spec §17 (Open Questions)

| Question | Decision |
|----------|----------|
| Gate decision signaling | **"Label surfaces, cell decides."** Gate opens → thread labeled `AI/Gate` (visibility) + `pendingGate` set on the cluster. User decides by typing a keyword in the **`decision` column of the specific vendor's Pipeline row**: `ACCEPT` (rate), `SUBMIT` (client submission), `PRIMARY` (same-org contact). Row = vendor, keyword = action. The cell is the single authoritative input. |
| Resume format | **PDF + extracted cache.** Attachable PDF lives in a Drive folder. A `Profile` sheet tab + `AnswerLibrary` hold the extracted structured skills/experience. `DriveAdapter.refreshProfile()` parses the PDF via Claude once and on demand. MatrixFiller reads the cache, never the PDF at runtime. |
| Build staging | **All components in parallel.** Foundation tasks (scaffold, Contracts, fixtures) run first and sequentially; then all components fan out against the shared contracts + mocks; integration is last. |
| Config values (rate band, windows, weights) | Left as an **editable `CONFIG` block** with documented defaults + a `validateConfig()` guard. Tuned by the user, not the implementer. |
| Template tone/voice | Default professional-but-warm templates in `ReplyBuilder`; `CONFIG.phoneBoundaryWording` and `CONFIG.bioLine` inject Christian's voice. |
| Starting confidence threshold | `confidenceThreshold: 0.8`, system ships in `dryRun: true`. |

---

## File Structure

```
job-emails-manager/
├── .clasp.json                  # clasp project link (gitignored, created at deploy)
├── .claspignore                 # exclude node_modules, tests, docs from push
├── appsscript.json              # GAS manifest (scopes, runtime, timezone)
├── package.json                 # jest + clasp scripts
├── jest.config.js
├── .gitignore
├── src/
│   ├── Contracts.js             # enums, typedefs, sheet schemas — SINGLE SOURCE OF TRUTH
│   ├── Config.js                # CONFIG block + validateConfig()
│   ├── Fingerprint.js           # fingerprint build + similarity
│   ├── Clusterer.js             # match/create cluster; vendor-competition vs same-org
│   ├── Negotiator.js            # counter within band/floor/rounds (pure)
│   ├── RulesEngine.js           # decision: send|counter|hold|gate (pure)
│   ├── MatrixFiller.js          # fill inline matrix from AnswerLibrary→Profile→unresolved
│   ├── ReplyBuilder.js          # compose body + attachments + inline table
│   ├── PriorityScorer.js        # priority_score + stage helpers
│   ├── ClaudeClient.js          # UrlFetchApp wrapper + prompt builders
│   ├── SheetStore.js            # generic tab read/append/upsert + bootstrap
│   ├── GmailAdapter.js          # ingest query, labels, draft/send/attach/reply
│   ├── DriveAdapter.js          # resume/ID fetch + Profile parse cache
│   ├── Classifier.js            # message → Extraction (wraps ClaudeClient)
│   ├── Mailer.js                # send/draft/stall (wraps GmailAdapter + dryRun)
│   ├── PipelineUpdater.js       # upsert Opportunities/Vendors/Pipeline + priority
│   ├── GateManager.js           # surface gates; read decision cells; resolve
│   ├── Learner.js               # harvest answers from AI/Review → AnswerLibrary
│   └── Main.js                  # run() orchestrator, installTrigger(), bootstrap()
└── test/
    ├── gasMocks.js              # mock GmailApp/SpreadsheetApp/DriveApp/UrlFetchApp
    ├── fixtures.js              # sample emails, extractions, clusters, configs
    └── *.test.js               # one per src component
```

**Why DI factories + module guard:** Apps Script has no module system and no test runner. The pattern `function makeX(deps){ return {...} }` plus `if (typeof module !== 'undefined') module.exports = { makeX }` lets the *exact same file* be `require()`-d by Jest (inject mocks) and loaded as a global by GAS (call `makeX()` in `Main.js`). No transpile, no bundler — `clasp push` ships the raw files.

---

## Build order & parallelism

- **Sequential foundation (must finish first):** Task 1 (scaffold) → Task 2 (Contracts) → Task 3 (fixtures + GAS mocks).
- **Parallel fan-out (after Task 3, any order/concurrency):** Tasks 4–19. Each depends only on Contracts + fixtures + mocks, never on another component's implementation (only its *interface*, which Contracts pins down).
- **Sequential integration (after fan-out):** Task 20 (orchestrator) → Task 21 (bootstrap + trigger) → Task 22 (manual dryRun validation).

When dispatched via ultracode: pipeline Tasks 4–19 as independent items; barrier before Task 20.

---

## Task 1: Project scaffold

**Files:**
- Create: `package.json`, `jest.config.js`, `.gitignore`, `.claspignore`, `appsscript.json`
- Create: `src/.gitkeep`, `test/.gitkeep`

- [ ] **Step 1: Create `package.json`**

```json
{
  "name": "job-emails-manager",
  "version": "0.1.0",
  "private": true,
  "description": "Apps Script recruiter-email automation",
  "scripts": {
    "test": "jest",
    "test:watch": "jest --watch",
    "push": "clasp push",
    "pull": "clasp pull",
    "logs": "clasp logs --watch"
  },
  "devDependencies": {
    "@google/clasp": "^2.4.2",
    "jest": "^29.7.0"
  }
}
```

- [ ] **Step 2: Create `jest.config.js`**

```js
module.exports = {
  testEnvironment: 'node',
  roots: ['<rootDir>/test'],
  testMatch: ['**/*.test.js'],
  clearMocks: true,
};
```

- [ ] **Step 3: Create `.gitignore`**

```
node_modules/
.clasp.json
*.log
.DS_Store
```

- [ ] **Step 4: Create `.claspignore`** (only `src/*.js` and the manifest get pushed)

```
**/**
!appsscript.json
!src/**/*.js
```

- [ ] **Step 5: Create `appsscript.json`** (GAS manifest)

```json
{
  "timeZone": "America/Chicago",
  "dependencies": {},
  "exceptionLogging": "STACKDRIVER",
  "runtimeVersion": "V8",
  "oauthScopes": [
    "https://www.googleapis.com/auth/gmail.modify",
    "https://www.googleapis.com/auth/spreadsheets",
    "https://www.googleapis.com/auth/drive.readonly",
    "https://www.googleapis.com/auth/script.scriptapp",
    "https://www.googleapis.com/auth/script.external_request"
  ]
}
```

- [ ] **Step 6: Create placeholders** `src/.gitkeep` and `test/.gitkeep` (empty files).

- [ ] **Step 7: Install and verify Jest runs (no tests yet)**

Run: `npm install && npx jest --passWithNoTests`
Expected: `No tests found, exiting with code 0` (passWithNoTests) — Jest is wired.

- [ ] **Step 8: Commit**

```bash
git add package.json jest.config.js .gitignore .claspignore appsscript.json src/.gitkeep test/.gitkeep
git commit -m "chore: scaffold Apps Script project with jest + clasp"
```

---

## Task 2: Contracts (enums, typedefs, sheet schemas) — single source of truth

**Files:**
- Create: `src/Contracts.js`
- Test: `test/contracts.test.js`

- [ ] **Step 1: Write the failing test**

```js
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx jest contracts -v`
Expected: FAIL — `Cannot find module '../src/Contracts'`

- [ ] **Step 3: Write the implementation**

```js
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
};

var ACTIONS = { SEND: 'send', COUNTER: 'counter', HOLD: 'hold', GATE: 'gate' };
var GATE_TYPES = { RATE_ACCEPTANCE: 'rate-acceptance', SUBMISSION: 'submission', CONTACT_CHOICE: 'contact-choice' };
var CLUSTER_TYPES = { VENDOR_COMPETITION: 'vendor-competition', SAME_ORG: 'same-org', NEW: 'new' };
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
  Pipeline: ['clusterId', 'endClient', 'role', 'vendor', 'recruiter', 'currentRate', 'contract', 'stage', 'rtrStatus', 'fitScore', 'leader', 'lastActivity', 'priorityScore', 'pendingGate', 'decision', 'nextAction'],
  Profile: ['section', 'key', 'value'],
};

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { TYPES, ACTIONS, GATE_TYPES, CLUSTER_TYPES, STAGES, AUTO_SEND_TYPES, DECISION_KEYWORDS, SCHEMAS };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx jest contracts -v`
Expected: PASS (4 tests)

- [ ] **Step 5: Commit**

```bash
git add src/Contracts.js test/contracts.test.js
git commit -m "feat: add Contracts (enums, typedefs, sheet schemas)"
```

---

## Task 3: Test fixtures + GAS global mocks

**Files:**
- Create: `test/gasMocks.js`, `test/fixtures.js`
- Test: `test/fixtures.test.js`

- [ ] **Step 1: Write the failing test**

```js
// test/fixtures.test.js
const F = require('./fixtures');
const { makeGmailMock, makeSpreadsheetMock, makeDriveMock, makeUrlFetchMock } = require('./gasMocks');

test('fixtures expose representative extractions and a cluster', () => {
  expect(F.extraction.askForDetails.type).toBe('ask-for-details');
  expect(F.extraction.negotiation.type).toBe('salary-negotiation');
  expect(F.cluster.vendorCompetition.vendors.length).toBeGreaterThanOrEqual(2);
  expect(F.config.rate.floor).toBeLessThan(F.config.rate.target);
});

test('gmail mock records sent + drafted messages', () => {
  const gmail = makeGmailMock();
  gmail.sendEmail('a@b.com', 'subj', 'body', {});
  gmail.createDraft('c@d.com', 'subj2', 'body2', {});
  expect(gmail._sent).toHaveLength(1);
  expect(gmail._drafts).toHaveLength(1);
});

test('spreadsheet mock round-trips a tab as a 2D array', () => {
  const ss = makeSpreadsheetMock({ Log: [['timestamp', 'action']] });
  const sheet = ss.getSheetByName('Log');
  sheet.appendRow(['2026-06-21', 'send']);
  expect(sheet.getDataRange().getValues()).toEqual([['timestamp', 'action'], ['2026-06-21', 'send']]);
});

test('urlfetch mock returns queued response', () => {
  const fetch = makeUrlFetchMock([{ code: 200, body: '{"ok":true}' }]);
  const res = fetch('https://x', {});
  expect(res.getResponseCode()).toBe(200);
  expect(JSON.parse(res.getContentText())).toEqual({ ok: true });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx jest fixtures -v`
Expected: FAIL — `Cannot find module './fixtures'`

- [ ] **Step 3: Write `test/gasMocks.js`**

```js
// test/gasMocks.js — in-memory stand-ins for GAS global services.

function makeGmailMock() {
  const labels = {};
  const api = {
    _sent: [], _drafts: [], _labelsApplied: [], _threads: [],
    sendEmail(to, subject, body, opts) { api._sent.push({ to, subject, body, opts }); },
    createDraft(to, subject, body, opts) {
      const d = { to, subject, body, opts, send: () => api._sent.push({ to, subject, body, opts }) };
      api._drafts.push(d); return d;
    },
    getUserLabelByName(name) { return labels[name] || null; },
    createLabel(name) { return (labels[name] = { getName: () => name, _name: name }); },
    search(query) { return api._threads.filter((t) => !t._matchQuery || t._matchQuery(query)); },
  };
  return api;
}

function makeThreadMock({ id = 't1', messages = [], labelNames = [] } = {}) {
  const applied = new Set(labelNames);
  return {
    getId: () => id,
    getMessages: () => messages,
    addLabel: (l) => applied.add(l.getName ? l.getName() : l._name),
    removeLabel: (l) => applied.delete(l.getName ? l.getName() : l._name),
    getLabels: () => [...applied].map((n) => ({ getName: () => n })),
    _appliedLabels: () => [...applied],
    reply: (body, opts) => ({ body, opts }),
    createDraftReply: (body, opts) => ({ body, opts, _isDraft: true }),
  };
}

function makeMessageMock(o = {}) {
  return {
    getId: () => o.id || 'm1',
    getThread: () => o.thread,
    getFrom: () => o.from || 'Jane Recruiter <jane@vendor.com>',
    getSubject: () => o.subject || 'Java Developer role',
    getPlainBody: () => o.body || '',
    getDate: () => o.date || new Date('2026-06-21T10:00:00Z'),
    isUnread: () => (o.unread !== undefined ? o.unread : true),
    markRead: () => {},
  };
}

function makeSpreadsheetMock(tabs = {}) {
  const sheets = {};
  for (const [name, rows] of Object.entries(tabs)) sheets[name] = makeSheetMock(name, rows);
  return {
    _sheets: sheets,
    getSheetByName: (name) => sheets[name] || null,
    insertSheet: (name) => (sheets[name] = makeSheetMock(name, [])),
    getSheets: () => Object.values(sheets),
  };
}

function makeSheetMock(name, rows) {
  let data = rows.map((r) => r.slice());
  return {
    getName: () => name,
    appendRow: (row) => data.push(row.slice()),
    getDataRange: () => ({ getValues: () => data.map((r) => r.slice()) }),
    getLastRow: () => data.length,
    getLastColumn: () => (data[0] ? data[0].length : 0),
    getRange: (r, c, numR = 1, numC = 1) => ({
      setValue: (v) => { data[r - 1][c - 1] = v; },
      setValues: (vals) => { for (let i = 0; i < numR; i++) for (let j = 0; j < numC; j++) data[r - 1 + i][c - 1 + j] = vals[i][j]; },
      getValues: () => { const out = []; for (let i = 0; i < numR; i++) { const row = []; for (let j = 0; j < numC; j++) row.push(data[r - 1 + i][c - 1 + j]); out.push(row); } return out; },
    }),
    clearContents: () => { data = data.length ? [data[0].slice()] : []; },
    _raw: () => data,
  };
}

function makeDriveMock(files = {}) {
  return {
    _files: files,
    getFileById: (id) => {
      const f = files[id];
      if (!f) throw new Error('File not found: ' + id);
      return {
        getName: () => f.name,
        getBlob: () => ({ getName: () => f.name, getBytes: () => f.bytes || [], getContentType: () => f.mime || 'application/pdf', getDataAsString: () => f.text || '' }),
        getAs: () => ({ getDataAsString: () => f.text || '' }),
      };
    },
  };
}

function makeUrlFetchMock(responses = []) {
  let i = 0;
  const fn = (url, opts) => {
    fn._calls.push({ url, opts });
    const r = responses[i++] || { code: 200, body: '{}' };
    return { getResponseCode: () => r.code, getContentText: () => r.body };
  };
  fn._calls = [];
  return fn;
}

module.exports = { makeGmailMock, makeThreadMock, makeMessageMock, makeSpreadsheetMock, makeSheetMock, makeDriveMock, makeUrlFetchMock };
```

- [ ] **Step 4: Write `test/fixtures.js`**

```js
// test/fixtures.js — canonical sample data shared by all component tests.
const C = require('../src/Contracts');

const config = {
  name: 'Christian Ceballos',
  bioLine: 'Senior Java/Cloud engineer, contract.',
  criteria: { titles: ['java developer', 'backend engineer'], stack: ['java', 'spring', 'aws'], remoteOnly: true, contractTypes: ['contract'], locations: ['remote', 'us'] },
  rate: { floor: 70, target: 85, ceiling: 95, maxAutoRounds: 3, currency: 'USD', unit: 'hour' },
  interviewWindows: [{ day: 'Tue', start: '09:00', end: '12:00' }, { day: 'Thu', start: '13:00', end: '16:00' }],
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
};

function base(o = {}) {
  return {
    type: C.TYPES.OTHER, company: 'Vendor LLC', endClient: 'Acme Corp', role: 'Java Developer', location: 'Remote',
    payRate: null, contract: 'contract', wantsCall: false, mentionsSalary: false, requestsId: false,
    hasInlineMatrix: false, handoffSignal: false, fingerprint: fp(), fitScore: 0.8, confidence: 0.9, ...o,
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
```

- [ ] **Step 5: Run test to verify it passes**

Run: `npx jest fixtures -v`
Expected: PASS (4 tests)

- [ ] **Step 6: Commit**

```bash
git add test/gasMocks.js test/fixtures.js test/fixtures.test.js
git commit -m "test: add GAS service mocks and shared fixtures"
```

---

## Task 4: Config + validateConfig

**Files:**
- Create: `src/Config.js`
- Test: `test/config.test.js`

- [ ] **Step 1: Write the failing test**

```js
// test/config.test.js
const { CONFIG, validateConfig } = require('../src/Config');
const F = require('./fixtures');

test('CONFIG ships in dryRun with sane rate band', () => {
  expect(CONFIG.dryRun).toBe(true);
  expect(CONFIG.rate.floor).toBeLessThan(CONFIG.rate.ceiling);
});

test('validateConfig passes for a well-formed config', () => {
  expect(validateConfig(F.config)).toEqual({ ok: true, errors: [] });
});

test('validateConfig flags floor > ceiling', () => {
  const bad = { ...F.config, rate: { ...F.config.rate, floor: 200 } };
  const res = validateConfig(bad);
  expect(res.ok).toBe(false);
  expect(res.errors.join(' ')).toMatch(/floor/i);
});

test('validateConfig flags missing label keys', () => {
  const bad = { ...F.config, labels: { processed: 'AI/Processed' } };
  expect(validateConfig(bad).ok).toBe(false);
});

test('validateConfig flags priorityWeights not summing to 1', () => {
  const bad = { ...F.config, priorityWeights: { rate: 0.5, closeness: 0.5, fit: 0.5 } };
  expect(validateConfig(bad).ok).toBe(false);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx jest config -v`
Expected: FAIL — `Cannot find module '../src/Config'`

- [ ] **Step 3: Write the implementation**

```js
// src/Config.js
// EDIT THIS BLOCK to configure the system. Ships in dryRun (drafts everything, sends nothing).

var CONFIG = {
  name: 'Christian Ceballos',
  bioLine: 'Senior Java/Cloud engineer available for contract roles.',
  criteria: { titles: ['java developer', 'backend engineer'], stack: ['java', 'spring', 'aws'], remoteOnly: true, contractTypes: ['contract'], locations: ['remote', 'us'] },
  rate: { floor: 70, target: 85, ceiling: 95, maxAutoRounds: 3, currency: 'USD', unit: 'hour' },
  interviewWindows: [{ day: 'Tue', start: '09:00', end: '12:00' }, { day: 'Thu', start: '13:00', end: '16:00' }],
  phoneBoundaryWording: "I'm heads-down on a delivery and best reached by email right now — happy to cover everything in writing.",
  drive: { resumeFolderId: 'PUT_RESUME_FOLDER_ID', resumeFileId: 'PUT_RESUME_FILE_ID', idFileId: 'PUT_ID_FILE_ID' },
  confidenceThreshold: 0.8,
  priorityWeights: { rate: 0.4, closeness: 0.4, fit: 0.2 },
  dryRun: true,
  labels: { processed: 'AI/Processed', sent: 'AI/Sent', review: 'AI/Review', gate: 'AI/Gate', ignored: 'AI/Ignored' },
  sheetId: 'PUT_SPREADSHEET_ID',
  anthropic: { apiKeyProp: 'ANTHROPIC_API_KEY', classifyModel: 'claude-haiku-4-5-20251001', judgeModel: 'claude-opus-4-8', maxTokens: 1500 },
};

function validateConfig(cfg) {
  var errors = [];
  if (!cfg.name) errors.push('name is required');
  if (!cfg.rate || cfg.rate.floor >= cfg.rate.ceiling) errors.push('rate.floor must be < rate.ceiling');
  if (cfg.rate && (cfg.rate.target < cfg.rate.floor || cfg.rate.target > cfg.rate.ceiling)) errors.push('rate.target must be within [floor, ceiling]');
  if (!cfg.rate || cfg.rate.maxAutoRounds < 1) errors.push('rate.maxAutoRounds must be >= 1');
  var needLabels = ['processed', 'sent', 'review', 'gate', 'ignored'];
  needLabels.forEach(function (k) { if (!cfg.labels || !cfg.labels[k]) errors.push('labels.' + k + ' is required'); });
  if (!cfg.sheetId || /^PUT_/.test(cfg.sheetId)) errors.push('sheetId must be set');
  var w = cfg.priorityWeights || {};
  var sum = (w.rate || 0) + (w.closeness || 0) + (w.fit || 0);
  if (Math.abs(sum - 1) > 1e-6) errors.push('priorityWeights must sum to 1 (got ' + sum + ')');
  if (typeof cfg.confidenceThreshold !== 'number' || cfg.confidenceThreshold < 0 || cfg.confidenceThreshold > 1) errors.push('confidenceThreshold must be 0..1');
  return { ok: errors.length === 0, errors: errors };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { CONFIG, validateConfig };
}
```

*Note for executor:* the shipped `CONFIG` has `PUT_*` placeholders, so `validateConfig(CONFIG)` intentionally fails until the user fills them — that is the desired guard. The test uses `F.config` (fully filled) to assert the happy path.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx jest config -v`
Expected: PASS (5 tests)

- [ ] **Step 5: Commit**

```bash
git add src/Config.js test/config.test.js
git commit -m "feat: add Config block and validateConfig guard"
```

---

## Task 5: Fingerprint + Clusterer

**Files:**
- Create: `src/Fingerprint.js`, `src/Clusterer.js`
- Test: `test/fingerprint.test.js`, `test/clusterer.test.js`

- [ ] **Step 1: Write the failing test for Fingerprint**

```js
// test/fingerprint.test.js
const { buildFingerprint, similarity } = require('../src/Fingerprint');
const F = require('./fixtures');

test('buildFingerprint normalizes fields from an extraction', () => {
  const fp = buildFingerprint(F.extraction.askForDetails);
  expect(fp.endClient).toBe('acme corp');
  expect(fp.roleTitle).toBe('java developer');
  expect(fp.reqId).toBe('REQ-100');
});

test('similarity is 1 for identical req ids regardless of other noise', () => {
  const a = F.fp({ reqId: 'REQ-100' });
  const b = F.fp({ reqId: 'REQ-100', roleTitle: 'sr java dev', jdKeywords: [] });
  expect(similarity(a, b)).toBe(1);
});

test('similarity is high for same client+role+location, no req id', () => {
  const a = F.fp({ reqId: '' });
  const b = F.fp({ reqId: '' });
  expect(similarity(a, b)).toBeGreaterThan(0.7);
});

test('similarity is low for unrelated reqs', () => {
  const a = F.fp({ endClient: 'acme', roleTitle: 'java dev', location: 'remote', reqId: '', jdKeywords: ['java'] });
  const b = F.fp({ endClient: 'zeta', roleTitle: 'ios engineer', location: 'nyc', reqId: '', jdKeywords: ['swift'] });
  expect(similarity(a, b)).toBeLessThan(0.4);
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx jest fingerprint -v`
Expected: FAIL — `Cannot find module '../src/Fingerprint'`

- [ ] **Step 3: Write `src/Fingerprint.js`**

```js
// src/Fingerprint.js — deterministic opportunity fingerprint + similarity (0..1).

function norm(s) { return String(s || '').trim().toLowerCase().replace(/\s+/g, ' '); }

function buildFingerprint(extraction) {
  var f = extraction.fingerprint || {};
  return {
    endClient: norm(f.endClient || extraction.endClient),
    roleTitle: norm(f.roleTitle || extraction.role),
    location: norm(f.location || extraction.location),
    reqId: String(f.reqId || '').trim(),
    jdKeywords: (f.jdKeywords || []).map(norm).filter(Boolean),
  };
}

function jaccard(a, b) {
  var sa = new Set(a), sb = new Set(b);
  if (sa.size === 0 && sb.size === 0) return 1;
  var inter = 0; sa.forEach(function (x) { if (sb.has(x)) inter++; });
  var union = sa.size + sb.size - inter;
  return union === 0 ? 0 : inter / union;
}

// Case-insensitive equality so a normalized (lowercased) fingerprint still
// matches a raw cluster fingerprint.
function eq(a, b) { return a && b && norm(a) === norm(b) ? 1 : 0; }

// Weighted blend; req-id match short-circuits to a definite same-req signal.
// Base (client+role+location) sums to 0.75 so a partial keyword overlap lands
// in the fuzzy band (>fuzzyLow, <autoMatch) that defers to Claude's judgment.
function similarity(a, b) {
  if (a.reqId && b.reqId) return a.reqId === b.reqId ? 1 : 0.2;
  var w = { client: 0.4, role: 0.25, location: 0.1, kw: 0.25 };
  return (
    w.client * eq(a.endClient, b.endClient) +
    w.role * eq(a.roleTitle, b.roleTitle) +
    w.location * eq(a.location, b.location) +
    w.kw * jaccard(a.jdKeywords, b.jdKeywords)
  );
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { buildFingerprint, similarity, norm };
}
```

- [ ] **Step 4: Run to verify Fingerprint passes**

Run: `npx jest fingerprint -v`
Expected: PASS (4 tests)

- [ ] **Step 5: Write the failing test for Clusterer**

```js
// test/clusterer.test.js
const { makeClusterer } = require('../src/Clusterer');
const C = require('../src/Contracts');
const F = require('./fixtures');

const fakeIdGen = (() => { let n = 0; return () => 'GEN' + (++n); })();
function setup(opts = {}) {
  const claude = { judgeSameReq: jest.fn().mockResolvedValue(opts.judge !== undefined ? opts.judge : true) };
  return makeClusterer({ claude, newId: fakeIdGen, autoMatch: 0.85, fuzzyLow: 0.5 });
}

test('creates a NEW cluster when nothing matches', async () => {
  const clusterer = setup();
  const ext = { ...F.extraction.askForDetails, fingerprint: F.fp({ endClient: 'Nobody', reqId: 'X' }) };
  const res = await clusterer.matchOrCreate(ext, []);
  expect(res.isNew).toBe(true);
  expect(res.cluster.type).toBe(C.CLUSTER_TYPES.NEW);
});

test('joins existing cluster from a DIFFERENT org -> vendor-competition', async () => {
  const clusterer = setup();
  const ext = { ...F.extraction.askForDetails, company: 'Vendor B', fingerprint: F.fp() };
  const existing = [{ ...F.cluster.newCluster, vendors: [{ org: 'Vendor A', vendorId: 'V1' }] }];
  const res = await clusterer.matchOrCreate(ext, existing);
  expect(res.isNew).toBe(false);
  expect(res.cluster.type).toBe(C.CLUSTER_TYPES.VENDOR_COMPETITION);
});

test('joins existing cluster from the SAME org -> same-org duplicate', async () => {
  const clusterer = setup();
  const ext = { ...F.extraction.askForDetails, company: 'Vendor A', fingerprint: F.fp() };
  const existing = [{ ...F.cluster.newCluster, vendors: [{ org: 'Vendor A', vendorId: 'V1' }] }];
  const res = await clusterer.matchOrCreate(ext, existing);
  expect(res.cluster.type).toBe(C.CLUSTER_TYPES.SAME_ORG);
});

test('fuzzy mid-range similarity defers to Claude judge', async () => {
  const claude = { judgeSameReq: jest.fn().mockResolvedValue(true) };
  const clusterer = makeClusterer({ claude, newId: fakeIdGen, autoMatch: 0.85, fuzzyLow: 0.5 });
  const ext = { ...F.extraction.askForDetails, company: 'Vendor B', fingerprint: F.fp({ reqId: '', jdKeywords: ['java'] }) };
  const existing = [{ ...F.cluster.newCluster, reqId: '', vendors: [{ org: 'Vendor A', vendorId: 'V1' }], fingerprint: F.fp({ reqId: '', jdKeywords: ['java', 'spring', 'aws'] }) }];
  const res = await clusterer.matchOrCreate(ext, existing);
  expect(claude.judgeSameReq).toHaveBeenCalled();
  expect(res.isNew).toBe(false);
});

test('uncertain match where Claude says NO stays separate (new cluster)', async () => {
  const claude = { judgeSameReq: jest.fn().mockResolvedValue(false) };
  const clusterer = makeClusterer({ claude, newId: fakeIdGen, autoMatch: 0.85, fuzzyLow: 0.5 });
  const ext = { ...F.extraction.askForDetails, company: 'Vendor B', fingerprint: F.fp({ reqId: '', jdKeywords: ['java'] }) };
  const existing = [{ ...F.cluster.newCluster, reqId: '', vendors: [{ org: 'Vendor A', vendorId: 'V1' }], fingerprint: F.fp({ reqId: '', jdKeywords: ['cobol'] }) }];
  const res = await clusterer.matchOrCreate(ext, existing);
  expect(res.isNew).toBe(true);
});
```

- [ ] **Step 6: Run to verify Clusterer fails**

Run: `npx jest clusterer -v`
Expected: FAIL — `Cannot find module '../src/Clusterer'`

- [ ] **Step 7: Write `src/Clusterer.js`**

```js
// src/Clusterer.js — match an extraction to a cluster or create one; classify cluster type.
// deps: { claude: {judgeSameReq(extraction, cluster)->Promise<bool>}, newId: ()=>string, autoMatch, fuzzyLow }

function makeClusterer(deps) {
  var Fp = (typeof require !== 'undefined') ? require('./Fingerprint') : { buildFingerprint: buildFingerprint, similarity: similarity };
  var C = (typeof require !== 'undefined') ? require('./Contracts') : { CLUSTER_TYPES: CLUSTER_TYPES };
  var autoMatch = deps.autoMatch != null ? deps.autoMatch : 0.85;
  var fuzzyLow = deps.fuzzyLow != null ? deps.fuzzyLow : 0.5;

  function clusterFingerprint(cluster) {
    return cluster.fingerprint || { endClient: norm(cluster.endClient), roleTitle: norm(cluster.role), location: norm(cluster.location), reqId: cluster.reqId || '', jdKeywords: [] };
  }
  function norm(s) { return String(s || '').trim().toLowerCase(); }

  function classifyType(cluster, org) {
    var orgs = (cluster.vendors || []).map(function (v) { return norm(v.org); });
    if (orgs.length === 0) return C.CLUSTER_TYPES.NEW;
    var sameOrg = orgs.indexOf(norm(org)) !== -1;
    return sameOrg ? C.CLUSTER_TYPES.SAME_ORG : C.CLUSTER_TYPES.VENDOR_COMPETITION;
  }

  function newCluster(extraction) {
    var fp = Fp.buildFingerprint(extraction);
    return {
      clusterId: deps.newId(), type: C.CLUSTER_TYPES.NEW,
      endClient: extraction.endClient || '', role: extraction.role || '', location: extraction.location || '',
      reqId: fp.reqId, fingerprint: fp, leaderVendorId: null, pendingGate: null, decision: '', vendors: [],
    };
  }

  return {
    matchOrCreate: function (extraction, existingClusters) {
      var fp = Fp.buildFingerprint(extraction);
      var scored = (existingClusters || []).map(function (c) {
        return { cluster: c, score: Fp.similarity(fp, clusterFingerprint(c)) };
      }).sort(function (a, b) { return b.score - a.score; });

      var best = scored[0];
      if (!best || best.score < fuzzyLow) {
        return Promise.resolve({ cluster: newCluster(extraction), isNew: true, score: best ? best.score : 0 });
      }
      var decide = best.score >= autoMatch ? Promise.resolve(true) : deps.claude.judgeSameReq(extraction, best.cluster);
      return decide.then(function (sameReq) {
        if (!sameReq) return { cluster: newCluster(extraction), isNew: true, score: best.score };
        var joined = Object.assign({}, best.cluster);
        joined.type = classifyType(joined, extraction.company);
        return { cluster: joined, isNew: false, score: best.score };
      });
    },
  };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { makeClusterer };
}
```

- [ ] **Step 8: Run to verify Clusterer passes**

Run: `npx jest clusterer -v`
Expected: PASS (5 tests)

- [ ] **Step 9: Commit**

```bash
git add src/Fingerprint.js src/Clusterer.js test/fingerprint.test.js test/clusterer.test.js
git commit -m "feat: add Fingerprint similarity and Clusterer (vendor-competition vs same-org)"
```

---

## Task 6: Negotiator (pure)

**Files:**
- Create: `src/Negotiator.js`
- Test: `test/negotiator.test.js`

- [ ] **Step 1: Write the failing test**

```js
// test/negotiator.test.js
const { makeNegotiator } = require('../src/Negotiator');
const F = require('./fixtures');

const neg = makeNegotiator();

test('counters toward target when offer is below target but above floor', () => {
  const r = neg.counter({ offered: 75, vendor: { rounds: 0 }, rate: F.config.rate });
  expect(r.withinBand).toBe(true);
  expect(r.counterRate).toBeGreaterThanOrEqual(75);
  expect(r.counterRate).toBeLessThanOrEqual(F.config.rate.ceiling);
});

test('accepts (no further counter) when offer meets or beats target', () => {
  const r = neg.counter({ offered: 90, vendor: { rounds: 1 }, rate: F.config.rate });
  expect(r.withinBand).toBe(true);
  expect(r.atOrAboveTarget).toBe(true);
  expect(r.counterRate).toBe(90);
});

test('flags hold when offer is below floor', () => {
  const r = neg.counter({ offered: 60, vendor: { rounds: 0 }, rate: F.config.rate });
  expect(r.withinBand).toBe(false);
  expect(r.reason).toMatch(/floor/i);
});

test('flags hold when max auto rounds exceeded', () => {
  const r = neg.counter({ offered: 80, vendor: { rounds: 3 }, rate: F.config.rate });
  expect(r.withinBand).toBe(false);
  expect(r.reason).toMatch(/round/i);
});

test('counter never exceeds ceiling', () => {
  const r = neg.counter({ offered: 93, vendor: { rounds: 0 }, rate: F.config.rate });
  expect(r.counterRate).toBeLessThanOrEqual(F.config.rate.ceiling);
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx jest negotiator -v`
Expected: FAIL — `Cannot find module '../src/Negotiator'`

- [ ] **Step 3: Write `src/Negotiator.js`**

```js
// src/Negotiator.js — pure: produce a counter rate or signal a hold. No IO.

function makeNegotiator() {
  return {
    // { offered:number|null, vendor:{rounds:number}, rate:{floor,target,ceiling,maxAutoRounds} }
    counter: function (input) {
      var offered = input.offered;
      var rounds = (input.vendor && input.vendor.rounds) || 0;
      var rate = input.rate;

      if (offered == null) {
        // Opening move: ask for their max; propose target as anchor.
        return { withinBand: true, atOrAboveTarget: false, counterRate: rate.target, reason: 'opening: anchor at target' };
      }
      if (offered < rate.floor) {
        return { withinBand: false, atOrAboveTarget: false, counterRate: null, reason: 'offer ' + offered + ' below rateFloor ' + rate.floor };
      }
      if (rounds >= rate.maxAutoRounds) {
        return { withinBand: false, atOrAboveTarget: offered >= rate.target, counterRate: null, reason: 'maxAutoRounds (' + rate.maxAutoRounds + ') reached' };
      }
      if (offered >= rate.target) {
        // Good enough to auto-counter? No — meeting target is a strong outcome; surface for acceptance gate downstream.
        return { withinBand: true, atOrAboveTarget: true, counterRate: offered, reason: 'offer meets/exceeds target' };
      }
      // Below target, above floor: counter halfway toward ceiling, capped at ceiling, never below current offer.
      var proposed = Math.min(rate.ceiling, Math.max(offered, Math.round((offered + rate.ceiling) / 2)));
      return { withinBand: true, atOrAboveTarget: false, counterRate: proposed, reason: 'counter toward ceiling' };
    },
  };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { makeNegotiator };
}
```

- [ ] **Step 4: Run to verify it passes**

Run: `npx jest negotiator -v`
Expected: PASS (5 tests)

- [ ] **Step 5: Commit**

```bash
git add src/Negotiator.js test/negotiator.test.js
git commit -m "feat: add Negotiator (counter within band/floor/rounds)"
```

---

## Task 7: RulesEngine (pure) — the decision authority

**Files:**
- Create: `src/RulesEngine.js`
- Test: `test/rulesEngine.test.js`

- [ ] **Step 1: Write the failing test**

```js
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
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx jest rulesEngine -v`
Expected: FAIL — `Cannot find module '../src/RulesEngine'`

- [ ] **Step 3: Write `src/RulesEngine.js`**

```js
// src/RulesEngine.js — pure decision authority. AI advises (extraction); rules decide.
// decide(ctx) -> Decision. ctx = { extraction, cluster, vendor, config, matrixFullyCovered?, schedulingInWindow? }

function makeRulesEngine(deps) {
  var C = (typeof require !== 'undefined') ? require('./Contracts') : { TYPES: TYPES, ACTIONS: ACTIONS, GATE_TYPES: GATE_TYPES, CLUSTER_TYPES: CLUSTER_TYPES, AUTO_SEND_TYPES: AUTO_SEND_TYPES };
  var negotiator = deps.negotiator;

  function hold(reason) { return { action: C.ACTIONS.HOLD, reason: reason, labelKey: 'review' }; }
  function send(reason) { return { action: C.ACTIONS.SEND, reason: reason, labelKey: 'sent' }; }
  function gate(gateType, reason) { return { action: C.ACTIONS.GATE, gateType: gateType, reason: reason, labelKey: 'gate' }; }
  function counter(rate, reason) { return { action: C.ACTIONS.COUNTER, counterRate: rate, reason: reason, labelKey: 'sent' }; }

  return {
    decide: function (ctx) {
      var e = ctx.extraction, cfg = ctx.config, t = e.type;

      // --- Hard guards first (these override type defaults) ---
      if (e.confidence < cfg.confidenceThreshold) return hold('confidence ' + e.confidence + ' < threshold ' + cfg.confidenceThreshold);
      if (e.requestsId) return hold('requests ID — ID only on a held draft, never auto-sent');

      // --- Same-org duplicate: do not auto-engage; ask user to pick contact ---
      if (ctx.cluster && ctx.cluster.type === C.CLUSTER_TYPES.SAME_ORG) {
        return gate(C.GATE_TYPES.CONTACT_CHOICE, 'same-org duplicate recruiters — user picks primary contact');
      }

      // --- Structural human gates ---
      if (t === C.TYPES.CLIENT_SUBMISSION) return gate(C.GATE_TYPES.SUBMISSION, 'client submission requires human gate (blacklist prevention)');
      if (t === C.TYPES.FINAL_RATE_ACCEPTANCE) return gate(C.GATE_TYPES.RATE_ACCEPTANCE, 'final rate acceptance requires human gate');

      // --- Always-hold types ---
      if (t === C.TYPES.ID_REQUEST) return hold('id-request: hold with ID pre-attached');
      if (t === C.TYPES.OFFER) return hold('offer: hold for review');
      if (t === C.TYPES.RTR_REQUEST) return hold('right-to-represent: hold for review');
      if (t === C.TYPES.OTHER) return hold('unclear/other: hold for review');

      // --- Salary negotiation ---
      if (t === C.TYPES.SALARY_NEGOTIATION) {
        var offered = e.payRate ? e.payRate.amount : null;
        var r = negotiator.counter({ offered: offered, vendor: ctx.vendor || { rounds: 0 }, rate: cfg.rate });
        if (!r.withinBand) return hold(r.reason);
        if (r.atOrAboveTarget) return gate(C.GATE_TYPES.RATE_ACCEPTANCE, 'offer at/above target: ' + r.reason);
        return counter(r.counterRate, r.reason);
      }

      // --- Interview scheduling: only inside preferred windows ---
      if (t === C.TYPES.INTERVIEW_SCHEDULING) {
        return ctx.schedulingInWindow ? send('scheduling within preferred window') : hold('scheduling outside preferred window');
      }

      // --- Skill matrix: auto-send only if fully covered by Answer Library ---
      if (t === C.TYPES.SKILL_MATRIX) {
        return ctx.matrixFullyCovered ? send('matrix fully covered by Answer Library') : hold('matrix has unresolved rows');
      }

      // --- Unconditional auto-send set ---
      if (C.AUTO_SEND_TYPES.has(t)) return send('auto-send type: ' + t);

      return hold('no rule matched for type ' + t);
    },
  };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { makeRulesEngine };
}
```

- [ ] **Step 4: Run to verify it passes**

Run: `npx jest rulesEngine -v`
Expected: PASS (13 tests)

- [ ] **Step 5: Commit**

```bash
git add src/RulesEngine.js test/rulesEngine.test.js
git commit -m "feat: add RulesEngine decision authority (send|counter|hold|gate)"
```

---

## Task 8: MatrixFiller

**Files:**
- Create: `src/MatrixFiller.js`
- Test: `test/matrixFiller.test.js`

- [ ] **Step 1: Write the failing test**

```js
// test/matrixFiller.test.js
const { makeMatrixFiller } = require('../src/MatrixFiller');
const F = require('./fixtures');

const profileRows = [{ section: 'skill', key: 'spring', value: '7 years' }];

test('fills rows from Answer Library first, then profile, marking unresolved', () => {
  const filler = makeMatrixFiller();
  const rows = [{ skill: 'Java' }, { skill: 'Spring' }, { skill: 'Kubernetes' }];
  const res = filler.fill({ rows, answerLibrary: F.answerLibrary, profile: profileRows });
  const bySkill = Object.fromEntries(res.filled.map((r) => [r.skill.toLowerCase(), r]));
  expect(bySkill.java.value).toBe('8 years, expert');
  expect(bySkill.java.source).toBe('answer-library');
  expect(bySkill.spring.source).toBe('profile');
  expect(bySkill.kubernetes.resolved).toBe(false);
});

test('fuzzy-matches skill names (aws cloud -> aws)', () => {
  const filler = makeMatrixFiller();
  const res = filler.fill({ rows: [{ skill: 'AWS Cloud' }], answerLibrary: F.answerLibrary, profile: [] });
  expect(res.filled[0].resolved).toBe(true);
  expect(res.filled[0].source).toBe('answer-library');
});

test('fullyCovered is true only when every row resolved from answer library', () => {
  const filler = makeMatrixFiller();
  const all = filler.fill({ rows: [{ skill: 'Java' }, { skill: 'AWS' }], answerLibrary: F.answerLibrary, profile: [] });
  expect(all.fullyCovered).toBe(true);
  const partial = filler.fill({ rows: [{ skill: 'Java' }, { skill: 'Spring' }], answerLibrary: F.answerLibrary, profile: profileRows });
  expect(partial.fullyCovered).toBe(false); // spring came from profile, not answer library
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx jest matrixFiller -v`
Expected: FAIL — `Cannot find module '../src/MatrixFiller'`

- [ ] **Step 3: Write `src/MatrixFiller.js`**

```js
// src/MatrixFiller.js — fill inline-matrix rows: AnswerLibrary -> Profile -> unresolved.

function makeMatrixFiller() {
  function norm(s) { return String(s || '').trim().toLowerCase(); }
  function tokens(s) { return norm(s).split(/[^a-z0-9]+/).filter(Boolean); }

  function fuzzyFind(skill, library, keyName, valName) {
    var st = tokens(skill);
    var best = null, bestScore = 0;
    library.forEach(function (entry) {
      var et = tokens(entry[keyName]);
      var inter = st.filter(function (x) { return et.indexOf(x) !== -1; }).length;
      var score = inter / Math.max(1, Math.min(st.length, et.length));
      if (score > bestScore) { bestScore = score; best = entry; }
    });
    return bestScore >= 0.5 ? { entry: best, score: bestScore } : null;
  }

  return {
    // { rows:[{skill}], answerLibrary:[{skill,preferred_phrasing}], profile:[{section,key,value}] }
    fill: function (input) {
      var filled = input.rows.map(function (row) {
        var fromLib = fuzzyFind(row.skill, input.answerLibrary || [], 'skill', 'preferred_phrasing');
        if (fromLib) return { skill: row.skill, value: fromLib.entry.preferred_phrasing || fromLib.entry.values, source: 'answer-library', resolved: true };
        var profileSkills = (input.profile || []).filter(function (p) { return p.section === 'skill'; });
        var fromProfile = fuzzyFind(row.skill, profileSkills, 'key', 'value');
        if (fromProfile) return { skill: row.skill, value: fromProfile.entry.value, source: 'profile', resolved: true };
        return { skill: row.skill, value: '', source: 'unresolved', resolved: false };
      });
      var unresolved = filled.filter(function (r) { return !r.resolved; });
      var fullyCovered = filled.length > 0 && filled.every(function (r) { return r.source === 'answer-library'; });
      return { filled: filled, unresolved: unresolved, fullyCovered: fullyCovered };
    },
  };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { makeMatrixFiller };
}
```

- [ ] **Step 4: Run to verify it passes**

Run: `npx jest matrixFiller -v`
Expected: PASS (3 tests)

- [ ] **Step 5: Commit**

```bash
git add src/MatrixFiller.js test/matrixFiller.test.js
git commit -m "feat: add MatrixFiller (answer-library -> profile -> unresolved)"
```

---

## Task 9: ReplyBuilder

**Files:**
- Create: `src/ReplyBuilder.js`
- Test: `test/replyBuilder.test.js`

- [ ] **Step 1: Write the failing test**

```js
// test/replyBuilder.test.js
const { makeReplyBuilder } = require('../src/ReplyBuilder');
const C = require('../src/Contracts');
const F = require('./fixtures');

const rb = makeReplyBuilder();

test('email-not-call reply includes phone-boundary wording', () => {
  const r = rb.build({ decision: { action: C.ACTIONS.SEND }, extraction: F.extraction.notCall, config: F.config });
  expect(r.body).toContain(F.config.phoneBoundaryWording);
  expect(r.attachments).toEqual([]);
});

test('ask-for-details reply attaches the resume', () => {
  const r = rb.build({ decision: { action: C.ACTIONS.SEND }, extraction: F.extraction.askForDetails, config: F.config });
  expect(r.attachments).toContain('resume');
});

test('counter reply states the counter rate', () => {
  const r = rb.build({ decision: { action: C.ACTIONS.COUNTER, counterRate: 88 }, extraction: F.extraction.negotiation, config: F.config });
  expect(r.body).toMatch(/88/);
});

test('id-request held draft attaches resume AND id', () => {
  const r = rb.build({ decision: { action: C.ACTIONS.HOLD }, extraction: F.extraction.idRequest, config: F.config });
  expect(r.attachments).toEqual(expect.arrayContaining(['resume', 'id']));
});

test('matrix reply renders an inline table from filled rows', () => {
  const filled = [{ skill: 'Java', value: '8 years, expert' }, { skill: 'AWS', value: '5 years' }];
  const r = rb.build({ decision: { action: C.ACTIONS.SEND }, extraction: F.extraction.matrix, config: F.config, matrix: { filled } });
  expect(r.body).toContain('Java');
  expect(r.body).toContain('8 years, expert');
});

test('stall reply keeps the vendor warm without declining', () => {
  const r = rb.buildStall({ config: F.config });
  expect(r.body).toMatch(/in touch|hold|warm|circle back/i);
  expect(r.body).not.toMatch(/decline|no longer|not interested/i);
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx jest replyBuilder -v`
Expected: FAIL — `Cannot find module '../src/ReplyBuilder'`

- [ ] **Step 3: Write `src/ReplyBuilder.js`**

```js
// src/ReplyBuilder.js — compose reply body + attachment keys + optional inline matrix table.
// Returns { body:string, attachments:string[] } where attachments are keys ('resume'|'id').

function makeReplyBuilder() {
  var C = (typeof require !== 'undefined') ? require('./Contracts') : { TYPES: TYPES, ACTIONS: ACTIONS };

  function sign(cfg) { return '\n\nBest,\n' + cfg.name + '\n' + cfg.bioLine; }

  function matrixTable(filled) {
    var lines = ['Skill | Response', '----- | --------'];
    filled.forEach(function (r) { lines.push(r.skill + ' | ' + (r.value || '(to confirm)')); });
    return lines.join('\n');
  }

  return {
    build: function (input) {
      var e = input.extraction, cfg = input.config, d = input.decision;
      var t = e.type, body = '', attachments = [];

      if (t === C.TYPES.EMAIL_NOT_CALL || e.wantsCall) {
        body = 'Thanks for reaching out about the ' + (e.role || 'role') + '. ' + cfg.phoneBoundaryWording;
      } else if (t === C.TYPES.ASK_FOR_DETAILS) {
        body = "Happy to share more — I've attached my resume. Could you confirm the end client, rate, contract length, and whether it's fully remote?";
        attachments.push('resume');
      } else if (t === C.TYPES.POLITE_DECLINE) {
        body = "Thanks for thinking of me. This one isn't the right fit right now, but please keep me in mind for future roles that match my stack.";
      } else if (t === C.TYPES.SALARY_NEGOTIATION && d.action === C.ACTIONS.COUNTER) {
        body = 'Thanks for the details. Given the scope, my rate for this would be $' + d.counterRate + '/' + cfg.rate.unit + '. Happy to move quickly if that works on your end.';
      } else if (t === C.TYPES.SKILL_MATRIX) {
        body = "Here are my responses to the skills matrix:\n\n" + matrixTable((input.matrix && input.matrix.filled) || []);
      } else if (t === C.TYPES.ID_REQUEST) {
        body = "As requested, attaching my ID and resume for verification.";
        attachments.push('resume', 'id');
      } else if (t === C.TYPES.INTERVIEW_SCHEDULING) {
        body = 'That works — I can do one of my standard windows. Please send a calendar invite and I will confirm.';
      } else {
        body = 'Thanks for the note — I will review and follow up shortly.';
      }

      // Resume attaches on explicit request even outside ask-for-details.
      if (e.type !== C.TYPES.ASK_FOR_DETAILS && /resume|cv/i.test(e.role || '') && attachments.indexOf('resume') === -1) {
        attachments.push('resume');
      }

      return { body: body + sign(cfg), attachments: attachments };
    },

    buildStall: function (input) {
      var cfg = input.config;
      return { body: "Thanks — I'm still very interested and weighing a couple of timing details. Let's stay in touch and I'll circle back shortly." + sign(cfg), attachments: [] };
    },
  };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { makeReplyBuilder };
}
```

- [ ] **Step 4: Run to verify it passes**

Run: `npx jest replyBuilder -v`
Expected: PASS (6 tests)

- [ ] **Step 5: Commit**

```bash
git add src/ReplyBuilder.js test/replyBuilder.test.js
git commit -m "feat: add ReplyBuilder (templated replies + attachments + inline matrix)"
```

---

## Task 10: PriorityScorer

**Files:**
- Create: `src/PriorityScorer.js`
- Test: `test/priorityScorer.test.js`

- [ ] **Step 1: Write the failing test**

```js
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
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx jest priorityScorer -v`
Expected: FAIL — `Cannot find module '../src/PriorityScorer'`

- [ ] **Step 3: Write `src/PriorityScorer.js`**

```js
// src/PriorityScorer.js — weighted, normalized priority score + stage helpers.

function makePriorityScorer() {
  var C = (typeof require !== 'undefined') ? require('./Contracts') : { STAGES: STAGES };
  var ORDER = [C.STAGES.NEW, C.STAGES.DETAILS, C.STAGES.SCREENING, C.STAGES.NEGOTIATION, C.STAGES.INTERVIEW, C.STAGES.GATE_PENDING, C.STAGES.SUBMITTED, C.STAGES.CLOSED];

  function stageCloseness(stage) {
    var i = ORDER.indexOf(stage);
    if (i < 0) return 0;
    // CLOSED is terminal -> 0 priority contribution; others scale up to SUBMITTED.
    if (stage === C.STAGES.CLOSED) return 0;
    return i / (ORDER.length - 2); // SUBMITTED maps to 1
  }

  function normRate(rate, cfg) {
    if (rate == null) return 0;
    var lo = cfg.rate.floor, hi = cfg.rate.ceiling;
    return Math.max(0, Math.min(1, (rate - lo) / Math.max(1, hi - lo)));
  }

  return {
    stageCloseness: stageCloseness,
    score: function (row, cfg) {
      var w = cfg.priorityWeights;
      var s = w.rate * normRate(row.rate, cfg) + w.closeness * stageCloseness(row.stage) + w.fit * Math.max(0, Math.min(1, row.fitScore || 0));
      return Math.max(0, Math.min(1, s));
    },
    rankRows: function (rows) {
      return rows.slice().sort(function (a, b) { return (b.priorityScore || 0) - (a.priorityScore || 0); });
    },
  };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { makePriorityScorer };
}
```

- [ ] **Step 4: Run to verify it passes**

Run: `npx jest priorityScorer -v`
Expected: PASS (4 tests)

- [ ] **Step 5: Commit**

```bash
git add src/PriorityScorer.js test/priorityScorer.test.js
git commit -m "feat: add PriorityScorer (weighted normalized priority + stage order)"
```

---

## Task 11: ClaudeClient (UrlFetchApp wrapper + prompt builders)

**Files:**
- Create: `src/ClaudeClient.js`
- Test: `test/claudeClient.test.js`

- [ ] **Step 1: Write the failing test**

```js
// test/claudeClient.test.js
const { makeClaudeClient } = require('../src/ClaudeClient');
const { makeUrlFetchMock } = require('./gasMocks');
const F = require('./fixtures');

function apiResponse(obj) {
  return { code: 200, body: JSON.stringify({ content: [{ type: 'text', text: JSON.stringify(obj) }] }) };
}

test('classify posts to the messages endpoint with the api key and parses JSON content', async () => {
  const extraction = { type: 'ask-for-details', confidence: 0.9 };
  const fetch = makeUrlFetchMock([apiResponse(extraction)]);
  const client = makeClaudeClient({ urlFetch: fetch, apiKey: 'sk-test', config: F.config });
  const res = await client.classify(F.message.recruiter, F.config);
  expect(res.type).toBe('ask-for-details');
  const call = fetch._calls[0];
  expect(call.url).toMatch(/anthropic\.com\/v1\/messages/);
  expect(call.opts.headers['x-api-key']).toBe('sk-test');
  expect(call.opts.headers['anthropic-version']).toBeTruthy();
});

test('isRecruiter returns boolean from a yes/no judgment', async () => {
  const fetch = makeUrlFetchMock([apiResponse({ recruiter: true })]);
  const client = makeClaudeClient({ urlFetch: fetch, apiKey: 'sk-test', config: F.config });
  expect(await client.isRecruiter(F.message.recruiter)).toBe(true);
});

test('judgeSameReq returns boolean', async () => {
  const fetch = makeUrlFetchMock([apiResponse({ same_req: false })]);
  const client = makeClaudeClient({ urlFetch: fetch, apiKey: 'sk-test', config: F.config });
  expect(await client.judgeSameReq(F.extraction.askForDetails, F.cluster.newCluster)).toBe(false);
});

test('throws on non-200 so caller can retry/hold', async () => {
  const fetch = makeUrlFetchMock([{ code: 529, body: 'overloaded' }]);
  const client = makeClaudeClient({ urlFetch: fetch, apiKey: 'sk-test', config: F.config });
  await expect(client.isRecruiter(F.message.recruiter)).rejects.toThrow(/529/);
});

test('throws on malformed JSON content', async () => {
  const fetch = makeUrlFetchMock([{ code: 200, body: JSON.stringify({ content: [{ type: 'text', text: 'not json' }] }) }]);
  const client = makeClaudeClient({ urlFetch: fetch, apiKey: 'sk-test', config: F.config });
  await expect(client.classify(F.message.recruiter, F.config)).rejects.toThrow();
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx jest claudeClient -v`
Expected: FAIL — `Cannot find module '../src/ClaudeClient'`

- [ ] **Step 3: Write `src/ClaudeClient.js`**

```js
// src/ClaudeClient.js — thin Claude API wrapper. deps: { urlFetch, apiKey, config }
// urlFetch(url, opts) mirrors UrlFetchApp.fetch; returns {getResponseCode, getContentText}.

function makeClaudeClient(deps) {
  var ENDPOINT = 'https://api.anthropic.com/v1/messages';
  var VERSION = '2023-06-01';
  var cfg = deps.config;

  function call(model, system, user) {
    var payload = { model: model, max_tokens: cfg.anthropic.maxTokens, system: system, messages: [{ role: 'user', content: user }] };
    var res = deps.urlFetch(ENDPOINT, {
      method: 'post', contentType: 'application/json', muteHttpExceptions: true,
      headers: { 'x-api-key': deps.apiKey, 'anthropic-version': VERSION },
      payload: JSON.stringify(payload),
    });
    var code = res.getResponseCode();
    if (code !== 200) throw new Error('Claude API HTTP ' + code + ': ' + res.getContentText());
    var data = JSON.parse(res.getContentText());
    var text = (data.content && data.content[0] && data.content[0].text) || '';
    return parseJsonStrict(text);
  }

  function parseJsonStrict(text) {
    var t = String(text).trim().replace(/^```json\s*/i, '').replace(/```$/,'').trim();
    return JSON.parse(t); // throws on malformed -> caller holds for review
  }

  // Defer call() into the promise chain so synchronous throws (HTTP errors,
  // malformed JSON) surface as rejected promises the caller can .catch().
  function callP(model, system, user) {
    return Promise.resolve().then(function () { return call(model, system, user); });
  }

  function emailBlock(m) {
    return 'FROM: ' + m.from + '\nSUBJECT: ' + m.subject + '\nBODY:\n' + (m.body || '').slice(0, 6000);
  }

  return {
    isRecruiter: function (message) {
      var sys = 'You judge whether an email is from a recruiter/staffing vendor about a job opportunity. Reply ONLY with JSON {"recruiter": true|false}.';
      return callP(cfg.anthropic.classifyModel, sys, emailBlock(message)).then(function (j) { return !!j.recruiter; });
    },

    classify: function (message) {
      var sys = [
        'You extract structured data from a recruiter email. Reply ONLY with JSON matching this shape:',
        '{"type": one of [email-not-call, ask-for-details, polite-decline, interview-scheduling, skill-matrix, salary-negotiation, final-rate-acceptance, client-submission, id-request, offer, rtr-request, other],',
        '"company": str, "endClient": str, "role": str, "location": str,',
        '"payRate": {"amount": num, "currency": str, "unit": str} | null, "contract": "contract"|"fte"|null,',
        '"wantsCall": bool, "mentionsSalary": bool, "requestsId": bool, "hasInlineMatrix": bool, "handoffSignal": bool,',
        '"fingerprint": {"endClient": str, "roleTitle": str, "location": str, "reqId": str, "jdKeywords": [str]},',
        '"fitScore": 0..1, "confidence": 0..1}',
      ].join('\n');
      return callP(cfg.anthropic.classifyModel, sys, emailBlock(message));
    },

    judgeSameReq: function (extraction, cluster) {
      var sys = 'You judge whether a new opportunity is the SAME requisition as an existing one. Reply ONLY with JSON {"same_req": true|false}.';
      var user = 'NEW:\n' + JSON.stringify(extraction.fingerprint) + '\n\nEXISTING:\n' + JSON.stringify({ endClient: cluster.endClient, role: cluster.role, location: cluster.location, reqId: cluster.reqId });
      return callP(cfg.anthropic.judgeModel, sys, user).then(function (j) { return !!j.same_req; });
    },

    extractMatrixRows: function (message) {
      var sys = 'Extract the skills-matrix rows from this email as JSON {"rows": [{"skill": str}]}. If no inline table, return {"rows": []}.';
      return callP(cfg.anthropic.classifyModel, sys, emailBlock(message)).then(function (j) { return j.rows || []; });
    },

    extractAnswers: function (threadText) {
      var sys = 'From this sent skills-matrix reply, extract finalized skill answers as JSON {"answers":[{"skill":str,"value":str,"proficiency":str}]}.';
      return callP(cfg.anthropic.judgeModel, sys, String(threadText).slice(0, 8000)).then(function (j) { return j.answers || []; });
    },

    parseResume: function (resumeText) {
      var sys = 'Extract a structured profile from this resume as JSON {"skills":[{"key":str,"value":str}], "summary":str}.';
      return callP(cfg.anthropic.judgeModel, sys, String(resumeText).slice(0, 12000));
    },
  };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { makeClaudeClient };
}
```

- [ ] **Step 4: Run to verify it passes**

Run: `npx jest claudeClient -v`
Expected: PASS (5 tests)

- [ ] **Step 5: Commit**

```bash
git add src/ClaudeClient.js test/claudeClient.test.js
git commit -m "feat: add ClaudeClient (messages API wrapper + prompt builders)"
```

---

## Task 12: SheetStore (generic tab IO + bootstrap)

**Files:**
- Create: `src/SheetStore.js`
- Test: `test/sheetStore.test.js`

- [ ] **Step 1: Write the failing test**

```js
// test/sheetStore.test.js
const { makeSheetStore } = require('../src/SheetStore');
const { makeSpreadsheetMock } = require('./gasMocks');
const C = require('../src/Contracts');

function freshStore() {
  const ss = makeSpreadsheetMock({});
  return { store: makeSheetStore({ spreadsheet: ss }), ss };
}

test('bootstrap creates every schema tab with header row', () => {
  const { store, ss } = freshStore();
  store.bootstrap();
  Object.keys(C.SCHEMAS).forEach((tab) => {
    expect(ss.getSheetByName(tab)).not.toBeNull();
    expect(ss.getSheetByName(tab).getDataRange().getValues()[0]).toEqual(C.SCHEMAS[tab]);
  });
});

test('append + readTable round-trips objects keyed by header', () => {
  const { store } = freshStore();
  store.bootstrap();
  store.append('Vendors', { vendorId: 'V1', clusterId: 'C1', org: 'A', currentRate: 85, rounds: 1 });
  const rows = store.readTable('Vendors');
  expect(rows[0].vendorId).toBe('V1');
  expect(rows[0].currentRate).toBe(85);
});

test('upsert updates an existing row by key, inserts when missing', () => {
  const { store } = freshStore();
  store.bootstrap();
  store.upsert('Vendors', 'vendorId', { vendorId: 'V1', org: 'A', currentRate: 80 });
  store.upsert('Vendors', 'vendorId', { vendorId: 'V1', org: 'A', currentRate: 90 });
  store.upsert('Vendors', 'vendorId', { vendorId: 'V2', org: 'B', currentRate: 70 });
  const rows = store.readTable('Vendors');
  expect(rows).toHaveLength(2);
  expect(rows.find((r) => r.vendorId === 'V1').currentRate).toBe(90);
});

test('log appends a row to Log', () => {
  const { store } = freshStore();
  store.bootstrap();
  store.log({ messageId: 'm1', component: 'Mailer', action: 'send', detail: 'ok', status: 'ok' });
  expect(store.readTable('Log')).toHaveLength(1);
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx jest sheetStore -v`
Expected: FAIL — `Cannot find module '../src/SheetStore'`

- [ ] **Step 3: Write `src/SheetStore.js`**

```js
// src/SheetStore.js — generic header-keyed tab IO over a spreadsheet. deps: { spreadsheet, now? }

function makeSheetStore(deps) {
  var C = (typeof require !== 'undefined') ? require('./Contracts') : { SCHEMAS: SCHEMAS };
  var ss = deps.spreadsheet;
  var now = deps.now || function () { return new Date().toISOString(); };

  function sheet(tab) {
    var s = ss.getSheetByName(tab);
    if (!s) throw new Error('Missing tab: ' + tab + ' (run bootstrap)');
    return s;
  }
  function headers(tab) { return C.SCHEMAS[tab]; }

  function rowToObj(headerArr, row) {
    var o = {};
    headerArr.forEach(function (h, i) { o[h] = row[i]; });
    return o;
  }
  function objToRow(headerArr, obj) {
    return headerArr.map(function (h) { return obj[h] != null ? obj[h] : ''; });
  }

  return {
    bootstrap: function () {
      Object.keys(C.SCHEMAS).forEach(function (tab) {
        var s = ss.getSheetByName(tab) || ss.insertSheet(tab);
        var data = s.getDataRange().getValues();
        if (!data.length || String(data[0][0] || '') === '') {
          s.appendRow(C.SCHEMAS[tab]);
        }
      });
    },

    readTable: function (tab) {
      var data = sheet(tab).getDataRange().getValues();
      var h = headers(tab);
      return data.slice(1).filter(function (r) { return r.join('') !== ''; }).map(function (r) { return rowToObj(h, r); });
    },

    append: function (tab, obj) {
      sheet(tab).appendRow(objToRow(headers(tab), obj));
    },

    upsert: function (tab, keyField, obj) {
      var s = sheet(tab), h = headers(tab);
      var keyIdx = h.indexOf(keyField);
      var data = s.getDataRange().getValues();
      for (var r = 1; r < data.length; r++) {
        if (String(data[r][keyIdx]) === String(obj[keyField])) {
          s.getRange(r + 1, 1, 1, h.length).setValues([objToRow(h, Object.assign(rowToObj(h, data[r]), obj))]);
          return { updated: true, row: r + 1 };
        }
      }
      s.appendRow(objToRow(h, obj));
      return { updated: false };
    },

    setCell: function (tab, keyField, keyValue, field, value) {
      var s = sheet(tab), h = headers(tab);
      var keyIdx = h.indexOf(keyField), colIdx = h.indexOf(field);
      var data = s.getDataRange().getValues();
      for (var r = 1; r < data.length; r++) {
        if (String(data[r][keyIdx]) === String(keyValue)) { s.getRange(r + 1, colIdx + 1).setValue(value); return true; }
      }
      return false;
    },

    log: function (entry) {
      this.append('Log', { timestamp: now(), messageId: entry.messageId || '', threadId: entry.threadId || '', component: entry.component || '', action: entry.action || '', detail: entry.detail || '', status: entry.status || 'ok' });
    },
  };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { makeSheetStore };
}
```

- [ ] **Step 4: Run to verify it passes**

Run: `npx jest sheetStore -v`
Expected: PASS (4 tests)

- [ ] **Step 5: Commit**

```bash
git add src/SheetStore.js test/sheetStore.test.js
git commit -m "feat: add SheetStore (header-keyed tab IO + bootstrap)"
```

---

## Task 13: GmailAdapter

**Files:**
- Create: `src/GmailAdapter.js`
- Test: `test/gmailAdapter.test.js`

- [ ] **Step 1: Write the failing test**

```js
// test/gmailAdapter.test.js
const { makeGmailAdapter } = require('../src/GmailAdapter');
const { makeGmailMock, makeThreadMock, makeMessageMock } = require('./gasMocks');
const F = require('./fixtures');

function setup(threads = []) {
  const gmail = makeGmailMock();
  gmail._threads = threads;
  const adapter = makeGmailAdapter({ gmail, config: F.config });
  return { gmail, adapter };
}

test('ingest searches unread inbox not already processed', () => {
  const { gmail, adapter } = setup();
  adapter.ingest();
  // search is invoked via gmail.search; we assert query string built once
  expect(adapter._lastQuery()).toMatch(/is:unread/);
  expect(adapter._lastQuery()).toMatch(/-label:.*Processed/i);
});

test('normalizeMessage flattens a GAS message', () => {
  const { adapter } = setup();
  const thread = makeThreadMock({ id: 't9' });
  const msg = makeMessageMock({ id: 'm9', thread, from: 'Jane <jane@a.com>', subject: 'Role', body: 'hi' });
  const n = adapter.normalizeMessage(msg);
  expect(n.messageId).toBe('m9');
  expect(n.threadId).toBe('t9');
  expect(n.fromEmail).toBe('jane@a.com');
});

test('applyLabel creates the label if missing and adds it to the thread', () => {
  const { gmail, adapter } = setup();
  const thread = makeThreadMock({ id: 't1' });
  adapter.applyLabel(thread, 'processed');
  expect(thread._appliedLabels()).toContain('AI/Processed');
});

test('reply sends when dryRun false, drafts when dryRun true', () => {
  const dryAdapter = makeGmailAdapter({ gmail: makeGmailMock(), config: { ...F.config, dryRun: true } });
  const thread = makeThreadMock({ id: 't1' });
  const r = dryAdapter.reply(thread, 'body', [], { dryRun: true });
  expect(r.sent).toBe(false);
  expect(r.drafted).toBe(true);
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx jest gmailAdapter -v`
Expected: FAIL — `Cannot find module '../src/GmailAdapter'`

- [ ] **Step 3: Write `src/GmailAdapter.js`**

```js
// src/GmailAdapter.js — Gmail IO. deps: { gmail (GmailApp), config }

function makeGmailAdapter(deps) {
  var gmail = deps.gmail, cfg = deps.config;
  var lastQuery = '';

  function labelByKey(key) {
    var name = cfg.labels[key];
    return gmail.getUserLabelByName(name) || gmail.createLabel(name);
  }
  function emailOf(from) {
    var m = /<([^>]+)>/.exec(from);
    return (m ? m[1] : from).trim().toLowerCase();
  }

  return {
    _lastQuery: function () { return lastQuery; },

    ingest: function () {
      lastQuery = 'is:unread in:inbox -label:"' + cfg.labels.processed + '"';
      return gmail.search(lastQuery);
    },

    normalizeMessage: function (msg) {
      var thread = msg.getThread();
      var from = msg.getFrom();
      return {
        messageId: msg.getId(), threadId: thread.getId(), from: from, fromEmail: emailOf(from),
        subject: msg.getSubject(), body: msg.getPlainBody(), date: msg.getDate(), _msg: msg, _thread: thread,
      };
    },

    applyLabel: function (thread, key) { thread.addLabel(labelByKey(key)); },
    removeLabel: function (thread, key) { thread.removeLabel(labelByKey(key)); },
    markRead: function (msg) { if (msg.markRead) msg.markRead(); },

    // reply(thread, body, attachments[], {dryRun}) -> {sent, drafted}
    reply: function (thread, body, attachments, opts) {
      var options = attachments && attachments.length ? { attachments: attachments } : {};
      if (opts && opts.dryRun) { thread.createDraftReply(body, options); return { sent: false, drafted: true }; }
      thread.reply(body, options); return { sent: true, drafted: false };
    },

    draftReply: function (thread, body, attachments) {
      var options = attachments && attachments.length ? { attachments: attachments } : {};
      thread.createDraftReply(body, options); return { sent: false, drafted: true };
    },
  };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { makeGmailAdapter };
}
```

- [ ] **Step 4: Run to verify it passes**

Run: `npx jest gmailAdapter -v`
Expected: PASS (4 tests)

- [ ] **Step 5: Commit**

```bash
git add src/GmailAdapter.js test/gmailAdapter.test.js
git commit -m "feat: add GmailAdapter (ingest query, labels, reply/draft, dryRun)"
```

---

## Task 14: DriveAdapter (resume/ID fetch + Profile parse cache)

**Files:**
- Create: `src/DriveAdapter.js`
- Test: `test/driveAdapter.test.js`

- [ ] **Step 1: Write the failing test**

```js
// test/driveAdapter.test.js
const { makeDriveAdapter } = require('../src/DriveAdapter');
const { makeDriveMock } = require('./gasMocks');
const F = require('./fixtures');

function setup() {
  const drive = makeDriveMock({
    RESUME_PDF: { name: 'resume.pdf', mime: 'application/pdf', text: 'Java 8 years; AWS 5 years' },
    ID_PDF: { name: 'id.pdf', mime: 'application/pdf' },
  });
  return drive;
}

test('getResumeBlob returns the resume file blob', () => {
  const drive = setup();
  const adapter = makeDriveAdapter({ drive, config: F.config });
  expect(adapter.getResumeBlob().getName()).toBe('resume.pdf');
});

test('getIdBlob returns the id file blob', () => {
  const drive = setup();
  const adapter = makeDriveAdapter({ drive, config: F.config });
  expect(adapter.getIdBlob().getName()).toBe('id.pdf');
});

test('resolveAttachments maps keys to blobs (resume+id)', () => {
  const drive = setup();
  const adapter = makeDriveAdapter({ drive, config: F.config });
  const blobs = adapter.resolveAttachments(['resume', 'id']);
  expect(blobs).toHaveLength(2);
});

test('missing file throws a clear error so caller can hold', () => {
  const drive = makeDriveMock({});
  const adapter = makeDriveAdapter({ drive, config: F.config });
  expect(() => adapter.getResumeBlob()).toThrow(/resume/i);
});

test('refreshProfile parses resume text via claude into profile rows', async () => {
  const drive = setup();
  const claude = { parseResume: jest.fn().mockResolvedValue({ skills: [{ key: 'java', value: '8 years' }], summary: 'Senior' }) };
  const adapter = makeDriveAdapter({ drive, config: F.config, claude });
  const profile = await adapter.refreshProfile();
  expect(profile.find((p) => p.key === 'java').value).toBe('8 years');
  expect(claude.parseResume).toHaveBeenCalled();
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx jest driveAdapter -v`
Expected: FAIL — `Cannot find module '../src/DriveAdapter'`

- [ ] **Step 3: Write `src/DriveAdapter.js`**

```js
// src/DriveAdapter.js — resume/ID fetch + resume->profile parse. deps: { drive (DriveApp), config, claude? }

function makeDriveAdapter(deps) {
  var drive = deps.drive, cfg = deps.config;

  function fileBlob(id, label) {
    if (!id || /^PUT_/.test(id)) throw new Error('Missing ' + label + ' file id in config');
    try { return drive.getFileById(id).getBlob(); }
    catch (e) { throw new Error('Cannot read ' + label + ' file (' + id + '): ' + e.message); }
  }

  return {
    getResumeBlob: function () { return fileBlob(cfg.drive.resumeFileId, 'resume'); },
    getIdBlob: function () { return fileBlob(cfg.drive.idFileId, 'id'); },

    resolveAttachments: function (keys) {
      var self = this;
      return (keys || []).map(function (k) {
        if (k === 'resume') return self.getResumeBlob();
        if (k === 'id') return self.getIdBlob();
        throw new Error('Unknown attachment key: ' + k);
      });
    },

    refreshProfile: function () {
      if (!deps.claude) throw new Error('claude dependency required to refresh profile');
      var text = drive.getFileById(cfg.drive.resumeFileId).getBlob().getDataAsString();
      return Promise.resolve(deps.claude.parseResume(text)).then(function (parsed) {
        var rows = [{ section: 'summary', key: 'summary', value: parsed.summary || '' }];
        (parsed.skills || []).forEach(function (s) { rows.push({ section: 'skill', key: s.key, value: s.value }); });
        return rows;
      });
    },
  };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { makeDriveAdapter };
}
```

- [ ] **Step 4: Run to verify it passes**

Run: `npx jest driveAdapter -v`
Expected: PASS (5 tests)

- [ ] **Step 5: Commit**

```bash
git add src/DriveAdapter.js test/driveAdapter.test.js
git commit -m "feat: add DriveAdapter (resume/ID blobs + profile parse cache)"
```

---

## Task 15: Classifier

**Files:**
- Create: `src/Classifier.js`
- Test: `test/classifier.test.js`

- [ ] **Step 1: Write the failing test**

```js
// test/classifier.test.js
const { makeClassifier } = require('../src/Classifier');
const F = require('./fixtures');

test('returns {recruiter:false} for non-recruiter mail without classifying', async () => {
  const claude = { isRecruiter: jest.fn().mockResolvedValue(false), classify: jest.fn() };
  const classifier = makeClassifier({ claude });
  const res = await classifier.process(F.message.notRecruiter);
  expect(res.recruiter).toBe(false);
  expect(claude.classify).not.toHaveBeenCalled();
});

test('classifies recruiter mail and normalizes fingerprint', async () => {
  const claude = { isRecruiter: jest.fn().mockResolvedValue(true), classify: jest.fn().mockResolvedValue(F.extraction.askForDetails) };
  const classifier = makeClassifier({ claude });
  const res = await classifier.process(F.message.recruiter);
  expect(res.recruiter).toBe(true);
  expect(res.extraction.type).toBe('ask-for-details');
  expect(res.extraction.fingerprint.endClient).toBe('acme corp'); // normalized lowercase
});

test('low/invalid confidence is preserved for the RulesEngine to hold on', async () => {
  const claude = { isRecruiter: jest.fn().mockResolvedValue(true), classify: jest.fn().mockResolvedValue(F.extraction.lowConfidence) };
  const classifier = makeClassifier({ claude });
  const res = await classifier.process(F.message.recruiter);
  expect(res.extraction.confidence).toBeLessThan(0.8);
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx jest classifier -v`
Expected: FAIL — `Cannot find module '../src/Classifier'`

- [ ] **Step 3: Write `src/Classifier.js`**

```js
// src/Classifier.js — recruiter gate + structured extraction. deps: { claude }

function makeClassifier(deps) {
  var Fp = (typeof require !== 'undefined') ? require('./Fingerprint') : { buildFingerprint: buildFingerprint };

  return {
    process: function (message) {
      return Promise.resolve(deps.claude.isRecruiter(message)).then(function (isRec) {
        if (!isRec) return { recruiter: false };
        return Promise.resolve(deps.claude.classify(message)).then(function (extraction) {
          extraction.fingerprint = Fp.buildFingerprint(extraction);
          return { recruiter: true, extraction: extraction };
        });
      });
    },
  };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { makeClassifier };
}
```

- [ ] **Step 4: Run to verify it passes**

Run: `npx jest classifier -v`
Expected: PASS (3 tests)

- [ ] **Step 5: Commit**

```bash
git add src/Classifier.js test/classifier.test.js
git commit -m "feat: add Classifier (recruiter gate + normalized extraction)"
```

---

## Task 16: Mailer (act on a decision)

**Files:**
- Create: `src/Mailer.js`
- Test: `test/mailer.test.js`

- [ ] **Step 1: Write the failing test**

```js
// test/mailer.test.js
const { makeMailer } = require('../src/Mailer');
const C = require('../src/Contracts');
const F = require('./fixtures');

function setup(dryRun) {
  const calls = [];
  const gmailAdapter = {
    reply: jest.fn((thread, body, atts, opts) => { calls.push({ kind: 'reply', body, atts, opts }); return { sent: !opts.dryRun, drafted: opts.dryRun }; }),
    draftReply: jest.fn((thread, body, atts) => { calls.push({ kind: 'draft', body, atts }); return { sent: false, drafted: true }; }),
    applyLabel: jest.fn(),
  };
  const drive = { resolveAttachments: jest.fn((keys) => keys.map((k) => ({ _blob: k }))) };
  const mailer = makeMailer({ gmailAdapter, drive, config: { ...F.config, dryRun } });
  return { mailer, gmailAdapter, drive, calls };
}

const thread = { getId: () => 't1' };

test('SEND replies and labels sent (live mode)', () => {
  const { mailer, gmailAdapter } = setup(false);
  const r = mailer.act({ thread, decision: { action: C.ACTIONS.SEND, labelKey: 'sent' }, reply: { body: 'hi', attachments: ['resume'] } });
  expect(gmailAdapter.reply).toHaveBeenCalled();
  expect(gmailAdapter.applyLabel).toHaveBeenCalledWith(thread, 'sent');
  expect(r.sent).toBe(true);
});

test('dryRun never sends — always drafts and labels review', () => {
  const { mailer, gmailAdapter } = setup(true);
  const r = mailer.act({ thread, decision: { action: C.ACTIONS.SEND, labelKey: 'sent' }, reply: { body: 'hi', attachments: [] } });
  expect(r.sent).toBe(false);
  expect(r.drafted).toBe(true);
});

test('HOLD drafts and labels review', () => {
  const { mailer, gmailAdapter } = setup(false);
  mailer.act({ thread, decision: { action: C.ACTIONS.HOLD, labelKey: 'review' }, reply: { body: 'draft', attachments: ['resume', 'id'] } });
  expect(gmailAdapter.draftReply).toHaveBeenCalled();
  expect(gmailAdapter.applyLabel).toHaveBeenCalledWith(thread, 'review');
});

test('GATE drafts and labels gate', () => {
  const { mailer, gmailAdapter } = setup(false);
  mailer.act({ thread, decision: { action: C.ACTIONS.GATE, labelKey: 'gate', gateType: C.GATE_TYPES.SUBMISSION }, reply: { body: '', attachments: [] } });
  expect(gmailAdapter.applyLabel).toHaveBeenCalledWith(thread, 'gate');
});

test('stall drafts a holding reply and labels review', () => {
  const { mailer, gmailAdapter } = setup(false);
  mailer.stall({ thread, reply: { body: 'stay in touch', attachments: [] } });
  expect(gmailAdapter.draftReply).toHaveBeenCalled();
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx jest mailer -v`
Expected: FAIL — `Cannot find module '../src/Mailer'`

- [ ] **Step 3: Write `src/Mailer.js`**

```js
// src/Mailer.js — turn a Decision + Reply into Gmail actions. deps: { gmailAdapter, drive, config }

function makeMailer(deps) {
  var C = (typeof require !== 'undefined') ? require('./Contracts') : { ACTIONS: ACTIONS };
  var cfg = deps.config;

  function attachmentsFor(reply) {
    if (!reply.attachments || !reply.attachments.length) return [];
    return deps.drive.resolveAttachments(reply.attachments);
  }

  return {
    // act({ thread, decision, reply }) -> { sent, drafted }
    act: function (input) {
      var d = input.decision, reply = input.reply || { body: '', attachments: [] };
      var atts = attachmentsFor(reply);
      var result;

      var shouldSend = (d.action === C.ACTIONS.SEND || d.action === C.ACTIONS.COUNTER) && !cfg.dryRun;
      if (shouldSend) {
        result = deps.gmailAdapter.reply(input.thread, reply.body, atts, { dryRun: false });
        deps.gmailAdapter.applyLabel(input.thread, d.labelKey);
      } else if (d.action === C.ACTIONS.SEND || d.action === C.ACTIONS.COUNTER) {
        // dryRun: draft instead of send, surface to review
        result = deps.gmailAdapter.draftReply(input.thread, reply.body, atts);
        deps.gmailAdapter.applyLabel(input.thread, 'review');
      } else {
        // HOLD or GATE: always draft, label per decision
        result = deps.gmailAdapter.draftReply(input.thread, reply.body, atts);
        deps.gmailAdapter.applyLabel(input.thread, d.labelKey);
      }
      return result;
    },

    stall: function (input) {
      var atts = attachmentsFor(input.reply || {});
      var r = deps.gmailAdapter.draftReply(input.thread, input.reply.body, atts);
      deps.gmailAdapter.applyLabel(input.thread, 'review');
      return r;
    },
  };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { makeMailer };
}
```

- [ ] **Step 4: Run to verify it passes**

Run: `npx jest mailer -v`
Expected: PASS (5 tests)

- [ ] **Step 5: Commit**

```bash
git add src/Mailer.js test/mailer.test.js
git commit -m "feat: add Mailer (act on decision; dryRun drafts everything)"
```

---

## Task 17: PipelineUpdater

**Files:**
- Create: `src/PipelineUpdater.js`
- Test: `test/pipelineUpdater.test.js`

- [ ] **Step 1: Write the failing test**

```js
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
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx jest pipelineUpdater -v`
Expected: FAIL — `Cannot find module '../src/PipelineUpdater'`

- [ ] **Step 3: Write `src/PipelineUpdater.js`**

```js
// src/PipelineUpdater.js — persist cluster/vendor state + recompute pipeline rows.
// deps: { store, scorer, config, now? }

function makePipelineUpdater(deps) {
  var C = (typeof require !== 'undefined') ? require('./Contracts') : { STAGES: STAGES };
  var store = deps.store, scorer = deps.scorer, cfg = deps.config;
  var now = deps.now || function () { return new Date().toISOString(); };

  function pipelineRowId(clusterId, vendorId) { return clusterId + '::' + vendorId; }

  return {
    update: function (input) {
      var cluster = input.cluster, vendor = input.vendor, e = input.extraction, stage = input.stage;
      var rate = (e.payRate && e.payRate.amount) != null ? e.payRate.amount : vendor.currentRate;

      store.upsert('Opportunities', 'clusterId', {
        clusterId: cluster.clusterId, type: cluster.type, endClient: cluster.endClient, role: cluster.role,
        location: cluster.location, reqId: cluster.reqId, leaderVendorId: cluster.leaderVendorId || '',
        pendingGate: cluster.pendingGate || '', decision: cluster.decision || '', createdAt: cluster.createdAt || now(), updatedAt: now(),
      });

      store.upsert('Vendors', 'vendorId', {
        vendorId: vendor.vendorId, clusterId: cluster.clusterId, org: vendor.org, recruiter: vendor.recruiter,
        recruiterEmail: vendor.recruiterEmail, threadId: vendor.threadId, currentRate: rate != null ? rate : '',
        rounds: vendor.rounds || 0, stallState: vendor.stallState || 'active', stage: stage,
        rtrStatus: vendor.rtrStatus || '', lastActivity: now(),
      });

      // Recompute leader = highest currentRate among active vendors.
      var vendors = store.readTable('Vendors').filter(function (v) { return v.clusterId === cluster.clusterId; });
      var leader = vendors.reduce(function (best, v) {
        var r = Number(v.currentRate) || -1;
        return (!best || r > (Number(best.currentRate) || -1)) ? v : best;
      }, null);
      if (leader) store.setCell('Opportunities', 'clusterId', cluster.clusterId, 'leaderVendorId', leader.vendorId);

      // Upsert one pipeline row per vendor, with fresh priority score.
      var rowKey = pipelineRowId(cluster.clusterId, vendor.vendorId);
      var priority = scorer.score({ rate: Number(rate), stage: stage, fitScore: e.fitScore }, cfg);
      store.upsert('Pipeline', 'clusterId', {
        clusterId: rowKey, endClient: cluster.endClient, role: cluster.role, vendor: vendor.org, recruiter: vendor.recruiter,
        currentRate: rate != null ? rate : '', contract: e.contract || '', stage: stage, rtrStatus: vendor.rtrStatus || '',
        fitScore: e.fitScore, leader: leader && leader.vendorId === vendor.vendorId, lastActivity: now(),
        priorityScore: priority, pendingGate: cluster.pendingGate || '', decision: '', nextAction: input.nextAction || '',
      });
      return { priority: priority, leaderVendorId: leader ? leader.vendorId : null };
    },
  };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { makePipelineUpdater };
}
```

*Note:* `Pipeline` uses `clusterId` as its key column but stores the composite `clusterId::vendorId` so each vendor gets its own row while reusing `SheetStore.upsert`'s single-key contract. This keeps the schema simple; the composite is split for display only.

- [ ] **Step 4: Run to verify it passes**

Run: `npx jest pipelineUpdater -v`
Expected: PASS (3 tests)

- [ ] **Step 5: Commit**

```bash
git add src/PipelineUpdater.js test/pipelineUpdater.test.js
git commit -m "feat: add PipelineUpdater (persist state + leader + priority rows)"
```

---

## Task 18: GateManager

**Files:**
- Create: `src/GateManager.js`
- Test: `test/gateManager.test.js`

- [ ] **Step 1: Write the failing test**

```js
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
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx jest gateManager -v`
Expected: FAIL — `Cannot find module '../src/GateManager'`

- [ ] **Step 3: Write `src/GateManager.js`**

```js
// src/GateManager.js — surface gates (AI/Gate label + pendingGate) and resolve them from Pipeline decision cells.
// deps: { store, gmailAdapter, config, now? }

function makeGateManager(deps) {
  var C = (typeof require !== 'undefined') ? require('./Contracts') : { GATE_TYPES: GATE_TYPES, DECISION_KEYWORDS: DECISION_KEYWORDS };
  var store = deps.store;
  var now = deps.now || function () { return new Date().toISOString(); };

  function splitRowKey(rowKey) {
    var parts = String(rowKey).split('::');
    return { clusterId: parts[0], vendorId: parts[1] || '' };
  }

  return {
    openGate: function (input) {
      var cluster = input.cluster;
      store.upsert('Opportunities', 'clusterId', { clusterId: cluster.clusterId, type: cluster.type, endClient: cluster.endClient, role: cluster.role, pendingGate: input.gateType, updatedAt: now() });
      if (input.thread) deps.gmailAdapter.applyLabel(input.thread, 'gate');
      return { clusterId: cluster.clusterId, gateType: input.gateType };
    },

    // Scan Pipeline rows; any with pendingGate + a recognized decision keyword resolves the cluster gate.
    resolveGates: function () {
      var rows = store.readTable('Pipeline');
      var resolved = [];
      rows.forEach(function (row) {
        if (!row.pendingGate) return;
        var keyword = String(row.decision || '').trim().toUpperCase();
        if (!keyword) return;
        var gateType = C.DECISION_KEYWORDS[keyword];
        if (!gateType || gateType !== row.pendingGate) return; // keyword must match the open gate type
        var ids = splitRowKey(row.clusterId);
        // Clear gate on the cluster + pipeline row.
        store.setCell('Opportunities', 'clusterId', ids.clusterId, 'pendingGate', '');
        store.setCell('Opportunities', 'clusterId', ids.clusterId, 'decision', keyword);
        store.setCell('Pipeline', 'clusterId', row.clusterId, 'pendingGate', '');
        resolved.push({ clusterId: ids.clusterId, vendorId: ids.vendorId, gateType: gateType, keyword: keyword });
      });
      return resolved;
    },
  };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { makeGateManager };
}
```

- [ ] **Step 4: Run to verify it passes**

Run: `npx jest gateManager -v`
Expected: PASS (4 tests)

- [ ] **Step 5: Commit**

```bash
git add src/GateManager.js test/gateManager.test.js
git commit -m "feat: add GateManager (open via label+cell; resolve from Pipeline decision)"
```

---

## Task 19: Learner

**Files:**
- Create: `src/Learner.js`
- Test: `test/learner.test.js`

- [ ] **Step 1: Write the failing test**

```js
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
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx jest learner -v`
Expected: FAIL — `Cannot find module '../src/Learner'`

- [ ] **Step 3: Write `src/Learner.js`**

```js
// src/Learner.js — harvest finalized skill answers from sent AI/Review threads into AnswerLibrary.
// deps: { store, claude, gmail (provides searchReviewSent()->[{threadId,text}]), now? }

function makeLearner(deps) {
  var store = deps.store;
  var now = deps.now || function () { return new Date().toISOString(); };

  return {
    run: function () {
      var threads = deps.gmail.searchReviewSent() || [];
      if (!threads.length) return Promise.resolve({ added: 0 });

      var added = 0;
      var chain = Promise.resolve();
      threads.forEach(function (t) {
        chain = chain.then(function () {
          return Promise.resolve(deps.claude.extractAnswers(t.text)).then(function (answers) {
            (answers || []).forEach(function (a) {
              store.upsert('AnswerLibrary', 'skill', {
                skill: String(a.skill).toLowerCase(), values: a.value, proficiency: a.proficiency || '',
                preferred_phrasing: a.value + (a.proficiency ? ', ' + a.proficiency : ''), source: 'learned:' + t.threadId, last_updated: now(),
              });
              added++;
            });
          });
        });
      });
      return chain.then(function () { return { added: added }; });
    },
  };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { makeLearner };
}
```

- [ ] **Step 4: Run to verify it passes**

Run: `npx jest learner -v`
Expected: PASS (3 tests)

- [ ] **Step 5: Commit**

```bash
git add src/Learner.js test/learner.test.js
git commit -m "feat: add Learner (harvest approved answers into AnswerLibrary)"
```

---

## Task 20: Main orchestrator + end-to-end dryRun test

**Files:**
- Create: `src/Main.js`
- Test: `test/main.test.js`

This task wires every component. In GAS, `Main.js` references the other components as globals (`makeRulesEngine`, etc.). In Jest, the test injects all dependencies through a single `buildPipeline(deps)` factory so the orchestration logic is testable without GAS.

- [ ] **Step 1: Write the failing end-to-end test**

```js
// test/main.test.js
const { buildPipeline } = require('../src/Main');
const C = require('../src/Contracts');
const F = require('./fixtures');
const { makeSheetStore } = require('../src/SheetStore');
const { makeSpreadsheetMock, makeThreadMock, makeMessageMock } = require('./gasMocks');

// Real pure components, mocked IO (claude/gmail/drive).
const { makeClassifier } = require('../src/Classifier');
const { makeClusterer } = require('../src/Clusterer');
const { makeRulesEngine } = require('../src/RulesEngine');
const { makeNegotiator } = require('../src/Negotiator');
const { makeReplyBuilder } = require('../src/ReplyBuilder');
const { makeMatrixFiller } = require('../src/MatrixFiller');
const { makePriorityScorer } = require('../src/PriorityScorer');
const { makePipelineUpdater } = require('../src/PipelineUpdater');
const { makeGateManager } = require('../src/GateManager');
const { makeMailer } = require('../src/Mailer');

function harness(extraction, isRecruiter = true) {
  const ss = makeSpreadsheetMock({});
  const store = makeSheetStore({ spreadsheet: ss, now: () => '2026-06-21' });
  store.bootstrap();

  const drafted = [];
  const sent = [];
  const labelsApplied = [];
  const gmailAdapter = {
    ingest: () => threads,
    normalizeMessage: (m) => m._normal,
    applyLabel: (t, k) => labelsApplied.push(k),
    removeLabel: () => {},
    markRead: () => {},
    reply: (t, b, a) => { sent.push({ b }); return { sent: true, drafted: false }; },
    draftReply: (t, b, a) => { drafted.push({ b }); return { sent: false, drafted: true }; },
  };
  const thread = makeThreadMock({ id: 't1' });
  const normal = { ...F.message.recruiter, _thread: thread, threadId: 't1' };
  const msg = { _normal: normal, getThread: () => thread, markRead: () => {} };
  const threads = [{ getMessages: () => [msg] }];

  const claude = {
    isRecruiter: jest.fn().mockResolvedValue(isRecruiter),
    classify: jest.fn().mockResolvedValue(extraction),
    judgeSameReq: jest.fn().mockResolvedValue(false),
    extractMatrixRows: jest.fn().mockResolvedValue([]),
  };
  const drive = { resolveAttachments: (keys) => keys.map((k) => ({ _blob: k })), refreshProfile: async () => [] };

  const pipeline = buildPipeline({
    config: F.config, store, gmailAdapter, drive, claude,
    classifier: makeClassifier({ claude }),
    clusterer: makeClusterer({ claude, newId: (() => { let n = 0; return () => 'C' + ++n; })() }),
    rulesEngine: makeRulesEngine({ negotiator: makeNegotiator() }),
    replyBuilder: makeReplyBuilder(),
    matrixFiller: makeMatrixFiller(),
    pipelineUpdater: makePipelineUpdater({ store, scorer: makePriorityScorer(), config: F.config, now: () => '2026-06-21' }),
    gateManager: makeGateManager({ store, gmailAdapter, config: F.config, now: () => '2026-06-21' }),
    mailer: makeMailer({ gmailAdapter, drive, config: F.config }),
  });
  return { pipeline, store, drafted, sent, labelsApplied, claude };
}

test('non-recruiter mail is labeled ignored and not classified', async () => {
  const { pipeline, labelsApplied, claude } = harness(F.extraction.askForDetails, false);
  await pipeline.run();
  expect(claude.classify).not.toHaveBeenCalled();
  expect(labelsApplied).toContain('ignored');
});

test('dryRun: an auto-send type is DRAFTED, never sent, and pipeline row written', async () => {
  const { pipeline, store, drafted, sent } = harness(F.extraction.askForDetails);
  await pipeline.run();
  expect(sent).toHaveLength(0);     // dryRun
  expect(drafted.length).toBeGreaterThan(0);
  expect(store.readTable('Pipeline').length).toBeGreaterThan(0);
  expect(store.readTable('Log').length).toBeGreaterThan(0);
});

test('client-submission opens a gate (AI/Gate) and writes pendingGate', async () => {
  const { pipeline, store, labelsApplied } = harness(F.extraction.submission);
  await pipeline.run();
  expect(labelsApplied).toContain('gate');
  expect(store.readTable('Opportunities')[0].pendingGate).toBe(C.GATE_TYPES.SUBMISSION);
});

test('every processed thread gets the processed label exactly once', async () => {
  const { pipeline, labelsApplied } = harness(F.extraction.askForDetails);
  await pipeline.run();
  expect(labelsApplied.filter((l) => l === 'processed')).toHaveLength(1);
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx jest main -v`
Expected: FAIL — `Cannot find module '../src/Main'`

- [ ] **Step 3: Write `src/Main.js`**

```js
// src/Main.js — orchestration. buildPipeline(deps) is unit-testable; GAS entry points wire real services.

function buildPipeline(deps) {
  var C = (typeof require !== 'undefined') ? require('./Contracts') : { TYPES: TYPES, ACTIONS: ACTIONS, STAGES: STAGES, CLUSTER_TYPES: CLUSTER_TYPES };
  var cfg = deps.config, store = deps.store;

  function log(entry) { try { store.log(entry); } catch (e) { /* never let logging crash a run */ } }

  function vendorFromMessage(message, cluster) {
    var existing = (cluster.vendors || []).filter(function (v) { return v.recruiterEmail === message.fromEmail; })[0];
    if (existing) return existing;
    return {
      vendorId: 'V' + (cluster.vendors ? cluster.vendors.length + 1 : 1), clusterId: cluster.clusterId,
      org: message.from.replace(/<.*>/, '').trim() || message.fromEmail, recruiter: message.from.replace(/<.*>/, '').trim(),
      recruiterEmail: message.fromEmail, threadId: message.threadId, currentRate: null, rounds: 0,
      stallState: 'active', stage: C.STAGES.NEW, rtrStatus: '',
    };
  }

  function stageFor(decision, extraction) {
    if (decision.action === C.ACTIONS.GATE) return C.STAGES.GATE_PENDING;
    if (decision.action === C.ACTIONS.COUNTER) return C.STAGES.NEGOTIATION;
    if (extraction.type === C.TYPES.INTERVIEW_SCHEDULING) return C.STAGES.INTERVIEW;
    if (extraction.type === C.TYPES.ASK_FOR_DETAILS) return C.STAGES.DETAILS;
    return C.STAGES.SCREENING;
  }

  function processMessage(message, thread) {
    return deps.classifier.process(message).then(function (cls) {
      if (!cls.recruiter) {
        deps.gmailAdapter.applyLabel(thread, 'ignored');
        deps.gmailAdapter.applyLabel(thread, 'processed');
        log({ messageId: message.messageId, threadId: message.threadId, component: 'Classifier', action: 'ignore', status: 'ok' });
        return;
      }
      var extraction = cls.extraction;
      var existingClusters = store.readTable('Opportunities'); // lightweight; real impl hydrates vendors below
      return deps.clusterer.matchOrCreate(extraction, hydrateClusters(existingClusters)).then(function (cr) {
        var cluster = cr.cluster;
        var vendor = vendorFromMessage(message, cluster);
        if (!cluster.vendors) cluster.vendors = [];
        if (cluster.vendors.indexOf(vendor) === -1 && !cluster.vendors.some(function (v) { return v.recruiterEmail === vendor.recruiterEmail; })) cluster.vendors.push(vendor);

        // Matrix coverage (only when relevant) to inform the rules.
        var coveragePromise = Promise.resolve({ fullyCovered: false, filled: [] });
        if (extraction.type === C.TYPES.SKILL_MATRIX) {
          coveragePromise = Promise.resolve(deps.claude.extractMatrixRows(message)).then(function (rows) {
            return deps.matrixFiller.fill({ rows: rows, answerLibrary: store.readTable('AnswerLibrary'), profile: store.readTable('Profile') });
          });
        }

        return coveragePromise.then(function (coverage) {
          var schedulingInWindow = isInWindow(message.date); // conservative; refine per config
          var decision = deps.rulesEngine.decide({
            extraction: extraction, cluster: cluster, vendor: vendor, config: cfg,
            matrixFullyCovered: coverage.fullyCovered, schedulingInWindow: schedulingInWindow,
          });

          // Vendor-competition: stall trailing vendors (keep warm) — handled when leader known.
          var reply = deps.replyBuilder.build({ decision: decision, extraction: extraction, config: cfg, matrix: coverage });

          if (decision.action === C.ACTIONS.GATE) {
            cluster.pendingGate = decision.gateType;
            deps.gateManager.openGate({ thread: thread, cluster: cluster, gateType: decision.gateType });
            deps.mailer.act({ thread: thread, decision: decision, reply: reply });
          } else {
            deps.mailer.act({ thread: thread, decision: decision, reply: reply });
          }

          if (decision.action === C.ACTIONS.COUNTER) vendor.rounds = (vendor.rounds || 0) + 1;
          if (extraction.payRate) vendor.currentRate = extraction.payRate.amount;

          deps.pipelineUpdater.update({ cluster: cluster, vendor: vendor, extraction: extraction, stage: stageFor(decision, extraction), nextAction: decision.reason });
          deps.gmailAdapter.applyLabel(thread, 'processed');
          deps.gmailAdapter.markRead(message._msg || message);
          log({ messageId: message.messageId, threadId: message.threadId, component: 'RulesEngine', action: decision.action, detail: decision.reason, status: 'ok' });
        });
      });
    }).catch(function (err) {
      // On any failure: hold the thread for human review, log, do not crash the batch.
      try { deps.gmailAdapter.applyLabel(thread, 'review'); deps.gmailAdapter.applyLabel(thread, 'processed'); } catch (e) {}
      log({ messageId: message.messageId, threadId: message.threadId, component: 'Main', action: 'error', detail: String(err && err.message || err), status: 'error' });
    });
  }

  function hydrateClusters(oppRows) {
    var vendors = store.readTable('Vendors');
    return oppRows.map(function (o) {
      return Object.assign({}, o, { vendors: vendors.filter(function (v) { return v.clusterId === o.clusterId; }) });
    });
  }

  function isInWindow(date) {
    var days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    var day = days[date.getDay()];
    var hhmm = ('0' + date.getHours()).slice(-2) + ':' + ('0' + date.getMinutes()).slice(-2);
    return (cfg.interviewWindows || []).some(function (w) { return w.day === day && hhmm >= w.start && hhmm <= w.end; });
  }

  return {
    run: function () {
      var resolved = [];
      try { resolved = deps.gateManager.resolveGates(); } catch (e) { log({ component: 'GateManager', action: 'resolve-error', detail: String(e.message), status: 'error' }); }
      resolved.forEach(function (r) { log({ component: 'GateManager', action: 'gate-resolved', detail: r.gateType + ' ' + r.clusterId + '/' + r.vendorId, status: 'ok' }); });

      var threads = deps.gmailAdapter.ingest() || [];
      var chain = Promise.resolve();
      threads.forEach(function (thread) {
        var messages = thread.getMessages();
        var msg = messages[messages.length - 1]; // newest message
        var normal = deps.gmailAdapter.normalizeMessage(msg);
        normal._thread = thread;
        chain = chain.then(function () { return processMessage(normal, thread); });
      });
      return chain;
    },
  };
}

// ---------- GAS entry points (no-ops under Node) ----------
function run() {
  var cfg = CONFIG;
  var check = validateConfig(cfg);
  if (!check.ok) { Logger.log('CONFIG invalid: ' + check.errors.join('; ')); return; }
  var apiKey = PropertiesService.getScriptProperties().getProperty(cfg.anthropic.apiKeyProp);
  var ss = SpreadsheetApp.openById(cfg.sheetId);
  var store = makeSheetStore({ spreadsheet: ss });
  var claude = makeClaudeClient({ urlFetch: function (u, o) { return UrlFetchApp.fetch(u, o); }, apiKey: apiKey, config: cfg });
  var gmailAdapter = makeGmailAdapter({ gmail: GmailApp, config: cfg });
  var drive = makeDriveAdapter({ drive: DriveApp, config: cfg, claude: claude });
  var pipeline = buildPipeline({
    config: cfg, store: store, gmailAdapter: gmailAdapter, drive: drive, claude: claude,
    classifier: makeClassifier({ claude: claude }),
    clusterer: makeClusterer({ claude: claude, newId: function () { return 'C' + Utilities.getUuid().slice(0, 8); } }),
    rulesEngine: makeRulesEngine({ negotiator: makeNegotiator() }),
    replyBuilder: makeReplyBuilder(),
    matrixFiller: makeMatrixFiller(),
    pipelineUpdater: makePipelineUpdater({ store: store, scorer: makePriorityScorer(), config: cfg }),
    gateManager: makeGateManager({ store: store, gmailAdapter: gmailAdapter, config: cfg }),
    mailer: makeMailer({ gmailAdapter: gmailAdapter, drive: drive, config: cfg }),
  });
  pipeline.run();

  // Learning pass.
  var learner = makeLearner({ store: store, claude: claude, gmail: { searchReviewSent: function () { return reviewSentThreads(cfg); } } });
  learner.run();
}

function reviewSentThreads(cfg) {
  var label = cfg.labels.review;
  var threads = GmailApp.search('label:"' + label + '"');
  return threads.map(function (t) {
    return { threadId: t.getId(), text: t.getMessages().map(function (m) { return m.getPlainBody(); }).join('\n---\n') };
  });
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { buildPipeline };
}
```

- [ ] **Step 4: Run to verify it passes**

Run: `npx jest main -v`
Expected: PASS (4 tests)

- [ ] **Step 5: Run the full suite**

Run: `npm test`
Expected: PASS — all component suites green.

- [ ] **Step 6: Commit**

```bash
git add src/Main.js test/main.test.js
git commit -m "feat: add Main orchestrator + end-to-end dryRun pipeline test"
```

---

## Task 21: Bootstrap (labels + sheet + trigger install)

**Files:**
- Create: `src/Setup.js`
- Test: `test/setup.test.js`

- [ ] **Step 1: Write the failing test** (the pure helper that decides what to create)

```js
// test/setup.test.js
const { planSetup } = require('../src/Setup');
const F = require('./fixtures');

test('planSetup lists every label and tab that must exist', () => {
  const plan = planSetup(F.config);
  expect(plan.labels.sort()).toEqual(['AI/Gate', 'AI/Ignored', 'AI/Processed', 'AI/Review', 'AI/Sent']);
  expect(plan.tabs).toEqual(expect.arrayContaining(['Log', 'AnswerLibrary', 'Opportunities', 'Vendors', 'Pipeline', 'Profile']));
  expect(plan.triggerMinutes).toBe(1);
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx jest setup -v`
Expected: FAIL — `Cannot find module '../src/Setup'`

- [ ] **Step 3: Write `src/Setup.js`**

```js
// src/Setup.js — pure setup plan + GAS install routines.

function planSetup(cfg) {
  var C = (typeof require !== 'undefined') ? require('./Contracts') : { SCHEMAS: SCHEMAS };
  return {
    labels: Object.keys(cfg.labels).map(function (k) { return cfg.labels[k]; }),
    tabs: Object.keys(C.SCHEMAS),
    triggerMinutes: 1,
  };
}

// ---------- GAS one-time install (run manually from the editor) ----------
function setup() {
  var cfg = CONFIG;
  var plan = planSetup(cfg);

  // 1. Labels
  plan.labels.forEach(function (name) { if (!GmailApp.getUserLabelByName(name)) GmailApp.createLabel(name); });

  // 2. Sheet tabs
  var ss = SpreadsheetApp.openById(cfg.sheetId);
  makeSheetStore({ spreadsheet: ss }).bootstrap();

  // 3. Profile seed from resume (PDF -> profile cache)
  try {
    var apiKey = PropertiesService.getScriptProperties().getProperty(cfg.anthropic.apiKeyProp);
    var claude = makeClaudeClient({ urlFetch: function (u, o) { return UrlFetchApp.fetch(u, o); }, apiKey: apiKey, config: cfg });
    var drive = makeDriveAdapter({ drive: DriveApp, config: cfg, claude: claude });
    var store = makeSheetStore({ spreadsheet: ss });
    drive.refreshProfile().then(function (rows) { rows.forEach(function (r) { store.upsert('Profile', 'key', r); }); });
  } catch (e) { Logger.log('Profile seed skipped: ' + e.message); }

  // 4. Trigger
  installTrigger();
  Logger.log('Setup complete. Labels, tabs, profile seeded; 1-min trigger installed.');
}

function installTrigger() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'run') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('run').timeBased().everyMinutes(1).create();
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { planSetup };
}
```

- [ ] **Step 4: Run to verify it passes + full suite**

Run: `npx jest setup -v && npm test`
Expected: PASS (1 test + all suites green)

- [ ] **Step 5: Commit**

```bash
git add src/Setup.js test/setup.test.js
git commit -m "feat: add Setup (labels, tabs, profile seed, 1-min trigger)"
```

---

## Task 22: Manual deployment & dryRun validation (no code — operator checklist)

This task has no unit tests; it is the human-in-the-loop validation that the spec's `dryRun` trust-building demands. Execute against Christian's real Google account.

- [ ] **Step 1: Create the backing Google Sheet** and copy its ID. Create Drive folders for resume + ID; upload the resume PDF and ID; copy the file IDs.

- [ ] **Step 2: Fill `src/Config.js`** — set `sheetId`, `drive.resumeFileId`, `drive.idFileId`, criteria, rate band, interview windows, phone-boundary wording. Leave `dryRun: true`.

- [ ] **Step 3: Create the Apps Script project and link clasp**

Run:
```bash
npx clasp login
npx clasp create --type standalone --title "Job Emails Manager" --rootDir .
npm run push
```
Expected: files appear in the Apps Script editor at script.google.com.

- [ ] **Step 4: Store the API key as a Script Property**

In the Apps Script editor: Project Settings → Script Properties → add `ANTHROPIC_API_KEY` = your key. (Never commit the key.)

- [ ] **Step 5: Run `setup()` once from the editor** and authorize the OAuth scopes when prompted.
Expected: labels `AI/*` exist in Gmail; the Sheet has all six tabs with headers; the `Profile` tab is populated from the resume; a 1-minute trigger named `run` appears under Triggers.

- [ ] **Step 6: Send yourself 3 test recruiter emails** mirroring fixtures: (a) "are you available, let's hop on a call" (expect `email-not-call` draft), (b) an inline skills matrix (expect held draft with filled rows), (c) a rate offer below floor (expect held draft, no auto-counter). Wait ~2 minutes.

- [ ] **Step 7: Verify dryRun behavior**
Expected: each test thread has an `AI/Processed` label, a **draft** reply (nothing sent), correct secondary label (`AI/Review`/`AI/Sent`/`AI/Gate`), Pipeline rows with priority scores, and Log rows. Non-recruiter mail is untouched except `AI/Ignored`.

- [ ] **Step 8: Exercise a gate** — send a "please submit me to the client" email; confirm the thread gets `AI/Gate` and the cluster's `pendingGate=submission`. In the Pipeline tab, type `SUBMIT` in the chosen vendor row's `decision` cell; wait for the next run; confirm `resolveGates` clears `pendingGate` and logs `gate-resolved`.

- [ ] **Step 9: Tune** `confidenceThreshold` and rate band from observed behavior. Only after a confident dryRun period, set `dryRun: false`, `npm run push`, and monitor `npm run logs`.

- [ ] **Step 10: Commit config + a deployment note**

```bash
git add src/Config.js docs/superpowers/plans/2026-06-21-job-emails-manager.md
git commit -m "docs: record deployment config and dryRun validation steps"
```

---

## Self-Review (run against the spec)

**Spec coverage map:**

| Spec section | Task(s) |
|--------------|---------|
| §2 Goals — auto-read, classify, extract | 13 (ingest), 15 (classifier), 11 (claude) |
| §2 auto-send / hold / negotiate | 7 (rules), 6 (negotiator), 16 (mailer) |
| §2 resume auto-attach / ID held draft | 9 (replybuilder), 14 (drive) |
| §2 inline skill-matrix fill | 8 (matrixfiller), 11 (extractMatrixRows) |
| §2 cluster + vendor competition + 2 gates | 5 (clusterer), 18 (gate), 20 (orchestration) |
| §2 same-org duplicate flag | 7 (contact-choice gate), 5 (classifyType) |
| §2 priority pipeline | 10 (scorer), 17 (pipelineupdater) |
| §2 leave non-recruiter untouched | 15 + 20 (ignored label, no further action) |
| §6 decision table | 7 (RulesEngine — one test per row) |
| §7 attachments | 9 + 14 |
| §8 matrix auto-fill | 8 |
| §9 answer library learning | 19 (learner) |
| §10 clustering & vendor competition | 5 + 17 (leader/stall) + 18 (gates) |
| §11 pipeline view | 10 + 17 |
| §12 configuration | 4 (config + validate) |
| §13 labels | 4 (labels in config) + 21 (creation) |
| §14 error handling | 20 (catch→review+log), 11 (throws on bad JSON/HTTP) |
| §15 data stores | 2 (schemas) + 12 (sheetstore) |
| §16 components | one task each |
| §17 open questions | resolved in the decisions table at top |

**Known intentional simplifications (flagged, not silent):**
- **Vendor stall replies** (§10) are scaffolded (`ReplyBuilder.buildStall`, `Mailer.stall`) but the orchestrator only stalls when a leader exists *and* a trailing vendor sends a negotiation message; a full "stall all trailing vendors on every leader change" sweep is a fast-follow. Tracked as a TODO in `Main.js` near the vendor-competition branch.
- **Interview-window check** uses the message timestamp as a proxy; refining to parse proposed times from the email body is a fast-follow (the RulesEngine already takes `schedulingInWindow` as an injected boolean, so no rule change is needed).
- **`maxAutoRounds` overflow** correctly routes to hold (Task 6 + 7), but per-vendor round counts persist via `Vendors.rounds`; the increment happens in `Main.js` and is covered by the pipeline test indirectly — add a dedicated round-increment test if hardening.

**Placeholder scan:** none — every code step contains complete, runnable code; config `PUT_*` values are intentional guards verified by `validateConfig`.

**Type consistency:** `Decision`, `Extraction`, `ClusterState`, `VendorRecord`, and all `SCHEMAS` column names are defined once in Task 2 (`Contracts.js`) and referenced unchanged everywhere. Factory names (`makeRulesEngine`, `makeClusterer`, …) match between definition, `Main.js` wiring, and tests.

---

## Execution Handoff

The build is structured for **ultracode** (parallel multi-agent execution):

- **Phase 1 (sequential):** Tasks 1–3 — scaffold, Contracts, fixtures+mocks. Must complete before fan-out (everything imports them).
- **Phase 2 (parallel fan-out):** Tasks 4–19 — each is fully independent given Contracts+fixtures+mocks. Dispatch as parallel pipeline items.
- **Phase 3 (sequential):** Task 20 (orchestrator) → 21 (setup) → 22 (manual dryRun validation).

Each task is self-contained TDD (write test → see it fail → implement → see it pass → commit), so a fresh agent can execute any Phase-2 task with zero cross-task context.

---

## Addendum (2026-06-21): Employment types + calendar-validated scheduling

Built test-first after the initial implementation, per follow-up requirements.

**Employment types (W2 / 1099 / C2C):**
- New pure module `src/EmploymentPolicy.js` — resolves offered employment types against `config.employment` and returns the effective rate band. **W2** = base band; **1099** = base band × multiplier (default 1.25, whole band); **C2C** = not workable.
- `config.employment = { types: { w2:{allowed,multiplier}, '1099':{...}, c2c:{allowed:false} }, prefer:[...] }`.
- Extraction gains `employmentTypes: string[]`.
- `RulesEngine`: a **C2C-only** opportunity (no workable type offered) → auto-send a **polite decline** via `decision.replyType = 'polite-decline'`; mixed offers proceed on the preferred allowed type; salary negotiation uses the **type-scaled band** (so a 1099 offer below the uplifted floor holds even if it would pass under W2).
- `ReplyBuilder` honors `decision.replyType` and tailors the C2C decline to mention "W2 or 1099 only".

**Calendar-validated interview scheduling:**
- New pure module `src/Scheduler.js` + thin `src/CalendarAdapter.js` (CalendarApp wrapper).
- Window: **Mon–Fri 11:30–18:00 ET** (`config.interviewWindows`, evaluated in `config.calendar.timezone`).
- Rules: slot must be in-window, free of calendar conflicts; **technical interviews** (1st/2nd round) additionally need **≥24h lead** (`technicalLeadHours`) and **≥1h spacing** (`technicalBufferMinutes`) from other technical interviews — both this system's tracked interviews (`Interviews` tab) and calendar events whose title matches `technicalKeywords`. Recruiter/manager calls skip lead time and spacing.
- Extraction gains `interviewKind` and `proposedSlots[]`; `RulesEngine` reads `schedulingValid` (computed by the orchestrator from the Scheduler) and only auto-confirms when a valid slot exists. Accepted technical interviews are recorded to the `Interviews` tab for future spacing checks.
- Manifest: timezone → `America/New_York`, added `calendar.readonly` scope.

**Config security note:** `anthropic.apiKeyProp` is the NAME of a Script Property (`ANTHROPIC_API_KEY`), never the key itself. A key pasted directly into this field must be rotated.

### Addendum 2: Annual salaries + disclose-first negotiation

- New pure module `src/Compensation.js` — `basisOf(extraction)` returns `'hour'` or `'year'` (from `compensationBasis` → `payRate.unit` → `contract`); `bandFor(config, basis)` selects `config.rate` (hourly) vs `config.salary` (annual).
- `config.salary = { floor: 185000, target: 235000, ceiling: 300000, ... }` ("+ benefits" is qualitative; the band is **base salary**). `EmploymentPolicy.resolve` now accepts a `baseBand` so the 1099 uplift applies to whichever band is in play.
- **Disclose-first:** the Negotiator's opening move (no number disclosed) returns `askForNumber` instead of anchoring with our target; `RulesEngine` turns that into a `rate-inquiry` reply that asks the recruiter for their range **without revealing ours**. The `ask-for-details` opener attaches the resume *and* asks for the salary/rate in one email (matching Christian's usual phrasing).
- **Base over bonus:** negotiation evaluates `payRate.amount` (base only); an attached `bonus` is tracked but never counts toward the band, so a 210k base + 30k bonus still counters toward the 235k base target. Annual counters phrase as "base salary of $X (plus benefits)".
- Extraction gains `compensationBasis`, `bonus`, and `payRate.unit ∈ {hour, year}`. `PriorityScorer` and `PipelineUpdater` normalize against the correct band by `basis` (annual rates no longer saturate the hourly band); Pipeline gains a `basis` column.
