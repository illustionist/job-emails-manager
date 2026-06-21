// src/Setup.js — pure setup plan + GAS install routines.

function planSetup(cfg) {
  var C = (typeof require !== 'undefined') ? require('./Contracts') : { SCHEMAS: SCHEMAS };
  return {
    labels: Object.keys(cfg.labels).map(function (k) { return cfg.labels[k]; }),
    tabs: Object.keys(C.SCHEMAS),
    triggerMinutes: 1,
  };
}

// ---------- GAS one-time install (run manually from the editor) ----------
function setup() {
  var cfg = CONFIG;
  var plan = planSetup(cfg);

  // 1. Labels
  plan.labels.forEach(function (name) { if (!GmailApp.getUserLabelByName(name)) GmailApp.createLabel(name); });

  // 2. Sheet tabs
  var ss = SpreadsheetApp.openById(cfg.sheetId);
  makeSheetStore({ spreadsheet: ss }).bootstrap();

  // 3. Profile seed from resume (PDF -> profile cache)
  try {
    var apiKey = PropertiesService.getScriptProperties().getProperty(cfg.anthropic.apiKeyProp);
    var claude = makeClaudeClient({ urlFetch: function (u, o) { return UrlFetchApp.fetch(u, o); }, apiKey: apiKey, config: cfg });
    var drive = makeDriveAdapter({ drive: DriveApp, config: cfg, claude: claude });
    var store = makeSheetStore({ spreadsheet: ss });
    drive.refreshProfile().then(function (rows) { rows.forEach(function (r) { store.upsert('Profile', 'key', r); }); });
  } catch (e) { Logger.log('Profile seed skipped: ' + e.message); }

  // 4. Trigger
  installTrigger();
  Logger.log('Setup complete. Labels, tabs, profile seeded; 1-min trigger installed.');
}

function installTrigger() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'run') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('run').timeBased().everyMinutes(1).create();
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { planSetup };
}
