// src/GmailAdapter.js — Gmail IO. deps: { gmail (GmailApp), config }

function makeGmailAdapter(deps) {
  var gmail = deps.gmail, cfg = deps.config;
  var lastQuery = '';

  function labelByKey(key) {
    var name = cfg.labels[key];
    return gmail.getUserLabelByName(name) || gmail.createLabel(name);
  }
  function emailOf(from) {
    var m = /<([^>]+)>/.exec(from);
    return (m ? m[1] : from).trim().toLowerCase();
  }

  return {
    _lastQuery: function () { return lastQuery; },

    ingest: function () {
      lastQuery = 'is:unread in:inbox -label:"' + cfg.labels.processed + '"';
      return gmail.search(lastQuery);
    },

    normalizeMessage: function (msg) {
      var thread = msg.getThread();
      var from = msg.getFrom();
      return {
        messageId: msg.getId(), threadId: thread.getId(), from: from, fromEmail: emailOf(from),
        subject: msg.getSubject(), body: msg.getPlainBody(), date: msg.getDate(), _msg: msg, _thread: thread,
      };
    },

    applyLabel: function (thread, key) { thread.addLabel(labelByKey(key)); },
    removeLabel: function (thread, key) { thread.removeLabel(labelByKey(key)); },
    markRead: function (msg) { if (msg.markRead) msg.markRead(); },

    // reply(thread, body, attachments[], {dryRun}) -> {sent, drafted}
    reply: function (thread, body, attachments, opts) {
      var options = attachments && attachments.length ? { attachments: attachments } : {};
      if (opts && opts.dryRun) { thread.createDraftReply(body, options); return { sent: false, drafted: true }; }
      thread.reply(body, options); return { sent: true, drafted: false };
    },

    draftReply: function (thread, body, attachments) {
      var options = attachments && attachments.length ? { attachments: attachments } : {};
      thread.createDraftReply(body, options); return { sent: false, drafted: true };
    },
  };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { makeGmailAdapter };
}
