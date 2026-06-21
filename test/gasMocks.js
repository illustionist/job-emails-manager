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

function makeCalendarMock(events = []) {
  const cal = {
    getEvents: (start, end) => events
      .filter((e) => e.start < end && start < e.end)
      .map((e) => ({ getStartTime: () => e.start, getEndTime: () => e.end, getTitle: () => e.title })),
  };
  return { getDefaultCalendar: () => cal, getCalendarById: () => cal, _cal: cal };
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

module.exports = { makeGmailMock, makeThreadMock, makeMessageMock, makeSpreadsheetMock, makeSheetMock, makeDriveMock, makeCalendarMock, makeUrlFetchMock };
