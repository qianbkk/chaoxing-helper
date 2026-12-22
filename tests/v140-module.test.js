// =============================================================================
// tests/v140-module.test.js —— v1.14.0 专项断言
//
// 【这一版测什么】
//   ① 版本与构建输入；
//   ② **考情速览层**（examinfo）：页面藏着的考试规矩 → 人话短句；
//   ③ **答题来源策略层**（sources）：顺序 + 失败熔断（纯逻辑，可注入存储）；
//   ④ 考场面板瘦身：速览区 / 原始探针折叠 / 日志只留 3 条；
//   ⑤ 考试业务层：来源顺序、熔断、节奏（随机抖动 + 每题间隔）真的接上了；
//   ⑥ 设置中心：不再改地址栏、不再因宿主页改 hash 就关闭、锁背景、滚动守卫。
// =============================================================================
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { versionOf, cmpVersion, sliceModule } = require('./helpers/panel.js');

const root = path.join(__dirname, '..');
const file = path.join(root, 'dist', 'chaoxing-helper.user.js');
if (!fs.existsSync(file)) {
    console.error('找不到发布件: ' + file + '\n请先运行 pwsh -File src/build.ps1');
    process.exit(1);
}
const src = fs.readFileSync(file, 'utf8');

let pass = 0, fail = 0;
function t(name, actual, expected) {
    const ok = (Array.isArray(expected))
        ? (JSON.stringify(actual) === JSON.stringify(expected))
        : (actual === expected);
    if (ok) { pass++; console.log('  [PASS] ' + name); }
    else { fail++; console.log('  [FAIL] ' + name + '\n         期望 ' + JSON.stringify(expected) + '\n         实际 ' + JSON.stringify(actual)); }
}
function section(s) { console.log('\n=== ' + s + ' ==='); }
function stripComments(text) {
    return text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
}

// =============================================================================
section('1) 版本与构建输入');
t('@version 不低于 1.14.0', cmpVersion(versionOf(src), [1, 14, 0]) >= 0, true);
t('@version 当前值', /@version\s+(\S+)/.exec(src)[1], '1.14.1-AI');
['src/modules/examinfo.v1.14.0.js', 'src/modules/sources.v1.14.0.js',
    'src/modules/examsettings.v1.14.0.js', 'src/modules/exampanel.v1.14.0.js',
    'src/modules/exam.v1.14.0.js', 'src/modules/settings.v1.14.0.js',
    'src/modules/panel.v1.14.0.html', 'src/patches/patch-v1.14.0.ps1'].forEach(f =>
    t('构建输入存在：' + f, fs.existsSync(path.join(root, f.replace(/\//g, path.sep))), true));

const infoCode = sliceModule(src, '考试速览');
const srcCode = sliceModule(src, '答题来源策略');
const setLayerCode = sliceModule(src, '考场临时设置');
const panelCode = sliceModule(src, '考场面板');
const examCode = sliceModule(src, '考试端');
const settingsCode = sliceModule(src, '设置中心');
const infoNoComment = stripComments(infoCode);
const examNoComment = stripComments(examCode);
const settingsNoComment = stripComments(settingsCode);

// =============================================================================
section('2) 考情速览层：页面藏着的规矩 → 人话短句');
t('速览层挂到 window.unrivalExamInfo', infoCode.includes('window.unrivalExamInfo = api'), true);
t('有 readFields（读隐藏字段）', infoCode.includes('function readFields('), true);
t('有 brief（翻译成人话）', infoCode.includes('function brief('), true);
['needFaceRecognition', 'snapshotMonitor', 'submitLimitTime', 'captchaCheck',
    'forbidMultiterminal', 'needCode', 'expiredAutoSubmit', 'reset'].forEach(f =>
    t('速览层认得字段：' + f, infoCode.includes(f), true));
t('速览层不猜：字段不在就不下结论', infoCode.includes('if (faceSeen)'), true);
t('速览层输出的是短句（text 字段）', /text:/.test(infoCode), true);

// =============================================================================
section('3) 答题来源策略层：顺序 + 熔断（纯逻辑）');
t('策略层挂到 window.unrivalSources', srcCode.includes('window.unrivalSources = api'), true);
t('有 plan（算顺序）', srcCode.includes('function plan('), true);
t('有 isTripped（该不该跳过）', srcCode.includes('function isTripped('), true);
t('有 recordFail（失败记账 + 熔断）', srcCode.includes('function recordFail('), true);
t('有 recordOk（成功清零）', srcCode.includes('function recordOk('), true);
t('有 scope（换场考试重置计数）', srcCode.includes('scope: function'), true);
t('熔断状态存在 sessionStorage（本次考试）', srcCode.includes('sessionStorage'), true);

// —— 纯逻辑单测：把模块塞进沙箱，用假存储喂它 ——
const srcModule = fs.readFileSync(path.join(root, 'src', 'modules', 'sources.v1.14.0.js'), 'utf8');
const fakeStore = (function () {
    const m = {};
    return {
        get: (k) => (m[k] === undefined ? null : m[k]),
        set: (k, v) => { m[k] = String(v); },
        _raw: m
    };
})();
const sandbox = { module: { exports: {} }, console };
sandbox.window = sandbox;
vm.createContext(sandbox);
vm.runInContext(srcModule, sandbox);
const SRC = sandbox.module.exports;
t('模块能加载', !!SRC && typeof SRC.plan === 'function', true);

t('默认顺序 = 题库优先', SRC.plan('bank').map(x => x.src), ['bank', 'ai']);
t('切过来 = AI 优先', SRC.plan('ai').map(x => x.src), ['ai', 'bank']);
t('非法值回落成题库优先', SRC.plan('乱写').map(x => x.src), ['bank', 'ai']);

// 熔断：连着失败 3 次 ⇒ 跳过
SRC.scope('exam-1');
t('一开始没被熔断', SRC.isTripped('ai'), false);
SRC.recordFail('ai', 3, 0);
t('失败 1 次还没到阈值', SRC.isTripped('ai'), false);
SRC.recordFail('ai', 3, 0);
t('失败 2 次还没到阈值', SRC.isTripped('ai'), false);
SRC.recordFail('ai', 3, 0);
t('失败 3 次 ⇒ 熔断', SRC.isTripped('ai'), true);
SRC.recordOk('ai');
t('成功一次 ⇒ 清零并恢复', SRC.isTripped('ai'), false);
t('失败计数清零了', SRC.failCount('ai'), 0);

// 阈值 = 0 ⇒ 不熔断
SRC.recordFail('ai', 0, 0);
SRC.recordFail('ai', 0, 0);
SRC.recordFail('ai', 0, 0);
t('阈值 0 ⇒ 永不熔断', SRC.isTripped('ai'), false);

// 换场考试 ⇒ 计数不带走
SRC.recordFail('ai', 2, 0);
SRC.recordFail('ai', 2, 0);
t('同场失败到阈值 ⇒ 熔断', SRC.isTripped('ai'), true);
SRC.scope('exam-2');
t('换场考试 ⇒ 计数清零（不再熔断）', SRC.isTripped('ai'), false);

// 纯逻辑版：N 分钟熔断
const pure = SRC._pure;
let st = pure.emptyState();
pure.recordFail(st, 'ai', 2, 30, 1000000);
t('还差一次不到阈值', pure.isTripped(st, 'ai', 1000000), false);
pure.recordFail(st, 'ai', 2, 30, 1000000);
t('到阈值 ⇒ 熔断', pure.isTripped(st, 'ai', 1000000), true);
t('熔断期内仍然跳过', pure.isTripped(st, 'ai', 1000000 + 60 * 1000), true);
t('超过熔断窗口 ⇒ 自动恢复', pure.isTripped(st, 'ai', 1000000 + 31 * 60 * 1000), false);

// =============================================================================
section('4) 考场临时设置：8 项（都是真影响答题结果的）');
t('schema 恰好八项', setLayerCode.split("key: '").length - 1, 8);
['exam', 'examForce', 'aiFallback', 'examSource', 'examSourceFail',
    'examSourceBreak', 'guardRandomDelay', 'guardPerQDelay'].forEach(k =>
    t('有设置项：' + k, setLayerCode.includes("key: '" + k + "'"), true));
t('复制粘贴不在考场设置里', setLayerCode.includes('examPaste'), false);
t('DOM 探针不在考场设置里', setLayerCode.includes('examProbe'), false);
t('支持数值型设置项（type number）', setLayerCode.includes("type: 'number'"), true);
t('数值项有默认值与范围', setLayerCode.includes('def: 0') && setLayerCode.includes('min: 0'), true);
t('设置层支持数值生效值', setLayerCode.includes('globalNumber'), true);
t('设置层支持数值显示', setLayerCode.includes("item.type === 'number'"), true);

// =============================================================================
section('5) 考场面板：瘦身 + 速览区 + 原始探针折叠');
t('日志默认只留 3 条', panelCode.includes('LOG_KEEP = 3'), true);
t('有「本场考试速览」区', panelCode.includes('unrivalExamBrief'), true);
t('速览区由业务层喂数据（setBrief）', panelCode.includes('setBrief: function'), true);
t('原始探针结果独立成块', panelCode.includes('unrivalExamProbeBox'), true);
t('原始探针结果默认收起', panelCode.includes('_probeOpen: false'), true);
t('日志正文不再塞探针大块', panelCode.includes('renderProbe'), true);
t('日志区更矮了', panelCode.includes('max-height:110px'), true);
t('数值项在面板里能渲染', /type === 'number'/.test(panelCode), true);

// =============================================================================
section('6) 考试业务层：顺序 / 熔断 / 节奏真的接上了');
t('有 sourceOrder（读设置）', examCode.includes('sourceOrder: function'), true);
t('有 sourcePlan（按顺序走）', examCode.includes('sourcePlan: function'), true);
t('有 sourceTripped（跳过被熔断的来源）', examCode.includes('sourceTripped: function'), true);
t('有 sourceFail（失败计数）', examCode.includes('sourceFail: function'), true);
t('有 sourceScope（按考试分桶）', examCode.includes('sourceScope: function'), true);
t('有 examExtraDelay（随机抖动 + 每题间隔）', examCode.includes('examExtraDelay: function'), true);
t('每题之间加上了节奏延时', examCode.includes('1200 + self.examExtraDelay()'), true);
t('翻页前也加节奏延时', examCode.includes('this.examExtraDelay()'), true);
t('来源被熔断时改用下一个（v1.14.1：文案更精确成「题库暂时不用了（连着失败太多次）」）', examCode.includes('暂时不用了（连着失败太多次）'), true);
t('AI 失败才计数（题库没查到不算）', /题库没查到/.test(examCode), true);
t('速览在进场时就读（不靠 URL 参数）', examCode.includes('this.showBrief()'), true);
t('探针改成等页面渲染完再跑', examCode.includes('runProbeWhenReady'), true);
t('探针不再一注入就跑', examCode.includes('this.runProbeWhenReady(kind)'), true);

// =============================================================================
section('7) 设置中心：滚动守卫 + 不再动地址栏');
t('不再改地址栏', settingsNoComment.indexOf('history.replaceState') < 0, true);
t('hashchange 只负责开、不负责关', settingsNoComment.indexOf('else close();') < 0, true);
t('浮层开着时锁住背后的页面', settingsCode.includes('lockPageScroll'), true);
t('有滚动守卫', settingsCode.includes('onViewScroll'), true);
t('守卫认得用户手势', settingsCode.includes('lastGesture'), true);
t('没人操作却往上跳 ⇒ 还原', settingsCode.includes('setViewScrollTop(guardTop)'), true);
t('设置中心仍然不用 scrollIntoView', settingsNoComment.indexOf('.scrollIntoView(') < 0, true);
t('设置中心仍然有「保存设置」', settingsCode.includes("'unrivalCfgSave'"), true);

// =============================================================================
section('8) 红线');
t('考试端仍然没有交卷逻辑', examNoComment.indexOf('submitConfirmPop') < 0, true);
t('考试端仍然默认不自动开始', src.includes("GM_getValue('unrivalExExam', '0') == '1'"), true);
t('考试端没有把全部选项塞进兜底', examNoComment.indexOf('pick.push(j)') < 0, true);
t('更新地址仍是 cdn + @latest 单地址', (function () {
    const m = src.slice(src.indexOf('// ==UserScript=='), src.indexOf('// ==/UserScript=='));
    const up = (m.match(/@updateURL\s+(\S+)/) || [])[1] || '';
    const dl = (m.match(/@downloadURL\s+(\S+)/) || [])[1] || '';
    return up === dl && up.indexOf('cdn.jsdelivr.net') >= 0 && up.indexOf('@latest') >= 0;
})(), true);
t('产物里没有出现 127.0.0.1 的更新地址', src.slice(0, src.indexOf('// ==/UserScript==')).indexOf('127.0.0.1') < 0, true);

console.log('\n----------------------------------------');
console.log('结果: 通过 ' + pass + ' 项，失败 ' + fail + ' 项');
console.log('----------------------------------------');
process.exit(fail ? 1 : 0);
