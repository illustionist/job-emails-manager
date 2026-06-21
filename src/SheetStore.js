// src/SheetStore.js — generic header-keyed tab IO over a spreadsheet. deps: { spreadsheet, now? }

function makeSheetStore(deps) {
  var C = (typeof require !== 'undefined') ? require('./Contracts') : { SCHEMAS: SCHEMAS };
  var ss = deps.spreadsheet;
  var now = deps.now || function () { return new Date().toISOString(); };

  function sheet(tab) {
    var s = ss.getSheetByName(tab);
    if (!s) throw new Error('Missing tab: ' + tab + ' (run bootstrap)');
    return s;
  }
  function headers(tab) { return C.SCHEMAS[tab]; }

  function rowToObj(headerArr, row) {
    var o = {};
    headerArr.forEach(function (h, i) { o[h] = row[i]; });
    return o;
  }
  function objToRow(headerArr, obj) {
    return headerArr.map(function (h) { return obj[h] != null ? obj[h] : ''; });
  }

  return {
    bootstrap: function () {
      Object.keys(C.SCHEMAS).forEach(function (tab) {
        var s = ss.getSheetByName(tab) || ss.insertSheet(tab);
        var data = s.getDataRange().getValues();
        if (!data.length || String(data[0][0] || '') === '') {
          s.appendRow(C.SCHEMAS[tab]);
        }
      });
    },

    readTable: function (tab) {
      var data = sheet(tab).getDataRange().getValues();
      var h = headers(tab);
      return data.slice(1).filter(function (r) { return r.join('') !== ''; }).map(function (r) { return rowToObj(h, r); });
    },

    append: function (tab, obj) {
      sheet(tab).appendRow(objToRow(headers(tab), obj));
    },

    upsert: function (tab, keyField, obj) {
      var s = sheet(tab), h = headers(tab);
      var keyIdx = h.indexOf(keyField);
      var data = s.getDataRange().getValues();
      for (var r = 1; r < data.length; r++) {
        if (String(data[r][keyIdx]) === String(obj[keyField])) {
          s.getRange(r + 1, 1, 1, h.length).setValues([objToRow(h, Object.assign(rowToObj(h, data[r]), obj))]);
          return { updated: true, row: r + 1 };
        }
      }
      s.appendRow(objToRow(h, obj));
      return { updated: false };
    },

    setCell: function (tab, keyField, keyValue, field, value) {
      var s = sheet(tab), h = headers(tab);
      var keyIdx = h.indexOf(keyField), colIdx = h.indexOf(field);
      var data = s.getDataRange().getValues();
      for (var r = 1; r < data.length; r++) {
        if (String(data[r][keyIdx]) === String(keyValue)) { s.getRange(r + 1, colIdx + 1).setValue(value); return true; }
      }
      return false;
    },

    log: function (entry) {
      this.append('Log', { timestamp: now(), messageId: entry.messageId || '', threadId: entry.threadId || '', component: entry.component || '', action: entry.action || '', detail: entry.detail || '', status: entry.status || 'ok' });
    },
  };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { makeSheetStore };
}
