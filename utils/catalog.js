/**
 * 订阅品牌图标目录（41 张 128×128 官方品牌图标，由 scripts/fetch_brand_icons.py 下载压缩，来源见 BRAND_SOURCES.md）。
 * 每个品牌：id、显示名、所属分类、搜索关键词、图标文件。
 */
const BRAND_ICONS = [
  // AI 工具
  { id: 'openai', name: 'ChatGPT', category: 'ai', keywords: ['chatgpt', 'openai', 'gpt', 'chat gpt', 'plus'], asset: 'assets/brands/openai.png' },
  { id: 'claude', name: 'Claude', category: 'ai', keywords: ['claude', 'anthropic'], asset: 'assets/brands/claude.png' },
  { id: 'gemini', name: 'Gemini', category: 'ai', keywords: ['gemini', 'google ai', 'bard'], asset: 'assets/brands/gemini.png' },
  { id: 'midjourney', name: 'Midjourney', category: 'ai', keywords: ['midjourney', 'mj'], asset: 'assets/brands/midjourney.png' },
  { id: 'perplexity', name: 'Perplexity', category: 'ai', keywords: ['perplexity', 'pplx'], asset: 'assets/brands/perplexity.png' },
  { id: 'kimi', name: 'Kimi', category: 'ai', keywords: ['kimi', '月之暗面', 'moonshot'], asset: 'assets/brands/kimi.png' },
  { id: 'doubao', name: '豆包', category: 'ai', keywords: ['豆包', 'doubao', '字节'], asset: 'assets/brands/doubao.png' },
  { id: 'deepseek', name: 'DeepSeek', category: 'ai', keywords: ['deepseek', '深度求索'], asset: 'assets/brands/deepseek.png' },
  { id: 'microsoft365', name: 'Microsoft 365', category: 'ai', keywords: ['microsoft 365', 'm365', 'office', '微软', 'copilot'], asset: 'assets/brands/microsoft365.png' },
  // 视频
  { id: 'tencent-video', name: '腾讯视频', category: 'video', keywords: ['腾讯视频', '腾讯', 'tencent video', 'vip'], asset: 'assets/brands/tencent-video.png' },
  { id: 'iqiyi', name: '爱奇艺', category: 'video', keywords: ['爱奇艺', 'iqiyi', '奇异果'], asset: 'assets/brands/iqiyi.png' },
  { id: 'youku', name: '优酷', category: 'video', keywords: ['优酷', 'youku', '酷喵'], asset: 'assets/brands/youku.png' },
  { id: 'bilibili', name: '哔哩哔哩', category: 'video', keywords: ['哔哩哔哩', 'b站', 'bilibili', '大会员'], asset: 'assets/brands/bilibili.png' },
  { id: 'mango-tv', name: '芒果TV', category: 'video', keywords: ['芒果tv', '芒果', 'mango', '湖南卫视'], asset: 'assets/brands/mango-tv.png' },
  { id: 'netflix', name: 'Netflix', category: 'video', keywords: ['netflix', '奈飞', '网飞'], asset: 'assets/brands/netflix.png' },
  { id: 'youtube', name: 'YouTube Premium', category: 'video', keywords: ['youtube', '油管', 'premium'], asset: 'assets/brands/youtube.png' },
  { id: 'disneyplus', name: 'Disney+', category: 'video', keywords: ['disney+', 'disney', '迪士尼', 'disneyplus'], asset: 'assets/brands/disneyplus.png' },
  { id: 'prime-video', name: 'Prime Video', category: 'video', keywords: ['prime video', 'prime', 'amazon', '亚马逊'], asset: 'assets/brands/prime-video.png' },
  // 音乐
  { id: 'qq-music', name: 'QQ音乐', category: 'music', keywords: ['qq音乐', 'qqmusic', '绿钻', '豪华绿钻'], asset: 'assets/brands/qq-music.png' },
  { id: 'netease-music', name: '网易云音乐', category: 'music', keywords: ['网易云音乐', '网易云', '黑胶', 'netease'], asset: 'assets/brands/netease-music.png' },
  { id: 'apple-music', name: 'Apple Music', category: 'music', keywords: ['apple music', '苹果音乐', 'apple one'], asset: 'assets/brands/apple-music.png' },
  { id: 'spotify', name: 'Spotify', category: 'music', keywords: ['spotify', '声田'], asset: 'assets/brands/spotify.png' },
  { id: 'kugou', name: '酷狗音乐', category: 'music', keywords: ['酷狗音乐', '酷狗', 'kugou'], asset: 'assets/brands/kugou.png' },
  { id: 'soundcloud', name: 'SoundCloud', category: 'music', keywords: ['soundcloud', 'sound cloud'], asset: 'assets/brands/soundcloud.png' },
  // 网盘存储
  { id: 'baidu-netdisk', name: '百度网盘', category: 'cloud', keywords: ['百度网盘', '百度云', 'baidu', '超级会员'], asset: 'assets/brands/baidu-netdisk.png' },
  { id: 'aliyun-drive', name: '阿里云盘', category: 'cloud', keywords: ['阿里云盘', '阿里云', 'aliyun'], asset: 'assets/brands/aliyun-drive.png' },
  { id: 'quark', name: '夸克网盘', category: 'cloud', keywords: ['夸克网盘', '夸克', 'quark'], asset: 'assets/brands/quark.png' },
  { id: 'icloud', name: 'iCloud+', category: 'cloud', keywords: ['icloud+', 'icloud', '苹果云'], asset: 'assets/brands/icloud.png' },
  { id: 'google-one', name: 'Google One', category: 'cloud', keywords: ['google one', 'google', '谷歌'], asset: 'assets/brands/google-one.png' },
  { id: 'onedrive', name: 'OneDrive', category: 'cloud', keywords: ['onedrive', 'microsoft', '微软'], asset: 'assets/brands/onedrive.png' },
  // 软件工具
  { id: 'notion', name: 'Notion', category: 'software', keywords: ['notion', 'notion ai'], asset: 'assets/brands/notion.png' },
  { id: 'adobe', name: 'Adobe Creative Cloud', category: 'software', keywords: ['adobe', 'creative cloud', 'ps', 'pr', 'lr'], asset: 'assets/brands/adobe.png' },
  { id: 'canva', name: 'Canva', category: 'software', keywords: ['canva', '可画'], asset: 'assets/brands/canva.png' },
  { id: 'figma', name: 'Figma', category: 'software', keywords: ['figma', 'figjam'], asset: 'assets/brands/figma.png' },
  { id: 'github', name: 'GitHub Copilot', category: 'software', keywords: ['github', 'copilot', 'gh'], asset: 'assets/brands/github.png' },
  { id: 'wps', name: 'WPS', category: 'software', keywords: ['wps', '金山', '稻壳'], asset: 'assets/brands/wps.png' },
  { id: '1password', name: '1Password', category: 'software', keywords: ['1password', '密码管理'], asset: 'assets/brands/1password.png' },
  // 阅读学习
  { id: 'wechat-read', name: '微信读书', category: 'reading', keywords: ['微信读书', 'wechat read', '无限卡'], asset: 'assets/brands/wechat-read.png' },
  { id: 'zhihu', name: '知乎盐选', category: 'reading', keywords: ['知乎盐选', '知乎', 'zhihu', '盐选'], asset: 'assets/brands/zhihu.png' },
  { id: 'dedao', name: '得到', category: 'reading', keywords: ['得到', 'dedao', '电子书'], asset: 'assets/brands/dedao.png' },
  { id: 'kindle', name: 'Kindle Unlimited', category: 'reading', keywords: ['kindle', 'kindle unlimited', '亚马逊'], asset: 'assets/brands/kindle.png' },
];

const BRAND_MAP = {};
BRAND_ICONS.forEach((brand) => {
  BRAND_MAP[brand.id] = brand;
});

function normalizeKeyword(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function getBrand(id) {
  return BRAND_MAP[id] || null;
}

/** 按订阅名称推测品牌（用于新建时自动选图标；找不到返回 null，页面会回退到分类图标） */
function matchBrandByName(name) {
  const target = normalizeKeyword(name);
  if (!target) return null;
  let best = null;
  let bestScore = 0;
  BRAND_ICONS.forEach((brand) => {
    const candidates = [brand.name].concat(brand.keywords || []);
    candidates.forEach((keyword) => {
      const key = normalizeKeyword(keyword);
      if (!key) return;
      let score = 0;
      if (target === key) score = 1000;
      else if (target.indexOf(key) !== -1) score = 500 + key.length;
      else if (key.indexOf(target) !== -1 && target.length >= 2) score = 300 + target.length;
      if (score > bestScore) {
        bestScore = score;
        best = brand;
      }
    });
  });
  return best;
}

/** 目录内搜索：名称、关键词、分类 id 或名称命中；空查询返回全部 */
function searchBrands(query, category) {
  const q = normalizeKeyword(query);
  return BRAND_ICONS.filter((brand) => {
    if (category && category !== 'all' && brand.category !== category) return false;
    if (!q) return true;
    const haystack = [brand.name, brand.id, brand.category].concat(brand.keywords || []).join(' ').toLowerCase();
    return haystack.indexOf(q) !== -1;
  });
}

/** 给 WXML 用的图标来源：返回 { type:'image'|'emoji', src, emoji } */
function getIconView(iconId, customIconPath, fallbackEmoji) {
  if (iconId === 'custom' && customIconPath) {
    return { type: 'image', src: customIconPath, emoji: '' };
  }
  const brand = getBrand(iconId);
  if (brand) {
    return { type: 'image', src: '/' + brand.asset, emoji: '' };
  }
  return { type: 'emoji', src: '', emoji: fallbackEmoji || '✨' };
}

module.exports = {
  BRAND_ICONS,
  getBrand,
  matchBrandByName,
  searchBrands,
  getIconView,
};
