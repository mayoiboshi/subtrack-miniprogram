const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');

function read(relativePath) {
  return fs.readFileSync(path.join(ROOT, relativePath), 'utf8');
}

function parseWxmlTags(source) {
  const stack = [];
  let i = 0;
  while (i < source.length) {
    if (source.startsWith('<!--', i)) {
      const end = source.indexOf('-->', i + 4);
      assert.notEqual(end, -1, '未闭合的 WXML 注释');
      i = end + 3;
      continue;
    }
    if (source[i] !== '<') {
      i += 1;
      continue;
    }
    let j = i + 1;
    let closing = false;
    if (source[j] === '/') {
      closing = true;
      j += 1;
    }
    const nameMatch = /^[a-zA-Z][\w-]*/.exec(source.slice(j));
    assert.ok(nameMatch, '无法解析的标签 @' + i);
    const name = nameMatch[0];
    j += name.length;
    let quote = '';
    let selfClosing = false;
    while (j < source.length) {
      const ch = source[j];
      if (quote) {
        if (ch === quote) quote = '';
      } else if (ch === '"' || ch === "'") {
        quote = ch;
      } else if (ch === '>') {
        let k = j - 1;
        while (k > i && /\s/.test(source[k])) k -= 1;
        selfClosing = source[k] === '/';
        break;
      }
      j += 1;
    }
    assert.ok(j < source.length, '未闭合的标签 <' + name + '>');
    if (closing) {
      const open = stack.pop();
      assert.equal(open, name, '标签未正确配对：期望 </' + open + '>，实际 </' + name + '>');
    } else if (!selfClosing) {
      stack.push(name);
    }
    i = j + 1;
  }
  assert.deepEqual(stack, [], '存在未闭合的 WXML 标签：' + stack.join(', '));
  return true;
}

test('app.json 声明的页面与 tabBar 文件齐全', () => {
  const app = JSON.parse(read('app.json'));
  assert.ok(Array.isArray(app.pages));
  assert.ok(app.pages.length >= 4);
  assert.equal(app.pages[0], 'pages/index/index');
  app.pages.forEach((pagePath) => {
    ['.js', '.json', '.wxml', '.wxss'].forEach((ext) => {
      assert.ok(fs.existsSync(path.join(ROOT, pagePath + ext)), pagePath + ext + ' 缺失');
    });
    JSON.parse(read(pagePath + '.json'));
  });
  assert.equal(app.tabBar.list.length, 4);
  assert.deepEqual(
    app.tabBar.list.map((item) => item.text),
    ['订阅', '日历', '统计', '我的']
  );
  assert.equal(app.tabBar.list[1].pagePath, 'pages/calendar/calendar');
  app.tabBar.list.forEach((item) => {
    assert.ok(app.pages.includes(item.pagePath), item.pagePath + ' 不在 pages 中');
    [item.iconPath, item.selectedIconPath].forEach((iconPath) => {
      const file = path.join(ROOT, iconPath);
      assert.ok(fs.existsSync(file), iconPath + ' 缺失');
      const buffer = fs.readFileSync(file);
      assert.equal(buffer.toString('hex', 0, 8), '89504e470d0a1a0a');
      assert.equal(buffer.readUInt32BE(16), 81);
      assert.equal(buffer.readUInt32BE(20), 81);
      assert.ok(buffer.length <= 40 * 1024);
    });
  });
  const project = JSON.parse(read('project.config.json'));
  assert.equal(project.compileType, 'miniprogram');
  assert.match(project.appid, /^(touristappid|wx[0-9a-f]{16})$/);
  assert.equal(project.libVersion, '3.3.5');
  assert.ok(project.packOptions.ignore.some((entry) => entry.value === 'BRAND_SOURCES.md'));
  assert.ok(fs.existsSync(path.join(ROOT, 'scripts/fetch_brand_icons.py')));
  assert.ok(!fs.existsSync(path.join(ROOT, 'scripts/make_brand_icons.py')));
  const sources = read('BRAND_SOURCES.md');
  assert.equal((sources.match(/^\| `[^`]+\.png` \|/gm) || []).length, 41);
  assert.match(sources, /合计：41 张，90975 字节/);
  JSON.parse(read('sitemap.json'));
});

test('所有 WXML 标签成对、WXSS 花括号平衡', () => {
  const app = JSON.parse(read('app.json'));
  app.pages.forEach((pagePath) => {
    const wxml = read(pagePath + '.wxml');
    assert.ok(wxml.trim().length > 0);
    parseWxmlTags(wxml);
    const wxss = read(pagePath + '.wxss');
    let depth = 0;
    let quote = '';
    for (let i = 0; i < wxss.length; i += 1) {
      const ch = wxss[i];
      if (quote) {
        if (ch === quote && wxss[i - 1] !== '\\') quote = '';
      } else if (ch === '"' || ch === "'") {
        quote = ch;
      } else if (ch === '{') {
        depth += 1;
      } else if (ch === '}') {
        depth -= 1;
        assert.ok(depth >= 0, pagePath + '.wxss 多余 }');
      }
    }
    assert.equal(depth, 0, pagePath + '.wxss 花括号不平衡');
  });
  parseWxmlTags(read('pages/edit/edit.wxml'));
});

test('页面模板中绑定的事件处理函数都已定义', () => {
  const app = JSON.parse(read('app.json'));
  global.wx = {};
  global.Page = (config) => {
    global.__lastPageConfig = config;
  };
  app.pages.forEach((pagePath) => {
    const wxml = read(pagePath + '.wxml');
    const handlers = new Set();
    const eventPattern = /\b(?:bind|catch|capture-bind|capture-catch)[a-z]+="([^"]+)"/g;
    let match = eventPattern.exec(wxml);
    while (match) {
      if (!match[1].includes('{{')) handlers.add(match[1]);
      match = eventPattern.exec(wxml);
    }
    global.__lastPageConfig = null;
    const resolved = require.resolve(path.join(ROOT, pagePath + '.js'));
    delete require.cache[resolved];
    require(resolved);
    const config = global.__lastPageConfig;
    assert.ok(config, pagePath + '.js 没有调用 Page()');
    handlers.forEach((name) => {
      assert.equal(typeof config[name], 'function', pagePath + ' 缺少事件处理函数 ' + name);
    });
  });
});

test('所有项目 JS 文件通过 node --check 语法检查', () => {
  const files = [];
  function walk(dir) {
    fs.readdirSync(dir, { withFileTypes: true }).forEach((entry) => {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith('.js')) files.push(full);
    });
  }
  walk(ROOT);
  assert.ok(files.length >= 10);
  files.forEach((file) => {
    execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' });
  });
});

test('深色模式：主题变量两套齐全，页面颜色统一走 CSS 变量', () => {
  const app = JSON.parse(read('app.json'));
  assert.equal(app.darkmode, true);
  assert.equal(app.themeLocation, 'theme.json');
  const theme = JSON.parse(read('theme.json'));
  assert.deepEqual(Object.keys(theme).sort(), ['dark', 'light']);
  assert.deepEqual(Object.keys(theme.light).sort(), Object.keys(theme.dark).sort());
  ['navBgColor', 'bgColor', 'tabColor', 'tabSelectedColor', 'tabBgColor'].forEach((key) => {
    assert.match(theme.light[key], /^#[0-9A-Fa-f]{6}$/);
    assert.match(theme.dark[key], /^#[0-9A-Fa-f]{6}$/);
    assert.notEqual(theme.light[key], theme.dark[key]);
  });
  const serialized = JSON.stringify({ window: app.window, tabBar: app.tabBar });
  const refs = Array.from(serialized.matchAll(/@([A-Za-z0-9_]+)/g), (match) => match[1]);
  assert.ok(refs.length >= 8);
  refs.forEach((name) => {
    assert.ok(name in theme.light, name + ' 缺少 light 值');
    assert.ok(name in theme.dark, name + ' 缺少 dark 值');
  });
  const appCss = read('app.wxss');
  assert.match(appCss, /--bg:\s*#/);
  assert.match(appCss, /@media\s*\(prefers-color-scheme:\s*dark\)/);
  const darkBlock = appCss.slice(appCss.indexOf('@media (prefers-color-scheme: dark)'));
  ['--bg', '--card', '--text-1', '--text-2', '--text-3', '--line', '--primary', '--primary-soft', '--footer-grad'].forEach((name) => {
    assert.ok(darkBlock.includes(name + ':'), '深色主题缺少 ' + name);
  });
  [
    'pages/index/index.wxss',
    'pages/calendar/calendar.wxss',
    'pages/edit/edit.wxss',
    'pages/stats/stats.wxss',
    'pages/settings/settings.wxss',
  ].forEach((file) => {
    const css = read(file);
    assert.match(css, /var\(--(?:bg|bg-soft|card|card-2|field-bg|text-1|line|primary)/, file + ' 未使用主题变量');
    const backgrounds = css.match(/background(?:-color)?\s*:[^;]+;/g) || [];
    assert.ok(!backgrounds.some((value) => /#(?:f[0-9a-f]{5}|e[0-9a-f]{5}|fff(?:fff)?)\b/i.test(value)), file + ' 仍残留硬编码浅色背景');
  });
});
