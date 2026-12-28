const store = require('../../utils/store');
const readSubscriptions = require('../../utils/readSubscriptions');

Page({
  data: {
    count: 0,
    licenseText: '',
    version: '1.6.0',
  },

  onShow() {
    this.refresh();
  },

  refresh() {
    const subs = readSubscriptions();
    if (subs) this.setData({ count: subs.length });
  },

  toggleLicenses() {
    this.setData({ licenseText: this.data.licenseText ? '' : require('../../utils/brandLicenses') });
  },

  onExport() {
    // 自定义图标的本地临时路径在其他设备无效，备份只保留可迁移的字段
    const records = readSubscriptions();
    if (!records) return;
    const subs = records.map((sub) => {
      if (sub.iconId !== 'custom') return sub;
      return Object.assign({}, sub, { iconId: '', customIconPath: '' });
    });
    const payload = {
      app: '月费小账本',
      schemaVersion: 2,
      exportedAt: new Date().toISOString(),
      subscriptions: subs,
    };
    wx.setClipboardData({
      data: JSON.stringify(payload),
      success: () => {
        wx.showToast({
          title: '已复制 ' + subs.length + ' 条订阅',
          icon: 'success',
        });
      },
      fail: () => {
        wx.showToast({ title: '复制失败，请重试', icon: 'none' });
      },
    });
  },

  onImport() {
    wx.getClipboardData({
      success: (res) => {
        let parsed;
        try {
          parsed = JSON.parse(res.data);
        } catch (error) {
          wx.showToast({ title: '剪贴板里没有有效的备份数据', icon: 'none' });
          return;
        }
        const list = Array.isArray(parsed)
          ? parsed
          : parsed && Array.isArray(parsed.subscriptions)
            ? parsed.subscriptions
            : null;
        if (!list) {
          wx.showToast({ title: '备份格式不正确', icon: 'none' });
          return;
        }
        wx.showModal({
          title: '导入备份',
          content:
            '将用剪贴板中的 ' +
            list.length +
            ' 条订阅覆盖当前全部数据，是否继续？',
          confirmText: '覆盖导入',
          confirmColor: '#6C5CE7',
          success: (result) => {
            if (!result.confirm) return;
            const outcome = store.replaceAll(list);
            if (outcome.storageError) {
              wx.showToast({ title: outcome.storageError, icon: 'none' });
              return;
            }
            if (!outcome.ok) {
              const first = outcome.errors[0];
              const field = Object.keys(first.errors)[0];
              wx.showModal({
                title: '导入失败',
                content:
                  '第 ' +
                  (first.index + 1) +
                  ' 条数据不合法：' +
                  first.errors[field] +
                  '。当前数据未被改动。',
                showCancel: false,
              });
              return;
            }
            this.refresh();
            wx.showToast({
              title: '已导入 ' + outcome.count + ' 条',
              icon: 'success',
            });
          },
        });
      },
      fail: () => {
        wx.showToast({ title: '读取剪贴板失败', icon: 'none' });
      },
    });
  },

  onReset() {
    wx.showModal({
      title: '恢复示例数据',
      content: '当前全部订阅会被示例数据替换，是否继续？',
      confirmText: '恢复',
      confirmColor: '#6C5CE7',
      success: (result) => {
        if (!result.confirm) return;
        if (!store.resetToSeed()) {
          wx.showToast({ title: '本地存储写入失败，请重试', icon: 'none' });
          return;
        }
        this.refresh();
        wx.showToast({ title: '已恢复示例数据', icon: 'success' });
      },
    });
  },

  onClear() {
    wx.showModal({
      title: '清空全部订阅',
      content: '将删除所有订阅记录，且无法撤销。是否继续？',
      confirmText: '清空',
      confirmColor: '#E5484D',
      success: (result) => {
        if (!result.confirm) return;
        if (!store.clearAll()) {
          wx.showToast({ title: '本地存储写入失败，请重试', icon: 'none' });
          return;
        }
        this.refresh();
        wx.showToast({ title: '已清空', icon: 'success' });
      },
    });
  },
});
