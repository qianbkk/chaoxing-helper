// =============================================================================
// v134-module.test.js —— v1.13.4「防检测与稳健性」断言
//   ① 版本与构建输入
//   ② 新增 5 项设置：旧的 27 项逐字未变、新项默认全关
//   ③ 两个新模块：接口齐全、默认值正确、边界钳制正确
//   ④ 挂钩层：默认零影响（这是这一版的硬验收标准）
//   ⑤ 五个接线点：各出现一次
//   ⑥ 界面：32 行设置、新控件在 DOM、13 个闸门 id 仍在
// 运行：node tests/v134-module.test.js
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
function countOf(s, sub) { return (s.match(new RegExp(sub.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g')) || []).length; }

if (!fs.existsSync(file)) {
    console.error('找不到发布件: ' + file + '\n请先运行 pwsh -File src/build.ps1');
    process.exit(1);
}
const src = fs.readFileSync(file, 'utf8');

// =============================================================================
section('1) 版本与构建输入');
const verStr = (src.match(/@version\s+(\d+)\.(\d+)\.(\d+)/) || []).slice(1).join('.');
t('@version 不低于 1.13.4-AI', verStr.localeCompare('1.13.4', undefined, { numeric: true }) >= 0, true);
['cfg.v1.13.4.js', 'panel.v1.13.4.html', 'guard.v1.13.4.js', 'guardhooks.v1.13.4.js'].forEach(f =>
    t('构建输入存在：src/modules/' + f, fs.existsSync(path.join(root, 'src', 'modules', f)), true));
t('补丁脚本存在：src/patches/patch-v1.13.4.ps1',
    fs.existsSync(path.join(root, 'src', 'patches', 'patch-v1.13.4.ps1')), true);
// 上一版的构建输入不许删（审计痕迹）
['cfg.v1.13.1.js', 'panel.v1.13.2.html'].forEach(f =>
    t('上一版构建输入仍在：src/modules/' + f, fs.existsSync(path.join(root, 'src', 'modules', f)), true));

// =============================================================================
section('2) 新增 5 项设置：旧的 27 项逐字未变');
const cfgCode = fs.readFileSync(path.join(root, 'src', 'modules', 'cfg.v1.13.4.js'), 'utf8');
const gmRe = /key:\s*'([^']+)',\s*gm:\s*(?:'([^']+)'|null)/g;
let m, schemaGm = [];
while ((m = gmRe.exec(cfgCode)) !== null) { if (m[2]) schemaGm.push(m[2]); }
const NEW_KEYS = ['unrivalGuardRandomDelay', 'unrivalGuardPerQDelay', 'unrivalGuardDailyLimit',
    'unrivalGuardWrongRate', 'unrivalGuardRealTime'];
t('新增的 5 个 GM 键都在', NEW_KEYS.every(k => schemaGm.indexOf(k) >= 0), true);
// 32 项里有 1 项（供应商名称）没有自己的 GM 键 ⇒ 31 个
t('schema 里的 GM 键总数是 31（32 项 − 供应商名称那一项）', schemaGm.length, 31);
const LEGACY_KEYS = [
    'tikutoken', 'unrivalAiBaseUrl', 'unrivalAiFallback', 'unrivalAiKey', 'unrivalAiModel',
    'unrivalAutoRun', 'unrivalDbgEnabled', 'unrivalDbgSink', 'unrivalExExam', 'unrivalExExamForce',
    'unrivalExExamProbe', 'unrivalExPaste', 'unrivalJumpTypeReal', 'unrivalLiveAssist',
    'unrivalLiveMode', 'unrivalLiveRatio', 'unrivalReadAssist', 'unrivalReadSpeed', 'unrivalWorkAuto',
    'unrivalWorkSubmit', 'unrivalaccuracy', 'unrivalautosave', 'unrivalautosubmit', 'unrivaldowork',
    'unrivalrate', 'unrivalreview'
];
t('改动前那 27 个 GM 键一个不少', LEGACY_KEYS.every(k => schemaGm.indexOf(k) >= 0), true);
// 新项的默认值必须全是「关 / 0」
[['guardRandomDelay', "'off'"], ['guardPerQDelay', '0'], ['guardDailyLimit', '0'],
['guardWrongRate', '0'], ['guardRealTime', 'false']].forEach(([k, dv]) => {
    const re = new RegExp("key: '" + k + "'[^}]*?def:\\s*(" + dv.replace(/[()]/g, '\\$&') + ")");
    t('新项 ' + k + ' 的默认值是 ' + dv, re.test(cfgCode), true);
});

// =============================================================================
section('3) 两个新模块：接口齐全');
t('guard 模块在产物里', src.indexOf('window.unrivalGuard =') >= 0, true);
t('挂钩层在产物里', src.indexOf('window.unrivalGuardHooks =') >= 0, true);
['isRiskText', 'classifyStatus', 'backoffDelay', 'getSettings', 'randomDelayMs', 'perQDelayMs',
    'dailyLimitMs', 'dailyExceeded', 'wrongRate', 'shouldBeWrong', 'realTime'].forEach(fn =>
        t('guard 暴露接口 ' + fn, src.indexOf(fn + ':') >= 0, true));

// =============================================================================
section('4) 挂钩层：默认零影响（硬验收标准）');
// 把 guard + hooks 两个模块放进沙箱跑一遍，验证「默认配置 = 什么都不改」。
const guardSrc = fs.readFileSync(path.join(root, 'src', 'modules', 'guard.v1.13.4.js'), 'utf8');
const hooksSrc = fs.readFileSync(path.join(root, 'src', 'modules', 'guardhooks.v1.13.4.js'), 'utf8');
const store = {};
const sandbox = {
    window: {},
    GM_getValue: (k, d) => (k in store ? store[k] : d),
    GM_setValue: (k, v) => { store[k] = v; },
    Math: Math, Date: Date, JSON: JSON, console: console
};
sandbox.globalThis = sandbox;
const runner = new Function('window', 'GM_getValue', 'GM_setValue', 'Math', 'Date', 'JSON',
    guardSrc + '\n' + hooksSrc + '\nreturn { guard: window.unrivalGuard, hooks: window.unrivalGuardHooks };');
const mod = runner(sandbox.window, sandbox.GM_getValue, sandbox.GM_setValue, Math, Date, JSON);
t('沙箱里两个模块都挂上了', !!mod.guard && !!mod.hooks, true);

// ① 默认设置全是关 / 0
const st = mod.guard.getSettings();
t('默认 randomDelay = off', st.randomDelay, 'off');
t('默认 perQDelay = 0', st.perQDelay, 0);
t('默认 dailyLimit = 0', st.dailyLimit, 0);
t('默认 wrongRate = 0', st.wrongRate, 0);
t('默认 realTime = false', st.realTime, false);
// ② 默认零影响
t('默认随机延迟是 0', mod.guard.randomDelayMs(), 0);
t('默认每题间隔是 0', mod.guard.perQDelayMs(), 0);
t('默认每日上限是 0（不限）', mod.guard.dailyLimitMs(), 0);
t('默认不故意答错', mod.guard.shouldBeWrong(), false);
t('默认不是 1:1', mod.guard.realTime(), false);
t('挂钩：倍速原样返回', mod.hooks.forceRealTime('2'), '2');
t('挂钩：追加延迟是 0', mod.hooks.extraDelay(), 0);
t('挂钩：每日上限未命中', mod.hooks.dailyHit(), false);
t('挂钩：答案原样返回', mod.hooks.maybeWrong({ type: '单选题' }, [2], [{}, {}, {}]), [2]);
t('挂钩：风控判据认「验证码」', mod.hooks.isRisk('请输入验证码后继续'), true);
t('挂钩：风控判据认「操作异常」', mod.hooks.isRisk('操作异常（9010）'), true);
t('挂钩：正常响应不算风控', mod.hooks.isRisk('{"status":1}'), false);
// ③ 退避序列
t('退避序列 1→1000ms', mod.guard.backoffDelay(1), 1000);
t('退避序列 5→16000ms', mod.guard.backoffDelay(5), 16000);
t('退避上限封顶 16000ms', mod.guard.backoffDelay(9), 16000);
// ④ 边界钳制
store['unrivalGuardPerQDelay'] = '9999';
t('每题间隔被钳到 120 秒', mod.guard.perQDelayMs(), 120000);
store['unrivalGuardPerQDelay'] = '-5';
t('负的每题间隔归 0', mod.guard.perQDelayMs(), 0);
store['unrivalGuardWrongRate'] = '999';
t('故意答错率被钳到 30%', mod.guard.wrongRate(), 0.3);
store['unrivalGuardRandomDelay'] = '乱填';
t('非法的随机延迟档位当关', mod.guard.getSettings().randomDelay, 'off');
store['unrivalGuardRandomDelay'] = 'mid';
const rr = mod.guard.randomDelayRange('mid');
t('中档区间是 3000~8000ms', rr[0] === 3000 && rr[1] === 8000, true);
t('档位区间内的随机值落在区间里', (() => {
    const v = mod.guard.randomDelayMs();
    return v >= 3000 && v <= 8000;
})(), true);
// ⑤ 故意答错：开起来之后只改单选题，且不会选到正确答案
//    ⚠️ shouldBeWrong() 是**概率性**的 ⇒ 行为断言要用「固定的 random」做**确定性**验证，
//       概率分布另用真实 Math 做统计断言（否则测试本身会偶发失败）。
const fixedRunner = new Function('window', 'GM_getValue', 'GM_setValue', 'Math', 'Date', 'JSON',
    guardSrc + '\n' + hooksSrc + '\nreturn { guard: window.unrivalGuard, hooks: window.unrivalGuardHooks };');
// ⚠️ 不能用 Object.assign({}, Math, {...})：Math 的属性**不可枚举**，
//    复制过去是空的 ⇒ 模块里的 Math.floor 会抛异常。
//    用 Object.create(Math) 走原型链，再单独覆盖 random。
const fixedMath = Object.create(Math);
fixedMath.random = () => 0;
const fixedMod = fixedRunner({}, sandbox.GM_getValue, sandbox.GM_setValue, fixedMath, Date, JSON);
store['unrivalGuardWrongRate'] = '30';   // 上限 30%
t('错答率 30% 时，shouldBeWrong 恒为真（固定 random=0）',
    fixedMod.guard.shouldBeWrong(), true);
t('错答率 30% 时，单选题答案被换掉且不是原答案', (() => {
    const r = fixedMod.hooks.maybeWrong({ type: '单选题' }, [1], [{}, {}, {}]);
    return r.length === 1 && r[0] !== 1 && (r[0] === 2 || r[0] === 3);
})(), true);
t('故意答错不作用于多选题', (() => {
    const r = fixedMod.hooks.maybeWrong({ type: '多选题' }, [1, 2], [{}, {}, {}]);
    return r.length === 2 && r[0] === 1 && r[1] === 2;
})(), true);
t('故意答错不作用于判断题', (() => {
    const r = fixedMod.hooks.maybeWrong({ type: '判断题' }, [1], [{}, {}]);
    return r.length === 1 && r[0] === 1;
})(), true);
// 概率分布（真实 Math，30% 应大致落在合理区间）
const hits = (() => {
    let n = 0;
    for (let i = 0; i < 200; i++) {
        if (mod.hooks.maybeWrong({ type: '单选题' }, [1], [{}, {}, {}])[0] !== 1) n++;
    }
    return n;
})();
t('30% 错答率下，200 次里命中次数在合理区间（40~110）',
    hits >= 40 && hits <= 110, true);
store['unrivalGuardWrongRate'] = '0';
// ⑥ 1:1
store['unrivalGuardRealTime'] = '1';
t('1:1 开启时倍速被强制成 1', mod.hooks.forceRealTime('3'), '1');
t('1:1 开启时 realTime() 为真', mod.guard.realTime(), true);
store['unrivalGuardRealTime'] = '0';
t('1:1 关闭时倍速原样', mod.hooks.forceRealTime('3'), '3');

// =============================================================================
section('5) 五个接线点：各出现一次');
[['extraDelay', '每题调度处的随机延迟与每题间隔'],
['maybeWrong', 'applyByIndex 处的故意答错'],
['isRisk', '进度上报的风控识别'],
['dailyHit', '章节测验循环的每日上限'],
['forceRealTime', '倍速读取处的 1:1']].forEach(([fn, label]) =>
    t('接线点只出现一次：' + label, countOf(src, 'unrivalGuardHooks.' + fn + '('), 1));
// 每个接线点都自带兜底（模块没加载也不能崩）
t('接线点都有 typeof 兜底', countOf(src, "typeof window !== 'undefined' && window.unrivalGuardHooks"), 5);

// =============================================================================
section('6) 界面：32 行设置 + 闸门 id 仍在');
const panelM = src.match(/var UNRIVAL_PANEL_HTML = `([\s\S]*?)`;/);
const panelHtml = panelM ? panelM[1] : '';
t('面板模板抽得出来', !!panelHtml, true);
t('data-cfg-key 一共 36 个（v1.14.1：+aiTimeout +examSource +examSourceFail +examSourceBreak）', countOf(panelHtml, 'data-cfg-key="'), 36);
['unrivalGuardRandomDelaySel', 'unrivalGuardPerQDelay', 'unrivalGuardDailyLimit',
    'unrivalGuardWrongRate', 'unrivalGuardRealTime'].forEach(id =>
        t('新控件在 DOM 里：' + id, panelHtml.indexOf('id="' + id + '"') >= 0, true));
// 13 个闸门 id 一个都不能少
const mustIds = ['unrivalLiveAssist', 'unrivalRate', 'updateRateButton', 'reviewModeButton',
    'autoDoWorkButton', 'autoSubmitButton', 'autoSaveButton', 'saveCtButton', 'saveAiButton',
    'pauseStartButton', 'unrivalAutoRun', 'unrivalReadAssist', 'testAiButton'];
mustIds.forEach(id =>
    t('面板就绪闸门 id 还在：' + id, src.indexOf("getElementById('" + id + "')") >= 0, true));
// 模板串约束
t('面板里没有反引号', panelHtml.indexOf('`') < 0, true);
t('面板里没有 ${', panelHtml.indexOf('${') < 0, true);

console.log('\n----------------------------------------');
console.log('结果: 通过 ' + pass + ' 项，失败 ' + fail + ' 项');
console.log('----------------------------------------');
process.exit(fail > 0 ? 1 : 0);
