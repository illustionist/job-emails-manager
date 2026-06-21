// src/Config.js
// EDIT THIS BLOCK to configure the system. Ships in dryRun (drafts everything, sends nothing).

var CONFIG = {
  name: 'Christian Ceballos',
  bioLine: 'Senior Java/Cloud engineer available for contract roles.',
  criteria: { titles: ['java developer', 'backend engineer'], stack: ['java', 'spring', 'aws'], remoteOnly: true, contractTypes: ['contract'], locations: ['remote', 'us'] },
  rate: { floor: 70, target: 85, ceiling: 95, maxAutoRounds: 3, currency: 'USD', unit: 'hour' },
  interviewWindows: [{ day: 'Tue', start: '09:00', end: '12:00' }, { day: 'Thu', start: '13:00', end: '16:00' }],
  phoneBoundaryWording: "I'm heads-down on a delivery and best reached by email right now — happy to cover everything in writing.",
  drive: { resumeFolderId: 'PUT_RESUME_FOLDER_ID', resumeFileId: 'PUT_RESUME_FILE_ID', idFileId: 'PUT_ID_FILE_ID' },
  confidenceThreshold: 0.8,
  priorityWeights: { rate: 0.4, closeness: 0.4, fit: 0.2 },
  dryRun: true,
  labels: { processed: 'AI/Processed', sent: 'AI/Sent', review: 'AI/Review', gate: 'AI/Gate', ignored: 'AI/Ignored' },
  sheetId: 'PUT_SPREADSHEET_ID',
  anthropic: { apiKeyProp: 'ANTHROPIC_API_KEY', classifyModel: 'claude-haiku-4-5-20251001', judgeModel: 'claude-opus-4-8', maxTokens: 1500 },
};

function validateConfig(cfg) {
  var errors = [];
  if (!cfg.name) errors.push('name is required');
  if (!cfg.rate || cfg.rate.floor >= cfg.rate.ceiling) errors.push('rate.floor must be < rate.ceiling');
  if (cfg.rate && (cfg.rate.target < cfg.rate.floor || cfg.rate.target > cfg.rate.ceiling)) errors.push('rate.target must be within [floor, ceiling]');
  if (!cfg.rate || cfg.rate.maxAutoRounds < 1) errors.push('rate.maxAutoRounds must be >= 1');
  var needLabels = ['processed', 'sent', 'review', 'gate', 'ignored'];
  needLabels.forEach(function (k) { if (!cfg.labels || !cfg.labels[k]) errors.push('labels.' + k + ' is required'); });
  if (!cfg.sheetId || /^PUT_/.test(cfg.sheetId)) errors.push('sheetId must be set');
  var w = cfg.priorityWeights || {};
  var sum = (w.rate || 0) + (w.closeness || 0) + (w.fit || 0);
  if (Math.abs(sum - 1) > 1e-6) errors.push('priorityWeights must sum to 1 (got ' + sum + ')');
  if (typeof cfg.confidenceThreshold !== 'number' || cfg.confidenceThreshold < 0 || cfg.confidenceThreshold > 1) errors.push('confidenceThreshold must be 0..1');
  return { ok: errors.length === 0, errors: errors };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { CONFIG, validateConfig };
}
