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
