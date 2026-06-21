// src/PriorityScorer.js — weighted, normalized priority score + stage helpers.

function makePriorityScorer() {
  var C = (typeof require !== 'undefined') ? require('./Contracts') : { STAGES: STAGES };
  var ORDER = [C.STAGES.NEW, C.STAGES.DETAILS, C.STAGES.SCREENING, C.STAGES.NEGOTIATION, C.STAGES.INTERVIEW, C.STAGES.GATE_PENDING, C.STAGES.SUBMITTED, C.STAGES.CLOSED];

  function stageCloseness(stage) {
    var i = ORDER.indexOf(stage);
    if (i < 0) return 0;
    // CLOSED is terminal -> 0 priority contribution; others scale up to SUBMITTED.
    if (stage === C.STAGES.CLOSED) return 0;
    return i / (ORDER.length - 2); // SUBMITTED maps to 1
  }

  function normRate(rate, basis, cfg) {
    if (rate == null) return 0;
    var band = (basis === 'year' && cfg.salary) ? cfg.salary : cfg.rate;
    var lo = band.floor, hi = band.ceiling;
    return Math.max(0, Math.min(1, (rate - lo) / Math.max(1, hi - lo)));
  }

  return {
    stageCloseness: stageCloseness,
    score: function (row, cfg) {
      var w = cfg.priorityWeights;
      var s = w.rate * normRate(row.rate, row.basis, cfg) + w.closeness * stageCloseness(row.stage) + w.fit * Math.max(0, Math.min(1, row.fitScore || 0));
      return Math.max(0, Math.min(1, s));
    },
    rankRows: function (rows) {
      return rows.slice().sort(function (a, b) { return (b.priorityScore || 0) - (a.priorityScore || 0); });
    },
  };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { makePriorityScorer };
}
