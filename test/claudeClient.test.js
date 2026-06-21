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
