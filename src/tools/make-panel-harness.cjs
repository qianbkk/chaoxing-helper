#!/usr/bin/env node
// =============================================================================
// make-panel-harness.cjs —— 从发布件里抽出「面板 + 设置中心」渲染成一个静态页
//
//   用途：给人看（截图）、给眼睛验（版面是否成立），**不联网、不碰超星**。
//   它把发布件里的三样东西原样抽出来放进一个本地静态页：
//     ① <style id="unrivalPanelStyle"> 里的样式
//     ② 章节列表页的面板 HTML（模板串里的那段）
//     ③ 统一配置存储 + 设置中心两个模块的源码
//   再配一套「内存版 GM 存储」把脚本喂起来，调用 settingsCenter.init()，
//   于是设置中心里的每一行都会按 schema 填好 —— 看到的就是真版面。
//
//   用法：node src/tools/make-panel-harness.cjs [--out build/panel-harness.html]
// =============================================================================
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..', '..');
const distFile = path.join(root, 'dist', 'chaoxing-helper.user.js');

function arg(name, def) {
    const i = process.argv.indexOf('--' + name);
    return (i >= 0 && process.argv[i + 1]) ? process.argv[i + 1] : def;
}

if (!fs.existsSync(distFile)) {
    console.error('找不到发布件: ' + distFile + '\n请先运行 pwsh -File src/build.ps1');
    process.exit(1);
}
const src = fs.readFileSync(distFile, 'utf8');

/* 版本号：从发布件的 @version 里取（免得每发一版都要手改这里） */
const verM = /@version\s+(\S+)/.exec(src);
if (!verM) { console.error('发布件里读不到 @version'); process.exit(1); }
const ver = verM[1];

// ① 样式
const styleM = src.match(/<style id="unrivalPanelStyle">([\s\S]*?)<\/style>/);
if (!styleM) { console.error('抽不出样式块'); process.exit(1); }
const style = styleM[1];

// ② 面板 HTML（v1.13.1 起是顶层变量 UNRIVAL_PANEL_HTML；更早的版本是内联模板串）
const panelM = src.match(/var UNRIVAL_PANEL_HTML = `([\s\S]*?)`;/)
    || src.match(/_d\.getElementsByTagName\("html"\)\[0\]\.innerHTML = `([\s\S]*?)`;/);
if (!panelM) { console.error('抽不出面板 HTML'); process.exit(1); }
let panel = panelM[1];
// 面板片段末尾带着 </body></html>（它本来就是整页），这里去掉，外壳由本文件给
panel = panel.replace(/\s*<\/body>\s*<\/html>\s*$/, '');

// ③ 两个模块的源码（模块版本号会随版本走，按标记正则取，免得每发一版都要改这里）
//   v1.15.0：正则原来写死 `v1\.13\.\d+` ⇒ v1.14.0 起模块标记换了版本号就**抽不出来**
//   （预览页直接报错退出）。现在改成**版本号通配**（v<任意版本> + 模块名）。
function sliceModule(prefix) {
    const s = new RegExp('/\\/=+ v[\\d.]+ ' + prefix + ' ?开始 =+').exec(src);
    const e = new RegExp('/\\/=+ v[\\d.]+ ' + prefix + ' ?结束 =+').exec(src);
    if (!s || !e) { console.error('抽不出模块: ' + prefix); process.exit(1); }
    return src.slice(s.index, e.index + e[0].length);
}
const cfgCode = sliceModule('统一配置存储');
const setCode = sliceModule('设置中心');

const outFile = path.resolve(root, arg('out', 'build/panel-harness.html'));
fs.mkdirSync(path.dirname(outFile), { recursive: true });

// 内存版 GM 存储：预置一份「用了一段时间之后」的典型配置
const seed = {
    unrivalrate: '1.5',
    unrivalreview: '0',
    unrivalAutoRun: '0',
    unrivaldowork: '1',
    unrivalautosubmit: '1',
    unrivalautosave: '0',
    unrivalWorkAuto: '1',
    unrivalWorkSubmit: '1',
    tikutoken: '',
    unrivalaccuracy: 80,
    unrivalJumpTypeReal: '1',
    unrivaljumpType: '1',
    unrivalAiBaseUrl: 'https://api.deepseek.com/v1',
    unrivalAiModel: 'deepseek-chat',
    unrivalAiKey: 'sk-harness-demo-not-a-real-key',
    unrivalAiProviders: JSON.stringify([
        { id: 'p1', name: 'DeepSeek', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat', key: 'sk-harness-demo-not-a-real-key' }
    ]),
    unrivalAiProviderActive: 'p1',
    unrivalAiFallback: 'keep',
    unrivalLiveAssist: '0',
    unrivalLiveRatio: '0.9',
    unrivalLiveMode: 'play',
    unrivalReadAssist: '0',
    unrivalReadSpeed: '10',
    unrivalExPaste: '0',
    unrivalExExam: '0',
    unrivalExExamProbe: '0',
    unrivalExExamForce: '0',
    unrivalDbgEnabled: '0',
    unrivalDbgSink: 'http://127.0.0.1:8124'
};

const html = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=0" name="viewport">
<title>超星学习通小助手 v${ver} —— 面板 / 设置中心（本地静态预览）</title>
<style id="unrivalPanelStyle">${style}</style>
<link href="https://z.chaoxing.com/yanshi/css/bootstrap.min.css" rel="stylesheet">
<style>
    /* 本地预览页的额外样式（不属于发布件） */
    body { background:#eef1f5; }
</style>
</head>
<body>
<div class="row" style="margin: 10px;">
${panel}
</div>
<script>
/* ===== 内存版 GM 存储（只在本页内存里，不落盘、不联网） ===== */
var __store = ${JSON.stringify(seed, null, 4)};
var GM_getValue = function (k, d) { return (k in __store) ? __store[k] : d; };
var GM_setValue = function (k, v) { __store[k] = v; };
/* 运行时状态：AI 供应商（设置中心的「当前配置」摘要要读它） */
var aiState = {
    enable: true,
    baseUrl: GM_getValue('unrivalAiBaseUrl', ''),
    model: GM_getValue('unrivalAiModel', ''),
    key: GM_getValue('unrivalAiKey', ''),
    providerId: 'p1',
    providerName: 'DeepSeek'
};
/* ===== 发布件里的两个模块（原样） ===== */
${cfgCode}
${setCode}
/* ===== 启动设置中心（等价于脚本里 htmlHook 末尾的那句） ===== */
settingsCenter.init();
/* ===== 模拟脚本里 htmlHook 的回填（AI 供应商那几个字段由运行时状态回填，不走 schema） ===== */
(function () {
    var ver = document.getElementById('unrivalVer');
    if (ver) ver.innerHTML = 'v${ver}';
    var provs = [];
    try { provs = JSON.parse(GM_getValue('unrivalAiProviders', '[]')) || []; } catch (e) { }
    var sel = document.getElementById('unrivalAiProviderSel');
    if (sel) {
        for (var i = 0; i < provs.length; i++) {
            var o = document.createElement('option');
            o.value = provs[i].id; o.textContent = provs[i].name;
            sel.appendChild(o);
        }
        if (provs.length) sel.value = provs[0].id;
    }
    var cur = provs.length ? provs[0] : null;
    var setv = function (id, v) { var e = document.getElementById(id); if (e) e.value = v; };
    setv('unrivalAiProviderName', cur ? cur.name : '');
    setv('unrivalAiBaseUrl', aiState.baseUrl);
    setv('unrivalAiModel', aiState.model);
    setv('unrivalAiKey', aiState.key);
    var st = document.getElementById('aiStatusText');
    if (st) {
        st.innerHTML = '当前供应商「' + aiState.providerName + '」：已配置：' + aiState.model + ' @ ' + aiState.baseUrl;
        st.className = 'unrival-status ok';
    }
})();
</script>
</body>
</html>
`;

fs.writeFileSync(outFile, html, 'utf8');
console.log('已生成预览页: ' + outFile + '（' + Buffer.byteLength(html, 'utf8') + ' 字节）');
console.log('  · 面板 HTML ' + Buffer.byteLength(panel, 'utf8') + ' 字节');
console.log('  · 样式 ' + Buffer.byteLength(style, 'utf8') + ' 字节');
console.log('  · 两个模块 ' + Buffer.byteLength(cfgCode + setCode, 'utf8') + ' 字节');
