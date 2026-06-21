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

test('ask-for-details opener attaches the resume AND asks them to disclose salary/rate first', () => {
  const r = rb.build({ decision: { action: C.ACTIONS.SEND }, extraction: F.extraction.askForDetails, config: F.config });
  expect(r.attachments).toContain('resume');
  expect(r.body).toMatch(/salary|rate/i);
});

test('rate-inquiry reply asks the recruiter to share their number without revealing ours', () => {
  const ext = { ...F.extraction.annualNoNumber };
  const r = rb.build({ decision: { action: C.ACTIONS.SEND, replyType: C.TYPES.RATE_INQUIRY }, extraction: ext, config: F.config });
  expect(r.body).toMatch(/salary|range|budget/i);
  expect(r.body).not.toMatch(/\$\s?\d/); // never disclose our own number
});

test('annual counter states a BASE salary and emphasizes base over bonus', () => {
  const r = rb.build({ decision: { action: C.ACTIONS.COUNTER, counterRate: 250000 }, extraction: F.extraction.annualOffer, config: F.config });
  expect(r.body).toMatch(/base/i);
  expect(r.body).toMatch(/250,?000|250k/i);
  expect(r.body).not.toMatch(/\/hour/i); // annual, not hourly
});

test('hourly counter still reads as an hourly rate', () => {
  const r = rb.build({ decision: { action: C.ACTIONS.COUNTER, counterRate: 90 }, extraction: F.extraction.negotiation, config: F.config });
  expect(r.body).toMatch(/90/);
  expect(r.body).toMatch(/hour|hr|\/hr/i);
});
