// src/Classifier.js — recruiter gate + structured extraction. deps: { claude }

function makeClassifier(deps) {
  var Fp = (typeof require !== 'undefined') ? require('./Fingerprint') : { buildFingerprint: buildFingerprint };

  return {
    process: function (message) {
      return Promise.resolve(deps.claude.isRecruiter(message)).then(function (isRec) {
        if (!isRec) return { recruiter: false };
        return Promise.resolve(deps.claude.classify(message)).then(function (extraction) {
          extraction.fingerprint = Fp.buildFingerprint(extraction);
          return { recruiter: true, extraction: extraction };
        });
      });
    },
  };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { makeClassifier };
}
