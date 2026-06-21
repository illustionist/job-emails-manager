// src/CalendarAdapter.js — thin wrapper over CalendarApp. deps: { calendarApp, config }

function makeCalendarAdapter(deps) {
  var cfg = deps.config;

  function calendar() {
    var id = (cfg.calendar && cfg.calendar.id) || 'primary';
    return id === 'primary' ? deps.calendarApp.getDefaultCalendar() : deps.calendarApp.getCalendarById(id);
  }

  return {
    // getEvents(start, end) -> [{ start: Date, end: Date, title: string }]
    getEvents: function (start, end) {
      var events = calendar().getEvents(start, end) || [];
      return events.map(function (ev) {
        return { start: ev.getStartTime(), end: ev.getEndTime(), title: ev.getTitle() };
      });
    },
  };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { makeCalendarAdapter };
}
