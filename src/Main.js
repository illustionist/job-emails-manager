// src/Main.js — orchestration. buildPipeline(deps) is unit-testable; GAS entry points wire real services.

function buildPipeline(deps) {
  var C = (typeof require !== 'undefined') ? require('./Contracts') : { TYPES: TYPES, ACTIONS: ACTIONS, STAGES: STAGES, CLUSTER_TYPES: CLUSTER_TYPES, INTERVIEW_KINDS: INTERVIEW_KINDS };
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
          // Calendar-validated scheduling (only for interview-scheduling emails).
          var sched = { ok: undefined, acceptedSlot: null };
          if (extraction.type === C.TYPES.INTERVIEW_SCHEDULING) {
            sched = validateScheduling(extraction);
          }

          var decision = deps.rulesEngine.decide({
            extraction: extraction, cluster: cluster, vendor: vendor, config: cfg,
            matrixFullyCovered: coverage.fullyCovered, schedulingValid: sched.ok,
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

          // Record an accepted technical interview so future buffer checks can space against it.
          if (decision.action === C.ACTIONS.SEND && extraction.type === C.TYPES.INTERVIEW_SCHEDULING
            && extraction.interviewKind === C.INTERVIEW_KINDS.TECHNICAL && sched.acceptedSlot) {
            recordInterview(cluster, vendor, sched.acceptedSlot);
          }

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

  function nowDate() { return deps.now ? deps.now() : new Date(); }

  function validateScheduling(extraction) {
    var now = nowDate();
    var horizon = new Date(now.getTime() + 60 * 24 * 60 * 60 * 1000); // look ahead 60 days
    var calendarEvents = deps.calendarAdapter ? deps.calendarAdapter.getEvents(now, horizon) : [];
    var trackedTechnical = store.readTable('Interviews')
      .filter(function (r) { return r.kind === C.INTERVIEW_KINDS.TECHNICAL && r.status !== 'cancelled'; })
      .map(function (r) { return { start: new Date(r.slotStart), end: new Date(r.slotEnd) }; });
    return deps.scheduler.validate({
      proposedSlots: extraction.proposedSlots || [], interviewKind: extraction.interviewKind,
      now: now, config: cfg, calendarEvents: calendarEvents, trackedTechnical: trackedTechnical,
    });
  }

  function recordInterview(cluster, vendor, acceptedSlot) {
    var start = new Date(acceptedSlot);
    var end = new Date(start.getTime() + ((cfg.calendar && cfg.calendar.slotMinutes) || 60) * 60 * 1000);
    store.append('Interviews', {
      interviewId: deps.newId ? deps.newId() : 'I' + start.getTime(),
      clusterId: cluster.clusterId, vendorId: vendor.vendorId, kind: C.INTERVIEW_KINDS.TECHNICAL,
      slotStart: start.toISOString(), slotEnd: end.toISOString(), status: 'scheduled',
      createdAt: nowDate().toISOString(),
    });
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
  var calendarAdapter = makeCalendarAdapter({ calendarApp: CalendarApp, config: cfg });
  // localParts converts a Date to {day,hhmm} in the configured timezone using GAS formatting.
  var scheduler = makeScheduler({ localParts: function (date, tz) {
    var s = Utilities.formatDate(date, tz, 'EEE HH:mm'); var p = s.split(' ');
    return { day: p[0], hhmm: p[1] };
  } });
  var pipeline = buildPipeline({
    config: cfg, store: store, gmailAdapter: gmailAdapter, drive: drive, claude: claude,
    now: function () { return new Date(); },
    newId: function () { return 'I' + Utilities.getUuid().slice(0, 8); },
    classifier: makeClassifier({ claude: claude }),
    clusterer: makeClusterer({ claude: claude, newId: function () { return 'C' + Utilities.getUuid().slice(0, 8); } }),
    rulesEngine: makeRulesEngine({ negotiator: makeNegotiator() }),
    replyBuilder: makeReplyBuilder(),
    matrixFiller: makeMatrixFiller(),
    scheduler: scheduler,
    calendarAdapter: calendarAdapter,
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
