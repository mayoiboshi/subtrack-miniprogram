/**
 * 本地存储层：订阅数据保存在微信本地缓存，不上传。
 */
const {
  createSeedSubscriptions,
  normalizeSubscription,
  validateSubscription,
} = require('./subscriptions');

const STORAGE_KEY = 'subtrack.subscriptions.v1';
const SEEDED_KEY = 'subtrack.seeded.v1';

function read() {
  const value = wx.getStorageSync(STORAGE_KEY);
  if (value === '' || value === undefined) return undefined;
  if (
    !Array.isArray(value) ||
    value.some((item) => !item || typeof item !== 'object' || Array.isArray(item))
  ) {
    throw new Error('本地订阅数据格式异常');
  }
  return value;
}

function getAll() {
  try {
    return read() || [];
  } catch (error) {
    throw new Error('本地订阅读取失败，请重试');
  }
}

function write(list) {
  try {
    wx.setStorageSync(STORAGE_KEY, list);
    return true;
  } catch (error) {
    return false;
  }
}

/** 首次启动填入演示数据，之后不再覆盖用户数据 */
function ensureSeeded() {
  let list;
  try {
    list = read();
    if (list === undefined && !wx.getStorageSync(SEEDED_KEY)) {
      const seed = createSeedSubscriptions();
      return replaceStoredList(seed) ? seed : [];
    }
  } catch (error) {
    return [];
  }
  if (!list) return [];
  // 旧数据迁移：补图标，并把开始日期升级为时间戳、时区和试用价
  if (
    list.some(
      (item) =>
        item &&
        (item.iconId === undefined ||
          item.startAt === undefined ||
          item.timeZone === undefined ||
          item.trialPrice === undefined)
    )
  ) {
    const migrated = list.map((item) => {
      if (
        !item ||
        (item.iconId !== undefined &&
          item.startAt !== undefined &&
          item.timeZone !== undefined &&
          item.trialPrice !== undefined)
      ) {
        return item;
      }
      const at = item.updatedAt ? new Date(item.updatedAt) : new Date();
      return normalizeSubscription(item, item, isFinite(at.getTime()) ? at : new Date());
    });
    if (write(migrated)) return migrated;
  }
  return list;
}

function getById(id) {
  return getAll().find((item) => item.id === id) || null;
}

function save(input, id) {
  const list = getAll().slice();
  const existing = id ? list.find((item) => item.id === id) || null : null;
  if (id && !existing) throw new Error('订阅已不存在，请返回刷新');
  const normalized = normalizeSubscription(input, existing, new Date());
  if (existing) {
    const index = list.findIndex((item) => item.id === existing.id);
    list[index] = normalized;
  } else {
    list.push(normalized);
  }
  if (!write(list)) {
    throw new Error('本地存储写入失败，请检查微信存储空间');
  }
  return normalized;
}

function remove(id) {
  const current = getAll();
  const list = current.filter((item) => item.id !== id);
  if (list.length === current.length) throw new Error('订阅已不存在，请返回刷新');
  if (!write(list)) throw new Error('本地存储写入失败，请检查微信存储空间');
  return list;
}

/** 用导入的数据整体覆盖本地数据；返回 { ok, count } 或 { ok:false, errors } */
function replaceAll(items) {
  if (!Array.isArray(items)) {
    return {
      ok: false,
      errors: [{ index: 0, errors: { data: '导入内容不是数组' } }],
    };
  }
  const normalized = [];
  const errors = [];
  const seenIds = new Set();
  items.forEach((item, index) => {
    const validation = validateSubscription(item);
    if (!validation.ok) {
      errors.push({ index, errors: validation.errors });
      return;
    }
    const hasUniqueId =
      typeof item.id === 'string' &&
      item.id.trim() !== '' &&
      !seenIds.has(item.id);
    const source = hasUniqueId ? item : Object.assign({}, item, { id: undefined });
    const previous = hasUniqueId
      ? { id: item.id, createdAt: item.createdAt }
      : { createdAt: item.createdAt };
    normalized.push(
      normalizeSubscription({ ...source, customIconPath: '' }, previous, new Date())
    );
    seenIds.add(normalized[normalized.length - 1].id);
  });
  if (errors.length) return { ok: false, errors };
  if (!replaceStoredList(normalized)) {
    return { ok: false, storageError: '本地存储写入失败，请检查微信存储空间' };
  }
  return { ok: true, count: normalized.length };
}

function replaceStoredList(list) {
  if (!write(list)) return false;
  try {
    wx.setStorageSync(SEEDED_KEY, 1);
  } catch (error) {
    // 启动时优先使用已写入的列表（包括空数组）。
  }
  return true;
}

function resetToSeed() {
  return replaceStoredList(createSeedSubscriptions());
}

function clearAll() {
  return replaceStoredList([]);
}

module.exports = {
  STORAGE_KEY,
  ensureSeeded,
  getAll,
  getById,
  save,
  remove,
  replaceAll,
  resetToSeed,
  clearAll,
};
