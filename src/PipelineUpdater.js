// src/PipelineUpdater.js — persist cluster/vendor state + recompute pipeline rows.
// deps: { store, scorer, config, now? }

function makePipelineUpdater(deps) {
  var C = (typeof require !== 'undefined') ? require('./Contracts') : { STAGES: STAGES };
  var CO = (typeof require !== 'undefined') ? require('./Compensation') : { makeCompensation: makeCompensation };
  var store = deps.store, scorer = deps.scorer, cfg = deps.config;
  var compensation = deps.compensation || CO.makeCompensation();
  var now = deps.now || function () { return new Date().toISOString(); };

  function pipelineRowId(clusterId, vendorId) { return clusterId + '::' + vendorId; }

  return {
    update: function (input) {
      var cluster = input.cluster, vendor = input.vendor, e = input.extraction, stage = input.stage;
      var rate = (e.payRate && e.payRate.amount) != null ? e.payRate.amount : vendor.currentRate;
      var basis = compensation.basisOf(e); // 'hour' | 'year'

      store.upsert('Opportunities', 'clusterId', {
        clusterId: cluster.clusterId, type: cluster.type, endClient: cluster.endClient, role: cluster.role,
        location: cluster.location, reqId: cluster.reqId, leaderVendorId: cluster.leaderVendorId || '',
        pendingGate: cluster.pendingGate || '', decision: cluster.decision || '', createdAt: cluster.createdAt || now(), updatedAt: now(),
      });

      store.upsert('Vendors', 'vendorId', {
        vendorId: vendor.vendorId, clusterId: cluster.clusterId, org: vendor.org, recruiter: vendor.recruiter,
        recruiterEmail: vendor.recruiterEmail, threadId: vendor.threadId, currentRate: rate != null ? rate : '',
        rounds: vendor.rounds || 0, stallState: vendor.stallState || 'active', stage: stage,
        rtrStatus: vendor.rtrStatus || '', lastActivity: now(),
      });

      // Recompute leader = highest currentRate among active vendors.
      var vendors = store.readTable('Vendors').filter(function (v) { return v.clusterId === cluster.clusterId; });
      var leader = vendors.reduce(function (best, v) {
        var r = Number(v.currentRate) || -1;
        return (!best || r > (Number(best.currentRate) || -1)) ? v : best;
      }, null);
      if (leader) store.setCell('Opportunities', 'clusterId', cluster.clusterId, 'leaderVendorId', leader.vendorId);

      // Upsert one pipeline row per vendor, with fresh priority score.
      var rowKey = pipelineRowId(cluster.clusterId, vendor.vendorId);
      var priority = scorer.score({ rate: Number(rate), basis: basis, stage: stage, fitScore: e.fitScore }, cfg);
      store.upsert('Pipeline', 'clusterId', {
        clusterId: rowKey, endClient: cluster.endClient, role: cluster.role, vendor: vendor.org, recruiter: vendor.recruiter,
        currentRate: rate != null ? rate : '', basis: basis, contract: e.contract || '', stage: stage, rtrStatus: vendor.rtrStatus || '',
        fitScore: e.fitScore, leader: leader && leader.vendorId === vendor.vendorId, lastActivity: now(),
        priorityScore: priority, pendingGate: cluster.pendingGate || '', decision: '', nextAction: input.nextAction || '',
      });
      return { priority: priority, leaderVendorId: leader ? leader.vendorId : null };
    },
  };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { makePipelineUpdater };
}
