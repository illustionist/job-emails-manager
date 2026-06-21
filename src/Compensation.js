// src/Compensation.js — pure: decide whether an opportunity is paid hourly or annually,
// and select the matching base band (config.rate = hourly, config.salary = annual).

function makeCompensation() {
  function isAnnual(s) { return /annual|year|yr|salary|\bk\b/i.test(String(s || '')); }
  function isHourly(s) { return /hour|hr/i.test(String(s || '')); }

  return {
    // basisOf(extraction) -> 'hour' | 'year'
    basisOf: function (e) {
      e = e || {};
      if (e.compensationBasis) {
        if (isAnnual(e.compensationBasis)) return 'year';
        if (isHourly(e.compensationBasis)) return 'hour';
      }
      if (e.payRate && e.payRate.unit) {
        if (isAnnual(e.payRate.unit)) return 'year';
        if (isHourly(e.payRate.unit)) return 'hour';
      }
      if (e.contract === 'fte') return 'year';
      if (e.contract === 'contract') return 'hour';
      return 'hour';
    },

    // bandFor(config, basis) -> base band object
    bandFor: function (config, basis) {
      return basis === 'year' ? config.salary : config.rate;
    },
  };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { makeCompensation };
}
