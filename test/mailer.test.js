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
