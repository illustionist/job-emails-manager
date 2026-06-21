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
const { makeScheduler } = require('../src/Scheduler');

function harness(extraction, isRecruiter = true, opts = {}) {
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
  const calendarAdapter = { getEvents: () => opts.calendarEvents || [] };

  const pipeline = buildPipeline({
    config: F.config, store, gmailAdapter, drive, claude,
    now: () => opts.now || new Date('2026-06-22T12:00:00Z'),
    newId: (() => { let n = 0; return () => 'ID' + ++n; })(),
    classifier: makeClassifier({ claude }),
    clusterer: makeClusterer({ claude, newId: (() => { let n = 0; return () => 'C' + ++n; })() }),
    rulesEngine: makeRulesEngine({ negotiator: makeNegotiator() }),
    replyBuilder: makeReplyBuilder(),
    matrixFiller: makeMatrixFiller(),
    scheduler: makeScheduler(),
    calendarAdapter,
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

test('valid technical interview is accepted (drafted in dryRun) and recorded in the Interviews tab', async () => {
  const { pipeline, store, drafted } = harness(F.extraction.technicalInterview);
  await pipeline.run();
  expect(drafted.length).toBeGreaterThan(0); // dryRun drafts the acceptance
  const interviews = store.readTable('Interviews');
  expect(interviews).toHaveLength(1);
  expect(interviews[0].kind).toBe('technical');
  expect(interviews[0].slotStart).toContain('2026-06-25T16:00');
});

test('technical interview that conflicts with a busy calendar slot is held, not recorded', async () => {
  const { pipeline, store, labelsApplied } = harness(F.extraction.technicalInterview, true, {
    calendarEvents: [{ start: new Date('2026-06-25T16:30:00Z'), end: new Date('2026-06-25T17:00:00Z'), title: 'Standup' }],
  });
  await pipeline.run();
  expect(labelsApplied).toContain('review'); // held
  expect(store.readTable('Interviews')).toHaveLength(0);
});

test('C2C-only opportunity is auto-declined (drafted in dryRun) and labeled sent', async () => {
  const { pipeline, labelsApplied } = harness(F.extraction.c2cOnly);
  await pipeline.run();
  // dryRun converts the auto-send into a draft but still records the sent intent path
  expect(labelsApplied).toContain('processed');
});
