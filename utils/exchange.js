/**
 * 汇率层：外币 -> 人民币自动折算。
 * 优先使用 12 小时内的本地缓存；否则同时请求国家外汇管理局人民币汇率中间价
 * 与 Frankfurter（欧洲央行参考汇率）。外汇局覆盖的币种优先用官方中间价，
 * 其余币种用 Frankfurter 补齐；只有 Frankfurter 可用时也可独立提供完整汇率。
 * 两个来源都不足以形成完整快照时，沿用旧缓存或内置参考汇率。
 * 汇率统一表示「1 单位外币 = x 元人民币」。
 */

const SAFE_ENDPOINT = 'https://www.safe.gov.cn/AppStructured/hlw/RMBQuery.do';
const FRANKFURTER_SYMBOLS = [
  'USD', 'HKD', 'JPY', 'EUR', 'GBP',
  'AUD', 'CAD', 'CHF', 'SGD', 'KRW',
  'BRL', 'TRY', 'MXN', 'THB', 'MYR',
  'IDR', 'PHP', 'INR', 'ZAR', 'CZK',
  'DKK', 'HUF', 'ILS', 'ISK', 'NOK',
  'NZD', 'PLN', 'RON', 'SEK',
];
const FRANKFURTER_ENDPOINT =
  'https://api.frankfurter.dev/v1/latest?base=CNY&symbols=' +
  FRANKFURTER_SYMBOLS.join(',');
// 兼容旧导出名：主数据源现在是外汇局中间价页面
const RATE_ENDPOINT = SAFE_ENDPOINT;
const CACHE_KEY = 'subtrack.exchangeRates.v2';
const CACHE_TTL_MS = 12 * 60 * 60 * 1000;
const FALLBACK_DATE = '2026-12-24';
const FALLBACK_RATES = {
  USD: 6.704,
  HKD: 0.85545,
  JPY: 0.041447,
  EUR: 7.1581,
  GBP: 8.5509,
  AUD: 4.3603,
  CAD: 4.6675,
  CHF: 7.7498,
  SGD: 5.1534,
  KRW: 0.005017,
  BRL: 1.182313,
  TRY: 0.129984,
  MXN: 0.336848,
  THB: 0.196936,
  MYR: 1.607717,
  IDR: 0.00036242,
  PHP: 0.104191,
  INR: 0.071901,
  ZAR: 0.377102,
  CZK: 0.291647,
  DKK: 0.957488,
  HUF: 0.019524,
  ILS: 2.022286,
  ISK: 0.052602,
  NOK: 0.674172,
  NZD: 3.6036,
  PLN: 1.615613,
  RON: 1.33547,
  SEK: 0.637918,
};
const RATE_CODES = Object.keys(FALLBACK_RATES);
// 外汇局表格：日期在索引 0，后续 25 列依次为下表币种，共 26 个单元格。
// divide：每 100 外币折人民币；invert：每 100 人民币折外币，需要取倒数。
// MOP、RUB、AED、SAR 暂不提供给用户，因此不进入 SAFE_COLUMNS 与 RATE_CODES。
const SAFE_COLUMNS = {
  USD: { index: 1, mode: 'divide' },
  EUR: { index: 2, mode: 'divide' },
  JPY: { index: 3, mode: 'divide' },
  HKD: { index: 4, mode: 'divide' },
  GBP: { index: 5, mode: 'divide' },
  AUD: { index: 6, mode: 'divide' },
  NZD: { index: 7, mode: 'divide' },
  SGD: { index: 8, mode: 'divide' },
  CHF: { index: 9, mode: 'divide' },
  CAD: { index: 10, mode: 'divide' },
  MYR: { index: 12, mode: 'invert' },
  ZAR: { index: 14, mode: 'invert' },
  KRW: { index: 15, mode: 'invert' },
  HUF: { index: 18, mode: 'invert' },
  PLN: { index: 19, mode: 'invert' },
  DKK: { index: 20, mode: 'invert' },
  SEK: { index: 21, mode: 'invert' },
  NOK: { index: 22, mode: 'invert' },
  TRY: { index: 23, mode: 'invert' },
  MXN: { index: 24, mode: 'invert' },
  THB: { index: 25, mode: 'invert' },
};
const SAFE_RATE_CODES = Object.keys(SAFE_COLUMNS);

function round2(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

function round6(value) {
  return Math.round((Number(value) + Number.EPSILON) * 1000000) / 1000000;
}

// 汇率（1 外币 = x CNY）保留 8 位小数：印尼盾等低面值币种若只保留 6 位，
// 0.00036242 会被截成 0.000362，100000 IDR 的折算误差可达数分钱。
function round8(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100000000) / 100000000;
}

function validDate(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value || '') ? value : '';
}

// 合并来源时日期可能是「官方日期 / 备用日期」
function validDateText(value) {
  return /^\d{4}-\d{2}-\d{2}(?: \/ \d{4}-\d{2}-\d{2})?$/.test(value || '')
    ? value
    : '';
}

function pickRates(raw, codes) {
  if (!raw || typeof raw !== 'object') return null;
  const rates = {};
  for (let i = 0; i < codes.length; i += 1) {
    const code = codes[i];
    const value = Number(raw[code]);
    if (!isFinite(value) || value <= 0) return null;
    rates[code] = value;
  }
  return rates;
}

function validRates(raw) {
  return pickRates(raw, RATE_CODES);
}

/** Frankfurter 返回「1 CNY = x 外币」，这里取倒数得到「1 外币 = x CNY」 */
function parseRatePayload(payload, now) {
  if (!payload || payload.base !== 'CNY' || !payload.rates) {
    throw new Error('汇率数据格式不正确');
  }
  const date = validDate(payload.date);
  if (!date) throw new Error('汇率日期缺失');
  const raw = {};
  for (let i = 0; i < FRANKFURTER_SYMBOLS.length; i += 1) {
    const code = FRANKFURTER_SYMBOLS[i];
    const unitsPerCny = Number(payload.rates[code]);
    if (!isFinite(unitsPerCny) || unitsPerCny <= 0) {
      throw new Error('缺少 ' + code + ' 汇率');
    }
    raw[code] = round8(1 / unitsPerCny);
  }
  return {
    rates: pickRates(raw, FRANKFURTER_SYMBOLS),
    date,
    source: 'live',
    provider: 'frankfurter',
    fetchedAt: now,
  };
}

function cellText(html) {
  return String(html || '')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .trim();
}

/**
 * 解析外汇局「人民币汇率中间价」页面。
 * 页面每行第一个单元格是日期，后续各列报价方向不同：
 * USD–CAD 为每 100 外币折人民币；MYR–THB 为每 100 人民币折外币，需要取倒数。
 * 先去掉 HTML 注释，避免匹配到模板里的示例行；取页面第一条带完整日期的数据行（最新交易日）。
 */
function parseSafePayload(html, now) {
  if (typeof html !== 'string' || !html) {
    throw new Error('官方中间价页面为空');
  }
  const clean = html.replace(/<!--[\s\S]*?-->/g, '');
  const rows = clean.match(/<tr\b[\s\S]*?<\/tr>/gi) || [];
  for (let r = 0; r < rows.length; r += 1) {
    const cells = [];
    const cellRe = /<td\b[^>]*>([\s\S]*?)<\/td>/gi;
    let match = cellRe.exec(rows[r]);
    while (match) {
      cells.push(cellText(match[1]));
      match = cellRe.exec(rows[r]);
    }
    const date = validDate(cells[0]);
    if (!date || cells.length < 26) continue;
    const raw = {};
    let complete = true;
    for (let i = 0; i < SAFE_RATE_CODES.length; i += 1) {
      const code = SAFE_RATE_CODES[i];
      const column = SAFE_COLUMNS[code];
      const per100 = Number(cells[column.index]);
      if (!isFinite(per100) || per100 <= 0) {
        complete = false;
        break;
      }
      raw[code] =
        column.mode === 'divide' ? round8(per100 / 100) : round8(100 / per100);
    }
    const rates = complete ? pickRates(raw, SAFE_RATE_CODES) : null;
    if (!rates) continue;
    return {
      rates,
      date,
      source: 'live',
      provider: 'safe',
      fetchedAt: now,
    };
  }
  throw new Error('官方中间价页面缺少可用数据');
}

function getFallbackRates() {
  return {
    rates: Object.assign({}, FALLBACK_RATES),
    date: FALLBACK_DATE,
    source: 'fallback',
    provider: 'fallback',
    fetchedAt: 0,
  };
}

function readCache(now) {
  if (typeof wx === 'undefined' || typeof wx.getStorageSync !== 'function') {
    return null;
  }
  try {
    const cached = wx.getStorageSync(CACHE_KEY);
    if (!cached || typeof cached !== 'object') return null;
    const rates = validRates(cached.rates);
    const date = validDateText(cached.date);
    const fetchedAt = Number(cached.fetchedAt);
    if (!rates || !date || !isFinite(fetchedAt) || fetchedAt <= 0) return null;
    return {
      rates,
      date,
      source: 'cache',
      provider: typeof cached.provider === 'string' ? cached.provider : '',
      fetchedAt,
      stale: now - fetchedAt > CACHE_TTL_MS,
    };
  } catch (error) {
    return null;
  }
}

function writeCache(snapshot) {
  if (typeof wx === 'undefined' || typeof wx.setStorageSync !== 'function') {
    return;
  }
  try {
    wx.setStorageSync(CACHE_KEY, {
      rates: snapshot.rates,
      date: snapshot.date,
      provider: snapshot.provider || '',
      fetchedAt: snapshot.fetchedAt,
    });
  } catch (error) {
    // 缓存写入失败不影响本次折算
  }
}

function requestRates(endpoint, parser, dataType, now) {
  return new Promise((resolve, reject) => {
    if (typeof wx === 'undefined' || typeof wx.request !== 'function') {
      reject(new Error('当前环境不支持网络请求'));
      return;
    }
    wx.request({
      url: endpoint,
      method: 'GET',
      dataType,
      timeout: 6000,
      success(result) {
        try {
          if (!result || result.statusCode !== 200) {
            throw new Error('汇率接口返回异常');
          }
          const snapshot = parser(result.data, now);
          resolve(snapshot);
        } catch (error) {
          reject(error);
        }
      },
      fail(error) {
        reject(new Error((error && error.errMsg) || '汇率请求失败'));
      },
    });
  });
}

/**
 * 合并实时快照：外汇局覆盖的币种优先用官方中间价，其余用 Frankfurter 补齐。
 * 两个来源的日期可能不同，用「官方日期 / 备用日期」保留各自交易日期。
 */
function mergeLiveRates(safeSnapshot, frankSnapshot, now) {
  const rates = {};
  let safeUsed = false;
  let frankUsed = false;
  for (let i = 0; i < RATE_CODES.length; i += 1) {
    const code = RATE_CODES[i];
    const fromSafe = safeSnapshot ? Number(safeSnapshot.rates[code]) : NaN;
    const fromFrank = frankSnapshot ? Number(frankSnapshot.rates[code]) : NaN;
    if (isFinite(fromSafe) && fromSafe > 0) {
      rates[code] = fromSafe;
      safeUsed = true;
    } else if (isFinite(fromFrank) && fromFrank > 0) {
      rates[code] = fromFrank;
      frankUsed = true;
    } else {
      throw new Error('缺少 ' + code + ' 汇率');
    }
  }
  const provider =
    safeUsed && frankUsed
      ? 'safe+frankfurter'
      : safeUsed
        ? 'safe'
        : 'frankfurter';
  const dates = [];
  if (safeUsed && safeSnapshot && validDate(safeSnapshot.date)) {
    dates.push(safeSnapshot.date);
  }
  if (frankUsed && frankSnapshot && validDate(frankSnapshot.date)) {
    if (dates.indexOf(frankSnapshot.date) === -1) dates.push(frankSnapshot.date);
  }
  return {
    rates: validRates(rates),
    date: dates.join(' / '),
    source: 'live',
    provider,
    fetchedAt: now,
  };
}

function settleRequest(endpoint, parser, dataType, now) {
  return requestRates(endpoint, parser, dataType, now).then(
    (snapshot) => ({ ok: true, snapshot }),
    (error) => ({ ok: false, error })
  );
}

function fetchLiveRates(now) {
  return Promise.all([
    settleRequest(SAFE_ENDPOINT, parseSafePayload, 'text', now),
    settleRequest(FRANKFURTER_ENDPOINT, parseRatePayload, 'json', now),
  ]).then(([safe, frank]) => {
    if (!frank.ok) {
      const primary = safe.ok
        ? '已取得部分币种，但缺少 ' +
          (RATE_CODES.length - SAFE_RATE_CODES.length) +
          ' 种备用币种'
        : safe.error.message;
      throw new Error(
        '官方中间价：' + primary + '；备用接口：' + frank.error.message
      );
    }
    try {
      const merged = mergeLiveRates(
        safe.ok ? safe.snapshot : null,
        frank.snapshot,
        now
      );
      writeCache(merged);
      return merged;
    } catch (error) {
      throw new Error(
        '官方中间价：' + (safe.ok ? '数据不完整' : safe.error.message) +
          '；备用接口：' + error.message
      );
    }
  });
}

/**
 * 获取可用汇率。永不 reject：live（外汇局 + Frankfurter 合并）> 未过期 cache
 * >（force 时重试）> 旧 cache > fallback。
 */
function getRates(options) {
  const force = Boolean(options && options.force);
  const now = Date.now();
  const cached = readCache(now);
  if (cached && !cached.stale && !force) {
    return Promise.resolve(cached);
  }
  return fetchLiveRates(now).catch((error) => {
    const snapshot = cached || getFallbackRates();
    return Object.assign({}, snapshot, {
      error: (error && error.message) || '汇率请求失败',
    });
  });
}

function getRate(rates, currency) {
  if (currency === 'CNY') return 1;
  const value = rates && rates[currency] !== undefined ? Number(rates[currency]) : NaN;
  return isFinite(value) && value > 0 ? value : 0;
}

function convertToCny(amount, currency, rates) {
  const value = Number(amount);
  if (!isFinite(value) || value <= 0) return null;
  if (currency === 'CNY') return round2(value);
  const rate = getRate(rates, currency);
  return rate > 0 ? round2(value * rate) : null;
}

module.exports = {
  validDateText,
  RATE_ENDPOINT,
  SAFE_ENDPOINT,
  FRANKFURTER_ENDPOINT,
  CACHE_KEY,
  CACHE_TTL_MS,
  FALLBACK_DATE,
  FALLBACK_RATES,
  RATE_CODES,
  SAFE_RATE_CODES,
  FRANKFURTER_SYMBOLS,
  round2,
  round6,
  round8,
  parseRatePayload,
  parseSafePayload,
  mergeLiveRates,
  getFallbackRates,
  getRates,
  getRate,
  convertToCny,
};
