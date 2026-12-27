const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../utils/subscriptions');

function localDate(year, month, day) {
  return new Date(year, month - 1, day, 12, 0, 0);
}

function baseSub(overrides) {
  return Object.assign(
    {
      name: '测试订阅',
      category: 'ai',
      amount: 15,
      currency: 'CNY',
      cnyAmount: 15,
      cycle: 'monthly',
      startDate: '2026-01-01',
      autoRenew: true,
      note: '',
    },
    overrides || {}
  );
}

test('parseDate 解析本地日期并拒绝非法日期', () => {
  const date = S.parseDate('2026-06-15');
  assert.equal(date.getFullYear(), 2026);
  assert.equal(date.getMonth(), 5);
  assert.equal(date.getDate(), 15);
  assert.equal(date.getHours(), 0);

  assert.equal(S.parseDate('2026-02-29'), null);
  assert.equal(S.parseDate('2024-02-29').getDate(), 29);
  assert.equal(S.parseDate('2026-13-01'), null);
  assert.equal(S.parseDate('2026-6-5'), null);
  assert.equal(S.parseDate(''), null);
  assert.equal(S.parseDate(null), null);
});

test('addMonths 在月末自动夹紧而不是溢出', () => {
  assert.equal(S.formatDate(S.addMonths(S.parseDate('2026-01-31'), 1)), '2026-02-28');
  assert.equal(S.formatDate(S.addMonths(S.parseDate('2024-01-31'), 1)), '2024-02-29');
  assert.equal(S.formatDate(S.addMonths(S.parseDate('2024-02-29'), 12)), '2025-02-28');
  assert.equal(S.formatDate(S.addMonths(S.parseDate('2026-03-31'), 1)), '2026-04-30');
  assert.equal(S.formatDate(S.addMonths(S.parseDate('2026-12-15'), 1)), '2027-01-15');
  assert.equal(S.formatDate(S.addMonths(S.parseDate('2026-05-31'), 3)), '2026-08-31');
});

test('nextRenewal 按开始日期锚定，支持今天、未来与一次性', () => {
  const now = localDate(2026, 6, 15);

  assert.equal(
    S.formatDate(S.nextRenewal({ startDate: '2026-06-10', cycle: 'monthly' }, now)),
    '2026-07-10'
  );
  assert.equal(
    S.formatDate(S.nextRenewal({ startDate: '2026-06-15', cycle: 'monthly' }, now)),
    '2026-06-15'
  );
  assert.equal(
    S.formatDate(S.nextRenewal({ startDate: '2026-08-01', cycle: 'quarterly' }, now)),
    '2026-08-01'
  );
  assert.equal(
    S.formatDate(S.nextRenewal({ startDate: '2025-07-10', cycle: 'yearly' }, now)),
    '2026-07-10'
  );
  assert.equal(
    S.formatDate(S.nextRenewal({ startDate: '2026-03-15', cycle: 'quarterly' }, now)),
    '2026-06-15'
  );
  assert.equal(
    S.nextRenewal({ startDate: '2026-06-01', cycle: 'once' }, now),
    null
  );
  assert.equal(
    S.nextRenewal({ startDate: 'bad', cycle: 'monthly' }, now),
    null
  );
  assert.equal(
    S.nextRenewal({}, now),
    null
  );
});

test('月末锚点长期保持：1 月 31 日的下几次续费', () => {
  const sub = { startDate: '2026-01-31', cycle: 'monthly' };
  assert.equal(S.formatDate(S.nextRenewal(sub, localDate(2026, 2, 1))), '2026-02-28');
  assert.equal(S.formatDate(S.nextRenewal(sub, localDate(2026, 3, 1))), '2026-03-31');
  assert.equal(S.formatDate(S.nextRenewal(sub, localDate(2026, 4, 1))), '2026-04-30');
  assert.equal(S.formatDate(S.nextRenewal(sub, localDate(2026, 12, 31))), '2026-12-31');
  assert.equal(S.formatDate(S.nextRenewal(sub, localDate(2027, 1, 1))), '2027-01-31');
});

test('daysUntil 按自然日计算，不受时刻影响', () => {
  const now = new Date(2026, 5, 15, 23, 59, 0);
  assert.equal(S.daysUntil(S.parseDate('2026-06-15'), now), 0);
  assert.equal(S.daysUntil(S.parseDate('2026-06-16'), now), 1);
  assert.equal(S.daysUntil(S.parseDate('2026-07-15'), now), 30);
  assert.equal(S.daysUntil(S.parseDate('2026-06-14'), now), -1);
});

test('月均成本：周期摊分与外币折算', () => {
  assert.equal(S.monthlyCost(baseSub({ amount: 15, cycle: 'monthly' })), 15);
  assert.equal(S.monthlyCost(baseSub({ amount: 90, cycle: 'quarterly' })), 30);
  assert.equal(S.monthlyCost(baseSub({ amount: 198, cycle: 'yearly' })), 16.5);
  assert.equal(S.monthlyCost(baseSub({ amount: 68, cycle: 'once' })), 0);
  assert.equal(
    S.monthlyCost(baseSub({ amount: 20, currency: 'USD', cnyAmount: 145 })),
    145
  );
  assert.equal(
    S.monthlyCost(baseSub({ amount: 120, currency: 'USD', cnyAmount: 720, cycle: 'yearly' })),
    60
  );
  assert.equal(
    S.monthlyCost(baseSub({ amount: 20, currency: 'USD', cnyAmount: '' })),
    0
  );
  assert.equal(S.annualCost(baseSub({ amount: 15, cycle: 'monthly' })), 180);
  assert.equal(S.annualCost(baseSub({ amount: 198, cycle: 'yearly' })), 198);
});

test('数字与货币格式化', () => {
  assert.equal(S.formatNumber(1234567.891, 2), '1,234,567.89');
  assert.equal(S.formatNumber(12.5, 2), '12.5');
  assert.equal(S.formatNumber(198 / 12, 2), '16.5');
  assert.equal(S.formatNumber(0, 2), '0');
  assert.equal(S.formatNumber(1000, 0), '1,000');
  assert.equal(S.formatNumber('abc', 2), '0');
  assert.equal(S.formatCNY(291), '¥291');
  assert.equal(S.formatCNY(16.5), '¥16.5');
  assert.equal(S.formatCNY(-1), '¥0');
  assert.equal(S.formatMoney(20, 'USD'), '$20');
  assert.equal(S.formatMoney(21, 'CNY'), '¥21');
  assert.equal(S.formatMoney(100, 'JPY'), '¥100');
  assert.equal(S.formatMoney(9.9, 'HKD'), 'HK$9.9');
});

test('validateSubscription 拦截缺失与非法字段', () => {
  const ok = S.validateSubscription(baseSub());
  assert.equal(ok.ok, true);
  assert.deepEqual(ok.errors, {});

  const empty = S.validateSubscription({});
  assert.equal(empty.ok, false);
  assert.ok(empty.errors.name);
  assert.ok(empty.errors.amount);
  assert.ok(empty.errors.cycle);
  assert.ok(empty.errors.startDate);

  assert.ok(S.validateSubscription(baseSub({ amount: 0 })).errors.amount);
  assert.ok(S.validateSubscription(baseSub({ amount: '' })).errors.amount);
  assert.ok(S.validateSubscription(baseSub({ amount: 'abc' })).errors.amount);
  assert.ok(S.validateSubscription(baseSub({ name: '   ' })).errors.name);
  assert.ok(S.validateSubscription(baseSub({ name: 'a'.repeat(31) })).errors.name);
  assert.equal(S.validateSubscription(baseSub({ name: 'a'.repeat(30) })).ok, true);
  assert.ok(S.validateSubscription(baseSub({ startDate: '2026-02-30' })).errors.startDate);

  const usdMissing = S.validateSubscription(
    baseSub({ currency: 'USD', cnyAmount: '' })
  );
  assert.ok(usdMissing.errors.cnyAmount);
  assert.equal(
    S.validateSubscription(baseSub({ currency: 'USD', cnyAmount: 145 })).ok,
    true
  );
  assert.equal(
    S.validateSubscription(baseSub({ currency: 'USD', cnyAmount: 145, cycle: 'once' })).ok,
    true
  );
});

test('normalizeSubscription 规范化字段与默认值', () => {
  const now = localDate(2026, 6, 15);
  const normalized = S.normalizeSubscription(
    baseSub({
      name: '  ChatGPT Plus  ',
      category: 'unknown',
      currency: 'USD',
      amount: '20.005',
      cnyAmount: '145.126',
      cycle: 'once',
      autoRenew: true,
      note: 'x'.repeat(150),
    }),
    null,
    now
  );
  assert.ok(/^sub_/.test(normalized.id));
  assert.equal(normalized.name, 'ChatGPT Plus');
  assert.equal(normalized.category, 'other');
  assert.equal(normalized.currency, 'USD');
  assert.equal(normalized.amount, 20.01);
  assert.equal(normalized.cnyAmount, 145.13);
  assert.equal(normalized.cycle, 'once');
  assert.equal(normalized.autoRenew, false);
  assert.equal(normalized.note.length, 100);
  assert.equal(normalized.createdAt, now.toISOString());
  assert.equal(normalized.updatedAt, now.toISOString());

  const preserved = S.normalizeSubscription(
    baseSub({ amount: 20, cycle: 'yearly' }),
    { id: 'keep_me', createdAt: '2020-01-01T00:00:00.000Z' },
    now
  );
  assert.equal(preserved.id, 'keep_me');
  assert.equal(preserved.createdAt, '2020-01-01T00:00:00.000Z');
  assert.equal(preserved.updatedAt, now.toISOString());
  assert.equal(preserved.autoRenew, true);
  assert.equal(preserved.cnyAmount, 20);
});

test('外币汇率存储：exchangeRate 自动重算 cnyAmount，旧数据反推历史汇率', () => {
  const now = localDate(2026, 6, 15);
  const live = S.normalizeSubscription(
    baseSub({
      currency: 'USD',
      amount: '20',
      cnyAmount: '999',
      exchangeRate: '6.702862',
      exchangeRateDate: '2026-12-23',
      exchangeRateSource: 'live',
    }),
    null,
    now
  );
  assert.equal(live.exchangeRate, 6.702862);
  assert.equal(live.cnyAmount, 134.06);
  assert.equal(live.exchangeRateDate, '2026-12-23');
  assert.equal(live.exchangeRateSource, 'live');
  assert.equal(S.monthlyCost(live), 134.06);

  const repriced = S.normalizeSubscription(
    Object.assign({}, live, { amount: '25' }),
    live,
    now
  );
  assert.equal(repriced.exchangeRate, 6.702862);
  assert.equal(repriced.cnyAmount, 167.57);

  const legacy = S.normalizeSubscription(
    baseSub({
      currency: 'USD',
      amount: '20',
      cnyAmount: '145',
      updatedAt: '2026-06-01T08:00:00.000Z',
    }),
    null,
    now
  );
  assert.equal(legacy.exchangeRate, 7.25);
  assert.equal(legacy.cnyAmount, 145);
  assert.equal(legacy.exchangeRateSource, 'legacy');
  assert.equal(legacy.exchangeRateDate, '2026-06-01');
  assert.equal(S.resolveExchangeRate(legacy), 7.25);
  assert.equal(S.monthlyCost(legacy), 145);

  // 低面值币种保存 8 位汇率，保证 100000 IDR 折算为 36.24 而不是 36.2
  const idr = S.normalizeSubscription(
    baseSub({
      currency: 'IDR',
      amount: '100000',
      cnyAmount: '',
      exchangeRate: 0.00036242,
      exchangeRateDate: '2026-12-24',
      exchangeRateSource: 'live',
      exchangeRateProvider: 'frankfurter',
    }),
    null,
    now
  );
  assert.equal(idr.exchangeRate, 0.00036242);
  assert.equal(idr.cnyAmount, 36.24);
  assert.equal(S.monthlyCost(idr), 36.24);
  assert.equal(S.resolveExchangeRate(idr), 0.00036242);

  assert.equal(
    S.validateSubscription(
      baseSub({ currency: 'USD', cnyAmount: '', exchangeRate: 6.7029 })
    ).ok,
    true
  );
  assert.ok(
    S.validateSubscription(
      baseSub({ currency: 'USD', cnyAmount: '', exchangeRate: '' })
    ).errors.cnyAmount
  );

  const cny = S.normalizeSubscription(baseSub(), null, now);
  assert.equal(cny.cnyAmount, 15);
  assert.equal(cny.exchangeRate, 1);
  assert.equal(cny.exchangeRateDate, '');
  assert.equal(cny.exchangeRateSource, '');
});

test('summarize 汇总月均、分类占比、即将续费与排行', () => {
  const now = localDate(2026, 6, 15);
  const subs = [
    baseSub({
      id: 'a',
      name: 'AI 月付',
      category: 'ai',
      amount: 15,
      cycle: 'monthly',
      startDate: '2026-06-18',
    }),
    baseSub({
      id: 'b',
      name: '网盘年付',
      category: 'cloud',
      amount: 120,
      cycle: 'yearly',
      startDate: '2025-06-25',
    }),
    baseSub({
      id: 'c',
      name: '一次性买断',
      category: 'software',
      amount: 50,
      cycle: 'once',
      startDate: '2026-06-01',
    }),
  ];
  const summary = S.summarize(subs, now);
  assert.equal(summary.count, 3);
  assert.equal(summary.recurringCount, 2);
  assert.equal(summary.monthlyTotal, 25);
  assert.equal(summary.annualTotal, 300);
  assert.equal(summary.upcomingCount, 2);
  assert.equal(summary.dueSoonCount, 1);
  assert.deepEqual(
    summary.upcoming.map((item) => [item.id, item.days, item.nextDate]),
    [
      ['a', 3, '2026-06-18'],
      ['b', 10, '2026-06-25'],
    ]
  );
  assert.deepEqual(
    summary.ranking.map((item) => [item.id, item.monthly]),
    [
      ['a', 15],
      ['b', 10],
    ]
  );
  assert.equal(summary.categoryBreakdown.length, 2);
  assert.equal(summary.categoryBreakdown[0].value, 'ai');
  assert.equal(summary.categoryBreakdown[0].monthly, 15);
  assert.equal(summary.categoryBreakdown[0].percent, 60);
  assert.equal(summary.categoryBreakdown[1].value, 'cloud');
  assert.equal(summary.categoryBreakdown[1].monthly, 10);
  assert.equal(summary.categoryBreakdown[1].percent, 40);

  const empty = S.summarize([], now);
  assert.equal(empty.monthlyTotal, 0);
  assert.equal(empty.categoryBreakdown.length, 0);
  assert.equal(empty.upcomingCount, 0);
  assert.equal(empty.dueSoonCount, 0);
});

test('createSeedSubscriptions 生成 6 条合法示例，外币按内置汇率折算，月均合计 ¥275.12', () => {
  const now = localDate(2026, 6, 15);
  const seeds = S.createSeedSubscriptions(now);
  assert.equal(seeds.length, 6);
  seeds.forEach((seed) => {
    assert.equal(S.validateSubscription(seed).ok, true, seed.name);
  });
  const summary = S.summarize(seeds, now);
  assert.equal(summary.count, 6);
  assert.equal(summary.recurringCount, 6);
  assert.ok(Math.abs(summary.monthlyTotal - 275.12) < 1e-9);
  assert.ok(Math.abs(summary.annualTotal - 3301.44) < 1e-9);
  assert.equal(summary.upcomingCount, 5);
  assert.equal(summary.dueSoonCount, 0);
  assert.equal(summary.ranking[0].id, 'seed_chatgpt');
  assert.equal(summary.upcoming[0].id, 'seed_chatgpt');
  assert.equal(summary.upcoming[0].nextDate, '2026-06-26');
});

test('dateOffset 跨月与跨年正确', () => {
  const now = localDate(2026, 1, 1);
  assert.equal(S.dateOffset(now, -1), '2025-12-31');
  assert.equal(S.dateOffset(now, 30), '2026-01-31');
  assert.equal(S.dateOffset(now, 31), '2026-02-01');
});

test('自定义周期：每 x 天 / x 个月 / x 年都能解析、校验与折算', () => {
  const everyTwoMonths = S.getSchedule({
    cycle: 'custom',
    intervalCount: 2,
    intervalUnit: 'month',
  });
  assert.equal(everyTwoMonths.label, '每2个月');
  assert.equal(everyTwoMonths.months, 2);
  assert.equal(
    S.monthlyCost(baseSub({
      cycle: 'custom',
      intervalCount: 2,
      intervalUnit: 'month',
      amount: 30,
    })),
    15
  );

  const everyThreeYears = S.getSchedule({
    cycle: 'custom',
    intervalCount: 3,
    intervalUnit: 'year',
  });
  assert.equal(everyThreeYears.label, '每3年');
  assert.equal(everyThreeYears.months, 36);
  assert.equal(
    S.monthlyCost(baseSub({
      cycle: 'custom',
      intervalCount: 3,
      intervalUnit: 'year',
      amount: 360,
    })),
    10
  );

  const everyTenDays = S.getSchedule({
    cycle: 'custom',
    intervalCount: 10,
    intervalUnit: 'day',
  });
  assert.equal(everyTenDays.label, '每10天');
  assert.ok(Math.abs(everyTenDays.months - 10 / S.DAYS_PER_MONTH) < 1e-9);
  assert.ok(
    Math.abs(
      S.monthlyCost(baseSub({
        cycle: 'custom',
        intervalCount: 10,
        intervalUnit: 'day',
        amount: 30,
      })) -
        3 * S.DAYS_PER_MONTH
    ) < 1e-9
  );

  const oldData = S.getSchedule({ cycle: 'monthly' });
  assert.equal(oldData.label, '每月');
  assert.equal(oldData.months, 1);

  const valid = {
    name: '自定义',
    amount: 10,
    currency: 'CNY',
    cycle: 'custom',
    intervalCount: 2,
    intervalUnit: 'month',
    startDate: '2026-01-01',
  };
  assert.equal(S.validateSubscription(valid).ok, true);
  [0, 1.5, 10000, '', null].forEach((intervalCount) => {
    const result = S.validateSubscription(
      Object.assign({}, valid, { intervalCount })
    );
    assert.equal(result.ok, false);
    assert.ok(result.errors.intervalCount);
  });
  const badUnit = S.validateSubscription(
    Object.assign({}, valid, { intervalUnit: 'week' })
  );
  assert.equal(badUnit.ok, false);
  assert.ok(badUnit.errors.intervalUnit);
});

test('自定义周期的下一次续费按天 / 月 / 年锚定', () => {
  const everyTwoMonths = {
    cycle: 'custom',
    intervalCount: 2,
    intervalUnit: 'month',
    startDate: '2026-01-31',
  };
  assert.equal(
    S.formatDate(S.nextRenewal(everyTwoMonths, localDate(2026, 2, 1))),
    '2026-03-31'
  );
  assert.equal(
    S.formatDate(S.nextRenewal(everyTwoMonths, localDate(2026, 4, 1))),
    '2026-05-31'
  );

  const everyTenDays = {
    cycle: 'custom',
    intervalCount: 10,
    intervalUnit: 'day',
    startDate: '2026-01-01',
  };
  assert.equal(
    S.formatDate(S.nextRenewal(everyTenDays, localDate(2026, 1, 15))),
    '2026-01-21'
  );
  assert.equal(
    S.formatDate(S.nextRenewal(everyTenDays, localDate(2026, 1, 21))),
    '2026-01-21'
  );

  const everyTwoYears = {
    cycle: 'custom',
    intervalCount: 2,
    intervalUnit: 'year',
    startDate: '2024-02-29',
  };
  assert.equal(
    S.formatDate(S.nextRenewal(everyTwoYears, localDate(2024, 3, 1))),
    '2026-02-28'
  );
  assert.equal(
    S.formatDate(S.nextRenewal(everyTwoYears, localDate(2026, 3, 1))),
    '2028-02-29'
  );
});

test('免费试用：试用期内下一次就是试用结束后的首次扣费', () => {
  const sub = baseSub({
    cycle: 'monthly',
    startDate: '2026-06-01',
    trialEnabled: true,
    trialDays: 7,
  });
  assert.equal(S.trialDays(sub), 7);
  assert.equal(S.formatDate(S.getBillingStart(sub)), '2026-06-08');
  assert.equal(S.isInTrial(sub, localDate(2026, 6, 5)), true);
  assert.equal(S.isInTrial(sub, localDate(2026, 6, 8)), false);
  assert.equal(
    S.formatDate(S.nextRenewal(sub, localDate(2026, 6, 5))),
    '2026-06-08'
  );
  assert.equal(
    S.formatDate(S.nextRenewal(sub, localDate(2026, 6, 8))),
    '2026-06-08'
  );
  assert.equal(
    S.formatDate(S.nextRenewal(sub, localDate(2026, 6, 9))),
    '2026-07-08'
  );

  const trialOff = Object.assign({}, sub, { trialEnabled: false });
  assert.equal(S.trialDays(trialOff), 0);
  assert.equal(S.isInTrial(trialOff, localDate(2026, 6, 5)), false);
  assert.equal(
    S.formatDate(S.nextRenewal(trialOff, localDate(2026, 6, 5))),
    '2026-07-01'
  );

  const invalid = S.validateSubscription(
    baseSub({ trialEnabled: true, trialDays: 0 })
  );
  assert.equal(invalid.ok, false);
  assert.ok(invalid.errors.trialDays);
  assert.equal(
    S.validateSubscription(
      baseSub({ trialEnabled: true, trialDays: 366 })
    ).ok,
    false
  );
  assert.equal(
    S.validateSubscription(
      S.normalizeSubscription(
        baseSub({ trialEnabled: true, trialDays: 30 }),
        null,
        localDate(2026, 6, 15)
      )
    ).ok,
    true
  );
});

test('一次性付费：不计入月均、无周期，带试用时只记首次扣费', () => {
  const now = localDate(2026, 6, 5);
  const sub = baseSub({
    cycle: 'once',
    amount: 648,
    startDate: '2026-06-01',
    trialEnabled: true,
    trialDays: 7,
  });
  assert.equal(S.getSchedule(sub).recurring, false);
  assert.equal(S.getSchedule(sub).label, '一次性（买断/终身）');
  assert.equal(S.monthlyCost(sub), 0);
  assert.equal(S.isInTrial(sub, now), true);
  assert.equal(S.formatDate(S.nextRenewal(sub, now)), '2026-06-08');
  assert.equal(
    S.formatDate(S.nextRenewal(sub, localDate(2026, 6, 8))),
    '2026-06-08'
  );
  assert.equal(S.nextRenewal(sub, localDate(2026, 6, 9)), null);

  const normalized = S.normalizeSubscription(
    sub,
    null,
    localDate(2026, 6, 15)
  );
  assert.equal(normalized.cycle, 'once');
  assert.equal(normalized.intervalUnit, 'none');
  assert.equal(normalized.intervalCount, 0);
  assert.equal(normalized.trialEnabled, true);
  assert.equal(normalized.trialDays, 7);

  const plain = Object.assign({}, sub, { trialEnabled: false });
  assert.equal(S.nextRenewal(plain, now), null);
});

test('汇总和规范化：保留付款方式、图标与试用状态，买断不摊月均', () => {
  const now = localDate(2026, 6, 15);
  const trial = S.normalizeSubscription(
    baseSub({
      name: '试用中的 AI',
      amount: 30,
      cycle: 'monthly',
      startDate: '2026-06-10',
      trialEnabled: true,
      trialDays: 7,
      paymentMethod: 'alipay',
      iconId: 'openai',
    }),
    null,
    now
  );
  const once = S.normalizeSubscription(
    baseSub({
      name: '买断软件',
      amount: 648,
      cycle: 'once',
      startDate: '2026-06-01',
      paymentMethod: 'apple',
      iconId: 'custom',
      customIconPath: 'wxfile://custom.png',
    }),
    null,
    now
  );
  assert.equal(trial.paymentMethod, 'alipay');
  assert.equal(trial.iconId, 'openai');
  assert.equal(once.paymentMethod, 'apple');
  assert.equal(once.customIconPath, 'wxfile://custom.png');
  assert.equal(once.cycle, 'once');

  const summary = S.summarize([trial, once], now);
  assert.equal(summary.count, 2);
  assert.equal(summary.recurringCount, 1);
  assert.equal(summary.activeTrialCount, 1);
  assert.equal(summary.monthlyTotal, 30);
  assert.equal(summary.upcomingCount, 1);
  assert.equal(summary.upcoming[0].name, '试用中的 AI');
  assert.equal(summary.upcoming[0].trialActive, true);
  assert.equal(summary.upcoming[0].trialDaysLeft, 2);
  assert.equal(summary.upcoming[0].days, 2);
  assert.equal(summary.upcoming[0].scheduleLabel, '每月');
  assert.equal(summary.ranking.length, 1);
  assert.equal(summary.ranking[0].paymentMethod, 'alipay');
});

test('月历数据：按扣费日打点、试用首扣标记、同日折叠与前后补齐', () => {
  const now = localDate(2026, 6, 15);
  const subs = [
    baseSub({ name: '订阅 A', startDate: '2026-06-10' }),
    baseSub({ name: '订阅 B', cycle: 'quarterly', startDate: '2025-12-10' }),
    baseSub({ name: '订阅 C', cycle: 'yearly', startDate: '2025-06-10' }),
    baseSub({ name: '每日打卡会员', cycle: 'custom', intervalCount: 7, intervalUnit: 'day', startDate: '2026-06-02' }),
    baseSub({ name: 'Free Trial Plus', startDate: '2026-06-01', trialEnabled: true, trialDays: 3 }),
  ];
  const calendar = S.buildMonthCalendar(subs, 2026, 6, now);
  assert.equal(calendar.label, '2026年6月');
  assert.equal(calendar.cells.length, 35);
  assert.equal(calendar.cells[0].blank, true);
  assert.equal(calendar.eventCount, 9);

  const dayCell = (day) =>
    calendar.cells.find((cell) => !cell.blank && cell.day === day);
  assert.equal(dayCell(15).isToday, true);
  assert.equal(dayCell(14).isToday, false);
  assert.equal(dayCell(10).events.length, 2);
  assert.equal(dayCell(10).moreCount, 1);
  assert.equal(dayCell(10).eventCount, 3);
  assert.deepEqual(
    dayCell(10).events.map((event) => event.label),
    ['订阅 A', '订阅 B']
  );
  assert.equal(dayCell(10).events[0].tone, 'ai');
  [2, 9, 16, 23, 30].forEach((day) => {
    assert.equal(dayCell(day).events[0].name, '每日打卡会员');
  });
  assert.equal(dayCell(4).events[0].name, 'Free Trial Plus');
  assert.equal(dayCell(4).events[0].trialFirstCharge, true);
  assert.equal(calendar.cells.filter((cell) => cell.blank).length, 5);
});
