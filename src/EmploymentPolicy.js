// src/EmploymentPolicy.js — pure: decide whether an offered employment type is workable
// and what the effective rate band is. W2 = base band; 1099 = base band * multiplier;
// C2C = not workable (cannot be taken).

function makeEmploymentPolicy() {
  function normalizeType(raw) {
    var s = String(raw || '').trim().toLowerCase();
    if (!s) return '';
    if (s.indexOf('c2c') !== -1 || s.indexOf('corp to corp') !== -1 || s.indexOf('corp-to-corp') !== -1) return 'c2c';
    if (s.indexOf('1099') !== -1) return '1099';
    if (s.replace(/[^a-z0-9]/g, '').indexOf('w2') !== -1) return 'w2';
    return s;
  }

  function scaleBand(rate, mult) {
    var m = (mult == null) ? 1 : mult;
    return {
      floor: rate.floor * m,
      target: rate.target * m,
      ceiling: rate.ceiling * m,
      maxAutoRounds: rate.maxAutoRounds,
      currency: rate.currency,
      unit: rate.unit,
    };
  }

  return {
    // { employmentTypes:[string], config, baseBand? } -> { allowed, chosenType, band, reason }
    // baseBand defaults to the hourly rate band; pass config.salary for annual roles.
    resolve: function (input) {
      var baseBand = input.baseBand || input.config.rate;
      var emp = input.config.employment;
      var types = emp.types || {};
      var prefer = emp.prefer || Object.keys(types);

      function isAllowed(t) { return !!(types[t] && types[t].allowed); }

      var offered = (input.employmentTypes || []).map(normalizeType).filter(Boolean);

      var candidates;
      if (offered.length === 0) {
        // Unknown employment type: assume the first preferred allowed type is on the table.
        candidates = prefer.filter(isAllowed);
      } else {
        candidates = offered.filter(isAllowed);
      }

      if (candidates.length === 0) {
        var offeredLabel = offered.length ? offered.join('/') : 'none';
        return { allowed: false, chosenType: null, band: null, reason: 'no workable employment type (offered: ' + offeredLabel + ')' };
      }

      var chosen = null;
      for (var i = 0; i < prefer.length; i++) {
        if (candidates.indexOf(prefer[i]) !== -1) { chosen = prefer[i]; break; }
      }
      if (!chosen) chosen = candidates[0];

      var band = scaleBand(baseBand, types[chosen].multiplier);
      return { allowed: true, chosenType: chosen, band: band, reason: 'chose ' + chosen };
    },
  };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { makeEmploymentPolicy };
}
