// src/Learner.js — harvest finalized skill answers from sent AI/Review threads into AnswerLibrary.
// deps: { store, claude, gmail (provides searchReviewSent()->[{threadId,text}]), now? }

function makeLearner(deps) {
  var store = deps.store;
  var now = deps.now || function () { return new Date().toISOString(); };

  return {
    run: function () {
      var threads = deps.gmail.searchReviewSent() || [];
      if (!threads.length) return Promise.resolve({ added: 0 });

      var added = 0;
      var chain = Promise.resolve();
      threads.forEach(function (t) {
        chain = chain.then(function () {
          return Promise.resolve(deps.claude.extractAnswers(t.text)).then(function (answers) {
            (answers || []).forEach(function (a) {
              store.upsert('AnswerLibrary', 'skill', {
                skill: String(a.skill).toLowerCase(), values: a.value, proficiency: a.proficiency || '',
                preferred_phrasing: a.value + (a.proficiency ? ', ' + a.proficiency : ''), source: 'learned:' + t.threadId, last_updated: now(),
              });
              added++;
            });
          });
        });
      });
      return chain.then(function () { return { added: added }; });
    },
  };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { makeLearner };
}
