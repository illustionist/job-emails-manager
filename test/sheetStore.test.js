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
