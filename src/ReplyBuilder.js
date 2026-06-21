// src/ReplyBuilder.js — compose reply body + attachment keys + optional inline matrix table.
// Returns { body:string, attachments:string[] } where attachments are keys ('resume'|'id').

function makeReplyBuilder() {
  var C = (typeof require !== 'undefined') ? require('./Contracts') : { TYPES: TYPES, ACTIONS: ACTIONS };
  var CO = (typeof require !== 'undefined') ? require('./Compensation') : { makeCompensation: makeCompensation };
  var compensation = CO.makeCompensation();

  function sign(cfg) { return '\n\nBest,\n' + cfg.name + '\n' + cfg.bioLine; }

  function withCommas(n) { return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }

  function matrixTable(filled) {
    var lines = ['Skill | Response', '----- | --------'];
    filled.forEach(function (r) { lines.push(r.skill + ' | ' + (r.value || '(to confirm)')); });
    return lines.join('\n');
  }

  return {
    build: function (input) {
      var e = input.extraction, cfg = input.config, d = input.decision;
      // A decision may override the reply type (e.g. a C2C ask-for-details becomes a decline).
      var t = (d && d.replyType) || e.type, body = '', attachments = [];
      var basis = compensation.basisOf(e); // 'hour' | 'year'
      var isC2cOnly = (e.employmentTypes || []).map(function (s) { return String(s).toLowerCase(); }).some(function (s) { return s.indexOf('c2c') !== -1; })
        && !(e.employmentTypes || []).some(function (s) { var x = String(s).toLowerCase(); return x.indexOf('w2') !== -1 || x.indexOf('1099') !== -1; });

      if (t === C.TYPES.POLITE_DECLINE && isC2cOnly) {
        body = 'Thanks for thinking of me. I can only engage on a W2 or 1099 basis (not Corp-to-Corp), so I\'ll have to pass on this one — but please keep me in mind for W2/1099 roles that match my stack.';
      } else if (t === C.TYPES.RATE_INQUIRY) {
        // Disclose-first: ask the recruiter for their number; never reveal ours.
        var what = (basis === 'year') ? 'base salary range budgeted' : 'rate range budgeted';
        body = 'This looks like a strong fit for my profile' + (basis === 'year' ? '' : '') + '. Before we go further, could you share the ' + what + ' for this role? I want to make sure we\'re aligned.';
      } else if (t === C.TYPES.EMAIL_NOT_CALL || (e.wantsCall && t !== C.TYPES.INTERVIEW_SCHEDULING && t !== C.TYPES.POLITE_DECLINE && t !== C.TYPES.RATE_INQUIRY)) {
        body = 'Thanks for reaching out about the ' + (e.role || 'role') + '. ' + cfg.phoneBoundaryWording;
      } else if (t === C.TYPES.ASK_FOR_DETAILS) {
        // Opener: attach resume AND ask them to disclose the salary/rate first.
        body = "This is a good fit for my profile — I've attached my resume. Could you share the salary or rate for this role, along with the end client, contract length, and whether it's fully remote?";
        attachments.push('resume');
      } else if (t === C.TYPES.POLITE_DECLINE) {
        body = "Thanks for thinking of me. This one isn't the right fit right now, but please keep me in mind for future roles that match my stack.";
      } else if (t === C.TYPES.SALARY_NEGOTIATION && d.action === C.ACTIONS.COUNTER) {
        if (basis === 'year') {
          body = 'Thanks for the details. For this role my base salary target is $' + withCommas(d.counterRate) + ' (plus standard benefits). I\'m flexible on bonus structure, but I\'d want the base to land there.';
        } else {
          body = 'Thanks for the details. Given the scope, my rate for this would be $' + withCommas(d.counterRate) + '/' + (cfg.rate.unit || 'hour') + '. Happy to move quickly if that works on your end.';
        }
      } else if (t === C.TYPES.SKILL_MATRIX) {
        body = "Here are my responses to the skills matrix:\n\n" + matrixTable((input.matrix && input.matrix.filled) || []);
      } else if (t === C.TYPES.ID_REQUEST) {
        body = "As requested, attaching my ID and resume for verification.";
        attachments.push('resume', 'id');
      } else if (t === C.TYPES.INTERVIEW_SCHEDULING) {
        body = 'That works — I can do one of my standard windows. Please send a calendar invite and I will confirm.';
      } else {
        body = 'Thanks for the note — I will review and follow up shortly.';
      }

      // Resume attaches on explicit request even outside ask-for-details.
      if (e.type !== C.TYPES.ASK_FOR_DETAILS && /resume|cv/i.test(e.role || '') && attachments.indexOf('resume') === -1) {
        attachments.push('resume');
      }

      return { body: body + sign(cfg), attachments: attachments };
    },

    buildStall: function (input) {
      var cfg = input.config;
      return { body: "Thanks — I'm still very interested and weighing a couple of timing details. Let's stay in touch and I'll circle back shortly." + sign(cfg), attachments: [] };
    },
  };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { makeReplyBuilder };
}
