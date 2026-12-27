const store = require('./store');

// 读取失败时保留现有视图，禁止用空数组继续导出。
module.exports = function readSubscriptions() {
  try {
    return store.getAll();
  } catch (error) {
    wx.showToast({ title: error.message, icon: 'none' });
    return null;
  }
};
