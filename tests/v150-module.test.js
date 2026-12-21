// =============================================================================
// tests/v150-module.test.js —— v1.15.0 专项断言
//
// 【这一版测什么（全部来自用户实测反馈）】
//   ① 版本与构建输入；
//   ② **AI 链层**（aichain）：多套供应商按顺序试、每家独立熔断、换场清零；
//   ③ **考场临时设置真落盘**：刷新一次还在（考试页每翻一题就整页刷新）；
//   ④ **考试端按链试**（端到端）：第一家超时 ⇒ 自动换第二家 ⇒ 这一题答上；
//   ⑤ 设置中心与面板：全局项补齐、链界面控件、控件初值、锁宿主滚动、
//      速览只在进考试前、日志不再塞题干。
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

// =============================================================================
section('1) 版本与构建输入');
t('@version 不低于 1.15.0', cmpVersion(versionOf(src), [1, 15, 0]) >= 0, true);
t('@version 当前值', /@version\s+(\S+)/.exec(src)[1], '1.15.0-AI');
['src/modules/aichain.v1.15.0.js', 'src/modules/examsettings.v1.15.0.js',
    'src/modules/exampanel.v1.15.0.js', 'src/modules/exam.v1.15.0.js',
    'src/modules/settings.v1.15.0.js', 'src/modules/cfg.v1.15.0.js',
    'src/modules/panel.v1.15.0.html', 'src/patches/patch-v1.15.0.ps1'].forEach(f =>
    t('构建输入存在：' + f, fs.existsSync(path.join(root, f.replace(/\//g, path.sep))), true));

const chainCode = sliceModule(src, 'AI 链');
const setLayerCode = sliceModule(src, '考场临时设置');
const panelCode = sliceModule(src, '考场面板');
const examCode = sliceModule(src, '考试端');
const cfgCode = sliceModule(src, '统一配置存储');
const settingsCode = sliceModule(src, '设置中心');

// =============================================================================
section('2) AI 链层：多套供应商按顺序试、每家独立熔断');
// —— 纯逻辑单测：塞进沙箱，用假 GM / 假 sessionStorage 喂它 ——
const chainSrc = fs.readFileSync(path.join(root, 'src', 'modules', 'aichain.v1.15.0.js'), 'utf8');
function makeSession(initial) {
    const m = Object.assign({}, initial || {});
    return {
        getItem: (k) => (m[k] === undefined ? null : m[k]),
        setItem: (k, v) => { m[k] = String(v); },
        removeItem: (k) => { delete m[k]; },
        _raw: m
    };
}
function makeChainSandbox(gm) {
    const sb = {
        console: console,
        sessionStorage: makeSession(),
        GM_getValue: (k, d) => (Object.prototype.hasOwnProperty.call(gm, k) ? gm[k] : d),
        GM_setValue: (k, v) => { gm[k] = v; }
    };
    sb.window = sb;
    vm.createContext(sb);
    vm.runInContext(chainSrc, sb);
    return sb;
}
const gmA = {
    unrivalAiProviders: JSON.stringify([
        { id: 'p1', name: 'A 家', baseUrl: 'https://a.example/v1', model: 'm1', key: 'k1' },
        { id: 'p2', name: 'B 家', baseUrl: 'https://b.example/v1', model: 'm2', key: 'k2' },
        { id: 'p3', name: 'C 家', baseUrl: 'https://c.example/v1', model: 'm3', key: '' }   // 没填 Key
    ]),
    unrivalAiTimeout: '20'
};
const sbA = makeChainSandbox(gmA);
const CHAIN = sbA.unrivalAiChain;
t('链层挂上了', !!CHAIN && typeof CHAIN.chain === 'function', true);

const chain = CHAIN.chain();
t('链按列表顺序（第一家先试）', chain.map(x => x.name), ['A 家', 'B 家']);
t('没填全的那套不进链', chain.some(x => x.name === 'C 家'), false);
t('默认超时取全局设置（20 秒）', chain[0].timeout, 20000);
t('Base URL 末尾斜杠被去掉', chain[0].baseUrl, 'https://a.example/v1');

// 停用的不进链
gmA.unrivalAiProviders = JSON.stringify([
    { id: 'p1', name: 'A 家', baseUrl: 'https://a.example/v1', model: 'm1', key: 'k1' },
    { id: 'p2', name: 'B 家', baseUrl: 'https://b.example/v1', model: 'm2', key: 'k2', enabled: false }
]);
const sbA2 = makeChainSandbox(gmA);
t('停用的那套不进链', sbA2.unrivalAiChain.chain().map(x => x.name), ['A 家']);

// 每家独立熔断
const sbB = makeChainSandbox(gmA);
const CH = sbB.unrivalAiChain;
CH.scope('exam-1');
t('一开始都没被熔断', CH.isTripped('p1') || CH.isTripped('p2'), false);
CH.recordFail('p1', 2, 0);
t('失败 1 次还没到阈值', CH.isTripped('p1'), false);
CH.recordFail('p1', 2, 0);
t('失败 2 次 ⇒ 这一家熔断', CH.isTripped('p1'), true);
t('**别的家不受影响**', CH.isTripped('p2'), false);
CH.recordOk('p2');
t('成功一次清零', CH.failCount('p2'), 0);
CH.scope('exam-2');
t('换场考试 ⇒ 计数清零（不再熔断）', CH.isTripped('p1'), false);

// 纯逻辑版：N 分钟熔断窗口
const pure = CH._pure;
let st = pure.emptyState();
pure.recordFail(st, 'p1', 2, 30, 1000000);
t('还差一次不到阈值', pure.isTripped(st, 'p1', 1000000), false);
pure.recordFail(st, 'p1', 2, 30, 1000000);
t('到阈值 ⇒ 熔断', pure.isTripped(st, 'p1', 1000000), true);
t('窗口期内仍然跳过', pure.isTripped(st, 'p1', 1000000 + 60 * 1000), true);
t('超过窗口 ⇒ 自动恢复', pure.isTripped(st, 'p1', 1000000 + 31 * 60 * 1000), false);

// =============================================================================
section('3) 考场临时设置：必须落盘（考试页每翻一题就整页刷新）');
const setSrc = fs.readFileSync(path.join(root, 'src', 'modules', 'examsettings.v1.15.0.js'), 'utf8');
const sharedSession = makeSession();
const gmB = {};
function makeSetSandbox(session) {
    const sb = {
        console: console,
        sessionStorage: session,
        GM_getValue: (k, d) => (Object.prototype.hasOwnProperty.call(gmB, k) ? gmB[k] : d),
        GM_setValue: (k, v) => { gmB[k] = v; }
    };
    sb.window = sb;
    vm.createContext(sb);
    vm.runInContext(setSrc, sb);
    return sb;
}
const sbS1 = makeSetSandbox(sharedSession);
const SET = sbS1.unrivalExamSettings;
t('设置层挂上了', !!SET && typeof SET.setOverride === 'function', true);
SET.setScope('exam-1');
SET.setOverride('examSourceFail', 5);
t('写进 sessionStorage 了', String(sharedSession.getItem('unrivalExamOverrides') || '').indexOf('examSourceFail') >= 0, true);

// 模拟「翻一题 ⇒ 整页刷新 ⇒ 脚本重新注入」：新沙箱 + 同一个 sessionStorage
const sbS2 = makeSetSandbox(sharedSession);
const SET2 = sbS2.unrivalExamSettings;
SET2.setScope('exam-1');
t('**刷新之后临时设置还在**', SET2.effective('examSourceFail'), 5);
t('控件拿到的就是生效值', SET2.displayValue('examSourceFail'), '5 次');

// 换一场考试 ⇒ 临时设置不跟着走
const sbS3 = makeSetSandbox(sharedSession);
const SET3 = sbS3.unrivalExamSettings;
SET3.setScope('exam-2');
t('换场考试 ⇒ 回到全局默认值', SET3.effective('examSourceFail'), 2);
t('默认值是 2（v1.14.0 是 0 = 永不跳过）', SET3.effective('examSourceFail'), 2);
t('跳过多长时间默认 0（本场考试内一直跳过）', SET3.effective('examSourceBreak'), 0);

// =============================================================================
section('4) 考试端按链试：第一家超时 ⇒ 自动换第二家（用户最严重的抱怨）');
const gmC = {
    unrivalAiProviders: JSON.stringify([
        { id: 'p1', name: 'A 家', baseUrl: 'https://a.example/v1', model: 'm1', key: 'k1' },
        { id: 'p2', name: 'B 家', baseUrl: 'https://b.example/v1', model: 'm2', key: 'k2' }
    ])
};
const sessionC = makeSession();
const reqs = [];
let sbC = {
    console: console,
    sessionStorage: sessionC,
    _d: { querySelectorAll: () => [], getElementById: () => null, querySelector: () => null },
    _w: { top: {}, UE: { getEditor: () => null } },
    aiState: { enable: true, baseUrl: 'https://a.example/v1', model: 'm1', key: 'k1', timeout: 30000 },
    parseAnswerIndex: (txt) => {
        const m = /"answers"\s*:\s*\[\s*"?(\d+)/.exec(String(txt || ''));
        return m ? [parseInt(m[1], 10)] : [];
    },
    setTimeout: setTimeout, clearTimeout: clearTimeout,
    setInterval: setInterval, clearInterval: clearInterval,
    GM_getValue: (k, d) => (Object.prototype.hasOwnProperty.call(gmC, k) ? gmC[k] : d),
    GM_setValue: (k, v) => { gmC[k] = v; },
    GM_xmlhttpRequest: (opts) => {
        reqs.push(opts.url);
        // 第一次（A 家）超时；第二次（B 家）正常返回
        if (reqs.length === 1) { setTimeout(() => { opts.ontimeout(); }, 0); }
        else {
            setTimeout(() => {
                opts.onload({
                    status: 200,
                    responseText: JSON.stringify({ choices: [{ message: { content: '{"answers":[1]}' }, finish_reason: 'stop' }] })
                });
            }, 0);
        }
    }
};
sbC.window = sbC;
vm.createContext(sbC);
// 链层 → 设置层 → 业务层（顺序与产物里一致）
vm.runInContext(chainSrc, sbC);
vm.runInContext(setSrc, sbC);
vm.runInContext(sliceModule(src, '考试端'), sbC);
const examDom = sbC.examDom;
t('业务层挂上了', !!examDom, true);
const logsC = [];
examDom.log = (m) => { logsC.push(String(m)); };
examDom.panel = { init() { }, add() { }, addText() { }, render() { }, setDetail() { }, setBrief() { } };

let asked = null;
examDom.examAiAsk({ type: '单选题', question: '测试题', options: [{ text: '甲' }, { text: '乙' }] },
    (idxs, src2) => { asked = { idxs: idxs, src: src2 }; });
// 等两次请求都走完（链是异步接力）
setTimeout(() => {
    t('**发了两次请求**（第一家失败后没有直接放弃）', reqs.length, 2);
    t('第一家确实先被问到', String(reqs[0]).indexOf('a.example') >= 0, true);
    t('第二家接着被问到', String(reqs[1]).indexOf('b.example') >= 0, true);
    t('这一题答上了（拿到序号）', asked && asked.idxs && asked.idxs[0], 1);
    t('来源写明是哪一家答的', asked && asked.src, 'AI B 家');
    t('日志写明了第一家超时并换人', logsC.join('|').indexOf('A 家') >= 0 && logsC.join('|').indexOf('换下一家') >= 0, true);

    // 熔断第一家之后 ⇒ 只问第二家
    const reqs2 = [];
    sbC.GM_xmlhttpRequest = (opts) => {
        reqs2.push(opts.url);
        setTimeout(() => {
            opts.onload({
                status: 200,
                responseText: JSON.stringify({ choices: [{ message: { content: '{"answers":[2]}' }, finish_reason: 'stop' }] })
            });
        }, 0);
    };
    sbC.unrivalAiChain.scope('exam-1');
    sbC.unrivalAiChain.recordFail('p1', 2, 0);
    sbC.unrivalAiChain.recordFail('p1', 2, 0);
    t('第一家已被熔断', sbC.unrivalAiChain.isTripped('p1'), true);
    examDom.examAiAsk({ type: '单选题', question: '测试题', options: [{ text: '甲' }, { text: '乙' }] },
        (idxs2) => { asked = { idxs: idxs2 }; });
    setTimeout(() => {
        t('被熔断的那家不再被问', reqs2.length, 1);
        t('直接问的是第二家', String(reqs2[0]).indexOf('b.example') >= 0, true);
        t('照样答上了', asked && asked.idxs && asked.idxs[0], 2);

        // =============================================================================
        section('5) 设置中心 / 面板 / 速览：源码层面的断言');
        t('设置中心多了「单次请求超时」', cfgCode.includes("key: 'aiTimeout'"), true);
        t('设置中心多了「答题先查什么」', cfgCode.includes("key: 'examSource'"), true);
        t('设置中心多了「单个 AI 连着失败几次」', cfgCode.includes("key: 'examSourceFail'"), true);
        t('设置中心多了「跳过多长时间」', cfgCode.includes("key: 'examSourceBreak'"), true);
        t('超时键是 unrivalAiTimeout', cfgCode.includes("'unrivalAiTimeout'"), true);
        t('失败次数的全局默认是 2', /key: 'examSourceFail'[\s\S]{0,400}def: 2/.test(cfgCode), true);

        t('AI 链界面：预设下拉', src.includes('id="unrivalAiPreset"'), true);
        t('AI 链界面：拉取模型', src.includes('id="unrivalAiFetchModels"'), true);
        t('AI 链界面：上移', src.includes('id="unrivalAiUpButton"'), true);
        t('AI 链界面：下移', src.includes('id="unrivalAiDownButton"'), true);
        t('AI 链界面：这一套启用', src.includes('id="unrivalAiProviderEnabled"'), true);
        t('AI 链界面：模型下拉候选', src.includes('id="unrivalAiModelList"'), true);
        t('设置中心实现了拉取模型', settingsCode.includes('aiFetchModels'), true);
        t('设置中心实现了上下移', settingsCode.includes('aiMove'), true);
        t('设置中心有预设表', settingsCode.includes('AI_PRESETS'), true);

        t('面板控件初值取生效值', panelCode.includes('getSettingValue'), true);
        t('面板有「当前状态」那一行', panelCode.includes('unrivalExamDetail'), true);
        t('考场设置层落盘到 sessionStorage', setLayerCode.includes('unrivalExamOverrides'), true);
        t('考场设置层按考试身份分桶', setLayerCode.includes('setScope'), true);

        t('设置中心锁最上层文档的滚动', settingsCode.includes('w.top'), true);
        t('设置中心用 body 标准滚动锁', settingsCode.includes("el.style.position = 'fixed'"), true);
        t('滚动守卫的手势窗口放宽了', settingsCode.includes('GESTURE_MS'), true);

        t('速览只在进考试之前显示', examCode.includes("kind === 'examEntry' || kind === 'examNotes'"), true);
        t('进答题页会把速览收起来', examCode.includes('this.panel.setBrief([])'), true);
        t('日志不再有「[答题]」前缀', examCode.includes('[答题]'), false);
        t('日志不再塞题干原文', examCode.includes('String(q.question).substring(0, 30)'), false);
        t('业务层按链试', examCode.includes('examAiRunChain'), true);
        t('AI 链层在产物里', chainCode.includes('window.unrivalAiChain = api'), true);

        console.log('\n----------------------------------------');
        console.log('结果: 通过 ' + pass + ' 项，失败 ' + fail + ' 项');
        console.log('----------------------------------------');
        process.exit(fail ? 1 : 0);
    }, 60);
}, 60);
