#!/usr/bin/env node
// =============================================================================
// shoot-baseline-panel.cjs —— 给「改动前」的旧面板截图 + 统计（做前后对照用）
//
//   用途：**对照实证**。界面改造之后，光看新截图说不清「到底改好了多少」，
//   所以把**改动前的发布件**也用同一套量法渲染一遍，两组数字直接可比。
//
//   它与 shoot-panel.cjs 的量法完全一致（同样的选择器、同样的浏览器、同样的统计口径），
//   唯一的区别是：面板 HTML 从**历史发布件**里抽（而不是当前的 dist/），
//   并且**不注入** v1.13.0 的两个新模块（旧版本里没有它们）。
//
//   默认对照对象：build/chaoxing-helper.v1.12.9.js（v1.12.9 官方发布件，gitignore 里的构建产物）。
//   想换别的历史版本：--dist build/chaoxing-helper.v1.12.8.js --name 00-改动前-v1.12.8
//
//   用法：node src/tools/shoot-baseline-panel.cjs [--dist <发布件路径>] [--name <输出文件名>]
//   全程离线：不访问超星、不访问任何外部地址。
// =============================================================================
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..', '..');

function arg(name, def) {
    const i = process.argv.indexOf('--' + name);
    return (i >= 0 && process.argv[i + 1]) ? process.argv[i + 1] : def;
}

/* 默认对照对象：v1.12.9 的官方发布件（改动前的最后一版） */
const DEFAULT_DIST = path.join(root, 'build', 'chaoxing-helper.v1.12.9.js');
const distFile = path.resolve(root, arg('dist', DEFAULT_DIST));
const outName = arg('name', '00-改动前-运行面板.png');
const outDir = path.resolve(root, arg('out', 'build/shots'));

if (!fs.existsSync(distFile)) {
    console.error('找不到对照用的发布件: ' + distFile);
    console.error('可用的历史版本：' + fs.readdirSync(path.join(root, 'build'))
        .filter(f => /^chaoxing-helper(\.debug)?\.v\d/.test(f)).join('  '));
    process.exit(1);
}
const src = fs.readFileSync(distFile, 'utf8');

/* ① 样式块 */
const styleM = src.match(/<style id="unrivalPanelStyle">([\s\S]*?)<\/style>/);
if (!styleM) { console.error('抽不出样式块（这个文件可能不是发布件）'); process.exit(1); }
const style = styleM[1];

/* ② 面板 HTML（v1.13.1 起是顶层变量 UNRIVAL_PANEL_HTML；更早的版本是内联模板串） */
const panelM = src.match(/var UNRIVAL_PANEL_HTML = `([\s\S]*?)`;/)
    || src.match(/_d\.getElementsByTagName\("html"\)\[0\]\.innerHTML = `([\s\S]*?)`;/);
if (!panelM) { console.error('抽不出面板 HTML'); process.exit(1); }
let panel = panelM[1].replace(/\s*<\/body>\s*<\/html>\s*$/, '');

const html = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=0" name="viewport">
<title>超星学习通小助手 —— 改动前面板（本地静态预览）</title>
<style id="unrivalPanelStyle">${style}</style>
<link href="https://z.chaoxing.com/yanshi/css/bootstrap.min.css" rel="stylesheet">
<style>body { background:#eef1f5; }</style>
</head>
<body>
<div class="row" style="margin: 10px;">
${panel}
</div>
</body>
</html>
`;

const harness = path.join(root, 'build', '_baseline-harness.html');
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(harness, html, 'utf8');

/* playwright 可能只装在全局 —— 挨个试 */
function loadPlaywright() {
    const globalRoot = path.join(process.env.APPDATA || process.env.HOME || '', 'npm', 'node_modules');
    const candidates = [
        'playwright', 'playwright-core',
        path.join(globalRoot, 'playwright'),
        path.join(globalRoot, 'playwright-core')
    ];
    for (const c of candidates) {
        try { return require(c); } catch (e) { /* 换下一个 */ }
    }
    console.error('找不到 playwright —— 截图工具不可用（不影响脚本本身的功能与测试）');
    process.exit(2);
}
const pw = loadPlaywright();

/* 浏览器：优先用系统自带的 Edge / Chrome（不用下 Chromium） */
const BROWSERS = [
    { channel: 'msedge' },
    { channel: 'chrome' },
    { executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe' },
    { executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe' }
];

(async () => {
    const fileUrl = 'file:///' + harness.replace(/\\/g, '/');
    let browser = null, used = null;
    for (const b of BROWSERS) {
        try { browser = await pw.chromium.launch(b); used = b; break; } catch (e) { /* 换下一个 */ }
    }
    if (!browser) { console.error('起不来浏览器（Edge/Chrome 都没找到）'); process.exit(3); }
    console.log('浏览器: ' + JSON.stringify(used));
    console.log('对照对象: ' + distFile);

    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(String(e)));
    page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
    await page.goto(fileUrl, { waitUntil: 'load' });
    await page.waitForTimeout(500);

    const file = path.join(outDir, outName);
    await page.screenshot({ path: file, fullPage: true });

    /* 量法与 shoot-panel.cjs 完全一致（只有可见性判定口径不同：这里没有设置中心） */
    const m = await page.evaluate(() => {
        const q = s => document.querySelectorAll(s).length;
        const visible = s => Array.from(document.querySelectorAll(s)).filter(e => e.offsetParent !== null);
        return {
            visiblePanels: visible('.panel-heading').map(h => h.textContent.trim()),
            runViewButtons: visible('button, a.btn').map(b => b.textContent.trim()).filter(t => t && t.length < 20),
            runViewSwitches: visible('.unrival-switch').length,
            docHeight: document.documentElement.scrollHeight
        };
    });
    await browser.close();

    const report = {
        source: distFile,
        name: outName,
        generatedAt: new Date().toISOString(),
        metrics: m,
        errors: errors
    };
    fs.writeFileSync(path.join(outDir, 'report-baseline.json'), JSON.stringify(report, null, 2), 'utf8');

    console.log('\n改动前实测：');
    console.log('  可见一级面板 ' + m.visiblePanels.length + ' 个：' + m.visiblePanels.join(' / '));
    console.log('  运行视图可见按钮 ' + m.runViewButtons.length + ' 个：' + m.runViewButtons.join(' | '));
    console.log('  开关 ' + m.runViewSwitches + ' 个');
    console.log('  页面高 ' + m.docHeight + 'px');
    console.log('  JS 报错 ' + errors.length + ' 条');
    console.log('  截图 ' + file);
})();
