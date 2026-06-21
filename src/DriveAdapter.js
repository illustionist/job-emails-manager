// src/DriveAdapter.js — resume/ID fetch + resume->profile parse. deps: { drive (DriveApp), config, claude? }

function makeDriveAdapter(deps) {
  var drive = deps.drive, cfg = deps.config;

  function fileBlob(id, label) {
    if (!id || /^PUT_/.test(id)) throw new Error('Missing ' + label + ' file id in config');
    try { return drive.getFileById(id).getBlob(); }
    catch (e) { throw new Error('Cannot read ' + label + ' file (' + id + '): ' + e.message); }
  }

  return {
    getResumeBlob: function () { return fileBlob(cfg.drive.resumeFileId, 'resume'); },
    getIdBlob: function () { return fileBlob(cfg.drive.idFileId, 'id'); },

    resolveAttachments: function (keys) {
      var self = this;
      return (keys || []).map(function (k) {
        if (k === 'resume') return self.getResumeBlob();
        if (k === 'id') return self.getIdBlob();
        throw new Error('Unknown attachment key: ' + k);
      });
    },

    refreshProfile: function () {
      if (!deps.claude) throw new Error('claude dependency required to refresh profile');
      var text = drive.getFileById(cfg.drive.resumeFileId).getBlob().getDataAsString();
      return Promise.resolve(deps.claude.parseResume(text)).then(function (parsed) {
        var rows = [{ section: 'summary', key: 'summary', value: parsed.summary || '' }];
        (parsed.skills || []).forEach(function (s) { rows.push({ section: 'skill', key: s.key, value: s.value }); });
        return rows;
      });
    },
  };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { makeDriveAdapter };
}
