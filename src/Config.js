// src/Config.js
// EDIT THIS BLOCK to configure the system. Ships in dryRun (drafts everything, sends nothing).

var CONFIG = {
  name: 'Christian Ceballos',
  bioLine: 'Senior Principal architect in Data, AI, Analytics and Java/Cloud engineering available for contractot fulltime roles.',
  criteria: { titles: ['AI architect', 'Principal architect', 'Data architect', 'Agentic AI architect'], stack: ['AI','Agents','Gen AI','GCP','Azure','data','Vertex AI','databricks','AI Studio','Claude','Gemini','OpenAI','python','golang','rust','java', 'spring', 'aws'], remoteOnly: true, contractTypes: ['contract', 'fulltime', 'part time'], locations: ['remote', 'us'] },
  // W2 base rate band (hourly contract roles). Other employment types scale this band, see `employment`.
  rate: { floor: 80, target: 100, ceiling: 130, maxAutoRounds: 3, currency: 'USD', unit: 'hour' },
  // Annual BASE-salary band (FTE roles), "+ benefits". Negotiation targets base; bonus is secondary.
  salary: { floor: 185000, target: 235000, ceiling: 300000, maxAutoRounds: 3, currency: 'USD', unit: 'year' },
  // Employment types: W2 base, 1099 = base x1.25, C2C not workable (auto-declined).
  employment: {
    types: {
      w2: { allowed: true, multiplier: 1 },
      '1099': { allowed: true, multiplier: 1.25 },
      c2c: { allowed: false, multiplier: null },
    },
    prefer: ['w2', '1099'],
  },
  // Interview availability: Mon-Fri 11:30-18:00, evaluated in the calendar timezone.
  interviewWindows: [
    { day: 'Mon', start: '11:30', end: '18:00' },
    { day: 'Tue', start: '11:30', end: '18:00' },
    { day: 'Wed', start: '11:30', end: '18:00' },
    { day: 'Thu', start: '11:30', end: '18:00' },
    { day: 'Fri', start: '11:30', end: '18:00' },
  ],
  // Calendar validation for interview scheduling.
  calendar: {
    id: 'primary',                 // 'primary' = default calendar, or a calendar id
    timezone: 'America/New_York',  // windows are interpreted in this zone (ET)
    slotMinutes: 60,               // assumed interview duration for conflict checks
    technicalLeadHours: 24,        // technical interviews need >=24h notice
    technicalBufferMinutes: 60,    // >=1h spacing between technical interviews
    technicalKeywords: ['technical', 'interview', 'coding', 'tech screen', 'panel'],
  },
  phoneBoundaryWording: "I'm heads-down on a delivery and best reached by email right now — happy to cover everything in writing.",
  drive: { resumeFolderId: 'PUT_RESUME_FOLDER_ID', resumeFileId: 'PUT_RESUME_FILE_ID', idFileId: 'PUT_ID_FILE_ID' },
  confidenceThreshold: 0.8,
  priorityWeights: { rate: 0.4, closeness: 0.4, fit: 0.2 },
  dryRun: true,
  labels: { processed: 'AI/Processed', sent: 'AI/Sent', review: 'AI/Review', gate: 'AI/Gate', ignored: 'AI/Ignored' },
  sheetId: 'PUT_SPREADSHEET_ID',
  // apiKeyProp is the NAME of a Script Property holding the key — NOT the key itself.
  // Set it in Apps Script: Project Settings -> Script Properties -> ANTHROPIC_API_KEY.
  anthropic: { apiKeyProp: 'ANTHROPIC_API_KEY', classifyModel: 'claude-haiku-4-5-20251001', judgeModel: 'claude-opus-4-8', maxTokens: 1500 },
};

function validateConfig(cfg) {
  var errors = [];
  if (!cfg.name) errors.push('name is required');
  if (!cfg.rate || cfg.rate.floor >= cfg.rate.ceiling) errors.push('rate.floor must be < rate.ceiling');
  if (cfg.rate && (cfg.rate.target < cfg.rate.floor || cfg.rate.target > cfg.rate.ceiling)) errors.push('rate.target must be within [floor, ceiling]');
  if (!cfg.rate || cfg.rate.maxAutoRounds < 1) errors.push('rate.maxAutoRounds must be >= 1');
  if (!cfg.salary || cfg.salary.floor >= cfg.salary.ceiling) errors.push('salary.floor must be < salary.ceiling (annual band)');
  if (cfg.salary && (cfg.salary.target < cfg.salary.floor || cfg.salary.target > cfg.salary.ceiling)) errors.push('salary.target must be within [floor, ceiling]');
  var needLabels = ['processed', 'sent', 'review', 'gate', 'ignored'];
  needLabels.forEach(function (k) { if (!cfg.labels || !cfg.labels[k]) errors.push('labels.' + k + ' is required'); });
  if (!cfg.sheetId || /^PUT_/.test(cfg.sheetId)) errors.push('sheetId must be set');
  var w = cfg.priorityWeights || {};
  var sum = (w.rate || 0) + (w.closeness || 0) + (w.fit || 0);
  if (Math.abs(sum - 1) > 1e-6) errors.push('priorityWeights must sum to 1 (got ' + sum + ')');
  if (typeof cfg.confidenceThreshold !== 'number' || cfg.confidenceThreshold < 0 || cfg.confidenceThreshold > 1) errors.push('confidenceThreshold must be 0..1');
  if (!cfg.employment || !cfg.employment.types || !cfg.employment.types.w2) errors.push('employment.types.w2 is required');
  if (!cfg.calendar) {
    errors.push('calendar config is required');
  } else {
    if (typeof cfg.calendar.technicalLeadHours !== 'number') errors.push('calendar.technicalLeadHours must be a number');
    if (typeof cfg.calendar.technicalBufferMinutes !== 'number') errors.push('calendar.technicalBufferMinutes must be a number');
  }
  (cfg.interviewWindows || []).forEach(function (w) {
    if (!(w.start < w.end)) errors.push('interviewWindows: ' + w.day + ' start must be before end');
  });
  return { ok: errors.length === 0, errors: errors };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { CONFIG, validateConfig };
}
