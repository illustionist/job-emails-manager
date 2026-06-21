// src/ClaudeClient.js — thin Claude API wrapper. deps: { urlFetch, apiKey, config }
// urlFetch(url, opts) mirrors UrlFetchApp.fetch; returns {getResponseCode, getContentText}.

function makeClaudeClient(deps) {
  var ENDPOINT = 'https://api.anthropic.com/v1/messages';
  var VERSION = '2023-06-01';
  var cfg = deps.config;

  function call(model, system, user) {
    var payload = { model: model, max_tokens: cfg.anthropic.maxTokens, system: system, messages: [{ role: 'user', content: user }] };
    var res = deps.urlFetch(ENDPOINT, {
      method: 'post', contentType: 'application/json', muteHttpExceptions: true,
      headers: { 'x-api-key': deps.apiKey, 'anthropic-version': VERSION },
      payload: JSON.stringify(payload),
    });
    var code = res.getResponseCode();
    if (code !== 200) throw new Error('Claude API HTTP ' + code + ': ' + res.getContentText());
    var data = JSON.parse(res.getContentText());
    var text = (data.content && data.content[0] && data.content[0].text) || '';
    return parseJsonStrict(text);
  }

  function parseJsonStrict(text) {
    var t = String(text).trim().replace(/^```json\s*/i, '').replace(/```$/,'').trim();
    return JSON.parse(t); // throws on malformed -> caller holds for review
  }

  // Defer call() into the promise chain so synchronous throws (HTTP errors,
  // malformed JSON) surface as rejected promises the caller can .catch().
  function callP(model, system, user) {
    return Promise.resolve().then(function () { return call(model, system, user); });
  }

  function emailBlock(m) {
    return 'FROM: ' + m.from + '\nSUBJECT: ' + m.subject + '\nBODY:\n' + (m.body || '').slice(0, 6000);
  }

  return {
    isRecruiter: function (message) {
      var sys = 'You judge whether an email is from a recruiter/staffing vendor about a job opportunity. Reply ONLY with JSON {"recruiter": true|false}.';
      return callP(cfg.anthropic.classifyModel, sys, emailBlock(message)).then(function (j) { return !!j.recruiter; });
    },

    classify: function (message) {
      var sys = [
        'You extract structured data from a recruiter email. Reply ONLY with JSON matching this shape:',
        '{"type": one of [email-not-call, ask-for-details, polite-decline, interview-scheduling, skill-matrix, salary-negotiation, final-rate-acceptance, client-submission, id-request, offer, rtr-request, other],',
        '"company": str, "endClient": str, "role": str, "location": str,',
        '"payRate": {"amount": num, "currency": str, "unit": "hour"|"year"} | null  (BASE pay ONLY, exclude bonus; unit "hour" for contract rates, "year" for annual salaries),',
        '"bonus": num | null  (annual/target bonus if mentioned, separate from base),',
        '"compensationBasis": "hourly"|"annual"|null  (how the role is paid),',
        '"employmentTypes": [ any of "w2","1099","c2c" mentioned as available (empty array if unstated) ],',
        '"interviewKind": "technical"|"recruiter-call"|"manager-call"|"other"|null (for scheduling emails; technical = 1st/2nd round coding/tech screen/panel),',
        '"proposedSlots": [ ISO 8601 datetimes the sender proposes, with timezone offset if known (empty array if none) ],',
        '"wantsCall": bool, "mentionsSalary": bool, "requestsId": bool, "hasInlineMatrix": bool, "handoffSignal": bool,',
        '"fingerprint": {"endClient": str, "roleTitle": str, "location": str, "reqId": str, "jdKeywords": [str]},',
        '"fitScore": 0..1, "confidence": 0..1}',
      ].join('\n');
      return callP(cfg.anthropic.classifyModel, sys, emailBlock(message));
    },

    judgeSameReq: function (extraction, cluster) {
      var sys = 'You judge whether a new opportunity is the SAME requisition as an existing one. Reply ONLY with JSON {"same_req": true|false}.';
      var user = 'NEW:\n' + JSON.stringify(extraction.fingerprint) + '\n\nEXISTING:\n' + JSON.stringify({ endClient: cluster.endClient, role: cluster.role, location: cluster.location, reqId: cluster.reqId });
      return callP(cfg.anthropic.judgeModel, sys, user).then(function (j) { return !!j.same_req; });
    },

    extractMatrixRows: function (message) {
      var sys = 'Extract the skills-matrix rows from this email as JSON {"rows": [{"skill": str}]}. If no inline table, return {"rows": []}.';
      return callP(cfg.anthropic.classifyModel, sys, emailBlock(message)).then(function (j) { return j.rows || []; });
    },

    extractAnswers: function (threadText) {
      var sys = 'From this sent skills-matrix reply, extract finalized skill answers as JSON {"answers":[{"skill":str,"value":str,"proficiency":str}]}.';
      return callP(cfg.anthropic.judgeModel, sys, String(threadText).slice(0, 8000)).then(function (j) { return j.answers || []; });
    },

    parseResume: function (resumeText) {
      var sys = 'Extract a structured profile from this resume as JSON {"skills":[{"key":str,"value":str}], "summary":str}.';
      return callP(cfg.anthropic.judgeModel, sys, String(resumeText).slice(0, 12000));
    },
  };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { makeClaudeClient };
}
