// src/RulesEngine.js — pure decision authority. AI advises (extraction); rules decide.
// decide(ctx) -> Decision. ctx = { extraction, cluster, vendor, config, matrixFullyCovered?, schedulingValid? (or schedulingInWindow?) }

function makeRulesEngine(deps) {
  var C = (typeof require !== 'undefined') ? require('./Contracts') : { TYPES: TYPES, ACTIONS: ACTIONS, GATE_TYPES: GATE_TYPES, CLUSTER_TYPES: CLUSTER_TYPES, AUTO_SEND_TYPES: AUTO_SEND_TYPES };
  var EP = (typeof require !== 'undefined') ? require('./EmploymentPolicy') : { makeEmploymentPolicy: makeEmploymentPolicy };
  var CO = (typeof require !== 'undefined') ? require('./Compensation') : { makeCompensation: makeCompensation };
  var negotiator = deps.negotiator;
  var employmentPolicy = deps.employmentPolicy || EP.makeEmploymentPolicy();
  var compensation = deps.compensation || CO.makeCompensation();

  function hold(reason) { return { action: C.ACTIONS.HOLD, reason: reason, labelKey: 'review' }; }
  function send(reason) { return { action: C.ACTIONS.SEND, reason: reason, labelKey: 'sent' }; }
  function sendAs(replyType, reason) { return { action: C.ACTIONS.SEND, replyType: replyType, reason: reason, labelKey: 'sent' }; }
  function gate(gateType, reason) { return { action: C.ACTIONS.GATE, gateType: gateType, reason: reason, labelKey: 'gate' }; }
  function counter(rate, reason) { return { action: C.ACTIONS.COUNTER, counterRate: rate, reason: reason, labelKey: 'sent' }; }

  return {
    decide: function (ctx) {
      var e = ctx.extraction, cfg = ctx.config, t = e.type;

      // --- Hard guards first (these override type defaults) ---
      if (e.confidence < cfg.confidenceThreshold) return hold('confidence ' + e.confidence + ' < threshold ' + cfg.confidenceThreshold);

      // --- Employment type: C2C-only (no workable option) -> polite decline ---
      var emp = employmentPolicy.resolve({ employmentTypes: e.employmentTypes || [], config: cfg });
      if (!emp.allowed) return sendAs(C.TYPES.POLITE_DECLINE, 'employment not workable: ' + emp.reason);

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

      // --- Salary negotiation (band scaled to basis: hourly vs annual, then employment type) ---
      if (t === C.TYPES.SALARY_NEGOTIATION) {
        var basis = compensation.basisOf(e);
        var baseBand = compensation.bandFor(cfg, basis);
        var scaled = employmentPolicy.resolve({ employmentTypes: e.employmentTypes || [], config: cfg, baseBand: baseBand });
        var offered = e.payRate ? e.payRate.amount : null; // BASE pay only; bonus is secondary
        var r = negotiator.counter({ offered: offered, vendor: ctx.vendor || { rounds: 0 }, rate: scaled.band });
        if (r.askForNumber) return sendAs(C.TYPES.RATE_INQUIRY, 'disclose-first: ask recruiter to share their number');
        if (!r.withinBand) return hold('[' + basis + '/' + scaled.chosenType + '] ' + r.reason);
        if (r.atOrAboveTarget) return gate(C.GATE_TYPES.RATE_ACCEPTANCE, '[' + basis + '/' + scaled.chosenType + '] offer at/above target: ' + r.reason);
        return counter(r.counterRate, '[' + basis + '/' + scaled.chosenType + '] ' + r.reason);
      }

      // --- Interview scheduling: requires a calendar-validated slot ---
      if (t === C.TYPES.INTERVIEW_SCHEDULING) {
        var valid = (ctx.schedulingValid != null) ? ctx.schedulingValid : ctx.schedulingInWindow;
        return valid ? send('scheduling: a valid calendar slot was found') : hold('scheduling: no valid calendar slot (window/lead/buffer/conflict)');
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
