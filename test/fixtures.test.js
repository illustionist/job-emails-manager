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
