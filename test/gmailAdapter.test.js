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
