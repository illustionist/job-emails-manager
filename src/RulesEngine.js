// src/RulesEngine.js — pure decision authority. AI advises (extraction); rules decide.
// decide(ctx) -> Decision. ctx = { extraction, cluster, vendor, config, matrixFullyCovered?, schedulingInWindow? }

function makeRulesEngine(deps) {
  var C = (typeof require !== 'undefined') ? require('./Contracts') : { TYPES: TYPES, ACTIONS: ACTIONS, GATE_TYPES: GATE_TYPES, CLUSTER_TYPES: CLUSTER_TYPES, AUTO_SEND_TYPES: AUTO_SEND_TYPES };
  var negotiator = deps.negotiator;

  function hold(reason) { return { action: C.ACTIONS.HOLD, reason: reason, labelKey: 'review' }; }
  function send(reason) { return { action: C.ACTIONS.SEND, reason: reason, labelKey: 'sent' }; }
  function gate(gateType, reason) { return { action: C.ACTIONS.GATE, gateType: gateType, reason: reason, labelKey: 'gate' }; }
  function counter(rate, reason) { return { action: C.ACTIONS.COUNTER, counterRate: rate, reason: reason, labelKey: 'sent' }; }

  return {
    decide: function (ctx) {
      var e = ctx.extraction, cfg = ctx.config, t = e.type;

      // --- Hard guards first (these override type defaults) ---
      if (e.confidence < cfg.confidenceThreshold) return hold('confidence ' + e.confidence + ' < threshold ' + cfg.confidenceThreshold);
      if (e.requestsId) return hold('requests ID — ID only on a held draft, never auto-sent');

      // --- Same-org duplicate: do not auto-engage; ask user to pick contact ---
      if (ctx.cluster && ctx.cluster.type === C.CLUSTER_TYPES.SAME_ORG) {
        return gate(C.GATE_TYPES.CONTACT_CHOICE, 'same-org duplicate recruiters — user picks primary contact');
      }

      // --- Structural human gates ---
      if (t === C.TYPES.CLIENT_SUBMISSION) return gate(C.GATE_TYPES.SUBMISSION, 'client submission requires human gate (blacklist prevention)');
      if (t === C.TYPES.FINAL_RATE_ACCEPTANCE) return gate(C.GATE_TYPES.RATE_ACCEPTANCE, 'final rate acceptance requires human gate');

      // --- Always-hold types ---
      if (t === C.TYPES.ID_REQUEST) return hold('id-request: hold with ID pre-attached');
      if (t === C.TYPES.OFFER) return hold('offer: hold for review');
      if (t === C.TYPES.RTR_REQUEST) return hold('right-to-represent: hold for review');
      if (t === C.TYPES.OTHER) return hold('unclear/other: hold for review');

      // --- Salary negotiation ---
      if (t === C.TYPES.SALARY_NEGOTIATION) {
        var offered = e.payRate ? e.payRate.amount : null;
        var r = negotiator.counter({ offered: offered, vendor: ctx.vendor || { rounds: 0 }, rate: cfg.rate });
        if (!r.withinBand) return hold(r.reason);
        if (r.atOrAboveTarget) return gate(C.GATE_TYPES.RATE_ACCEPTANCE, 'offer at/above target: ' + r.reason);
        return counter(r.counterRate, r.reason);
      }

      // --- Interview scheduling: only inside preferred windows ---
      if (t === C.TYPES.INTERVIEW_SCHEDULING) {
        return ctx.schedulingInWindow ? send('scheduling within preferred window') : hold('scheduling outside preferred window');
      }

      // --- Skill matrix: auto-send only if fully covered by Answer Library ---
      if (t === C.TYPES.SKILL_MATRIX) {
        return ctx.matrixFullyCovered ? send('matrix fully covered by Answer Library') : hold('matrix has unresolved rows');
      }

      // --- Unconditional auto-send set ---
      if (C.AUTO_SEND_TYPES.has(t)) return send('auto-send type: ' + t);

      return hold('no rule matched for type ' + t);
    },
  };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { makeRulesEngine };
}
