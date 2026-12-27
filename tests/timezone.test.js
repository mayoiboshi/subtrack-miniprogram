const test = require('node:test');
const assert = require('node:assert/strict');

const TZ = require('../utils/timezone');
const S = require('../utils/subscriptions');

const HOUR = 3600000;

function zoned(year, month, day, hour, minute, zone) {
  return TZ.zonedDateTimeToTimestamp(year, month, day, hour, minute, 0, zone);
}

function paidTrial(overrides) {
  return Object.assign(
    {
      id: 'trial_1',
      name: 'AI 低价试用',
      category: 'ai',
      amount: 30,
      currency: 'CNY',
      cnyAmount: 30,
      cycle: 'monthly',
      intervalCount: 1,
      intervalUnit: 'month',
      startAt: Date.UTC(2026, 0, 10, 4, 0, 0),
      timeZone: 'UTC',
      trialEnabled: true,
      trialDays: 7,
      trialPrice: 9.9,
      autoRenew: true,
    },
    overrides || {}
  );
}

test('时区模块：同一时间戳在上海、纽约与 UTC 的墙上时间不同', () => {
  const instant = Date.UTC(2026, 0, 1, 0, 30, 0);
  assert.equal(TZ.getZonedDateKey(instant, 'Asia/Shanghai'), '2026-01-01');
  assert.equal(TZ.getZonedDateKey(instant, 'America/New_York'), '2025-12-31');
  assert.equal(TZ.getZonedDateKey(instant, 'UTC'), '2026-01-01');
  assert.deepEqual(TZ.getZonedParts(instant, 'Asia/Shanghai'), {
    year: 2026,
    month: 1,
    day: 1,
    hour: 8,
    minute: 30,
    second: 0,
  });
  assert.deepEqual(TZ.getZonedParts(instant, 'America/New_York'), {
    year: 2025,
    month: 12,
    day: 31,
    hour: 19,
    minute: 30,
    second: 0,
  });
  assert.equal(zoned(2026, 1, 1, 8, 30, 'Asia/Shanghai'), instant);
  assert.equal(zoned(2025, 12, 31, 19, 30, 'America/New_York'), instant);
  assert.equal(TZ.getOffsetMinutes(instant, 'Asia/Shanghai'), 480);
  assert.equal(TZ.getOffsetMinutes(instant, 'America/New_York'), -300);
  assert.equal(TZ.formatOffset(instant, 'Asia/Shanghai'), 'UTC+08:00');
  assert.equal(TZ.formatOffset(instant, 'America/New_York'), 'UTC-05:00');
});

test('时区模块：纽约春季跳时缺口落到 03:30，秋季重复时刻取较早一次', () => {
  const spring = zoned(2026, 3, 8, 2, 30, 'America/New_York');
  assert.equal(spring, Date.UTC(2026, 2, 8, 7, 30, 0));
  assert.deepEqual(TZ.getZonedParts(spring, 'America/New_York'), {
    year: 2026,
    month: 3,
    day: 8,
    hour: 3,
    minute: 30,
    second: 0,
  });

  const fall = zoned(2026, 11, 1, 1, 30, 'America/New_York');
  assert.equal(fall, Date.UTC(2026, 10, 1, 5, 30, 0));
  assert.equal(TZ.getOffsetMinutes(fall, 'America/New_York'), -240);
  assert.equal(
    TZ.getOffsetMinutes(Date.UTC(2026, 10, 1, 6, 30, 0), 'America/New_York'),
    -300
  );
});

test('时区模块：按自然日 / 月推进时保持墙上时间并正确处理夏令时', () => {
  const before = zoned(2026, 3, 7, 9, 0, 'America/New_York');
  const after = TZ.addZonedDays(before, 1, 'America/New_York');
  assert.equal(after - before, 23 * HOUR);
  const parts = TZ.getZonedParts(after, 'America/New_York');
  assert.equal(parts.day, 8);
  assert.equal(parts.hour, 9);
  assert.equal(TZ.getOffsetMinutes(after, 'America/New_York'), -240);

  const jan31 = zoned(2026, 1, 31, 23, 30, 'America/Los_Angeles');
  const feb = TZ.addZonedMonths(jan31, 1, 'America/Los_Angeles');
  assert.deepEqual(TZ.getZonedParts(feb, 'America/Los_Angeles'), {
    year: 2026,
    month: 2,
    day: 28,
    hour: 23,
    minute: 30,
    second: 0,
  });
  const mar = TZ.addZonedMonths(jan31, 2, 'America/Los_Angeles');
  assert.equal(TZ.getZonedParts(mar, 'America/Los_Angeles').day, 31);
  const leap = TZ.addZonedMonths(zoned(2024, 2, 29, 8, 0, 'UTC'), 12, 'UTC');
  assert.equal(TZ.getZonedDateKey(leap, 'UTC'), '2025-02-28');
});

test('时区模块：自然日差、时区名校验与选项覆盖', () => {
  const now = Date.UTC(2026, 2, 8, 4, 30, 0); // 纽约 3 月 7 日 23:30
  const target = zoned(2026, 3, 8, 9, 0, 'America/New_York');
  assert.equal(TZ.daysBetweenInZone(target, now, 'America/New_York'), 1);
  assert.equal(TZ.daysBetweenInZone(target, now, 'Asia/Shanghai'), 0);
  assert.equal(TZ.daysBetweenInZone(now, target, 'America/New_York'), -1);

  assert.equal(TZ.isValidTimeZone('Asia/Shanghai'), true);
  assert.equal(TZ.isValidTimeZone('Mars/Olympus'), false);
  assert.equal(TZ.isValidTimeZone(''), false);
  assert.equal(TZ.normalizeTimeZone('Bad/Zone', 'Asia/Tokyo'), 'Asia/Tokyo');
  assert.equal(TZ.normalizeTimeZone('Bad/Zone', 'Bad/Zone'), TZ.getDeviceTimeZone());

  const options = TZ.getTimeZoneOptions(Date.UTC(2026, 0, 1));
  assert.ok(options.length >= 20);
  assert.ok(options.every((item) => TZ.isValidTimeZone(item.value)));
  assert.ok(options[0].label.includes('UTC+08:00'));
  assert.ok(options.find((item) => item.value === 'UTC').label.includes('UTC+00:00'));
});

test('时间戳开始时间：按订阅时区锚定，跨夏令时保持当地扣费时刻', () => {
  const zone = 'America/New_York';
  const startAt = zoned(2026, 1, 15, 9, 0, zone);
  const sub = {
    amount: 30,
    currency: 'CNY',
    cnyAmount: 30,
    cycle: 'monthly',
    startAt,
    timeZone: zone,
    trialEnabled: false,
  };
  const before = new Date(startAt - 60000);
  assert.equal(S.nextRenewal(sub, before).getTime(), startAt);
  assert.equal(S.nextRenewal(sub, new Date(startAt)).getTime(), startAt);
  assert.equal(
    S.nextRenewal(sub, new Date(startAt + 1000)).getTime(),
    zoned(2026, 2, 15, 9, 0, zone)
  );
  assert.equal(
    S.nextRenewal(sub, zoned(2026, 2, 15, 9, 0, zone)).getTime(),
    zoned(2026, 2, 15, 9, 0, zone)
  );
  assert.equal(
    S.nextRenewal(sub, zoned(2026, 2, 15, 9, 0, zone) + 1000).getTime(),
    zoned(2026, 3, 15, 9, 0, zone)
  );
  assert.equal(TZ.getZonedParts(zoned(2026, 3, 15, 9, 0, zone), zone).hour, 9);
  assert.equal(TZ.getOffsetMinutes(zoned(2026, 3, 15, 9, 0, zone), zone), -240);

  assert.equal(S.monthlyCost(sub), 30 / 1);
  assert.equal(S.monthlyCost(Object.assign({}, sub, { cycle: 'yearly' })), 2.5);
});

test('月末锚点：洛杉矶 1 月 31 日 23:30 的开始时间戳顺延到 2 月 28 日与 3 月 31 日', () => {
  const zone = 'America/Los_Angeles';
  const startAt = zoned(2026, 1, 31, 23, 30, zone);
  const sub = {
    cycle: 'monthly',
    startAt,
    timeZone: zone,
    trialEnabled: false,
  };
  const first = S.nextRenewal(sub, startAt + 1000);
  const second = S.nextRenewal(sub, first.getTime() + 1000);
  assert.equal(first.getTime(), zoned(2026, 2, 28, 23, 30, zone));
  assert.equal(second.getTime(), zoned(2026, 3, 31, 23, 30, zone));
  assert.equal(S.formatDateTime(startAt, zone), '2026年1月31日 23:30');
  assert.equal(S.formatDateTime(startAt, 'Asia/Shanghai'), '2026年2月1日 15:30');
  assert.equal(S.formatShortDateTime(startAt, zone), '1月31日 23:30');
});

test('自然日倒计时按订阅时区，而不是设备时区', () => {
  const zone = 'America/New_York';
  const startAt = zoned(2025, 12, 31, 19, 30, zone); // UTC 2026-01-01 00:30
  const sub = {
    cycle: 'monthly',
    startAt,
    timeZone: zone,
    trialEnabled: false,
  };
  const now = new Date(Date.UTC(2026, 0, 1, 0, 31, 0));
  const next = S.nextRenewal(sub, now);
  assert.equal(next.getTime(), zoned(2026, 1, 31, 19, 30, zone));
  assert.equal(S.daysUntil(next, now, zone), 31);
  assert.equal(S.daysUntil(next, now, 'Asia/Shanghai'), 31);
  assert.equal(S.formatDate(next, zone), '2026-01-31');
  assert.equal(S.formatDate(next, 'Asia/Shanghai'), '2026-02-01');
  const soon = Date.UTC(2026, 0, 1, 5, 30, 0);
  assert.equal(S.daysUntil(soon, now, zone), 1);
  assert.equal(S.daysUntil(soon, now, 'Asia/Shanghai'), 0);
});

test('旧数据只有 startDate 时仍按当地自然日粒度工作，不被解释为 UTC 午夜', () => {
  const legacy = { startDate: '2026-06-15', cycle: 'monthly' };
  const localNoon = new Date(2026, 5, 15, 12, 0, 0);
  const next = S.nextRenewal(legacy, localNoon);
  assert.ok(next instanceof Date);
  assert.equal(next.getFullYear(), 2026);
  assert.equal(next.getMonth(), 5);
  assert.equal(next.getDate(), 15);
  assert.equal(next.getHours(), 0);
  assert.equal(S.isInTrial(legacy, localNoon), false);
  assert.equal(S.nextRenewal({ startDate: '2026-06-10', cycle: 'monthly' }, localNoon).getDate(), 10);
  assert.equal(S.nextRenewal({ startDate: '2026-06-10', cycle: 'monthly' }, localNoon).getMonth(), 6);
});

test('低价试用：开始瞬间扣试用价，试用期内预告常规首扣，结束当天按常规价', () => {
  const startAt = Date.UTC(2026, 0, 10, 4, 0, 0);
  const billing = Date.UTC(2026, 0, 17, 4, 0, 0);
  const sub = paidTrial({ startAt });

  const before = new Date(startAt - 1000);
  assert.equal(S.isInTrial(sub, before), false);
  assert.equal(S.nextRenewal(sub, before).getTime(), startAt);
  assert.equal(S.isTrialCharge(sub, S.nextRenewal(sub, before)), true);

  const atStart = new Date(startAt);
  assert.equal(S.isInTrial(sub, atStart), true);
  assert.equal(S.nextRenewal(sub, atStart).getTime(), startAt);
  assert.equal(S.isTrialCharge(sub, atStart), true);
  assert.equal(S.getBillingStart(sub).getTime(), billing);

  const during = new Date(Date.UTC(2026, 0, 11, 4, 0, 0));
  assert.equal(S.isInTrial(sub, during), true);
  assert.equal(S.nextRenewal(sub, during).getTime(), billing);
  assert.equal(S.isTrialCharge(sub, S.nextRenewal(sub, during)), false);

  const atBilling = new Date(billing);
  assert.equal(S.isInTrial(sub, atBilling), false);
  assert.equal(S.nextRenewal(sub, atBilling).getTime(), billing);
  assert.equal(S.isTrialCharge(sub, atBilling), false);

  const after = new Date(billing + 1000);
  assert.equal(S.nextRenewal(sub, after).getTime(), Date.UTC(2026, 1, 17, 4, 0, 0));
  assert.equal(S.isInTrial(sub, after), false);
});

test('免费试用不产生开始扣费，只在试用结束日产生一次常规扣费', () => {
  const startAt = Date.UTC(2026, 0, 10, 4, 0, 0);
  const billing = Date.UTC(2026, 0, 17, 4, 0, 0);
  const sub = paidTrial({ startAt, trialPrice: 0 });
  assert.equal(S.isPaidTrial(sub), false);
  assert.equal(S.trialPrice(sub), 0);
  assert.equal(S.nextRenewal(sub, new Date(startAt - 1000)).getTime(), billing);
  assert.equal(S.nextRenewal(sub, new Date(startAt)).getTime(), billing);
  assert.equal(S.isTrialCharge(sub, new Date(startAt)), false);
  assert.equal(S.isTrialCharge(sub, new Date(billing)), false);
  assert.deepEqual(
    S.renewalsBetween(sub, new Date(Date.UTC(2026, 0, 1)), new Date(Date.UTC(2026, 0, 31, 23, 59))).map((d) => d.getTime()),
    [billing]
  );
});

test('低价试用月历事件：试用开始与常规首扣是两笔不同金额含义的事件', () => {
  const sub = paidTrial({});
  const from = new Date(Date.UTC(2026, 0, 1));
  const to = new Date(Date.UTC(2026, 0, 31, 23, 59, 59));
  assert.deepEqual(
    S.renewalsBetween(sub, from, to).map((d) => d.getTime()),
    [Date.UTC(2026, 0, 10, 4, 0, 0), Date.UTC(2026, 0, 17, 4, 0, 0)]
  );
  const calendar = S.buildMonthCalendar([sub], 2026, 1, new Date(Date.UTC(2026, 0, 2)));
  const day10 = calendar.cells.find((cell) => cell.date === '2026-01-10');
  const day17 = calendar.cells.find((cell) => cell.date === '2026-01-17');
  assert.equal(day10.events.length, 1);
  assert.equal(day10.events[0].trialCharge, true);
  assert.equal(day10.events[0].trialFirstCharge, false);
  assert.equal(day17.events.length, 1);
  assert.equal(day17.events[0].trialCharge, false);
  assert.equal(day17.events[0].trialFirstCharge, true);
});

test('付费试用的日历归日按订阅时区：同一 UTC 瞬间在洛杉矶仍是前一天', () => {
  const zone = 'America/Los_Angeles';
  const startAt = zoned(2026, 1, 31, 20, 0, zone); // UTC 2026-02-01 04:00
  const sub = paidTrial({ startAt, timeZone: zone });
  const jan = S.buildMonthCalendar([sub], 2026, 1, startAt);
  const feb = S.buildMonthCalendar([sub], 2026, 2, startAt);
  const jan31 = jan.cells.find((cell) => cell.date === '2026-01-31');
  assert.equal(jan31.events.length, 1);
  assert.equal(jan31.events[0].trialCharge, true);
  assert.equal(jan.cells.find((cell) => cell.date === '2026-02-01'), undefined);
  assert.equal(feb.cells.find((cell) => cell.date === '2026-02-01').events.length, 0);
  const feb7 = feb.cells.find((cell) => cell.date === '2026-02-07');
  assert.equal(feb7.events.length, 1);
  assert.equal(feb7.events[0].trialCharge, false);
  assert.equal(feb7.events[0].trialFirstCharge, true);
  assert.equal(feb.eventCount, 1);
});

test('低价试用跨夏令时：纽约 3 月 5 日 09:00 起 7 天，到 3 月 12 日 09:00（已切换 EDT）', () => {
  const zone = 'America/New_York';
  const startAt = zoned(2026, 3, 5, 9, 0, zone);
  const sub = paidTrial({ startAt, timeZone: zone, trialPrice: 5 });
  const billing = S.getBillingStart(sub);
  assert.equal(billing.getTime(), zoned(2026, 3, 12, 9, 0, zone));
  assert.equal(billing.getTime() - startAt, 167 * HOUR);
  assert.deepEqual(TZ.getZonedParts(billing, zone), {
    year: 2026,
    month: 3,
    day: 12,
    hour: 9,
    minute: 0,
    second: 0,
  });
  assert.equal(S.isInTrial(sub, new Date(startAt + 166 * HOUR)), true);
  assert.equal(S.isInTrial(sub, billing), false);
});

test('一次性低价试用：依次只有试用扣费与常规首扣，之后没有续费日', () => {
  const sub = paidTrial({ cycle: 'once', autoRenew: false });
  const startAt = sub.startAt;
  const billing = Date.UTC(2026, 0, 17, 4, 0, 0);
  assert.equal(S.nextRenewal(sub, new Date(startAt - 1000)).getTime(), startAt);
  assert.equal(S.nextRenewal(sub, new Date(startAt)).getTime(), startAt);
  assert.equal(S.nextRenewal(sub, new Date(startAt + 1000)).getTime(), billing);
  assert.equal(S.nextRenewal(sub, new Date(billing)).getTime(), billing);
  assert.equal(S.nextRenewal(sub, new Date(billing + 1000)), null);
  assert.deepEqual(
    S.renewalsBetween(sub, new Date(Date.UTC(2026, 0, 1)), new Date(Date.UTC(2026, 1, 1))).map((d) => d.getTime()),
    [startAt, billing]
  );
  assert.equal(S.monthlyCost(sub), 0);
});

test('试用价校验：可为 0 或低于常规价的金额，拒绝负数、等于或高于常规价', () => {
  assert.equal(S.validateSubscription(paidTrial({ trialPrice: '' })).ok, true);
  assert.equal(S.validateSubscription(paidTrial({ trialPrice: 0 })).ok, true);
  assert.equal(S.validateSubscription(paidTrial({ trialPrice: 29.99 })).ok, true);
  assert.equal(S.validateSubscription(paidTrial({ trialPrice: -0.01 })).ok, false);
  assert.match(
    S.validateSubscription(paidTrial({ trialPrice: -0.01 })).errors.trialPrice,
    /不能小于 0/
  );
  for (const bad of [30, 31, '30.004']) {
    const result = S.validateSubscription(paidTrial({ trialPrice: bad }));
    assert.equal(result.ok, false, String(bad));
    assert.match(result.errors.trialPrice, /低于常规价/);
  }
  assert.equal(S.validateSubscription(paidTrial({ timeZone: 'Bad/Zone' })).errors.timeZone, '请选择有效时区');
  assert.equal(
    S.validateSubscription(paidTrial({ startAt: null, startDate: undefined })).errors.startDate,
    '请选择开始日期和时间'
  );
});

test('normalizeSubscription 输出数字时间戳、IANA 时区与两位小数试用价', () => {
  const input = paidTrial({ trialPrice: '9.999', startDate: '2020-01-01', startTime: '00:00' });
  const created = S.normalizeSubscription(input, null, new Date('2026-01-01T00:00:00Z'));
  assert.equal(created.startAt, input.startAt);
  assert.equal(typeof created.startAt, 'number');
  assert.equal(created.startDate, undefined);
  assert.equal(created.startTime, undefined);
  assert.equal(created.timeZone, 'UTC');
  assert.equal(created.trialPrice, 10);
  assert.equal(created.trialDays, 7);
  assert.equal(S.monthlyCost(created), 30);
  assert.equal(S.annualCost(created), 360);

  const free = S.normalizeSubscription(paidTrial({ trialPrice: '' }), null, new Date('2026-01-01T00:00:00Z'));
  assert.equal(free.trialPrice, 0);
  const disabled = S.normalizeSubscription(paidTrial({ trialEnabled: false, trialPrice: 9.9 }), null, new Date('2026-01-01T00:00:00Z'));
  assert.equal(disabled.trialPrice, 0);
  assert.equal(disabled.trialDays, 0);
});

test('汇总：低价试用不摊薄月均，试用扣费按试用价预告，常规期恢复原价', () => {
  const sub = paidTrial({});
  const before = new Date(Date.UTC(2026, 0, 9));
  const summary = S.summarize([sub], before);
  assert.equal(summary.monthlyTotal, 30);
  assert.equal(summary.annualTotal, 360);
  assert.equal(summary.activeTrialCount, 0);
  assert.equal(summary.upcoming.length, 1);
  assert.equal(summary.upcoming[0].amount, 9.9);
  assert.equal(summary.upcoming[0].trialCharge, true);
  assert.equal(summary.upcoming[0].days, 1);

  const during = S.summarize([sub], new Date(Date.UTC(2026, 0, 11)));
  assert.equal(during.monthlyTotal, 30);
  assert.equal(during.activeTrialCount, 1);
  assert.equal(during.upcoming[0].amount, 30);
  assert.equal(during.upcoming[0].trialCharge, false);
  assert.equal(during.upcoming[0].days, 6);
  assert.equal(during.upcoming[0].nextTime, '04:00');
});
