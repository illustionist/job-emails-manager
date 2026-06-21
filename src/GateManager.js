// src/GateManager.js — surface gates (AI/Gate label + pendingGate) and resolve them from Pipeline decision cells.
// deps: { store, gmailAdapter, config, now? }

function makeGateManager(deps) {
  var C = (typeof require !== 'undefined') ? require('./Contracts') : { GATE_TYPES: GATE_TYPES, DECISION_KEYWORDS: DECISION_KEYWORDS };
  var store = deps.store;
  var now = deps.now || function () { return new Date().toISOString(); };

  function splitRowKey(rowKey) {
    var parts = String(rowKey).split('::');
    return { clusterId: parts[0], vendorId: parts[1] || '' };
  }

  return {
    openGate: function (input) {
      var cluster = input.cluster;
      store.upsert('Opportunities', 'clusterId', { clusterId: cluster.clusterId, type: cluster.type, endClient: cluster.endClient, role: cluster.role, pendingGate: input.gateType, updatedAt: now() });
      if (input.thread) deps.gmailAdapter.applyLabel(input.thread, 'gate');
      return { clusterId: cluster.clusterId, gateType: input.gateType };
    },

    // Scan Pipeline rows; any with pendingGate + a recognized decision keyword resolves the cluster gate.
    resolveGates: function () {
      var rows = store.readTable('Pipeline');
      var resolved = [];
      rows.forEach(function (row) {
        if (!row.pendingGate) return;
        var keyword = String(row.decision || '').trim().toUpperCase();
        if (!keyword) return;
        var gateType = C.DECISION_KEYWORDS[keyword];
        if (!gateType || gateType !== row.pendingGate) return; // keyword must match the open gate type
        var ids = splitRowKey(row.clusterId);
        // Clear gate on the cluster + pipeline row.
        store.setCell('Opportunities', 'clusterId', ids.clusterId, 'pendingGate', '');
        store.setCell('Opportunities', 'clusterId', ids.clusterId, 'decision', keyword);
        store.setCell('Pipeline', 'clusterId', row.clusterId, 'pendingGate', '');
        resolved.push({ clusterId: ids.clusterId, vendorId: ids.vendorId, gateType: gateType, keyword: keyword });
      });
      return resolved;
    },
  };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { makeGateManager };
}
