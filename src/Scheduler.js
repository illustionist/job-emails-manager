// src/Scheduler.js — pure interview-slot validation.
// Rules: slot must be inside the configured weekly window (evaluated in the configured
// timezone), free of calendar conflicts, and — for technical interviews only — at least
// `technicalLeadHours` out and `technicalBufferMinutes` away from any other technical
// interview (tracked by this system OR a calendar event whose title looks like an interview).
// deps: { localParts? } — localParts(date, timezone) -> { day:'Mon', hhmm:'HH:mm' }.

function makeScheduler(deps) {
  deps = deps || {};
  var localParts = deps.localParts || defaultLocalParts;

  function defaultLocalParts(date, tz) {
    var fmt = new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false });
    var parts = fmt.formatToParts(date);
    var get = function (t) { var p = parts.find(function (x) { return x.type === t; }); return p ? p.value : ''; };
    var hh = get('hour'); if (hh === '24') hh = '00';
    return { day: get('weekday'), hhmm: hh + ':' + ('0' + get('minute')).slice(-2) };
  }

  function isTechnical(kind) { return String(kind || '').toLowerCase() === 'technical'; }

  function inWindow(date, config) {
    var tz = (config.calendar && config.calendar.timezone) || config.timeZone || 'UTC';
    var lp = localParts(date, tz);
    return (config.interviewWindows || []).some(function (w) {
      return w.day === lp.day && lp.hhmm >= w.start && lp.hhmm <= w.end;
    });
  }

  function overlaps(aStart, aEnd, bStart, bEnd) {
    return aStart < bEnd && bStart < aEnd;
  }

  // True when [pStart,pEnd) is NOT separated from [eStart,eEnd) by at least bufferMs.
  function tooClose(pStart, pEnd, eStart, eEnd, bufferMs) {
    var separated = (pStart.getTime() >= eEnd.getTime() + bufferMs) || (pEnd.getTime() <= eStart.getTime() - bufferMs);
    return !separated;
  }

  function titleLooksTechnical(title, keywords) {
    var t = String(title || '').toLowerCase();
    return (keywords || []).some(function (k) { return t.indexOf(String(k).toLowerCase()) !== -1; });
  }

  return {
    validate: function (input) {
      var config = input.config;
      var cal = config.calendar || {};
      var slots = input.proposedSlots || [];
      var technical = isTechnical(input.interviewKind);
      var slotMs = ((cal.slotMinutes || 60)) * 60 * 1000;
      var leadMs = (cal.technicalLeadHours || 0) * 60 * 60 * 1000;
      var bufferMs = (cal.technicalBufferMinutes || 0) * 60 * 1000;
      var now = input.now;

      if (!slots.length) return { ok: false, acceptedSlot: null, reason: 'no proposed times', perSlot: [] };

      var perSlot = slots.map(function (raw) {
        var pStart = new Date(raw);
        var pEnd = new Date(pStart.getTime() + slotMs);

        if (!inWindow(pStart, config)) return { slot: raw, ok: false, reason: 'outside preferred window' };

        var conflict = (input.calendarEvents || []).some(function (e) { return overlaps(pStart, pEnd, e.start, e.end); });
        if (conflict) return { slot: raw, ok: false, reason: 'calendar conflict (busy/overlap)' };

        if (technical) {
          if (now && pStart.getTime() < now.getTime() + leadMs) {
            return { slot: raw, ok: false, reason: 'technical interview needs ' + (cal.technicalLeadHours || 0) + 'h lead/advance time' };
          }
          var tracked = (input.trackedTechnical || []).some(function (e) { return tooClose(pStart, pEnd, new Date(e.start), new Date(e.end), bufferMs); });
          var calTech = (input.calendarEvents || []).filter(function (e) { return titleLooksTechnical(e.title, cal.technicalKeywords); })
            .some(function (e) { return tooClose(pStart, pEnd, e.start, e.end, bufferMs); });
          if (tracked || calTech) {
            return { slot: raw, ok: false, reason: 'within buffer (need 1h spacing/hour between technical interviews)' };
          }
        }

        return { slot: raw, ok: true, reason: 'valid' };
      });

      var first = perSlot.find(function (s) { return s.ok; });
      if (first) return { ok: true, acceptedSlot: first.slot, reason: 'valid', perSlot: perSlot };
      return { ok: false, acceptedSlot: null, reason: perSlot[0].reason, perSlot: perSlot };
    },
  };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { makeScheduler };
}
