// src/Mailer.js — turn a Decision + Reply into Gmail actions. deps: { gmailAdapter, drive, config }

function makeMailer(deps) {
  var C = (typeof require !== 'undefined') ? require('./Contracts') : { ACTIONS: ACTIONS };
  var cfg = deps.config;

  function attachmentsFor(reply) {
    if (!reply.attachments || !reply.attachments.length) return [];
    return deps.drive.resolveAttachments(reply.attachments);
  }

  return {
    // act({ thread, decision, reply }) -> { sent, drafted }
    act: function (input) {
      var d = input.decision, reply = input.reply || { body: '', attachments: [] };
      var atts = attachmentsFor(reply);
      var result;

      var shouldSend = (d.action === C.ACTIONS.SEND || d.action === C.ACTIONS.COUNTER) && !cfg.dryRun;
      if (shouldSend) {
        result = deps.gmailAdapter.reply(input.thread, reply.body, atts, { dryRun: false });
        deps.gmailAdapter.applyLabel(input.thread, d.labelKey);
      } else if (d.action === C.ACTIONS.SEND || d.action === C.ACTIONS.COUNTER) {
        // dryRun: draft instead of send, surface to review
        result = deps.gmailAdapter.draftReply(input.thread, reply.body, atts);
        deps.gmailAdapter.applyLabel(input.thread, 'review');
      } else {
        // HOLD or GATE: always draft, label per decision
        result = deps.gmailAdapter.draftReply(input.thread, reply.body, atts);
        deps.gmailAdapter.applyLabel(input.thread, d.labelKey);
      }
      return result;
    },

    stall: function (input) {
      var atts = attachmentsFor(input.reply || {});
      var r = deps.gmailAdapter.draftReply(input.thread, input.reply.body, atts);
      deps.gmailAdapter.applyLabel(input.thread, 'review');
      return r;
    },
  };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { makeMailer };
}
