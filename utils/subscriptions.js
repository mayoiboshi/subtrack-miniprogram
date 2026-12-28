/**
 * 订阅数据的纯函数层：不依赖 wx API，可在 Node 里直接测试。
 * 金额统一用「人民币月均」做汇总；外币订阅按 exchangeRate 自动折算 cnyAmount。
 */

const { matchBrandByName } = require('./catalog');
const { FALLBACK_RATES, FALLBACK_DATE, validDateText } = require('./exchange');
const TZ = require('./timezone');

const DAYS_PER_MONTH = 365.2425 / 12;

const CYCLES = [
  { value: 'monthly', label: '每月', short: '月', months: 1 },
  { value: 'quarterly', label: '每季度', short: '季', months: 3 },
  { value: 'yearly', label: '每年', short: '年', months: 12 },
  { value: 'custom', label: '自定义', short: '自定', months: 0 },
  { value: 'once', label: '一次性（买断/终身）', short: '买断', months: 0 },
];

const INTERVAL_UNITS = [
  { value: 'day', label: '天', singular: '天' },
  { value: 'month', label: '月', singular: '个月' },
  { value: 'year', label: '年', singular: '年' },
];

const PAYMENT_METHODS = [
  { value: 'wechat', label: '微信支付' },
  { value: 'alipay', label: '支付宝' },
  { value: 'bank', label: '银行卡' },
  { value: 'apple', label: 'Apple Pay' },
  { value: 'unionpay', label: '云闪付' },
  { value: 'other', label: '其他' },
];

const CATEGORIES = [
  { value: 'music', label: '音乐', icon: '🎵', color: '#FF5C7A', bg: '#FFE8EE' },
  { value: 'ai', label: 'AI 工具', icon: '🤖', color: '#6C5CE7', bg: '#ECE9FF' },
  { value: 'cloud', label: '网盘存储', icon: '☁️', color: '#0EA5E9', bg: '#E1F4FF' },
  { value: 'video', label: '视频', icon: '🎬', color: '#F97316', bg: '#FFEFDF' },
  { value: 'software', label: '软件工具', icon: '🧰', color: '#10B981', bg: '#E0F7EE' },
  { value: 'reading', label: '阅读学习', icon: '📚', color: '#8B5CF6', bg: '#F0E9FF' },
  { value: 'other', label: '其他', icon: '✨', color: '#64748B', bg: '#EEF2F7' },
];

const CURRENCIES = [
  { value: 'CNY', symbol: '¥', label: '人民币 CNY' },
  { value: 'USD', symbol: '$', label: '美元 USD' },
  { value: 'HKD', symbol: 'HK$', label: '港币 HKD' },
  { value: 'JPY', symbol: '¥', label: '日元 JPY' },
  { value: 'EUR', symbol: '€', label: '欧元 EUR' },
  { value: 'GBP', symbol: '£', label: '英镑 GBP' },
  { value: 'AUD', symbol: 'A$', label: '澳大利亚元 AUD' },
  { value: 'CAD', symbol: 'C$', label: '加拿大元 CAD' },
  { value: 'CHF', symbol: 'CHF', label: '瑞士法郎 CHF' },
  { value: 'SGD', symbol: 'S$', label: '新加坡元 SGD' },
  { value: 'KRW', symbol: '₩', label: '韩元 KRW' },
  { value: 'BRL', symbol: 'R$', label: '巴西雷亚尔 BRL' },
  { value: 'TRY', symbol: '₺', label: '土耳其里拉 TRY' },
  { value: 'MXN', symbol: 'MX$', label: '墨西哥比索 MXN' },
  { value: 'THB', symbol: '฿', label: '泰铢 THB' },
  { value: 'MYR', symbol: 'RM', label: '马来西亚林吉特 MYR' },
  { value: 'IDR', symbol: 'Rp', label: '印尼盾 IDR' },
  { value: 'PHP', symbol: '₱', label: '菲律宾比索 PHP' },
  { value: 'INR', symbol: '₹', label: '印度卢比 INR' },
  { value: 'ZAR', symbol: 'R', label: '南非兰特 ZAR' },
  { value: 'CZK', symbol: 'Kč', label: '捷克克朗 CZK' },
  { value: 'DKK', symbol: 'kr', label: '丹麦克朗 DKK' },
  { value: 'HUF', symbol: 'Ft', label: '匈牙利福林 HUF' },
  { value: 'ILS', symbol: '₪', label: '以色列新谢克尔 ILS' },
  { value: 'ISK', symbol: 'kr', label: '冰岛克朗 ISK' },
  { value: 'NOK', symbol: 'kr', label: '挪威克朗 NOK' },
  { value: 'NZD', symbol: 'NZ$', label: '新西兰元 NZD' },
  { value: 'PLN', symbol: 'zł', label: '波兰兹罗提 PLN' },
  { value: 'RON', symbol: 'lei', label: '罗马尼亚列伊 RON' },
  { value: 'SEK', symbol: 'kr', label: '瑞典克朗 SEK' },
];

function indexBy(list, key) {
  const map = Object.create(null);
  list.forEach((item) => {
    map[item[key]] = item;
  });
  return map;
}

const CYCLE_MAP = indexBy(CYCLES, 'value');
const CATEGORY_MAP = indexBy(CATEGORIES, 'value');
const CURRENCY_MAP = indexBy(CURRENCIES, 'value');
const UNIT_MAP = indexBy(INTERVAL_UNITS, 'value');
const PAYMENT_MAP = indexBy(PAYMENT_METHODS, 'value');

function getCycle(value) {
  return CYCLE_MAP[value] || CYCLE_MAP.monthly;
}

function getCategory(value) {
  return CATEGORY_MAP[value] || CATEGORY_MAP.other;
}

function getCurrency(value) {
  return CURRENCY_MAP[value] || CURRENCY_MAP.CNY;
}

function getIntervalUnit(value) {
  return UNIT_MAP[value] || UNIT_MAP.month;
}

function getPaymentMethod(value) {
  return PAYMENT_MAP[value] || PAYMENT_MAP.other;
}

function pad2(n) {
  return n < 10 ? '0' + n : '' + n;
}

/** 'YYYY-MM-DD' -> 本地时区当天 00:00 的 Date；非法日期返回 null */
function parseDate(dateStr) {
  if (typeof dateStr !== 'string') return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(year, month - 1, day);
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return null;
  }
  return date;
}

function formatDate(date, timeZone) {
  if (TZ.isValidTimeZone(timeZone)) {
    return TZ.getZonedDateKey(date, timeZone);
  }
  return (
    date.getFullYear() +
    '-' +
    pad2(date.getMonth() + 1) +
    '-' +
    pad2(date.getDate())
  );
}

function startOfDay(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function addDays(date, days) {
  const result = startOfDay(date);
  result.setDate(result.getDate() + days);
  return result;
}

/** 月份加法：1 月 31 日 + 1 个月 -> 2 月最后一天，而不是溢出到 3 月 */
function addMonths(date, months) {
  const result = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const day = result.getDate();
  result.setDate(1);
  result.setMonth(result.getMonth() + months);
  const lastDay = new Date(
    result.getFullYear(),
    result.getMonth() + 1,
    0
  ).getDate();
  result.setDate(Math.min(day, lastDay));
  return result;
}

function periodLabel(count, unit) {
  const info = getIntervalUnit(unit);
  return '每' + count + info.singular;
}

/**
 * 读取一条订阅的扣费节奏。
 * 老数据没有 intervalCount/intervalUnit 时，继续按 cycle 的预设值工作。
 */
function getSchedule(sub) {
  const data = typeof sub === 'string' ? { cycle: sub } : sub || {};
  const cycle = getCycle(data.cycle).value;
  if (cycle === 'custom') {
    const unit = UNIT_MAP[data.intervalUnit] ? data.intervalUnit : 'month';
    let count = Math.floor(Number(data.intervalCount));
    if (!isFinite(count) || count < 1) count = 1;
    if (count > 9999) count = 9999;
    const months =
      unit === 'day'
        ? count / DAYS_PER_MONTH
        : unit === 'month'
          ? count
          : count * 12;
    return {
      value: 'custom',
      label: periodLabel(count, unit),
      short: getIntervalUnit(unit).label,
      unit,
      count,
      months,
      recurring: true,
    };
  }
  if (cycle === 'once') {
    return {
      value: 'once',
      label: getCycle('once').label,
      short: '买断',
      unit: 'once',
      count: 0,
      months: 0,
      recurring: false,
    };
  }
  const preset = getCycle(cycle);
  return {
    value: preset.value,
    label: preset.label,
    short: preset.short,
    unit: 'month',
    count: preset.months,
    months: preset.months,
    recurring: true,
  };
}

function scheduleLabel(sub) {
  return getSchedule(sub).label;
}

function trialDays(sub) {
  if (!sub || sub.trialEnabled !== true) return 0;
  const days = Math.floor(Number(sub.trialDays));
  if (!isFinite(days) || days < 1 || days > 365) return 0;
  return days;
}

function resolveTimeZone(sub, fallback) {
  return TZ.normalizeTimeZone(sub && sub.timeZone, fallback);
}

/** 解析 'YYYY-MM-DD' + 'HH:mm' 为指定时区的 UTC 毫秒时间戳 */
function parseZonedDateTime(dateStr, timeStr, timeZone) {
  if (typeof dateStr !== 'string') return null;
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  if (!dateMatch) return null;
  const timeMatch = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(timeStr || '00:00');
  if (!timeMatch) return null;
  const year = Number(dateMatch[1]);
  const month = Number(dateMatch[2]);
  const day = Number(dateMatch[3]);
  const hour = Number(timeMatch[1]);
  const minute = Number(timeMatch[2]);
  const second = Number(timeMatch[3] || 0);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  if (hour > 23 || minute > 59 || second > 59) return null;
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return TZ.zonedDateTimeToTimestamp(
    year,
    month,
    day,
    hour,
    minute,
    second,
    timeZone
  );
}

/** 统一取出订阅开始瞬间：优先 startAt 时间戳，旧数据回退到 startDate + startTime */
function resolveStartAt(sub) {
  if (!sub) return null;
  if (
    sub.startAt !== undefined &&
    sub.startAt !== null &&
    sub.startAt !== '' &&
    typeof sub.startAt !== 'boolean'
  ) {
    const stamp = TZ.toTimestamp(sub.startAt);
    if (isFinite(new Date(stamp).getTime())) return stamp;
  }
  const tz = resolveTimeZone(sub);
  const stamp = parseZonedDateTime(sub.startDate, sub.startTime || '00:00', tz);
  return stamp !== null && isFinite(stamp) ? stamp : null;
}

function isLegacyDateOnly(sub) {
  return Boolean(
    sub &&
      (sub.startAt === undefined ||
        sub.startAt === null ||
        sub.startAt === '') &&
      !sub.startTime
  );
}

/** 旧数据只有日期时保持「当天内都算今天」的日粒度语义；新数据按精确瞬间 */
function comparisonInstant(sub, now, timeZone) {
  const ms = now instanceof Date ? now.getTime() : new Date(now || Date.now()).getTime();
  if (!isLegacyDateOnly(sub)) return ms;
  const parts = TZ.getZonedParts(ms, timeZone);
  return TZ.zonedDateTimeToTimestamp(
    parts.year,
    parts.month,
    parts.day,
    0,
    0,
    0,
    timeZone
  );
}

/** 试用价（订阅原币，一次性）。未启用试用或填写非法时按 0（免费）处理 */
function trialPrice(sub) {
  if (!sub || sub.trialEnabled !== true) return 0;
  const value = Number(sub.trialPrice);
  if (!isFinite(value) || value <= 0) return 0;
  return round2(value);
}

function isPaidTrial(sub) {
  return trialDays(sub) > 0 && trialPrice(sub) > 0;
}

/** 真正开始常规计费的瞬间：有试用期时 = 开始时间戳 + 试用天数（按订阅时区的自然日） */
function getBillingStart(sub) {
  const startAt = resolveStartAt(sub);
  if (startAt === null) return null;
  const days = trialDays(sub);
  if (days === 0) return new Date(startAt);
  return new Date(TZ.addZonedDays(startAt, days, resolveTimeZone(sub)));
}

/** 当前是否处于试用期（已开始试用且还没到首次扣费日） */
function isInTrial(sub, now) {
  const timeZone = resolveTimeZone(sub);
  const current = comparisonInstant(sub, now, timeZone);
  const start = resolveStartAt(sub);
  const billing = getBillingStart(sub);
  if (start === null || !billing || trialDays(sub) === 0) return false;
  return start <= current && current < billing.getTime();
}

/** 付费试用在开始瞬间收取低价；返回该瞬间是否为试用扣费 */
function isTrialCharge(sub, when) {
  if (!isPaidTrial(sub) || trialDays(sub) === 0) return false;
  const start = resolveStartAt(sub);
  const target = when instanceof Date ? when.getTime() : Number(when);
  return start !== null && target === start;
}

function advanceBilling(start, schedule, k, timeZone) {
  const stamp = start instanceof Date ? start.getTime() : start;
  const steps = k * schedule.count;
  const zone = TZ.normalizeTimeZone(timeZone);
  if (schedule.unit === 'day') return TZ.addZonedDays(stamp, steps, zone);
  if (schedule.unit === 'year') return TZ.addZonedMonths(stamp, steps * 12, zone);
  return TZ.addZonedMonths(stamp, steps, zone);
}

function firstIndexAtOrAfter(start, schedule, target, timeZone) {
  if (start >= target) return 0;
  let guess;
  if (schedule.unit === 'day') {
    guess = Math.floor(
      TZ.daysBetweenInZone(target, start, timeZone) / schedule.count
    );
    if (guess < 1) guess = 1;
  } else {
    let lo = 0;
    let hi = 1;
    while (
      advanceBilling(start, schedule, hi, timeZone) < target &&
      hi < 100000
    ) {
      hi *= 2;
    }
    while (lo < hi) {
      const mid = Math.floor((lo + hi) / 2);
      if (advanceBilling(start, schedule, mid, timeZone) >= target) hi = mid;
      else lo = mid + 1;
    }
    guess = lo;
  }
  if (schedule.unit === 'day') {
    while (
      guess > 0 &&
      advanceBilling(start, schedule, guess - 1, timeZone) >= target
    ) {
      guess -= 1;
    }
  }
  while (
    guess < 100000 &&
    advanceBilling(start, schedule, guess, timeZone) < target
  ) {
    guess += 1;
  }
  return guess;
}

/**
 * 下一次扣费瞬间（Date，毫秒时间戳精确到秒），按订阅时区计算。
 * - 一次性订阅没有试用时返回 null
 * - 付费试用：开始瞬间先扣 trialPrice；免费试用：开始瞬间不扣费
 * - 试用期内返回试用结束后的首次常规扣费；之后返回当前或最近一次周期扣费
 */
function nextRenewal(sub, now) {
  const timeZone = resolveTimeZone(sub);
  const current = comparisonInstant(sub, now, timeZone);
  const schedule = getSchedule(sub);
  const start = getBillingStart(sub);
  if (!start) return null;
  const startAt = resolveStartAt(sub);
  const billing = start.getTime();
  const days = trialDays(sub);
  if (!schedule.recurring) {
    if (days > 0) {
      if (isPaidTrial(sub) && current <= startAt) return new Date(startAt);
      if (current <= billing) return new Date(billing);
    }
    return null;
  }
  if (days > 0) {
    if (isPaidTrial(sub) && current <= startAt) return new Date(startAt);
    if (current < billing) return new Date(billing);
  }
  const k = firstIndexAtOrAfter(billing, schedule, current, timeZone);
  if (k >= 100000) return null;
  const next = advanceBilling(billing, schedule, k, timeZone);
  return isFinite(next) ? new Date(next) : null;
}

/** 某个瞬间区间 [from, to] 内的全部扣费瞬间，用于月历渲染 */
function renewalsBetween(sub, from, to) {
  if (!(from instanceof Date) || !(to instanceof Date)) return [];
  const fromMs = from.getTime();
  const toMs = to.getTime();
  if (fromMs > toMs) return [];
  const schedule = getSchedule(sub);
  const start = getBillingStart(sub);
  if (!start) return [];
  const startAt = resolveStartAt(sub);
  const billing = start.getTime();
  const days = trialDays(sub);
  const timeZone = resolveTimeZone(sub);
  const result = [];
  const paidTrial = days > 0 && isPaidTrial(sub);
  if (paidTrial && startAt >= fromMs && startAt <= toMs) {
    result.push(new Date(startAt));
  }
  if (!schedule.recurring) {
    if (days > 0 && billing >= fromMs && billing <= toMs) {
      result.push(new Date(billing));
    }
    return result.sort((a, b) => a.getTime() - b.getTime());
  }
  let k = firstIndexAtOrAfter(billing, schedule, fromMs, timeZone);
  let guard = 0;
  while (k < 100000 && guard < 4000) {
    const candidate = advanceBilling(billing, schedule, k, timeZone);
    if (candidate > toMs) break;
    result.push(new Date(candidate));
    k += 1;
    guard += 1;
  }
  return result.sort((a, b) => a.getTime() - b.getTime());
}

/** 按指定时区（缺省为设备时区）的自然日计算相差天数：未来为正，过去为负，今天为 0 */
function daysUntil(date, now, timeZone) {
  const current = now instanceof Date ? now : new Date();
  if (TZ.isValidTimeZone(timeZone)) {
    return TZ.daysBetweenInZone(date, current, timeZone);
  }
  const a = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  const b = Date.UTC(
    current.getFullYear(),
    current.getMonth(),
    current.getDate()
  );
  return Math.round((a - b) / 86400000);
}

function formatShortDate(date, timeZone) {
  if (TZ.isValidTimeZone(timeZone)) {
    const parts = TZ.getZonedParts(date, timeZone);
    return parts.month + '月' + parts.day + '日';
  }
  return date.getMonth() + 1 + '月' + date.getDate() + '日';
}

function formatLongDate(date, timeZone) {
  if (TZ.isValidTimeZone(timeZone)) {
    const parts = TZ.getZonedParts(date, timeZone);
    return parts.year + '年' + parts.month + '月' + parts.day + '日';
  }
  return (
    date.getFullYear() +
    '年' +
    (date.getMonth() + 1) +
    '月' +
    date.getDate() +
    '日'
  );
}

function formatTime(date, timeZone) {
  const value = date instanceof Date ? date : new Date(date);
  if (TZ.isValidTimeZone(timeZone)) {
    const parts = TZ.getZonedParts(value, timeZone);
    return TZ.pad2(parts.hour) + ':' + TZ.pad2(parts.minute);
  }
  return pad2(value.getHours()) + ':' + pad2(value.getMinutes());
}

function formatDateTime(date, timeZone) {
  return formatLongDate(date, timeZone) + ' ' + formatTime(date, timeZone);
}

function formatShortDateTime(date, timeZone) {
  return formatShortDate(date, timeZone) + ' ' + formatTime(date, timeZone);
}

function round2(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

function round6(value) {
  return Math.round((Number(value) + Number.EPSILON) * 1000000) / 1000000;
}

// 汇率保留 8 位小数，避免 IDR 等低面值币种在保存时丢失有效数字
function round8(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100000000) / 100000000;
}

/** 已保存的人民币汇率；旧版本只存了 cnyAmount 时按 cnyAmount / amount 反推 */
function resolveExchangeRate(sub) {
  if (!sub) return 0;
  const rate = Number(sub.exchangeRate);
  if (isFinite(rate) && rate > 0) return round8(rate);
  const amount = Number(sub.amount);
  const cny = Number(sub.cnyAmount);
  if (isFinite(amount) && amount > 0 && isFinite(cny) && cny > 0) {
    return round8(cny / amount);
  }
  return 0;
}

/** 该订阅每个扣费周期实际支付的人民币金额 */
function cycleCostCny(sub) {
  if (!sub) return 0;
  if (!sub.currency || sub.currency === 'CNY') {
    const amount = Number(sub.amount);
    return isFinite(amount) && amount > 0 ? amount : 0;
  }
  const rate = resolveExchangeRate(sub);
  const amount = Number(sub.amount);
  if (rate > 0 && isFinite(amount) && amount > 0) {
    return round2(amount * rate);
  }
  const cny = Number(sub.cnyAmount);
  return isFinite(cny) && cny > 0 ? cny : 0;
}

/** 折合月均成本（人民币）；一次性买断不计入月均 */
function monthlyCost(sub) {
  const schedule = getSchedule(sub);
  if (!schedule.recurring || schedule.months <= 0) return 0;
  return cycleCostCny(sub) / schedule.months;
}

function annualCost(sub) {
  return monthlyCost(sub) * 12;
}

/** 带千分位的数字；最多保留 maxDecimals 位小数，去掉末尾 0 */
function formatNumber(value, maxDecimals) {
  const decimals = typeof maxDecimals === 'number' ? maxDecimals : 2;
  let n = Number(value);
  if (!isFinite(n)) n = 0;
  const factor = Math.pow(10, decimals);
  n = Math.round(n * factor) / factor;
  let text = n.toFixed(decimals);
  if (decimals > 0) {
    text = text.replace(/\.?0+$/, '');
  }
  const parts = text.split('.');
  parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return parts.join('.');
}

function formatCNY(value) {
  const n = Number(value);
  if (!isFinite(n) || n < 0) return '¥0';
  return '¥' + formatNumber(n, 2);
}

function formatMoney(amount, currency) {
  const info = getCurrency(currency);
  const n = Number(amount);
  return info.symbol + formatNumber(isFinite(n) ? n : 0, 2);
}

function validateSubscription(input) {
  const data = input || {};
  const errors = {};
  const name = typeof data.name === 'string' ? data.name.trim() : '';
  if (!name) {
    errors.name = '请填写订阅名称';
  } else if (name.length > 30) {
    errors.name = '名称最多 30 个字';
  }

  const amount = Number(data.amount);
  if (
    data.amount === '' ||
    data.amount === null ||
    data.amount === undefined ||
    !isFinite(amount)
  ) {
    errors.amount = '请输入金额';
  } else if (amount <= 0) {
    errors.amount = '金额必须大于 0';
  } else if (round2(amount) === 0) {
    errors.amount = '金额四舍五入后必须大于 0';
  } else if (amount > 100000000) {
    errors.amount = '金额过大，请检查';
  }

  if (data.currency && !CURRENCY_MAP[data.currency]) {
    errors.currency = '请选择支持的币种';
  }
  if (!CYCLE_MAP[data.cycle]) {
    errors.cycle = '请选择扣费周期';
  }
  if (resolveStartAt(data) === null) {
    errors.startDate = '请选择开始日期和时间';
  }
  if (data.timeZone && !TZ.isValidTimeZone(data.timeZone)) {
    errors.timeZone = '请选择有效时区';
  }

  if (data.cycle === 'custom') {
    const count = Number(data.intervalCount);
    if (
      data.intervalCount === '' ||
      data.intervalCount === null ||
      data.intervalCount === undefined ||
      !isFinite(count) ||
      Math.floor(count) !== count ||
      count < 1 ||
      count > 9999
    ) {
      errors.intervalCount = '请输入 1–9999 的整数';
    }
    if (!UNIT_MAP[data.intervalUnit]) {
      errors.intervalUnit = '请选择周期单位';
    }
  }

  if (data.trialEnabled === true) {
    const days = Number(data.trialDays);
    if (
      data.trialDays === '' ||
      data.trialDays === null ||
      data.trialDays === undefined ||
      !isFinite(days) ||
      Math.floor(days) !== days ||
      days < 1 ||
      days > 365
    ) {
      errors.trialDays = '试用天数请填 1–365 的整数';
    }
    if (
      data.trialPrice !== '' &&
      data.trialPrice !== null &&
      data.trialPrice !== undefined
    ) {
      const price = Number(data.trialPrice);
      if (!isFinite(price) || price < 0) {
        errors.trialPrice = '试用价不能小于 0';
      } else if (
        !errors.amount &&
        round2(price) >= round2(amount)
      ) {
        errors.trialPrice = '试用价需低于常规价';
      }
    }
  }

  if (data.paymentMethod && !PAYMENT_MAP[data.paymentMethod]) {
    errors.paymentMethod = '请选择付款方式';
  }

  const currency = getCurrency(data.currency).value;
  if (currency !== 'CNY') {
    const rate = Number(data.exchangeRate);
    const cny = Number(data.cnyAmount);
    const hasRate =
      data.exchangeRate !== '' &&
      data.exchangeRate !== null &&
      data.exchangeRate !== undefined &&
      isFinite(rate) &&
      rate > 0;
    const hasCny =
      data.cnyAmount !== '' &&
      data.cnyAmount !== null &&
      data.cnyAmount !== undefined &&
      isFinite(cny) &&
      cny > 0;
    if (!hasRate && !hasCny) {
      errors.cnyAmount = '暂无可用汇率，请点击更新汇率后重试';
    }
  }

  return { ok: Object.keys(errors).length === 0, errors };
}

function generateId(now) {
  const time = Number(now instanceof Date ? now.getTime() : now).toString(36);
  const random = Math.random().toString(36).slice(2, 7);
  return 'sub_' + time + '_' + random;
}

/** 把表单/导入数据规范化为存储对象 */
function normalizeSubscription(input, existing, now) {
  const data = input || {};
  const nowDate = now instanceof Date ? now : new Date(now || Date.now());
  const currency = getCurrency(data.currency).value;
  const cycle = getCycle(data.cycle).value;
  const amount = round2(Number(data.amount));
  const prev = existing || {};
  let cnyAmount = amount;
  let exchangeRate = 1;
  let exchangeRateDate = '';
  let exchangeRateSource = '';
  let exchangeRateProvider = '';
  if (currency !== 'CNY') {
    const rawRate = Number(data.exchangeRate);
    const rawCny = Number(data.cnyAmount);
    if (
      data.exchangeRate !== '' &&
      data.exchangeRate !== null &&
      data.exchangeRate !== undefined &&
      isFinite(rawRate) &&
      rawRate > 0
    ) {
      exchangeRate = round8(rawRate);
      cnyAmount = round2(amount * exchangeRate);
    } else {
      // 兼容旧数据：cnyAmount 是过去按实际扣款录入的，用它反推历史汇率
      cnyAmount =
        data.cnyAmount !== '' &&
        data.cnyAmount !== null &&
        data.cnyAmount !== undefined &&
        isFinite(rawCny) &&
        rawCny > 0
          ? round2(rawCny)
          : 0;
      exchangeRate =
        cnyAmount > 0 && amount > 0 ? round8(cnyAmount / amount) : 0;
    }
    exchangeRateDate = validDateText(data.exchangeRateDate);
    if (!exchangeRateDate) {
      const fallbackStamp = prev.updatedAt || data.updatedAt || '';
      const stamp = String(fallbackStamp).slice(0, 10);
      exchangeRateDate = /^\d{4}-\d{2}-\d{2}$/.test(stamp) ? stamp : '';
    }
    exchangeRateSource = ['live', 'cache', 'fallback', 'legacy'].indexOf(
      data.exchangeRateSource
    ) !== -1
      ? data.exchangeRateSource
      : 'legacy';
    exchangeRateProvider =
      data.exchangeRateProvider === 'safe+frankfurter' ||
      data.exchangeRateProvider === 'safe' ||
      data.exchangeRateProvider === 'frankfurter'
        ? data.exchangeRateProvider
        : '';
  }

  const trialEnabled = data.trialEnabled === true;
  let trial = 0;
  let trialPriceValue = 0;
  if (trialEnabled) {
    trial = Math.floor(Number(data.trialDays));
    if (!isFinite(trial) || trial < 1) trial = 7;
    if (trial > 365) trial = 365;
    const parsedPrice = Number(data.trialPrice);
    if (
      data.trialPrice !== '' &&
      data.trialPrice !== null &&
      data.trialPrice !== undefined &&
      isFinite(parsedPrice) &&
      parsedPrice > 0 &&
      parsedPrice < amount
    ) {
      trialPriceValue = round2(parsedPrice);
    }
  }

  const fallbackZone = prev.timeZone || TZ.getDeviceTimeZone();
  const timeZone = TZ.normalizeTimeZone(
    data.timeZone !== '' &&
      data.timeZone !== null &&
      data.timeZone !== undefined
      ? data.timeZone
      : fallbackZone,
    fallbackZone
  );
  let startAt = resolveStartAt({
    startAt: data.startAt,
    startDate: data.startDate,
    startTime: data.startTime,
    timeZone,
  });
  if (startAt === null || !isFinite(startAt)) {
    const previousStart = TZ.toTimestamp(prev.startAt);
    startAt = isFinite(previousStart) ? previousStart : nowDate.getTime();
  }

  let intervalUnit;
  let intervalCount;
  if (cycle === 'custom') {
    intervalUnit = UNIT_MAP[data.intervalUnit] ? data.intervalUnit : 'month';
    intervalCount = Math.floor(Number(data.intervalCount));
    if (!isFinite(intervalCount) || intervalCount < 1) intervalCount = 1;
    if (intervalCount > 9999) intervalCount = 9999;
  } else if (cycle === 'once') {
    intervalUnit = 'none';
    intervalCount = 0;
  } else {
    intervalUnit = 'month';
    intervalCount = getCycle(cycle).months;
  }

  const rawIconId = typeof data.iconId === 'string' ? data.iconId.trim() : '';
  const rawIconPath =
    typeof data.customIconPath === 'string' ? data.customIconPath.trim() : '';
  const name = String(data.name || '').trim();
  // 空字符串是用户选择的分类图标。只给没有图标字段的旧数据自动补图。
  const matchedBrand = data.iconId === undefined && name ? matchBrandByName(name) : null;
  const iconId =
    rawIconId === 'custom' && rawIconPath
      ? 'custom'
      : rawIconId === 'custom'
        ? ''
        : rawIconId
          ? rawIconId.slice(0, 40)
          : matchedBrand
            ? matchedBrand.id
            : '';

  return {
    id: prev.id || data.id || generateId(nowDate),
    name,
    category: getCategory(data.category).value,
    amount,
    currency,
    cnyAmount,
    exchangeRate,
    exchangeRateDate,
    exchangeRateSource,
    exchangeRateProvider,
    cycle,
    intervalCount,
    intervalUnit,
    startAt,
    timeZone,
    trialEnabled,
    trialDays: trial,
    trialPrice: trialPriceValue,
    autoRenew:
      cycle === 'once' ? false : data.autoRenew !== false,
    paymentMethod: getPaymentMethod(data.paymentMethod).value,
    iconId,
    customIconPath: iconId === 'custom' ? rawIconPath : '',
    note: String(data.note || '')
      .trim()
      .slice(0, 100),
    createdAt: prev.createdAt || data.createdAt || nowDate.toISOString(),
    updatedAt: nowDate.toISOString(),
  };
}

/** 首页/统计页共用的汇总数据 */
function summarize(subs, now) {
  const current = now instanceof Date ? now : new Date();
  const list = Array.isArray(subs) ? subs : [];
  let monthlyTotal = 0;
  let annualTotal = 0;
  let recurringCount = 0;
  let activeTrialCount = 0;
  const categoryTotals = {};
  const upcoming = [];
  const ranking = [];

  list.forEach((sub) => {
    const schedule = getSchedule(sub);
    const monthly = monthlyCost(sub);
    monthlyTotal += monthly;
    annualTotal += monthly * 12;
    if (schedule.recurring) recurringCount += 1;
    if (isInTrial(sub, current)) activeTrialCount += 1;
    if (monthly > 0) {
      const category = getCategory(sub.category).value;
      categoryTotals[category] = (categoryTotals[category] || 0) + monthly;
      ranking.push({
        id: sub.id,
        name: sub.name,
        category: sub.category,
        iconId: sub.iconId || '',
        customIconPath: sub.customIconPath || '',
        amount: sub.amount,
        currency: sub.currency,
        cycle: sub.cycle,
        scheduleLabel: schedule.label,
        paymentMethod: sub.paymentMethod || 'other',
        trialEnabled: sub.trialEnabled === true,
        trialDays: sub.trialDays || 0,
        trialPrice: trialPrice(sub),
        timeZone: resolveTimeZone(sub),
        monthly,
      });
    }
    const next = nextRenewal(sub, current);
    if (next) {
      const timeZone = resolveTimeZone(sub);
      const days = daysUntil(next, current, timeZone);
      if (days >= 0 && days <= 30) {
        const trialCharge = isTrialCharge(sub, next.getTime());
        upcoming.push({
          id: sub.id,
          name: sub.name,
          category: sub.category,
          iconId: sub.iconId || '',
          customIconPath: sub.customIconPath || '',
          amount: trialCharge ? trialPrice(sub) : sub.amount,
          currency: sub.currency,
          cycle: sub.cycle,
          scheduleLabel: schedule.label,
          paymentMethod: sub.paymentMethod || 'other',
          autoRenew: sub.autoRenew !== false,
          trialActive: isInTrial(sub, current),
          trialDaysLeft: isInTrial(sub, current)
            ? daysUntil(getBillingStart(sub), current, timeZone)
            : 0,
          trialPrice: trialPrice(sub),
          trialCharge,
          timeZone,
          next,
          nextDate: formatDate(next, timeZone),
          nextTime: formatTime(next, timeZone),
          days,
        });
      }
    }
  });

  upcoming.sort((a, b) => a.days - b.days || a.name.localeCompare(b.name));
  ranking.sort((a, b) => b.monthly - a.monthly);

  const categoryBreakdown = CATEGORIES.map((category) => {
    const monthly = categoryTotals[category.value] || 0;
    return {
      value: category.value,
      label: category.label,
      icon: category.icon,
      color: category.color,
      bg: category.bg,
      monthly,
      percent: monthlyTotal > 0 ? (monthly / monthlyTotal) * 100 : 0,
    };
  })
    .filter((item) => item.monthly > 0)
    .sort((a, b) => b.monthly - a.monthly);

  return {
    count: list.length,
    recurringCount,
    activeTrialCount,
    monthlyTotal,
    annualTotal,
    upcoming,
    upcomingCount: upcoming.length,
    dueSoonCount: upcoming.filter((item) => item.days <= 7).length,
    categoryBreakdown,
    ranking,
  };
}

function calendarLabel(name) {
  const text = String(name || '').trim();
  if (!text) return '订阅';
  const first = text.split(/\s+/)[0];
  const compact = /^[\x20-\x7E]+$/.test(first) ? first : text;
  return compact.length > 8 ? compact.slice(0, 8) + '…' : compact;
}

const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'];

/**
 * 生成一个月维度的日历网格（周日开头）。
 * 每个格子带当天的扣费事件，事件带品牌/分类信息，供 WXML 直接渲染。
 */
function buildMonthCalendar(subs, year, month, now) {
  const list = Array.isArray(subs) ? subs : [];
  const current = now instanceof Date ? now : new Date();
  const y = Number(year);
  const m = Number(month);
  const first = new Date(y, m - 1, 1);
  const daysInMonth = new Date(y, m, 0).getDate();
  const leading = first.getDay();
  const todayKey = TZ.getZonedDateKey(current, TZ.getDeviceTimeZone());
  const dayEvents = {};

  list.forEach((sub) => {
    const category = getCategory(sub.category);
    const schedule = getSchedule(sub);
    const timeZone = resolveTimeZone(sub);
    const billingStart = getBillingStart(sub);
    const monthStart = TZ.zonedDateTimeToTimestamp(y, m, 1, 0, 0, 0, timeZone);
    const nextMonthYear = m === 12 ? y + 1 : y;
    const nextMonth = m === 12 ? 1 : m + 1;
    const monthEnd =
      TZ.zonedDateTimeToTimestamp(
        nextMonthYear,
        nextMonth,
        1,
        0,
        0,
        0,
        timeZone
      ) - 1;
    const dates = renewalsBetween(
      sub,
      new Date(monthStart),
      new Date(monthEnd)
    );
    dates.forEach((date) => {
      const key = TZ.getZonedDateKey(date, timeZone);
      if (!dayEvents[key]) dayEvents[key] = [];
      const trialCharge = isTrialCharge(sub, date);
      dayEvents[key].push({
        id: sub.id,
        name: sub.name,
        label: calendarLabel(sub.name),
        timeText: formatTime(date, timeZone),
        amountText: formatMoney(trialCharge ? trialPrice(sub) : sub.amount, sub.currency),
        tone: category.value,
        iconId: sub.iconId || '',
        customIconPath: sub.customIconPath || '',
        scheduleLabel: schedule.label,
        timeZone,
        trialCharge,
        trialFirstCharge:
          trialDays(sub) > 0 &&
          billingStart &&
          !trialCharge &&
          date.getTime() === billingStart.getTime(),
      });
    });
  });

  const cells = [];
  for (let i = 0; i < leading; i += 1) {
    cells.push({ key: 'leading-' + i, blank: true });
  }
  let eventCount = 0;
  for (let day = 1; day <= daysInMonth; day += 1) {
    const date = new Date(y, m - 1, day);
    const key = formatDate(date);
    const events = (dayEvents[key] || []).sort((a, b) =>
      a.name.localeCompare(b.name)
    );
    eventCount += events.length;
    cells.push({
      key,
      blank: false,
      day,
      date: key,
      isToday: key === todayKey,
      events: events.slice(0, 2),
      moreCount: Math.max(0, events.length - 2),
      eventCount: events.length,
    });
  }
  const trailing = (7 - (cells.length % 7)) % 7;
  for (let i = 0; i < trailing; i += 1) {
    cells.push({ key: 'trailing-' + i, blank: true });
  }

  return {
    year: y,
    month: m,
    label: y + '年' + m + '月',
    weekdays: WEEKDAYS,
    dayEvents,
    cells,
    eventCount,
  };
}

function dateOffset(now, offsetDays) {
  const date = startOfDay(now);
  date.setDate(date.getDate() + offsetDays);
  return formatDate(date);
}

/** 首次启动/恢复示例时用的演示订阅；日期相对今天生成，保证总有近期续费 */
function createSeedSubscriptions(now) {
  const current = now instanceof Date ? now : new Date();
  const iso = current.toISOString();
  const timeZone = TZ.getDeviceTimeZone();
  const stamp = (offsetDays) => TZ.addZonedDays(current, offsetDays, timeZone);
  return [
    {
      id: 'seed_netease',
      name: '网易云音乐黑胶 VIP',
      category: 'music',
      iconId: 'netease-music',
      amount: 15,
      currency: 'CNY',
      cnyAmount: 15,
      cycle: 'monthly',
      intervalCount: 1,
      intervalUnit: 'month',
      startAt: stamp(-10),
      timeZone,
      trialEnabled: false,
      trialDays: 0,
      trialPrice: 0,
      autoRenew: true,
      paymentMethod: 'wechat',
      note: '自动续费',
      createdAt: iso,
      updatedAt: iso,
    },
    {
      id: 'seed_chatgpt',
      name: 'ChatGPT Plus',
      category: 'ai',
      iconId: 'openai',
      amount: 20,
      currency: 'USD',
      cnyAmount: round2(20 * FALLBACK_RATES.USD),
      exchangeRate: FALLBACK_RATES.USD,
      exchangeRateDate: FALLBACK_DATE,
      exchangeRateSource: 'fallback',
      cycle: 'monthly',
      intervalCount: 1,
      intervalUnit: 'month',
      startAt: stamp(-20),
      timeZone,
      trialEnabled: false,
      trialDays: 0,
      trialPrice: 0,
      autoRenew: true,
      paymentMethod: 'apple',
      note: '按汇率自动折算',
      createdAt: iso,
      updatedAt: iso,
    },
    {
      id: 'seed_baidupan',
      name: '百度网盘超级会员',
      category: 'cloud',
      iconId: 'baidu-netdisk',
      amount: 198,
      currency: 'CNY',
      cnyAmount: 198,
      cycle: 'yearly',
      intervalCount: 12,
      intervalUnit: 'month',
      startAt: stamp(-340),
      timeZone,
      trialEnabled: false,
      trialDays: 0,
      trialPrice: 0,
      autoRenew: true,
      paymentMethod: 'bank',
      note: '年卡',
      createdAt: iso,
      updatedAt: iso,
    },
    {
      id: 'seed_icloud',
      name: 'iCloud+ 200GB',
      category: 'cloud',
      iconId: 'icloud',
      amount: 21,
      currency: 'CNY',
      cnyAmount: 21,
      cycle: 'monthly',
      intervalCount: 1,
      intervalUnit: 'month',
      startAt: stamp(-5),
      timeZone,
      trialEnabled: false,
      trialDays: 0,
      trialPrice: 0,
      autoRenew: true,
      paymentMethod: 'wechat',
      note: '',
      createdAt: iso,
      updatedAt: iso,
    },
    {
      id: 'seed_tencentvideo',
      name: '腾讯视频 VIP',
      category: 'video',
      iconId: 'tencent-video',
      amount: 258,
      currency: 'CNY',
      cnyAmount: 258,
      cycle: 'yearly',
      intervalCount: 12,
      intervalUnit: 'month',
      startAt: stamp(-100),
      timeZone,
      trialEnabled: false,
      trialDays: 0,
      trialPrice: 0,
      autoRenew: false,
      paymentMethod: 'alipay',
      note: '到期前手动续费',
      createdAt: iso,
      updatedAt: iso,
    },
    {
      id: 'seed_notion',
      name: 'Notion Plus',
      category: 'software',
      iconId: 'notion',
      amount: 10,
      currency: 'USD',
      cnyAmount: round2(10 * FALLBACK_RATES.USD),
      exchangeRate: FALLBACK_RATES.USD,
      exchangeRateDate: FALLBACK_DATE,
      exchangeRateSource: 'fallback',
      cycle: 'monthly',
      intervalCount: 1,
      intervalUnit: 'month',
      startAt: stamp(-2),
      timeZone,
      trialEnabled: false,
      trialDays: 0,
      trialPrice: 0,
      autoRenew: true,
      paymentMethod: 'bank',
      note: '按月扣款',
      createdAt: iso,
      updatedAt: iso,
    },
  ];
}

module.exports = {
  DAYS_PER_MONTH,
  CYCLES,
  INTERVAL_UNITS,
  PAYMENT_METHODS,
  CATEGORIES,
  CURRENCIES,
  getCycle,
  getSchedule,
  scheduleLabel,
  getCategory,
  getCurrency,
  getIntervalUnit,
  getPaymentMethod,
  periodLabel,
  parseDate,
  formatDate,
  formatShortDate,
  formatLongDate,
  formatTime,
  formatDateTime,
  formatShortDateTime,
  startOfDay,
  addDays,
  addMonths,
  resolveTimeZone,
  parseZonedDateTime,
  resolveStartAt,
  trialDays,
  trialPrice,
  isPaidTrial,
  getBillingStart,
  isInTrial,
  isTrialCharge,
  nextRenewal,
  renewalsBetween,
  daysUntil,
  cycleCostCny,
  monthlyCost,
  annualCost,
  formatNumber,
  formatCNY,
  formatMoney,
  round2,
  round6,
  round8,
  resolveExchangeRate,
  validateSubscription,
  normalizeSubscription,
  summarize,
  calendarLabel,
  buildMonthCalendar,
  createSeedSubscriptions,
  dateOffset,
};
