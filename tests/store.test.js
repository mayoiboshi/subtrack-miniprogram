const test = require('node:test');
const assert = require('node:assert/strict');

const memory = new Map();
global.wx = {
  getStorageSync(key) {
    return memory.has(key) ? memory.get(key) : '';
  },
  setStorageSync(key, value) {
    memory.set(key, JSON.parse(JSON.stringify(value)));
  },
};

const store = require('../utils/store');
const S = require('../utils/subscriptions');
const TZ = require('../utils/timezone');

const form = {
  name: '测试订阅',
  category: 'ai',
  amount: '30',
  currency: 'CNY',
  cnyAmount: '',
  cycle: 'monthly',
  startDate: '2026-06-01',
  autoRenew: true,
  note: '备注',
};

test.beforeEach(() => {
  memory.clear();
});

test('首次启动写入示例数据，之后不覆盖用户数据', () => {
  assert.equal(store.getAll().length, 0);
  const first = store.ensureSeeded();
  assert.equal(first.length, 6);
  assert.equal(first[0].id, 'seed_netease');
  const saved = store.save(form, null);
  assert.equal(store.getAll().length, 7);
  const second = store.ensureSeeded();
  assert.equal(second.length, 7);
  assert.ok(second.some((item) => item.id === saved.id));
});

test('ensureSeeded 把只有 startDate 的旧本地数据就地升级为时间戳、时区和零试用价', () => {
  wx.setStorageSync('subtrack.seeded.v1', 1);
  wx.setStorageSync('subtrack.subscriptions.v1', [
    {
      id: 'legacy_trial',
      name: '旧版免费试用',
      category: 'ai',
      amount: 30,
      currency: 'CNY',
      cnyAmount: 30,
      cycle: 'monthly',
      startDate: '2026-06-15',
      trialEnabled: true,
      trialDays: 7,
      autoRenew: true,
      createdAt: '2026-05-01T00:00:00.000Z',
      updatedAt: '2026-05-01T00:00:00.000Z',
    },
    {
      id: 'legacy_plain',
      name: '旧版普通订阅',
      category: 'music',
      amount: 8,
      currency: 'CNY',
      cnyAmount: 8,
      cycle: 'monthly',
      startDate: '2026-06-20',
      autoRenew: true,
    },
  ]);

  const migrated = store.ensureSeeded();
  assert.equal(migrated.length, 2);
  const first = migrated[0];
  assert.equal(first.id, 'legacy_trial');
  assert.equal(first.startAt, new Date(2026, 5, 15, 0, 0, 0).getTime());
  assert.equal(typeof first.startAt, 'number');
  assert.equal(first.startTime, undefined);
  assert.equal(first.startDate, undefined);
  assert.equal(first.timeZone, TZ.getDeviceTimeZone());
  assert.equal(first.trialPrice, 0);
  assert.equal(first.trialEnabled, true);
  assert.equal(first.trialDays, 7);
  assert.ok(first.updatedAt);
  const second = migrated[1];
  assert.equal(second.startAt, new Date(2026, 5, 20, 0, 0, 0).getTime());
  assert.equal(second.timeZone, TZ.getDeviceTimeZone());
  assert.equal(second.trialPrice, 0);
  // 迁移结果已落盘，第二次读取不会再次改写
  assert.deepEqual(store.getAll(), migrated);
});

test('replaceAll 兼容旧备份的 startDate，也保留新备份的时间戳、时区和试用价', () => {
  store.clearAll();
  const legacy = {
    name: '旧备份',
    category: 'ai',
    amount: 20,
    currency: 'CNY',
    cycle: 'monthly',
    startDate: '2026-04-10',
    trialEnabled: true,
    trialDays: 14,
  };
  const okLegacy = store.replaceAll([legacy]);
  assert.equal(okLegacy.ok, true);
  const migrated = store.getAll()[0];
  assert.equal(migrated.startAt, new Date(2026, 3, 10, 0, 0, 0).getTime());
  assert.equal(migrated.timeZone, TZ.getDeviceTimeZone());
  assert.equal(migrated.trialPrice, 0);

  const startAt = TZ.zonedDateTimeToTimestamp(2026, 3, 5, 9, 0, 0, 'America/New_York');
  const modern = {
    id: 'modern_backup',
    name: '新备份',
    category: 'ai',
    amount: 30,
    currency: 'CNY',
    cycle: 'monthly',
    startAt,
    startDate: '1999-01-01',
    timeZone: 'America/New_York',
    trialEnabled: true,
    trialDays: 7,
    trialPrice: 5.99,
  };
  const okModern = store.replaceAll([modern]);
  assert.equal(okModern.ok, true);
  const saved = store.getAll()[0];
  assert.equal(saved.startAt, startAt);
  assert.equal(saved.startDate, undefined);
  assert.equal(saved.timeZone, 'America/New_York');
  assert.equal(saved.trialPrice, 5.99);

  const bad = Object.assign({}, modern, { trialPrice: 30 });
  const outcome = store.replaceAll([bad]);
  assert.equal(outcome.ok, false);
  assert.ok(outcome.errors[0].errors.trialPrice);
  assert.equal(store.getAll()[0].id, 'modern_backup');
});

test('save 新增、更新时保留 id 与 createdAt', () => {
  store.clearAll();
  const created = store.save(form, null);
  assert.equal(store.getAll().length, 1);
  assert.equal(created.name, '测试订阅');
  assert.equal(created.amount, 30);
  assert.equal(created.cnyAmount, 30);
  assert.ok(/^sub_/.test(created.id));

  const updated = store.save(
    Object.assign({}, form, {
      name: '测试订阅（改）',
      amount: '45.5',
      category: 'music',
      cycle: 'yearly',
      autoRenew: false,
    }),
    created.id
  );
  assert.equal(updated.id, created.id);
  assert.equal(updated.createdAt, created.createdAt);
  assert.equal(updated.name, '测试订阅（改）');
  assert.equal(updated.amount, 45.5);
  assert.equal(updated.category, 'music');
  assert.equal(updated.cycle, 'yearly');
  assert.equal(updated.autoRenew, false);
  assert.equal(store.getAll().length, 1);
  assert.equal(store.getById(created.id).name, '测试订阅（改）');
  assert.equal(store.getById('not_exist'), null);
});

test('remove 按 id 删除并返回剩余列表', () => {
  store.clearAll();
  const a = store.save(form, null);
  const b = store.save(Object.assign({}, form, { name: '第二条' }), null);
  const left = store.remove(a.id);
  assert.equal(left.length, 1);
  assert.equal(left[0].id, b.id);
  assert.equal(store.getAll().length, 1);
});

test('replaceAll 校验失败时整体拒绝，不污染现有数据', () => {
  store.ensureSeeded();
  const before = JSON.stringify(store.getAll());
  const fail = store.replaceAll([
    form,
    { name: '', amount: 0, cycle: 'monthly', startDate: 'bad' },
  ]);
  assert.equal(fail.ok, false);
  assert.equal(fail.errors.length, 1);
  assert.equal(fail.errors[0].index, 1);
  assert.ok(fail.errors[0].errors.name);
  assert.equal(JSON.stringify(store.getAll()), before);
  assert.equal(store.replaceAll('not array').ok, false);
  assert.ok(store.replaceAll([null]).errors[0].errors.name);
});

test('replaceAll 成功时覆盖并保留既有 id 与 createdAt', () => {
  store.ensureSeeded();
  const result = store.replaceAll([
    Object.assign({}, form, { id: 'imported_1', createdAt: '2025-01-01T00:00:00.000Z' }),
  ]);
  assert.equal(result.ok, true);
  assert.equal(result.count, 1);
  const all = store.getAll();
  assert.equal(all.length, 1);
  assert.equal(all[0].id, 'imported_1');
  assert.equal(all[0].createdAt, '2025-01-01T00:00:00.000Z');
  assert.equal(all[0].amount, 30);
  const empty = store.replaceAll([]);
  assert.equal(empty.ok, true);
  assert.equal(store.getAll().length, 0);
});

test('replaceAll 对缺失或重复的 id 重新生成，避免列表 key 冲突', () => {
  store.clearAll();
  const result = store.replaceAll([
    Object.assign({}, form, { id: 'dup', name: '第一条' }),
    Object.assign({}, form, { id: 'dup', name: '第二条' }),
    Object.assign({}, form, { name: '第三条' }),
  ]);
  assert.equal(result.ok, true);
  const all = store.getAll();
  assert.equal(all.length, 3);
  assert.equal(all[0].id, 'dup');
  assert.ok(/^sub_/.test(all[1].id));
  assert.ok(/^sub_/.test(all[2].id));
  assert.equal(new Set(all.map((item) => item.id)).size, 3);
  assert.equal(all[1].name, '第二条');
  assert.equal(all[2].name, '第三条');
});

test('resetToSeed、clearAll 后再次 ensureSeeded 不重新灌入示例', () => {
  store.resetToSeed();
  assert.equal(store.getAll().length, 6);
  assert.equal(S.summarize(store.getAll()).count, 6);
  store.clearAll();
  assert.equal(store.getAll().length, 0);
  store.ensureSeeded();
  assert.equal(store.getAll().length, 0);
});

test('写入异常时 save 抛出明确错误', () => {
  store.clearAll();
  const original = global.wx.setStorageSync;
  global.wx.setStorageSync = () => {
    throw new Error('quota exceeded');
  };
  try {
    assert.throws(() => store.save(form, null), /本地存储写入失败/);
  } finally {
    global.wx.setStorageSync = original;
  }
});

test('旧版本记录在启动时按名称补齐品牌图标并写回，已有选择不被覆盖', () => {
  memory.set('subtrack.subscriptions.v1', [
    { ...form, id: 'legacy_openai', name: 'ChatGPT Plus' },
    { ...form, id: 'legacy_unknown', name: '社团自建服务', iconId: '' },
    { ...form, id: 'legacy_chosen', name: 'Notion Plus', iconId: 'figma' },
  ]);
  memory.set('subtrack.seeded.v1', 1);
  const list = store.ensureSeeded();
  assert.equal(list.find((item) => item.id === 'legacy_openai').iconId, 'openai');
  assert.equal(list.find((item) => item.id === 'legacy_unknown').iconId, '');
  assert.equal(list.find((item) => item.id === 'legacy_chosen').iconId, 'figma');
  const persisted = store.getAll();
  assert.equal(persisted.find((item) => item.id === 'legacy_openai').iconId, 'openai');
  assert.equal(persisted.length, 3);
  assert.equal(JSON.stringify(store.ensureSeeded()), JSON.stringify(list));
});

test('初始化标记遗失时保留已有列表，包括主动清空后的列表', () => {
  const saved = store.save(form, null);
  assert.deepEqual(store.ensureSeeded(), [saved]);
  memory.set(store.STORAGE_KEY, []);
  assert.deepEqual(store.ensureSeeded(), []);
});

test('无效存储不可被新增、删除或初始化覆盖', () => {
  for (const raw of ['bad', [null], {}]) {
    memory.set(store.STORAGE_KEY, raw);
    store.ensureSeeded();
    assert.throws(() => store.save(form, null), /读取失败/);
    assert.throws(() => store.remove('missing'), /读取失败/);
    assert.equal(memory.get(store.STORAGE_KEY), raw);
  }
});

test('首次写入失败后允许重试，标记写入失败时保留订阅', (t) => {
  const original = wx.setStorageSync;
  t.after(() => { wx.setStorageSync = original; });
  wx.setStorageSync = (key, value) => {
    if (key === store.STORAGE_KEY) throw new Error('quota');
    original(key, value);
  };
  assert.deepEqual(store.ensureSeeded(), []);
  assert.equal(memory.size, 0);
  wx.setStorageSync = (key, value) => {
    if (key !== store.STORAGE_KEY) throw new Error('quota');
    original(key, value);
  };
  assert.equal(store.ensureSeeded().length, 6);
  assert.ok(store.replaceAll([form]).ok);
  assert.equal(store.ensureSeeded().length, 1);
});

test('导入保留双源日期和来源，丢弃外部图标路径，拒绝未知币种', () => {
  const saved = store.save({
    ...form, currency: 'USD', exchangeRate: 6.8, exchangeRateSource: 'live',
    exchangeRateProvider: 'safe+frankfurter', exchangeRateDate: '2026-12-25 / 2026-12-24',
  }, null);
  assert.ok(store.replaceAll([{ ...saved, iconId: 'custom', customIconPath: 'wxfile://foreign' }]).ok);
  const [item] = store.getAll();
  assert.equal(item.exchangeRateDate, '2026-12-25 / 2026-12-24');
  assert.equal(item.exchangeRateProvider, 'safe+frankfurter');
  assert.equal(item.customIconPath, '');
  assert.equal(store.replaceAll([{ ...form, currency: 'XYZ' }]).ok, false);
  assert.deepEqual(store.getAll(), [item]);
  assert.throws(() => store.save(form, 'missing'), /不存在/);
});

test('导入拒绝超出日期范围的时间戳和舍入后失效的价格', () => {
  for (const patch of [
    { startAt: 1e20, startDate: undefined },
    { amount: 0.001 },
    { amount: 1.001, trialEnabled: true, trialDays: 7, trialPrice: 1 },
  ]) {
    assert.equal(store.replaceAll([{ ...form, ...patch }]).ok, false);
  }
});
