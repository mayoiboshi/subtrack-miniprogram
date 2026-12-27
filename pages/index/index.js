const readSubscriptions = require('../../utils/readSubscriptions');
const S = require('../../utils/subscriptions');
const C = require('../../utils/catalog');

const ALL_CATEGORY = { value: 'all', label: '全部', icon: '🗂️' };

function iconFields(sub) {
  const category = S.getCategory(sub.category);
  const view = C.getIconView(sub.iconId, sub.customIconPath, category.icon);
  return {
    tone: category.value,
    icon: category.icon,
    iconType: view.type,
    iconSrc: view.src,
    iconEmoji: view.emoji,
  };
}

Page({
  data: {
    summary: {
      count: 0,
      monthlyTotalText: '0',
      annualTotalText: '0',
      upcomingCount: 0,
      dueSoonCount: 0,
      activeTrialCount: 0,
    },
    upcoming: [],
    all: [],
    filtered: [],
    categories: [ALL_CATEGORY].concat(S.CATEGORIES),
    activeCategory: 'all',
    hasAny: false,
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
    const summary = S.summarize(subs, now);
    const all = this.buildRows(subs, now);
    const active = this.data.activeCategory;
    const annualTotalText = S.formatNumber(summary.annualTotal, 0);
    this.setData({
      hasAny: subs.length > 0,
      summary: {
        count: summary.count,
        monthlyTotalText: S.formatNumber(summary.monthlyTotal, 2),
        annualTotalText,
        upcomingCount: summary.upcomingCount,
        dueSoonCount: summary.dueSoonCount,
        activeTrialCount: summary.activeTrialCount || 0,
      },
      upcoming: this.buildUpcoming(summary.upcoming),
      all,
      filtered: this.filterRows(all, active),
    });
  },

  buildUpcoming(list) {
    return list.map((item) => {
      const icon = iconFields(item);
      let daysText = item.days + ' 天后';
      if (item.days === 0) daysText = '今天续费';
      else if (item.days === 1) daysText = '明天续费';
      if (item.trialActive) {
        daysText =
          item.days === 0 ? '今天试用结束' : '试用 ' + item.days + ' 天后结束';
      } else if (item.trialCharge) {
        daysText =
          item.days === 0
            ? '今天试用扣费'
            : item.days === 1
              ? '明天试用扣费'
              : item.days + ' 天后试用扣费';
      }
      let cycleText = item.autoRenew ? '自动续费' : '手动续费';
      if (!item.autoRenew && S.getCycle(item.cycle).value === 'once' && !item.trialActive) {
        cycleText = '一次性买断';
      }
      if (item.trialCharge) cycleText = '低价试用';
      return Object.assign({}, icon, {
        id: item.id,
        name: item.name,
        daysText,
        urgent: item.days <= 3,
        dateText: S.formatShortDateTime(item.next, item.timeZone),
        amountText: S.formatMoney(item.amount, item.currency),
        cycleText: cycleText + ' · ' + item.scheduleLabel,
        autoRenew: item.autoRenew,
        trialActive: item.trialActive === true,
        trialCharge: item.trialCharge === true,
      });
    });
  },

  buildRows(subs, now = new Date()) {
    const rows = subs.map((sub) => {
      const category = S.getCategory(sub.category);
      const schedule = S.getSchedule(sub);
      const timeZone = S.resolveTimeZone(sub);
      const next = S.nextRenewal(sub, now);
      const icon = iconFields(sub);
      const parts = [category.label, schedule.label];
      const inTrial = S.isInTrial(sub, now);
      const trialCharge = next ? S.isTrialCharge(sub, next) : false;
      let dueTag = '';
      if (next) {
        parts.push(
          (inTrial ? '试用至 ' : trialCharge ? '试用扣费 ' : '下次 ') +
            S.formatShortDateTime(next, timeZone)
        );
        const days = S.daysUntil(next, now, timeZone);
        if (days >= 0 && days <= 7) {
          if (inTrial) {
            dueTag = days === 0 ? '今天试用结束' : '试用 ' + days + ' 天后结束';
          } else if (trialCharge) {
            dueTag = days === 0 ? '今天试用扣费' : days + ' 天后试用扣费';
          } else {
            dueTag = days === 0 ? '今天续费' : days + ' 天后续费';
          }
        }
      } else if (schedule.recurring) {
        parts.push('续费日待定');
      } else {
        parts.push('无续费日');
      }
      return Object.assign({}, icon, {
        id: sub.id,
        name: sub.name,
        category: sub.category,
        meta: parts.join(' · '),
        amountText: S.formatMoney(sub.amount, sub.currency),
        monthlyText: schedule.months
          ? '月均 ' + S.formatCNY(S.monthlyCost(sub))
          : '不计入月均',
        dueTag,
        nextTime: next ? next.getTime() : Number.MAX_SAFE_INTEGER,
      });
    });
    rows.sort((a, b) => a.nextTime - b.nextTime);
    return rows;
  },

  filterRows(rows, active) {
    if (active === 'all') return rows;
    return rows.filter((row) => row.category === active);
  },

  onCategoryTap(event) {
    const value = event.currentTarget.dataset.value;
    this.setData({
      activeCategory: value,
      filtered: this.filterRows(this.data.all, value),
    });
  },

  goAdd() {
    wx.navigateTo({ url: '/pages/edit/edit' });
  },

  goEdit(event) {
    wx.navigateTo({
      url: '/pages/edit/edit?id=' + event.currentTarget.dataset.id,
    });
  },
});
