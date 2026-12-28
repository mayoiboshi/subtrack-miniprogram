const BRAND_ICONS = require('./brands').map((brand) => ({
  ...brand,
  asset: 'assets/brands/' + brand.id + '.png',
}));

const BRAND_MAP = Object.create(null);
const CATEGORY_TERMS = {
  ai: 'AI 工具', video: '视频', music: '音乐', cloud: '网盘存储',
  software: '软件工具', reading: '阅读学习', other: '其他',
};

// 全角英文和数字按半角处理。保留 +，避免 PS+ 与 PS 混淆。
function normalize(value) {
  return String(value || '')
    .replace(/[！-～]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .toLowerCase().replace(/[\s_-]+/g, ' ').trim();
}

function compact(value) {
  return normalize(value).replace(/ /g, '');
}

const INDEX = BRAND_ICONS.map((brand) => {
  BRAND_MAP[brand.id] = brand;
  const aliases = [brand.name].concat(brand.keywords || []);
  const terms = aliases.concat(brand.search || [], brand.id, brand.category, CATEGORY_TERMS[brand.category]);
  return { brand, aliases: aliases.map(compileAlias), terms: terms.map(compact) };
});

function getBrand(id) {
  return BRAND_MAP[id] || null;
}

// 英文产品可连写或分词，不能从另一个单词内部截取品牌名。
function compileAlias(value) {
  const key = compact(value);
  const start = /^[a-z0-9]/.test(key) ? '(^|[^a-z0-9])' : '';
  const end = /[a-z0-9]$/.test(key) ? '(?=$|[^a-z0-9])' : '';
  const tokens = normalize(value).split(' ').map((word) =>
    word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  );
  return { key, pattern: new RegExp(start + tokens.join(' ?') + end) };
}

function matchBrandByName(name) {
  const text = normalize(name);
  if (!text) return null;
  const joined = compact(text);
  let best = null;
  let score = 0;
  for (const entry of INDEX) {
    for (const { key, pattern } of entry.aliases) {
      // 先匹配完整产品，再识别带套餐后缀的名称。通用搜索词不参加评分。
      let rank = 0;
      if (joined === key) rank = 1000;
      else if (pattern.test(text)) rank = key.length;
      else if (joined.startsWith(key) && /^(plus|vip|pro|premium|svip)$/.test(joined.slice(key.length))) {
        rank = key.length;
      }
      if (rank > score) {
        score = rank;
        best = entry.brand;
      } else if (rank && rank === score && best !== entry.brand) {
        best = null;
      }
    }
  }
  return best;
}

function searchBrands(query, category) {
  const q = compact(query);
  return INDEX.filter(({ brand, terms }) =>
    (!category || category === 'all' || category === brand.category) &&
    (!q || terms.some((term) => term.includes(q)))
  ).map(({ brand }) => brand);
}

function getIconView(iconId, customIconPath, fallbackEmoji) {
  if (iconId === 'custom' && customIconPath) {
    return { type: 'image', src: customIconPath, emoji: '' };
  }
  const brand = getBrand(iconId);
  if (brand) return { type: 'image', src: '/' + brand.asset, emoji: '' };
  return { type: 'emoji', src: '', emoji: fallbackEmoji || '✨' };
}

module.exports = { BRAND_ICONS, getBrand, matchBrandByName, searchBrands, getIconView };
