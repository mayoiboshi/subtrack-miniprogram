const test = require('node:test');
const assert = require('node:assert/strict');

const memory = new Map();
const harness = {
  toasts: [],
  modals: [],
  navigations: [],
  navTitle: '',
  clipboard: '',
  clipboardFail: false,
  calendars: [],
  savedFiles: [],
  removedFiles: [],
  chooseMediaPath: '/tmp/custom-icon.png',
  modalConfirm: true,
  lastApp: null,
  lastPage: null,
};

function clone(value) {
  return value === undefined ? undefined : JSON.parse(JSON.stringify(value));
}

global.wx = {
  getStorageSync(key) {
    return memory.has(key) ? clone(memory.get(key)) : '';
  },
  setStorageSync(key, value) {
    memory.set(key, clone(value));
  },
  showToast(options) {
    harness.toasts.push(options);
  },
  showModal(options) {
    harness.modals.push(options);
    if (typeof options.success === 'function') {
      options.success({
        confirm: harness.modalConfirm,
        cancel: !harness.modalConfirm,
      });
    }
  },
  navigateTo(options) {
    harness.navigations.push(options.url);
  },
  navigateBack() {
    harness.navigations.push('BACK');
  },
  setNavigationBarTitle(options) {
    harness.navTitle = options.title;
  },
  stopPullDownRefresh() {},
  setClipboardData(options) {
    harness.clipboard = options.data;
    if (options.success) options.success();
  },
  getClipboardData(options) {
    if (harness.clipboardFail) {
      if (options.fail) options.fail({ errMsg: 'getClipboardData:fail' });
      return;
    }
    options.success({ data: harness.clipboard });
  },
  addPhoneCalendar(options) {
    harness.calendars.push(options);
    if (options.success) options.success();
  },
  saveFile(options) {
    harness.savedFiles.push(options.tempFilePath);
    const savedFilePath = 'wxfile://store_' + harness.savedFiles.length + '.png';
    if (options.success) options.success({ savedFilePath });
  },
  removeSavedFile(options) {
    harness.removedFiles.push(options.filePath);
    if (options.success) options.success({});
  },
  chooseMedia(options) {
    if (options.success) {
      options.success({ tempFiles: [{ tempFilePath: harness.chooseMediaPath }] });
    }
  },
};

global.App = (config) => {
  harness.lastApp = config;
};
global.Page = (config) => {
  harness.lastPage = config;
};

const S = require('../utils/subscriptions');
const store = require('../utils/store');
const TZ = require('../utils/timezone');

function inputEvent(value) {
  return { detail: { value } };
}

function tapEvent(value) {
  return { currentTarget: { dataset: { value } } };
}

function loadPage(modulePath) {
  const resolved = require.resolve(modulePath);
  delete require.cache[resolved];
  require(resolved);
  const config = harness.lastPage;
  const instance = { data: clone(config.data || {}) };
  Object.keys(config).forEach((key) => {
    if (key === 'data') return;
    instance[key] =
      typeof config[key] === 'function' ? config[key].bind(instance) : config[key];
  });
  instance.setData = function setData(patch, callback) {
    Object.keys(patch).forEach((keyPath) => {
      const parts = keyPath.split('.');
      let cursor = instance.data;
      for (let i = 0; i < parts.length - 1; i += 1) {
        if (cursor[parts[i]] === null || typeof cursor[parts[i]] !== 'object') {
          cursor[parts[i]] = {};
        }
        cursor = cursor[parts[i]];
      }
      cursor[parts[parts.length - 1]] = patch[keyPath];
    });
    if (typeof callback === 'function') callback();
  };
  return instance;
}

test.beforeEach(() => {
  memory.clear();
  harness.toasts = [];
  harness.modals = [];
  harness.navigations = [];
  harness.navTitle = '';
  harness.clipboard = '';
  harness.clipboardFail = false;
  harness.calendars = [];
  harness.savedFiles = [];
  harness.removedFiles = [];
  harness.chooseMediaPath = '/tmp/custom-icon.png';
  harness.modalConfirm = true;
  harness.lastPage = null;
});

test('app.onLaunch 首次启动灌入 6 条示例数据', () => {
  require('../app.js');
  assert.ok(harness.lastApp);
  harness.lastApp.onLaunch();
  assert.equal(store.getAll().length, 6);
});

test('首页 onShow：汇总月均 ¥275.12、即将续费卡片与分类筛选', () => {
  store.resetToSeed();
  const page = loadPage('../pages/index/index');
  page.onShow();
  assert.equal(page.data.hasAny, true);
  assert.equal(page.data.summary.count, 6);
  assert.equal(page.data.summary.monthlyTotalText, '275.12');
  assert.equal(page.data.summary.annualTotalText, '3,301');
  assert.equal(page.data.summary.upcomingCount, 5);
  assert.equal(page.data.upcoming.length, 5);
  assert.equal(page.data.all.length, 6);
  assert.equal(page.data.filtered.length, 6);
  const first = page.data.upcoming[0];
  assert.equal(first.name, 'ChatGPT Plus');
  assert.equal(first.amountText, '$20');
  assert.ok(/天后|续费/.test(first.daysText));

  page.onCategoryTap(tapEvent('ai'));
  assert.equal(page.data.activeCategory, 'ai');
  assert.equal(page.data.filtered.length, 1);
  assert.equal(page.data.filtered[0].name, 'ChatGPT Plus');
  page.onCategoryTap(tapEvent('reading'));
  assert.equal(page.data.filtered.length, 0);
  page.onCategoryTap(tapEvent('all'));
  assert.equal(page.data.filtered.length, 6);

  page.goAdd();
  page.goEdit({ currentTarget: { dataset: { id: 'seed_notion' } } });
  assert.deepEqual(harness.navigations, [
    '/pages/edit/edit',
    '/pages/edit/edit?id=seed_notion',
  ]);
  page.onPullDownRefresh();
});

test('编辑页新增：外币按汇率自动折算，人民币金额只读且随原币金额实时重算', async () => {
  store.clearAll();
  const page = loadPage('../pages/edit/edit');
  page.onLoad({});
  assert.equal(page.data.isEdit, false);
  assert.equal(page.data.form.startDate, S.formatDate(new Date()));

  page.onSave();
  assert.equal(store.getAll().length, 0);
  assert.ok(page.data.errors.name);
  assert.ok(page.data.errors.amount);
  assert.ok(page.data.errors.startDate === undefined);

  page.onNameInput(inputEvent('ChatGPT Plus'));
  page.onCategoryTap(tapEvent('ai'));
  page.onAmountInput(inputEvent('20'));
  page.onCurrencyChange(inputEvent('1'));
  assert.equal(page.data.form.currency, 'USD');
  assert.equal(page.data.currencySymbol, '$');
  assert.equal(page.data.exchangeLoading, true);
  assert.equal(page.data.exchangeStatus, '正在获取最新汇率…');
  assert.equal(typeof page.onCnyInput, 'undefined');
  page.onSave();
  assert.equal(store.getAll().length, 0);
  assert.ok(page.data.errors.cnyAmount);

  await page._rateReady;
  assert.equal(page.data.exchangeLoading, false);
  assert.equal(page.data.form.exchangeRate, 6.704);
  assert.equal(page.data.form.exchangeRateSource, 'fallback');
  assert.equal(page.data.exchangeRateText, '1 USD = 6.704 CNY');
  assert.equal(page.data.exchangeStatus, '内置参考汇率 · 2026-12-24');
  assert.equal(page.data.convertedCny, '134.08');
  assert.equal(page.data.form.cnyAmount, '134.08');
  assert.equal(page.data.previewMonthly, '¥134.08');

  page.onAmountInput(inputEvent('25'));
  assert.equal(page.data.convertedCny, '167.6');
  assert.equal(page.data.form.cnyAmount, '167.6');
  assert.equal(page.data.previewMonthly, '¥167.6');
  page.onAmountInput(inputEvent('20'));
  assert.equal(page.data.convertedCny, '134.08');

  page.onCycleTap(tapEvent('monthly'));
  page.onAutoRenewChange(inputEvent(true));
  page.onNoteInput(inputEvent('家庭组'));
  assert.equal(page.data.previewMonthly, '¥134.08');
  page.onSave();

  const all = store.getAll();
  assert.equal(all.length, 1);
  assert.equal(all[0].name, 'ChatGPT Plus');
  assert.equal(all[0].category, 'ai');
  assert.equal(all[0].amount, 20);
  assert.equal(all[0].currency, 'USD');
  assert.equal(all[0].cnyAmount, 134.08);
  assert.equal(all[0].exchangeRate, 6.704);
  assert.equal(all[0].exchangeRateDate, '2026-12-24');
  assert.equal(all[0].exchangeRateSource, 'fallback');
  assert.equal(all[0].cycle, 'monthly');
  assert.equal(all[0].autoRenew, true);
  assert.equal(all[0].note, '家庭组');
});

test('编辑页回填外币：按保存汇率或旧记录反推汇率自动重算，不提供手填入口', () => {
  store.resetToSeed();
  const seeded = loadPage('../pages/edit/edit');
  seeded.onLoad({ id: 'seed_chatgpt' });
  assert.equal(seeded.data.form.currency, 'USD');
  assert.equal(seeded.data.form.exchangeRate, '6.704');
  assert.equal(seeded.data.form.exchangeRateSource, 'fallback');
  assert.equal(seeded.data.exchangeStatus, '内置参考汇率 · 2026-12-24');
  assert.equal(seeded.data.exchangeRateText, '1 USD = 6.704 CNY');
  assert.equal(seeded.data.convertedCny, '134.08');
  assert.equal(seeded.data.form.cnyAmount, '134.08');
  assert.equal(seeded.data.previewMonthly, '¥134.08');
  seeded.onAmountInput(inputEvent('30'));
  assert.equal(seeded.data.convertedCny, '201.12');
  assert.equal(seeded.data.form.cnyAmount, '201.12');

  store.clearAll();
  const legacy = store.save(
    {
      name: '旧版美元订阅',
      category: 'software',
      amount: '20',
      currency: 'USD',
      cnyAmount: '145',
      cycle: 'monthly',
      startDate: '2026-01-01',
      autoRenew: true,
      note: '',
    },
    null
  );
  assert.equal(legacy.exchangeRate, 7.25);
  assert.equal(legacy.exchangeRateSource, 'legacy');
  const page = loadPage('../pages/edit/edit');
  page.onLoad({ id: legacy.id });
  assert.equal(page.data.form.exchangeRate, '7.25');
  assert.equal(page.data.form.exchangeRateSource, 'legacy');
  assert.equal(page.data.exchangeRateText, '1 USD = 7.25 CNY');
  assert.ok(page.data.exchangeStatus.startsWith('历史折算汇率'));
  assert.equal(page.data.convertedCny, '145');
  assert.equal(page.data.previewMonthly, '¥145');

  page.onAmountInput(inputEvent('30'));
  assert.equal(page.data.convertedCny, '217.5');
  page.onSave();
  const saved = store.getById(legacy.id);
  assert.equal(saved.cnyAmount, 217.5);
  assert.equal(saved.exchangeRate, 7.25);
});

test('编辑页新增：巴西雷亚尔、土耳其里拉与低面值币种按兜底汇率折算并可保存', async () => {
  store.clearAll();
  const page = loadPage('../pages/edit/edit');
  page.onLoad({});
  assert.equal(page.data.currencyLabels.length, 30);
  assert.ok(page.data.currencyLabels.includes('巴西雷亚尔 BRL'));
  assert.ok(page.data.currencyLabels.includes('土耳其里拉 TRY'));
  assert.equal(
    page.exchangeSourceLabel('live', '2026-12-24', true, 'safe+frankfurter'),
    '官方中间价 + 参考汇率 · 2026-12-24'
  );
  assert.equal(
    page.exchangeSourceLabel('cache', '2026-12-24', true, 'safe+frankfurter'),
    '官方中间价 + 参考汇率 · 缓存 · 2026-12-24'
  );

  page.onNameInput(inputEvent('巴西流媒体年费'));
  page.onCategoryTap(tapEvent('video'));
  page.onAmountInput(inputEvent('100'));
  page.onCycleTap(tapEvent('yearly'));

  const indexOf = (code) => S.CURRENCIES.findIndex((item) => item.value === code);
  page.onCurrencyChange(inputEvent(String(indexOf('BRL'))));
  await page._rateReady;
  assert.equal(page.data.form.currency, 'BRL');
  assert.equal(page.data.currencySymbol, 'R$');
  assert.equal(page.data.form.exchangeRate, 1.182313);
  assert.equal(page.data.exchangeRateText, '1 BRL = 1.1823 CNY');
  assert.equal(page.data.convertedCny, '118.23');
  assert.equal(page.data.form.cnyAmount, '118.23');
  assert.equal(page.data.exchangeStatus, '内置参考汇率 · 2026-12-24');

  page.onCurrencyChange(inputEvent(String(indexOf('TRY'))));
  await page._rateReady;
  assert.equal(page.data.form.currency, 'TRY');
  assert.equal(page.data.currencySymbol, '₺');
  assert.equal(page.data.form.exchangeRate, 0.129984);
  assert.equal(page.data.exchangeRateText, '1 TRY = 0.13 CNY');
  assert.equal(page.data.convertedCny, '13');

  page.onAmountInput(inputEvent('100000'));
  page.onCurrencyChange(inputEvent(String(indexOf('IDR'))));
  await page._rateReady;
  assert.equal(page.data.form.currency, 'IDR');
  assert.equal(page.data.currencySymbol, 'Rp');
  assert.equal(page.data.exchangeRateText, '1 IDR = 0.00036242 CNY');
  assert.equal(page.data.convertedCny, '36.24');
  assert.equal(page.data.form.cnyAmount, '36.24');

  page.onAmountInput(inputEvent('100'));
  page.onCurrencyChange(inputEvent(String(indexOf('BRL'))));
  await page._rateReady;
  page.onSave();
  const all = store.getAll();
  assert.equal(all.length, 1);
  assert.equal(all[0].name, '巴西流媒体年费');
  assert.equal(all[0].currency, 'BRL');
  assert.equal(all[0].amount, 100);
  assert.equal(all[0].cnyAmount, 118.23);
  assert.equal(all[0].exchangeRate, 1.182313);
  assert.equal(all[0].exchangeRateDate, '2026-12-24');
  assert.equal(all[0].exchangeRateSource, 'fallback');
});

test('编辑页编辑：回填、修改、添加到手机日历、删除', () => {
  store.resetToSeed();
  const before = store.getById('seed_netease');
  const page = loadPage('../pages/edit/edit');
  page.onLoad({ id: 'seed_netease' });
  assert.equal(page.data.isEdit, true);
  assert.equal(harness.navTitle, '编辑订阅');
  assert.equal(page.data.form.name, '网易云音乐黑胶 VIP');
  assert.equal(page.data.form.amount, '15');
  assert.equal(page.data.form.currency, 'CNY');
  assert.equal(page.data.currencyIndex, 0);
  assert.equal(page.data.previewMonthly, '¥15');
  assert.ok(page.data.previewNext.includes('年'));

  page.onAddCalendar();
  assert.equal(harness.calendars.length, 1);
  const calendar = harness.calendars[0];
  assert.equal(calendar.title, '网易云音乐黑胶 VIP 续费提醒');
  assert.equal(calendar.alarm, true);
  assert.equal(calendar.alarmOffset, 0);
  assert.ok(calendar.description.includes('¥15'));
  const start = new Date(calendar.startTime * 1000);
  assert.equal(start.getHours(), 9);
  assert.equal(start.getMinutes(), 0);
  assert.equal(start.getDate(), S.nextRenewal(before).getDate());

  page.onAmountInput(inputEvent('18.5'));
  page.onAutoRenewChange(inputEvent(false));
  page.onNoteInput(inputEvent('已改备注'));
  page.onSave();
  const updated = store.getById('seed_netease');
  assert.equal(updated.amount, 18.5);
  assert.equal(updated.autoRenew, false);
  assert.equal(updated.note, '已改备注');
  assert.equal(updated.createdAt, before.createdAt);
  assert.equal(store.getAll().length, 6);

  harness.modalConfirm = false;
  page.onDelete();
  assert.ok(store.getById('seed_netease'));
  harness.modalConfirm = true;
  page.onDelete();
  assert.equal(store.getById('seed_netease'), null);
  assert.equal(store.getAll().length, 5);
});

test('编辑页：一次性订阅关闭自动续费，不支持日历 API 时给出提示', () => {
  store.clearAll();
  const page = loadPage('../pages/edit/edit');
  page.onLoad({});
  page.onNameInput(inputEvent('买断软件'));
  page.onAmountInput(inputEvent('68'));
  page.onCycleTap(tapEvent('once'));
  assert.equal(page.data.form.autoRenew, false);
  assert.equal(page.data.previewNext, '无续费日');
  assert.equal(page.data.previewNextLabel, '扣费方式');
  page.onSave();
  const saved = store.getAll()[0];
  assert.equal(saved.cycle, 'once');
  assert.equal(saved.autoRenew, false);

  page.onAddCalendar();
  assert.ok(harness.toasts.some((item) => item.title.includes('没有续费日')));

  const recurring = store.save(
    {
      name: '月付会员',
      category: 'video',
      amount: '25',
      currency: 'CNY',
      cycle: 'monthly',
      startDate: S.formatDate(new Date()),
      autoRenew: true,
      note: '',
    },
    null
  );
  const original = global.wx.addPhoneCalendar;
  global.wx.addPhoneCalendar = undefined;
  try {
    page.onLoad({ id: recurring.id });
    page.onAddCalendar();
    assert.ok(
      harness.toasts.some((item) => item.title.includes('不支持日历 API'))
    );
  } finally {
    global.wx.addPhoneCalendar = original;
  }
});

test('编辑页：不存在的订阅提示后返回', () => {
  store.clearAll();
  const page = loadPage('../pages/edit/edit');
  page.onLoad({ id: 'missing_id' });
  assert.ok(harness.toasts.some((item) => item.title.includes('没有找到')));
});

test('统计页 onShow：分类占比、月均 Top 5 与空状态', () => {
  store.resetToSeed();
  const page = loadPage('../pages/stats/stats');
  page.onShow();
  assert.equal(page.data.hasData, true);
  assert.equal(page.data.count, 6);
  assert.equal(page.data.monthlyText, '275.12');
  assert.equal(page.data.annualText, '3,301');
  assert.equal(page.data.avgText, '¥45.85');
  assert.equal(page.data.categories.length, 5);
  assert.equal(page.data.categories[0].label, 'AI 工具');
  assert.equal(page.data.categories[0].monthlyText, '134.08');
  assert.equal(page.data.categories[0].percentText, '49');
  assert.equal(page.data.categories[0].barWidth, 48.74);
  const percentSum = page.data.categories.reduce(
    (sum, item) => sum + Number(item.percentText),
    0
  );
  assert.ok(Math.abs(percentSum - 100) <= 2);
  assert.equal(page.data.ranking.length, 5);
  assert.equal(page.data.ranking[0].name, 'ChatGPT Plus');
  assert.equal(page.data.ranking[0].monthlyText, '¥134.08');

  page.goEdit({ currentTarget: { dataset: { id: 'seed_chatgpt' } } });
  page.goAdd();
  assert.deepEqual(harness.navigations, [
    '/pages/edit/edit?id=seed_chatgpt',
    '/pages/edit/edit',
  ]);

  store.clearAll();
  page.onShow();
  assert.equal(page.data.hasData, false);
  assert.equal(page.data.monthlyText, '0');
});

test('我的页：导出、导入校验、恢复示例与清空', () => {
  store.resetToSeed();
  const page = loadPage('../pages/settings/settings');
  page.onShow();
  assert.equal(page.data.count, 6);

  page.onExport();
  const backup = JSON.parse(harness.clipboard);
  assert.equal(backup.app, '月费小账本');
  assert.equal(backup.schemaVersion, 2);
  assert.equal(page.data.version, '1.6.0');
  assert.equal(backup.subscriptions.length, 6);
  assert.ok(!Number.isNaN(Date.parse(backup.exportedAt)));

  harness.clipboard = 'not-json';
  page.onImport();
  assert.equal(store.getAll().length, 6);

  harness.clipboard = JSON.stringify({
    subscriptions: [
      {
        name: '导入项',
        category: 'music',
        amount: 12,
        currency: 'CNY',
        cycle: 'monthly',
        startDate: '2026-01-01',
        autoRenew: true,
        note: '',
      },
    ],
  });
  page.onImport();
  assert.equal(page.data.count, 1);
  assert.equal(store.getAll()[0].name, '导入项');

  harness.clipboard = JSON.stringify([
    {
      name: '合法的',
      category: 'ai',
      amount: 10,
      currency: 'CNY',
      cycle: 'monthly',
      startDate: '2026-01-01',
    },
    {
      name: '',
      amount: 0,
      currency: 'CNY',
      cycle: 'monthly',
      startDate: 'bad',
    },
  ]);
  page.onImport();
  assert.equal(store.getAll().length, 1);
  assert.equal(store.getAll()[0].name, '导入项');
  assert.ok(harness.modals.some((item) => item.title === '导入失败'));

  harness.clipboardFail = true;
  page.onImport();
  assert.ok(harness.toasts.some((item) => item.title.includes('读取剪贴板失败')));
  harness.clipboardFail = false;

  page.onReset();
  assert.equal(page.data.count, 6);
  page.onClear();
  assert.equal(page.data.count, 0);
  assert.equal(store.getAll().length, 0);
});

test('编辑页图标：输入名称自动匹配、手动选择后不被覆盖、搜索与分类筛选', () => {
  store.clearAll();
  const page = loadPage('../pages/edit/edit');
  page.onLoad({});
  page.onNameInput(inputEvent('ChatGPT Plus'));
  assert.equal(page.data.form.iconId, 'openai');
  assert.deepEqual(page.data.iconPreview, {
    type: 'image',
    src: '/assets/brands/openai.png',
    emoji: '',
  });
  assert.equal(page.data.iconTitle, 'ChatGPT');

  page.onNameInput(inputEvent('完全未知的服务'));
  assert.equal(page.data.form.iconId, '');
  assert.equal(page.data.iconPreview.type, 'emoji');

  page.openIconSheet();
  assert.equal(page.data.iconSheetOpen, true);
  assert.ok(page.data.filteredBrands.length >= 40);
  page.onBrandSearch(inputEvent('claude'));
  assert.deepEqual(
    page.data.filteredBrands.map((brand) => brand.id),
    ['claude']
  );
  assert.equal(
    page.data.filteredBrands[0].src,
    '/assets/brands/claude.png'
  );

  page.onIconCategoryTap(tapEvent('cloud'));
  assert.equal(page.data.filteredBrands.length, 0);
  page.onBrandSearch(inputEvent(''));
  assert.ok(page.data.filteredBrands.length >= 5);
  assert.ok(
    page.data.filteredBrands.every((brand) => brand.category === 'cloud')
  );

  page.onBrandTap({ currentTarget: { dataset: { id: 'baidu-netdisk' } } });
  assert.equal(page.data.iconSheetOpen, false);
  assert.equal(page.data.form.iconId, 'baidu-netdisk');
  assert.equal(page.data.iconPreview.src, '/assets/brands/baidu-netdisk.png');

  page.onNameInput(inputEvent('Claude Pro'));
  assert.equal(page.data.form.iconId, 'baidu-netdisk');

  page.onCategoryTap(tapEvent('other'));
  page.onBrandTap({ currentTarget: { dataset: { id: 'missing-brand' } } });
  assert.equal(page.data.form.iconId, 'baidu-netdisk');
});

test('自定义图标：上传后落盘、随订阅保存、替换时清理旧文件', () => {
  store.clearAll();
  const page = loadPage('../pages/edit/edit');
  page.onLoad({});
  page.onNameInput(inputEvent('我自己买的会员'));
  page.onAmountInput(inputEvent('20'));
  page.openIconSheet();
  page.onCustomIconTap();
  assert.deepEqual(harness.savedFiles, ['/tmp/custom-icon.png']);
  assert.equal(page.data.form.iconId, 'custom');
  assert.equal(page.data.form.customIconPath, 'wxfile://store_1.png');
  assert.equal(page.data.iconSheetOpen, false);
  assert.deepEqual(page.data.iconPreview, {
    type: 'image',
    src: 'wxfile://store_1.png',
    emoji: '',
  });
  assert.equal(page.data.iconTitle, '自定义图标');
  page.onSave();
  const saved = store.getAll()[0];
  assert.equal(saved.iconId, 'custom');
  assert.equal(saved.customIconPath, 'wxfile://store_1.png');
  page.onUnload();
  assert.deepEqual(harness.removedFiles, []);

  const edit = loadPage('../pages/edit/edit');
  edit.onLoad({ id: saved.id });
  assert.equal(edit.data.iconPreview.src, 'wxfile://store_1.png');
  edit.openIconSheet();
  edit.onBrandTap({ currentTarget: { dataset: { id: 'netease-music' } } });
  assert.equal(edit.data.form.iconId, 'netease-music');
  assert.equal(edit.data.form.customIconPath, '');
  edit.onSave();
  const updated = store.getById(saved.id);
  assert.equal(updated.iconId, 'netease-music');
  assert.equal(updated.customIconPath, '');
  assert.deepEqual(harness.removedFiles, ['wxfile://store_1.png']);
});

test('编辑页：自定义周期、免费试用、付款方式与预览，一次性付费括号展示', () => {
  store.clearAll();
  const startDate = S.dateOffset(new Date(), -1);
  const billing = S.addDays(S.parseDate(startDate), 7);
  const page = loadPage('../pages/edit/edit');
  page.onLoad({});
  page.onNameInput(inputEvent('AI 助手'));
  page.onAmountInput(inputEvent('30'));
  page.onCycleTap(tapEvent('custom'));
  page.onIntervalCountInput(inputEvent('2'));
  page.onIntervalUnitTap(tapEvent('month'));
  page.onDateChange(inputEvent(startDate));
  page.onTrialToggle({ detail: { value: true } });
  page.onTrialDaysInput(inputEvent('7'));
  page.onPaymentTap(tapEvent('alipay'));
  page.onCategoryTap(tapEvent('ai'));
  assert.equal(page.data.form.intervalCount, '2');
  assert.equal(page.data.form.intervalUnit, 'month');
  assert.equal(page.data.previewMonthly, '¥15');
  assert.equal(page.data.previewNextLabel, '试用后首扣');
  const zone = page.data.form.timeZone;
  const billingTime = S.getBillingStart(page.data.form);
  assert.equal(page.data.previewNext, S.formatDateTime(billingTime, zone));
  assert.ok(page.data.trialHint.includes(startDate + ' ' + page.data.form.startTime + '（' + zone + '） 起免费试用 7 天'));
  assert.ok(page.data.trialHint.includes(S.formatDateTime(billingTime, zone) + ' 首次扣费 ¥30'));

  page.onSave();
  const saved = store.getAll()[0];
  assert.equal(saved.cycle, 'custom');
  assert.equal(saved.intervalCount, 2);
  assert.equal(saved.intervalUnit, 'month');
  assert.equal(saved.trialEnabled, true);
  assert.equal(saved.trialDays, 7);
  assert.equal(saved.paymentMethod, 'alipay');
  assert.equal(saved.iconId, '');
  assert.equal(saved.category, 'ai');
  assert.equal(S.monthlyCost(saved), 15);

  const edit = loadPage('../pages/edit/edit');
  edit.onLoad({ id: saved.id });
  assert.equal(edit.data.form.paymentMethod, 'alipay');
  assert.equal(edit.data.form.intervalCount, '2');
  assert.equal(edit.data.previewMonthly, '¥15');
  edit.onTrialToggle({ detail: { value: false } });
  edit.onPaymentTap(tapEvent('apple'));
  edit.onCycleTap(tapEvent('once'));
  assert.equal(edit.data.form.autoRenew, false);
  assert.equal(edit.data.previewMonthly, '一次性支出');
  assert.equal(edit.data.previewNext, '无续费日');
  assert.equal(edit.data.previewNextLabel, '扣费方式');
  assert.ok(edit.data.cycles.some((item) => item.label === '一次性（买断/终身）'));
  edit.onSave();
  const once = store.getById(saved.id);
  assert.equal(once.cycle, 'once');
  assert.equal(once.intervalUnit, 'none');
  assert.equal(once.intervalCount, 0);
  assert.equal(once.paymentMethod, 'apple');
  assert.equal(once.trialEnabled, false);
  assert.equal(once.trialDays, 0);
});

test('编辑页：自定义周期与试用天数的非法输入会被拦截', () => {
  store.clearAll();
  const page = loadPage('../pages/edit/edit');
  page.onLoad({});
  page.onNameInput(inputEvent('坏数据'));
  page.onAmountInput(inputEvent('10'));
  page.onCycleTap(tapEvent('custom'));
  page.onIntervalCountInput(inputEvent('1.5'));
  page.onSave();
  assert.equal(store.getAll().length, 0);
  assert.equal(page.data.errors.intervalCount, '请输入 1–9999 的整数');
  assert.ok(harness.toasts.some((item) => item.title.includes('1–9999')));

  page.onIntervalCountInput(inputEvent('2'));
  page.onTrialToggle({ detail: { value: true } });
  page.onTrialDaysInput(inputEvent('0'));
  assert.equal(page.data.trialHint, '试用天数请填 1–365 的整数');
  page.onSave();
  assert.equal(store.getAll().length, 0);
  assert.equal(page.data.errors.trialDays, '试用天数请填 1–365 的整数');
});

test('编辑页：试用已结束且首扣已过时，预览显示下一次常规续费', () => {
  store.clearAll();
  const page = loadPage('../pages/edit/edit');
  page.onLoad({});
  page.onNameInput(inputEvent('已结束试用的会员'));
  page.onAmountInput(inputEvent('30'));
  page.onDateChange(inputEvent(S.dateOffset(new Date(), -20)));
  page.onTrialToggle({ detail: { value: true } });
  page.onTrialDaysInput(inputEvent('7'));
  const form = page.data.form;
  const next = S.nextRenewal(form);
  assert.ok(next);
  assert.notEqual(S.formatDate(next), S.formatDate(S.getBillingStart(form)));
  assert.equal(page.data.previewNextLabel, '下次续费');
  assert.equal(page.data.previewNext, S.formatDateTime(next, page.data.form.timeZone));
  page.onSave();
  assert.equal(store.getAll()[0].trialEnabled, true);
  assert.equal(store.getAll()[0].iconId, '');
});

test('首页：品牌高清图标与订阅列表，不再内嵌月历', () => {
  store.resetToSeed();
  const page = loadPage('../pages/index/index');
  page.onShow();
  assert.equal(page.data.summary.count, 6);
  assert.equal(page.data.calendarCells, undefined);
  assert.equal(page.data.calendarTitle, undefined);
  assert.equal(typeof page.buildCalendar, 'undefined');
  assert.equal(typeof page.goPrevMonth, 'undefined');
  page.data.upcoming.forEach((item) => {
    assert.equal(item.iconType, 'image');
    assert.ok(item.iconSrc.startsWith('/assets/brands/'));
  });
  page.data.all.forEach((row) => {
    assert.equal(row.iconType, 'image');
    assert.ok(row.iconSrc.startsWith('/assets/brands/'));
  });
});

test('日历页：月历续费条目、月份切换与点击编辑', () => {
  const reference = new Date(2026, 5, 15, 12);
  store.replaceAll(S.createSeedSubscriptions(reference));
  const page = loadPage('../pages/calendar/calendar');
  page.setData(page.buildCalendar(store.getAll(), 2026, 6, reference));
  assert.equal(page.data.calendarEventCount >= 4, true);
  assert.equal(page.data.calendarIsCurrent, true);
  assert.equal(page.data.calendarWeekdays.join(''), '日一二三四五六');
  assert.equal(page.data.calendarCells.length % 7, 0);
  const events = page.data.calendarCells.reduce(
    (list, cell) => list.concat(cell.events || []),
    []
  );
  assert.ok(events.length >= 4);
  events.forEach((event) => {
    assert.match(event.pillClass, /^ev-(music|ai|cloud|video|software|reading|other)$/);
  });
  assert.ok(events.some((event) => event.tone === 'ai' && event.label === 'ChatGPT'));
  page.data.calendarYear = 2026;
  page.data.calendarMonth = 1;
  page.goPrevMonth();
  assert.equal(page.data.calendarYear, 2025);
  assert.equal(page.data.calendarMonth, 12);
  assert.equal(page.data.calendarTitle, '2025年12月');
  assert.equal(page.data.calendarIsCurrent, false);
  page.goNextMonth();
  assert.equal(page.data.calendarTitle, '2026年1月');
  page.data.calendarYear = 2026;
  page.data.calendarMonth = 12;
  page.goNextMonth();
  assert.equal(page.data.calendarTitle, '2027年1月');
  page.goCurrentMonth();
  const now = new Date();
  assert.equal(page.data.calendarYear, now.getFullYear());
  assert.equal(page.data.calendarMonth, now.getMonth() + 1);
  assert.equal(page.data.calendarIsCurrent, true);
  page.goEdit({ currentTarget: { dataset: { id: 'seed_notion' } } });
  assert.deepEqual(harness.navigations, ['/pages/edit/edit?id=seed_notion']);
  page.onPullDownRefresh();
});

test('首页：自定义图标、试用到期提示与一次性买断的展示', () => {
  store.clearAll();
  const trialStart = S.dateOffset(new Date(), -2);
  const trialBilling = S.addDays(S.parseDate(trialStart), 7);
  const trial = store.save(
    {
      name: '试用中的 AI',
      category: 'ai',
      amount: 30,
      currency: 'CNY',
      cycle: 'monthly',
      startDate: trialStart,
      autoRenew: true,
      trialEnabled: true,
      trialDays: 7,
      paymentMethod: 'alipay',
      iconId: 'custom',
      customIconPath: 'wxfile://trial.png',
      note: '',
    },
    null
  );
  const once = store.save(
    {
      name: '买断软件',
      category: 'software',
      amount: 648,
      currency: 'CNY',
      cycle: 'once',
      startDate: S.dateOffset(new Date(), -10),
      autoRenew: false,
      trialEnabled: false,
      paymentMethod: 'apple',
      iconId: 'figma',
      note: '',
    },
    null
  );
  const page = loadPage('../pages/index/index');
  page.onShow();
  assert.equal(page.data.summary.activeTrialCount, 1);
  assert.equal(page.data.summary.monthlyTotalText, '30');
  assert.equal(page.data.upcoming.length, 1);
  const up = page.data.upcoming[0];
  assert.equal(up.id, trial.id);
  assert.equal(up.trialActive, true);
  assert.equal(up.iconType, 'image');
  assert.equal(up.iconSrc, 'wxfile://trial.png');
  assert.equal(up.daysText, '试用 5 天后结束');
  assert.equal(up.cycleText, '自动续费 · 每月');
  const trialRow = page.data.all.find((row) => row.id === trial.id);
  assert.equal(trialRow.dueTag, '试用 5 天后结束');
  assert.ok(trialRow.meta.includes('试用至 ' + S.formatShortDate(trialBilling)));
  assert.equal(trialRow.monthlyText, '月均 ¥30');

  const onceRow = page.data.all.find((row) => row.id === once.id);
  assert.equal(onceRow.iconSrc, '/assets/brands/figma.png');
  assert.equal(onceRow.monthlyText, '不计入月均');
  assert.ok(onceRow.meta.includes('一次性（买断/终身）'));
  assert.ok(onceRow.meta.includes('无续费日'));
  assert.equal(onceRow.dueTag, '');
  const calendarPage = loadPage('../pages/calendar/calendar');
  calendarPage.rebuildCalendar(trialBilling.getFullYear(), trialBilling.getMonth() + 1);
  const calendarEvents = calendarPage.data.calendarCells.reduce(
    (list, cell) => list.concat(cell.events || []),
    []
  );
  assert.ok(calendarEvents.some((event) => event.id === trial.id && event.trialFirstCharge));
  assert.equal(calendarPage.data.calendarEventCount, 1);
});

test('我的页：备份剔除自定义图标的本机路径，本机数据保持不变', () => {
  store.clearAll();
  const saved = store.save(
    {
      name: '自建小工具',
      category: 'other',
      amount: 18,
      currency: 'CNY',
      cycle: 'monthly',
      startDate: '2026-12-01',
      autoRenew: true,
      iconId: 'custom',
      customIconPath: 'wxfile://local-only.png',
    },
    null
  );
  const page = loadPage('../pages/settings/settings');
  page.onExport();
  const backup = JSON.parse(harness.clipboard);
  assert.equal(backup.subscriptions.length, 1);
  assert.equal(backup.subscriptions[0].iconId, '');
  assert.equal(backup.subscriptions[0].customIconPath, '');
  assert.equal(store.getById(saved.id).iconId, 'custom');
  assert.equal(store.getById(saved.id).customIconPath, 'wxfile://local-only.png');
});

test('编辑页：低价试用 + 时间戳开始时间 + 时区选择，保存后预览与日历按所选时区', () => {
  store.clearAll();
  const zone = 'America/New_York';
  const future = TZ.addZonedDays(Date.now(), 2, zone);
  const parts = TZ.getZonedParts(future, zone);
  const startDate = TZ.getZonedDateKey(future, zone);
  const page = loadPage('../pages/edit/edit');
  page.onLoad({});
  page.onNameInput(inputEvent('低价 AI 会员'));
  page.onCategoryTap(tapEvent('ai'));
  page.onAmountInput(inputEvent('30'));
  page.onDateChange(inputEvent(startDate));
  page.onStartTimeChange(inputEvent('10:15'));
  const zoneIndex = page.data.timeZones.findIndex((item) => item.value === zone);
  assert.ok(zoneIndex >= 0);
  page.onTimeZoneChange({ detail: { value: String(zoneIndex) } });
  page.onTrialToggle({ detail: { value: true } });
  page.onTrialDaysInput(inputEvent('7'));
  page.onTrialPriceInput(inputEvent('9.9'));

  const expectedStartAt = TZ.zonedDateTimeToTimestamp(
    parts.year,
    parts.month,
    parts.day,
    10,
    15,
    0,
    zone
  );
  assert.equal(page.data.form.timeZone, zone);
  assert.equal(page.data.form.startAt, expectedStartAt);
  assert.equal(page.data.timeZoneLabel.includes('UTC-05:00'), true);
  assert.equal(page.data.previewNextLabel, '试用扣费');
  assert.equal(page.data.previewNext, S.formatDateTime(expectedStartAt, zone));
  assert.equal(page.data.previewMonthly, '¥30');
  assert.ok(page.data.trialHint.includes('起以 ¥9.9 试用 7 天'));
  assert.ok(page.data.trialHint.includes('首次扣费 ¥30'));
  assert.ok(page.data.trialHint.includes(zone));

  page.onSave();
  const saved = store.getAll()[0];
  assert.equal(saved.startAt, expectedStartAt);
  assert.equal(typeof saved.startAt, 'number');
  assert.equal(saved.startDate, undefined);
  assert.equal(saved.timeZone, zone);
  assert.equal(saved.trialEnabled, true);
  assert.equal(saved.trialPrice, 9.9);
  assert.equal(saved.trialDays, 7);
  assert.equal(S.monthlyCost(saved), 30);

  const edit = loadPage('../pages/edit/edit');
  edit.onLoad({ id: saved.id });
  assert.equal(edit.data.form.startDate, startDate);
  assert.equal(edit.data.form.startTime, '10:15');
  assert.equal(edit.data.form.timeZone, zone);
  assert.equal(edit.data.form.startAt, expectedStartAt);
  assert.equal(edit.data.form.trialPrice, '9.9');
  assert.equal(edit.data.previewNextLabel, '试用扣费');
  assert.ok(edit.data.timeZoneHint.includes('本机当前 '));
  assert.ok(edit.data.timeZoneHint.includes(TZ.formatOffset(Date.now(), TZ.getDeviceTimeZone())));

  edit.onAddCalendar();
  assert.equal(harness.calendars.length, 1);
  const reminder = harness.calendars[0];
  assert.equal(
    reminder.startTime,
    TZ.zonedDateTimeToTimestamp(parts.year, parts.month, parts.day, 9, 0, 0, zone) / 1000
  );
  assert.equal(reminder.title, '低价 AI 会员 试用扣费提醒');
  assert.ok(reminder.description.includes('¥9.9'));
  assert.ok(reminder.description.includes('低价试用'));
  assert.ok(reminder.description.includes('之后常规价 ¥30'));
});

test('编辑页：切换时区保持墙上日期时间并重算时间戳；非法低价被拦截', () => {
  store.clearAll();
  const page = loadPage('../pages/edit/edit');
  page.onLoad({});
  page.onNameInput(inputEvent('时区测试'));
  page.onAmountInput(inputEvent('30'));
  const futureDate = S.dateOffset(new Date(), 30);
  const [futureYear, futureMonth, futureDay] = futureDate.split('-').map(Number);
  page.onDateChange(inputEvent(futureDate));
  page.onStartTimeChange(inputEvent('09:30'));
  const shanghai = page.data.timeZones.findIndex((item) => item.value === 'Asia/Shanghai');
  const newYork = page.data.timeZones.findIndex((item) => item.value === 'America/New_York');
  page.onTimeZoneChange({ detail: { value: String(shanghai) } });
  const shWs = page.data.form.startAt;
  assert.equal(
    shWs,
    TZ.zonedDateTimeToTimestamp(futureYear, futureMonth, futureDay, 9, 30, 0, 'Asia/Shanghai')
  );
  page.onTimeZoneChange({ detail: { value: String(newYork) } });
  const nyWs = page.data.form.startAt;
  assert.equal(
    nyWs,
    TZ.zonedDateTimeToTimestamp(futureYear, futureMonth, futureDay, 9, 30, 0, 'America/New_York')
  );
  const offsetGapMinutes =
    TZ.getOffsetMinutes(shWs, 'Asia/Shanghai') - TZ.getOffsetMinutes(nyWs, 'America/New_York');
  assert.equal(nyWs - shWs, offsetGapMinutes * 60000);
  assert.equal(page.data.form.startDate, futureDate);
  assert.equal(page.data.form.startTime, '09:30');
  assert.equal(page.data.previewNext, futureYear + '年' + futureMonth + '月' + futureDay + '日 09:30');

  page.onTrialToggle({ detail: { value: true } });
  page.onTrialPriceInput(inputEvent('30'));
  assert.equal(page.data.trialHint, '低价试用价需低于常规价 ¥30');
  page.onSave();
  assert.equal(store.getAll().length, 0);
  assert.equal(page.data.errors.trialPrice, '试用价需低于常规价');
  page.onTrialPriceInput(inputEvent('-1'));
  assert.equal(page.data.trialHint, '试用价不能小于 0，填 0 表示免费试用');
  page.onTrialPriceInput(inputEvent('0'));
  assert.ok(page.data.trialHint.includes('起免费试用 7 天'));
  page.onSave();
  assert.equal(store.getAll().length, 1);
  assert.equal(store.getAll()[0].trialPrice, 0);
});

test('首页与日历：低价试用扣费展示试用价，免费试用只在结束时展示常规价', () => {
  store.clearAll();
  const zone = 'America/New_York';
  const future = TZ.addZonedDays(Date.now(), 2, zone);
  const parts = TZ.getZonedParts(future, zone);
  const dateKey = TZ.getZonedDateKey(future, zone);
  const startAt = TZ.zonedDateTimeToTimestamp(parts.year, parts.month, parts.day, 10, 15, 0, zone);
  const paid = store.save(
    {
      name: '低价试用会员',
      category: 'ai',
      amount: 30,
      currency: 'CNY',
      cycle: 'monthly',
      startAt,
      timeZone: zone,
      trialEnabled: true,
      trialDays: 7,
      trialPrice: 9.9,
    },
    null
  );
  const free = store.save(
    {
      name: '免费试用会员',
      category: 'music',
      amount: 18,
      currency: 'CNY',
      cycle: 'monthly',
      startAt,
      timeZone: zone,
      trialEnabled: true,
      trialDays: 7,
      trialPrice: 0,
    },
    null
  );

  const page = loadPage('../pages/index/index');
  page.onShow();
  const paidCard = page.data.upcoming.find((item) => item.id === paid.id);
  const freeCard = page.data.upcoming.find((item) => item.id === free.id);
  assert.equal(paidCard.amountText, '¥9.9');
  assert.equal(paidCard.trialCharge, true);
  assert.equal(paidCard.cycleText.includes('低价试用'), true);
  assert.equal(paidCard.daysText.includes('试用扣费'), true);
  assert.equal(paidCard.dateText, S.formatShortDateTime(startAt, zone));
  assert.equal(freeCard.amountText, '¥18');
  assert.equal(freeCard.trialCharge, false);
  assert.ok(freeCard.dateText.includes(S.formatShortDate(S.getBillingStart(free), zone)));

  const calendarPage = loadPage('../pages/calendar/calendar');
  calendarPage.data.calendarYear = parts.year;
  calendarPage.data.calendarMonth = parts.month;
  calendarPage.onShow();
  const cell = calendarPage.data.calendarCells.find((item) => item.date === dateKey);
  assert.equal(cell.events.length, 1);
  const paidEvent = cell.events.find((item) => item.id === paid.id);
  assert.equal(paidEvent.trialCharge, true);
  assert.equal(paidEvent.trialFirstCharge, false);
  assert.equal(paidEvent.timeZone, zone);
  const freeBilling = S.getBillingStart(free);
  const freeBillingParts = TZ.getZonedParts(freeBilling, zone);
  const freeDateKey = TZ.getZonedDateKey(freeBilling, zone);
  if (freeBillingParts.year !== parts.year || freeBillingParts.month !== parts.month) {
    calendarPage.data.calendarYear = freeBillingParts.year;
    calendarPage.data.calendarMonth = freeBillingParts.month;
    calendarPage.onShow();
  }
  const freeCell = calendarPage.data.calendarCells.find((item) => item.date === freeDateKey);
  const freeEvent = freeCell.events.find((item) => item.id === free.id);
  assert.equal(freeEvent.trialCharge, false);
  assert.equal(freeEvent.trialFirstCharge, true);
  assert.ok(calendarPage.data.calendarSub.includes('笔扣费 / 续费'));
});

test('备份导出新字段：schemaVersion 2 保留 startAt、timeZone、trialPrice', () => {
  store.clearAll();
  const startAt = TZ.zonedDateTimeToTimestamp(2026, 3, 5, 9, 0, 0, 'America/New_York');
  store.save(
    {
      name: '备份试用',
      category: 'ai',
      amount: 30,
      currency: 'CNY',
      cycle: 'monthly',
      startAt,
      timeZone: 'America/New_York',
      trialEnabled: true,
      trialDays: 7,
      trialPrice: 5,
    },
    null
  );
  const page = loadPage('../pages/settings/settings');
  page.onShow();
  assert.equal(page.data.version, '1.6.0');
  page.onExport();
  const backup = JSON.parse(harness.clipboard);
  assert.equal(backup.schemaVersion, 2);
  const item = backup.subscriptions[0];
  assert.equal(item.startAt, startAt);
  assert.equal(item.timeZone, 'America/New_York');
  assert.equal(item.trialPrice, 5);
  assert.equal(item.trialDays, 7);
  assert.equal(item.startDate, undefined);

  store.clearAll();
  page.onImport();
  assert.equal(store.getAll().length, 1);
  assert.equal(store.getAll()[0].startAt, startAt);
  assert.equal(store.getAll()[0].timeZone, 'America/New_York');
  assert.equal(store.getAll()[0].trialPrice, 5);
});

test('存储写入失败时删除、清空、恢复和导入均不报成功或删除文件', (t) => {
  const saved = store.save({
    name: '自定义', cycle: 'monthly', startDate: '2026-06-10', amount: 30,
    currency: 'CNY', category: 'ai', iconId: 'custom', customIconPath: 'wxfile://local',
  }, null);
  const edit = loadPage('../pages/edit/edit');
  edit.onLoad({ id: saved.id });
  const settings = loadPage('../pages/settings/settings');
  harness.clipboard = '[]';
  const original = wx.setStorageSync;
  t.after(() => { wx.setStorageSync = original; });
  wx.setStorageSync = () => { throw new Error('quota'); };
  edit.onDelete();
  settings.onClear();
  settings.onReset();
  settings.onImport();
  assert.deepEqual(store.getAll(), [saved]);
  assert.deepEqual(harness.removedFiles, []);
  assert.deepEqual(harness.navigations, []);
  assert.equal(harness.toasts.length, 4);
  for (const toast of harness.toasts) assert.match(toast.title, /写入失败/);
});

test('读取异常保留首页和剪贴板，保存操作不覆盖原数据', (t) => {
  store.resetToSeed();
  const home = loadPage('../pages/index/index');
  home.onShow();
  const before = store.getAll();
  const original = wx.getStorageSync;
  t.after(() => { wx.getStorageSync = original; });
  wx.getStorageSync = () => { throw new Error('unavailable'); };
  harness.clipboard = 'keep';
  home.onShow();
  loadPage('../pages/settings/settings').onExport();
  assert.equal(harness.clipboard, 'keep');
  assert.equal(home.data.all.length, 6);
  assert.throws(() => store.save(before[0], null), /读取失败/);
  assert.deepEqual(memory.get(store.STORAGE_KEY), before);
});

test('日历明细可编辑折叠项、刷新试用价并跨年切月', () => {
  const items = ['A', 'B', 'C'].map((name) => ({
    name, id: name, category: 'ai', amount: 30, currency: 'CNY', cycle: 'monthly',
    startAt: Date.UTC(2026, 11, 31, 9), timeZone: 'UTC',
    trialEnabled: name === 'C', trialDays: 7, trialPrice: 5,
  }));
  assert.ok(store.replaceAll(items).ok);
  const page = loadPage('../pages/calendar/calendar');
  page.rebuildCalendar(2026, 12);
  assert.equal(page.data.calendarCells.find((cell) => cell.day === 31).moreCount, 1);
  const select = (date) => page.showDay({ currentTarget: { dataset: { date } } });
  select('2026-12-31');
  assert.equal(page.data.selectedEvents.length, 3);
  const last = page.data.selectedEvents[2];
  assert.equal(last.amountText, '¥5');
  assert.equal(last.timeText, '09:00');
  page.goEdit({ currentTarget: { dataset: { id: last.id } } });
  assert.deepEqual(harness.navigations, ['/pages/edit/edit?id=C']);
  store.save({ ...items[2], trialPrice: 7 }, 'C');
  page.onShow();
  assert.equal(page.data.selectedEvents[2].amountText, '¥7');
  page.goNextMonth();
  assert.equal(page.data.selectedDate, '');
  select('2027-01-07');
  assert.equal(page.data.selectedEvents[0].amountText, '¥30');
  assert.ok(page.data.selectedEvents[0].trialFirstCharge);
  page.closeDay();
  assert.deepEqual(page.data.selectedEvents, []);
});

test('小于半个百分点的分类不显示成 0% 或放大到 4%', () => {
  const base = { cycle: 'monthly', currency: 'CNY', startDate: '2026-06-01' };
  store.replaceAll([
    { ...base, category: 'ai', name: 'A', amount: 999 },
    { ...base, category: 'music', name: 'B', amount: 1 },
  ]);
  const page = loadPage('../pages/stats/stats');
  page.onShow();
  assert.equal(page.data.categories[1].barWidth, 0.1);
  assert.equal(page.data.categories[1].percentText, '<1');
});

test('自定义图标只清理被替换、放弃或退出后才写入的文件', (t) => {
  const page = loadPage('../pages/edit/edit');
  page.onLoad({});
  page.onCustomIconTap();
  page.onCustomIconTap();
  assert.deepEqual(harness.removedFiles, ['wxfile://store_1.png']);
  const original = wx.saveFile;
  t.after(() => { wx.saveFile = original; });
  wx.saveFile = ({ fail }) => fail();
  page.onCustomIconTap();
  assert.equal(page.data.form.customIconPath, 'wxfile://store_2.png');
  let complete;
  wx.saveFile = ({ success }) => { complete = success; };
  page.onCustomIconTap();
  page.onUnload();
  complete({ savedFilePath: 'wxfile://late.png' });
  assert.deepEqual(harness.removedFiles, [
    'wxfile://store_1.png', 'wxfile://store_2.png', 'wxfile://late.png',
  ]);
});

test('首页即将续费保留自定义间隔，不回退为每月', () => {
  store.save({
    name: '双周', category: 'music', amount: 10, currency: 'CNY',
    cycle: 'custom', intervalCount: 14, intervalUnit: 'day',
    startDate: S.dateOffset(new Date(), 1),
  }, null);
  const page = loadPage('../pages/index/index');
  page.onShow();
  assert.equal(page.data.upcoming[0].cycleText, '自动续费 · 每14天');
});

test('图标库优先当前分类，支持其他会员，手选默认图标保存及恢复后不被替换', () => {
  const page = loadPage('../pages/edit/edit');
  page.onLoad({});
  page.onNameInput(inputEvent('京东 PLUS'));
  page.onAmountInput(inputEvent('99'));
  assert.equal(page.data.form.iconId, 'jd');
  page.onCategoryTap(tapEvent('music'));
  page.openIconSheet();
  assert.equal(page.data.filteredBrands[0].category, 'music');
  assert.equal(page.data.filteredBrands.length, page.data.brandCount);
  assert.ok(page.data.iconCategories.some((c) => c.value === 'other'));
  page.onIconCategoryTap(tapEvent('other'));
  page.onBrandSearch(inputEvent('88vip'));
  assert.deepEqual(page.data.filteredBrands.map((b) => b.id), ['taobao']);
  page.onDefaultIconTap();
  page.onNameInput(inputEvent('网易云音乐'));
  page.onSave();
  assert.equal(store.getAll()[0].iconId, '');
  assert.ok(store.replaceAll(store.getAll()).ok);
  assert.equal(store.getAll()[0].iconId, '');
});

test('离线许可证可展开收起，正文与打包排除目录中的上游声明一致', () => {
  const page = loadPage('../pages/settings/settings');
  page.toggleLicenses();
  const fs = require('node:fs');
  const dir = require('node:path').join(__dirname, '../scripts/licenses');
  for (const name of fs.readdirSync(dir).filter((n) => /\.(txt|md)$/.test(n))) {
    assert.ok(page.data.licenseText.includes(fs.readFileSync(dir + '/' + name, 'utf8').trim()));
  }
  page.toggleLicenses();
  assert.equal(page.data.licenseText, '');
});
