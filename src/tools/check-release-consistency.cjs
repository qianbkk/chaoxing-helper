#!/usr/bin/env node
// =============================================================================
// check-release-consistency.cjs —— 发版一致性自检（三件事，一件都不许错）
//
//   用法：node src/tools/check-release-consistency.cjs --tag v1.14.1
//
//   ① **产物版本 == 要发的 tag**：dist 的 @version（1.14.1-AI）与 tag（v1.14.1）
//      必须是同一版 —— 否则发出去的 tag 与发布件对不上。
//   ② **README「安装地址」== 要发的 tag**：README 头部那行安装地址钉在
//      `gcore` + 不可变 tag 上；若它还指着上一个版本，新用户照抄就会装到旧版。
//   ③ **tag 快照自洽**（最容易被忽略的一条）：已经打出去的 tag 指向哪个 commit，
//      那个 commit 里的 README「安装地址」也必须 == 这个 tag。
//      ⚠️ 背景：v1.14.1 第一次打 tag 时，tag 指向的 commit 里 README 还写着
//      `@v1.14.0` ⇒ 打开 tag 页面照抄安装地址 ⇒ 装到上一个版本。
//      根因是「先打 tag、后改 README」的顺序；本工具把它变成可自动查的闸门。
//
//   退出码：0 = 全过；1 = 有问题（逐条打印）。
// =============================================================================
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const root = path.join(__dirname, '..', '..');

function arg(name, def) {
    const i = process.argv.indexOf('--' + name);
    return (i >= 0 && process.argv[i + 1]) ? process.argv[i + 1] : def;
}

// ── 要发的 tag：命令行给，或取本地最新的 v* tag ────────────────────────────
let tag = arg('tag', '');
if (!tag) {
    let out = '';
    try {
        out = execSync('git tag -l "v*" --sort=-v:refname', { cwd: root, encoding: 'utf8' });
    } catch (e) {
        console.error('读不到本地 tag（不在 git 仓库里？）');
        process.exit(1);
    }
    const tags = out.split(/\r?\n/).filter(Boolean);
    if (!tags.length) { console.error('本地没有任何 v* tag'); process.exit(1); }
    tag = tags[0];
}
const tagNoV = tag.replace(/^v/, '');

// ── ① 产物版本 ─────────────────────────────────────────────────────────────
const scriptFile = path.join(root, 'dist', 'chaoxing-helper.user.js');
if (!fs.existsSync(scriptFile)) {
    console.error('找不到发布件: ' + scriptFile + '\n请先运行 pwsh -File src\\build.ps1');
    process.exit(1);
}
const src = fs.readFileSync(scriptFile, 'utf8');
const verM = /@version\s+(\S+)/.exec(src);
const ver = verM ? verM[1] : '';

// ── ② README 安装地址 ──────────────────────────────────────────────────────
const readmeFile = path.join(root, 'README.md');
const readme = fs.existsSync(readmeFile) ? fs.readFileSync(readmeFile, 'utf8') : '';

// README 里所有 gcore + 不可变 tag 的安装地址（正常只应有一处：头部表格那行）
function installTags(text) {
    const out = [];
    const re = /gcore\.jsdelivr\.net\/gh\/qianbkk\/chaoxing-helper@(v[\w.]+)/g;
    let m;
    while ((m = re.exec(text)) !== null) {
        if (out.indexOf(m[1]) < 0) out.push(m[1]);
    }
    return out;
}

// ── ③ tag 快照里的 README（tag 指向的 commit）──────────────────────────────
let snapshotTags = [];
let snapshotErr = null;
try {
    const blob = execSync('git show ' + tag + ':README.md', { cwd: root, encoding: 'utf8' });
    snapshotTags = installTags(blob);
} catch (e) {
    snapshotErr = '读不到 ' + tag + ' 的 README（tag 不存在？）：' + (e.stderr ? e.stderr.toString().trim() : e.message);
}

let fails = 0;
function ok(name, cond, detail) {
    console.log((cond ? '  [PASS] ' : '  [FAIL] ') + name + (detail ? '  → ' + detail : ''));
    if (!cond) fails++;
}

console.log('\n=== 发版一致性自检（目标 tag: ' + tag + '）===\n');

console.log('① 产物版本 == 要发的 tag');
ok('dist 产物存在', true);
ok('@version 的主版本 == tag 的版本号（' + ver + ' vs ' + tagNoV + '）',
    ver.replace(/-AI$/, '') === tagNoV, ver);

console.log('\n② README「安装地址」== 要发的 tag');
const rdTags = installTags(readme);
ok('README 里有 gcore + 不可变 tag 的安装地址', rdTags.length > 0, rdTags.join(', '));
ok('README 安装地址钉在 ' + tag + '（不是别的版本）',
    rdTags.indexOf(tag) >= 0, rdTags.join(', '));

console.log('\n③ tag 快照自洽（tag 指向的 commit 里的 README）');
if (snapshotErr) {
    ok('能读到 ' + tag + ' 的 README', false, snapshotErr);
} else {
    ok('能读到 ' + tag + ' 的 README', true);
    ok('tag 快照里的安装地址钉在 ' + tag + '（打开 tag 页面照抄不会装到旧版）',
        snapshotTags.indexOf(tag) >= 0, snapshotTags.join(', '));
}

console.log('\n' + (fails === 0
    ? '结果: 全过（可以打 tag / 发 Release）'
    : '结果: ' + fails + ' 项有问题 —— 先修再发'));
process.exit(fails === 0 ? 0 : 1);
