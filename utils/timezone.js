/**
 * IANA 时区工具：全部基于 Intl.DateTimeFormat，可在小程序与 Node 中运行。
 * 业务时间用「UTC 毫秒时间戳」传递，日历加减按指定时区的本地墙上时间计算。
 */

const TIMEZONES = [
  { value: 'Asia/Shanghai', label: '北京 / 上海 · 中国标准时间' },
  { value: 'Asia/Hong_Kong', label: '香港 · 香港时间' },
  { value: 'Asia/Macau', label: '澳门 · 澳门时间' },
  { value: 'Asia/Taipei', label: '台北 · 台北时间' },
  { value: 'Asia/Tokyo', label: '东京 · 日本标准时间' },
  { value: 'Asia/Seoul', label: '首尔 · 韩国标准时间' },
  { value: 'Asia/Singapore', label: '新加坡 · 新加坡标准时间' },
  { value: 'Asia/Bangkok', label: '曼谷 · 中南半岛时间' },
  { value: 'Asia/Kolkata', label: '加尔各答 · 印度标准时间' },
  { value: 'Asia/Dubai', label: '迪拜 · 海湾标准时间' },
  { value: 'Europe/London', label: '伦敦 · 英国时间' },
  { value: 'Europe/Paris', label: '巴黎 · 中欧时间' },
  { value: 'Europe/Berlin', label: '柏林 · 中欧时间' },
  { value: 'Europe/Moscow', label: '莫斯科 · 莫斯科时间' },
  { value: 'America/New_York', label: '纽约 · 美国东部时间' },
  { value: 'America/Chicago', label: '芝加哥 · 美国中部时间' },
  { value: 'America/Denver', label: '丹佛 · 美国山地时间' },
  { value: 'America/Los_Angeles', label: '洛杉矶 · 美国太平洋时间' },
  { value: 'America/Sao_Paulo', label: '圣保罗 · 巴西利亚时间' },
  { value: 'Australia/Sydney', label: '悉尼 · 澳大利亚东部时间' },
  { value: 'Pacific/Auckland', label: '奥克兰 · 新西兰时间' },
  { value: 'UTC', label: 'UTC · 协调世界时' },
];

const formatterCache = {};
const validityCache = {};

function pad2(value) {
  const n = Math.abs(Math.floor(Number(value) || 0));
  return n < 10 ? '0' + n : '' + n;
}

function toTimestamp(value) {
  if (value instanceof Date) return value.getTime();
  if (typeof value === 'number') return value;
  if (typeof value === 'string' && value.trim() !== '') {
    const numeric = Number(value);
    if (isFinite(numeric)) return numeric;
    const parsed = Date.parse(value);
    return isFinite(parsed) ? parsed : NaN;
  }
  return NaN;
}

function getDeviceTimeZone() {
  try {
    if (typeof Intl !== 'undefined' && Intl.DateTimeFormat) {
      const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
      if (zone) return zone;
    }
  } catch (error) {
    // 极旧运行环境没有 Intl 时退回 UTC
  }
  return 'UTC';
}

function getFormatter(timeZone) {
  if (formatterCache[timeZone]) return formatterCache[timeZone];
  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });
  formatterCache[timeZone] = formatter;
  return formatter;
}

function isValidTimeZone(value) {
  if (typeof value !== 'string' || !value.trim()) return false;
  if (Object.prototype.hasOwnProperty.call(validityCache, value)) {
    return validityCache[value];
  }
  let valid = false;
  try {
    if (typeof Intl !== 'undefined' && Intl.DateTimeFormat) {
      getFormatter(value).format(new Date(0));
      valid = true;
    }
  } catch (error) {
    valid = false;
  }
  validityCache[value] = valid;
  return valid;
}

function normalizeTimeZone(value, fallback) {
  if (isValidTimeZone(value)) return value;
  if (isValidTimeZone(fallback)) return fallback;
  return getDeviceTimeZone();
}

/** 某一瞬间在指定时区里的年月日时分秒 */
function getZonedParts(value, timeZone) {
  const timestamp = toTimestamp(value);
  if (!isFinite(timestamp)) return null;
  const zone = normalizeTimeZone(timeZone);
  const parts = getFormatter(zone).formatToParts(new Date(timestamp));
  const result = {};
  parts.forEach((part) => {
    if (part.type !== 'literal') result[part.type] = Number(part.value);
  });
  if (result.hour === 24) result.hour = 0;
  return {
    year: result.year,
    month: result.month,
    day: result.day,
    hour: result.hour,
    minute: result.minute,
    second: result.second,
  };
}

function getOffsetMinutes(value, timeZone) {
  const timestamp = toTimestamp(value);
  if (!isFinite(timestamp)) return 0;
  const zone = normalizeTimeZone(timeZone);
  const parts = getZonedParts(timestamp, zone);
  const asUtc = Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute,
    parts.second
  );
  const truncated = Math.floor(timestamp / 1000) * 1000;
  return Math.round((asUtc - truncated) / 60000);
}

function sameParts(a, b) {
  return (
    a.year === b.year &&
    a.month === b.month &&
    a.day === b.day &&
    a.hour === b.hour &&
    a.minute === b.minute &&
    a.second === b.second
  );
}

/**
 * 指定时区的墙上时间 -> UTC 毫秒时间戳。
 * 夏令时回拨的重复时刻取较早一次；春季跳过的无效时刻按跃迁后时间落地。
 */
function zonedDateTimeToTimestamp(
  year,
  month,
  day,
  hour,
  minute,
  second,
  timeZone
) {
  const zone = normalizeTimeZone(timeZone);
  const desired = {
    year: Number(year),
    month: Number(month),
    day: Number(day),
    hour: Number(hour) || 0,
    minute: Number(minute) || 0,
    second: Number(second) || 0,
  };
  const wallUtc = Date.UTC(
    desired.year,
    desired.month - 1,
    desired.day,
    desired.hour,
    desired.minute,
    desired.second
  );
  const offsets = [];
  const samples = [
    wallUtc - 36 * 3600000,
    wallUtc,
    wallUtc + 36 * 3600000,
  ];
  samples.forEach((sample) => {
    const offset = getOffsetMinutes(sample, zone);
    if (offsets.indexOf(offset) === -1) offsets.push(offset);
  });
  const matches = [];
  offsets.forEach((offset) => {
    const candidate = wallUtc - offset * 60000;
    const parts = getZonedParts(candidate, zone);
    if (parts && sameParts(parts, desired)) matches.push(candidate);
  });
  if (matches.length) return Math.min.apply(null, matches);
  // 落入春季夏令时缺口：使用跳变前偏移，自然落到缺口之后
  const beforeOffset = getOffsetMinutes(wallUtc - 36 * 3600000, zone);
  return wallUtc - beforeOffset * 60000;
}

function addZonedDays(value, days, timeZone) {
  const timestamp = toTimestamp(value);
  if (!isFinite(timestamp)) return NaN;
  const zone = normalizeTimeZone(timeZone);
  const parts = getZonedParts(timestamp, zone);
  const shifted = new Date(
    Date.UTC(parts.year, parts.month - 1, parts.day + Number(days || 0))
  );
  return zonedDateTimeToTimestamp(
    shifted.getUTCFullYear(),
    shifted.getUTCMonth() + 1,
    shifted.getUTCDate(),
    parts.hour,
    parts.minute,
    parts.second,
    zone
  );
}

function addZonedMonths(value, months, timeZone) {
  const timestamp = toTimestamp(value);
  if (!isFinite(timestamp)) return NaN;
  const zone = normalizeTimeZone(timeZone);
  const parts = getZonedParts(timestamp, zone);
  const totalMonths = parts.year * 12 + (parts.month - 1) + Number(months || 0);
  const year = Math.floor(totalMonths / 12);
  const monthIndex = ((totalMonths % 12) + 12) % 12;
  const lastDay = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  return zonedDateTimeToTimestamp(
    year,
    monthIndex + 1,
    Math.min(parts.day, lastDay),
    parts.hour,
    parts.minute,
    parts.second,
    zone
  );
}

function dateKeyFromParts(parts) {
  return (
    parts.year + '-' + pad2(parts.month) + '-' + pad2(parts.day)
  );
}

function getZonedDateKey(value, timeZone) {
  const parts = getZonedParts(value, normalizeTimeZone(timeZone));
  return parts ? dateKeyFromParts(parts) : '';
}

/** 两个瞬间在指定时区里相差几个自然日（按当地日历日期比较） */
function daysBetweenInZone(later, earlier, timeZone) {
  const zone = normalizeTimeZone(timeZone);
  const a = getZonedParts(later, zone);
  const b = getZonedParts(earlier, zone);
  if (!a || !b) return 0;
  const aUtc = Date.UTC(a.year, a.month - 1, a.day);
  const bUtc = Date.UTC(b.year, b.month - 1, b.day);
  return Math.round((aUtc - bUtc) / 86400000);
}

function formatOffset(value, timeZone) {
  const minutes = getOffsetMinutes(value, timeZone);
  const sign = minutes >= 0 ? '+' : '-';
  const abs = Math.abs(minutes);
  return (
    'UTC' + sign + pad2(Math.floor(abs / 60)) + ':' + pad2(abs % 60)
  );
}

function getTimeZoneLabel(value, at) {
  const zone = normalizeTimeZone(value);
  const found = TIMEZONES.find((item) => item.value === zone);
  const base = found ? found.label : zone;
  return base + ' (' + formatOffset(at || Date.now(), zone) + ')';
}

function getTimeZoneOptions(at) {
  return TIMEZONES.map((item) => ({
    value: item.value,
    label: item.label + ' (' + formatOffset(at || Date.now(), item.value) + ')',
  }));
}

module.exports = {
  TIMEZONES,
  pad2,
  toTimestamp,
  getDeviceTimeZone,
  isValidTimeZone,
  normalizeTimeZone,
  getZonedParts,
  getOffsetMinutes,
  zonedDateTimeToTimestamp,
  addZonedDays,
  addZonedMonths,
  getZonedDateKey,
  daysBetweenInZone,
  formatOffset,
  getTimeZoneLabel,
  getTimeZoneOptions,
};
