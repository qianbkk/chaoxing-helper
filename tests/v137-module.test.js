// =============================================================================
// v137-module.test.js —— v1.13.7「更新通道定型：cdn.jsdelivr.net + @latest」断言
//   ① 版本与构建输入
//   ② 元数据：节点/ref 换对、重灾节点彻底清除、@icon 用 @main
//   ③ 兼容：@storageName / @namespace / @name / @match / 溯源三件套一个没动
//   ④ 零运行时改动：去掉元数据块后，v1.13.7 产物与 v1.13.6 逐字相同
//   ⑤ 调试变体：更新地址仍然指向本机接收端
// 运行：node tests/v137-module.test.js
// =============================================================================
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const file = path.join(root, 'dist', 'chaoxing-helper.user.js');

let pass = 0, fail = 0;
function t(name, actual, expect) {
    const a = JSON.stringify(actual), b = JSON.stringify(expect);
    if (a === b) { pass++; console.log('  [PASS] ' + name); }
    else { fail++; console.log('  [FAIL] ' + name + '\n         期望 ' + b + '\n         实际 ' + a); }
}
function section(title) { console.log('\n=== ' + title + ' ==='); }

if (!fs.existsSync(file)) {
    console.error('找不到发布件: ' + file + '\n请先运行 pwsh -File src/build.ps1');
    process.exit(1);
}
const src = fs.readFileSync(file, 'utf8');
const metaOf = s => (s.match(/==UserScript==[\s\S]*?==\/UserScript==/) || [''])[0];
const meta = metaOf(src);
const metaVal = key => {
    const m = meta.match(new RegExp('^//\\s*@' + key + '\\s+(.+)$', 'm'));
    return m ? m[1].trim() : null;
};

// =============================================================================
section('1) 版本与构建输入');
const verStr = (src.match(/@version\s+(\d+)\.(\d+)\.(\d+)/) || []).slice(1).join('.');
t('@version 不低于 1.13.7',
    verStr.localeCompare('1.13.7', undefined, { numeric: true }) >= 0, true);
// v1.13.8 起：不再写死「精确等于 1.13.7-AI」（版本会往前走），
//   改成「不低于 1.13.7」+「当前版本号是这个」。
t('@version 不低于 1.13.7-AI',
    verStr.localeCompare('1.13.7', undefined, { numeric: true }) >= 0, true);
t('@version 当前值', metaVal('version'), '1.14.0-AI');
t('补丁脚本存在：src/patches/patch-v1.13.7.ps1',
    fs.existsSync(path.join(root, 'src', 'patches', 'patch-v1.13.7.ps1')), true);
t('上一版的补丁脚本仍在（审计痕迹）：src/patches/patch-v1.13.6.ps1',
    fs.existsSync(path.join(root, 'src', 'patches', 'patch-v1.13.6.ps1')), true);
t('构建脚本已接入 v1.13.7',
    fs.readFileSync(path.join(root, 'src', 'build.ps1'), 'utf8').includes('patch-v1.13.7.ps1'), true);

// =============================================================================
section('2) 更新通道定型：cdn + @latest');
const CDN_URL = 'https://cdn.jsdelivr.net/gh/qianbkk/chaoxing-helper@latest/dist/chaoxing-helper.user.js';
t('@updateURL 指向 cdn @latest 的完整脚本', metaVal('updateURL'), CDN_URL);
t('@downloadURL 与 @updateURL 完全相同（单地址设计）', metaVal('downloadURL'), metaVal('updateURL'));
t('@icon 用 cdn 节点的 @main（静态文件；@latest 可能解析到没有图标的旧 tag）',
    metaVal('icon'), 'https://cdn.jsdelivr.net/gh/qianbkk/chaoxing-helper@main/src/assets/icon.png');
// 重灾节点：实测 @latest 分别停在 1.13.2 / 1.11.7 / 1.13.4
t('元数据块里没有 gcore（@latest 实测停在 1.13.2）', meta.includes('gcore.jsdelivr.net'), false);
t('元数据块里没有 jsd.onmicrosoft.cn（@latest 是毒化缓存，停在 1.11.7）', meta.includes('jsd.onmicrosoft.cn'), false);
t('元数据块里没有 fastly（@latest 实测停在 1.13.4）', meta.includes('fastly.jsdelivr.net'), false);
t('元数据块里没有 testingcf（@latest 实测停在 1.13.4）', meta.includes('testingcf.jsdelivr.net'), false);
// @main 不做更新通道（分支→commit 映射同样滞后）
t('@updateURL 没有指向 @main', String(metaVal('updateURL')).includes('@main'), false);
t('@downloadURL 没有指向 @main', String(metaVal('downloadURL')).includes('@main'), false);
t('@updateURL 没有钉死版本号或 SHA',
    /@updateURL[^\r\n]*@(v?\d+\.\d+(\.\d+)?|[0-9a-f]{7,40})\//.test(meta), false);
t('@updateURL 不依赖 GitHub（国内直连实测超时）',
    /github\.com|githubusercontent\.com/.test(String(metaVal('updateURL'))), false);
t('正式版的元数据里没有本机地址', meta.includes('127.0.0.1'), false);

// =============================================================================
section('3) 兼容与溯源（这一版只动三个 URL）');
t('@storageName 仍是 unrivalxxt（改了老用户配置全丢）', metaVal('storageName'), 'unrivalxxt');
t('@namespace 仍是仓库 URL', metaVal('namespace'), 'https://github.com/qianbkk/chaoxing-helper');
t('@name 没变', metaVal('name'), '超星学习通小助手（AI 版）');
t('@author 没变', metaVal('author'), 'qianbkk');
t('@license 没变', metaVal('license'), 'GPL-3.0-or-later');
t('@match 条数仍是 5 条', (meta.match(/^\/\/\s*@match\s+/gm) || []).length, 5);
t('@match 仍含 chaoxing.com', meta.includes('// @match        *://*.chaoxing.com/*'), true);
t('@match 仍含 *.edu.cn', meta.includes('// @match        *://*.edu.cn/*'), true);
t('溯源 @original-script 在', !!metaVal('original-script'), true);
t('溯源 @original-author 在', !!metaVal('original-author'), true);
t('溯源 @original-license 在', !!metaVal('original-license'), true);

// =============================================================================
section('4) 零运行时改动（v1.13.7 只动元数据）');
const cur = path.join(root, 'build', 'chaoxing-helper.v1.13.7.js');
const prev = path.join(root, 'build', 'chaoxing-helper.v1.13.6.js');
if (fs.existsSync(cur) && fs.existsSync(prev)) {
    const a = fs.readFileSync(cur, 'utf8');
    const b = fs.readFileSync(prev, 'utf8');
    t('v1.13.7 去掉元数据块后与 v1.13.6 产物逐字相同',
        a.replace(metaOf(a), ''), b.replace(metaOf(b), ''));
    t('两个版本的元数据块确实不同（否则这条断言没有意义）', metaOf(a) === metaOf(b), false);
} else {
    console.log('  [SKIP] 没有 build/chaoxing-helper.v1.13.{6,7}.js（先跑 src/build.ps1 生成）');
}

// =============================================================================
section('5) 调试变体（本机自用链路不能被这一版动到）');
const dbgFile = path.join(root, 'build', 'chaoxing-helper.debug.user.js');
if (fs.existsSync(dbgFile)) {
    const dbg = fs.readFileSync(dbgFile, 'utf8');
    t('调试变体存在', true, true);
    t('调试变体 @updateURL 仍指向本机接收端',
        dbg.includes('// @updateURL    http://127.0.0.1:8124/latest.meta.js'), true);
    t('调试变体 @downloadURL 仍指向本机接收端',
        dbg.includes('// @downloadURL  http://127.0.0.1:8124/latest.user.js'), true);
    t('调试变体版本号与正式版一致', (dbg.match(/@version\s+(\S+)/) || [])[1], metaVal('version'));
    t('调试变体除更新地址外与正式版一致',
        dbg.split('\n').filter(l => !/@(updateURL|downloadURL)/.test(l)).join('\n'),
        src.split('\n').filter(l => !/@(updateURL|downloadURL)/.test(l)).join('\n'));
} else {
    console.log('  [SKIP] 没有 build/chaoxing-helper.debug.user.js（先跑 src/build.ps1 生成）');
}

console.log('\n----------------------------------------');
console.log('结果: 通过 ' + pass + ' 项，失败 ' + fail + ' 项');
console.log('----------------------------------------');
process.exit(fail > 0 ? 1 : 0);
