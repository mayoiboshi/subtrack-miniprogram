const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const C = require('../utils/catalog');

const ROOT = path.resolve(__dirname, '..');

test('品牌图标目录：数量、分类、唯一 id 与 128×128 轻量 PNG 资源全部齐全', () => {
  assert.ok(C.BRAND_ICONS.length >= 40);
  const ids = new Set();
  const categories = new Set();
  C.BRAND_ICONS.forEach((brand) => {
    assert.ok(brand.id);
    assert.ok(brand.name);
    assert.ok(!ids.has(brand.id), '重复品牌 id: ' + brand.id);
    ids.add(brand.id);
    categories.add(brand.category);
    const file = path.join(ROOT, brand.asset);
    assert.ok(fs.existsSync(file), brand.asset + ' 缺失');
    const buffer = fs.readFileSync(file);
    assert.equal(buffer.toString('hex', 0, 8), '89504e470d0a1a0a');
    assert.equal(buffer.readUInt32BE(16), 128, brand.id + ' 宽度不是 128');
    assert.equal(buffer.readUInt32BE(20), 128, brand.id + ' 高度不是 128');
    assert.ok(buffer.length <= 4 * 1024, brand.id + ' 超过 4KB');
  });
  ['ai', 'video', 'music', 'cloud', 'software', 'reading'].forEach((category) => {
    assert.ok(categories.has(category), '缺少分类 ' + category);
  });
  assert.equal(C.getBrand('openai').name, 'ChatGPT');
  assert.equal(C.getBrand('not-exist'), null);
});

test('名称自动匹配：常见写法、大小写与中文名都能识别', () => {
  assert.equal(C.matchBrandByName('ChatGPT Plus').id, 'openai');
  assert.equal(C.matchBrandByName('chatgpt').id, 'openai');
  assert.equal(C.matchBrandByName('Claude Pro').id, 'claude');
  assert.equal(C.matchBrandByName('DeepSeek API').id, 'deepseek');
  assert.equal(C.matchBrandByName('网易云音乐黑胶 VIP').id, 'netease-music');
  assert.equal(C.matchBrandByName('腾讯视频 VIP').id, 'tencent-video');
  assert.equal(C.matchBrandByName('Apple Music 家庭组').id, 'apple-music');
  assert.equal(C.matchBrandByName('百度网盘超级会员').id, 'baidu-netdisk');
  assert.equal(C.matchBrandByName('Notion Plus').id, 'notion');
  assert.equal(C.matchBrandByName('微软 Office').id, 'microsoft365');
  assert.equal(C.matchBrandByName('完全不知道是什么的服务'), null);
  assert.equal(C.matchBrandByName(''), null);
});

test('图标搜索：按关键字、分类过滤，结果带 WXML 可用的 src', () => {
  const all = C.searchBrands('', 'all');
  assert.equal(all.length, C.BRAND_ICONS.length);
  const cloud = C.searchBrands('', 'cloud');
  assert.ok(cloud.length >= 5);
  assert.ok(cloud.every((brand) => brand.category === 'cloud'));
  assert.deepEqual(
    C.searchBrands('夸克', 'all').map((brand) => brand.id),
    ['quark']
  );
  assert.deepEqual(
    C.searchBrands('claude', 'ai').map((brand) => brand.id),
    ['claude']
  );
  assert.equal(C.searchBrands('claude', 'cloud').length, 0);
  assert.ok(C.searchBrands('deepseek', 'all').some((brand) => brand.id === 'deepseek'));
  assert.ok(C.searchBrands('openai', 'all').some((brand) => brand.id === 'openai'));
});

test('图标视图：内置品牌、自定义本地图片、分类 emoji 回退', () => {
  assert.deepEqual(C.getIconView('openai', '', '🤖'), {
    type: 'image',
    src: '/assets/brands/openai.png',
    emoji: '',
  });
  assert.deepEqual(C.getIconView('custom', 'wxfile://saved/icon.png', '✨'), {
    type: 'image',
    src: 'wxfile://saved/icon.png',
    emoji: '',
  });
  assert.deepEqual(C.getIconView('', '', '🎵'), {
    type: 'emoji',
    src: '',
    emoji: '🎵',
  });
  assert.deepEqual(C.getIconView('custom', '', '☁️'), {
    type: 'emoji',
    src: '',
    emoji: '☁️',
  });
  assert.deepEqual(C.getIconView('missing', '', undefined), {
    type: 'emoji',
    src: '',
    emoji: '✨',
  });
});

test('旧数据迁移：已保存的订阅没有图标字段时按名称自动补品牌图标', () => {
  const S = require('../utils/subscriptions');
  const legacy = {
    id: 'sub_legacy',
    name: 'ChatGPT Plus',
    category: 'ai',
    amount: 145,
    currency: 'CNY',
    cycle: 'monthly',
    startDate: '2026-12-02',
    autoRenew: true,
    paymentMethod: 'apple',
    note: '',
  };
  assert.equal(S.normalizeSubscription(legacy, null).iconId, 'openai');
  assert.equal(
    S.normalizeSubscription({ ...legacy, name: '百度网盘超级会员' }, null).iconId,
    'baidu-netdisk'
  );
  assert.equal(
    S.normalizeSubscription({ ...legacy, name: '不明服务' }, null).iconId,
    ''
  );
  assert.equal(
    S.normalizeSubscription({ ...legacy, iconId: 'figma' }, null).iconId,
    'figma'
  );
  assert.equal(
    S.normalizeSubscription(
      { ...legacy, iconId: 'custom', customIconPath: 'wxfile://x.png' },
      null
    ).iconId,
    'custom'
  );
});
