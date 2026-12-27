const readSubscriptions = require('../../utils/readSubscriptions');
const S = require('../../utils/subscriptions');

Page({
  data: {
    selectedDate: '',
    selectedEvents: [],
    calendarYear: 0,
    calendarMonth: 0,
    calendarTitle: '',
    calendarSub: '',
    calendarWeekdays: [],
    calendarCells: [],
    calendarEventCount: 0,
    calendarIsCurrent: true,
  },

  onShow() {
    this.refresh();
  },

  onPullDownRefresh() {
    this.refresh();
    wx.stopPullDownRefresh();
  },

  refresh() {
    const now = new Date();
    const subs = readSubscriptions();
    if (!subs) return;
    const year = this.data.calendarYear || now.getFullYear();
    const month = this.data.calendarMonth || now.getMonth() + 1;
    this.setData(this.buildCalendar(subs, year, month, now));
  },

  buildCalendar(subs, year, month, now) {
    const calendar = S.buildMonthCalendar(subs, year, month, now);
    // 只将当前选中日期的完整明细发送到视图层。
    this._dayEvents = calendar.dayEvents;
    const selectedEvents = this._dayEvents[this.data.selectedDate] || [];
    const cells = calendar.cells.map((cell) => {
      if (cell.blank) return cell;
      return Object.assign({}, cell, {
        events: cell.events.map((event) =>
          Object.assign({}, event, { pillClass: 'ev-' + event.tone })
        ),
      });
    });
    const isCurrent =
      calendar.year === now.getFullYear() && calendar.month === now.getMonth() + 1;
    let calendarSub = '本月没有续费';
    if (calendar.eventCount > 0) {
      calendarSub = '本月 ' + calendar.eventCount + ' 笔扣费 / 续费';
    }
    return {
      selectedDate: selectedEvents.length ? this.data.selectedDate : '',
      selectedEvents,
      calendarYear: calendar.year,
      calendarMonth: calendar.month,
      calendarTitle: calendar.label,
      calendarSub,
      calendarWeekdays: calendar.weekdays,
      calendarCells: cells,
      calendarEventCount: calendar.eventCount,
      calendarIsCurrent: isCurrent,
    };
  },

  rebuildCalendar(year, month) {
    const subs = readSubscriptions();
    if (!subs) return;
    const now = new Date();
    this.setData(this.buildCalendar(subs, year, month, now));
  },

  goPrevMonth() {
    const year = this.data.calendarYear;
    const month = this.data.calendarMonth;
    if (month === 1) this.rebuildCalendar(year - 1, 12);
    else this.rebuildCalendar(year, month - 1);
  },

  goNextMonth() {
    const year = this.data.calendarYear;
    const month = this.data.calendarMonth;
    if (month === 12) this.rebuildCalendar(year + 1, 1);
    else this.rebuildCalendar(year, month + 1);
  },

  goCurrentMonth() {
    const now = new Date();
    this.rebuildCalendar(now.getFullYear(), now.getMonth() + 1);
  },

  showDay(event) {
    const selectedDate = event.currentTarget.dataset.date;
    const selectedEvents = this._dayEvents && this._dayEvents[selectedDate];
    if (selectedEvents) this.setData({ selectedDate, selectedEvents });
  },

  closeDay() {
    this.setData({ selectedDate: '', selectedEvents: [] });
  },

  goEdit(event) {
    wx.navigateTo({
      url: '/pages/edit/edit?id=' + event.currentTarget.dataset.id,
    });
  },
});
