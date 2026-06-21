// test/matrixFiller.test.js
const { makeMatrixFiller } = require('../src/MatrixFiller');
const F = require('./fixtures');

const profileRows = [{ section: 'skill', key: 'spring', value: '7 years' }];

test('fills rows from Answer Library first, then profile, marking unresolved', () => {
  const filler = makeMatrixFiller();
  const rows = [{ skill: 'Java' }, { skill: 'Spring' }, { skill: 'Kubernetes' }];
  const res = filler.fill({ rows, answerLibrary: F.answerLibrary, profile: profileRows });
  const bySkill = Object.fromEntries(res.filled.map((r) => [r.skill.toLowerCase(), r]));
  expect(bySkill.java.value).toBe('8 years, expert');
  expect(bySkill.java.source).toBe('answer-library');
  expect(bySkill.spring.source).toBe('profile');
  expect(bySkill.kubernetes.resolved).toBe(false);
});

test('fuzzy-matches skill names (aws cloud -> aws)', () => {
  const filler = makeMatrixFiller();
  const res = filler.fill({ rows: [{ skill: 'AWS Cloud' }], answerLibrary: F.answerLibrary, profile: [] });
  expect(res.filled[0].resolved).toBe(true);
  expect(res.filled[0].source).toBe('answer-library');
});

test('fullyCovered is true only when every row resolved from answer library', () => {
  const filler = makeMatrixFiller();
  const all = filler.fill({ rows: [{ skill: 'Java' }, { skill: 'AWS' }], answerLibrary: F.answerLibrary, profile: [] });
  expect(all.fullyCovered).toBe(true);
  const partial = filler.fill({ rows: [{ skill: 'Java' }, { skill: 'Spring' }], answerLibrary: F.answerLibrary, profile: profileRows });
  expect(partial.fullyCovered).toBe(false); // spring came from profile, not answer library
});
