// src/MatrixFiller.js — fill inline-matrix rows: AnswerLibrary -> Profile -> unresolved.

function makeMatrixFiller() {
  function norm(s) { return String(s || '').trim().toLowerCase(); }
  function tokens(s) { return norm(s).split(/[^a-z0-9]+/).filter(Boolean); }

  function fuzzyFind(skill, library, keyName, valName) {
    var st = tokens(skill);
    var best = null, bestScore = 0;
    library.forEach(function (entry) {
      var et = tokens(entry[keyName]);
      var inter = st.filter(function (x) { return et.indexOf(x) !== -1; }).length;
      var score = inter / Math.max(1, Math.min(st.length, et.length));
      if (score > bestScore) { bestScore = score; best = entry; }
    });
    return bestScore >= 0.5 ? { entry: best, score: bestScore } : null;
  }

  return {
    // { rows:[{skill}], answerLibrary:[{skill,preferred_phrasing}], profile:[{section,key,value}] }
    fill: function (input) {
      var filled = input.rows.map(function (row) {
        var fromLib = fuzzyFind(row.skill, input.answerLibrary || [], 'skill', 'preferred_phrasing');
        if (fromLib) return { skill: row.skill, value: fromLib.entry.preferred_phrasing || fromLib.entry.values, source: 'answer-library', resolved: true };
        var profileSkills = (input.profile || []).filter(function (p) { return p.section === 'skill'; });
        var fromProfile = fuzzyFind(row.skill, profileSkills, 'key', 'value');
        if (fromProfile) return { skill: row.skill, value: fromProfile.entry.value, source: 'profile', resolved: true };
        return { skill: row.skill, value: '', source: 'unresolved', resolved: false };
      });
      var unresolved = filled.filter(function (r) { return !r.resolved; });
      var fullyCovered = filled.length > 0 && filled.every(function (r) { return r.source === 'answer-library'; });
      return { filled: filled, unresolved: unresolved, fullyCovered: fullyCovered };
    },
  };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { makeMatrixFiller };
}
