// src/Main.js — orchestration. buildPipeline(deps) is unit-testable; GAS entry points wire real services.

function buildPipeline(deps) {
  var C = (typeof require !== 'undefined') ? require('./Contracts') : { TYPES: TYPES, ACTIONS: ACTIONS, STAGES: STAGES, CLUSTER_TYPES: CLUSTER_TYPES };
  var cfg = deps.config, store = deps.store;

  function log(entry) { try { store.log(entry); } catch (e) { /* never let logging crash a run */ } }

  function vendorFromMessage(message, cluster) {
    var existing = (cluster.vendors || []).filter(function (v) { return v.recruiterEmail === message.fromEmail; })[0];
    if (existing) return existing;
    return {
      vendorId: 'V' + (cluster.vendors ? cluster.vendors.length + 1 : 1), clusterId: cluster.clusterId,
      org: message.from.replace(/<.*>/, '').trim() || message.fromEmail, recruiter: message.from.replace(/<.*>/, '').trim(),
      recruiterEmail: message.fromEmail, threadId: message.threadId, currentRate: null, rounds: 0,
      stallState: 'active', stage: C.STAGES.NEW, rtrStatus: '',
    };
  }

  function stageFor(decision, extraction) {
    if (decision.action === C.ACTIONS.GATE) return C.STAGES.GATE_PENDING;
    if (decision.action === C.ACTIONS.COUNTER) return C.STAGES.NEGOTIATION;
    if (extraction.type === C.TYPES.INTERVIEW_SCHEDULING) return C.STAGES.INTERVIEW;
    if (extraction.type === C.TYPES.ASK_FOR_DETAILS) return C.STAGES.DETAILS;
    return C.STAGES.SCREENING;
  }

  function processMessage(message, thread) {
    return deps.classifier.process(message).then(function (cls) {
      if (!cls.recruiter) {
        deps.gmailAdapter.applyLabel(thread, 'ignored');
        deps.gmailAdapter.applyLabel(thread, 'processed');
        log({ messageId: message.messageId, threadId: message.threadId, component: 'Classifier', action: 'ignore', status: 'ok' });
        return;
      }
      var extraction = cls.extraction;
      var existingClusters = store.readTable('Opportunities'); // lightweight; real impl hydrates vendors below
      return deps.clusterer.matchOrCreate(extraction, hydrateClusters(existingClusters)).then(function (cr) {
        var cluster = cr.cluster;
        var vendor = vendorFromMessage(message, cluster);
        if (!cluster.vendors) cluster.vendors = [];
        if (cluster.vendors.indexOf(vendor) === -1 && !cluster.vendors.some(function (v) { return v.recruiterEmail === vendor.recruiterEmail; })) cluster.vendors.push(vendor);

        // Matrix coverage (only when relevant) to inform the rules.
        var coveragePromise = Promise.resolve({ fullyCovered: false, filled: [] });
        if (extraction.type === C.TYPES.SKILL_MATRIX) {
          coveragePromise = Promise.resolve(deps.claude.extractMatrixRows(message)).then(function (rows) {
            return deps.matrixFiller.fill({ rows: rows, answerLibrary: store.readTable('AnswerLibrary'), profile: store.readTable('Profile') });
          });
        }

        return coveragePromise.then(function (coverage) {
          var schedulingInWindow = isInWindow(message.date); // conservative; refine per config
          var decision = deps.rulesEngine.decide({
            extraction: extraction, cluster: cluster, vendor: vendor, config: cfg,
            matrixFullyCovered: coverage.fullyCovered, schedulingInWindow: schedulingInWindow,
          });

          // Vendor-competition: stall trailing vendors (keep warm) — handled when leader known.
          var reply = deps.replyBuilder.build({ decision: decision, extraction: extraction, config: cfg, matrix: coverage });

          if (decision.action === C.ACTIONS.GATE) {
            cluster.pendingGate = decision.gateType;
            deps.gateManager.openGate({ thread: thread, cluster: cluster, gateType: decision.gateType });
            deps.mailer.act({ thread: thread, decision: decision, reply: reply });
          } else {
            deps.mailer.act({ thread: thread, decision: decision, reply: reply });
          }

          if (decision.action === C.ACTIONS.COUNTER) vendor.rounds = (vendor.rounds || 0) + 1;
          if (extraction.payRate) vendor.currentRate = extraction.payRate.amount;

          deps.pipelineUpdater.update({ cluster: cluster, vendor: vendor, extraction: extraction, stage: stageFor(decision, extraction), nextAction: decision.reason });
          deps.gmailAdapter.applyLabel(thread, 'processed');
          deps.gmailAdapter.markRead(message._msg || message);
          log({ messageId: message.messageId, threadId: message.threadId, component: 'RulesEngine', action: decision.action, detail: decision.reason, status: 'ok' });
        });
      });
    }).catch(function (err) {
      // On any failure: hold the thread for human review, log, do not crash the batch.
      try { deps.gmailAdapter.applyLabel(thread, 'review'); deps.gmailAdapter.applyLabel(thread, 'processed'); } catch (e) {}
      log({ messageId: message.messageId, threadId: message.threadId, component: 'Main', action: 'error', detail: String(err && err.message || err), status: 'error' });
    });
  }

  function hydrateClusters(oppRows) {
    var vendors = store.readTable('Vendors');
    return oppRows.map(function (o) {
      return Object.assign({}, o, { vendors: vendors.filter(function (v) { return v.clusterId === o.clusterId; }) });
    });
  }

  function isInWindow(date) {
    var days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    var day = days[date.getDay()];
    var hhmm = ('0' + date.getHours()).slice(-2) + ':' + ('0' + date.getMinutes()).slice(-2);
    return (cfg.interviewWindows || []).some(function (w) { return w.day === day && hhmm >= w.start && hhmm <= w.end; });
  }

  return {
    run: function () {
      var resolved = [];
      try { resolved = deps.gateManager.resolveGates(); } catch (e) { log({ component: 'GateManager', action: 'resolve-error', detail: String(e.message), status: 'error' }); }
      resolved.forEach(function (r) { log({ component: 'GateManager', action: 'gate-resolved', detail: r.gateType + ' ' + r.clusterId + '/' + r.vendorId, status: 'ok' }); });

      var threads = deps.gmailAdapter.ingest() || [];
      var chain = Promise.resolve();
      threads.forEach(function (thread) {
        var messages = thread.getMessages();
        var msg = messages[messages.length - 1]; // newest message
        var normal = deps.gmailAdapter.normalizeMessage(msg);
        normal._thread = thread;
        chain = chain.then(function () { return processMessage(normal, thread); });
      });
      return chain;
    },
  };
}

// ---------- GAS entry points (no-ops under Node) ----------
function run() {
  var cfg = CONFIG;
  var check = validateConfig(cfg);
  if (!check.ok) { Logger.log('CONFIG invalid: ' + check.errors.join('; ')); return; }
  var apiKey = PropertiesService.getScriptProperties().getProperty(cfg.anthropic.apiKeyProp);
  var ss = SpreadsheetApp.openById(cfg.sheetId);
  var store = makeSheetStore({ spreadsheet: ss });
  var claude = makeClaudeClient({ urlFetch: function (u, o) { return UrlFetchApp.fetch(u, o); }, apiKey: apiKey, config: cfg });
  var gmailAdapter = makeGmailAdapter({ gmail: GmailApp, config: cfg });
  var drive = makeDriveAdapter({ drive: DriveApp, config: cfg, claude: claude });
  var pipeline = buildPipeline({
    config: cfg, store: store, gmailAdapter: gmailAdapter, drive: drive, claude: claude,
    classifier: makeClassifier({ claude: claude }),
    clusterer: makeClusterer({ claude: claude, newId: function () { return 'C' + Utilities.getUuid().slice(0, 8); } }),
    rulesEngine: makeRulesEngine({ negotiator: makeNegotiator() }),
    replyBuilder: makeReplyBuilder(),
    matrixFiller: makeMatrixFiller(),
    pipelineUpdater: makePipelineUpdater({ store: store, scorer: makePriorityScorer(), config: cfg }),
    gateManager: makeGateManager({ store: store, gmailAdapter: gmailAdapter, config: cfg }),
    mailer: makeMailer({ gmailAdapter: gmailAdapter, drive: drive, config: cfg }),
  });
  pipeline.run();

  // Learning pass.
  var learner = makeLearner({ store: store, claude: claude, gmail: { searchReviewSent: function () { return reviewSentThreads(cfg); } } });
  learner.run();
}

function reviewSentThreads(cfg) {
  var label = cfg.labels.review;
  var threads = GmailApp.search('label:"' + label + '"');
  return threads.map(function (t) {
    return { threadId: t.getId(), text: t.getMessages().map(function (m) { return m.getPlainBody(); }).join('\n---\n') };
  });
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { buildPipeline };
}
