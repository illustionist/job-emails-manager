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

test('honors decision.replyType override: a C2C ask-for-details becomes a W2/1099 decline', () => {
  const r = rb.build({ decision: { action: C.ACTIONS.SEND, replyType: C.TYPES.POLITE_DECLINE }, extraction: F.extraction.c2cOnly, config: F.config });
  expect(r.body).toMatch(/W2|1099/);
  expect(r.attachments).toEqual([]); // a decline never attaches the resume
});
