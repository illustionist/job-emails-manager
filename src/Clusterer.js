// src/Clusterer.js — match an extraction to a cluster or create one; classify cluster type.
// deps: { claude: {judgeSameReq(extraction, cluster)->Promise<bool>}, newId: ()=>string, autoMatch, fuzzyLow }

function makeClusterer(deps) {
  var Fp = (typeof require !== 'undefined') ? require('./Fingerprint') : { buildFingerprint: buildFingerprint, similarity: similarity };
  var C = (typeof require !== 'undefined') ? require('./Contracts') : { CLUSTER_TYPES: CLUSTER_TYPES };
  var autoMatch = deps.autoMatch != null ? deps.autoMatch : 0.85;
  var fuzzyLow = deps.fuzzyLow != null ? deps.fuzzyLow : 0.5;

  function clusterFingerprint(cluster) {
    return cluster.fingerprint || { endClient: norm(cluster.endClient), roleTitle: norm(cluster.role), location: norm(cluster.location), reqId: cluster.reqId || '', jdKeywords: [] };
  }
  function norm(s) { return String(s || '').trim().toLowerCase(); }

  function classifyType(cluster, org) {
    var orgs = (cluster.vendors || []).map(function (v) { return norm(v.org); });
    if (orgs.length === 0) return C.CLUSTER_TYPES.NEW;
    var sameOrg = orgs.indexOf(norm(org)) !== -1;
    return sameOrg ? C.CLUSTER_TYPES.SAME_ORG : C.CLUSTER_TYPES.VENDOR_COMPETITION;
  }

  function newCluster(extraction) {
    var fp = Fp.buildFingerprint(extraction);
    return {
      clusterId: deps.newId(), type: C.CLUSTER_TYPES.NEW,
      endClient: extraction.endClient || '', role: extraction.role || '', location: extraction.location || '',
      reqId: fp.reqId, fingerprint: fp, leaderVendorId: null, pendingGate: null, decision: '', vendors: [],
    };
  }

  return {
    matchOrCreate: function (extraction, existingClusters) {
      var fp = Fp.buildFingerprint(extraction);
      var scored = (existingClusters || []).map(function (c) {
        return { cluster: c, score: Fp.similarity(fp, clusterFingerprint(c)) };
      }).sort(function (a, b) { return b.score - a.score; });

      var best = scored[0];
      if (!best || best.score < fuzzyLow) {
        return Promise.resolve({ cluster: newCluster(extraction), isNew: true, score: best ? best.score : 0 });
      }
      var decide = best.score >= autoMatch ? Promise.resolve(true) : deps.claude.judgeSameReq(extraction, best.cluster);
      return decide.then(function (sameReq) {
        if (!sameReq) return { cluster: newCluster(extraction), isNew: true, score: best.score };
        var joined = Object.assign({}, best.cluster);
        joined.type = classifyType(joined, extraction.company);
        return { cluster: joined, isNew: false, score: best.score };
      });
    },
  };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { makeClusterer };
}
