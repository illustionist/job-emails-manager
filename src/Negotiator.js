// src/Negotiator.js — pure: produce a counter rate or signal a hold. No IO.

function makeNegotiator() {
  return {
    // { offered:number|null, vendor:{rounds:number}, rate:{floor,target,ceiling,maxAutoRounds} }
    counter: function (input) {
      var offered = input.offered;
      var rounds = (input.vendor && input.vendor.rounds) || 0;
      var rate = input.rate;

      if (offered == null) {
        // Opening move: get the recruiter to disclose their number first — never reveal ours.
        return { withinBand: true, atOrAboveTarget: false, askForNumber: true, counterRate: null, reason: 'opening: ask recruiter to disclose their number first' };
      }
      if (offered < rate.floor) {
        return { withinBand: false, atOrAboveTarget: false, counterRate: null, reason: 'offer ' + offered + ' below rateFloor ' + rate.floor };
      }
      if (rounds >= rate.maxAutoRounds) {
        return { withinBand: false, atOrAboveTarget: offered >= rate.target, counterRate: null, reason: 'maxAutoRounds (' + rate.maxAutoRounds + ') reached' };
      }
      if (offered >= rate.target) {
        // Good enough to auto-counter? No — meeting target is a strong outcome; surface for acceptance gate downstream.
        return { withinBand: true, atOrAboveTarget: true, counterRate: offered, reason: 'offer meets/exceeds target' };
      }
      // Below target, above floor: counter halfway toward ceiling, capped at ceiling, never below current offer.
      var proposed = Math.min(rate.ceiling, Math.max(offered, Math.round((offered + rate.ceiling) / 2)));
      return { withinBand: true, atOrAboveTarget: false, counterRate: proposed, reason: 'counter toward ceiling' };
    },
  };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { makeNegotiator };
}
