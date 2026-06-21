// src/Fingerprint.js — deterministic opportunity fingerprint + similarity (0..1).

function norm(s) { return String(s || '').trim().toLowerCase().replace(/\s+/g, ' '); }

function buildFingerprint(extraction) {
  var f = extraction.fingerprint || {};
  return {
    endClient: norm(f.endClient || extraction.endClient),
    roleTitle: norm(f.roleTitle || extraction.role),
    location: norm(f.location || extraction.location),
    reqId: String(f.reqId || '').trim(),
    jdKeywords: (f.jdKeywords || []).map(norm).filter(Boolean),
  };
}

function jaccard(a, b) {
  var sa = new Set(a), sb = new Set(b);
  if (sa.size === 0 && sb.size === 0) return 1;
  var inter = 0; sa.forEach(function (x) { if (sb.has(x)) inter++; });
  var union = sa.size + sb.size - inter;
  return union === 0 ? 0 : inter / union;
}

// Case-insensitive equality so a normalized (lowercased) fingerprint still
// matches a raw cluster fingerprint.
function eq(a, b) { return a && b && norm(a) === norm(b) ? 1 : 0; }

// Weighted blend; req-id match short-circuits to a definite same-req signal.
// Base (client+role+location) sums to 0.75 so a partial keyword overlap lands
// in the fuzzy band (>fuzzyLow, <autoMatch) that defers to Claude's judgment.
function similarity(a, b) {
  if (a.reqId && b.reqId) return a.reqId === b.reqId ? 1 : 0.2;
  var w = { client: 0.4, role: 0.25, location: 0.1, kw: 0.25 };
  return (
    w.client * eq(a.endClient, b.endClient) +
    w.role * eq(a.roleTitle, b.roleTitle) +
    w.location * eq(a.location, b.location) +
    w.kw * jaccard(a.jdKeywords, b.jdKeywords)
  );
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { buildFingerprint, similarity, norm };
}
