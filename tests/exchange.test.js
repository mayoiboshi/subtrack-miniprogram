const test = require('node:test');
const assert = require('node:assert/strict');

const memory = new Map();
let requestCalls = 0;
let nextResponse = null;

global.wx = {
  getStorageSync(key) {
    return memory.has(key) ? JSON.parse(JSON.stringify(memory.get(key))) : '';
  },
  setStorageSync(key, value) {
    memory.set(key, JSON.parse(JSON.stringify(value)));
  },
  request(options) {
    requestCalls += 1;
    const response =
      typeof nextResponse === 'function' ? nextResponse(options) : nextResponse;
    if (!response) {
      if (options.fail) options.fail({ errMsg: 'request:fail mock' });
      return;
    }
    if (options.success) options.success(response);
  },
};

const X = require('../utils/exchange');
const S = require('../utils/subscriptions');

// 外汇局 2026-12-24 行：日期后 25 列。
// 前 10 列为每 100 外币折人民币；后 15 列为每 100 人民币折外币。
const SAFE_VALUES = [
  670.4, 715.81, 4.1447, 85.545, 855.09,
  436.03, 360.36, 515.34, 774.98, 466.75,
  120.47, 62.2, 1235.42, 265.18, 19934.0,
  54.774, 55.958, 5121.86, 61.896, 104.44,
  156.76, 148.33, 769.325, 296.87, 507.78,
];

function safeRow(date, values) {
  return '<tr>' + [date].concat(values).map((v) => '<td>' + v + '</td>').join('') + '</tr>';
}

const SAFE_HTML_TIME_12_24 = `<table>
  ${safeRow('2026-12-24', SAFE_VALUES)}
  ${safeRow('2026-12-23', SAFE_VALUES.map((v) => v + 0.01))}
</table>`;
const SAFE_HTML = `<table>
  <!-- ${safeRow('2099-01-01', SAFE_VALUES)} -->
  ${safeRow('2026-12-24', SAFE_VALUES)}
  ${safeRow('2026-12-23', SAFE_VALUES.map((v) => v + 0.01))}
</table>`;

const LIVE_RATES = {};
X.RATE_CODES.forEach((code) => {
  LIVE_RATES[code] = X.round8(1 / X.FALLBACK_RATES[code]);
});
Object.assign(LIVE_RATES, { USD: 0.14919, BRL: 0.84, TRY: 7.5, JPY: 24.133 });

const LIVE_PAYLOAD = {
  amount: 1.0,
  base: 'CNY',
  date: '2026-12-24',
  rates: LIVE_RATES,
};

test.beforeEach(() => {
  memory.clear();
  requestCalls = 0;
  nextResponse = null;
});

test('币种列表包含 30 种币种，与汇率代码一一对应，含巴西雷亚尔和土耳其里拉', () => {
  assert.equal(S.CURRENCIES.length, 30);
  assert.deepEqual(
    S.CURRENCIES.map((item) => item.value),
    ['CNY'].concat(X.RATE_CODES)
  );
  assert.deepEqual(S.getCurrency('BRL'), { value: 'BRL', symbol: 'R$', label: '巴西雷亚尔 BRL' });
  assert.deepEqual(S.getCurrency('TRY'), { value: 'TRY', symbol: '₺', label: '土耳其里拉 TRY' });
  X.RATE_CODES.forEach((code) => {
    assert.ok(X.FALLBACK_RATES[code] > 0, code);
    assert.ok(S.formatMoney(12.34, code).length > 0, code);
  });
});

test('parseSafePayload 按列方向解析最新交易日：前 10 列除以 100，后 15 列取倒数', () => {
  const now = 1798000000000;
  const snapshot = X.parseSafePayload(SAFE_HTML, now);
  assert.equal(snapshot.source, 'live');
  assert.equal(snapshot.provider, 'safe');
  assert.equal(snapshot.date, '2026-12-24');
  assert.equal(snapshot.fetchedAt, now);
  assert.equal(Object.keys(snapshot.rates).length, 21);

  assert.equal(snapshot.rates.USD, 6.704);
  assert.equal(snapshot.rates.EUR, 7.1581);
  assert.equal(snapshot.rates.JPY, 0.041447);
  assert.equal(snapshot.rates.HKD, 0.85545);
  assert.equal(snapshot.rates.GBP, 8.5509);
  assert.equal(snapshot.rates.AUD, 4.3603);
  assert.equal(snapshot.rates.CAD, 4.6675);
  assert.equal(snapshot.rates.KRW, 0.00501655);
  assert.equal(snapshot.rates.MYR, 1.60771704);
  assert.equal(snapshot.rates.ZAR, 0.37710235);
  assert.equal(snapshot.rates.HUF, 0.01952416);
  assert.equal(snapshot.rates.TRY, 0.12998408);
  assert.equal(snapshot.rates.MXN, 0.33684778);
  assert.equal(snapshot.rates.THB, 0.19693568);

  // 外汇局页面不含巴西雷亚尔，由 Frankfurter 补齐
  assert.equal(snapshot.rates.BRL, undefined);
  assert.equal(X.getRate(snapshot.rates, 'BRL'), 0);
  assert.equal(X.convertToCny(20, 'USD', snapshot.rates), 134.08);
  assert.equal(X.convertToCny(1000, 'JPY', snapshot.rates), 41.45);
  assert.equal(X.convertToCny(100, 'TRY', snapshot.rates), 13);
  assert.equal(X.convertToCny(10000, 'KRW', snapshot.rates), 50.17);

  assert.throws(() => X.parseSafePayload('', now));
  assert.throws(() => X.parseSafePayload('<html><table></table></html>', now));
  assert.throws(() =>
    X.parseSafePayload('<table><tr><td>2026-12-24</td><td>670.4</td><td>-</td></tr></table>', now)
  );
  assert.throws(() =>
    X.parseSafePayload(safeRow('2026-12-24', SAFE_VALUES.map((v, i) => (i === 22 ? '-' : v))), now)
  );
  assert.throws(() =>
    X.parseSafePayload(
      '<table>' + safeRow('bad', SAFE_VALUES) + safeRow('2026-12-24', SAFE_VALUES.map((v, i) => (i === 0 ? '-' : v))) + '</table>',
      now
    )
  );
});

test('parseRatePayload 把 29 种 Frankfurter「1 CNY = x 外币」取倒数并校验完整性', () => {
  const now = 1798000000000;
  const snapshot = X.parseRatePayload(LIVE_PAYLOAD, now);
  assert.equal(snapshot.source, 'live');
  assert.equal(snapshot.provider, 'frankfurter');
  assert.equal(snapshot.date, '2026-12-24');
  assert.equal(snapshot.fetchedAt, now);
  assert.equal(Object.keys(snapshot.rates).length, 29);
  assert.ok(Math.abs(snapshot.rates.USD - 1 / 0.14919) < 1e-6);
  assert.ok(Math.abs(snapshot.rates.JPY - 1 / 24.133) < 1e-6);
  assert.ok(Math.abs(snapshot.rates.BRL - 1 / 0.84) < 1e-6);
  assert.ok(Math.abs(snapshot.rates.TRY - 1 / 7.5) < 1e-6);
  assert.ok(Math.abs(snapshot.rates.IDR - 1 / LIVE_RATES.IDR) < 1e-6);
  // 低面值币种保留 8 位：100000 IDR 不能被 6 位舍入成 36.2
  assert.equal(X.convertToCny(100000, 'IDR', snapshot.rates), 36.24);
  assert.equal(X.getRate(snapshot.rates, 'CNY'), 1);
  assert.equal(X.convertToCny(20, 'USD', snapshot.rates), 134.06);
  assert.equal(X.convertToCny(1000, 'JPY', snapshot.rates), 41.44);
  assert.equal(X.convertToCny(100, 'BRL', snapshot.rates), 119.05);
  assert.equal(X.convertToCny(100, 'TRY', snapshot.rates), 13.33);
  assert.equal(X.convertToCny('', 'USD', snapshot.rates), null);

  assert.throws(() => X.parseRatePayload({ base: 'USD', rates: {} }, now));
  const missingUsd = Object.assign({}, LIVE_RATES);
  delete missingUsd.USD;
  assert.throws(() => X.parseRatePayload({ base: 'CNY', date: '2026-12-24', rates: missingUsd }, now));
  const missingBrl = Object.assign({}, LIVE_RATES);
  delete missingBrl.BRL;
  assert.throws(() => X.parseRatePayload({ base: 'CNY', date: '2026-12-24', rates: missingBrl }, now), /BRL/);
  assert.throws(() => X.parseRatePayload({ base: 'CNY', date: 'bad', rates: LIVE_RATES }, now));
});

test('mergeLiveRates 官方中间价覆盖 21 种，Frankfurter 补齐巴西等 8 种，并保留双日期', () => {
  const now = 1798000000000;
  const safe = X.parseSafePayload(SAFE_HTML, now);
  const frank = X.parseRatePayload(Object.assign({}, LIVE_PAYLOAD, { date: '2026-12-23' }), now);
  const merged = X.mergeLiveRates(safe, frank, now);
  assert.equal(merged.source, 'live');
  assert.equal(merged.provider, 'safe+frankfurter');
  assert.equal(merged.date, '2026-12-24 / 2026-12-23');
  assert.equal(merged.rates.USD, 6.704);
  assert.equal(merged.rates.TRY, 0.12998408);
  assert.ok(Math.abs(merged.rates.BRL - 1 / 0.84) < 1e-6);
  assert.ok(Math.abs(merged.rates.CZK - 1 / LIVE_RATES.CZK) < 1e-6);

  const onlyFrank = X.mergeLiveRates(null, frank, now);
  assert.equal(onlyFrank.provider, 'frankfurter');
  assert.equal(onlyFrank.date, '2026-12-23');
  assert.ok(Math.abs(onlyFrank.rates.USD - 1 / 0.14919) < 1e-6);
  assert.throws(() => X.mergeLiveRates(safe, null, now), /缺少 BRL 汇率/);
});

test('getRates 同时请求外汇局与 Frankfurter，合并后写缓存，12 小时内直接读缓存', async () => {
  nextResponse = (options) => {
    if (options.url === X.SAFE_ENDPOINT) {
      assert.equal(options.dataType, 'text');
      return { statusCode: 200, data: SAFE_HTML_TIME_12_24 };
    }
    assert.equal(options.url, X.FRANKFURTER_ENDPOINT);
    assert.equal(options.dataType, 'json');
    assert.ok(options.url.includes('BRL') && options.url.includes('TRY'));
    return { statusCode: 200, data: LIVE_PAYLOAD };
  };
  const live = await X.getRates();
  assert.equal(requestCalls, 2);
  assert.equal(live.source, 'live');
  assert.equal(live.provider, 'safe+frankfurter');
  assert.equal(live.date, '2026-12-24');
  assert.equal(live.rates.USD, 6.704);
  assert.ok(Math.abs(live.rates.BRL - 1 / 0.84) < 1e-6);
  assert.equal(memory.get(X.CACHE_KEY).provider, 'safe+frankfurter');

  const cached = await X.getRates();
  assert.equal(requestCalls, 2);
  assert.equal(cached.source, 'cache');
  assert.equal(cached.provider, 'safe+frankfurter');
  assert.equal(cached.stale, false);
  assert.equal(cached.rates.USD, live.rates.USD);
  assert.equal(cached.rates.TRY, live.rates.TRY);
  assert.equal(cached.rates.BRL, live.rates.BRL);
});

test('外汇局页面异常时 Frankfurter 独立提供全部 29 种外币，巴西和土耳其可用', async () => {
  nextResponse = (options) => {
    if (options.url === X.SAFE_ENDPOINT) {
      assert.equal(options.dataType, 'text');
      return { statusCode: 200, data: '<html>页面改版</html>' };
    }
    assert.equal(options.url, X.FRANKFURTER_ENDPOINT);
    assert.equal(options.dataType, 'json');
    return { statusCode: 200, data: LIVE_PAYLOAD };
  };
  const live = await X.getRates();
  assert.equal(requestCalls, 2);
  assert.equal(live.source, 'live');
  assert.equal(live.provider, 'frankfurter');
  assert.equal(live.date, '2026-12-24');
  assert.ok(Math.abs(live.rates.USD - 1 / 0.14919) < 1e-6);
  assert.ok(Math.abs(live.rates.BRL - 1 / 0.84) < 1e-6);
  assert.ok(Math.abs(live.rates.TRY - 1 / 7.5) < 1e-6);
  assert.equal(memory.get(X.CACHE_KEY).provider, 'frankfurter');
});

test('Frankfurter 失败时外汇局只有部分币种，不写入残缺缓存并回退内置完整表', async () => {
  nextResponse = (options) => {
    if (options.url === X.SAFE_ENDPOINT) {
      return { statusCode: 200, data: SAFE_HTML_TIME_12_24 };
    }
    return { statusCode: 500, data: {} };
  };
  const result = await X.getRates();
  assert.equal(requestCalls, 2);
  assert.equal(result.source, 'fallback');
  assert.equal(result.provider, 'fallback');
  assert.equal(result.date, X.FALLBACK_DATE);
  assert.equal(result.rates.USD, X.FALLBACK_RATES.USD);
  assert.equal(result.rates.BRL, X.FALLBACK_RATES.BRL);
  assert.match(result.error, /官方中间价：已取得部分币种.*缺少 8 种备用币种；备用接口：汇率接口返回异常/);
  assert.equal(memory.has(X.CACHE_KEY), false);
});

test('getRates 强制刷新绕过缓存，失败时退回旧缓存并保留合并后的来源和错误原因', async () => {
  const old = {
    rates: Object.assign({}, X.FALLBACK_RATES),
    date: '2026-12-01',
    provider: 'safe+frankfurter',
    fetchedAt: Date.now() - 60 * 1000,
  };
  memory.set(X.CACHE_KEY, old);

  nextResponse = null;
  const stale = await X.getRates({ force: true });
  assert.equal(requestCalls, 2);
  assert.equal(stale.source, 'cache');
  assert.equal(stale.provider, 'safe+frankfurter');
  assert.equal(stale.date, '2026-12-01');
  assert.equal(stale.rates.USD, X.FALLBACK_RATES.USD);
  assert.equal(stale.rates.BRL, X.FALLBACK_RATES.BRL);
  assert.match(stale.error, /官方中间价.*备用接口/);
});

test('getRates 无缓存且两个接口都失败/非 200 时使用内置 29 种参考汇率', async () => {
  nextResponse = null;
  const failed = await X.getRates();
  assert.equal(requestCalls, 2);
  assert.equal(failed.source, 'fallback');
  assert.equal(failed.provider, 'fallback');
  assert.equal(failed.date, X.FALLBACK_DATE);
  assert.equal(failed.rates.USD, 6.704);
  assert.equal(failed.rates.BRL, 1.182313);
  assert.equal(failed.rates.TRY, 0.129984);
  assert.equal(Object.keys(failed.rates).length, 29);
  assert.match(failed.error, /request:fail mock/);
  assert.equal(memory.has(X.CACHE_KEY), false);

  nextResponse = { statusCode: 500, data: {} };
  const badStatus = await X.getRates();
  assert.equal(requestCalls, 4);
  assert.equal(badStatus.source, 'fallback');
  assert.equal(badStatus.rates.USD, 6.704);
  assert.match(badStatus.error, /汇率接口返回异常/);
});

test('getRates 过期缓存遇到接口失败仍优先使用旧缓存；旧版 v1 缓存不再读取', async () => {
  memory.set('subtrack.exchangeRates.v1', {
    rates: { USD: 7.1234, HKD: 0.9, JPY: 0.05, EUR: 8, GBP: 9 },
    date: '2026-12-10',
    provider: 'safe',
    fetchedAt: Date.now() - 1000,
  });
  nextResponse = null;
  const ignored = await X.getRates();
  assert.equal(ignored.source, 'fallback');
  assert.equal(ignored.rates.USD, 6.704);

  memory.clear();
  memory.set(X.CACHE_KEY, {
    rates: Object.assign({}, X.FALLBACK_RATES, { USD: 7.1234, BRL: 1.222222 }),
    date: '2026-12-10',
    provider: '',
    fetchedAt: Date.now() - X.CACHE_TTL_MS - 1000,
  });
  const result = await X.getRates();
  assert.equal(requestCalls, 4);
  assert.equal(result.source, 'cache');
  assert.equal(result.stale, true);
  assert.equal(result.rates.USD, 7.1234);
  assert.equal(result.rates.BRL, 1.222222);
  assert.ok(result.error);
});

test('convertToCny 支持全部外币，低面值币种保持精度，人民币只接受正数', () => {
  const fallback = X.getFallbackRates();
  assert.equal(fallback.source, 'fallback');
  assert.equal(fallback.date, '2026-12-24');
  assert.equal(X.convertToCny(20, 'USD', fallback.rates), 134.08);
  assert.equal(X.convertToCny(10, 'USD', fallback.rates), 67.04);
  assert.equal(X.convertToCny(1000, 'JPY', fallback.rates), 41.45);
  assert.equal(X.convertToCny(100, 'BRL', fallback.rates), 118.23);
  assert.equal(X.convertToCny(100, 'TRY', fallback.rates), 13);
  assert.equal(X.convertToCny(1000, 'KRW', fallback.rates), 5.02);
  assert.equal(X.convertToCny(100000, 'IDR', fallback.rates), 36.24);
  assert.equal(X.convertToCny(1000, 'INR', fallback.rates), 71.9);
  assert.equal(X.convertToCny(15, 'CNY', null), 15);
  assert.equal(X.convertToCny(0, 'USD', fallback.rates), null);
  assert.equal(X.convertToCny(-2, 'USD', fallback.rates), null);
  assert.equal(X.convertToCny(20, 'USD', {}), null);
});
