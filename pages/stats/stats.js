const readSubscriptions = require('../../utils/readSubscriptions');
const S = require('../../utils/subscriptions');
const C = require('../../utils/catalog');

Page({
  data: {
    hasData: false,
    count: 0,
    monthlyText: '0',
    annualText: '0',
    avgText: '¥0',
    categories: [],
    ranking: [],
  },

  onShow() {
    this.refresh();
  },

  refresh() {
    const subs = readSubscriptions();
    if (!subs) return;
    const summary = S.summarize(subs);
    const activeCount = summary.ranking.length;
    const categories = summary.categoryBreakdown.map((item) => ({
      value: item.value,
      label: item.label,
      icon: item.icon,
      color: item.color,
      bg: item.bg,
      tone: item.value,
      monthlyText: S.formatNumber(item.monthly, 2),
      percentText: item.percent > 0 && item.percent < 0.5 ? '<1' : item.percent.toFixed(0),
      barWidth: Number(item.percent.toFixed(2)),
    }));
    const ranking = summary.ranking.slice(0, 5).map((item, index) => {
      const category = S.getCategory(item.category);
      const iconView = C.getIconView(
        item.iconId,
        item.customIconPath,
        category.icon
      );
      return {
        id: item.id,
        rank: index + 1,
        name: item.name,
        category: category.value,
        icon: category.icon,
        bg: category.bg,
        iconType: iconView.type,
        iconSrc: iconView.src,
        iconEmoji: iconView.emoji,
        monthlyText: S.formatCNY(item.monthly),
        periodText:
          S.formatMoney(item.amount, item.currency) +
          ' / ' +
          item.scheduleLabel,
      };
    });
    this.setData({
      hasData: subs.length > 0,
      count: summary.count,
      monthlyText: S.formatNumber(summary.monthlyTotal, 2),
      annualText: S.formatNumber(summary.annualTotal, 0),
      avgText: S.formatCNY(activeCount ? summary.monthlyTotal / activeCount : 0),
      categories,
      ranking,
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
