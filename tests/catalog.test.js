const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const C = require('../utils/catalog');

const ROOT = path.resolve(__dirname, '..');

test('品牌图标目录：数量、分类、唯一 id 与 128×128 轻量 PNG 资源全部齐全', () => {
  assert.ok(C.BRAND_ICONS.length >= 150);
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
  ['ai', 'video', 'music', 'cloud', 'software', 'reading', 'other'].forEach((category) => {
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

test('品牌目录、来源、PNG 和公开清单一一对应，锁定文件内容', () => {
  const { createHash } = require('node:crypto');
  const sources = require('../scripts/brand-sources.json');
  const ids = C.BRAND_ICONS.map((b) => b.id).sort();
  const dir = path.join(ROOT, 'assets/brands');
  const doc = fs.readFileSync(path.join(ROOT, 'BRAND_SOURCES.md'), 'utf8');
  const records = [...doc.matchAll(/^\| `([\w-]+)\.png` \|/gm)].map((m) => m[1]);
  assert.deepEqual(records.sort(), ids);
  assert.deepEqual(Object.keys(sources).sort(), ids);
  assert.deepEqual(fs.readdirSync(dir).filter((f) => f.endsWith('.png')).sort(),
    ids.map((id) => id + '.png').sort());
  const hashes = new Set();
  let bytes = 0;
  for (const { id, name } of C.BRAND_ICONS) {
    const file = fs.readFileSync(path.join(dir, id + '.png'));
    const source = sources[id];
    const hash = createHash('sha256').update(file).digest('hex');
    assert.equal(source.png, hash, id);
    assert.ok(!hashes.has(hash), id + ' 使用了重复图标');
    hashes.add(hash);
    assert.match(source.url, /^https:\/\//);
    if (source.provider !== '保留素材') assert.match(source.raw, /^[a-f0-9]{64}$/);
    assert.ok(doc.includes('| `' + id + '.png` | ' + name + ' | [' + source.provider +
      '](' + (source.page || source.url) + ') | ' + file.length + ' |'), id);
    bytes += file.length;
  }
  assert.ok(doc.includes('合计：' + ids.length + ' 张，' + bytes + ' 字节'));
});

test('保留旧版全部 ID 与路径，四个活动版不能回流', () => {
  const legacy = 'openai claude gemini midjourney perplexity kimi doubao deepseek microsoft365 tencent-video iqiyi youku bilibili mango-tv netflix youtube disneyplus prime-video qq-music netease-music apple-music spotify kugou soundcloud baidu-netdisk aliyun-drive quark icloud google-one onedrive notion adobe canva figma github wps 1password wechat-read zhihu dedao kindle';
  for (const id of legacy.split(' ')) {
    assert.equal(C.getIconView(id).src, '/assets/brands/' + id + '.png');
  }
  const sources = require('../scripts/brand-sources.json');
  for (const id of ['bilibili', 'netease-music', 'tencent-video', 'mango-tv']) {
    assert.ok(['官网', 'Simple Icons', 'Lobe Icons'].includes(sources[id].provider));
  }
});

test('每个品牌及明确别名都能独立识别，附加 VIP 不改变匹配', () => {
  for (const brand of C.BRAND_ICONS) {
    for (const word of [brand.name, ...(brand.keywords || [])]) {
      for (const name of [word, word + ' VIP']) {
        assert.equal(C.matchBrandByName(name)?.id, brand.id, name);
      }
    }
  }
});

test('套餐、短词与集团名不会抢占自动识别，搜索仍可找到别名', () => {
  const examples = {
    '京东 PLUS': 'jd', '淘宝 VIP': 'taobao', 'QQ超级会员': 'qq',
    'ＷＰＳ超级会员': 'wps', '腾讯会议': 'tencent-meeting', '家庭 Apple Music 年付': 'apple-music',
    'YouTube Music Premium': 'youtube-music', 'Google Drive': 'google-drive',
    'Apple One': 'apple-one', 'Apple TV+': 'apple-tv', 'Ｂ站漫画会员': 'bilibili-comics',
    'GitHub Copilot Pro': 'github', '微软 Copilot': 'copilot', '激活 Google Drive Pro': 'google-drive',
    'Dropbox Plus': 'dropbox', 'ＰＳ＋': 'playstation', 'ChatGPTPlus': 'openai',
    '腾讯视频VIP': 'tencent-video', '百度文库': 'baidu-wenku', 'QQ音乐豪华绿钻': 'qq-music',
  };
  for (const [name, id] of Object.entries(examples)) assert.equal(C.matchBrandByName(name)?.id, id, name);
  for (const name of ['VIP', 'PLUS', 'Premium', '会员', '超级会员', '腾讯', '百度', '微软',
    'Google', '字节', 'ps', 'pr', '会员卡', '密码管理', 'notional', 'toolbox', 'Claude Gemini']) {
    assert.equal(C.matchBrandByName(name), null, name);
  }
  assert.equal(C.getBrand('constructor'), null);
  assert.ok(C.searchBrands('密码管理').some((b) => b.id === '1password'));
  assert.ok(C.searchBrands('ＹｏｕＴｕｂｅ　Ｍｕｓｉｃ').some((b) => b.id === 'youtube-music'));
  assert.ok(C.searchBrands('网盘存储').length >= 10);
});
